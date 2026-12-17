// Termômetro dos casos — 18/11/2026. Números e nomes FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sistemaDoProcesso, faixaDeDias, montarTermometro } from '../dist/services/termometroCasos.js';

const HOJE = new Date('2026-11-18T12:00:00Z');
const TJES = '5000001-11.2026.8.08.0024';
const TJES_2G = '5000002-22.2026.8.08.0000';
const JFES = '5000003-33.2026.4.02.5001';
const TRT17 = '0000004-44.2026.5.17.0001';
const TRT9 = '0000005-55.2026.5.09.0021';
const TJMG = '5000006-66.2026.8.13.0024';

test('sistema pelo número: TJES 1º e 2º grau, eproc, TRT17 e de fora', () => {
  assert.deepEqual(sistemaDoProcesso(TJES), { id: 'tjes_pje1g', nome: 'TJES — PJe 1º grau', ligavel: true });
  assert.equal(sistemaDoProcesso(TJES_2G).id, 'tjes_pje2g');
  assert.equal(sistemaDoProcesso(JFES).id, 'eproc_jfes');
  assert.equal(sistemaDoProcesso(TRT17).id, 'trt17_pje1g'); // pelo site, desde 18/11/2026
  assert.equal(sistemaDoProcesso(TRT17).ligavel, true);
  // 09/12/2026: TRT9, TRT4 e TRF2 (apelação) também ligáveis.
  assert.deepEqual(sistemaDoProcesso(TRT9), { id: 'trt9_pje1g', nome: 'TRT9 (PR) — PJe-JT 1º grau (site)', ligavel: true });
  assert.equal(sistemaDoProcesso('0000001-11.2026.5.04.0541').id, 'trt4_pje1g');
  assert.equal(sistemaDoProcesso('5000001-11.2026.4.02.0000').id, 'eproc_trf2');
  assert.equal(sistemaDoProcesso('0000001-11.2026.5.03.0001').ligavel, false, 'TRT3 continua sem ligação');
  assert.equal(sistemaDoProcesso(TJMG).nome, 'Tribunal de Justiça (fora do ES, código 13)');
  assert.equal(sistemaDoProcesso('123').id, 'sem_numero');
});

test('faixa por dias parados', () => {
  assert.equal(faixaDeDias(null), 'sem_movimento');
  assert.equal(faixaDeDias(0), 'em_dia');
  assert.equal(faixaDeDias(30), 'em_dia');
  assert.equal(faixaDeDias(31), 'atencao');
  assert.equal(faixaDeDias(60), 'atencao');
  assert.equal(faixaDeDias(61), 'alerta');
  assert.equal(faixaDeDias(100), 'alerta');
  assert.equal(faixaDeDias(101), 'parado');
});

const proc = (o) => ({ id: 1, process_number: TJES, client_name: 'Cliente Exemplo', phase: 'instrucao', suggested_phase: null,
  status: 'ativo', ultimo_movimento_em: '2026-11-10T10:00:00Z', ultimo_titulo: 'Juntada', court: 'Vara X', case_id: null, client_id: 1, ...o });

test('termômetro: dias, faixas, encerrados fora, fase a conferir e login que falta', () => {
  const t = montarTermometro([
    proc({ id: 1 }),                                                         // 8 dias, em dia
    proc({ id: 2, ultimo_movimento_em: '2026-07-01T10:00:00Z', process_number: JFES }), // 140 dias, parado
    proc({ id: 3, ultimo_movimento_em: null, process_number: TRT17 }),       // sem movimento
    proc({ id: 4, phase: 'encerrado' }),                                     // fora
    proc({ id: 5, status: 'arquivado' }),                                    // fora
    proc({ id: 6, suggested_phase: 'recurso', process_number: TJES_2G, ultimo_movimento_em: '2026-09-01T10:00:00Z' }), // 78 dias
  ], ['tjes_pje1g'], HOJE);

  assert.equal(t.total_ativos, 4);
  assert.equal(t.encerrados, 2);
  assert.deepEqual(t.por_faixa, { em_dia: 1, atencao: 0, alerta: 1, parado: 1, sem_movimento: 1 });
  assert.equal(t.processos[0].id, 3, 'sem movimento vem primeiro');
  assert.equal(t.processos[1].id, 2, 'depois o mais parado');
  assert.equal(t.processos.find((p) => p.id === 2).dias_parado, 140);
  assert.equal(t.processos.find((p) => p.id === 6).fase_a_conferir, true);
  assert.equal(t.processos.find((p) => p.id === 1).fase_a_conferir, false);
  assert.equal(t.parados_100, 1);
  assert.deepEqual(t.por_fase.instrucao, 4);
  // temperatura = % dos ativos com movimento nos últimos 60 dias
  assert.equal(t.temperatura, 25);

  const logins = Object.fromEntries(t.logins.map((l) => [l.id, l]));
  assert.equal(logins.tjes_pje1g.situacao, 'ligado');
  assert.equal(logins.tjes_pje2g.situacao, 'falta_login');
  assert.equal(logins.eproc_jfes.situacao, 'falta_login');
  assert.equal(logins.eproc_jfes.processos, 1);
  assert.equal(logins.trt17_pje1g.situacao, 'falta_login');
  assert.equal(t.processos.find((p) => p.id === 2).sistema.situacao, 'falta_login');
});

test('termômetro conta as decisões (quente/morno/frio) e soma o valor em causa dos ativos', async () => {
  const { montarTermometro } = await import('../dist/services/termometroCasos.js');
  const base = { client_id: 1, client_name: 'X', case_id: null, court: null, phase: 'inicial', suggested_phase: null, status: 'ativo', ultimo_movimento_em: '2026-11-01', ultimo_titulo: null };
  const t = montarTermometro([
    { ...base, id: 1, process_number: '5000001-11.2026.8.08.0024', temperatura_decisao_tipo: 'quente', valor_causa: '1000.50' },
    { ...base, id: 2, process_number: '5000002-11.2026.8.08.0024', temperatura_decisao_tipo: null, valor_causa: null },
    { ...base, id: 3, process_number: '5000003-11.2026.8.08.0024', temperatura_decisao_tipo: 'frio', valor_causa: 500, status: 'arquivado' },
  ], [], new Date('2026-11-18'));
  assert.deepEqual(t.por_decisao, { quente: 1, morno: 1, frio: 0 });
  assert.equal(t.valor_em_causa, 1000.5);
});

// Desempenho por área, tribunal, fase e instância — 17/12/2026 (Jessica: "onde ganhamos mais e onde ganhamos menos").
// Conta ativos E encerrados: o resultado final costuma estar no encerrado.
test('tribunal pelo número CNJ', async () => {
  const { tribunalDoProcesso } = await import('../dist/services/termometroCasos.js');
  assert.deepEqual(tribunalDoProcesso(TJES), { id: 'tjes', nome: 'TJES' });
  assert.equal(tribunalDoProcesso(TJES_2G).id, 'tjes', '2º grau do TJES é o mesmo tribunal');
  assert.deepEqual(tribunalDoProcesso(JFES), { id: 'trf2', nome: 'Justiça Federal (TRF2)' });
  assert.deepEqual(tribunalDoProcesso(TRT17), { id: 'trt17', nome: 'TRT17' });
  assert.deepEqual(tribunalDoProcesso(TJMG), { id: 'tj13', nome: 'TJMG' });
  assert.equal(tribunalDoProcesso('0000001-11.2026.3.00.0000').nome, 'STJ');
  assert.deepEqual(tribunalDoProcesso(null), { id: 'sem_numero', nome: 'Sem número CNJ' });
});

test('desempenho: taxa de êxito por grupo, com encerrados, e onde ganhamos mais e menos', async () => {
  const { desempenhoPorGrupo } = await import('../dist/services/termometroCasos.js');
  const p = (id, numero, judicial_area, phase, instancia, temperatura_decisao_tipo, status = 'ativo') =>
    ({ id, process_number: numero, judicial_area, phase, instancia, temperatura_decisao_tipo, status });
  const lista = [
    // Consumidor no TJES: 3 ganhos, 1 perdido (75%), um deles encerrado.
    p(1, TJES, 'consumidor', 'encerrado', 'juizado', 'quente', 'arquivado'),
    p(2, TJES, 'consumidor', 'sentenca', 'juizado', 'quente'),
    p(3, TJES, 'consumidor', 'recurso', 'turma_recursal', 'quente'),
    p(4, TJES, 'consumidor', 'recurso', 'turma_recursal', 'frio'),
    // Previdenciário na JF: 1 ganho, 3 perdidos (25%).
    p(5, JFES, 'previdenciario', 'sentenca', 'juizado', 'frio'),
    p(6, JFES, 'previdenciario', 'sentenca', 'juizado', 'frio'),
    p(7, JFES, 'previdenciario', 'encerrado', 'juizado', 'frio'),
    p(8, JFES, 'previdenciario', 'recurso', 'turma_recursal', 'quente'),
    // Sem decisão e sem área: entra no total, não na taxa.
    p(9, TRT17, null, 'inicial', null, null),
  ];
  const d = desempenhoPorGrupo(lista);
  assert.deepEqual(d.geral, { quente: 4, morno: 1, frio: 4, total: 9, taxa_exito: 50 });

  const area = Object.fromEntries(d.area.map((g) => [g.chave, g]));
  assert.equal(area.consumidor.taxa_exito, 75);
  assert.equal(area.previdenciario.taxa_exito, 25);
  assert.equal(area.nao_classificada.total, 1);
  assert.equal(area.nao_classificada.taxa_exito, null, 'sem decisão de mérito não tem taxa');
  assert.equal(d.area[0].total >= d.area[1].total, true, 'ordenado por total');

  const trib = Object.fromEntries(d.tribunal.map((g) => [g.chave, g]));
  assert.equal(trib.tjes.nome, 'TJES');
  assert.equal(trib.tjes.taxa_exito, 75);
  assert.equal(trib.trf2.taxa_exito, 25);

  const fase = Object.fromEntries(d.fase.map((g) => [g.chave, g]));
  assert.equal(fase.encerrado.total, 2, 'encerrados contam');
  assert.equal(fase.encerrado.taxa_exito, 50);

  const inst = Object.fromEntries(d.instancia.map((g) => [g.chave, g]));
  assert.equal(inst.nao_informada.total, 1);
  assert.equal(inst.turma_recursal.taxa_exito, 67);

  // Ranking: só grupos com pelo menos 3 decisões de mérito; melhores e piores não se repetem.
  assert.ok(d.melhores.length > 0 && d.piores.length > 0);
  assert.ok(d.melhores.every((g) => g.quente + g.frio >= 3));
  assert.equal(d.melhores[0].taxa_exito, 75);
  assert.equal(d.piores[0].taxa_exito, 25);
  const chaves = (l) => l.map((g) => `${g.dimensao}:${g.chave}`);
  assert.equal(chaves(d.melhores).filter((c) => chaves(d.piores).includes(c)).length, 0);
  assert.ok(['area', 'tribunal', 'fase', 'instancia'].includes(d.melhores[0].dimensao));

  // Grupo sem informação (sem instância) não entra no ranking, mesmo com decisões suficientes.
  const semInst = desempenhoPorGrupo([1, 2, 3].map((i) => p(i, TJES, 'civel', 'sentenca', null, 'quente')));
  assert.equal(semInst.instancia[0].chave, 'nao_informada');
  assert.ok(![...semInst.melhores, ...semInst.piores].some((g) => g.chave === 'nao_informada'));
});

test('montarTermometro devolve o desempenho com encerrados', () => {
  const t = montarTermometro([
    { id: 1, process_number: TJES, status: 'arquivado', phase: 'encerrado', temperatura_decisao_tipo: 'quente' },
    { id: 2, process_number: TJES, status: 'ativo', phase: 'inicial', temperatura_decisao_tipo: 'frio' },
  ], [], HOJE);
  assert.equal(t.total_ativos, 1);
  assert.equal(t.desempenho.geral.total, 2);
  assert.equal(t.desempenho.geral.taxa_exito, 50);
});
