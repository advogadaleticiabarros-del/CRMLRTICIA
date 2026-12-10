// Resumo do dia (10/12/2026, pedido da Jessica): janela na primeira entrada do
// dia com as demandas mais importantes e, quando ganhamos, os parabéns com o caso.
// Regras puras em src/services/resumoDoDia.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'resumo-dia-'));
execSync(`npx tsc src/services/resumoDoDia.ts --outDir "${out}" --module commonjs --target es2020 --skipLibCheck --types node`, { stdio: 'pipe' });
const m = (await import(pathToFileURL(path.join(out, 'resumoDoDia.js')).href)).default;

const item = (id, nivel, titulo = id) => ({ id, nivel, icone: '•', titulo, detalhe: '', acao: { label: 'Abrir', href: '#' + id } });

const leitura = (over = {}) => ({
  tipo: 'sentenca', resultado: 'procedente', favoravel_ao_cliente: 'sim', resumo: 'Pedido acolhido.',
  ganhamos: ['Contrato declarado nulo', 'Devolução em dobro'], perdemos: [],
  valor_condenacao: 18450, valor_texto: null, honorarios_sucumbencia: '15% sobre a condenação',
  justica_gratuita: null, pontos_de_atencao: [], sugestao: null, ...over,
});
const vit = (over = {}) => ({
  id: 7, processId: 31, processo: '5001234-56.2026.8.08.0024', cliente: 'Maria Teste', contrarias: ['BANCO BMG S.A.'],
  orgao: '3º Juizado Especial Cível de Vitória', publicadaEm: '2026-12-09', leitura: leitura(), ...over,
});

test('urgente vem antes, rotina fica de fora e a janela mostra no máximo 5 itens', () => {
  const r = m.montarResumoDoDia({
    itens: [item('prazo-hoje-x', 'critico'), item('whatsapp', 'atencao'), item('leads', 'atencao'), item('tarefas', 'rotina'),
      item('cobranca', 'atencao'), item('prazos-confirmar', 'atencao'), item('repasses', 'atencao')],
    audienciasHoje: [], vitorias: [], veVitorias: true,
  });
  assert.deepEqual(r.urgente.map((x) => x.id), ['prazo-hoje-x']);
  assert.equal(r.urgente.length + r.proximos.length, 5);
  assert.equal(r.restantes, 2, 'conta o que ficou de fora (inclui a rotina)');
  assert.equal(r.urgente[0].quando, 'Hoje');
});

test('audiências de hoje viram uma linha cada, com o horário na coluna', () => {
  const r = m.montarResumoDoDia({
    itens: [item('audiencias', 'critico', '2 audiências hoje')],
    audienciasHoje: ['09:30 Audiência — Ana × Banco Pan', '13:00 Instrução — João × INSS'],
    vitorias: [], veVitorias: false,
  });
  assert.deepEqual(r.urgente.map((x) => x.quando), ['09:30', '13:00']);
  assert.equal(r.urgente[1].titulo, 'Instrução — João × INSS');
  assert.equal(r.urgente[0].acao.href, '#agenda');
});

test('vitória total: carimbo PROCEDENTE, o que ganhamos, valor e sucumbência', () => {
  const r = m.montarResumoDoDia({ itens: [], audienciasHoje: [], vitorias: [vit()], veVitorias: true });
  const v = r.vitorias[0];
  assert.equal(v.carimbo, 'PROCEDENTE');
  assert.equal(v.parcial, false);
  assert.equal(v.peca, 'A sentença');
  assert.equal(v.contra, 'BANCO BMG S.A.');
  assert.deepEqual(v.ganhamos, ['Contrato declarado nulo', 'Devolução em dobro']);
  assert.deepEqual(v.valores, [['Valor da condenação', 'R$ 18.450,00'], ['Honorários de sucumbência', '15% sobre a condenação']]);
  assert.equal(v.href, '#monitor?processo=31');
});

test('vitória parcial: só o que ganhamos, nunca o que perdemos', () => {
  const r = m.montarResumoDoDia({
    itens: [], audienciasHoje: [], veVitorias: true,
    vitorias: [vit({ leitura: leitura({ tipo: 'acordao', favoravel_ao_cliente: 'parcial', ganhamos: ['Benefício restabelecido'], perdemos: ['Danos morais negados'] }) })],
  });
  const v = r.vitorias[0];
  assert.equal(v.carimbo, 'PROCEDENTE EM PARTE');
  assert.equal(v.parcial, true);
  assert.equal(v.peca, 'O acórdão');
  assert.deepEqual(v.ganhamos, ['Benefício restabelecido']);
  assert.ok(!JSON.stringify(v).includes('Danos morais negados'));
});

test('decisão contra, indefinida ou parcial sem nada ganho não vira vitória', () => {
  const r = m.montarResumoDoDia({
    itens: [], audienciasHoje: [], veVitorias: true,
    vitorias: [vit({ id: 1, leitura: leitura({ favoravel_ao_cliente: 'nao' }) }), vit({ id: 2, leitura: leitura({ favoravel_ao_cliente: 'indefinido' }) }),
      vit({ id: 3, leitura: leitura({ favoravel_ao_cliente: 'parcial', ganhamos: [] }) })],
  });
  assert.equal(r.vitorias.length, 0);
});

test('vitória total sem lista de ganhos usa o resumo da decisão', () => {
  const r = m.montarResumoDoDia({ itens: [], audienciasHoje: [], veVitorias: true, vitorias: [vit({ leitura: leitura({ ganhamos: [] }) })] });
  assert.deepEqual(r.vitorias[0].ganhamos, ['Pedido acolhido.']);
});

test('quem não é a Dra. nem a Jessica não vê os parabéns', () => {
  const r = m.montarResumoDoDia({ itens: [], audienciasHoje: [], vitorias: [vit()], veVitorias: false });
  assert.equal(r.vitorias.length, 0);
  assert.equal(m.veVitorias('admin'), true);
  assert.equal(m.veVitorias('advogado'), true);
  assert.equal(m.veVitorias('estagiario'), false);
  assert.equal(m.veVitorias('comercial'), false);
});

test('sem cliente ou parte contrária, a frase não inventa nome', () => {
  const r = m.montarResumoDoDia({ itens: [], audienciasHoje: [], veVitorias: true, vitorias: [vit({ cliente: null, contrarias: [] })] });
  assert.equal(r.vitorias[0].cliente, null);
  assert.equal(r.vitorias[0].contra, null);
});

test('janela vazia quando não há nada', () => {
  const r = m.montarResumoDoDia({ itens: [item('tarefas', 'rotina')], audienciasHoje: [], vitorias: [], veVitorias: true });
  assert.equal(m.temAlgo(r), false);
  assert.equal(m.temAlgo({ ...r, vitorias: [{}] }), true);
});
