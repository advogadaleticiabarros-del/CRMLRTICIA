// Da peça pronta ao protocolo pelo Claude, de ponta a ponta com o servidor e o banco
// (11/12/2026): a extensão de verdade (criarCrm + protocolo.js) fala com o CRM de verdade
// usando uma chave do Claude. Cliente de parceria com duas ações: peça final → pasta do kit
// no computador → protocolo da 1ª (entrada R$ 100) → protocolo da 2ª (+R$ 30) → mesa completa.
// Sem banco neste ambiente, pula.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

if (!fs.existsSync(new URL('../dist/routes/lote.js', import.meta.url))) {
  execSync('npx tsc', { cwd: new URL('..', import.meta.url), stdio: 'ignore' });
}
const { db } = await import('../dist/config/database.js');
const { createApp } = await import('../dist/app.js');
const { TERMOS_VERSAO } = await import('../dist/services/termos.js');
const { servicoChavesClaude } = await import('../dist/services/chavesClaudeMysql.js');
const { criarCrm } = await import('../extensao-claude/server/crm.js');
const { prepararProtocolo, registrarProtocolo } = await import('../extensao-claude/server/protocolo.js');

const indisponivel = (e) => /Access denied|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|Unknown database/.test(String(e && e.message));

test('protocolo pelo Claude: peça pronta, pasta, protocolo das duas ações, entrada da parceria e mesa', async (t) => {
  let admin;
  try {
    [[admin]] = await db.query("SELECT id, email, name, role FROM users WHERE role = 'admin' AND active = 1 ORDER BY id LIMIT 1");
  } catch (e) {
    if (indisponivel(e)) { t.skip(`banco indisponível: ${e.message}`); return; }
    throw e;
  }
  if (!admin) { t.skip('nenhum admin no banco de teste'); return; }

  await db.query('UPDATE users SET termos_versao = ? WHERE id = ?', [TERMOS_VERSAO, admin.id]);
  const server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const ids = { partner: null, client: null, cases: [], chave: null };
  const numeros = ['5099991-11.2026.8.08.0012', '5099992-22.2026.8.08.0012'];
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'protocolo-'));
  try {
    const [p] = await db.query("INSERT INTO partners (name, success_fee_percent, partner_split_percent, entry_value_single, entry_value_double) VALUES ('Parceria Fictícia Protocolo', 30, 50, 100, 130)");
    ids.partner = p.insertId;
    const [cl] = await db.query("INSERT INTO clients (created_by, name) VALUES (?, 'Cliente Fictícia Protocolo')", [admin.id]);
    ids.client = cl.insertId;
    for (const banco of ['Banco Alfa S.A.', 'Banco Beta S.A.']) {
      const [c] = await db.query(
        `INSERT INTO cases (user_id, client_id, partner_id, title, legal_area, status, production_stage)
         VALUES (?, ?, ?, ?, 'consumidor', 'ativo', 'revisao_inicial')`,
        [admin.id, ids.client, ids.partner, `Cliente Fictícia Protocolo · empréstimo consignado — ${banco}`]);
      ids.cases.push(c.insertId);
      await db.query("INSERT INTO case_partes (case_id, papel, nome) VALUES (?, 'contraria', ?)", [c.insertId, banco]);
    }
    // Um documento do cliente, com arquivo, para ir no kit com o nome padrão.
    await db.query(
      `INSERT INTO documents (client_id, case_id, name, type, folder, content, data, mime, status, created_by)
       VALUES (?, NULL, 'scan_0001.pdf', 'upload', 'procuracoes', 'TIPO: Procuração
PROCURAÇÃO AD JUDICIA outorgante Cliente Fictícia Protocolo', ?, 'application/pdf', 'pendente', ?)`,
      [ids.client, Buffer.from('%PDF-1.4 procuracao'), admin.id]);

    const chave = await servicoChavesClaude.criar(admin.id, 'Teste do protocolo');
    ids.chave = chave.id;
    const crm = criarCrm({ url: base, chave: chave.chave });

    // 1) "Está pronta": versão final, nomes padrão, Aguardando protocolo e a pasta no computador.
    const [a1, a2] = ids.cases;
    const prep = await prepararProtocolo(crm, {
      cliente_id: ids.client, caso_id: a1,
      texto: 'EXCELENTÍSSIMO SENHOR DOUTOR JUIZ DE DIREITO\n\nDOS FATOS\nA autora teve descontos indevidos.\n\nNestes termos, pede deferimento.',
    }, { pasta });
    assert.equal(prep.pecaFinal, true);
    assert.equal(prep.acao.etapa, 'Aguardando protocolo');
    assert.ok(prep.arquivos.some((n) => /^00 - Petição inicial/.test(n)), `peça no kit: ${prep.arquivos.join(', ')}`);
    assert.ok(prep.arquivos.some((n) => /Procuração/.test(n)), `procuração renomeada no kit: ${prep.arquivos.join(', ')}`);
    assert.ok(fs.existsSync(path.join(pasta, prep.arquivos.find((n) => /^00 - /.test(n)))));
    let [[c1]] = await db.query('SELECT production_stage FROM cases WHERE id = ?', [a1]);
    assert.equal(c1.production_stage, 'aguardando_protocolo');
    assert.equal(prep.mesa.todasProtocoladas, false);

    // 2) Print do protocolo da 1ª ação: Protocolado, entrada de R$ 100 e mesa ainda aberta.
    const reg1 = await registrarProtocolo(crm, { cliente_id: ids.client, caso_id: a1, numero_processo: numeros[0], valor_causa: '10.000,00' });
    [[c1]] = await db.query('SELECT production_stage, case_number, protocoled_at FROM cases WHERE id = ?', [a1]);
    assert.equal(c1.production_stage, 'protocolado');
    assert.equal(c1.case_number, numeros[0]);
    assert.ok(c1.protocoled_at);
    assert.match(reg1.financeiro, /R\$ 100,00/);
    assert.equal(reg1.mesa.protocoladas, 1);
    assert.equal(reg1.mesa.todasProtocoladas, false);
    assert.deepEqual(reg1.mesa.pendentes.map((x) => x.id), [a2]);

    // 3) A 2ª ação: a peça gravada como o Claude da Dra. gravou (11/12/2026): "title" em vez de
    // "name", sem "folder" e como arquivo .md. Vai para "processos" com o texto, e o kit a acha.
    const gravada = await crm.api('POST', '/api/documents', { corpo: {
      client_id: ids.client, case_id: a2, title: 'Inicial - Cliente Fictícia x Banco Beta (minuta v1).md',
      file_base64: Buffer.from('AO DOUTO JUÍZO\n\nDOS FATOS\nOutro banco.').toString('base64'), mime: 'text/markdown',
    } });
    assert.equal(gravada.folder, 'processos');
    const local2 = fs.mkdtempSync(path.join(os.tmpdir(), 'protocolo-'));
    const prep2 = await prepararProtocolo(crm, { cliente_id: ids.client, caso_id: a2 }, { pasta: local2 });
    assert.ok(prep2.arquivos.some((n) => /^00 - Petição inicial.*\.docx$/.test(n)), `peça .md no kit: ${prep2.arquivos.join(', ')}`);
    fs.rmSync(local2, { recursive: true, force: true });
    const reg2 = await registrarProtocolo(crm, { cliente_id: ids.client, caso_id: a2, numero_processo: numeros[1] });
    assert.match(reg2.financeiro, /R\$ 30,00/);
    assert.equal(reg2.mesa.todasProtocoladas, true);
    const [[fin]] = await db.query("SELECT COALESCE(SUM(valor),0) AS total, COUNT(*) AS n FROM financial_records WHERE client_id = ? AND description LIKE 'Entrada parceria%'", [ids.client]);
    assert.equal(Number(fin.total), 130, 'cliente com 2 ações protocoladas: R$ 130 no total');

    // 4) Protocolar de novo a mesma ação não lança outra entrada.
    const reg3 = await registrarProtocolo(crm, { cliente_id: ids.client, caso_id: a2, numero_processo: numeros[1] });
    assert.match(reg3.financeiro, /Nada novo/);
  } finally {
    server.close();
    fs.rmSync(pasta, { recursive: true, force: true });
    if (ids.client) {
      const cs = ids.cases.length ? ids.cases : [0];
      for (const sql of [
        'DELETE FROM financial_records WHERE client_id = ?',
        'DELETE FROM documents WHERE client_id = ?',
        'DELETE FROM notifications WHERE case_id IN (SELECT id FROM cases WHERE client_id = ?)',
        'DELETE FROM production_notes WHERE case_id IN (SELECT id FROM cases WHERE client_id = ?)',
        'DELETE FROM case_partes WHERE case_id IN (SELECT id FROM cases WHERE client_id = ?)',
        'DELETE FROM client_timeline WHERE client_id = ?',
      ]) await db.query(sql, [ids.client]).catch(() => {});
      await db.query('DELETE FROM legal_processes WHERE process_number IN (?)', [numeros]).catch(() => {});
      await db.query('DELETE FROM cases WHERE id IN (?)', [cs]).catch(() => {});
      await db.query('DELETE FROM clients WHERE id = ?', [ids.client]).catch(() => {});
    }
    if (ids.partner) await db.query('DELETE FROM partners WHERE id = ?', [ids.partner]).catch(() => {});
    if (ids.chave) await db.query('DELETE FROM claude_chaves WHERE id = ?', [ids.chave]).catch(() => {});
  }
});
