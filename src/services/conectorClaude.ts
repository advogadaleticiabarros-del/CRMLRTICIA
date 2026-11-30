/**
 * Conector do Claude por login (30/11/2026, pedido da Jessica).
 *
 * Em vez de gerar uma chave e instalar a extensão, a pessoa cola no Claude o
 * endereço https://<crm>/mcp e entra com o login do CRM. Por baixo é o OAuth
 * 2.1 que o Claude exige de um conector remoto:
 * - o Claude se registra sozinho (registro dinâmico), mas só com endereço de
 *   retorno do próprio Claude (claude.ai/claude.com) ou do computador
 *   (localhost, Claude Code). Assim ninguém monta um "Autorizar" falso que
 *   mande o código para outro site;
 * - a pessoa entra no CRM e clica em Autorizar; o código vale 10 minutos, uma
 *   vez só, e exige PKCE (S256);
 * - o Claude recebe um token de acesso (crm_oa_, 1 hora) e um de renovação
 *   (crm_or_, 30 dias, trocado a cada uso). O banco guarda só o hash;
 * - o acesso cai na hora se a pessoa revogar no CRM, for desativada ou trocar
 *   a senha (versão da sessão).
 * O token de acesso vale na API com a mesma trava da chave (acessoClaude.ts).
 */
import { createHash, randomBytes } from 'crypto';

export interface ClienteOAuth { clientId: string; nome: string; redirectUris: string[] }
export interface CodigoOAuth {
  codigoHash: string; clientId: string; userId: number; redirectUri: string; codeChallenge: string; expiraEm: Date;
}
export interface ConexaoOAuth {
  id: number; userId: number; clientId: string; nomeCliente: string;
  acessoHash: string; acessoExpira: Date; renovacaoHash: string; renovacaoExpira: Date;
  versaoSessao: number; criadaEm?: Date; ultimoUso?: Date | null; usos: number; revogadaEm: Date | null;
}
export interface UsuarioConector { id: number; email: string; name: string; role: string; versaoSessao: number }
export interface TokensNovos { acessoHash: string; acessoExpira: Date; renovacaoHash: string; renovacaoExpira: Date }

export interface RepoConector {
  salvarCliente(c: ClienteOAuth): Promise<void>;
  cliente(clientId: string): Promise<ClienteOAuth | null>;
  salvarCodigo(c: CodigoOAuth): Promise<void>;
  /** Marca o código como usado e o devolve. null se não existe ou já foi usado (atômico). */
  consumirCodigo(codigoHash: string): Promise<CodigoOAuth | null>;
  criarConexao(c: Omit<ConexaoOAuth, 'id' | 'usos' | 'revogadaEm' | 'criadaEm' | 'ultimoUso'>): Promise<number>;
  conexaoPorAcesso(hash: string): Promise<ConexaoOAuth | null>;
  conexaoPorRenovacao(hash: string): Promise<ConexaoOAuth | null>;
  /** Troca os tokens só se o de renovação ainda for `renovacaoAntigaHash` (atômico). */
  trocarTokens(id: number, novos: TokensNovos, renovacaoAntigaHash: string): Promise<boolean>;
  marcarUso(id: number): Promise<void>;
  listarDoUsuario(userId: number): Promise<ConexaoOAuth[]>;
  revogar(id: number, userId: number): Promise<boolean>;
  revogarPorId(id: number): Promise<void>;
  /** A pessoa, se estiver ativa e for da equipe (não cliente nem parceiro), com a versão da sessão. */
  usuarioDaEquipe(userId: number): Promise<UsuarioConector | null>;
}

export const PREFIXO_ACESSO = 'crm_oa_';
export const PREFIXO_RENOVACAO = 'crm_or_';
export const CODIGO_MS = 10 * 60_000;
export const ACESSO_MS = 60 * 60_000;
export const RENOVACAO_MS = 30 * 24 * 60 * 60_000;
export const MAX_CONEXOES_ATIVAS = 10;

/** Erro no formato do OAuth (RFC 6749): o Claude lê `error` e `error_description`. */
export class ErroOAuth extends Error {
  constructor(readonly codigo: string, descricao: string, readonly status = 400) { super(descricao); }
  get corpo() { return { error: this.codigo, error_description: this.message }; }
}

const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const aleatorio = () => randomBytes(32).toString('base64url');

/**
 * Endereços de retorno aceitos: o do Claude (claude.ai e claude.com) e o do
 * próprio computador (Claude Code abre uma porta local para receber o código).
 */
export function retornoPermitido(uri: string): boolean {
  let u: URL;
  try { u = new URL(String(uri || '')); } catch { return false; }
  if (u.hash || u.username || u.password) return false;
  if (u.protocol === 'https:') return ['claude.ai', 'claude.com'].includes(u.hostname) && u.pathname === '/api/mcp/auth_callback';
  if (u.protocol === 'http:') return ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  return false;
}

/** S256 do PKCE: base64url(sha256(verificador)). */
export function desafioPkce(verificador: string): string {
  return createHash('sha256').update(verificador).digest('base64url');
}

export interface PedidoAutorizacao {
  client_id?: unknown; redirect_uri?: unknown; response_type?: unknown;
  code_challenge?: unknown; code_challenge_method?: unknown; state?: unknown;
}
export interface PedidoValido { cliente: ClienteOAuth; redirectUri: string; codeChallenge: string; state: string | null }

const txt = (v: unknown, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : '');

function comParametros(base: string, p: Record<string, string | null>): string {
  const u = new URL(base);
  for (const [k, v] of Object.entries(p)) if (v != null) u.searchParams.set(k, v);
  return u.toString();
}

export function criarServicoConector(repo: RepoConector, agora: () => number = Date.now) {
  const dataDaqui = (ms: number) => new Date(agora() + ms);

  async function emitir(): Promise<{ acesso: string; renovacao: string; novos: TokensNovos }> {
    const acesso = PREFIXO_ACESSO + aleatorio();
    const renovacao = PREFIXO_RENOVACAO + aleatorio();
    return {
      acesso, renovacao,
      novos: { acessoHash: hash(acesso), acessoExpira: dataDaqui(ACESSO_MS), renovacaoHash: hash(renovacao), renovacaoExpira: dataDaqui(RENOVACAO_MS) },
    };
  }
  const respostaTokens = (acesso: string, renovacao: string) => ({
    access_token: acesso, token_type: 'Bearer', expires_in: ACESSO_MS / 1000, refresh_token: renovacao, scope: 'crm',
  });

  /** Confere o pedido de autorização. Erro em cliente ou retorno: mostra na tela, nunca redireciona. */
  async function validarPedido(p: PedidoAutorizacao): Promise<PedidoValido> {
    const cliente = await repo.cliente(txt(p.client_id, 100));
    if (!cliente) throw new ErroOAuth('invalid_client', 'Este pedido do Claude não é reconhecido pelo CRM. Remova o conector no Claude e adicione de novo.');
    let redirectUri = txt(p.redirect_uri);
    if (!redirectUri && cliente.redirectUris.length === 1) redirectUri = cliente.redirectUris[0];
    if (!cliente.redirectUris.includes(redirectUri)) throw new ErroOAuth('invalid_request', 'O endereço de retorno não confere com o registrado pelo Claude.');
    if (txt(p.response_type) !== 'code') throw new ErroOAuth('unsupported_response_type', 'Pedido de autorização inválido (response_type).');
    const codeChallenge = txt(p.code_challenge, 200);
    if (!/^[A-Za-z0-9_-]{43,128}$/.test(codeChallenge) || txt(p.code_challenge_method) !== 'S256') {
      throw new ErroOAuth('invalid_request', 'Pedido de autorização sem PKCE S256.');
    }
    return { cliente, redirectUri, codeChallenge, state: typeof p.state === 'string' ? p.state.slice(0, 500) : null };
  }

  return {
    /** Registro dinâmico (RFC 7591). Só cliente público, só retorno do Claude ou do computador. */
    async registrarCliente(corpo: Record<string, unknown>) {
      const uris = Array.isArray(corpo.redirect_uris) ? corpo.redirect_uris.map((u) => String(u)) : [];
      if (!uris.length || uris.length > 5) throw new ErroOAuth('invalid_redirect_uri', 'Informe de 1 a 5 endereços de retorno.');
      const ruim = uris.find((u) => !retornoPermitido(u));
      if (ruim) throw new ErroOAuth('invalid_redirect_uri', 'Este CRM só aceita conectores do Claude (claude.ai, claude.com ou o computador da pessoa).');
      const metodo = corpo.token_endpoint_auth_method == null ? 'none' : String(corpo.token_endpoint_auth_method);
      if (metodo !== 'none') throw new ErroOAuth('invalid_client_metadata', 'Só cliente público (token_endpoint_auth_method = none), com PKCE.');
      const nome = (txt(corpo.client_name, 120).trim() || 'Claude').replace(/[\u0000-\u001f]/g, '');
      const clientId = 'claude_' + randomBytes(18).toString('base64url');
      await repo.salvarCliente({ clientId, nome, redirectUris: uris });
      return {
        client_id: clientId, client_id_issued_at: Math.floor(agora() / 1000), client_name: nome, redirect_uris: uris,
        token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'],
      };
    },

    validarPedido,

    /** A pessoa clicou em Autorizar: gera o código e devolve para onde mandar o navegador. */
    async aprovar(userId: number, p: PedidoAutorizacao): Promise<string> {
      const v = await validarPedido(p);
      const u = await repo.usuarioDaEquipe(userId);
      if (!u) throw new ErroOAuth('access_denied', 'Só a equipe do escritório pode ligar o Claude ao CRM.', 403);
      if ((await repo.listarDoUsuario(userId)).length >= MAX_CONEXOES_ATIVAS) {
        throw new ErroOAuth('access_denied', `Você já tem ${MAX_CONEXOES_ATIVAS} conexões do Claude. Revogue uma em Configurações → Claude.`, 409);
      }
      const codigo = aleatorio();
      await repo.salvarCodigo({
        codigoHash: hash(codigo), clientId: v.cliente.clientId, userId, redirectUri: v.redirectUri,
        codeChallenge: v.codeChallenge, expiraEm: dataDaqui(CODIGO_MS),
      });
      return comParametros(v.redirectUri, { code: codigo, state: v.state });
    },

    /** A pessoa clicou em Cancelar. */
    async negar(p: PedidoAutorizacao): Promise<string> {
      const v = await validarPedido(p);
      return comParametros(v.redirectUri, { error: 'access_denied', error_description: 'A pessoa não autorizou.', state: v.state });
    },

    /** Endpoint de token: troca o código (com PKCE) ou renova. */
    async token(corpo: Record<string, unknown>) {
      const tipo = txt(corpo.grant_type);
      if (tipo === 'authorization_code') {
        const c = await repo.consumirCodigo(hash(txt(corpo.code, 200)));
        if (!c || c.expiraEm.getTime() < agora()) throw new ErroOAuth('invalid_grant', 'Código inválido, vencido ou já usado. Autorize de novo.');
        if (c.clientId !== txt(corpo.client_id, 100)) throw new ErroOAuth('invalid_grant', 'Código de outro cliente.');
        if (corpo.redirect_uri != null && c.redirectUri !== txt(corpo.redirect_uri)) throw new ErroOAuth('invalid_grant', 'Endereço de retorno não confere.');
        const verificador = txt(corpo.code_verifier, 200);
        if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verificador) || desafioPkce(verificador) !== c.codeChallenge) {
          throw new ErroOAuth('invalid_grant', 'Verificação PKCE falhou.');
        }
        const u = await repo.usuarioDaEquipe(c.userId);
        if (!u) throw new ErroOAuth('invalid_grant', 'Acesso desativado.');
        const cliente = await repo.cliente(c.clientId);
        const t = await emitir();
        await repo.criarConexao({ userId: u.id, clientId: c.clientId, nomeCliente: cliente?.nome || 'Claude', versaoSessao: u.versaoSessao, ...t.novos });
        return respostaTokens(t.acesso, t.renovacao);
      }
      if (tipo === 'refresh_token') {
        const antigo = txt(corpo.refresh_token, 200);
        const cx = antigo.startsWith(PREFIXO_RENOVACAO) ? await repo.conexaoPorRenovacao(hash(antigo)) : null;
        if (!cx || cx.revogadaEm || cx.renovacaoExpira.getTime() < agora()) throw new ErroOAuth('invalid_grant', 'Conexão encerrada. Conecte de novo.');
        if (corpo.client_id != null && txt(corpo.client_id, 100) !== cx.clientId) throw new ErroOAuth('invalid_grant', 'Token de outro cliente.');
        const u = await repo.usuarioDaEquipe(cx.userId);
        if (!u || u.versaoSessao !== cx.versaoSessao) {
          await repo.revogarPorId(cx.id);
          throw new ErroOAuth('invalid_grant', 'O acesso mudou (senha trocada ou acesso desativado). Conecte de novo.');
        }
        const t = await emitir();
        if (!(await repo.trocarTokens(cx.id, t.novos, cx.renovacaoHash))) throw new ErroOAuth('invalid_grant', 'Token de renovação já usado.');
        return respostaTokens(t.acesso, t.renovacao);
      }
      throw new ErroOAuth('unsupported_grant_type', 'Tipo de pedido não suportado.');
    },

    /** Token de acesso na API: a pessoa, ou null. */
    async autenticarAcesso(token: string | null | undefined): Promise<{ id: number; email: string; name: string; role: string } | null> {
      const t = String(token || '').trim();
      if (!t.startsWith(PREFIXO_ACESSO) || t.length < 30) return null;
      const cx = await repo.conexaoPorAcesso(hash(t));
      if (!cx || cx.revogadaEm || cx.acessoExpira.getTime() < agora()) return null;
      const u = await repo.usuarioDaEquipe(cx.userId);
      if (!u || u.versaoSessao !== cx.versaoSessao) return null;
      await repo.marcarUso(cx.id);
      return { id: u.id, email: u.email, name: u.name, role: u.role };
    },

    /** Revogação (RFC 7009): aceita o token de acesso ou o de renovação. Sempre "ok". */
    async revogarToken(token: unknown): Promise<void> {
      const t = txt(token, 200);
      const cx = t.startsWith(PREFIXO_ACESSO) ? await repo.conexaoPorAcesso(hash(t))
        : t.startsWith(PREFIXO_RENOVACAO) ? await repo.conexaoPorRenovacao(hash(t)) : null;
      if (cx && !cx.revogadaEm) await repo.revogarPorId(cx.id);
    },

    listar: (userId: number) => repo.listarDoUsuario(userId),
    revogar: (id: number, userId: number) => repo.revogar(id, userId),
  };
}

export type ServicoConector = ReturnType<typeof criarServicoConector>;
