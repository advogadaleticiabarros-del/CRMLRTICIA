// tests/quemPrecisaAgir.test.mjs — varredura de 23/12/2026.
// Em 30 dias chegaram 1.796 andamentos e 1.749 ficaram sem abrir; dos 664 que a IA leu,
// 605 eram rotina. A Dra. precisa ver só o que pede decisão dela. Regra fixa, sem IA;
// quando a IA já leu, a leitura dela ajuda.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { quemPrecisaAgir } = await import('../dist/services/centralAndamentos.js');

const q = (titulo, descricao = '', ia = {}) => quemPrecisaAgir({ titulo, descricao, aiTipo: ia.tipo, aiAcao: ia.acao, aiPrioridade: ia.prioridade }).nivel;

test('sentença, acórdão, decisão, citação, audiência e trânsito: advogada', () => {
  assert.equal(q('Julgado procedente em parte o pedido'), 'advogada');
  assert.equal(q('Sentença'), 'advogada');
  assert.equal(q('Acórdão'), 'advogada');
  assert.equal(q('Concedida a tutela provisória'), 'advogada');
  assert.equal(q('Expedição de citação'), 'advogada');
  assert.equal(q('Audiência de conciliação designada'), 'advogada');
  assert.equal(q('Trânsito em julgado'), 'advogada');
});

test('intimação para manifestar ou com prazo: advogada', () => {
  assert.equal(q('Intimação', 'Fica a parte autora intimada para, querendo, se manifestar no prazo de 15 dias'), 'advogada');
  assert.equal(q('Ato ordinatório', 'Intimem-se as partes para apresentar réplica'), 'advogada');
});

test('rotina do cartório: juntada, conclusos, remessa, certidão, recebimento', () => {
  for (const t of ['Juntada de petição', 'Conclusos para decisão', 'Remetidos os autos para a contadoria', 'Certidão expedida',
    'Recebidos os autos', 'Decorrido prazo de INSS', 'Publicado intimação em 10/12/2026', 'Mero expediente', 'Distribuído por sorteio']) {
    assert.equal(q(t), 'rotina', t);
  }
});

test('dinheiro e agenda vão para a equipe: alvará, RPV, precatório, perícia', () => {
  assert.equal(q('Expedição de alvará'), 'equipe');
  assert.equal(q('Expedida RPV'), 'equipe');
  assert.equal(q('Perícia agendada para 10/02/2027'), 'equipe');
  assert.equal(q('Depósito judicial realizado'), 'equipe');
});

test('a leitura da IA ajuda: ação "nenhuma" é rotina; prioridade alta é da advogada', () => {
  assert.equal(q('Andamento', 'texto sem palavra-chave', { acao: 'nenhuma', prioridade: 'Baixa' }), 'rotina');
  assert.equal(q('Andamento', 'texto sem palavra-chave', { acao: 'Apresentar contrarrazões', prioridade: 'Alta' }), 'advogada');
  assert.equal(q('Andamento', 'texto sem palavra-chave', { acao: 'Avisar o cliente', prioridade: 'Baixa' }), 'equipe');
  // A IA não rebaixa uma sentença para rotina.
  assert.equal(q('Sentença', '', { acao: 'nenhuma', prioridade: 'Baixa' }), 'advogada');
});

test('sem regra e sem IA: equipe confere (nunca some como rotina)', () => {
  const r = quemPrecisaAgir({ titulo: 'Alterado o valor da causa', descricao: '' });
  assert.equal(r.nivel, 'equipe');
  assert.ok(r.motivo.length > 3);
});
