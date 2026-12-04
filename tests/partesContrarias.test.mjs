// Partes contrárias: contra quem temos mais processos e onde mais ganhamos — 04/12/2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grupoDaParte, resumoPartesContrarias } from '../dist/services/partesContrarias.js';

test('grupo econômico: junta as empresas do mesmo banco e órgãos públicos', () => {
  assert.equal(grupoDaParte('BANCO BMG SA'), 'BMG');
  assert.equal(grupoDaParte('Itaú Unibanco S.A.'), 'Itaú');
  assert.equal(grupoDaParte('BANCO ITAU CONSIGNADO S.A.'), 'Itaú');
  assert.equal(grupoDaParte('INSTITUTO NACIONAL DO SEGURO SOCIAL - INSS'), 'INSS');
  assert.equal(grupoDaParte('BANCO DO ESTADO DO RIO GRANDE DO SUL SA'), 'Banrisul');
  assert.equal(grupoDaParte('BANCO PAN S.A.'), 'Pan');
  assert.equal(grupoDaParte('PANIFICADORA BOM PAO LTDA'), 'Panificadora Bom Pao Ltda');
  assert.equal(grupoDaParte('MUNICIPIO DE VITORIA'), 'Município de Vitoria');
  assert.equal(grupoDaParte('DASSEG SEGUROS S.A.'), 'Dasseg Seguros S.A.');
  assert.equal(grupoDaParte('SINDICATO NACIONAL DOS APOSENTADOS E IDOSOS DA FORCA SINDICAL'), 'Sindicato Nacional dos Aposentados e Idosos da Forca Sindical');
  assert.equal(grupoDaParte('CENTRO EDUCACIONAL VIVER LTDA - ME'), 'Centro Educacional Viver Ltda - ME');
  assert.equal(grupoDaParte('  '), null);
});

const proc = (id, extra) => ({
  id, process_number: `500000${id}-11.2026.8.08.0012`, client_id: id, client_name: `Cliente ${id}`, status: 'ativo',
  temperatura: 'morno', judicial_area: 'consumidor', classe: 'Procedimento do Juizado Especial Cível',
  orgao_julgador: 'CARIACICA - 4º JUIZADO ESPECIAL CIVEL', valor_causa: 10000, distribution_date: '2026-11-04',
  ultimo_movimento_em: '2026-12-01', confidential: 0, contrarias: ['BANCO BMG SA'], ...extra,
});

test('ranking: conta processos por grupo, vitórias, derrotas e taxa de êxito', () => {
  const r = resumoPartesContrarias([
    proc(1, { temperatura: 'quente' }),
    proc(2, { temperatura: 'quente', contrarias: ['BANCO BMG SA', 'BANCO BMG CONSIGNADO S.A.'] }),
    proc(3, { temperatura: 'frio' }),
    proc(4, { contrarias: ['INSTITUTO NACIONAL DO SEGURO SOCIAL - INSS'], temperatura: 'frio', judicial_area: 'previdenciario', valor_causa: null }),
    proc(5, { contrarias: [] }),
  ], new Date('2026-12-04'));

  assert.equal(r.total_processos, 5);
  assert.equal(r.sem_parte_contraria, 1);
  const bmg = r.partes.find((p) => p.grupo === 'BMG');
  assert.equal(bmg.processos, 3, 'o processo 2 conta uma vez só, mesmo com duas empresas do grupo');
  assert.deepEqual(bmg.decisoes, { quente: 2, morno: 0, frio: 1 });
  assert.equal(bmg.taxa_exito, 67);
  assert.equal(bmg.valor_em_causa, 30000);
  assert.deepEqual(bmg.nomes, ['BANCO BMG CONSIGNADO S.A.', 'BANCO BMG SA']);
  assert.equal(bmg.clientes, 3);
  assert.equal(r.partes[0].grupo, 'BMG', 'ordenado por número de processos');
  const inss = r.partes.find((p) => p.grupo === 'INSS');
  assert.equal(inss.taxa_exito, 0);
  assert.deepEqual(inss.por_area, [{ nome: 'previdenciario', n: 1 }]);
  assert.deepEqual(r.decisoes, { quente: 2, morno: 1, frio: 2 });
});

test('taxa de êxito só com decisão: sem quente nem frio fica null', () => {
  const r = resumoPartesContrarias([proc(1, {}), proc(2, {})], new Date('2026-12-04'));
  assert.equal(r.partes[0].taxa_exito, null);
});

test('processo arquivado conta no histórico, não nos ativos; parado há mais de 100 dias é marcado', () => {
  const r = resumoPartesContrarias([
    proc(1, { status: 'arquivado', temperatura: 'quente' }),
    proc(2, { ultimo_movimento_em: '2026-07-01' }),
  ], new Date('2026-12-04'));
  const bmg = r.partes[0];
  assert.equal(bmg.processos, 2);
  assert.equal(bmg.ativos, 1);
  assert.equal(bmg.parados, 1);
  assert.equal(bmg.lista.find((p) => p.id === 2).dias_parado, 156);
});

test('processo em segredo de justiça: não mostra o nome da parte, entra em grupo próprio', () => {
  const r = resumoPartesContrarias([proc(1, { confidential: 1, contrarias: ['FULANO DE TAL'] })], new Date('2026-12-04'));
  assert.equal(r.partes[0].grupo, 'Em segredo de justiça');
  assert.deepEqual(r.partes[0].nomes, []);
  assert.ok(!JSON.stringify(r).includes('FULANO'));
});
