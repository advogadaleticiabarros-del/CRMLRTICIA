// Baixa das ENTRADAS da parceria a partir do relatório de recebimento (11/12/2026).
//
// Entrada: um JSON com o que o parceiro pagou, por cliente:
//   { "parceiro": "INFINITY LAW", "data": "2026-12-11",
//     "recebidos": [ { "cliente": "Nome do cliente", "valor": 200 }, ... ] }
//
// Uso (na VPS, como crmapp, dentro de /home/crmapp/app):
//   node scripts/baixa-entrada-parceria.mjs lista.json            → só mostra o plano (não grava)
//   node scripts/baixa-entrada-parceria.mjs lista.json --aplicar  → grava, com cópia antes
//
// Regra, por cliente: dá baixa nas entradas "Entrada parceria…" pendentes. Se o recebido
// for MAIOR que o aberto, lança a diferença como "complemento recebido" (já pago). Se for
// MENOR, ou o cliente não for achado, não grava nada dele e avisa, para a pessoa decidir.
// Entradas pendentes do parceiro que não estão na lista continuam em aberto (aparecem no plano).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

export const normalizar = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/\s+/g, ' ').trim();

const centavos = (v) => Math.round(Number(v) * 100);

/**
 * Plano puro (sem banco). `pendentes`: [{ id, client_id, cliente, valor }] em aberto do parceiro.
 * `clientes`: [{ id, nome, case_id }] da parceria. `pagosNaData`: entradas já pagas na data do
 * recebimento (rodar de novo não baixa nem lança outra vez). Devolve o que fazer e o que pede decisão.
 */
export function planejarBaixa(recebidos, pendentes, clientes, pagosNaData = []) {
  const porNome = new Map(clientes.map((c) => [normalizar(c.nome), c]));
  const usados = new Set();
  const itens = [];
  for (const r of recebidos) {
    const cli = porNome.get(normalizar(r.cliente));
    if (!cli) { itens.push({ cliente: r.cliente, recebido: Number(r.valor), acao: 'decidir', motivo: 'cliente não achado na parceria' }); continue; }
    usados.add(cli.id);
    const abertos = pendentes.filter((p) => p.client_id === cli.id);
    const aberto = abertos.reduce((s, p) => s + centavos(p.valor), 0);
    const jaPago = pagosNaData.filter((p) => p.client_id === cli.id).reduce((s, p) => s + centavos(p.valor), 0);
    const recebido = centavos(r.valor) - jaPago;
    const base = { cliente: cli.nome, client_id: cli.id, case_id: cli.case_id, recebido: recebido / 100, aberto: aberto / 100, baixar: abertos.map((p) => p.id) };
    if (jaPago > 0 && recebido <= 0) { itens.push({ ...base, recebido: 0, acao: 'ja_baixado', baixar: [], motivo: 'já baixado nesta data' }); continue; }
    if (recebido < aberto) itens.push({ ...base, acao: 'decidir', baixar: [], motivo: 'recebido menor que o aberto no CRM' });
    else if (recebido === aberto) itens.push({ ...base, acao: 'baixar', complemento: 0 });
    else itens.push({ ...base, acao: 'baixar', complemento: (recebido - aberto) / 100,
      motivo: aberto === 0 ? 'nada em aberto no CRM: lança tudo como recebido' : 'recebido maior que o aberto: lança a diferença' });
  }
  const continuamAbertos = pendentes.filter((p) => !usados.has(p.client_id));
  const total = itens.filter((i) => i.acao === 'baixar').reduce((s, i) => s + centavos(i.recebido), 0) / 100;
  return { itens, continuamAbertos, total };
}

async function main() {
  const [arquivo, ...flags] = process.argv.slice(2);
  if (!arquivo) { console.error('Uso: node scripts/baixa-entrada-parceria.mjs lista.json [--aplicar]'); process.exit(1); }
  const aplicar = flags.includes('--aplicar');
  const entrada = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entrada.data || '')) throw new Error('"data" deve ser AAAA-MM-DD');

  const { default: dotenv } = await import('dotenv');
  dotenv.config();
  const mysql = (await import('mysql2/promise')).default;
  const c = await mysql.createConnection(process.env.DATABASE_URL || {
    host: process.env.DB_HOST, user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
  });
  const q = async (s, p) => (await c.query(s, p))[0];

  const [parceiro] = await q('SELECT id, name FROM partners WHERE name = ?', [entrada.parceiro]);
  if (!parceiro) throw new Error(`Parceiro não achado: ${entrada.parceiro}`);
  const clientes = (await q(
    `SELECT cl.id, cl.name AS nome, MAX(ca.id) AS case_id FROM cases ca JOIN clients cl ON cl.id = ca.client_id
      WHERE ca.partner_id = ? GROUP BY cl.id, cl.name`, [parceiro.id])).map((r) => ({ ...r, case_id: Number(r.case_id) }));
  const pendentes = await q(
    `SELECT f.id, f.client_id, cl.name AS cliente, f.valor FROM financial_records f JOIN clients cl ON cl.id = f.client_id
      WHERE f.tipo = 'receita' AND f.status = 'pendente' AND f.description LIKE ?`, [`Entrada parceria ${parceiro.name}%`]);
  const pagosNaData = await q(
    `SELECT id, client_id, valor FROM financial_records
      WHERE tipo = 'receita' AND status = 'pago' AND DATE(paid_at) = ? AND description LIKE ?`, [entrada.data, `Entrada parceria ${parceiro.name}%`]);

  const plano = planejarBaixa(entrada.recebidos, pendentes, clientes, pagosNaData);
  const brl = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  console.log(`\nParceiro: ${parceiro.name} · data do recebimento: ${entrada.data}\n`);
  for (const i of plano.itens) {
    const extra = i.complemento ? ` + complemento ${brl(i.complemento)}` : '';
    const rotulo = { baixar: 'BAIXA  ', decidir: 'DECIDIR', ja_baixado: 'FEITO  ' }[i.acao];
    console.log(`${rotulo} ${i.cliente}: recebido ${brl(i.recebido)}, aberto ${brl(i.aberto ?? 0)}${extra}${i.motivo ? ` (${i.motivo})` : ''}`);
  }
  for (const p of plano.continuamAbertos) console.log(`ABERTO  ${p.cliente}: ${brl(p.valor)} (não está na lista, continua em aberto)`);
  console.log(`\nTotal a baixar: ${brl(plano.total)}`);

  if (!aplicar) { console.log('\nSó conferência. Para gravar: acrescente --aplicar.'); await c.end(); return; }
  if (plano.itens.some((i) => i.acao === 'decidir')) throw new Error('Há itens para DECIDIR: ajuste a lista antes de aplicar.');

  const ids = plano.itens.flatMap((i) => i.baixar);
  const copia = ids.length ? await q('SELECT * FROM financial_records WHERE id IN (?)', [ids]) : [];
  const pasta = path.join(os.homedir(), 'backups'); fs.mkdirSync(pasta, { recursive: true });
  const arqCopia = path.join(pasta, `baixa-parceria-${Date.now()}.json`);
  const novos = [];
  await c.beginTransaction();
  try {
    const pagoEm = `${entrada.data} 12:00:00`;
    if (ids.length) await q("UPDATE financial_records SET status = 'pago', paid_at = ? WHERE id IN (?) AND status = 'pendente'", [pagoEm, ids]);
    for (const i of plano.itens.filter((x) => x.complemento > 0)) {
      const r = await q(
        `INSERT INTO financial_records (user_id, client_id, case_id, tipo, description, valor, status, due_date, paid_at)
         VALUES (1, ?, ?, 'receita', ?, ?, 'pago', ?, ?)`,
        [i.client_id, i.case_id, `Entrada parceria ${parceiro.name} — ${i.cliente} (complemento recebido)`, i.complemento, entrada.data, pagoEm]);
      novos.push(r.insertId);
    }
    await c.commit();
  } catch (e) { await c.rollback(); throw e; }
  fs.writeFileSync(arqCopia, JSON.stringify({ antes: copia, novos }, null, 2));
  console.log(`\nGravado: ${ids.length} baixa(s) e ${novos.length} complemento(s). Cópia de antes: ${arqCopia}`);
  console.log(`Para desfazer: UPDATE financial_records SET status='pendente', paid_at=NULL WHERE id IN (${ids.join(',') || 0}); DELETE FROM financial_records WHERE id IN (${novos.join(',') || 0});`);
  await c.end();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
