// tests/escritorioRotinasDosAgentes.test.mjs — varredura de 23/12/2026.
// O Escritório virtual mostra cada agente pelo que as rotinas dele fizeram (job_runs).
// Em 23/12, 13 rotinas trabalhavam sem dono (não apareciam em lugar nenhum, nem quando
// davam erro) e o Dr. Fábio ainda apontava a régua de cobrança desligada em 17/11.
// Rotina nova? Ponha no `jobs` do agente certo em src/services/escritorioVirtual.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const { AGENTES } = await import('../dist/services/escritorioVirtual.js');

function rotinasDoCodigo() {
  let src = '';
  const andar = (p) => {
    for (const e of fs.readdirSync(p, { withFileTypes: true })) {
      const q = path.join(p, e.name);
      if (e.isDirectory()) andar(q); else if (q.endsWith('.ts')) src += fs.readFileSync(q, 'utf8');
    }
  };
  andar(path.resolve('src'));
  return new Set([...src.matchAll(/runJob\(\s*[`'"]([^`'"]+)[`'"]/g)].map((m) => m[1]));
}

test('toda rotina do agente existe no código (nada de rotina morta no Escritório)', () => {
  const existem = rotinasDoCodigo();
  const mortas = AGENTES.flatMap((a) => a.jobs.filter((j) => !existem.has(j)).map((j) => `${a.nome}: ${j}`));
  assert.deepEqual(mortas, [], `Rotinas que não existem mais: ${mortas.join(', ')}`);
});

test('toda rotina do código tem um agente dono', () => {
  const doAgente = new Set(AGENTES.flatMap((a) => a.jobs));
  const orfas = [...rotinasDoCodigo()].filter((j) => !doAgente.has(j));
  assert.deepEqual(orfas, [], `Rotinas sem agente no Escritório virtual: ${orfas.join(', ')}`);
});
