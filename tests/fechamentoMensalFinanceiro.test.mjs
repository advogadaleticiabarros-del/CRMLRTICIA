// tests/fechamentoMensalFinanceiro.test.mjs
// Pedido de 21/12/2026: "O financeiro sempre precisa estar 100% correto e
// consolidado, preciso de lembretes para lançar as faturas do cartão, e preciso
// lançar o extrato bancário, todo dia 01 de cada mês."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mesDeReferencia, nomeDoMes, tituloTarefaFechamento, textoLembreteFechamento, deveLembrar } from '../dist/services/fechamentoMensalFinanceiro.js';

test('o mês de referência é o mês anterior, inclusive na virada do ano', () => {
  assert.equal(mesDeReferencia('2027-01-01'), '2026-12');
  assert.equal(mesDeReferencia('2027-03-01'), '2027-02');
  assert.equal(mesDeReferencia('2027-03-05'), '2027-02');
});

test('nome do mês por extenso', () => {
  assert.equal(nomeDoMes('2026-12'), 'dezembro/2026');
  assert.equal(nomeDoMes('2027-01'), 'janeiro/2027');
});

test('a tarefa tem título fixo por mês, para não duplicar', () => {
  assert.equal(tituloTarefaFechamento('2026-12'), 'Fechamento financeiro de dezembro/2026: extrato bancário e faturas do cartão');
});

test('o lembrete pede o extrato e as faturas e diz onde lançar', () => {
  const t = textoLembreteFechamento({ mes: '2026-12', extratoNoCrm: 0, insistencia: false });
  assert.match(t, /dezembro\/2026/);
  assert.match(t, /extrato bancário/i);
  assert.match(t, /faturas? do cartão/i);
  assert.match(t, /Downloads/);
  assert.match(t, /OFX/);
});

test('o lembrete conta o que já entrou do extrato e insiste quando ainda está aberto', () => {
  const t = textoLembreteFechamento({ mes: '2026-12', extratoNoCrm: 12, insistencia: true });
  assert.match(t, /12 movimentações/);
  assert.match(t, /ainda não foi concluído/i);
});

test('lembra no dia 1 sempre; nos dias 5 e 10 só se a tarefa do mês continuar aberta', () => {
  assert.equal(deveLembrar(1, null), true);
  assert.equal(deveLembrar(1, 'concluida'), false);
  assert.equal(deveLembrar(5, 'pendente'), true);
  assert.equal(deveLembrar(10, 'em_andamento'), true);
  assert.equal(deveLembrar(5, 'concluida'), false);
  assert.equal(deveLembrar(5, null), true);
  assert.equal(deveLembrar(7, 'pendente'), false);
});

test('o cron roda no dia 1, 5 e 10 e o aviso vai só para o escritório', () => {
  const crons = fs.readFileSync(path.resolve('src/crons/index.ts'), 'utf8');
  assert.match(crons, /'20 8 1,5,10 \* \*'/);
  assert.match(crons, /financeiro:fechamento-mensal/);
  const svc = fs.readFileSync(path.resolve('src/services/fechamentoMensalFinanceiro.ts'), 'utf8');
  assert.match(svc, /destinoWhatsappPessoal/);
  assert.doesNotMatch(svc, /client_id\s*,\s*phone|clients\.phone/);
});
