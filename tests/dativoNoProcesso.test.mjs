// tests/dativoNoProcesso.test.mjs — demanda dativa com número vira processo monitorado (21/12/2026)
import { test } from 'node:test';
import assert from 'node:assert';
import { cnjValido } from '../dist/utils/cnj.js';
import { planoLigacaoDativos } from '../dist/services/dativoNoProcesso.js';

test('cnjValido confere o dígito verificador', () => {
  assert.strictEqual(cnjValido('5002664-31.2026.8.08.0026'), true);
  assert.strictEqual(cnjValido('50026643220268080026'), false); // dígito 32 digitado no lugar de 31
  assert.strictEqual(cnjValido('5016185-49.2026.8.20.24'), false);
  assert.strictEqual(cnjValido('0000136-77.2023.8.08.0006'), true);
  assert.strictEqual(cnjValido(''), false);
});

test('plano: liga ao processo que já existe, cria o que falta e aponta número inválido', () => {
  const existentes = new Map([['50006634320268080036', 203]]);
  const plano = planoLigacaoDativos([
    { id: 33, process_number: '5000663-43.2026.8.08.0036', client_id: 195, area: 'familia' },
    { id: 1, process_number: '5006965-27.2026.8.08.0024', client_id: 72, area: 'familia' },
    { id: 4, process_number: '50161854920268082024', client_id: 75, area: 'familia' },
    { id: 9, process_number: null, client_id: 80, area: 'civel' },
  ], existentes);
  assert.deepStrictEqual(plano.map((p) => [p.dativoId, p.acao]), [[33, 'ligar'], [1, 'criar'], [4, 'numero_invalido']]);
  assert.strictEqual(plano[0].processId, 203);
  assert.strictEqual(plano[1].sigilo, true); // família corre em segredo
  assert.strictEqual(plano[1].numero, '5006965-27.2026.8.08.0024');
});

test('plano: duas demandas com o mesmo número criam um processo só', () => {
  const plano = planoLigacaoDativos([
    { id: 39, process_number: '50295385920268080024', client_id: 206, area: 'familia' },
    { id: 41, process_number: '5029538-59.2026.8.08.0024', client_id: 206, area: 'familia' },
  ], new Map());
  assert.deepStrictEqual(plano.map((p) => p.acao), ['criar', 'ligar_ao_criado']);
});

test('plano: área criminal e cível não ficam sigilosas por padrão', () => {
  const [p] = planoLigacaoDativos([{ id: 25, process_number: '0000136-77.2023.8.08.0006', client_id: 180, area: 'criminal' }], new Map());
  assert.strictEqual(p.sigilo, false);
});
