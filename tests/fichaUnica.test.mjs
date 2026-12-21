// tests/fichaUnica.test.mjs — uma pessoa = uma ficha
import { test } from 'node:test';
import assert from 'node:assert';
import { normalizarNome, escolherFichaExistente, ehVariasPessoas, titularDoNome, ehSoIniciais, iniciaisDoNome, representanteDoNome } from '../dist/services/fichaUnica.js';

const fichas = [
  { id: 1, name: 'DILMA PEREIRA DOS SANTOS', cpf_cnpj: null, phone: null, email: null },
  { id: 7, name: 'KAYLANE VITORIA MIRANDA LIMA', cpf_cnpj: '226.363.437-17', phone: null, email: null },
  { id: 28, name: 'Adriana Martins Moreira', cpf_cnpj: null, phone: '(27) 99999-1234', email: 'adri@x.com' },
  { id: 113, name: 'Jessica Caroline R Cardoso', cpf_cnpj: '068.132.439-26', phone: null, email: null },
];

test('normalizarNome: ignora acento, maiúscula, pontuação e espaços', () => {
  assert.strictEqual(normalizarNome('  Kaylane  Vitória Miranda-Lima '), 'KAYLANE VITORIA MIRANDA LIMA');
});

test('acha por CPF, mesmo com nome diferente (Jessica / Jessica Caroline)', () => {
  assert.strictEqual(escolherFichaExistente(fichas, { nome: 'Jessica', cpf: '06813243926' })?.id, 113);
});

test('acha por nome sem acento/maiúscula', () => {
  assert.strictEqual(escolherFichaExistente(fichas, { nome: 'Kaylane Vitória Miranda Lima' })?.id, 7);
});

test('mesmo nome mas CPF diferente → são pessoas diferentes (não junta)', () => {
  assert.strictEqual(escolherFichaExistente(fichas, { nome: 'KAYLANE VITORIA MIRANDA LIMA', cpf: '111.111.111-11' }), null);
});

test('acha por telefone (+ mesmo primeiro nome) e por e-mail', () => {
  assert.strictEqual(escolherFichaExistente(fichas, { nome: 'Adriana M. Moreira', phone: '5527999991234' })?.id, 28);
  assert.strictEqual(escolherFichaExistente(fichas, { nome: 'Outra Pessoa', phone: '5527999991234' }), null);
  assert.strictEqual(escolherFichaExistente(fichas, { nome: 'A. Moreira', email: 'ADRI@x.com' })?.id, 28);
});

test('ninguém parecido → null (pode criar)', () => {
  assert.strictEqual(escolherFichaExistente(fichas, { nome: 'Fulano de Tal', cpf: '123.456.789-09' }), null);
});

test('ehVariasPessoas: nomes juntos numa ficha só', () => {
  assert.strictEqual(ehVariasPessoas('LUNA GABRIELLY DOS SANTOS TERRA; ANA PAULA DOS SANTOS MAIA TERRA'), true);
  assert.strictEqual(ehVariasPessoas('WENDEL LEIVINO DIAS e MIRIAN DIAS SILVA'), true);
  assert.strictEqual(ehVariasPessoas('João Miguel, Camilli e Aila Vitória'), true);
  assert.strictEqual(ehVariasPessoas('STILU BELLE BOLSAS, CALCADOS LTDA'), false); // empresa
  assert.strictEqual(ehVariasPessoas('MARIA DAS GRACAS E SILVA'), false);              // "E" dentro do nome
  assert.strictEqual(ehVariasPessoas('KAYLANE VITORIA MIRANDA LIMA'), false);
});

test('titularDoNome: com várias pessoas, a ficha fica com a primeira de nome completo', () => {
  // mãe + filho menor só com iniciais (nomeação dativa de família/infância)
  assert.strictEqual(ehVariasPessoas('ANA PAULA SOUZA LIMA e B. F. S. C.'), true);
  assert.strictEqual(titularDoNome('ANA PAULA SOUZA LIMA e B. F. S. C.'), 'ANA PAULA SOUZA LIMA');
  assert.strictEqual(titularDoNome('B. F. S. C. e ANA PAULA SOUZA LIMA'), 'ANA PAULA SOUZA LIMA'); // iniciais não viram ficha
  assert.strictEqual(titularDoNome('WENDEL LEIVINO DIAS; MIRIAN DIAS SILVA'), 'WENDEL LEIVINO DIAS');
  assert.strictEqual(titularDoNome('  KAYLANE VITORIA MIRANDA LIMA '), 'KAYLANE VITORIA MIRANDA LIMA'); // uma pessoa: o próprio nome
  assert.strictEqual(titularDoNome('MARIA DAS GRACAS E SILVA'), 'MARIA DAS GRACAS E SILVA');
  assert.strictEqual(titularDoNome('A. B. e C. D.'), null);                                           // só iniciais: sem titular
});

test('ehSoIniciais: menor em segredo de justiça vem só com as iniciais', () => {
  assert.strictEqual(ehSoIniciais('B. F. S. C.'), true);
  assert.strictEqual(ehSoIniciais('BFSC'), false);          // sem pontos/espaços pode ser nome ou sigla: não presume
  assert.strictEqual(ehSoIniciais('B F S C'), true);
  assert.strictEqual(ehSoIniciais('ANA P. LIMA'), false);
  assert.strictEqual(ehSoIniciais(''), false);
});

test('escolherFichaExistente: iniciais iguais não são a mesma pessoa', () => {
  const comIniciais = [{ id: 50, name: 'B. F. S. C.', cpf_cnpj: null, phone: null, email: null }];
  assert.strictEqual(escolherFichaExistente(comIniciais, { nome: 'B. F. S. C.' }), null);
});

test('representante + iniciais dos assistidos (segredo de justiça)', () => {
  const nome = 'ANA PAULA SOUZA LIMA e B. F. S. C., C. D. L.';
  assert.strictEqual(titularDoNome(nome), 'ANA PAULA SOUZA LIMA');
  assert.deepStrictEqual(iniciaisDoNome(nome), ['B. F. S. C.', 'C. D. L.']);
  assert.deepStrictEqual(iniciaisDoNome('KAYLANE VITORIA MIRANDA LIMA'), []);
  // estrito (captura automática): só quando há exatamente um nome completo
  assert.strictEqual(representanteDoNome(nome), 'ANA PAULA SOUZA LIMA');
  assert.strictEqual(representanteDoNome('WENDEL LEIVINO DIAS e MIRIAN DIAS SILVA'), null); // dois adultos
  assert.strictEqual(representanteDoNome('KAYLANE VITORIA MIRANDA LIMA'), 'KAYLANE VITORIA MIRANDA LIMA');
  assert.strictEqual(representanteDoNome('B. F. S. C.'), null);
});

// 21/12/2026: o DJEN publica "EM SEGREDO DE JUSTIÇA"/"SIGILO" no lugar do nome, e isso virou
// uma ficha de cliente com 7 processos de pessoas diferentes. Não é nome de ninguém.
test('"segredo de justiça" e "sigilo" não são nome de pessoa (não abrem ficha)', async () => {
  const { ehNomeOculto } = await import('../dist/services/fichaUnica.js');
  for (const n of ['EM SEGREDO DE JUSTIÇA', 'Segredo de Justica', 'SIGILO', 'SIGILOSO', 'Parte em sigilo', 'NOME SOB SIGILO', '***']) {
    assert.strictEqual(ehNomeOculto(n), true, n);
    assert.strictEqual(representanteDoNome(n), null, n);
    assert.strictEqual(titularDoNome(n), null, n);
  }
  for (const n of ['MARIA SIGILOTTI', 'JESSICA VIANA VIEIRA', 'SEGREDO ALVES DA COSTA']) assert.strictEqual(ehNomeOculto(n), false, n);
});
