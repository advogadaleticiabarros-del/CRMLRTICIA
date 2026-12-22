// Cofre de respostas da assistente — 22/12/2026. Dúvidas gerais e fontes FICTÍCIAS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerDuvida, fonteOficial, lerPesquisa, responderDuvida, numerosVieramDoCofre, notasDoCofre, MAX_PESQUISAS_DIA } from '../dist/services/cofreRespostas.js';
import { parseRespostaAtendente, alertasDaResposta } from '../dist/services/atendente.js';

const agora = new Date('2026-12-22T12:00:00Z');
const item = (x = {}) => ({ id: 1, pergunta: 'Qual o prazo para a empresa pagar a rescisão?', area: 'trabalhista', tema: 'Rescisão', resposta: 'Dez dias.', fontes: [{ titulo: 'CLT', url: 'https://www.planalto.gov.br/clt' }], situacao: 'nova', pesquisadaEm: new Date('2026-12-01T12:00:00Z'), vetor: [1, 0], ...x });
const web = (texto, url = 'https://www.planalto.gov.br/clt') => ({ output: [{ type: 'web_search_call' }, { type: 'message', content: [{ type: 'output_text', text: texto, annotations: [{ type: 'url_citation', title: 'CLT', url }] }] }] });
function montar(o = {}) {
  const feito = { pesquisas: 0, guardados: [], atualizados: [] };
  return { feito, deps: {
    agora: () => agora, itens: async () => o.itens || [], vetor: async () => o.vetor || [1, 0], mesmaDuvida: async () => o.mesma || '{"id":null}',
    pesquisar: async () => { feito.pesquisas++; return 'web' in o ? o.web : web('A empresa paga em até **dez dias** ([planalto](https://www.planalto.gov.br/clt)).'); },
    pesquisasHoje: async () => o.hoje || 0, guardar: async (d, r, vetor) => { feito.guardados.push(d); return item({ ...d, ...r, id: 9, vetor }); }, atualizar: async (id) => { feito.atualizados.push(id); },
  } };
}
const d = { pergunta: 'Em quanto tempo a empresa tem que pagar a rescisão?', area: 'trabalhista', tema: 'Rescisão' };

test('dúvida nova: pesquisa, guarda com a fonte e limpa o texto', async () => {
  const m = montar(); const r = await responderDuvida(d, m.deps);
  assert.equal(r.achou, true); assert.equal(r.reaproveitou, false); assert.equal(m.feito.guardados.length, 1);
  assert.equal(r.item.resposta, 'A empresa paga em até dez dias.'); assert.equal(r.item.fontes.length, 1);
});

test('mesma dúvida de outra pessoa: sai do cofre, sem pesquisar', async () => {
  const m = montar({ itens: [item()], mesma: '{"id": 1}' }); const r = await responderDuvida(d, m.deps);
  assert.equal(r.reaproveitou, true); assert.equal(r.item.id, 1); assert.equal(m.feito.pesquisas, 0);
  const igual = montar({ itens: [item()] }); // pergunta idêntica, sem acento: nem consulta a IA
  assert.equal((await responderDuvida({ ...d, pergunta: 'Qual o prazo para a empresa pagar a rescisao' }, igual.deps)).reaproveitou, true);
});

test('parecida mas diferente: a IA diz que não é a mesma, então pesquisa', async () => {
  const m = montar({ itens: [item()], mesma: '{"id": null}' }); await responderDuvida(d, m.deps); assert.equal(m.feito.pesquisas, 1);
  const inventado = montar({ itens: [item()], mesma: '{"id": 77}' }); await responderDuvida(d, inventado.deps); assert.equal(inventado.feito.pesquisas, 1);
});

test('bloqueada pela Dra.: não responde nem pesquisa de novo', async () => {
  const m = montar({ itens: [item({ situacao: 'bloqueada' })], mesma: '{"id":1}' }); const r = await responderDuvida(d, m.deps);
  assert.equal(r.achou, false); assert.match(r.motivo, /Dra/); assert.equal(m.feito.pesquisas, 0);
});

test('resposta com mais de 180 dias é pesquisada de novo no mesmo item', async () => {
  const m = montar({ itens: [item({ pesquisadaEm: new Date('2026-05-01T12:00:00Z'), situacao: 'conferida' })], mesma: '{"id":1}' }); const r = await responderDuvida(d, m.deps);
  assert.deepEqual(m.feito.atualizados, [1]); assert.equal(m.feito.guardados.length, 0); assert.equal(r.item.situacao, 'nova');
});

test('sem fonte oficial, sem resposta, IA fora do ar ou limite do dia: não inventa', async () => {
  for (const w of [web('Dez dias.', 'https://blogqualquer.com.br/x'), web('SEM_RESPOSTA'), null]) { const r = await responderDuvida(d, montar({ web: w }).deps); assert.equal(r.achou, false); }
  const m = montar({ hoje: MAX_PESQUISAS_DIA }); assert.match((await responderDuvida(d, m.deps)).motivo, /limite/); assert.equal(m.feito.pesquisas, 0);
});

test('fonte oficial: domínio de verdade, não parecido', () => {
  for (const u of ['https://www.planalto.gov.br/x', 'https://www.tst.jus.br/a', 'https://gov.br/inss']) assert.ok(fonteOficial(u), u);
  for (const u of ['https://planalto.gov.br.golpe.com', 'https://falsogov.br', 'http://www.planalto.gov.br', 'javascript:alert(1)', '']) assert.ok(!fonteOficial(u), u);
});

test('dado pessoal não entra no cofre', () => {
  assert.equal(lerDuvida('Meu CPF 123.456.789-00 pode sacar o FGTS?', 'trabalhista', 'FGTS'), null);
  assert.equal(lerDuvida('Quando sai o processo 5000100-11.2026.8.08.0024?', 'civel', 'x'), null);
  assert.equal(lerDuvida(null, null, null), null); assert.equal(lerDuvida('null', null, null), null);
  assert.deepEqual(lerDuvida('Quem pede demissão recebe FGTS?', 'xyz', 'demissão'), { pergunta: 'Quem pede demissão recebe FGTS?', area: 'outro', tema: 'Demissão' });
  assert.equal(parseRespostaAtendente('{"resposta":"Oi","duvida":"Quem pede demissão recebe FGTS?","area":"trabalhista","tema":"FGTS"}').duvida.area, 'trabalhista');
  assert.equal(parseRespostaAtendente('{"resposta":"Oi"}').duvida, null);
});

test('número com % ou R$ precisa estar na resposta do cofre', () => {
  assert.ok(numerosVieramDoCofre('A multa é de 40 % do FGTS', 'multa de 40% sobre o saldo')); assert.ok(!numerosVieramDoCofre('A multa é de 50%', 'multa de 40%'));
  assert.ok(!numerosVieramDoCofre('Fica em R$ 500,00', 'multa de 40%')); assert.ok(numerosVieramDoCofre('Sem número', ''));
});

test('índice e notas para o Obsidian: por área e tema, sem as bloqueadas', () => {
  const notas = notasDoCofre([item(), item({ id: 2, area: 'familia', tema: 'Pensão', pergunta: 'Até quando se paga pensão?' }), item({ id: 3, pergunta: 'Bloqueada?', situacao: 'bloqueada' })], new Map([[1, 4]]));
  assert.deepEqual(notas.map((n) => n.caminho), ['Cofre de Respostas/Índice.md', 'Cofre de Respostas/Trabalhista.md', 'Cofre de Respostas/Família.md']);
  assert.match(notas[0].texto, /Rescisão:\*\* Qual o prazo.*4 usos/); assert.ok(!notas.some((n) => /Bloqueada\?/.test(n.texto))); assert.deepEqual(notasDoCofre([], new Map()), []);
});

test('"não garante" não é promessa; "garantimos" é', () => {
  assert.deepEqual(alertasDaResposta('O diagnóstico, sozinho, não garante o benefício.'), []);
  assert.deepEqual(alertasDaResposta('Não se preocupe, garantimos o resultado.'), ['promete resultado']);
});
