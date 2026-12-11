// Plano do cliente (11/12/2026): o cliente tem vários empréstimos e cartões de bancos
// diferentes; os documentos são os mesmos para todas as ações. O plano diz, sem IA e sem
// ler PDF, quais contratos entram em cada ação (um banco e uma tese por ação) e o que
// ainda não tem ação.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planoDoCliente } from '../dist/services/planoDoCliente.js';

const salvo = (id, numero, tipo, banco, extra = {}) => ({ id, chave: `n:${numero}`, case_id: null, fora: false, dados: { numero, tipo, banco }, ...extra });
const acao = (id, titulo, banco) => ({ id, titulo, reus: banco ? [{ nome: banco, cpf_cnpj: null }] : [] });

test('cada contrato vai para a ação do seu banco e da sua tese', () => {
  const p = planoDoCliente(
    [salvo(1, '111', 'emprestimo_consignado', 'Banco Itaú S.A.'), salvo(2, '222', 'rmc', 'Banco Pan S.A.'), salvo(3, '333', 'refinanciamento', 'Itaú Unibanco')],
    [acao(10, 'Cliente · empréstimo consignado — Banco Itaú', 'Banco Itaú S.A.'), acao(11, 'Cliente · cartão RMC — Banco Pan', 'Banco Pan S.A.')]);
  assert.equal(p.lidos, true);
  assert.deepEqual(p.acoes.find((a) => a.id === 10).contratos.map((c) => c.numero), ['111', '333']);
  assert.deepEqual(p.acoes.find((a) => a.id === 11).contratos.map((c) => c.numero), ['222']);
  assert.equal(p.semAcao.length, 0);
});

test('contrato de banco ou tese sem ação aparece como "sem ação", agrupado por banco e tese', () => {
  const p = planoDoCliente(
    [salvo(1, '111', 'emprestimo_consignado', 'Banco Itaú S.A.'), salvo(2, '222', 'rcc', 'Banco Itaú S.A.'), salvo(3, '444', 'rmc', 'Banco BMG')],
    [acao(10, 'Cliente · empréstimo consignado — Itaú', 'Banco Itaú S.A.')]);
  assert.deepEqual(p.semAcao.map((g) => [g.banco, g.contratos.map((c) => c.numero)]), [['Banco Itaú S.A.', ['222']], ['Banco BMG', ['444']]]);
  assert.ok(p.semAcao.every((g) => /cart/i.test(g.tese)));
  assert.deepEqual(p.acoes[0].contratos.map((c) => c.numero), ['111']);
});

test('decisão da Dra. vale: contrato posto num caso vai para ele; tirado não entra em nada', () => {
  const p = planoDoCliente(
    [salvo(1, '111', 'emprestimo_consignado', 'Banco Pan', { case_id: 10 }), salvo(2, '222', 'rmc', 'Banco Pan', { fora: true })],
    [acao(10, 'Cliente · cartão RMC — Itaú', 'Banco Itaú'), acao(11, 'Cliente · RMC — Pan', 'Banco Pan')]);
  assert.deepEqual(p.acoes.find((a) => a.id === 10).contratos.map((c) => c.numero), ['111']);
  assert.equal(p.acoes.find((a) => a.id === 11).contratos.length, 0);
  assert.equal(p.tiradosPelaDra, 1);
  assert.equal(p.semAcao.length, 0);
});

test('ação sem réu cadastrado não recebe contratos e vira aviso', () => {
  const p = planoDoCliente([salvo(1, '111', 'rmc', 'Banco Pan')], [acao(10, 'Cliente · RMC', null)]);
  assert.equal(p.acoes[0].contratos.length, 0);
  assert.ok(p.avisos.some((a) => /#10/.test(a) && /réu/.test(a)));
  assert.equal(p.semAcao.length, 1);
});

test('sem contratos lidos: avisa que a leitura ainda não foi feita', () => {
  const p = planoDoCliente([], [acao(10, 'Cliente · RMC — Pan', 'Banco Pan')]);
  assert.equal(p.lidos, false);
  assert.ok(p.avisos.length);
});
