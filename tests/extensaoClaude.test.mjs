// Extensão do CRM para o Claude Desktop (28/11/2026): cliente da API e ferramentas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { criarCrm } from '../extensao-claude/server/crm.js';
import { FERRAMENTAS } from '../extensao-claude/server/ferramentas.js';
import { INSTRUCOES } from '../extensao-claude/server/instrucoes.js';

function fetchFalso(resposta = { status: 200, corpo: { ok: true } }) {
  const chamadas = [];
  const f = async (url, init) => {
    chamadas.push({ url, init });
    return { ok: resposta.status < 400, status: resposta.status, json: async () => resposta.corpo };
  };
  return { f, chamadas };
}

test('envia a chave no cabeçalho e monta a consulta sem campos vazios', async () => {
  const { f, chamadas } = fetchFalso();
  const crm = criarCrm({ url: 'https://crm.exemplo/', chave: 'crm_abc123456789012345', fetch: f });
  await crm.get('/identificar', { texto: '5001234-56.2026.8.08.0024', nome: '' });
  assert.equal(chamadas[0].url, 'https://crm.exemplo/api/claude/identificar?texto=5001234-56.2026.8.08.0024');
  assert.equal(chamadas[0].init.headers.Authorization, 'Bearer crm_abc123456789012345');
});

test('sem chave ou sem endereço: mensagem clara, sem chamar o CRM', async () => {
  const { f, chamadas } = fetchFalso();
  await assert.rejects(() => criarCrm({ url: 'https://x', chave: '', fetch: f }).get('/eu'), /Configurações → Claude/);
  await assert.rejects(() => criarCrm({ url: '', chave: 'crm_x', fetch: f }).get('/eu'), /endereço do CRM/);
  assert.equal(chamadas.length, 0);
});

test('erro do CRM vira a mensagem do CRM; rede fora vira aviso em português', async () => {
  const { f } = fetchFalso({ status: 401, corpo: { error: 'Chave do Claude inválida ou revogada. Gere outra no CRM.' } });
  await assert.rejects(() => criarCrm({ url: 'https://x', chave: 'crm_abcdefghijklmnopqrs', fetch: f }).get('/eu'), /revogada/);
  const semRede = async () => { throw new Error('ECONNREFUSED'); };
  await assert.rejects(() => criarCrm({ url: 'https://x', chave: 'crm_abcdefghijklmnopqrs', fetch: semRede }).get('/eu'), /Não consegui falar com o CRM/);
});

test('caminho /api/ vai direto, com o cabeçalho de confirmação só quando confirmado', async () => {
  const { f, chamadas } = fetchFalso();
  const crm = criarCrm({ url: 'https://crm.exemplo', chave: 'crm_abc123456789012345', fetch: f });
  await crm.api('patch', '/api/cases/12/production-stage', { corpo: { stage: 'aguardando_protocolo' } });
  assert.equal(chamadas[0].url, 'https://crm.exemplo/api/cases/12/production-stage');
  assert.equal(chamadas[0].init.method, 'PATCH');
  assert.equal(chamadas[0].init.body, '{"stage":"aguardando_protocolo"}');
  assert.equal(chamadas[0].init.headers['X-Claude-Confirmado'], undefined);
  await crm.api('DELETE', '/api/documents/3', { confirmado: true });
  assert.equal(chamadas[1].init.headers['X-Claude-Confirmado'], 'sim');
  assert.equal(chamadas[1].init.body, undefined);
});

test('CRM pedindo confirmação (428) vira aviso claro para o Claude perguntar', async () => {
  const { f } = fetchFalso({ status: 428, corpo: { error: 'Excluir pede confirmação.' } });
  const crm = criarCrm({ url: 'https://x', chave: 'crm_abcdefghijklmnopqrs', fetch: f });
  await assert.rejects(() => crm.api('DELETE', '/api/cases/1'), /^Error: PRECISA DE CONFIRMAÇÃO: Excluir pede confirmação/);
});

test('ferramentas batem com o manifesto; as de consulta só leem', async () => {
  const manifesto = JSON.parse(fs.readFileSync('extensao-claude/manifest.json', 'utf8'));
  assert.deepEqual(FERRAMENTAS.map((x) => x.nome).sort(), manifesto.tools.map((x) => x.name).sort());
  assert.equal(manifesto.version, JSON.parse(fs.readFileSync('extensao-claude/package.json', 'utf8')).version);
  const chamadas = [];
  // Consultas leem por GET; conferir citações, fundamentos e o Cérebro usam POST, mas só leem.
  const LEITURA_POR_POST = ['/api/leis/conferir', '/api/leis/fundamentos', '/api/cerebro/perguntar', '/api/claude/defesas/detectar'];
  const crm = {
    get: async (c, q) => { chamadas.push(['GET', c, q]); return {}; },
    api: async (m, c) => { if (m !== 'GET' && !LEITURA_POR_POST.includes(c)) throw new Error('consulta não grava'); return []; },
  };
  for (const f of FERRAMENTAS.filter((x) => x.somenteLeitura)) {
    await f.executar(crm, { caso_id: 7, cliente_id: 1, texto: 't', nome: 'n', grupo: 'cases', busca: 'b', inicio: '2026-12-01', dias: 15, pergunta: 'p' });
  }
  assert.ok(chamadas.some((c) => c[1] === '/casos/7'));
  assert.ok(chamadas.some((c) => c[1] === '/rotas' && c[2].grupo === 'cases'));
  assert.deepEqual(FERRAMENTAS.filter((x) => !x.somenteLeitura).map((x) => x.nome).sort(), ['crm_chamar', 'crm_enviar_arquivo', 'crm_lancar_tempo', 'crm_preparar_mensagem', 'crm_preparar_protocolo', 'crm_registrar_defesa', 'crm_registrar_licao', 'crm_registrar_protocolo', 'crm_tratar_prazos']);
  assert.equal(manifesto.user_config.chave.sensitive, true, 'a chave fica guardada como segredo no Claude Desktop');
});

test('crm_chamar: só caminhos da API; confirmado só com true de verdade', async () => {
  const chamar = FERRAMENTAS.find((x) => x.nome === 'crm_chamar');
  const feitas = [];
  const crm = { api: async (m, c, o) => { feitas.push([m, c, o]); return { ok: true }; } };
  assert.throws(() => chamar.executar(crm, { metodo: 'GET', caminho: 'https://outro.site/x' }), /\/api\//);
  await chamar.executar(crm, { metodo: 'DELETE', caminho: '/api/cases/1', confirmado: 'true' });
  assert.equal(feitas[0][2].confirmado, false, 'texto "true" não conta como sim');
  await chamar.executar(crm, { metodo: 'DELETE', caminho: '/api/cases/1', confirmado: true });
  assert.equal(feitas[1][2].confirmado, true);
});

test('crm_enviar_arquivo: lê o arquivo do computador e guarda no cliente, ligado ao caso', async () => {
  const enviar = FERRAMENTAS.find((x) => x.nome === 'crm_enviar_arquivo');
  const feitas = [];
  const crm = { api: async (m, c, o) => { feitas.push([m, c, o]); return { id: 55, name: o.corpo.name, folder: o.corpo.folder }; } };
  const fsFalso = { stat: async () => ({ size: 3 }), readFile: async () => Buffer.from('abc') };
  const r = await enviar.executar(crm, { arquivo: 'C:\\pecas\\Inicial Maria.docx', cliente_id: 9, caso_id: 12 }, fsFalso);
  assert.deepEqual(r, { ok: true, documento_id: 55, nome: 'Inicial Maria.docx', pasta: 'processos' });
  const corpo = feitas[0][2].corpo;
  assert.equal(feitas[0][1], '/api/documents');
  assert.equal(corpo.file_base64, Buffer.from('abc').toString('base64'));
  assert.equal(corpo.case_id, 12);
  assert.match(corpo.mime, /wordprocessingml/);
  const grande = { stat: async () => ({ size: 16 * 1024 * 1024 }), readFile: async () => { throw new Error('não devia ler'); } };
  await assert.rejects(() => enviar.executar(crm, { arquivo: 'x.pdf', cliente_id: 9 }, grande), /15 MB/);
  const sumiu = { stat: async () => { throw new Error('ENOENT'); } };
  await assert.rejects(() => enviar.executar(crm, { arquivo: 'y.pdf', cliente_id: 9 }, sumiu), /Não achei/);
});

test('instruções: identificar o caso, não inventar, registrar sozinho e pedir o sim antes do que é sensível', () => {
  assert.match(INSTRUCOES, /crm_identificar_caso/);
  assert.match(INSTRUCOES, /nunca invente/i);
  assert.match(INSTRUCOES, /crm_preparar_protocolo/); assert.match(INSTRUCOES, /crm_registrar_protocolo/);
  assert.match(INSTRUCOES, /enviar mensagem a cliente/);
  assert.match(INSTRUCOES, /Nunca use confirmado = true por conta própria/);
});

// Regras do escritório para ação bancária (11/12/2026, texto da Jessica): o Claude busca antes de redigir.
test('crm_regras_acao_bancaria: devolve as 14 regras sem chamar o CRM e as instruções mandam usar', async () => {
  const { FERRAMENTAS_CONECTOR } = await import('../extensao-claude/server/ferramentas.js');
  const { INSTRUCOES_CONECTOR } = await import('../extensao-claude/server/instrucoes.js');
  for (const lista of [FERRAMENTAS, FERRAMENTAS_CONECTOR]) {
    const f = lista.find((x) => x.nome === 'crm_regras_acao_bancaria');
    assert.ok(f && f.somenteLeitura);
    const crm = { get: async () => { throw new Error('não chama o CRM'); }, api: async () => { throw new Error('não chama o CRM'); } };
    const r = await f.executar(crm, {});
    for (let i = 1; i <= 14; i++) assert.match(r.regras, new RegExp(`^${i}\. `, 'm'), `falta a regra ${i}`);
    assert.match(r.regras, /JUIZADO ESPECIAL CÍVEL/);
    assert.match(r.regras, /17\.184\.037\/0001-10/);
    assert.match(r.regras, /NÃO incluir a seção "DAS PROVAS"/);
    assert.match(r.regras, /não reconhece/);
  }
  for (const txt of [INSTRUCOES, INSTRUCOES_CONECTOR]) assert.match(txt, /crm_regras_acao_bancaria/);
});
