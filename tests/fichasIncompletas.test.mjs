// tests/fichasIncompletas.test.mjs — o que falta em cada ficha e quem pode completar (21/12/2026)
import { test } from 'node:test';
import assert from 'node:assert';
import { faltasDaFicha, ordenarFichas } from '../dist/services/fichasIncompletas.js';

const cheia = { tipo: 'PF', cpf_cnpj: '111.444.777-35', phone: '27999990000', email: 'a@b.com', address: 'Rua A, 1', birth_date: '1990-01-01', nome_mae: 'MARIA', rg: '123' };

test('ficha completa: nada falta', () => {
  assert.deepStrictEqual(faltasDaFicha(cheia, { tribunalAindaVaiLer: false }).faltando, []);
});

test('pessoa física: lista os campos vazios com o nome que a equipe entende', () => {
  const r = faltasDaFicha({ ...cheia, phone: '', email: null, birth_date: null, nome_mae: ' ' }, { tribunalAindaVaiLer: false });
  assert.deepStrictEqual(r.faltando, ['telefone', 'e-mail', 'nascimento', 'nome da mãe']);
  assert.deepStrictEqual(r.pedirAoCliente, ['telefone', 'e-mail', 'nascimento', 'nome da mãe']);
  assert.deepStrictEqual(r.tribunalCompleta, []);
});

test('processo ainda não lido pelo tribunal: CPF, nascimento, mãe, RG e endereço podem vir de lá; telefone e e-mail nunca', () => {
  const r = faltasDaFicha({ tipo: 'PF', name: 'X' }, { tribunalAindaVaiLer: true });
  assert.deepStrictEqual(r.tribunalCompleta, ['CPF', 'endereço', 'nascimento', 'nome da mãe', 'RG']);
  assert.deepStrictEqual(r.pedirAoCliente, ['telefone', 'e-mail']);
});

test('empresa: não cobra nascimento, mãe nem RG; documento é CNPJ', () => {
  const r = faltasDaFicha({ tipo: 'PJ' }, { tribunalAindaVaiLer: false });
  assert.deepStrictEqual(r.faltando, ['CNPJ', 'telefone', 'e-mail', 'endereço']);
});

test('ordem: quem tem processo ativo e falta mais vem primeiro', () => {
  const lista = ordenarFichas([
    { id: 1, processos_ativos: 0, faltando: ['a', 'b', 'c'] },
    { id: 2, processos_ativos: 2, faltando: ['a'] },
    { id: 3, processos_ativos: 1, faltando: ['a', 'b'] },
  ]);
  assert.deepStrictEqual(lista.map((x) => x.id), [3, 2, 1]);
});
