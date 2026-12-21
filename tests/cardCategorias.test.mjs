// tests/cardCategorias.test.mjs
// Categorias da fatura do cartão (21/12/2026): a Jessica pediu uma categoria
// de escritório "IA para trabalho" (Jusbrasil, Claude Code) e a análise dos
// gastos de 2026 usou saúde, casa e lazer. Servidor e tela precisam ter a
// mesma lista, senão a revisão mostra uma categoria que o resumo não conhece.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const svc = fs.readFileSync(path.resolve('src/services/cardStatementService.ts'), 'utf8');
const app = fs.readFileSync(path.resolve('public/app.js'), 'utf8');

function chavesServidor() {
  const bloco = /CARD_CATEGORY_PT[^{]*\{([\s\S]*?)\};/.exec(svc)[1];
  return [...bloco.matchAll(/(\w+):\s*'/g)].map((m) => m[1]).sort();
}
function chavesTela() {
  const bloco = /const CARD_CATS = \[([\s\S]*?)\];/.exec(app)[1];
  return [...bloco.matchAll(/\['(\w+)'/g)].map((m) => m[1]).sort();
}

test('existe a categoria de escritório "IA para trabalho"', () => {
  assert.match(svc, /ia_trabalho:\s*'IA para trabalho \(escritório\)'/);
});

test('saúde, casa e lazer existem como categorias do cartão', () => {
  for (const c of ['saude', 'casa', 'lazer']) assert.ok(chavesServidor().includes(c), c);
});

test('a tela oferece as mesmas categorias do servidor (menos pagamento/estorno, que é automático)', () => {
  const servidor = chavesServidor().filter((c) => c !== 'pagamento_estorno');
  assert.deepEqual(chavesTela(), servidor);
});
