// Planilha e demonstrativo da peça que o Claude redige (11/12/2026): o kit leva os que batem com a peça.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proximaVersao, nomesDosCalculos } from '../dist/services/calculosDaPecaClaude.js';

test('versão seguinte: conta peças e cálculos da ação; os do Claude que serão trocados não contam', () => {
  assert.equal(proximaVersao([]), 1);
  assert.equal(proximaVersao(['Petição Inicial — Fulana (v2)', 'Planilha de cálculos — Fulana (v2)', 'Demonstrativo de descontos — Fulana (v1)']), 3);
  assert.equal(proximaVersao(['Petição Inicial — Fulana (v2)', 'Planilha de cálculos — Fulana (v5 · Claude)']), 3);
  assert.equal(proximaVersao(['Petição Inicial — Fulana (v3 · versão final da Dra.)']), 4);
});

test('nomes: começam como o kit reconhece (planilha e demonstrativo) e levam a versão', () => {
  const n = nomesDosCalculos('Fulana Teste', 4);
  assert.match(n.planilha, /^Planilha de cálculos — Fulana Teste \(v4 · Claude\)$/);
  assert.match(n.demonstrativo, /^Demonstrativo de descontos — Fulana Teste \(v4 · Claude\)$/);
});
