// Varredura de audiências em publicações antigas (10/12/2026): o que chegou
// antes da detecção automática (17/11) ou falhou na hora também vai à agenda.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { varrerAudienciasPendentes, extrairAudiencia, tituloAudiencia } from '../dist/services/audienciaDetectada.js';

const AGORA = new Date('2026-12-10T12:00:00Z');

test('só registra as movimentações com audiência futura (data e hora)', async () => {
  const chamadas = [];
  const r = await varrerAudienciasPendentes({
    listar: async () => [
      { id: 1, process_id: 10, texto: 'Fica designada audiência de instrução para 14/12/2026, às 16h15.' },
      { id: 2, process_id: 11, texto: 'Audiência realizada em 01/12/2026, às 10h.' },
      { id: 3, process_id: 12, texto: 'Designo audiência de conciliação para 05/11/2026 às 9h.' },
      { id: 4, process_id: 13, texto: 'Juntada de petição.' },
    ],
    registrar: async (mov, proc) => { chamadas.push([mov, proc]); return 99; },
  }, AGORA);
  assert.deepEqual(chamadas, [[1, 10]]);
  assert.deepEqual(r, { lidas: 4, comAudiencia: 1, lancadas: 1 });
});

test('falha numa movimentação não para a varredura', async () => {
  const r = await varrerAudienciasPendentes({
    listar: async () => [
      { id: 1, process_id: 10, texto: 'Designo audiência UNA para 20/01/2027 às 13h.' },
      { id: 2, process_id: 11, texto: 'Designo audiência UNA para 21/01/2027 às 13h.' },
    ],
    registrar: async (mov) => { if (mov === 1) throw new Error('banco fora'); return 5; },
  }, AGORA);
  assert.deepEqual(r, { lidas: 2, comAudiencia: 2, lancadas: 1, falhas: 1 });
});

test('audiência híbrida é reconhecida e aparece no título', () => {
  const a = extrairAudiencia('TELEPRESENCIAL/HÍBRIDA 1 - Designada audiência de instrução para 15/12/2026 às 15:30.', AGORA);
  assert.equal(a.modalidade, 'híbrida');
  assert.match(tituloAudiencia(a, 'Fulana', null), /\(híbrida\)/);
  const v = extrairAudiencia('Designo audiência de conciliação para 15/12/2026 às 15:30, por videoconferência.', AGORA);
  assert.equal(v.modalidade, 'virtual');
  const p = extrairAudiencia('Designo audiência de conciliação para 15/12/2026 às 15:30.', AGORA);
  assert.equal(p.modalidade, null);
});

test('"presencial" perto da audiência vence menção solta a videoconferência no texto', () => {
  const t = 'Despacho. A audiência de conciliação será realizada de forma presencial em 14/12/2026, às 16h15. As partes que não puderem comparecer não serão ouvidas por videoconferência.';
  const a = extrairAudiencia(t, AGORA);
  assert.equal(a.modalidade, 'presencial');
  assert.equal(a.virtual, false);
  assert.match(tituloAudiencia(a, 'Fulano', null), /\(presencial\)/);
  const tele = extrairAudiencia('Designo audiência telepresencial para 15/12/2026 às 10h.', AGORA);
  assert.equal(tele.modalidade, 'virtual');
});
