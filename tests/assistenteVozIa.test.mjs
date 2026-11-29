// Assistente de voz com IA no entendimento (29/11/2026): a IA escolhe as consultas do CRM
// (só leitura) e escreve a resposta com os dados que voltaram. Financeiro só para admin.
import { test } from 'node:test';
import assert from 'node:assert';
import { criarAgenteVoz, ferramentasPara, montarResposta, compactar, promptSistema } from '../dist/services/assistenteVozIa.js';

const HOJE = '2026-11-29';
const repo = {
  clientes: async () => [{ id: 1, name: 'Maria Aparecida da Silva' }, { id: 2, name: 'João Pedro Lima' }],
  agenda: async (de, ate) => [{ data: de, hora: '09:00', tipo: 'audiencia', titulo: `Audiência ${de}..${ate}`, local: null }],
  prazos: async () => [],
  casosDoCliente: async (id) => [{ caso_id: 10 + id, titulo: 'Ação trabalhista', cliente: 'x', processos: ['1'], prazos_abertos: 1 }],
  resumoCaso: async (id) => ({ caso_id: id, titulo: 'Ação trabalhista', processos: [{ numero: '000', juizo: '1ª Vara', classe: 'RT', fase: 'x', ultima_movimentacao: '2026-11-27' }], prazos_abertos: [], ultimas_movimentacoes: [] }),
  andamento: async () => [],
  processosPorNumero: async () => [],
  aReceber: async () => ({ aReceber: 100, qtd: 1, vencidoTotal: 0, vencidos: [], proximos: [] }),
  contasAPagar: async () => [],
  numeros: async () => ({ clientes: 1 }),
  intimacoes: async () => ({ total: 0, itens: [] }),
};

/** Simula a OpenAI: devolve as respostas da fila, guardando o que recebeu. */
function chatFalso(fila) {
  const recebido = [];
  return { recebido, chat: async (body) => { recebido.push(JSON.parse(JSON.stringify(body))); return fila.shift(); } };
}
const chamada = (id, name, args) => ({ tool_calls: [{ id, function: { name, arguments: JSON.stringify(args) } }] });

test('financeiro só aparece nas ferramentas da admin', () => {
  const nomes = (r) => ferramentasPara(r).map((f) => f.function.name);
  assert.ok(nomes('admin').includes('a_receber'));
  assert.ok(!nomes('estagiario').includes('a_receber'));
  assert.ok(!nomes('advogado').includes('contas_a_pagar'));
});

test('a IA busca o cliente, consulta o caso e responde com o JSON; links só de casos consultados', async () => {
  const { chat, recebido } = chatFalso([
    chamada('a', 'buscar_cliente', { nome: 'maira aparecida' }),
    chamada('b', 'casos_do_cliente', { cliente_id: 1 }),
    { content: '{"fala":"O caso da Maria Aparecida é uma ação trabalhista, com um prazo aberto.","detalhes":["Caso #11 · Ação trabalhista"],"casos":[11, 999]}' },
  ]);
  const r = await criarAgenteVoz({ repo, hoje: () => HOJE, chat })('como tá o caso da maira?', { id: 1, role: 'admin', name: 'Letícia' });
  assert.match(r.fala, /Maria Aparecida/);
  assert.deepStrictEqual(r.ferramentas, ['buscar_cliente', 'casos_do_cliente']);
  assert.deepStrictEqual(r.links, [{ tipo: 'caso', id: 11, rotulo: 'Ação trabalhista' }]);
  assert.deepStrictEqual(r.contexto, { cliente_id: 1, caso_id: 11 });
  // o resultado da busca voltou para a IA
  assert.match(recebido[1].messages.at(-1).content, /Maria Aparecida da Silva/);
});

test('estagiária pedindo financeiro: a consulta é recusada mesmo se a IA tentar', async () => {
  const { chat, recebido } = chatFalso([chamada('a', 'a_receber', { de: HOJE, ate: HOJE }), { content: '{"fala":"Não tenho acesso ao financeiro.","detalhes":[],"casos":[]}' }]);
  const r = await criarAgenteVoz({ repo, hoje: () => HOJE, chat })('quanto vou receber?', { id: 5, role: 'estagiario' });
  assert.match(recebido[1].messages.at(-1).content, /não permitida/);
  assert.deepStrictEqual(r.ferramentas, []);
  assert.ok(!recebido[0].tools.some((t) => t.function.name === 'a_receber'));
});

test('memória: o último cliente e as últimas trocas vão para a IA', async () => {
  const { chat, recebido } = chatFalso([{ content: '{"fala":"ok","detalhes":[],"casos":[]}' }]);
  await criarAgenteVoz({ repo, hoje: () => HOJE, chat })('e os prazos dela?', { id: 1, role: 'admin' }, { cliente_id: 1 }, [{ pergunta: 'caso da Maria', fala: 'É uma ação trabalhista.' }]);
  const msgs = recebido[0].messages;
  assert.match(msgs[0].content, /Maria Aparecida da Silva \(cliente_id 1/);
  assert.deepStrictEqual(msgs.slice(1).map((m) => m.role), ['user', 'assistant', 'user']);
});

test('período inválido vira hoje; laço de ferramentas tem limite', async () => {
  const sempreChama = { recebido: [], chat: async () => chamada('x', 'agenda', { de: 'amanhã', ate: '' }) };
  await assert.rejects(criarAgenteVoz({ repo, hoje: () => HOJE, chat: sempreChama.chat })('agenda', { id: 1, role: 'admin' }), /não concluiu/);
});

test('resposta em texto solto também serve, sem símbolos de markdown', () => {
  const r = montarResposta('**Amanhã** você tem uma audiência.', ['agenda'], new Map(), {});
  assert.strictEqual(r.fala, 'Amanhã você tem uma audiência.');
  assert.strictEqual(r.assunto, 'agenda');
});

test('o que volta para a IA é cortado (menos tokens)', () => {
  const grande = Array.from({ length: 100 }, (_, i) => ({ i, texto: 'x'.repeat(1000) }));
  const s = compactar(grande);
  assert.ok(s.length <= 6001);
  assert.ok(JSON.parse(s.endsWith('…') ? '[]' : s));
});

test('prompt: português, sem inventar, datas e JSON', () => {
  const p = promptSistema({ id: 1, role: 'admin', name: 'Letícia' }, HOJE, {}, null);
  assert.match(p, /domingo, 2026-11-29/);
  assert.match(p, /Nunca invente/);
  assert.match(p, /português do Brasil/);
  assert.match(p, /SOMENTE com JSON/);
});

// Print da Jessica (29/11): a IA devolveu as consultas como TEXTO ("functions.areceber{...}")
// em vez de tool_calls, e a tela mostrou o texto cru com chaves.
const VAZADO = '{"de":"2026-11-30","ate":"2026-11-30"} 代.functions.areceber{"de":"2026-11-30","ate":"2026-11-30"} 代.functions.contasapagar {"de":"2026-11-30","ate":"2026-11-30"} {"fala":"Você quer consultar o financeiro? Posso verificar o que temos a receber ou as contas a pagar. Qual dos dois?","detalhes":[],"casos":[]}';

test('consulta vazada como texto é executada de verdade e a resposta final sai limpa', async () => {
  const { chat, recebido } = chatFalso([
    { content: VAZADO },
    { content: '{"fala":"Este mês há 1.030 reais a receber e 429 reais a pagar.","detalhes":[],"casos":[]}' },
  ]);
  const r = await criarAgenteVoz({ repo, hoje: () => HOJE, chat })('como está o financeiro?', { id: 1, role: 'admin' });
  assert.deepStrictEqual(r.ferramentas, ['a_receber', 'contas_a_pagar']);
  assert.match(r.fala, /1\.030 reais a receber/);
  assert.strictEqual(recebido.length, 2); // os resultados voltaram à IA
});

test('nunca fala nem mostra texto técnico (chaves, functions.)', () => {
  const r = montarResposta('{"de":"2026-11-30"} 代.functions.x{"a":1} sem fala', [], new Map(), {});
  assert.ok(!/[{}]|functions\./.test(r.fala), r.fala);
  const ok = montarResposta('lixo antes {"fala":"Tudo certo.","detalhes":[],"casos":[]}', [], new Map(), {});
  assert.strictEqual(ok.fala, 'Tudo certo.');
});

test('prompt: pergunta ampla busca tudo em vez de perguntar de volta', () => {
  const p = promptSistema({ id: 1, role: 'admin' }, HOJE, {}, null);
  assert.match(p, /financeiro/i);
  assert.match(p, /não pergunte/i);
});
