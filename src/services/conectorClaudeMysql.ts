import { db } from '../config/database';
import { STAFF_ROLES } from '../middleware/auth';
import { criarServicoConector, type ConexaoOAuth, type RepoConector } from './conectorClaude';

/** Repositório MySQL do conector do Claude por login (migration 196). */
/** Equipe do escritório, sem parceiro (parceiro tem o portal próprio). Igual às chaves. */
const PAPEIS = STAFF_ROLES.filter((r) => r !== 'parceiro');

const deLinha = (r: any): ConexaoOAuth => ({
  id: Number(r.id), userId: Number(r.user_id), clientId: r.client_id, nomeCliente: r.nome_cliente,
  acessoHash: r.acesso_hash, acessoExpira: new Date(r.acesso_expira),
  renovacaoHash: r.renovacao_hash, renovacaoExpira: new Date(r.renovacao_expira),
  versaoSessao: Number(r.versao_sessao) || 0, criadaEm: r.criada_em, ultimoUso: r.ultimo_uso,
  usos: Number(r.usos) || 0, revogadaEm: r.revogada_em,
});

export const repoConectorMysql: RepoConector = {
  async salvarCliente(c) {
    await db.query('INSERT INTO claude_oauth_clientes (client_id, nome, redirect_uris) VALUES (?, ?, ?)',
      [c.clientId, c.nome, JSON.stringify(c.redirectUris)]);
  },
  async cliente(clientId) {
    if (!clientId) return null;
    const [r] = await db.query('SELECT * FROM claude_oauth_clientes WHERE client_id = ? LIMIT 1', [clientId]) as any;
    if (!r[0]) return null;
    let uris: string[] = [];
    try { uris = JSON.parse(r[0].redirect_uris); } catch { /* registro quebrado: sem retorno */ }
    return { clientId: r[0].client_id, nome: r[0].nome, redirectUris: Array.isArray(uris) ? uris : [] };
  },
  async salvarCodigo(c) {
    await db.query('DELETE FROM claude_oauth_codigos WHERE expira_em < ?', [new Date(Date.now() - 24 * 60 * 60_000)]);
    await db.query(
      'INSERT INTO claude_oauth_codigos (codigo_hash, client_id, user_id, redirect_uri, code_challenge, expira_em) VALUES (?, ?, ?, ?, ?, ?)',
      [c.codigoHash, c.clientId, c.userId, c.redirectUri, c.codeChallenge, c.expiraEm]);
  },
  async consumirCodigo(h) {
    const [u] = await db.query('UPDATE claude_oauth_codigos SET usado_em = NOW() WHERE codigo_hash = ? AND usado_em IS NULL', [h]) as any;
    if (!u.affectedRows) return null;
    const [r] = await db.query('SELECT * FROM claude_oauth_codigos WHERE codigo_hash = ?', [h]) as any;
    const c = r[0];
    return c ? {
      codigoHash: c.codigo_hash, clientId: c.client_id, userId: Number(c.user_id), redirectUri: c.redirect_uri,
      codeChallenge: c.code_challenge, expiraEm: new Date(c.expira_em),
    } : null;
  },
  async criarConexao(c) {
    const [r] = await db.query(
      `INSERT INTO claude_oauth_conexoes (user_id, client_id, nome_cliente, acesso_hash, acesso_expira, renovacao_hash, renovacao_expira, versao_sessao)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [c.userId, c.clientId, c.nomeCliente, c.acessoHash, c.acessoExpira, c.renovacaoHash, c.renovacaoExpira, c.versaoSessao]) as any;
    return Number(r.insertId);
  },
  async conexaoPorAcesso(h) {
    const [r] = await db.query('SELECT * FROM claude_oauth_conexoes WHERE acesso_hash = ? LIMIT 1', [h]) as any;
    return r[0] ? deLinha(r[0]) : null;
  },
  async conexaoPorRenovacao(h) {
    const [r] = await db.query('SELECT * FROM claude_oauth_conexoes WHERE renovacao_hash = ? LIMIT 1', [h]) as any;
    return r[0] ? deLinha(r[0]) : null;
  },
  async trocarTokens(id, n, antiga) {
    const [r] = await db.query(
      `UPDATE claude_oauth_conexoes SET acesso_hash = ?, acesso_expira = ?, renovacao_hash = ?, renovacao_expira = ?
       WHERE id = ? AND renovacao_hash = ? AND revogada_em IS NULL`,
      [n.acessoHash, n.acessoExpira, n.renovacaoHash, n.renovacaoExpira, id, antiga]) as any;
    return (r.affectedRows || 0) > 0;
  },
  async marcarUso(id) {
    await db.query('UPDATE claude_oauth_conexoes SET ultimo_uso = NOW(), usos = usos + 1 WHERE id = ?', [id]);
  },
  async listarDoUsuario(userId) {
    const [r] = await db.query('SELECT * FROM claude_oauth_conexoes WHERE user_id = ? AND revogada_em IS NULL ORDER BY id DESC', [userId]) as any;
    return (r as any[]).map(deLinha);
  },
  async revogar(id, userId) {
    const [r] = await db.query('UPDATE claude_oauth_conexoes SET revogada_em = NOW() WHERE id = ? AND user_id = ? AND revogada_em IS NULL', [id, userId]) as any;
    return (r.affectedRows || 0) > 0;
  },
  async revogarPorId(id) {
    await db.query('UPDATE claude_oauth_conexoes SET revogada_em = NOW() WHERE id = ? AND revogada_em IS NULL', [id]);
  },
  async usuarioDaEquipe(userId) {
    const [r] = await db.query(
      `SELECT id, email, name, role, token_version FROM users WHERE id = ? AND active = 1 AND role IN (${PAPEIS.map(() => '?').join(',')})`,
      [userId, ...PAPEIS]) as any;
    const u = r[0];
    return u ? { id: Number(u.id), email: u.email, name: u.name, role: u.role, versaoSessao: Number(u.token_version) || 0 } : null;
  },
};

export const servicoConectorClaude = criarServicoConector(repoConectorMysql);

/**
 * Uma credencial do Claude, qualquer que seja: token do conector (crm_oa_)
 * ou chave da extensão (crm_). Devolve a pessoa ou null.
 */
export async function autenticarCredencialClaude(token: string) {
  // Token de renovação (crm_or_) não está em nenhuma das duas tabelas de acesso: nunca vale na API.
  // Uma chave sorteada que comece com "crm_oa_" ainda cai na consulta das chaves.
  if (token.startsWith('crm_oa_')) {
    const u = await servicoConectorClaude.autenticarAcesso(token);
    if (u) return u;
  }
  const { servicoChavesClaude } = await import('./chavesClaudeMysql');
  return servicoChavesClaude.autenticar(token);
}
