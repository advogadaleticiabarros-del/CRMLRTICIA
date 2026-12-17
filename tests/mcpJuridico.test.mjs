// MCP jurídico, fase 1 (17/12/2026): ferramentas próprias para o que o CRM já tinha,
// cada pedido marcado com a ferramenta (painel de desempenho) e o contador de tempo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarCrm } from '../extensao-claude/server/crm.js';
import { FERRAMENTAS, FERRAMENTAS_CONECTOR } from '../extensao-claude/server/ferramentas.js';
import { INSTRUCOES } from '../extensao-claude/server/instrucoes.js';
import { criarServidorMcp } from '../dist/services/mcpServidor.js';

const f = (nome) => FERRAMENTAS.find((x) => x.nome === nome);

function crmFalso(resposta = {}) {
  const chamadas = [];
  return {
    chamadas,
    api: async (metodo, caminho, o = {}) => { chamadas.push({ metodo, caminho, ...o }); return typeof resposta === 'function' ? resposta(caminho) : resposta; },
    get: async (caminho, consulta) => { chamadas.push({ metodo: 'GET', caminho, consulta }); return resposta; },
  };
}

const NOVAS = ['crm_conferir_citacoes', 'crm_pesquisar_lei', 'crm_perguntar_cerebro', 'crm_modelos_de_peca', 'crm_intimacoes',
  'crm_calcular_prazo', 'crm_agenda', 'crm_registrar_licao', 'crm_meu_desempenho', 'crm_lancar_tempo'];

test('as 10 ferramentas novas estão na extensão e no conector por login', () => {
  for (const n of NOVAS) {
    assert.ok(f(n), `extensão: ${n}`);
    assert.ok(FERRAMENTAS_CONECTOR.find((x) => x.nome === n), `conector: ${n}`);
  }
  assert.equal(new Set(FERRAMENTAS.map((x) => x.nome)).size, FERRAMENTAS.length, 'nomes repetidos');
});

test('só gravam as que registram trabalho; o resto é leitura', () => {
  const gravam = NOVAS.filter((n) => !f(n).somenteLeitura).sort();
  assert.equal(f('crm_dossie_da_proxima_peca').somenteLeitura, true);
  assert.equal(f('crm_defesas_do_reu').somenteLeitura, true);
  assert.equal(f('crm_registrar_defesa').somenteLeitura, false);
  assert.deepEqual(gravam, ['crm_lancar_tempo', 'crm_registrar_licao']);
});

test('conferir citações manda o texto da peça ao acervo de leis', async () => {
  const crm = crmFalso({ ok: true });
  await f('crm_conferir_citacoes').executar(crm, { texto: 'art. 42, parágrafo único, do CDC' });
  assert.deepEqual(crm.chamadas[0], { metodo: 'POST', caminho: '/api/leis/conferir', corpo: { texto: 'art. 42, parágrafo único, do CDC' } });
});

test('pesquisar lei: busca, dispositivo ou fundamentos do caso', async () => {
  const crm = crmFalso({});
  const p = f('crm_pesquisar_lei');
  await p.executar(crm, { busca: 'art. 14 CDC' });
  await p.executar(crm, { dispositivo_id: 'cdc:art14' });
  await p.executar(crm, { caso: 'Descontos de consignado não contratado no benefício do INSS.', area: 'consumidor' });
  assert.equal(crm.chamadas[0].caminho, '/api/leis/buscar');
  assert.equal(crm.chamadas[0].consulta.limite, 15);
  assert.equal(crm.chamadas[1].caminho, '/api/leis/dispositivo/cdc%3Aart14');
  assert.equal(crm.chamadas[2].caminho, '/api/leis/fundamentos');
  await assert.rejects(() => p.executar(crm, {}), /busca/);
});

test('modelos: a lista vem enxuta (sem o texto) e com limite', async () => {
  const lista = Array.from({ length: 50 }, (_, i) => ({ id: i + 1, titulo: `M${i}`, area: 'consumidor', conteudo: 'x'.repeat(5000), fundamentos: 'y' }));
  const crm = crmFalso(lista);
  const r = await f('crm_modelos_de_peca').executar(crm, { busca: 'réplica' });
  assert.equal(r.length, 30);
  assert.equal(r[0].conteudo, undefined);
  const crm2 = crmFalso({ id: 7, conteudo: 'texto' });
  await f('crm_modelos_de_peca').executar(crm2, { modelo_id: 7 });
  assert.equal(crm2.chamadas[0].caminho, '/api/peca-modelos/7');
});

test('intimações: não lidas por padrão, com limite; MNI só quando pedido', async () => {
  const crm = crmFalso([]);
  await f('crm_intimacoes').executar(crm, { busca: '5001234-56' });
  assert.deepEqual(crm.chamadas[0].consulta, { situacao: 'nao_lidas', q: '5001234-56', limite: 30 });
  await f('crm_intimacoes').executar(crm, { pendentes_no_tribunal: true });
  assert.equal(crm.chamadas[1].caminho, '/api/andamentos/intimacoes');
});

test('prazo: dias úteis e suspensão por padrão; corridos quando pedido; data inválida não chama', async () => {
  const crm = crmFalso({});
  await f('crm_calcular_prazo').executar(crm, { inicio: '2026-12-01', dias: 15 });
  assert.deepEqual(crm.chamadas[0].consulta, { inicio: '2026-12-01', dias: 15, uteis: '1', suspensao: '1' });
  await f('crm_calcular_prazo').executar(crm, { inicio: '2026-12-01', dias: 10, dias_corridos: true, sem_suspensao: true });
  assert.deepEqual(crm.chamadas[1].consulta, { inicio: '2026-12-01', dias: 10, uteis: '0', suspensao: '0' });
  assert.throws(() => f('crm_calcular_prazo').executar(crm, { inicio: '01/12/2026', dias: 15 }), /AAAA-MM-DD/);
});

test('agenda: período padrão de 14 dias e resposta enxuta', async () => {
  const crm = crmFalso([{ id: 1, title: 'Audiência', event_type: 'audiencia', start_datetime: 'a', end_datetime: 'b', description: 'longa', client_name: 'X' }]);
  const r = await f('crm_agenda').executar(crm, { de: '2026-12-17' });
  assert.deepEqual(crm.chamadas[0].consulta, { start: '2026-12-17 00:00:00', end: '2026-12-31 23:59:59', type: undefined });
  assert.equal(r[0].titulo, 'Audiência');
  assert.equal(r[0].description, undefined);
});

test('lição vai para a rota do Claude, ligada à peça e ao caso', async () => {
  const crm = crmFalso({ id: 1 });
  await f('crm_registrar_licao').executar(crm, { caso_id: 3, documento_id: 9, titulo: 'T', mudou: 'M', regra: 'Regra geral para as próximas.' });
  assert.equal(crm.chamadas[0].caminho, '/api/claude/licoes');
  assert.deepEqual(crm.chamadas[0].corpo, { case_id: 3, document_id: 9, titulo: 'T', mudou: 'M', regra: 'Regra geral para as próximas.' });
});

test('tempo fora do CRM: hoje por padrão, ligado ao caso', async () => {
  const crm = crmFalso({ id: 1 });
  await f('crm_lancar_tempo').executar(crm, { minutos: 120, tipo: 'audiencia', caso_id: 4 });
  const c = crm.chamadas[0];
  assert.equal(c.caminho, '/api/atividade/ajustes');
  assert.match(c.corpo.dia, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(c.corpo.minutos, 120);
  assert.equal(c.corpo.case_id, 4);
});

test('meu desempenho: período longo não devolve a lista de dias inteira', async () => {
  const dias = Array.from({ length: 40 }, (_, i) => ({ dia: `d${i}` }));
  const crm = crmFalso({ tempo: { dias } });
  const r = await f('crm_meu_desempenho').executar(crm, { de: '2026-01-01', ate: '2026-12-01' });
  assert.equal(typeof r.tempo.dias, 'string');
  assert.equal(crm.chamadas[0].caminho, '/api/atividade/painel');
});

test('cada pedido da extensão leva o nome da ferramenta no cabeçalho', async () => {
  const chamadas = [];
  const fetch = async (url, init) => { chamadas.push(init); return { ok: true, status: 200, json: async () => ({}) }; };
  const crm = criarCrm({ url: 'https://x', chave: 'crm_abcdefghijklmnopqrs', fetch });
  await crm.get('/eu');
  await crm.comFerramenta('crm_quem_sou').get('/eu');
  assert.equal(chamadas[0].headers['X-Claude-Ferramenta'], undefined);
  assert.equal(chamadas[1].headers['X-Claude-Ferramenta'], 'crm_quem_sou');
});

test('o servidor MCP do conector usa o CRM marcado com a ferramenta chamada', async () => {
  const usados = [];
  const crm = { comFerramenta: (nome) => ({ nome }) };
  const s = criarServidorMcp({ nome: 't', versao: '1', instrucoes: '', ferramentas: [
    { nome: 'crm_teste', titulo: 'T', descricao: 'd', parametros: {}, somenteLeitura: true, executar: (c) => { usados.push(c.nome); return { ok: true }; } },
  ] });
  await s.tratar({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'crm_teste', arguments: {} } }, crm);
  assert.deepEqual(usados, ['crm_teste']);
});

test('as instruções mandam conferir citações, calcular prazo pelo CRM e lançar tempo de fora', () => {
  for (const t of ['crm_conferir_citacoes', 'crm_calcular_prazo', 'crm_registrar_licao', 'crm_lancar_tempo', 'crm_intimacoes']) {
    assert.ok(INSTRUCOES.includes(t), t);
  }
});

test('fase 2: dossiê da próxima peça pelo caso, com prazo e trechos quando pedidos', async () => {
  const crm = crmFalso({});
  await f('crm_dossie_da_proxima_peca').executar(crm, { caso_id: 12 });
  await f('crm_dossie_da_proxima_peca').executar(crm, { caso_id: 12, prazo_id: 5, trechos: true });
  assert.deepEqual(crm.chamadas[0], { metodo: 'GET', caminho: '/casos/12/proxima-peca', consulta: { prazo_id: undefined, trechos: undefined } });
  assert.deepEqual(crm.chamadas[1].consulta, { prazo_id: 5, trechos: '1' });
});

test('fase 2: defesas do réu — com texto reconhece; sem texto lista o catálogo', async () => {
  const crm = crmFalso({});
  await f('crm_defesas_do_reu').executar(crm, { texto: 'contestação...', area: 'consumidor' });
  await f('crm_defesas_do_reu').executar(crm, {});
  assert.equal(crm.chamadas[0].caminho, '/api/claude/defesas/detectar');
  assert.equal(crm.chamadas[0].metodo, 'POST');
  assert.equal(crm.chamadas[1].caminho, '/api/claude/defesas');
  assert.equal(crm.chamadas[1].metodo, 'GET');
});

test('fase 2: registrar defesa aceita lista em {lista: [...]} ou array', async () => {
  const crm = crmFalso({});
  await f('crm_registrar_defesa').executar(crm, { titulo: 'Sem certificado', resposta: 'R', sinais: { lista: ['icp-brasil'] }, fundamentos: ['MP 2.200-2'], caso_id: 3 });
  const c = crm.chamadas[0].corpo;
  assert.deepEqual(c.sinais, ['icp-brasil']);
  assert.deepEqual(c.fundamentos, ['MP 2.200-2']);
  assert.equal(c.case_id, 3);
});

test('fase 2: instruções começam pelo dossiê e mandam responder as defesas', () => {
  for (const t of ['crm_dossie_da_proxima_peca', 'crm_defesas_do_reu', 'crm_registrar_defesa']) assert.ok(INSTRUCOES.includes(t), t);
});
