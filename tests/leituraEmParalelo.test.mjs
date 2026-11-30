// tests/leituraEmParalelo.test.mjs — transcrição dos arquivos em paralelo (Jessica, 30/11/2026:
// "está demorando muito para concluir as tarefas"). A Lucia mandou uma pasta inteira e a IA
// transcreveu ~20 PDFs um por vez: 17 minutos antes da leitura. Agora até 4 ao mesmo tempo,
// e o mesmo conteúdo pedido duas vezes ao mesmo tempo vai uma vez só para a IA.
import { test } from 'node:test';
import assert from 'node:assert';
import { emParalelo, lerUmaVez, refDoConteudo } from '../dist/services/leituraUnica.js';

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

test('emParalelo: devolve na ordem dos itens, mesmo terminando fora de ordem', async () => {
  const r = await emParalelo([30, 5, 20, 1], 4, async (ms, i) => { await espera(ms); return `${i}:${ms}`; });
  assert.deepStrictEqual(r, ['0:30', '1:5', '2:20', '3:1']);
});

test('emParalelo: nunca passa do limite de tarefas ao mesmo tempo', async () => {
  let agora = 0, pico = 0;
  await emParalelo(Array.from({ length: 10 }, (_, i) => i), 3, async () => {
    agora++; pico = Math.max(pico, agora);
    await espera(5);
    agora--;
  });
  assert.strictEqual(pico, 3);
});

test('emParalelo: é mais rápido que um por vez', async () => {
  const t0 = Date.now();
  await emParalelo([1, 2, 3, 4, 5, 6, 7, 8], 4, () => espera(40));
  assert.ok(Date.now() - t0 < 8 * 40 * 0.6, `levou ${Date.now() - t0} ms`);
});

test('emParalelo: erro de um item não derruba os outros (vira o valor de reserva)', async () => {
  const r = await emParalelo([1, 2, 3], 2, async (n) => { if (n === 2) throw new Error('IA caiu'); return n * 10; }, () => 0);
  assert.deepStrictEqual(r, [10, 0, 30]);
});

test('emParalelo: lista vazia', async () => {
  assert.deepStrictEqual(await emParalelo([], 4, async () => 1), []);
});

test('lerUmaVez: o mesmo conteúdo pedido ao mesmo tempo vai uma vez só para a IA', async () => {
  const m = new Map();
  const cache = { buscar: async (ref) => m.get(ref) ?? null, guardar: async (ref, _f, t) => { m.set(ref, t); } };
  let leituras = 0;
  const ler = async () => { leituras++; await espera(20); return 'TEXTO DO CONTRATO'; };
  const ref = refDoConteudo('texto', Buffer.from('%PDF contrato'));
  const r = await Promise.all([
    lerUmaVez(cache, ref, 'Contrato (3).pdf', ler),
    lerUmaVez(cache, ref, 'Contrato (6).pdf', ler),
    lerUmaVez(cache, ref, 'brb_carta_resumo.pdf', ler),
  ]);
  assert.deepStrictEqual(r, ['TEXTO DO CONTRATO', 'TEXTO DO CONTRATO', 'TEXTO DO CONTRATO']);
  assert.strictEqual(leituras, 1);
});

test('lerUmaVez: depois que a leitura em curso falha, o próximo pedido tenta de novo', async () => {
  const m = new Map();
  const cache = { buscar: async (ref) => m.get(ref) ?? null, guardar: async (ref, _f, t) => { m.set(ref, t); } };
  const ref = refDoConteudo('texto', 'falha-e-tenta');
  assert.strictEqual(await lerUmaVez(cache, ref, 'a.pdf', async () => null), null);
  assert.strictEqual(await lerUmaVez(cache, ref, 'a.pdf', async () => 'ok'), 'ok');
});
