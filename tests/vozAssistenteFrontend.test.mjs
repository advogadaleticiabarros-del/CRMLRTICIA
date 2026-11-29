// Tela do assistente de voz (29/11/2026): o arquivo carrega sem erro de sintaxe,
// usa só a rota de leitura e entra no index.html.
import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const js = readFileSync(new URL('../public/vozAssistente.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

test('vozAssistente.js tem sintaxe válida', () => {
  assert.doesNotThrow(() => new vm.Script(js, { filename: 'vozAssistente.js' }));
});

test('só chama a rota do assistente de voz (nada de gravar ou enviar)', () => {
  const rotas = [...js.matchAll(/api\('([^']+)'/g)].map((m) => m[1]);
  assert.deepStrictEqual([...new Set(rotas)], ['/voz/perguntar']);
  assert.ok(!/sendText|whatsapp/i.test(js));
});

test('animação: compute e render em WGSL, com reserva em Canvas 2D', () => {
  assert.match(js, /@compute @workgroup_size\(64\)/);
  assert.match(js, /fn vs\(/);
  assert.match(js, /fn fs\(/);
  assert.match(js, /motorCanvas/);
  assert.match(js, /logo-sem-fundo\.png/);
});

test('index.html carrega o assistente depois do app.js', () => {
  assert.ok(html.indexOf('/vozAssistente.js') > html.indexOf('/app.js'));
});
