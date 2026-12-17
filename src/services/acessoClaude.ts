import { AsyncLocalStorage } from 'async_hooks';

/**
 * Ligação completa do Claude com o CRM (30/11/2026, pedido da Jessica:
 * "quero produzir dentro do Claude e que ele vá para o CRM [...] ligação
 * completa com todas as autorizações").
 *
 * A chave do Claude (crm_...) vale na API inteira, com as permissões da
 * pessoa dona da chave. Este módulo é a trava, decidida por ela:
 * - consultas e o trabalho do dia a dia (cadastrar, protocolar, prazo
 *   cumprido, tarefa, documento) passam direto;
 * - excluir, gravar no financeiro e mexer em usuários, backup e configurações
 *   pedem confirmação: o Claude mostra o que vai fazer, a pessoa diz "sim" e
 *   ele repete o pedido com o cabeçalho X-Claude-Confirmado;
 * - mensagem a cliente (WhatsApp ou e-mail) só sai com confirmação. A trava
 *   fica no ponto de envio (uazapiClient e EmailService), e não numa lista de
 *   rotas, para nenhuma rota escapar;
 * - login e as próprias chaves do Claude ficam fora do alcance dele.
 */

export type TipoPedido = 'livre' | 'confirmar' | 'bloqueado';
export interface Classificacao { tipo: TipoPedido; motivo?: string }

/** Grupos que a chave do Claude nunca usa: mexer neles daria ao Claude mais poder do que a pessoa deu. */
const BLOQUEADOS = ['/api/claude-chaves', '/api/claude-conector', '/api/auth', '/api/security'];

/** Grupos de dinheiro: gravar aqui pede confirmação. */
const FINANCEIRO = [
  '/api/financial', '/api/receitas', '/api/parcelas', '/api/acordos', '/api/repasses', '/api/inadimplencias',
  '/api/cashflow', '/api/fiscal', '/api/bank-statement', '/api/card-statement', '/api/payments', '/api/auditoria-financeira',
  '/api/dative/payments',
];
/** Rotas de dinheiro dentro de grupos que não são só financeiros. */
const FINANCEIRO_SOLTO = [/^\/api\/dative\/cases\/[^/]+\/receber$/];

/** Administração do sistema: gravar aqui pede confirmação. */
const ADMINISTRACAO = ['/api/users', '/api/backup', '/api/office-settings', '/api/automation', '/api/retention', '/api/lawyers'];

const MSG_CONFIRMAR = 'Mostre à pessoa o que vai fazer e peça confirmação. Se ela disser sim, repita o pedido com confirmado = true.';

/** Caminho limpo: sem consulta, decodificado, sem barra dupla, sem "..", em minúsculas. */
export function normalizarCaminho(caminho: string): string {
  let c = String(caminho || '').split('?')[0];
  try { c = decodeURIComponent(c); } catch { /* fica como veio */ }
  const partes: string[] = [];
  for (const p of c.toLowerCase().split('/')) {
    if (!p || p === '.') continue;
    if (p === '..') partes.pop(); else partes.push(p);
  }
  return '/' + partes.join('/');
}

const dentro = (c: string, grupos: string[]) => grupos.some((g) => c === g || c.startsWith(g + '/'));

export function classificarPedidoClaude(metodo: string, caminho: string): Classificacao {
  const m = String(metodo || 'GET').toUpperCase();
  const c = normalizarCaminho(caminho);
  if (dentro(c, BLOQUEADOS)) {
    return { tipo: 'bloqueado', motivo: 'O Claude não mexe em login, segurança nem nas chaves do Claude. Isso é feito na tela do CRM.' };
  }
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return { tipo: 'livre' };
  if (m === 'DELETE') return { tipo: 'confirmar', motivo: `Excluir pede confirmação. ${MSG_CONFIRMAR}` };
  if (dentro(c, FINANCEIRO) || FINANCEIRO_SOLTO.some((r) => r.test(c))) {
    return { tipo: 'confirmar', motivo: `Mexer no financeiro pede confirmação. ${MSG_CONFIRMAR}` };
  }
  if (dentro(c, ADMINISTRACAO)) {
    return { tipo: 'confirmar', motivo: `Mexer em usuários, backup ou configurações pede confirmação. ${MSG_CONFIRMAR}` };
  }
  return { tipo: 'livre' };
}

export const ehChaveClaude = (token: string | null | undefined): boolean => /^crm_\S{16,}$/.test(String(token || ''));

/** Cabeçalho que a extensão manda quando a pessoa confirmou na conversa. */
export const CABECALHO_CONFIRMADO = 'x-claude-confirmado';

export interface PedidoClaude { userId: number; confirmado: boolean }
/** A marca vale enquanto o pedido está aberto e um pouco depois (envios em segundo plano). */
interface Marca extends PedidoClaude { ate: number; agora: () => number }
const contexto = new AsyncLocalStorage<Marca>();
const ABERTO_MS = 10 * 60_000;
export const DEPOIS_DA_RESPOSTA_MS = 2 * 60_000;

/**
 * Roda o resto do pedido marcado como vindo do Claude (o envio de mensagem
 * consulta isso). Devolve "encerrar", para chamar quando a resposta sair:
 * a marca dura mais DEPOIS_DA_RESPOSTA_MS e some. Assim, uma rotina que
 * começou a rodar durante o pedido não fica marcada para sempre.
 */
export function rodarComoClaude<T>(pedido: PedidoClaude, fn: (encerrar: () => void) => T, agora = Date.now): T {
  const marca: Marca = { userId: pedido.userId, confirmado: pedido.confirmado, ate: agora() + ABERTO_MS, agora };
  const encerrar = () => { marca.ate = Math.min(marca.ate, agora() + DEPOIS_DA_RESPOSTA_MS); };
  return contexto.run(marca, () => fn(encerrar));
}

function marcaValida(): Marca | null {
  const m = contexto.getStore();
  return m && m.agora() <= m.ate ? m : null;
}

/** O pedido do Claude em andamento, ou null (telas, rotinas e agentes). */
export function pedidoDoClaude(): PedidoClaude | null {
  const m = marcaValida();
  return m ? { userId: m.userId, confirmado: m.confirmado } : null;
}

export class EnvioSemConfirmacaoError extends Error {
  readonly code = 'CLAUDE_CONFIRMAR_ENVIO';
  constructor(canal: 'whatsapp' | 'email') {
    super(`Envio de ${canal === 'email' ? 'e-mail' : 'WhatsApp'} a cliente bloqueado: o Claude só envia mensagem a cliente depois que a pessoa confirma. ${MSG_CONFIRMAR}`);
  }
}

/**
 * Chamado logo antes de enviar WhatsApp ou e-mail. Fora de um pedido do
 * Claude, não faz nada. Dentro dele, sem confirmação, só deixa sair aviso
 * para a equipe do escritório.
 */
export function conferirEnvioDoClaude(o: { destinoEhEquipe: boolean; canal: 'whatsapp' | 'email' }): void {
  const p = marcaValida();
  if (!p || p.confirmado || o.destinoEhEquipe) return;
  throw new EnvioSemConfirmacaoError(o.canal);
}
