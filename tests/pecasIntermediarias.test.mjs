// Peças do meio do processo pelo Claude (17/12/2026, Fase 2 do MCP jurídico).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PECAS, tipoDaPeca, classificarDocumento, detectarDefesas, DEFESAS_BANCARIAS, sinaisDeTexto, prazoDaPeca, pedidoDeRedacao,
} from '../dist/services/pecasIntermediarias.js';

test('o ato da intimação vira o tipo de peça certo, conforme o rito', () => {
  assert.equal(tipoDaPeca('Recurso inominado', 'juizado'), 'recurso_inominado');
  assert.equal(tipoDaPeca('Contrarrazões', 'trabalho'), 'contrarrazoes');
  assert.equal(tipoDaPeca('Manifestar sobre os embargos', 'cpc'), 'contrarrazoes');
  assert.equal(tipoDaPeca('Embargos de declaração', 'cpc'), 'embargos_declaracao');
  assert.equal(tipoDaPeca('Réplica', 'cpc'), 'replica');
  assert.equal(tipoDaPeca('Manifestar sobre o laudo', 'cpc'), 'impugnacao_laudo');
  assert.equal(tipoDaPeca('Recurso ordinário', 'trabalho'), 'recurso_ordinario');
  assert.equal(tipoDaPeca('Recurso de revista', 'trabalho'), 'recurso_revista');
  assert.equal(tipoDaPeca('Recurso', 'juizado'), 'recurso_inominado');
  assert.equal(tipoDaPeca('Recurso', 'trabalho'), 'recurso_ordinario');
  assert.equal(tipoDaPeca('Cumprir / manifestar', 'cpc'), 'manifestacao');
  assert.equal(tipoDaPeca('', 'cpc'), 'manifestacao');
});

test('prazos por rito batem com a lei', () => {
  assert.equal(prazoDaPeca('recurso_inominado', 'juizado').dias, 10);
  assert.equal(prazoDaPeca('contrarrazoes', 'juizado').dias, 10);
  assert.equal(prazoDaPeca('contrarrazoes', 'trabalho').dias, 8);
  assert.equal(prazoDaPeca('contrarrazoes', 'cpc').dias, 15);
  assert.equal(prazoDaPeca('embargos_declaracao', 'juizado').dias, 5);
  assert.equal(prazoDaPeca('recurso_ordinario', 'trabalho').dias, 8);
  assert.equal(prazoDaPeca('replica', 'cpc').dias, 15);
  assert.equal(prazoDaPeca('replica', 'juizado').dias, null, 'no Juizado a réplica depende do prazo dado pelo juízo');
  assert.match(prazoDaPeca('apelacao', 'juizado').fundamento, /1\.003/); // sem rito próprio: cai no CPC
});

test('toda peça tem estrutura e cuidados', () => {
  for (const [k, p] of Object.entries(PECAS)) {
    assert.ok(p.nome && p.estrutura.length && p.cuidados.length, k);
  }
});

test('classifica os documentos do caso; minuta da IA nunca é peça da parte', () => {
  assert.equal(classificarDocumento('Minuta automática — Réplica — X', 'CONTESTAÇÃO', 'ia'), 'minuta_ia');
  assert.equal(classificarDocumento('Revisão da Petição — Minuta', 'texto'), 'minuta_ia');
  assert.equal(classificarDocumento('Defesa do banco.pdf', 'BANCO X S.A., já qualificado, vem apresentar CONTESTAÇÃO aos termos'), 'contestacao');
  assert.equal(classificarDocumento('documento 12.pdf', 'S E N T E N Ç A ... Ante o exposto, JULGO PROCEDENTE'), 'sentenca');
  assert.equal(classificarDocumento('peça.pdf', 'ACÓRDÃO. Acordam os juízes da Turma'), 'acordao');
  assert.equal(classificarDocumento('recurso banco.pdf', 'RAZÕES DE RECURSO INOMINADO'), 'recurso');
  assert.equal(classificarDocumento('Petição Inicial — Maria x Banco', 'AO JUÍZO... vem propor'), 'inicial');
  assert.equal(classificarDocumento('foto.jpg', ''), 'outro');
});

const CONTESTACAO = `PRELIMINARMENTE, da incompetência do Juizado diante da necessidade de perícia grafotécnica.
Da impugnação à gratuidade da justiça. No mérito, o contrato foi regularmente firmado pela parte autora,
mediante biometria facial e selfie, com geolocalização registrada. O valor foi creditado via TED na conta da autora,
que usufruiu do crédito. Caso haja condenação, a devolução deve ser simples, pois não houve má-fé.
Por fim, trata-se de mero aborrecimento.`;

test('acha as defesas do banco na ordem da contestação, com o trecho', () => {
  const r = detectarDefesas(CONTESTACAO, DEFESAS_BANCARIAS);
  const chaves = r.map((x) => x.chave);
  assert.deepEqual(chaves, [
    'incompetencia_juizado_pericia', 'impugnacao_gratuidade', 'contrato_assinado', 'biometria_assinatura_eletronica',
    'credito_em_conta', 'repeticao_simples_ma_fe', 'mero_aborrecimento',
  ]);
  assert.match(r[0].trecho, /pericia grafot|perícia grafot/i);
  assert.ok(r.every((x) => x.status === 'sugerida' && x.resposta.length > 50 && x.fundamentos.length));
});

test('defesa aprovada pela Dra. vem como aprovada; descartada não aparece', () => {
  const cat = DEFESAS_BANCARIAS.map((d) => ({ ...d, status: d.chave === 'mero_aborrecimento' ? 'aprovada' : d.chave === 'credito_em_conta' ? 'descartada' : 'sugerida' }));
  const r = detectarDefesas(CONTESTACAO, cat);
  assert.equal(r.find((x) => x.chave === 'mero_aborrecimento').status, 'aprovada');
  assert.equal(r.find((x) => x.chave === 'credito_em_conta'), undefined);
});

test('texto sem nenhuma defesa conhecida: lista vazia', () => {
  assert.deepEqual(detectarDefesas('Requer a juntada de procuração.', DEFESAS_BANCARIAS), []);
  assert.deepEqual(detectarDefesas('', DEFESAS_BANCARIAS), []);
});

test('sinais guardados no banco: sem acento, minúsculos; inválidos e curtos ficam de fora', () => {
  const r = sinaisDeTexto(['Cláusula de Arbitragem', '(', 'abc', 123]);
  assert.equal(r.length, 1);
  assert.ok(r[0].test('clausula de arbitragem'));
  assert.deepEqual(sinaisDeTexto(null), []);
});

test('pedido de redação: réplica sem contestação pede o PDF e manda chamar as defesas', () => {
  const p = pedidoDeRedacao('replica', { area: 'consumidor', temDefesas: false, temDocumentoRespondido: false }).join('\n');
  assert.match(p, /PDF/);
  assert.match(p, /crm_defesas_do_reu/);
  assert.match(p, /crm_regras_acao_bancaria/);
  assert.match(p, /crm_conferir_citacoes/);
  const q = pedidoDeRedacao('manifestacao', { area: 'trabalhista', temDefesas: false, temDocumentoRespondido: true }).join('\n');
  assert.doesNotMatch(q, /crm_regras_acao_bancaria|crm_defesas_do_reu/);
});
