import { Router, Request, Response } from 'express';
import path from 'path';
import { pathToFileURL } from 'url';
import { ErroOAuth, type PedidoAutorizacao } from '../services/conectorClaude';
import { servicoConectorClaude, autenticarCredencialClaude } from '../services/conectorClaudeMysql';
import { criarServidorMcp, type FerramentaMcp } from '../services/mcpServidor';

/**
 * Conector do Claude por login (30/11/2026). Endereço que a pessoa cola no
 * Claude: https://<crm>/mcp. Ver services/conectorClaude.ts (a regra do
 * login) e services/mcpServidor.ts (o protocolo).
 *
 * - /.well-known/*: onde o Claude descobre como pedir o login;
 * - /oauth/registrar, /oauth/token, /oauth/revogar: o OAuth em si;
 * - /claude/autorizar: a tela "Autorizar o Claude" (public/claude-autorizar.html);
 * - /mcp: as ferramentas (as mesmas da extensão), com o token da pessoa;
 * - /api/claude-conector/*: o que a tela de autorização chama, com o login normal do CRM.
 */

/** Endereço público do CRM, para o Claude achar os endpoints. */
function base(req: Request): string {
  const fixo = String(process.env.CRM_URL_PUBLICA || '').trim().replace(/\/+$/, '');
  if (fixo) return fixo;
  const host = req.get('host') || 'localhost';
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  return `${local ? req.protocol : 'https'}://${host}`;
}

function responderErro(res: Response, e: unknown): void {
  if (e instanceof ErroOAuth) { res.status(e.status).json(e.corpo); return; }
  throw e;
}

/** Registro aberto à internet: no máximo 20 por IP por hora. */
const registros = new Map<string, number[]>();
function registroLiberado(ip: string): boolean {
  const agora = Date.now();
  const recentes = (registros.get(ip) || []).filter((t) => agora - t < 60 * 60_000);
  if (recentes.length >= 20) { registros.set(ip, recentes); return false; }
  recentes.push(agora);
  registros.set(ip, recentes);
  if (registros.size > 5000) registros.clear();
  return true;
}

// As ferramentas e o manual moram em extensao-claude/server (ESM), para a
// extensão e o conector nunca divergirem. import() de verdade (o TypeScript
// em CommonJS trocaria por require).
const importarEsm = new Function('u', 'return import(u)') as (u: string) => Promise<any>;
const PASTA_EXTENSAO = path.resolve(__dirname, '../../extensao-claude/server');
let carregado: Promise<{ servidor: ReturnType<typeof criarServidorMcp>; criarCrm: (o: { url: string; chave: string }) => unknown }> | null = null;
function carregar() {
  if (!carregado) {
    const arq = (n: string) => pathToFileURL(path.join(PASTA_EXTENSAO, n)).href;
    carregado = Promise.all([importarEsm(arq('ferramentas.js')), importarEsm(arq('instrucoes.js')), importarEsm(arq('crm.js'))])
      .then(([f, i, c]) => ({
        servidor: criarServidorMcp({ nome: 'crm-juridico', versao: '1.0.0', instrucoes: i.INSTRUCOES_CONECTOR, ferramentas: f.FERRAMENTAS_CONECTOR as FerramentaMcp[] }),
        criarCrm: c.criarCrm,
      }))
      .catch((e) => { carregado = null; throw e; });
  }
  return carregado;
}

export const rotasPublicasConector = Router();

rotasPublicasConector.get(['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp'], (req: Request, res: Response) => {
  const b = base(req);
  res.json({ resource: `${b}/mcp`, authorization_servers: [b], bearer_methods_supported: ['header'], scopes_supported: ['crm'], resource_name: 'CRM jurídico' });
});

rotasPublicasConector.get(['/.well-known/oauth-authorization-server', '/.well-known/oauth-authorization-server/mcp'], (req: Request, res: Response) => {
  const b = base(req);
  res.json({
    issuer: b,
    authorization_endpoint: `${b}/claude/autorizar`,
    token_endpoint: `${b}/oauth/token`,
    registration_endpoint: `${b}/oauth/registrar`,
    revocation_endpoint: `${b}/oauth/revogar`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    revocation_endpoint_auth_methods_supported: ['none'],
    scopes_supported: ['crm'],
  });
});

rotasPublicasConector.post('/oauth/registrar', async (req: Request, res: Response) => {
  if (!registroLiberado(req.ip || '')) { res.status(429).json({ error: 'slow_down', error_description: 'Muitos registros. Tente mais tarde.' }); return; }
  try { res.status(201).json(await servicoConectorClaude.registrarCliente(req.body || {})); } catch (e) { responderErro(res, e); }
});

rotasPublicasConector.post('/oauth/token', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  try { res.json(await servicoConectorClaude.token(req.body || {})); } catch (e) { responderErro(res, e); }
});

rotasPublicasConector.post('/oauth/revogar', async (req: Request, res: Response) => {
  await servicoConectorClaude.revogarToken(req.body?.token);
  res.status(200).json({});
});

rotasPublicasConector.get('/claude/autorizar', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  // Ninguém embute a tela de autorizar em outro site (clique sequestrado).
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'none'; object-src 'none'; base-uri 'self'");
  res.sendFile(path.join(__dirname, '..', '..', 'public', 'claude-autorizar.html'));
});

function naoAutorizado(req: Request, res: Response, comToken: boolean): void {
  const meta = `${base(req)}/.well-known/oauth-protected-resource/mcp`;
  res.setHeader('WWW-Authenticate', `Bearer resource_metadata="${meta}"${comToken ? ', error="invalid_token"' : ''}`);
  res.status(401).json({ error: comToken ? 'Acesso do Claude vencido ou revogado. Conecte de novo.' : 'Entre com o login do CRM para usar o conector.' });
}

rotasPublicasConector.post('/mcp', async (req: Request, res: Response) => {
  const m = /^Bearer\s+(crm_\S{16,})$/i.exec(String(req.headers.authorization || ''));
  if (!m) { naoAutorizado(req, res, !!req.headers.authorization); return; }
  let u;
  try { u = await autenticarCredencialClaude(m[1]); } catch {
    res.status(503).json({ error: 'CRM indisponível no momento. Tente de novo em instantes.' }); return;
  }
  if (!u) { naoAutorizado(req, res, true); return; }

  const { servidor, criarCrm } = await carregar();
  // As ferramentas chamam a própria API do CRM com o token da pessoa: a trava e
  // as permissões são exatamente as mesmas da tela e da extensão.
  const crm = criarCrm({ url: `http://127.0.0.1:${req.socket.localPort}`, chave: m[1] });
  const corpo = req.body;
  if (Array.isArray(corpo)) {
    const respostas = (await Promise.all(corpo.map((x) => servidor.tratar(x, crm)))).filter(Boolean);
    if (!respostas.length) { res.status(202).end(); return; }
    res.json(respostas);
    return;
  }
  const r = await servidor.tratar(corpo, crm);
  if (!r) { res.status(202).end(); return; }
  res.json(r);
});

// Sem sessão e sem fluxo do servidor para o Claude: GET e DELETE não se aplicam.
rotasPublicasConector.all('/mcp', (_req: Request, res: Response) => {
  res.setHeader('Allow', 'POST');
  res.status(405).json({ error: 'Use POST.' });
});

/** O que a tela "Autorizar o Claude" chama, com o login normal do CRM (nunca com credencial do Claude). */
export const rotasAprovacaoConector = Router();

const pedidoDe = (o: any): PedidoAutorizacao => ({
  client_id: o?.client_id, redirect_uri: o?.redirect_uri, response_type: o?.response_type,
  code_challenge: o?.code_challenge, code_challenge_method: o?.code_challenge_method, state: o?.state,
});

rotasAprovacaoConector.get('/pedido', async (req: Request, res: Response) => {
  try {
    const v = await servicoConectorClaude.validarPedido(pedidoDe(req.query));
    res.json({ cliente: v.cliente.nome, retorno: new URL(v.redirectUri).host, pessoa: req.user!.name });
  } catch (e) { responderErro(res, e); }
});

rotasAprovacaoConector.post('/aprovar', async (req: Request, res: Response) => {
  try { res.json({ redirecionar: await servicoConectorClaude.aprovar(req.user!.id, pedidoDe(req.body)) }); } catch (e) { responderErro(res, e); }
});

rotasAprovacaoConector.post('/negar', async (req: Request, res: Response) => {
  try { res.json({ redirecionar: await servicoConectorClaude.negar(pedidoDe(req.body)) }); } catch (e) { responderErro(res, e); }
});
