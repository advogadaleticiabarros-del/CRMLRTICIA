// tests/textoTela.test.mjs — regras de escrita da tela (public/texto.js)
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const codigo = fs.readFileSync(path.resolve('public/texto.js'), 'utf8');
const ctx = {}; vm.createContext(ctx); vm.runInContext(codigo, ctx);
const { plural, nomePessoa, docFormatado, telefoneFormatado } = ctx;

test('plural: um item fica no singular, vários no plural, zero no plural', () => {
  assert.equal(plural(1, 'processo(s) novo(s)'), '1 processo novo');
  assert.equal(plural(3, 'processo(s) novo(s)'), '3 processos novos');
  assert.equal(plural(0, 'cliente(s)'), '0 clientes');
});

test('plural: terminações do português', () => {
  assert.equal(plural(2, 'ação(ões) nova(s)'), '2 ações novas');
  assert.equal(plural(1, 'ação(ões) nova(s)'), '1 ação nova');
  assert.equal(plural(4, 'dia(s) útil(eis) pulado(s)'), '4 dias úteis pulados');
  assert.equal(plural(2, 'e-mail(is) analisado(s)'), '2 e-mails analisados');
  assert.equal(plural(3, 'mês(es) estimado(s)'), '3 meses estimados');
  assert.equal(plural(1, 'mês(es) estimado(s)'), '1 mês estimado');
  assert.equal(plural(2, 'intimação(ões) pendente(s)'), '2 intimações pendentes');
});

test('plural: sem o número na frente, quando pedido', () => {
  assert.equal(plural(5, 'protocolada(s)', { semNumero: true }), 'protocoladas');
  assert.equal(plural('1', 'pendência(s)'), '1 pendência');
});

test('nomePessoa: caixa alta vira nome próprio, com partículas minúsculas', () => {
  assert.equal(nomePessoa('GERALDO RAMOS CIPRIANO'), 'Geraldo Ramos Cipriano');
  assert.equal(nomePessoa('MARIA DE LOURDES DOS SANTOS E SILVA'), 'Maria de Lourdes dos Santos e Silva');
  assert.equal(nomePessoa('Genilson Da Conceição'), 'Genilson da Conceição');
  assert.equal(nomePessoa('INÁCIA POLONINI'), 'Inácia Polonini');
});

test('nomePessoa: nome digitado em caixa mista fica como foi digitado (siglas inclusive)', () => {
  assert.equal(nomePessoa('Cliente Teste E2E 123'), 'Cliente Teste E2E 123');
  assert.equal(nomePessoa('João Silva II'), 'João Silva II');
  assert.equal(nomePessoa('Ana DOS Santos'), 'Ana dos Santos');
});

test('nomePessoa: empresa e sigla ficam como vieram', () => {
  assert.equal(nomePessoa('BANCO BMG S.A.'), 'BANCO BMG S.A.');
  assert.equal(nomePessoa('Padaria Modelo Ltda'), 'Padaria Modelo Ltda');
  assert.equal(nomePessoa('INSS'), 'INSS');
  assert.equal(nomePessoa(''), '');
  assert.equal(nomePessoa(null), '');
});

test('docFormatado: CPF e CNPJ com pontuação, outros como vieram', () => {
  assert.equal(docFormatado('11857527739'), '118.575.277-39');
  assert.equal(docFormatado('173.048.576-68'), '173.048.576-68');
  assert.equal(docFormatado('12345678000199'), '12.345.678/0001-99');
  assert.equal(docFormatado('123'), '123');
  assert.equal(docFormatado(null), '');
});

test('telefoneFormatado: DDD entre parênteses', () => {
  assert.equal(telefoneFormatado('28999795448'), '(28) 99979-5448');
  assert.equal(telefoneFormatado('5527999795448'), '(27) 99979-5448');
  assert.equal(telefoneFormatado('2733334444'), '(27) 3333-4444');
  assert.equal(telefoneFormatado('28 99979-5448'), '(28) 99979-5448');
  assert.equal(telefoneFormatado('+1 555 0100'), '+1 555 0100');
});

test('index.html carrega texto.js antes do app.js', () => {
  const html = fs.readFileSync(path.resolve('public/index.html'), 'utf8');
  const a = html.indexOf('/texto.js'), b = html.indexOf('/app.js');
  assert.ok(a > -1 && a < b);
});

test('nenhuma tela escreve "(s)" para o plural', () => {
  for (const f of fs.readdirSync('public').filter((n) => n.endsWith('.js') && n !== 'texto.js')) {
    const src = fs.readFileSync(path.join('public', f), 'utf8').replace(/plural\([^'`]*'[^']*'/g, '').replace(/'(?:confirmado|marcado)\(s\)[^']*'/g, '');
    // texto de tela: "processo(s) novo", "(s)<", "(s)`"; código como parseFloat(s) ou esc(s) não conta
    const achou = src.match(/[a-zà-ú]\((s|es|ões|is|eis)\)(?=[`'"<·:!]| [a-zà-ú])/g) || [];
    assert.deepEqual(achou, [], f);
  }
});
