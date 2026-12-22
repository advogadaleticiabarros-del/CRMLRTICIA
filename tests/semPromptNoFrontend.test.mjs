// tests/semPromptNoFrontend.test.mjs — trava permanente (22/12/2026).
// O programa para Windows (Electron) não tem window.prompt(): o botão quebrava com
// "prompt() is not supported". Use pedirTexto(titulo, rotulo, valorInicial) do app.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('nenhum arquivo do frontend chama prompt() do navegador', () => {
  const pasta = path.resolve('public');
  const achados = [];
  for (const nome of fs.readdirSync(pasta)) {
    if (!nome.endsWith('.js')) continue;
    fs.readFileSync(path.join(pasta, nome), 'utf8').split('\n').forEach((linha, i) => {
      if (/(^|[^.\w])(window\.)?prompt\s*\(/.test(linha) && !/^\s*\/\//.test(linha)) achados.push(`${nome}:${i + 1}`);
    });
  }
  assert.deepEqual(achados, [], `Troque prompt() por pedirTexto(): ${achados.join(', ')}`);
});
