// tests/okrTrimestre.test.mjs — OKRs do trimestre: trimestre, avaliação de cada resultado-chave,
// meses com a meta batida, mediana e tempo da 1ª resposta no WhatsApp.
import { test } from 'node:test';
import assert from 'node:assert';
import {
  trimestreDe, parseTrimestre, avaliarKr, montarOkr, contarMesesBatidos,
  mediana, primeiraResposta, ehHorarioComercial, KRS,
} from '../dist/services/okrTrimestre.js';

test('trimestreDe: novembro cai no 4º trimestre, com os 3 meses e as datas', () => {
  const t = trimestreDe('2026-11-30');
  assert.deepStrictEqual(t, { id: '2026-T4', inicio: '2026-10-01', fim: '2026-12-31', meses: ['2026-10', '2026-11', '2026-12'] });
  assert.strictEqual(trimestreDe('2027-01-05').id, '2027-T1');
  assert.strictEqual(trimestreDe('2027-06-30').fim, '2027-06-30');
});

test('parseTrimestre: aceita "2027-T1" e recusa texto inválido', () => {
  assert.strictEqual(parseTrimestre('2027-T1').inicio, '2027-01-01');
  assert.strictEqual(parseTrimestre('2027-T5'), null);
  assert.strictEqual(parseTrimestre("2027-T1' OR 1"), null);
});

const def = (chave) => KRS.find((k) => k.chave === chave);

test('avaliarKr "maior é melhor": 20% de conversão com meta 25% = 80%, perto', () => {
  assert.deepStrictEqual(avaliarKr(def('conversao_leads_pct'), 20, 25), { progresso: 80, situacao: 'perto' });
  assert.deepStrictEqual(avaliarKr(def('conversao_leads_pct'), 30, 25), { progresso: 100, situacao: 'atingido' });
  assert.deepStrictEqual(avaliarKr(def('conversao_leads_pct'), 5, 25), { progresso: 20, situacao: 'longe' });
});

test('avaliarKr "menor é melhor": 12% de inadimplência com meta 10% fica perto; 8% atinge', () => {
  assert.deepStrictEqual(avaliarKr(def('inadimplencia_pct'), 12, 10), { progresso: 83, situacao: 'perto' });
  assert.deepStrictEqual(avaliarKr(def('inadimplencia_pct'), 8, 10), { progresso: 100, situacao: 'atingido' });
});

test('avaliarKr com meta zero: 0 atinge, 1 fica perto, 3 fica longe', () => {
  const d = def('prazos_vencidos_sem_baixa');
  assert.deepStrictEqual(avaliarKr(d, 0, 0), { progresso: 100, situacao: 'atingido' });
  assert.deepStrictEqual(avaliarKr(d, 1, 0), { progresso: 75, situacao: 'perto' });
  assert.deepStrictEqual(avaliarKr(d, 3, 0), { progresso: 25, situacao: 'longe' });
});

test('avaliarKr sem dado nenhum fica "sem dados", não vermelho', () => {
  assert.deepStrictEqual(avaliarKr(def('dias_contrato_protocolo'), null, 15), { progresso: null, situacao: 'sem_dados' });
});

test('contarMesesBatidos: conta meses fechados que bateram e o mês atual só se já bateu', () => {
  const meses = [
    { mes: '2026-10', meta: 8000, recebido: 9000 },
    { mes: '2026-11', meta: 8000, recebido: 5000 },
    { mes: '2026-12', meta: 8800, recebido: 0 },
  ];
  assert.deepStrictEqual(contarMesesBatidos(meses, '2026-11'), { batidos: 1, contados: 1 });
  assert.deepStrictEqual(contarMesesBatidos(meses, '2026-12'), { batidos: 1, contados: 2 }); // novembro fechou sem bater
  assert.deepStrictEqual(contarMesesBatidos([{ mes: '2026-11', meta: 8000, recebido: 8100 }], '2026-11'), { batidos: 1, contados: 1 });
  // mês atual ainda não batido não conta como falha
  assert.deepStrictEqual(contarMesesBatidos([{ mes: '2026-11', meta: 8000, recebido: 100 }], '2026-11'), { batidos: 0, contados: 0 });
});

test('mediana: par, ímpar e lista vazia', () => {
  assert.strictEqual(mediana([5, 1, 3]), 3);
  assert.strictEqual(mediana([1, 2, 3, 10]), 2.5);
  assert.strictEqual(mediana([]), null);
});

test('ehHorarioComercial: segunda a sexta, das 8h às 18h', () => {
  assert.strictEqual(ehHorarioComercial('2026-11-30 09:15:00'), true);  // segunda
  assert.strictEqual(ehHorarioComercial('2026-11-30 18:00:00'), false);
  assert.strictEqual(ehHorarioComercial('2026-11-29 10:00:00'), false); // domingo
  assert.strictEqual(ehHorarioComercial('2026-11-30 07:59:00'), false);
});

test('primeiraResposta: mede do início do atendimento até a resposta de uma pessoa da equipe', () => {
  const msgs = [
    // contato A: escreve 9h00, de novo 9h05, respondemos 9h20 → 20 min
    { phone: 'A', from_me: 0, msg_time: '2026-11-30 09:00:00' },
    { phone: 'A', from_me: 0, msg_time: '2026-11-30 09:05:00' },
    { phone: 'A', from_me: 1, msg_time: '2026-11-30 09:20:00' },
    // A continua a conversa 9h40 (menos de 4h depois): não é atendimento novo
    { phone: 'A', from_me: 0, msg_time: '2026-11-30 09:40:00' },
    { phone: 'A', from_me: 1, msg_time: '2026-11-30 11:00:00' },
    // A volta 16h00 (mais de 4h sem conversa): atendimento novo, respondido 16h50 → 50 min
    { phone: 'A', from_me: 0, msg_time: '2026-11-30 16:00:00' },
    { phone: 'A', from_me: 1, msg_time: '2026-11-30 16:50:00' },
    // contato B: escreve no domingo → fora do horário, não entra
    { phone: 'B', from_me: 0, msg_time: '2026-11-29 10:00:00' },
    { phone: 'B', from_me: 1, msg_time: '2026-11-30 08:30:00' },
    // contato C: escreve 11h e ninguém respondeu
    { phone: 'C', from_me: 0, msg_time: '2026-11-30 11:00:00' },
  ];
  // 3 atendimentos: 20 min (no prazo), 50 min (fora), sem resposta (fora) → 33,3%
  assert.deepStrictEqual(primeiraResposta(msgs), { mediana_min: 35, respondidas: 2, sem_resposta: 1, no_prazo: 1, pct_no_prazo: 33.3 });
});

test('primeiraResposta: a ordem de chegada da lista não importa', () => {
  const msgs = [
    { phone: 'A', from_me: 1, msg_time: '2026-11-30 09:30:00' },
    { phone: 'A', from_me: 0, msg_time: '2026-11-30 09:00:00' },
  ];
  assert.deepStrictEqual(primeiraResposta(msgs), { mediana_min: 30, respondidas: 1, sem_resposta: 0, no_prazo: 1, pct_no_prazo: 100 });
});

test('primeiraResposta: mensagem automática ou de agente não conta como resposta da equipe', () => {
  const msgs = [
    { phone: 'A', from_me: 0, msg_time: '2026-11-30 09:00:00' },
    { phone: 'A', from_me: 1, msg_time: '2026-11-30 09:01:00', sent_by: 'Automático — onboarding matinal' },
    { phone: 'A', from_me: 1, msg_time: '2026-11-30 09:02:00', sent_by: 'Agente Dra. Lívia' },
    { phone: 'A', from_me: 1, msg_time: '2026-11-30 09:03:00', sent_by: 'Assistente do CRM' },
    { phone: 'A', from_me: 1, msg_time: '2026-11-30 09:40:00', sent_by: 'Administrador' },
  ];
  assert.deepStrictEqual(primeiraResposta(msgs), { mediana_min: 40, respondidas: 1, sem_resposta: 0, no_prazo: 0, pct_no_prazo: 0 });
});

test('primeiraResposta: conversas da equipe e de parceiros ficam fora (número com ou sem 55 e 9º dígito)', () => {
  const msgs = [
    { phone: '5527999990000', from_me: 0, msg_time: '2026-11-30 09:00:00' },
    { phone: '5527999990000', from_me: 1, msg_time: '2026-11-30 09:00:30' },
    { phone: '5527988887777', from_me: 0, msg_time: '2026-11-30 10:00:00' },
    { phone: '5527988887777', from_me: 1, msg_time: '2026-11-30 10:20:00' },
  ];
  assert.deepStrictEqual(primeiraResposta(msgs, { ignorarFones: ['27 99999-0000'] }), { mediana_min: 20, respondidas: 1, sem_resposta: 0, no_prazo: 1, pct_no_prazo: 100 });
});

test('primeiraResposta: sem atendimento nenhum, porcentagem fica nula', () => {
  assert.deepStrictEqual(primeiraResposta([]), { mediana_min: null, respondidas: 0, sem_resposta: 0, no_prazo: 0, pct_no_prazo: null });
});

test('montarOkr: agrupa por objetivo, usa a meta salva no lugar da padrão e resume', () => {
  const t = trimestreDe('2026-11-30');
  const r = montarOkr({
    trimestre: t,
    valores: { conversao_leads_pct: { atual: 30, detalhe: '3 de 10 leads' }, prazos_vencidos_sem_baixa: { atual: 0 } },
    metas: { conversao_leads_pct: 40 },
  });
  assert.strictEqual(r.trimestre.id, '2026-T4');
  assert.strictEqual(r.objetivos.length, 3);
  const krs = r.objetivos.flatMap((o) => o.krs);
  assert.strictEqual(krs.length, KRS.length);
  const conv = krs.find((k) => k.chave === 'conversao_leads_pct');
  assert.strictEqual(conv.meta, 40);
  assert.strictEqual(conv.meta_padrao, false);
  assert.strictEqual(conv.situacao, 'perto'); // 30 de 40 = 75%
  assert.strictEqual(conv.detalhe, '3 de 10 leads');
  const prazos = krs.find((k) => k.chave === 'prazos_vencidos_sem_baixa');
  assert.strictEqual(prazos.meta_padrao, true);
  assert.strictEqual(prazos.situacao, 'atingido');
  assert.strictEqual(r.resumo.atingidos, 1);
  assert.strictEqual(r.resumo.com_dados, 2);
  assert.strictEqual(r.resumo.total, KRS.length);
});
