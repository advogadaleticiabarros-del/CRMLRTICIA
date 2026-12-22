// O escritório pelo Claude (ficha, WhatsApp, prazos, financeiro) — 22/12/2026. Do MCP ao
// banco, com uma chave do Claude. Dados FICTÍCIOS. Sem banco neste ambiente, pula.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FERRAMENTAS, FERRAMENTAS_CONECTOR } from '../extensao-claude/server/ferramentas.js';
import { FERRAMENTAS_ESCRITORIO, enxugarFicha } from '../extensao-claude/server/escritorio.js';
import { criarCrm } from '../extensao-claude/server/crm.js';
const { db } = await import('../dist/config/database.js');
const { createApp } = await import('../dist/app.js');
const { TERMOS_VERSAO } = await import('../dist/services/termos.js');
const { servicoChavesClaude } = await import('../dist/services/chavesClaudeMysql.js');

test('as ferramentas valem na extensão e no conector; só duas gravam', () => {
  for (const f of FERRAMENTAS_ESCRITORIO) for (const l of [FERRAMENTAS, FERRAMENTAS_CONECTOR]) assert.ok(l.some((x) => x.nome === f.nome), f.nome);
  assert.deepEqual(FERRAMENTAS_ESCRITORIO.filter((f) => !f.somenteLeitura).map((f) => f.nome), ['crm_preparar_mensagem', 'crm_tratar_prazos']);
});

test('a ficha não leva CPF, telefone, e-mail nem endereço; diz só o que falta', () => {
  const r = enxugarFicha({ cliente: { id: 1, name: 'Fulana Teste', cpf_cnpj: '000.111.222-33', phone: '27999990000', email: 'x@y.z', address: null }, prazos: [{ id: 1, status: 'cumprido' }, { id: 2, status: 'pendente', deadline_date: '2026-12-30T12:00:00Z' }] });
  assert.doesNotMatch(JSON.stringify(r), /000\.111|27999990000|x@y\.z/);
  assert.deepEqual(r.cliente.falta_no_cadastro, ['endereço']); assert.deepEqual(r.prazos_pendentes.map((p) => p.prazo_id), [2]);
});

test('do Claude ao banco: ficha, conversa, rascunho, prazos e financeiro', async (t) => {
  let admin;
  try { [[admin]] = await db.query("SELECT id FROM users WHERE role = 'admin' AND active = 1 ORDER BY id LIMIT 1"); } catch (e) { t.skip(`banco indisponível: ${e.message}`); return; }
  if (!admin) { t.skip('nenhum admin'); return; }
  await db.query('UPDATE users SET termos_versao = ? WHERE id = ?', [TERMOS_VERSAO, admin.id]);
  const server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  const FONE = '5500900000201', ids = {};
  try {
    ids.cl = (await db.query("INSERT INTO clients (created_by, name, phone) VALUES (?, 'Zilda Fictícia do Claude', '(00) 90000-0201')", [admin.id]))[0].insertId;
    ids.ca = (await db.query("INSERT INTO cases (user_id, client_id, title, legal_area, status) VALUES (?, ?, 'Caso fictício', 'civel', 'ativo')", [admin.id, ids.cl]))[0].insertId;
    ids.lp = (await db.query("INSERT INTO legal_processes (client_id, case_id, process_number, court, court_alias) VALUES (?, ?, '5099971-11.2026.8.08.0012', 'TJES', 'tjes')", [ids.cl, ids.ca]))[0].insertId;
    await db.query("INSERT INTO whatsapp_messages (message_id, phone, client_id, from_me, body, msg_time) VALUES (?, ?, ?, 0, 'Mandei o documento ontem', NOW())", [`mcp-${Date.now()}`, FONE, ids.cl]);
    const prazo = async (d) => (await db.query("INSERT INTO deadlines (user_id, client_id, case_id, description, deadline_date, priority, status) VALUES (?, ?, ?, 'Réplica fictícia', NOW() + INTERVAL ? DAY, 'alta', 'pendente')", [admin.id, ids.cl, ids.ca, d]))[0].insertId;
    const intim = async (dias) => (await db.query("INSERT INTO detected_deadlines (process_id, client_id, movement_text, suggested_type, suggested_days, start_date, status) VALUES (?, ?, 'Intimação fictícia', 'Réplica', ?, CURDATE(), 'a_confirmar')", [ids.lp, ids.cl, dias]))[0].insertId;
    const p1 = await prazo(-3), p2 = await prazo(5), i1 = await intim(null), i2 = await intim(null);
    const tarefa = (await db.query("INSERT INTO tasks (user_id, client_id, title, status, priority, detected_deadline_id) VALUES (?, ?, 'Analisar fictícia', 'pendente', 'alta', ?)", [admin.id, ids.cl, i1]))[0].insertId;
    const chave = await servicoChavesClaude.criar(admin.id, 'Teste do escritório'); ids.chave = chave.id;
    const crm = criarCrm({ url: `http://127.0.0.1:${server.address().port}`, chave: chave.chave });
    const usar = (nome, a = {}) => FERRAMENTAS_CONECTOR.find((f) => f.nome === nome).executar(crm, a);

    const ficha = await usar('crm_ficha_do_cliente', { nome: 'Zilda Fictícia' });
    assert.equal(ficha.cliente.cliente_id, ids.cl); assert.equal(ficha.casos.length, 1); assert.equal(ficha.prazos_pendentes.length, 2);
    assert.equal((await usar('crm_ficha_do_cliente', { nome: 'Ninguém Com Esse Nome' })).achou, false);

    const conversa = await usar('crm_conversa_whatsapp', { cliente_id: ids.cl });
    assert.equal(conversa.mensagens.at(-1).texto, 'Mandei o documento ontem'); assert.equal(conversa.final_do_telefone, '0201');
    const m = await usar('crm_preparar_mensagem', { telefone: '00 90000-0201', texto: 'Recebemos, obrigada.', contexto: 'Confirmar o documento' });
    assert.equal(m.enviado, false);
    const [[r]] = await db.query('SELECT status, agente, phone FROM atendente_rascunhos WHERE id = ?', [m.rascunho_id]);
    assert.deepEqual({ ...r }, { status: 'pendente', agente: 'claude', phone: FONE });
    await assert.rejects(() => usar('crm_conversa_whatsapp', { telefone: '00 98888-7777' }), /Não achei conversa/);
    await assert.rejects(() => usar('crm_conversa_whatsapp', { telefone: '1' }), /Não achei conversa/, 'telefone curto não casa com ninguém');

    const pz = await usar('crm_prazos', { dias: 10 });
    assert.ok(pz.atrasados.some((x) => x.prazo_id === p1)); assert.ok(pz.proximos.some((x) => x.prazo_id === p2)); assert.ok(pz.a_confirmar.some((x) => x.intimacao_id === i1));
    await assert.rejects(() => usar('crm_tratar_prazos', { acao: 'cumprir', prazos: { lista: [p1] }, intimacoes: { lista: [i1] } }), /CONFIRMAÇÃO/, 'lote pede o sim');
    const ok = await usar('crm_tratar_prazos', { acao: 'cumprir', prazos: { lista: [p1] }, intimacoes: { lista: [i1] }, confirmado: true });
    assert.equal(ok.feitos.length, 2); assert.equal(ok.falhas.length, 0);
    const [[d]] = await db.query('SELECT status, cumprido_em FROM deadlines WHERE id = ?', [p1]); assert.equal(d.status, 'cumprido'); assert.ok(d.cumprido_em);
    assert.equal((await db.query('SELECT status FROM tasks WHERE id = ?', [tarefa]))[0][0].status, 'concluida');
    const semDias = await usar('crm_tratar_prazos', { acao: 'confirmar', intimacoes: { lista: [i2] } });
    assert.match(semDias.falhas[0], /sem dias definidos/);
    assert.equal((await db.query('SELECT status FROM detected_deadlines WHERE id = ?', [i2]))[0][0].status, 'a_confirmar');

    const fin = await usar('crm_financeiro', { meses: 2 });
    assert.equal(fin.meses.length, 4); assert.equal(fin.escopo, 'empresa'); assert.ok('total' in fin.a_receber.vencido);
    assert.ok('novos' in await usar('crm_dados_whatsapp')); assert.ok(Array.isArray((await usar('crm_cofre_de_respostas', { busca: 'xyz' })).respostas));
  } finally {
    if (ids.chave) await db.query('DELETE FROM claude_chaves WHERE id = ?', [ids.chave]).catch(() => {});
    await db.query('DELETE FROM atendente_rascunhos WHERE phone = ?', [FONE]); await db.query('DELETE FROM whatsapp_messages WHERE phone = ?', [FONE]);
    if (ids.cl) for (const tb of ['tasks', 'deadlines', 'detected_deadlines', 'legal_processes', 'cases']) await db.query(`DELETE FROM ${tb} WHERE client_id = ?`, [ids.cl]).catch(() => {});
    if (ids.cl) await db.query('DELETE FROM clients WHERE id = ?', [ids.cl]).catch(() => {});
    await new Promise((r) => server.close(r));
  }
});
