// Conector do Claude por login (OAuth 2.1 + MCP), 30/11/2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { execSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'conector-'));
execSync(`npx tsc src/services/conectorClaude.ts src/services/mcpServidor.ts src/services/acessoClaude.ts --outDir "${out}" --module commonjs --target es2020 --skipLibCheck --types node`, { stdio: 'pipe' });
const imp = async (f) => (await import(pathToFileURL(path.join(out, f)).href)).default;
const cc = await imp('conectorClaude.js');
const mcp = await imp('mcpServidor.js');
const acesso = await imp('acessoClaude.js');
const { FERRAMENTAS, FERRAMENTAS_CONECTOR } = await import('../extensao-claude/server/ferramentas.js');
const { INSTRUCOES_CONECTOR } = await import('../extensao-claude/server/instrucoes.js');

const RETORNO = 'https://claude.ai/api/mcp/auth_callback';
const verificador = () => randomBytes(32).toString('base64url');
const desafio = (v) => createHash('sha256').update(v).digest('base64url');

function repoFake() {
  const clientes = new Map();
  const codigos = new Map();
  const conexoes = [];
  const usuarios = {
    1: { id: 1, email: 'dra@x', name: 'Dra. Fictícia', role: 'advogado', versaoSessao: 0 },
    2: { id: 2, email: 'c@x', name: 'Cliente', role: 'cliente', versaoSessao: 0 },
  };
  return {
    usuarios, conexoes,
    repo: {
      async salvarCliente(c) { clientes.set(c.clientId, c); },
      async cliente(id) { return clientes.get(id) || null; },
      async salvarCodigo(c) { codigos.set(c.codigoHash, { ...c, usado: false }); },
      async consumirCodigo(h) { const c = codigos.get(h); if (!c || c.usado) return null; c.usado = true; return c; },
      async criarConexao(c) { conexoes.push({ ...c, id: conexoes.length + 1, usos: 0, revogadaEm: null }); return conexoes.length; },
      async conexaoPorAcesso(h) { return conexoes.find((c) => c.acessoHash === h) || null; },
      async conexaoPorRenovacao(h) { return conexoes.find((c) => c.renovacaoHash === h) || null; },
      async trocarTokens(id, n, antiga) { const c = conexoes.find((x) => x.id === id); if (!c || c.renovacaoHash !== antiga || c.revogadaEm) return false; Object.assign(c, n); return true; },
      async marcarUso(id) { conexoes.find((c) => c.id === id).usos++; },
      async listarDoUsuario(u) { return conexoes.filter((c) => c.userId === u && !c.revogadaEm); },
      async revogar(id, u) { const c = conexoes.find((x) => x.id === id && x.userId === u && !x.revogadaEm); if (!c) return false; c.revogadaEm = new Date(); return true; },
      async revogarPorId(id) { const c = conexoes.find((x) => x.id === id); if (c && !c.revogadaEm) c.revogadaEm = new Date(); },
      async usuarioDaEquipe(id) { const u = usuarios[id]; return u && u.role !== 'cliente' ? u : null; },
    },
  };
}

/** Do registro ao token, como o Claude faz. */
async function conectar(s, userId = 1) {
  const cli = await s.registrarCliente({ client_name: 'Claude', redirect_uris: [RETORNO] });
  const v = verificador();
  const pedido = { client_id: cli.client_id, redirect_uri: RETORNO, response_type: 'code', code_challenge: desafio(v), code_challenge_method: 'S256', state: 'xyz' };
  const destino = new URL(await s.aprovar(userId, pedido));
  const code = destino.searchParams.get('code');
  const tokens = await s.token({ grant_type: 'authorization_code', code, code_verifier: v, client_id: cli.client_id, redirect_uri: RETORNO });
  return { cli, v, code, destino, tokens, pedido };
}

test('retorno permitido: só o callback do Claude e o computador da pessoa', () => {
  assert.equal(cc.retornoPermitido('https://claude.ai/api/mcp/auth_callback'), true);
  assert.equal(cc.retornoPermitido('https://claude.com/api/mcp/auth_callback'), true);
  assert.equal(cc.retornoPermitido('http://localhost:53123/callback'), true);
  assert.equal(cc.retornoPermitido('http://127.0.0.1:9000/cb'), true);
  assert.equal(cc.retornoPermitido('https://claude.ai/outra'), false);
  assert.equal(cc.retornoPermitido('https://evil.com/api/mcp/auth_callback'), false);
  assert.equal(cc.retornoPermitido('https://claude.ai.evil.com/api/mcp/auth_callback'), false);
  assert.equal(cc.retornoPermitido('http://claude.ai/api/mcp/auth_callback'), false);
  assert.equal(cc.retornoPermitido('javascript:alert(1)'), false);
  assert.equal(cc.retornoPermitido('http://localhost:1/cb#x'), false);
});

test('registro: recusa retorno de outro site e cliente com segredo', async () => {
  const s = cc.criarServicoConector(repoFake().repo);
  await assert.rejects(s.registrarCliente({ redirect_uris: ['https://evil.com/cb'] }), /só aceita conectores do Claude/);
  await assert.rejects(s.registrarCliente({ redirect_uris: [RETORNO], token_endpoint_auth_method: 'client_secret_post' }), /cliente público/);
  const r = await s.registrarCliente({ client_name: 'Claude', redirect_uris: [RETORNO] });
  assert.match(r.client_id, /^claude_/);
  assert.equal(r.token_endpoint_auth_method, 'none');
});

test('fluxo completo: código com state, tokens com prefixo e só hash guardado', async () => {
  const { repo, conexoes } = repoFake();
  const s = cc.criarServicoConector(repo);
  const { destino, tokens } = await conectar(s);
  assert.equal(destino.origin + destino.pathname, RETORNO);
  assert.equal(destino.searchParams.get('state'), 'xyz');
  assert.match(tokens.access_token, /^crm_oa_/);
  assert.match(tokens.refresh_token, /^crm_or_/);
  assert.equal(tokens.token_type, 'Bearer');
  assert.equal(tokens.expires_in, 3600);
  assert.ok(!JSON.stringify(conexoes).includes(tokens.access_token));
  assert.ok(!JSON.stringify(conexoes).includes(tokens.refresh_token));
  const u = await s.autenticarAcesso(tokens.access_token);
  assert.equal(u.id, 1);
  assert.equal(await s.autenticarAcesso(tokens.refresh_token), null, 'token de renovação não vale como acesso');
});

test('código: uso único, PKCE obrigatório e do mesmo cliente', async () => {
  const s = cc.criarServicoConector(repoFake().repo);
  const { code, v, cli } = await conectar(s);
  await assert.rejects(s.token({ grant_type: 'authorization_code', code, code_verifier: v, client_id: cli.client_id }), /já usado/);

  const v2 = verificador();
  const pedido = { client_id: cli.client_id, redirect_uri: RETORNO, response_type: 'code', code_challenge: desafio(v2), code_challenge_method: 'S256' };
  const code2 = new URL(await s.aprovar(1, pedido)).searchParams.get('code');
  await assert.rejects(s.token({ grant_type: 'authorization_code', code: code2, code_verifier: verificador(), client_id: cli.client_id }), /PKCE/);

  const code3 = new URL(await s.aprovar(1, pedido)).searchParams.get('code');
  await assert.rejects(s.token({ grant_type: 'authorization_code', code: code3, code_verifier: v2, client_id: 'claude_outro' }), /outro cliente/);
});

test('código vence em 10 minutos', async () => {
  let agora = Date.now();
  const s = cc.criarServicoConector(repoFake().repo, () => agora);
  const cli = await s.registrarCliente({ redirect_uris: [RETORNO] });
  const v = verificador();
  const code = new URL(await s.aprovar(1, { client_id: cli.client_id, redirect_uri: RETORNO, response_type: 'code', code_challenge: desafio(v), code_challenge_method: 'S256' })).searchParams.get('code');
  agora += 11 * 60_000;
  await assert.rejects(s.token({ grant_type: 'authorization_code', code, code_verifier: v, client_id: cli.client_id }), /vencido/);
});

test('pedido de autorização: sem PKCE, retorno trocado ou cliente desconhecido é recusado', async () => {
  const s = cc.criarServicoConector(repoFake().repo);
  const cli = await s.registrarCliente({ redirect_uris: [RETORNO] });
  const base = { client_id: cli.client_id, redirect_uri: RETORNO, response_type: 'code', code_challenge: desafio(verificador()), code_challenge_method: 'S256' };
  await assert.rejects(s.validarPedido({ ...base, code_challenge_method: 'plain' }), /PKCE/);
  await assert.rejects(s.validarPedido({ ...base, code_challenge: undefined }), /PKCE/);
  await assert.rejects(s.validarPedido({ ...base, redirect_uri: 'https://claude.com/api/mcp/auth_callback' }), /retorno/);
  await assert.rejects(s.validarPedido({ ...base, client_id: 'nao_existe' }), /não é reconhecido/);
  await assert.rejects(s.validarPedido({ ...base, response_type: 'token' }), /response_type/);
  const negado = new URL(await s.negar({ ...base, state: 's1' }));
  assert.equal(negado.searchParams.get('error'), 'access_denied');
  assert.equal(negado.searchParams.get('state'), 's1');
});

test('cliente do portal não autoriza', async () => {
  const s = cc.criarServicoConector(repoFake().repo);
  const cli = await s.registrarCliente({ redirect_uris: [RETORNO] });
  await assert.rejects(s.aprovar(2, { client_id: cli.client_id, redirect_uri: RETORNO, response_type: 'code', code_challenge: desafio(verificador()), code_challenge_method: 'S256' }), /equipe/);
});

test('renovação: troca os dois tokens, o antigo deixa de valer', async () => {
  const s = cc.criarServicoConector(repoFake().repo);
  const { tokens, cli } = await conectar(s);
  const novos = await s.token({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: cli.client_id });
  assert.notEqual(novos.access_token, tokens.access_token);
  assert.equal(await s.autenticarAcesso(tokens.access_token), null);
  assert.equal((await s.autenticarAcesso(novos.access_token)).id, 1);
  await assert.rejects(s.token({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token }), /encerrada|já usado/);
});

test('acesso vence em 1 hora', async () => {
  let agora = Date.now();
  const s = cc.criarServicoConector(repoFake().repo, () => agora);
  const { tokens } = await conectar(s);
  agora += 61 * 60_000;
  assert.equal(await s.autenticarAcesso(tokens.access_token), null);
});

test('revogar no CRM ou pelo Claude derruba na hora', async () => {
  const s = cc.criarServicoConector(repoFake().repo);
  const a = await conectar(s);
  assert.equal(await s.revogar(1, 1), true);
  assert.equal(await s.autenticarAcesso(a.tokens.access_token), null);
  await assert.rejects(s.token({ grant_type: 'refresh_token', refresh_token: a.tokens.refresh_token }), /encerrada/);

  const b = await conectar(s);
  await s.revogarToken(b.tokens.refresh_token);
  assert.equal(await s.autenticarAcesso(b.tokens.access_token), null);
  assert.equal(await s.revogar(2, 99), false, 'não revoga conexão de outra pessoa');
});

test('senha trocada (versão da sessão) ou pessoa desativada: acesso cai', async () => {
  const { repo, usuarios } = repoFake();
  const s = cc.criarServicoConector(repo);
  const { tokens } = await conectar(s);
  usuarios[1].versaoSessao = 1;
  assert.equal(await s.autenticarAcesso(tokens.access_token), null);
  await assert.rejects(s.token({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token }), /senha trocada/);

  usuarios[1].versaoSessao = 0;
  const b = await conectar(s);
  usuarios[1].role = 'cliente';
  assert.equal(await s.autenticarAcesso(b.tokens.access_token), null);
});

test('trava do Claude: a tela de autorizar fica fora do alcance dele', () => {
  assert.equal(acesso.classificarPedidoClaude('POST', '/api/claude-conector/aprovar').tipo, 'bloqueado');
  assert.equal(acesso.classificarPedidoClaude('GET', '/api/claude-chaves/conexoes').tipo, 'bloqueado');
  assert.equal(acesso.ehChaveClaude('crm_oa_' + 'a'.repeat(43)), true);
});

// ── Protocolo MCP ───────────────────────────────────────────────────────────
const servidor = () => mcp.criarServidorMcp({ nome: 'crm', versao: '1', instrucoes: 'manual', ferramentas: FERRAMENTAS_CONECTOR });

test('MCP: initialize devolve a versão pedida, as instruções e as ferramentas', async () => {
  const s = servidor();
  const r = await s.tratar({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't' } } });
  assert.equal(r.result.protocolVersion, '2025-06-18');
  assert.equal(r.result.instructions, 'manual');
  assert.deepEqual(r.result.capabilities.tools, { listChanged: false });
  const desconhecida = await s.tratar({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } });
  assert.equal(desconhecida.result.protocolVersion, mcp.VERSOES_PROTOCOLO[0]);
  assert.equal(await s.tratar({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
});

test('MCP: tools/list traz as ferramentas da extensão, sem a de arquivo do computador', async () => {
  const r = await servidor().tratar({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  const nomes = r.result.tools.map((t) => t.name);
  for (const f of FERRAMENTAS.filter((x) => x.nome !== 'crm_enviar_arquivo')) assert.ok(nomes.includes(f.nome), f.nome);
  assert.ok(!nomes.includes('crm_enviar_arquivo'));
  assert.ok(nomes.includes('crm_guardar_documento'));
  const chamar = r.result.tools.find((t) => t.name === 'crm_chamar');
  assert.deepEqual(chamar.inputSchema.required.sort(), ['caminho', 'metodo']);
  assert.equal(chamar.annotations.destructiveHint, true);
});

test('MCP: tools/call chama o CRM e devolve erros como isError (sem derrubar o protocolo)', async () => {
  const s = servidor();
  const chamadas = [];
  const crm = {
    get: async (c, q) => { chamadas.push(['GET', c, q]); return { nome: 'Dra. Fictícia' }; },
    api: async (m, c) => { chamadas.push([m, c]); throw new Error('PRECISA DE CONFIRMAÇÃO: excluir pede confirmação.'); },
  };
  const ok = await s.tratar({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'crm_quem_sou', arguments: {} } }, crm);
  assert.match(ok.result.content[0].text, /Dra\. Fictícia/);
  const recusa = await s.tratar({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'crm_chamar', arguments: { metodo: 'DELETE', caminho: '/api/tasks/1' } } }, crm);
  assert.equal(recusa.result.isError, true);
  assert.match(recusa.result.content[0].text, /PRECISA DE CONFIRMAÇÃO/);
  const semParam = await s.tratar({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'crm_resumo_caso', arguments: {} } }, crm);
  assert.equal(semParam.result.isError, true);
  const extra = await s.tratar({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'crm_quem_sou', arguments: { x: 1 } } }, crm);
  assert.equal(extra.result.isError, true);
  const nada = await s.tratar({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'nao_existe' } }, crm);
  assert.equal(nada.error.code, -32602);
  const metodo = await s.tratar({ jsonrpc: '2.0', id: 6, method: 'resources/list' }, crm);
  assert.equal(metodo.error.code, -32601);
  const invalido = await s.tratar({ id: 7, method: 'ping' }, crm);
  assert.equal(invalido.error.code, -32600);
  assert.equal(chamadas.length, 2);
});

test('crm_guardar_documento: guarda o texto como .md na pasta processos, nunca como HTML', async () => {
  const f = FERRAMENTAS_CONECTOR.find((x) => x.nome === 'crm_guardar_documento');
  let enviado;
  const crm = { api: async (m, c, o) => { enviado = { m, c, ...o.corpo }; return { id: 9, name: o.corpo.name, folder: o.corpo.folder }; } };
  const r = await f.executar(crm, { cliente_id: 3, caso_id: 4, nome: 'Réplica.html', texto: 'Excelentíssimo…' });
  assert.equal(r.documento_id, 9);
  assert.equal(enviado.c, '/api/documents');
  assert.equal(enviado.name, 'Réplica.html.md');
  assert.equal(enviado.mime, 'text/markdown');
  assert.equal(enviado.folder, 'processos');
  assert.equal(Buffer.from(enviado.file_base64, 'base64').toString('utf8'), 'Excelentíssimo…');
  await assert.rejects(f.executar(crm, { cliente_id: 3, nome: 'x.md', texto: '  ' }), /vazio/);
});

test('manual do conector não fala de arquivo do computador', () => {
  assert.ok(!INSTRUCOES_CONECTOR.includes('crm_enviar_arquivo'));
  assert.ok(!INSTRUCOES_CONECTOR.includes('este computador'));
  assert.ok(INSTRUCOES_CONECTOR.includes('crm_guardar_documento'));
  assert.ok(INSTRUCOES_CONECTOR.includes('PRECISA DE CONFIRMAÇÃO'));
});
