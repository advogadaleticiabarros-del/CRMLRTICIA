// Auditoria do financeiro (12/12/2026): o mesmo dinheiro entrava duas vezes
// (extrato do Nubank + lançamento do CRM, reserva RDB como despesa, acordo
// somado de novo no Fluxo de caixa). Uma regra só, usada por todas as telas.
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { contaNoResultado, caixaConta } from '../dist/services/regrasCaixa.js';

const manual = { origin: 'manual', is_transferencia_interna: 0 };
const extrato = { origin: 'extrato_nubank', is_transferencia_interna: 0 };

test('lançamento manual sempre conta (empresa e pessoal, entrada e saída)', () => {
  for (const type of ['entrada', 'saida']) for (const escopo of ['empresa', 'pessoal']) {
    assert.strictEqual(contaNoResultado({ ...manual, type, escopo, category: 'cartao' }), true);
  }
  assert.strictEqual(contaNoResultado({ type: 'saida', escopo: 'empresa', origin: null, is_transferencia_interna: 0 }), true);
});

test('reserva RDB (transferência interna) nunca conta', () => {
  assert.strictEqual(contaNoResultado({ ...extrato, type: 'saida', escopo: 'empresa', category: 'outro_saida', is_transferencia_interna: 1 }), false);
  assert.strictEqual(contaNoResultado({ ...extrato, type: 'entrada', escopo: 'pessoal', is_transferencia_interna: 1 }), false);
});

test('crédito do extrato na empresa só confere (o recebimento é lançado no CRM)', () => {
  assert.strictEqual(contaNoResultado({ ...extrato, type: 'entrada', escopo: 'empresa', category: 'correspondente' }), false);
  // crédito pessoal (estorno, ajuda do cônjuge) não existe em outro lugar: conta
  assert.strictEqual(contaNoResultado({ ...extrato, type: 'entrada', escopo: 'pessoal', category: 'salario_conjuge' }), true);
});

test('fatura de cartão e repasse ao cliente no extrato só conferem', () => {
  assert.strictEqual(contaNoResultado({ ...extrato, type: 'saida', escopo: 'empresa', category: 'cartao' }), false);
  assert.strictEqual(contaNoResultado({ ...extrato, type: 'saida', escopo: 'empresa', category: 'repasse_cliente' }), false);
  // gasto comum do extrato conta
  assert.strictEqual(contaNoResultado({ ...extrato, type: 'saida', escopo: 'empresa', category: 'empresa' }), true);
  assert.strictEqual(contaNoResultado({ ...extrato, type: 'saida', escopo: 'pessoal', category: 'pessoal' }), true);
});

test('SQL tolera origin/categoria nulos e usa o apelido', () => {
  const s = caixaConta('ce');
  assert.match(s, /ce\.is_transferencia_interna = 0/);
  assert.match(s, /COALESCE\(ce\.origin,''\)/);
  assert.match(s, /COALESCE\(ce\.category,''\) IN \('cartao','repasse_cliente'\)/);
});

// Toda consulta de relatório sobre cashflow_entries precisa da regra.
const RELATORIOS = [
  'src/services/financeSummary.ts', 'src/services/monthlyFinance.ts', 'src/services/cashflowService.ts',
  'src/services/executiveReport.ts', 'src/services/morningBriefingService.ts', 'src/services/controladoriaService.ts',
  'src/routes/dashboards/cockpit.ts', 'src/routes/financial.ts',
];
test('todos os relatórios filtram cashflow_entries com caixaConta()', () => {
  for (const f of RELATORIOS) {
    const src = fs.readFileSync(f, 'utf8');
    const consultas = src.split(/FROM cashflow_entries/).slice(1);
    assert.ok(consultas.length > 0, `${f} deveria consultar cashflow_entries`);
    consultas.forEach((trecho, i) => {
      const where = trecho.slice(0, 400);
      assert.match(where, /caixaConta\(|\$\{CONTA\}/, `${f}: consulta ${i + 1} sem a regra caixaConta()`);
    });
  }
});

test('Fluxo de caixa não soma o honorário do acordo de novo (já vem dos lançamentos)', () => {
  const src = fs.readFileSync('src/services/cashflowService.ts', 'utf8');
  assert.doesNotMatch(src, /FROM agreements/);
});

test('Fluxo de caixa separa empresa e pessoal e tira cancelados do previsto', () => {
  const src = fs.readFileSync('src/services/cashflowService.ts', 'utf8');
  assert.match(src, /escopo/);
  assert.match(src, /cancelad/);
});

test('inadimplência separa empresa e segue a regra do dativo da Visão geral', () => {
  const src = fs.readFileSync('src/services/monthlyFinance.ts', 'utf8');
  const fn = src.match(/export async function getInadimplencia[\s\S]*?\n\}/)[0];
  assert.match(fn, /escopo='empresa'/);
  assert.match(fn, /DATIVO_NA_LISTA/);
  assert.match(src, /const DATIVO_NA_LISTA = .*a_receber/);
});

test('contrato assinado não lança de novo os honorários de proposta já aceita, e receita avulsa ganha parcela', () => {
  const src = fs.readFileSync('src/services/contractFlow.ts', 'utf8');
  assert.match(src, /FROM installments WHERE proposta_id = \?/);
  assert.match(src, /props\.length && !jaLancadoNaProposta/);
  assert.match(src, /VALUES \(\?, 1, 1, \?, \?, 'aberto', \?\)/);
});
