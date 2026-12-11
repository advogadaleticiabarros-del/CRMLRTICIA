// Trabalho demorado do conector do Claude (11/12/2026): espera até o limite, senão "preparando";
// a próxima chamada pega o mesmo trabalho, sem refazer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarPreparo } from '../dist/services/preparoEmSegundoPlano.js';

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

test('rápido: devolve pronto', async () => {
  const preparar = criarPreparo();
  const r = await preparar('a', async () => 42, { esperaMs: 200 });
  assert.equal(r.pronto, true); assert.equal(r.valor, 42);
});

test('demorado: "preparando" e a chamada seguinte reaproveita o mesmo trabalho', async () => {
  const preparar = criarPreparo();
  let vezes = 0;
  const fazer = async () => { vezes++; await dormir(80); return 'ok'; };
  const a = await preparar('b', fazer, { esperaMs: 10 });
  assert.equal(a.pronto, false);
  const b = await preparar('b', fazer, { esperaMs: 500 });
  assert.equal(b.pronto, true); assert.equal(b.valor, 'ok');
  const c = await preparar('b', fazer, { esperaMs: 10 });
  assert.equal(c.pronto, true);
  assert.equal(vezes, 1);
});

test('"novo" refaz o que já estava pronto; erro não fica guardado', async () => {
  const preparar = criarPreparo();
  let vezes = 0;
  await preparar('c', async () => ++vezes);
  const r = await preparar('c', async () => ++vezes, { novo: true });
  assert.equal(r.valor, 2);
  await assert.rejects(preparar('d', async () => { throw new Error('falhou'); }));
  const ok = await preparar('d', async () => 'depois');
  assert.equal(ok.valor, 'depois');
});

test('pronto vence depois da validade', async () => {
  let t = 0;
  const preparar = criarPreparo({ validadeMs: 1000, agora: () => t });
  let vezes = 0;
  await preparar('e', async () => ++vezes);
  t = 5000;
  const r = await preparar('e', async () => ++vezes);
  assert.equal(r.valor, 2);
});
