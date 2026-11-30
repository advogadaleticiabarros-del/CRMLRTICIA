// Conector do Claude por login, de ponta a ponta com o servidor e o banco
// (30/11/2026): descobre, registra, autoriza, troca o código, usa o /mcp
// (que chama a própria API) e revoga. Sem banco neste ambiente, pula.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';

if (!existsSync(new URL('../dist/routes/conectorClaude.js', import.meta.url))) {
  execSync('npx tsc', { cwd: new URL('..', import.meta.url), stdio: 'ignore' });
}
const { db } = await import('../dist/config/database.js');
const { createApp } = await import('../dist/app.js');
const { emitirToken } = await import('../dist/middleware/auth.js');
const { TERMOS_VERSAO } = await import('../dist/services/termos.js');

const indisponivel = (e) => /Access denied|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|Unknown database/.test(String(e && e.message));

test('conector por login: do registro ao /mcp e à revogação', async (t) => {
  let admin;
  try {
    [[admin]] = await db.query("SELECT id, email, name, role, termos_versao FROM users WHERE role = 'admin' AND active = 1 ORDER BY id LIMIT 1");
  } catch (e) {
    if (indisponivel(e)) { t.skip(`banco indisponível: ${e.message}`); return; }
    throw e;
  }
  if (!admin) { t.skip('nenhum admin no banco de teste'); return; }

  const server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let clientId;
  await db.query('UPDATE users SET termos_versao = ? WHERE id = ?', [TERMOS_VERSAO, admin.id]);
  try {
    const jwt = await emitirToken({ id: admin.id, email: admin.email, name: admin.name, role: admin.role });
    const json = async (r) => ({ status: r.status, corpo: await r.json().catch(() => null), headers: r.headers });
    const rpc = (token, corpo) => fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify(corpo),
    }).then(json);

    // 1. Descoberta
    const semToken = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(semToken.status, 401);
    assert.match(semToken.headers.get('www-authenticate'), /resource_metadata=".*\/\.well-known\/oauth-protected-resource\/mcp"/);
    const recurso = await json(await fetch(`${base}/.well-known/oauth-protected-resource/mcp`));
    assert.equal(recurso.corpo.resource, `${base}/mcp`);
    const as = await json(await fetch(`${base}/.well-known/oauth-authorization-server`));
    assert.equal(as.corpo.authorization_endpoint, `${base}/claude/autorizar`);
    assert.deepEqual(as.corpo.code_challenge_methods_supported, ['S256']);

    // 2. Registro dinâmico
    const retorno = 'http://localhost:53999/callback';
    const reg = await json(await fetch(`${base}/oauth/registrar`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_name: 'Claude Code (teste)', redirect_uris: [retorno], token_endpoint_auth_method: 'none' }),
    }));
    assert.equal(reg.status, 201);
    clientId = reg.corpo.client_id;
    const ruim = await fetch(`${base}/oauth/registrar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ redirect_uris: ['https://evil.example/cb'] }) });
    assert.equal(ruim.status, 400);

    // 3. Tela de autorizar + aprovação com o login normal do CRM
    const tela = await fetch(`${base}/claude/autorizar?client_id=${clientId}`);
    assert.equal(tela.status, 200);
    assert.equal(tela.headers.get('x-frame-options'), 'DENY');
    const v = randomBytes(32).toString('base64url');
    const pedido = { client_id: clientId, redirect_uri: retorno, response_type: 'code', code_challenge: createHash('sha256').update(v).digest('base64url'), code_challenge_method: 'S256', state: 'abc' };
    const info = await json(await fetch(`${base}/api/claude-conector/pedido?${new URLSearchParams(pedido)}`, { headers: { Authorization: `Bearer ${jwt}` } }));
    assert.equal(info.status, 200, JSON.stringify(info.corpo));
    assert.equal(info.corpo.retorno, 'localhost:53999');
    const ap = await json(await fetch(`${base}/api/claude-conector/aprovar`, { method: 'POST', headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' }, body: JSON.stringify(pedido) }));
    assert.equal(ap.status, 200, JSON.stringify(ap.corpo));
    const destino = new URL(ap.corpo.redirecionar);
    assert.equal(destino.searchParams.get('state'), 'abc');

    // 4. Token (formulário, como o OAuth manda)
    const tok = await json(await fetch(`${base}/oauth/token`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code: destino.searchParams.get('code'), code_verifier: v, client_id: clientId, redirect_uri: retorno }).toString(),
    }));
    assert.equal(tok.status, 200, JSON.stringify(tok.corpo));
    assert.equal(tok.headers.get('cache-control'), 'no-store');
    const acesso = tok.corpo.access_token;
    assert.match(acesso, /^crm_oa_/);

    // 5. MCP
    const ini = await rpc(acesso, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'teste', version: '1' } } });
    assert.equal(ini.status, 200);
    assert.equal(ini.corpo.result.protocolVersion, '2025-06-18');
    assert.equal((await fetch(`${base}/mcp`, { method: 'POST', headers: { Authorization: `Bearer ${acesso}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) })).status, 202);
    const lista = await rpc(acesso, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    assert.ok(lista.corpo.result.tools.some((x) => x.name === 'crm_chamar'));
    const eu = await rpc(acesso, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'crm_quem_sou', arguments: {} } });
    assert.ok(!eu.corpo.result.isError, eu.corpo.result.content[0].text);
    assert.ok(eu.corpo.result.content[0].text.includes(admin.name));
    const excluir = await rpc(acesso, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'crm_chamar', arguments: { metodo: 'DELETE', caminho: '/api/tasks/999999999' } } });
    assert.equal(excluir.corpo.result.isError, true);
    assert.match(excluir.corpo.result.content[0].text, /PRECISA DE CONFIRMAÇÃO/);

    // 6. O token do Claude não alcança a tela de autorizar nem as chaves
    const bloqueado = await fetch(`${base}/api/claude-conector/pedido`, { headers: { Authorization: `Bearer ${acesso}` } });
    assert.equal(bloqueado.status, 403);
    assert.equal((await fetch(`${base}/api/claude-chaves/conexoes`, { headers: { Authorization: `Bearer ${acesso}` } })).status, 403);
    // O token de renovação nunca vale na API
    assert.equal((await fetch(`${base}/api/claude/eu`, { headers: { Authorization: `Bearer ${tok.corpo.refresh_token}` } })).status, 401);

    // 7. A conexão aparece em Configurações e a revogação derruba na hora
    const conexoes = await json(await fetch(`${base}/api/claude-chaves/conexoes`, { headers: { Authorization: `Bearer ${jwt}` } }));
    const minha = conexoes.corpo.find((c) => c.nome === 'Claude Code (teste)');
    assert.ok(minha);
    assert.equal((await fetch(`${base}/api/claude-chaves/conexoes/${minha.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${jwt}` } })).status, 200);
    const depois = await rpc(acesso, { jsonrpc: '2.0', id: 5, method: 'tools/list' });
    assert.equal(depois.status, 401);
  } finally {
    await db.query('UPDATE users SET termos_versao = ? WHERE id = ?', [admin.termos_versao ?? null, admin.id]);
    if (clientId) {
      await db.query('DELETE FROM claude_oauth_conexoes WHERE client_id = ?', [clientId]);
      await db.query('DELETE FROM claude_oauth_codigos WHERE client_id = ?', [clientId]);
      await db.query('DELETE FROM claude_oauth_clientes WHERE client_id = ?', [clientId]);
    }
    await new Promise((r) => server.close(r));
  }
});
