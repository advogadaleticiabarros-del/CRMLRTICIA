// Endereço direto de um processo (10/12/2026): o botão "Abrir o processo no
// CRM" do relatório leva a "#monitor?processo=ID", que abre o detalhe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('o roteador abre o detalhe do processo quando o endereço traz ?processo=ID', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const router = app.slice(app.indexOf('function router()'), app.indexOf('function router()') + 3000);
  assert.match(router, /hashParam\('processo'\)/);
  assert.match(router, /processDetail\(procLink/);
});

test('a rota usada no link existe (monitor) e o detalhe busca /api/processes/:id', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /monitor: 'Andamentos nos tribunais'/);
  assert.match(app, /api\('\/api\/processes\/' \+ id\)/);
});
