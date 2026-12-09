// Todos os tribunais da Dra. (09/12/2026): qual sistema atende cada número CNJ.
// Recurso no 2º grau mantém o número do 1º grau, então o sistema do 2º grau
// precisa atender os números de origem do 1º grau. Números FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'mni-sis-'));
execSync(`npx tsc src/services/mni/sistemas.ts --outDir "${out}" --module commonjs --target es2020 --skipLibCheck --types node`, { stdio: "pipe" });
const sis = (await import(pathToFileURL(path.join(out, 'sistemas.js')).href)).default;

const quem = (n) => sis.SISTEMAS_MNI.filter((s) => s.atende(n)).map((s) => s.id).sort();

test('federal do ES: eproc da JFES e eproc do TRF2 (apelação com o mesmo número)', () => {
  assert.deepEqual(quem('5000001-11.2026.4.02.5001'), ['eproc_jfes', 'eproc_trf2']);
  assert.deepEqual(quem('5000001-11.2026.4.02.0000'), ['eproc_trf2'], 'agravo direto no TRF2');
});

test('trabalho: TRT da origem nos dois graus, e o TST para qualquer trabalhista', () => {
  assert.deepEqual(quem('0000001-11.2026.5.09.0020'), ['trt9_pje1g', 'trt9_pje2g', 'tst_pje']);
  assert.deepEqual(quem('0000001-11.2026.5.04.0541'), ['trt4_pje1g', 'trt4_pje2g', 'tst_pje']);
  assert.deepEqual(quem('0000001-11.2026.5.17.0001'), ['trt17_pje1g', 'trt17_pje2g', 'tst_pje']);
});

test('estadual do ES nos dois graus; TJPR e TJMG sem ligação direta', () => {
  assert.deepEqual(quem('5000001-11.2026.8.08.0012'), ['tjes_pje1g', 'tjes_pje2g']);
  assert.deepEqual(quem('0000001-11.2026.8.16.0017'), []);
  assert.deepEqual(quem('1000001-11.2026.8.13.0000'), []);
});

test('robô do PJe-JT: cada sistema sabe o endereço do seu tribunal', () => {
  const s = Object.fromEntries(sis.SISTEMAS_MNI.map((x) => [x.id, x]));
  assert.equal(s.trt9_pje1g.url, 'https://pje.trt9.jus.br/primeirograu');
  assert.equal(s.tst_pje.url, 'https://pje.tst.jus.br/tst');
  assert.equal(s.tst_pje.pjeJt, 'tst');
  assert.equal(s.eproc_trf2.url, 'https://eproc-ws.trf2.jus.br/eproc/ws/controlador_ws.php?srv=intercomunicacao2.2');
});
