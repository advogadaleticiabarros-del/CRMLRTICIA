// tests/telefoneMesmaPessoa.test.mjs — varredura de 23/12/2026.
// A mensagem recebida no WhatsApp procurava o cliente só pelos 8 últimos dígitos:
// dois clientes de DDD diferente com o mesmo final recebiam a conversa e os documentos
// um do outro. A regra agora confere o DDD e, em dúvida, não liga a ninguém.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { partesDoTelefone, escolherPorTelefone } = await import('../dist/utils/telefone.js');

test('partesDoTelefone: tira o 55, separa DDD e os 8 últimos', () => {
  assert.deepEqual(partesDoTelefone('5527999990001'), { ddd: '27', fim8: '99990001' });
  assert.deepEqual(partesDoTelefone('(27) 99999-0001'), { ddd: '27', fim8: '99990001' });
  assert.deepEqual(partesDoTelefone('27 9999-0001'), { ddd: '27', fim8: '99990001' }); // sem o 9º dígito
  assert.deepEqual(partesDoTelefone('99990001'), { ddd: null, fim8: '99990001' });
  assert.equal(partesDoTelefone('12345'), null);
});

test('escolherPorTelefone: mesmo final e mesmo DDD é a pessoa', () => {
  const c = [{ id: 1, phone: '(44) 99999-0001' }, { id: 2, phone: '(27) 99999-0001' }];
  assert.equal(escolherPorTelefone('5527999990001', c), 2);
  assert.equal(escolherPorTelefone('5544999990001', c), 1);
});

test('escolherPorTelefone: final igual com DDD diferente não liga', () => {
  assert.equal(escolherPorTelefone('5521999990001', [{ id: 1, phone: '(44) 99999-0001' }]), null);
});

test('escolherPorTelefone: ficha sem DDD vale só se for a única com aquele final', () => {
  assert.equal(escolherPorTelefone('5527999990001', [{ id: 7, phone: '99999-0001' }]), 7);
  assert.equal(escolherPorTelefone('5527999990001', [{ id: 7, phone: '99999-0001' }, { id: 8, phone: '9999-0001' }]), null);
});

test('escolherPorTelefone: o mesmo número em duas fichas (pessoa duplicada) fica na mais antiga', () => {
  assert.equal(escolherPorTelefone('5527999990001', [{ id: 9, phone: '27999990001' }, { id: 2, phone: '(27) 99999-0001' }]), 2);
});

test('escolherPorTelefone: final diferente nunca bate; telefone curto não procura', () => {
  assert.equal(escolherPorTelefone('5527999990001', [{ id: 1, phone: '27999990002' }]), null);
  assert.equal(escolherPorTelefone('123', [{ id: 1, phone: '123' }]), null);
});
