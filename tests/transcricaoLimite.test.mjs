// tests/transcricaoLimite.test.mjs — limite por minuto do Groq (22/12/2026).
// O Groq aceita 10 transcrições por minuto; acima disso a transcrição falhava
// com "Rate limit reached ... try again in 6s" e virava aviso de erro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { segundosParaTentarDeNovo, criarLimitador } from '../dist/services/whatsappTranscricao.js';

test('tempo de espera: usa Retry-After, depois a mensagem, depois 10 s', () => {
  assert.equal(segundosParaTentarDeNovo('6', ''), 7);
  assert.equal(segundosParaTentarDeNovo(null, 'Rate limit reached ... Please try again in 6s. Need more tokens?'), 7);
  assert.equal(segundosParaTentarDeNovo(null, 'Please try again in 1m2.5s.'), 64);
  assert.equal(segundosParaTentarDeNovo(undefined, 'outro erro'), 10);
});

test('limitador: a 4ª chamada numa janela de 3 espera a mais antiga sair', async () => {
  let t = 0;
  const esperas = [];
  const lim = criarLimitador(3, 60_000, () => t, async (ms) => { esperas.push(ms); t += ms; });
  for (let i = 0; i < 3; i++) { await lim.esperarVaga(); t += 1000; }
  assert.deepEqual(esperas, []);
  await lim.esperarVaga();
  assert.equal(esperas.length, 1);
  assert.ok(t >= 60_000, `liberou cedo demais: ${t}`);
});

test('limitador: chamadas simultâneas não passam juntas do limite', async () => {
  let t = 0;
  let dormiu = 0;
  const lim = criarLimitador(2, 60_000, () => t, async (ms) => { dormiu++; t += ms; });
  await Promise.all([lim.esperarVaga(), lim.esperarVaga(), lim.esperarVaga()]);
  assert.equal(dormiu, 1);
});
