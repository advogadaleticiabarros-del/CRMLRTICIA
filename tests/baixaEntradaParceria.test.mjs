// Baixa das entradas da parceria pelo relatório de recebimento (11/12/2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planejarBaixa } from '../scripts/baixa-entrada-parceria.mjs';

const clientes = [
  { id: 1, nome: 'CLIENTE A', case_id: 131 },
  { id: 2, nome: 'Cliente B', case_id: 60 },
  { id: 3, nome: 'Cliente C', case_id: 115 },
  { id: 4, nome: 'CLIENTE D', case_id: 240 },
];
const pendentes = [
  { id: 104, client_id: 1, cliente: 'CLIENTE A', valor: '100.00' },
  { id: 109, client_id: 1, cliente: 'CLIENTE A', valor: '30.00' },
  { id: 107, client_id: 3, cliente: 'Cliente C', valor: '130.00' },
  { id: 115, client_id: 4, cliente: 'CLIENTE D', valor: '100.00' },
];

test('valor igual ao aberto: só baixa; nome sem acento e maiúsculas casam', () => {
  const p = planejarBaixa([{ cliente: 'cliente c', valor: 130 }], pendentes, clientes);
  assert.deepEqual(p.itens[0].baixar, [107]);
  assert.equal(p.itens[0].complemento, 0);
});

test('recebido maior: baixa o aberto e lança a diferença', () => {
  const p = planejarBaixa([{ cliente: 'Cliente A', valor: 200 }], pendentes, clientes);
  assert.deepEqual(p.itens[0].baixar, [104, 109]);
  assert.equal(p.itens[0].complemento, 70);
});

test('nada em aberto: lança tudo como recebido', () => {
  const p = planejarBaixa([{ cliente: 'Cliente B', valor: 100 }], pendentes, clientes);
  assert.equal(p.itens[0].acao, 'baixar');
  assert.equal(p.itens[0].complemento, 100);
});

test('recebido menor ou cliente desconhecido: pede decisão e não baixa', () => {
  const p = planejarBaixa([{ cliente: 'Cliente A', valor: 100 }, { cliente: 'Fulano', valor: 100 }], pendentes, clientes);
  assert.equal(p.itens[0].acao, 'decidir'); assert.deepEqual(p.itens[0].baixar, []);
  assert.equal(p.itens[1].acao, 'decidir');
});

test('pendente fora da lista continua em aberto; total soma só o que baixa', () => {
  const p = planejarBaixa([{ cliente: 'Cliente C', valor: 130 }, { cliente: 'Cliente A', valor: 200 }], pendentes, clientes);
  assert.deepEqual(p.continuamAbertos.map((x) => x.id), [115]);
  assert.equal(p.total, 330);
});

test('rodar de novo na mesma data não baixa nem lança complemento outra vez', () => {
  const pagos = [{ id: 104, client_id: 1, valor: '100.00' }, { id: 109, client_id: 1, valor: '30.00' }, { id: 118, client_id: 1, valor: '70.00' },
    { id: 119, client_id: 2, valor: '100.00' }];
  const p = planejarBaixa([{ cliente: 'Cliente A', valor: 200 }, { cliente: 'Cliente B', valor: 100 }], [], clientes, pagos);
  assert.deepEqual(p.itens.map((i) => i.acao), ['ja_baixado', 'ja_baixado']);
  assert.equal(p.total, 0);
});
