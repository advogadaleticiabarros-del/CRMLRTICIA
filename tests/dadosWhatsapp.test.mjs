// Dados do WhatsApp — 22/12/2026. Contatos FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canalDoContato, anuncioDaMensagem, lerClassificacao, resumirContatos, motivosDeixados } from '../dist/services/dadosWhatsapp.js';

test('canal: cadastro, anúncio, depois o que a pessoa escreveu', () => {
  assert.equal(canalDoContato('indicacao', ['vi no site']), 'indicacao'); assert.equal(canalDoContato('Site (direto)', []), 'site'); assert.equal(canalDoContato('Meta Ads', []), 'anuncio');
  assert.equal(canalDoContato('whatsapp', ['Olá Dra. Letícia, gostaria de uma consulta.']), 'site'); assert.equal(canalDoContato(null, ['Olá Dra. Letícia, vim pelo site e gostaria de saber mais.']), 'site');
  assert.equal(canalDoContato(null, ['oi'], 'Campanha gestante'), 'anuncio'); assert.equal(canalDoContato(null, ['li o artigo de vocês']), 'blog'); assert.equal(canalDoContato(null, ['achei vocês no Google']), 'google');
  assert.equal(canalDoContato(null, ['A Maria me indicou']), 'indicacao'); assert.equal(canalDoContato(null, ['Bom dia']), 'nao_informado'); assert.equal(canalDoContato('whatsapp', []), 'nao_informado');
});

test('anúncio: só quando o WhatsApp marca como anúncio', () => {
  assert.equal(anuncioDaMensagem({ content: { contextInfo: { externalAdReply: { sourceType: 'ad', title: 'Demitida grávida?' } } } }), 'Demitida grávida?');
  assert.equal(anuncioDaMensagem({ content: { contextInfo: { externalAdReply: { title: 'Link comum' } } } }), null); assert.equal(anuncioDaMensagem(null), null);
});

test('classificação da IA: fora da lista vira nulo, lixo vira vazio', () => {
  assert.deepEqual(lerClassificacao('ok {"conversas":[{"n":1,"tipo":"chefe","area":"trabalhista","assunto":"Inventado","canal":"google","cidade":" Serra "}]}'), [{ n: 1, tipo: 'outro', area: 'trabalhista', assunto: null, canal: 'google', cidade: 'Serra' }]);
  assert.deepEqual(lerClassificacao('nada'), []);
});

const c = (x) => ({ phone: '1', tipo: 'interessado', canal: 'site', area: 'trabalhista', assunto: 'Horas extras', cidade: null, primeira: new Date('2026-12-01T12:00:00Z'), clienteDesde: null, ehCliente: false, respostaMin: 10, ...x });
test('conta só quem chegou procurando o escritório', () => {
  const r = resumirContatos([c({}), c({ canal: 'indicacao', ehCliente: true, tipo: 'cliente', clienteDesde: new Date('2026-12-05T12:00:00Z'), respostaMin: 30 }), c({ tipo: 'pessoal' }), c({ tipo: 'parceiro' }), c({ tipo: null }), c({ tipo: 'cliente' }),
    c({ ehCliente: true, tipo: 'cliente', clienteDesde: new Date('2026-01-05T12:00:00Z') }), c({ canal: null, primeira: new Date('2026-12-01T01:00:00Z'), respostaMin: null })]);
  assert.equal(r.novos, 3); assert.equal(r.viraramCliente, 1); assert.equal(r.clientesSemTelefone, 1); assert.equal(r.semClassificar, 1); assert.equal(r.respostaMin, 20);
  assert.deepEqual(r.porMes, [{ mes: '2026-11', novos: 1, clientes: 0 }, { mes: '2026-12', novos: 2, clientes: 1 }]);
  assert.deepEqual(r.canais.find((x) => x.canal === 'indicacao'), { canal: 'indicacao', nome: 'Indicação', novos: 1, clientes: 1 });
});

test('motivos de deixar para a equipe', () => assert.deepEqual(motivosDeixados(['["não respondi sozinha: caso urgente"]', ['não respondi sozinha: caso urgente', 'fala de valores'], null]), [{ label: 'caso urgente', n: 2 }]));
