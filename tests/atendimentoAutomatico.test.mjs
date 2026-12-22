// Atendente virtual respondendo sozinha — 22/12/2026. Conversas FICTÍCIAS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { podeResponderSozinha, origemDoContato, lerConfig, comApresentacao, foraDoExpediente } from '../dist/services/atendimentoAutomatico.js';

const base = {
  config: { ligado: true, horario: 'sempre', maxPorContato: 6, informacoes: '' }, tipoContato: 'novo', origem: 'campanha',
  ultimaDoCliente: 'Oi, vi o artigo no blog. Quais documentos preciso separar?', temMidia: false,
  resposta: 'Costumamos pedir RG, CPF e comprovante de residência. Me conta o que aconteceu?', urgente: false, encaminhar: null, alertas: [],
  jaRespondeu: 0, equipeJaConversou: false, foraDoAtendimento: false, duvida: null, agora: new Date('2026-12-22T15:00:00Z'),
};
const motivo = (x) => podeResponderSozinha({ ...base, ...x }).motivo;

test('dúvida simples de quem veio do blog: pode', () => assert.deepEqual(podeResponderSozinha(base), { pode: true, motivo: '' }));

test('nasce desligada, e configuração estranha continua desligada', () => {
  assert.equal(lerConfig(null).ligado, false); assert.equal(lerConfig('{"ligado":"sim"}').ligado, false); assert.equal(lerConfig('lixo').ligado, false);
  assert.match(motivo({ config: lerConfig(null) }), /desligado/);
  assert.equal(lerConfig({ ligado: true, maxPorContato: 999 }).maxPorContato, 20);
});

test('quem ela nunca atende sozinha: cliente, indicação, conversa em que a equipe já entrou, limite', () => {
  assert.match(motivo({ tipoContato: 'cliente' }), /cliente/); assert.match(motivo({ origem: 'indicacao' }), /indicação/);
  assert.match(motivo({ equipeJaConversou: true }), /equipe/); assert.match(motivo({ jaRespondeu: 6 }), /limite/);
  assert.match(motivo({ foraDoAtendimento: true }), /parte contrária/);
  assert.match(motivo({ temMidia: true }), /foto/); assert.match(motivo({ urgente: true }), /urgente/); assert.match(motivo({ encaminhar: 'dra' }), /Dra/);
});

test('assuntos que só gente trata', () => {
  for (const t of ['Recebi uma intimação ontem', 'Minha audiência é amanhã', 'quanto custa a consulta?', 'quero falar com a doutora', 'meu irmão foi preso', 'isso é golpe?']) assert.equal(podeResponderSozinha({ ...base, ultimaDoCliente: t }).pode, false, t);
});

test('resposta que opina, promete ou se passa pela Dra. não sai', () => {
  for (const r of ['Você tem direito ao FGTS.', 'Seu caso é forte!', 'Aqui é a Dra. Letícia, tudo bem?']) assert.equal(podeResponderSozinha({ ...base, resposta: r }).pode, false, r);
  assert.match(motivo({ alertas: ['promete resultado'] }), /promete/);
});

test('dúvida jurídica: só sai com resposta do cofre; regra geral pode, opinião sobre a pessoa não', () => {
  assert.match(motivo({ duvida: { conhecimento: null, motivo: 'não achei resposta em fonte oficial' } }), /cofre: não achei/);
  const comCofre = { duvida: { conhecimento: 'x', motivo: '' } };
  for (const r of ['Quem é demitido sem justa causa tem direito à multa do FGTS.', 'A trabalhadora gestante, em regra, tem direito à estabilidade.']) assert.equal(podeResponderSozinha({ ...base, ...comCofre, resposta: r }).pode, true, r);
  for (const r of ['Nesse caso tem direito sim.', 'Quem é demitido recebe multa. Você também tem direito.', 'Veja em https://exemplo.com']) assert.equal(podeResponderSozinha({ ...base, ...comCofre, resposta: r }).pode, false, r);
});

test('origem: cadastro manda; sem cadastro, o que a pessoa escreveu', () => {
  assert.equal(origemDoContato('indicacao', ['vi no site']), 'indicacao'); assert.equal(origemDoContato(null, ['A Maria me indicou vocês']), 'indicacao');
  assert.equal(origemDoContato(null, ['minha amiga me passou seu contato']), 'indicacao'); assert.equal(origemDoContato('google', []), 'campanha');
  assert.equal(origemDoContato(null, ['Vi o anúncio de vocês']), 'campanha'); assert.equal(origemDoContato(null, ['Bom dia']), 'desconhecida');
});

test('apresenta-se como assistente virtual só na primeira', () => {
  const t = comApresentacao('Olá, Maria! Posso ajudar.', true);
  assert.match(t, /assistente virtual/); assert.equal((t.match(/Olá/g) || []).length, 0);
  assert.equal(comApresentacao('Posso ajudar.', false), 'Posso ajudar.');
});

test('expediente em horário de Brasília', () => {
  assert.equal(foraDoExpediente(new Date('2026-12-22T15:00:00Z')), false); assert.equal(foraDoExpediente(new Date('2026-12-22T22:00:00Z')), true); assert.equal(foraDoExpediente(new Date('2026-12-20T15:00:00Z')), true);
});

test('o envio sozinho só acontece depois da checagem, num lugar só', () => {
  const s = fs.readFileSync('src/services/atendenteServico.ts', 'utf8');
  assert.equal((s.match(/automático\)/g) || []).length, 1);
  const f = s.slice(s.indexOf('async function tentarSozinha'));
  assert.ok(f.indexOf('podeResponderSozinha(') > 0 && f.indexOf('podeResponderSozinha(') < f.indexOf('executarEnvioAprovado('));
});
