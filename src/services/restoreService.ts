import mysql from 'mysql2/promise';
import { env } from '../config/env';
import { db } from '../config/database';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { pipeline } from 'stream/promises';
import { abrirBackupEmFluxo } from '../utils/crypto';
import { executarSqlEmFluxo } from './restoreFluxo';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { Storage } = require('megajs');

const PREFIX = 'crm-backup-';
const TEST_DB = 'crm_restore_test';

export interface RestoreReport {
  ok: boolean;
  file?: string;
  tabelas?: number;
  clientes?: number;
  casos?: number;
  usuarios?: number;
  message?: string;
}

/**
 * PROVA REAL do backup: baixa o dump mais recente do MEGA, restaura num banco
 * temporário (crm_restore_test), confere as tabelas-chave e apaga o temporário.
 * Backup que não restaura não é backup — este teste roda todo mês (cron) e
 * pode ser disparado na mão: npm run restore:test
 */
export async function verifyLatestBackup(): Promise<RestoreReport> {
  const email = process.env.MEGA_EMAIL;
  const password = process.env.MEGA_PASSWORD;
  if (!email || !password) return { ok: false, message: 'MEGA_EMAIL/MEGA_PASSWORD não configurados' };

  let storage: any = null;
  let conn: mysql.Connection | null = null;
  let tmp: string | null = null;
  try {
    // 1. Localiza o backup mais recente no MEGA
    storage = await new Storage({ email, password }).ready;
    const folderId = process.env.MEGA_FOLDER_ID;
    const folder = folderId && storage.files[folderId] ? storage.files[folderId] : storage.root;
    const backups = (folder.children || [])
      .filter((f: any) => f.name && f.name.startsWith(PREFIX))
      .sort((a: any, b: any) => String(b.name).localeCompare(String(a.name)));
    if (!backups.length) return { ok: false, message: 'Nenhum backup encontrado no MEGA' };

    const latest = backups[0];

    // 2. Baixa, DECIFRA (se preciso) e descomprime.
    //    A detecção é pelo CONTEÚDO (assinatura no início do arquivo), não pelo
    //    nome — assim os backups antigos, gravados em claro, continuam restaurando.
    // Em fluxo até o disco (20/12/2026): a cópia passou de 1 GB e, inteira na memória
    // (mais a cópia decifrada), o sistema operacional matava o CRM no meio da prova.
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-prova-'));
    const arquivo = path.join(tmp, 'backup.bin');
    await pipeline(latest.download({}), fs.createWriteStream(arquivo));
    console.log(`   Backup baixado em fluxo: ${latest.name} (${Math.round(fs.statSync(arquivo).size / 1048576)} MB)`);

    conn = await mysql.createConnection({
      host: env.DB_HOST, port: env.DB_PORT, user: env.DB_USER, password: env.DB_PASSWORD,
      multipleStatements: true,
    });
    await conn.query(`DROP DATABASE IF EXISTS ${TEST_DB}`);
    await conn.query(`CREATE DATABASE ${TEST_DB} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await conn.query(`USE ${TEST_DB}`);
    await conn.query('SET FOREIGN_KEY_CHECKS=0');
    // Executa comando por comando, lendo o dump EM FLUXO (restoreFluxo.ts).
    // Antes o SQL inteiro virava um único texto e, com 656 MB, passou do
    // limite do Node (~512 MB) — a prova de 11/10/2026 falhou por isso.
    // Cada comando precisa caber no max_allowed_packet do MySQL; se não
    // couber, o backup não restauraria e isso vira erro claro.
    const [[pacote]]: any = await conn.query('SELECT @@max_allowed_packet AS n');
    const c = conn;
    // Arquivo → decifra → descomprime → um comando por vez: a memória guarda só o comando atual.
    const exec = await executarSqlEmFluxo(abrirBackupEmFluxo(path.join(tmp, 'backup.bin')), (cmd) => c.query(cmd), Number(pacote.n) - 1024);
    if (!exec.temCreateTable) return { ok: false, file: latest.name, message: 'Dump sem CREATE TABLE — arquivo corrompido?' };
    await conn.query('SET FOREIGN_KEY_CHECKS=1');

    // 4. Prova real: tabelas e linhas-chave existem?
    const [[t]]: any = await conn.query(
      'SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = ?', [TEST_DB]);
    const contar = async (tabela: string): Promise<number> => {
      try { const [[r]]: any = await conn!.query(`SELECT COUNT(*) AS n FROM ${TEST_DB}.${tabela}`); return Number(r.n); }
      catch { return -1; }
    };
    const report: RestoreReport = {
      ok: true, file: latest.name, tabelas: Number(t.n),
      clientes: await contar('clients'), casos: await contar('cases'), usuarios: await contar('users'),
    };
    if (report.tabelas! < 10 || report.usuarios! < 1) {
      report.ok = false;
      report.message = 'Restauração incompleta (poucas tabelas ou sem usuários)';
    }
    return report;
  } catch (e: any) {
    return { ok: false, message: e?.message || 'Falha na restauração' };
  } finally {
    try { if (conn) { await conn.query(`DROP DATABASE IF EXISTS ${TEST_DB}`); await conn.end(); } } catch { /* ignore */ }
    try { if (storage) await storage.close(); } catch { /* ignore */ }
    try { if (tmp) fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

/** Roda o teste e avisa os admins no sino (sucesso silencioso, falha alerta). */
async function avisarFalhaAosAdmins(r: RestoreReport): Promise<void> {
  try {
    const [admins] = await db.query("SELECT id FROM users WHERE role = 'admin' AND active = 1") as any;
    for (const a of admins) {
      await db.query(
        `INSERT INTO notifications (user_id, title, message, notification_type, channel, scheduled_at, status)
         VALUES (?, ?, ?, 'backup_falha', 'sistema', NOW(), 'pendente')`,
        [a.id, 'Teste de restauração do backup FALHOU',
         `A prova semanal do backup falhou: ${r.message || 'erro desconhecido'}. Verifique o MEGA e o backup diário.`]
      );
    }
  } catch { /* best-effort */ }
}

/**
 * Roda a prova e, se falhar ou travar, LANÇA o erro (20/12/2026): antes devolvia
 * { ok: false } e o runJob gravava a rotina como "ok" — o Dr. Bento ficava verde
 * no Escritório virtual com a prova quebrada. Agora vira erro crítico com aviso.
 */
export async function runRestoreCheckAndNotify(opts: {
  verificar?: () => Promise<RestoreReport>;
  limiteMs?: number;
  avisar?: (r: RestoreReport) => Promise<void>;
} = {}): Promise<RestoreReport> {
  const { verificar = verifyLatestBackup, limiteMs = 90 * 60_000, avisar = avisarFalhaAosAdmins } = opts;
  let relogio: NodeJS.Timeout | undefined;
  const travou = new Promise<RestoreReport>((resolve) => {
    relogio = setTimeout(() => resolve({ ok: false, message: `A prova passou de ${Math.round(limiteMs / 60_000) || 1} min e foi interrompida (MEGA lento ou banco travado).` }), limiteMs);
  });
  let r: RestoreReport;
  try {
    r = await Promise.race([verificar().catch((e: any) => ({ ok: false, message: e?.message || String(e) })), travou]);
  } finally { clearTimeout(relogio); }
  if (r.ok) {
    console.log(`✅ Prova do backup OK: ${r.file} → ${r.tabelas} tabelas · ${r.clientes} clientes · ${r.casos} casos.`);
    return r;
  }
  console.error(`❌ Prova do backup FALHOU: ${r.message || ''} (${r.file || 'sem arquivo'})`);
  await avisar(r);
  throw new Error(`Prova do backup falhou: ${r.message || 'erro desconhecido'}${r.file ? ` (${r.file})` : ''}`);
}
