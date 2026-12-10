// Busca no DJEN pelo nome da advogada, com variações de grafia (10/12/2026,
// como o Égide): pega publicação com a OAB errada ou faltando, sem trazer
// homônimas de outros estados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ehVariacaoDoNome, termosDeBusca, classificarPorNome } from '../dist/services/buscaPorNome.js';

const ALVO = { nome: 'Letícia Elias Barros', oab: '39948', uf: 'ES' };

test('variações de grafia do mesmo nome são aceitas', () => {
  for (const n of ['LETICIA ELIAS BARROS', 'Letícia Elias de Barros', 'LETICIA E. BARROS', 'LETÍCIA BARROS', 'LETICYA ELIAS BARROS', 'LETICIA ELIAS BAROS', 'LETICIA ELLIAS BARROS'])
    assert.equal(ehVariacaoDoNome(n, ALVO.nome), true, n);
});

test('outros nomes parecidos não são aceitos', () => {
  for (const n of ['LETICIA BARROS RIBEIRO', 'ANDREIA LETICIA BARROS', 'LUMA LETICIA BARROS DE SOUSA', 'BRUNA LETICIA ELIAS PEDROSA', 'LETICIA BARROS DE ARAUJO', 'LETICIA SOUZA BARROS', 'MARIA ELIAS BARROS'])
    assert.equal(ehVariacaoDoNome(n, ALVO.nome), false, n);
});

test('termos de busca: nome inteiro, primeiro + último e os dois últimos', () => {
  assert.deepEqual(termosDeBusca(ALVO.nome), ['LETICIA ELIAS BARROS', 'LETICIA BARROS', 'ELIAS BARROS']);
  assert.deepEqual(termosDeBusca('Ana Souza'), ['ANA SOUZA']);
});

const pub = (id, advogados) => ({ id, process_number: String(id).padStart(20, '0'), advogados });

test('classifica: ignora o que já veio pela OAB e as homônimas de outro estado', () => {
  const r = classificarPorNome([
    pub(1, [{ nome: 'LETICIA ELIAS BARROS', oab: '39948', uf: 'ES' }]),               // já vem pela OAB
    pub(2, [{ nome: 'LETICIA ELIAS BARROS', oab: '39984', uf: 'ES' }]),               // OAB digitada errada
    pub(3, [{ nome: 'LETICIA E. BARROS', oab: '', uf: '' }]),                          // sem OAB
    pub(4, [{ nome: 'LETICIA BARROS', oab: '13067', uf: 'TO' }]),                      // outra pessoa, outro estado
    pub(5, [{ nome: 'FULANO DE TAL', oab: '1234', uf: 'ES' }]),                        // nada a ver
    pub(2, [{ nome: 'LETICIA ELIAS BARROS', oab: '39984', uf: 'ES' }]),               // repetida
  ], ALVO);
  assert.deepEqual(r.map((a) => [a.pub.id, a.motivo]), [
    [2, 'nome da Dra. com a OAB 39984/ES, diferente da dela'],
    [3, 'nome da Dra. sem número de OAB'],
  ]);
  assert.equal(r[0].advogado, 'LETICIA ELIAS BARROS');
});

test('rotina: processo do CRM recebe a publicação; processo fora do CRM vai para conferência', async () => {
  const { buscarPublicacoesPorNome } = await import('../dist/services/buscaPorNomeJob.js');
  const termos = [];
  const ingeridas = []; const guardadas = []; let avisos = 0;
  const p = (id, numero, adv) => ({ id, process_number: numero, process_masked: numero, court: 'TJES', orgao: 'Vara', classe: null, date: '2026-12-10', type: 'Intimação', texto: 't', link: null, parties: [], adv_count: 1, advogados: [adv] });
  const r = await buscarPublicacoesPorNome({
    advogados: async () => [{ id: 1, name: 'Letícia Elias Barros', oab_number: '39948', oab_uf: 'ES' }],
    buscar: async (termo) => { termos.push(termo); return { publications: [
      p(10, '111', { nome: 'LETICIA ELIAS BARROS', oab: '39984', uf: 'ES' }),
      p(11, '222', { nome: 'LETICIA E BARROS', oab: '', uf: '' }),
      p(12, '333', { nome: 'LETICIA ELIAS BARROS', oab: '39948', uf: 'ES' }),
    ], blocked: false }; },
    processoNoCrm: async (numero) => numero === '111',
    ingerir: async (lawyerId, pubs) => { ingeridas.push(...pubs.map((x) => [lawyerId, x.id, x.achado_por_nome])); },
    guardarParaConferir: async (lawyerId, a) => { guardadas.push([lawyerId, a.pub.id, a.motivo]); return true; },
    avisar: async (n) => { avisos += n; },
  });
  assert.deepEqual(termos, ['LETICIA ELIAS BARROS', 'LETICIA BARROS', 'ELIAS BARROS']);
  assert.deepEqual(ingeridas, [[1, 10, 'nome da Dra. com a OAB 39984/ES, diferente da dela']]);
  assert.deepEqual(guardadas, [[1, 11, 'nome da Dra. sem número de OAB']]);
  assert.equal(avisos, 1);
  assert.deepEqual(r, { advogados: 1, lidas: 9, noCrm: 1, paraConferir: 1 });
});

test('rotina: DJEN bloqueado para a busca e avisa', async () => {
  const { buscarPublicacoesPorNome } = await import('../dist/services/buscaPorNomeJob.js');
  let chamadas = 0;
  const r = await buscarPublicacoesPorNome({
    advogados: async () => [{ id: 1, name: 'Letícia Elias Barros', oab_number: '39948', oab_uf: 'ES' }],
    buscar: async () => { chamadas++; return { publications: [], blocked: true }; },
    processoNoCrm: async () => false, ingerir: async () => {}, guardarParaConferir: async () => true, avisar: async () => {},
  });
  assert.equal(chamadas, 1);
  assert.equal(r.bloqueado, true);
});
