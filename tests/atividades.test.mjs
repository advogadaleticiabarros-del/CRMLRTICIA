// Contador de atividades e tempo trabalhado (17/12/2026, pedido da Jessica:
// "contador de atividades e tempo trabalhado [...] painel de atividades e
// performance"). Decisões dela: contagem automática com ajuste manual; cada
// pessoa vê o seu, a administração vê todos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  classificarAtividade, idsDoCaminho, tempoTrabalhado, minutoDe, montarPainel, FOLGA_MIN,
  nomeDeFerramenta, desempenhoFerramentas, PAPEIS_MEDIDOS,
} from '../dist/services/atividades.js';

test('gravações viram atividade com tipo jurídico; consultas não', () => {
  assert.equal(classificarAtividade('GET', '/api/cases/12'), null);
  assert.equal(classificarAtividade('PATCH', '/api/deadlines/5/status').tipo, 'prazo');
  assert.equal(classificarAtividade('POST', '/api/mesa/documento/9/final').tipo, 'peca');
  assert.equal(classificarAtividade('POST', '/api/mesa/documento/9/edicao').tipo, 'peca');
  assert.equal(classificarAtividade('PATCH', '/api/cases/12/production-stage').tipo, 'esteira');
  assert.equal(classificarAtividade('POST', '/api/documents').tipo, 'documento');
  assert.equal(classificarAtividade('POST', '/api/tarefas/3/ok').tipo, 'tarefa');
  assert.equal(classificarAtividade('POST', '/api/tasks').tipo, 'tarefa');
  assert.equal(classificarAtividade('POST', '/api/whatsapp-queue/enviar').tipo, 'atendimento');
  assert.equal(classificarAtividade('PUT', '/api/clients/4').tipo, 'cadastro');
  assert.equal(classificarAtividade('POST', '/api/calendar/events').tipo, 'agenda');
  assert.equal(classificarAtividade('POST', '/api/receitas').tipo, 'financeiro');
  assert.equal(classificarAtividade('POST', '/api/dative/cases/2/receber').tipo, 'dativo');
  assert.equal(classificarAtividade('POST', '/api/leis/conferir').tipo, 'pesquisa');
});

test('o próprio contador, login e avisos técnicos não contam como atividade', () => {
  for (const c of ['/api/atividade/presenca', '/api/auth/login', '/api/push/subscribe', '/api/erros', '/api/notifications/lidas']) {
    assert.equal(classificarAtividade('POST', c), null, c);
  }
});

test('a ação guarda a rota sem números nem consulta (não vaza dado do cliente)', () => {
  assert.equal(classificarAtividade('PATCH', '/api/deadlines/5/status?x=1').acao, 'PATCH /api/deadlines/:id/status');
  assert.equal(classificarAtividade('POST', '/api/clients/123/notes').acao, 'POST /api/clients/:id/notes');
});

test('acha o caso e o cliente pelo caminho', () => {
  assert.deepEqual(idsDoCaminho('/api/cases/12/production-stage'), { caseId: 12, clientId: null });
  assert.deepEqual(idsDoCaminho('/api/mesa/34/analisar'), { caseId: 34, clientId: null });
  assert.deepEqual(idsDoCaminho('/api/claude/casos/7/dossie'), { caseId: 7, clientId: null });
  assert.deepEqual(idsDoCaminho('/api/clients/9'), { caseId: null, clientId: 9 });
  assert.deepEqual(idsDoCaminho('/api/mesa/documento/9/final'), { caseId: null, clientId: null });
  assert.deepEqual(idsDoCaminho('/api/deadlines/5/status'), { caseId: null, clientId: null });
});

test('minuto de referência corta os segundos', () => {
  assert.equal(minutoDe(new Date('2026-12-17T10:31:59.900Z')).toISOString(), '2026-12-17T10:31:00.000Z');
});

const m = (hhmm, extra = {}) => ({ minuto: new Date(`2026-12-17T${hhmm}:00Z`), ...extra });

test('tempo: minutos ativos e pausas curtas contam; pausa longa abre outro bloco', () => {
  // 09:00, 09:05 (pausa de 4 min, conta), 09:06; depois 10:00 (pausa de 53 min, não conta).
  const r = tempoTrabalhado([m('09:00'), m('09:05'), m('09:06'), m('10:00')]);
  assert.equal(r.minutos, 8); // 09:00 até 09:06 = 7 minutos + 10:00 = 1
  assert.equal(r.blocos.length, 2);
  assert.equal(r.blocos[0].minutos, 7);
});

test('tempo: pausa exatamente na folga ainda conta; um minuto a mais não', () => {
  const ate = tempoTrabalhado([m('09:00'), m(`09:${String(FOLGA_MIN + 1).padStart(2, '0')}`)]);
  assert.equal(ate.blocos.length, 1);
  const passou = tempoTrabalhado([m('09:00'), m(`09:${String(FOLGA_MIN + 2).padStart(2, '0')}`)]);
  assert.equal(passou.blocos.length, 2);
});

test('tempo: minuto repetido (tela e Claude ao mesmo tempo) conta uma vez; ordem não importa', () => {
  const r = tempoTrabalhado([m('09:02', { origem: 'claude' }), m('09:00'), m('09:02', { origem: 'tela' })]);
  assert.equal(r.minutos, 3);
});

test('tempo: sem minutos, zero', () => {
  assert.deepEqual(tempoTrabalhado([]), { minutos: 0, blocos: [], porCaso: {}, semCaso: 0 });
});

test('tempo por caso: cada minuto vai para o caso que estava aberto ou foi mexido por último no bloco', () => {
  const r = tempoTrabalhado([m('09:00', { caseId: 1 }), m('09:01'), m('09:02', { caseId: 2 }), m('09:03'), m('11:00')]);
  assert.deepEqual(r.porCaso, { 1: 2, 2: 2 });
  assert.equal(r.semCaso, 1);
});

test('painel: horas, produção, prazos no prazo e por origem', () => {
  const p = montarPainel({
    minutos: [m('09:00', { origem: 'tela', caseId: 1 }), m('09:01', { origem: 'claude', caseId: 1 }), m('09:02', { origem: 'claude' })],
    eventos: [
      { tipo: 'peca', origem: 'claude', caseId: 1 }, { tipo: 'peca', origem: 'tela', caseId: 1 },
      { tipo: 'prazo', origem: 'tela', caseId: 1 }, { tipo: 'documento', origem: 'claude', caseId: null },
    ],
    ajustes: [{ minutos: 90, tipo: 'audiencia', caseId: 3 }],
    prazos: [
      { cumpridoEm: new Date('2026-12-10'), vencimento: new Date('2026-12-11') },
      { cumpridoEm: new Date('2026-12-12'), vencimento: new Date('2026-12-11') },
    ],
    prazosVencidosAbertos: 2,
    dias: 1,
  });
  assert.equal(p.tempo.minutosRegistrados, 3);
  assert.equal(p.tempo.minutosAjustados, 90);
  assert.equal(p.tempo.minutosTotal, 93);
  assert.equal(p.tempo.porOrigem.tela, 1);
  assert.equal(p.tempo.porOrigem.claude, 2);
  assert.equal(p.producao.total, 4);
  assert.equal(p.producao.porTipo.peca, 2);
  assert.equal(p.producao.viaClaude, 2);
  assert.equal(p.prazos.cumpridos, 2);
  assert.equal(p.prazos.noPrazo, 1);
  assert.equal(p.prazos.percentualNoPrazo, 50);
  assert.equal(p.prazos.vencidosAbertos, 2);
  assert.equal(p.tempo.porCaso.find((c) => c.caseId === 3).minutos, 90);
  // 09:02 não trouxe caso: continua no caso 1, que estava aberto.
  assert.equal(p.tempo.porCaso.find((c) => c.caseId === 1).minutos, 3);
  assert.equal(p.tempo.percentualEmCasos, 100);
  assert.deepEqual(p.tempo.dias.map((x) => [x.dia, x.inicio, x.fim]), [['2026-12-17', '06:00', '06:02']]);
  assert.equal(p.eficiencia.atividadesPorHora, Math.round((4 / (93 / 60)) * 10) / 10);
});

test('nome da ferramenta do Claude só passa se for um nome limpo', () => {
  assert.equal(nomeDeFerramenta('crm_dossie_da_peca'), 'crm_dossie_da_peca');
  assert.equal(nomeDeFerramenta('x; DROP'), null);
  assert.equal(nomeDeFerramenta(undefined), null);
});

test('desempenho das ferramentas: mediana, p95, erros e as lentas primeiro', () => {
  const linhas = [
    ...[100, 200, 300, 400, 5000].map((d) => ({ ferramenta: 'crm_dossie_da_peca', duracaoMs: d, status: 200 })),
    { ferramenta: 'crm_quem_sou', duracaoMs: 50, status: 200 },
    { ferramenta: 'crm_quem_sou', duracaoMs: 60, status: 500 },
  ];
  const r = desempenhoFerramentas(linhas);
  assert.equal(r[0].ferramenta, 'crm_dossie_da_peca');
  assert.equal(r[0].medianaMs, 300);
  assert.equal(r[0].p95Ms, 5000);
  assert.equal(r[0].lenta, true);
  assert.equal(r[1].erros, 1);
  assert.equal(r[1].lenta, false);
});

test('só a equipe interna é medida', () => {
  assert.ok(PAPEIS_MEDIDOS.includes('advogado'));
  assert.ok(!PAPEIS_MEDIDOS.includes('parceiro'));
  assert.ok(!PAPEIS_MEDIDOS.includes('cliente'));
});

test('painel vazio não divide por zero', () => {
  const p = montarPainel({ minutos: [], eventos: [], ajustes: [], prazos: [], prazosVencidosAbertos: 0, dias: 7 });
  assert.equal(p.tempo.minutosTotal, 0);
  assert.equal(p.eficiencia.atividadesPorHora, 0);
  assert.equal(p.prazos.percentualNoPrazo, null);
  assert.equal(p.tempo.mediaPorDiaTrabalhado, 0);
});
