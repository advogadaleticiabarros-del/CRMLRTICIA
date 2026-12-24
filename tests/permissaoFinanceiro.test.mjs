// tests/permissaoFinanceiro.test.mjs — varredura de 23/12/2026.
// O menu escondia o financeiro de estagiário, parceiro e comercial, mas a API respondia
// a qualquer papel da equipe. Agora o servidor confere (requireFinanceiro).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const { requireFinanceiro, FINANCEIRO_ROLES } = await import('../dist/middleware/auth.js');

function chamar(role) {
  let status = 200, seguiu = false;
  const res = { status(c) { status = c; return this; }, json() { return this; } };
  requireFinanceiro({ user: role ? { id: 1, role } : undefined }, res, () => { seguiu = true; });
  return seguiu ? 'passa' : status;
}

test('financeiro: Dra. (advogado), administração e secretaria passam; os outros papéis não', () => {
  assert.deepEqual(FINANCEIRO_ROLES, ['admin', 'advogado', 'staff']);
  for (const r of ['admin', 'advogado', 'staff']) assert.equal(chamar(r), 'passa', r);
  for (const r of ['estagiario', 'parceiro', 'comercial', 'cliente', 'parceiro_portal']) assert.equal(chamar(r), 403, r);
  assert.equal(chamar(null), 403);
});

test('toda rota de dinheiro passa pela trava no app.ts', () => {
  const app = fs.readFileSync(path.resolve('src/app.ts'), 'utf8');
  const rotas = ['financial', 'fiscal', 'receitas', 'parcelas', 'acordos', 'repasses', 'inadimplencias', 'cashflow',
    'bank-statement', 'card-statement', 'auditoria-financeira', 'payments', 'dashboards/financeiro'];
  for (const r of rotas) {
    const linha = app.split('\n').find((l) => l.includes(`app.use('/api/${r}',`));
    assert.ok(linha, `rota /api/${r} não encontrada`);
    assert.match(linha, /requireFinanceiro/, `/api/${r} sem requireFinanceiro`);
  }
});
