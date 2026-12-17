import { normalizarCaminho } from './acessoClaude';

/**
 * Contador de atividades e tempo trabalhado (17/12/2026, pedido da Jessica:
 * "contador de atividades e tempo trabalhado, que vai para um painel de
 * atividades e performance"). Decisões dela: contagem AUTOMÁTICA com ajuste
 * manual; cada pessoa vê o seu, a administração vê todos.
 *
 * Regras puras (sem banco). Como se mede:
 *  - Atividade = toda gravação na API (tela ou Claude), classificada em um tipo
 *    jurídico (peça, prazo, esteira, documento...). Consulta não é atividade.
 *  - Tempo = minutos em que a pessoa agiu: gravações, pedidos do Claude e o
 *    sinal da tela, que só é mandado quando há mouse ou teclado. Pausas de até
 *    FOLGA_MIN entre dois minutos ativos contam (ler, pensar, redigir); pausa
 *    maior fecha o bloco. Cada minuto vai para o caso aberto ou mexido por
 *    último no bloco (tempo por caso/cliente).
 *  - Ajuste manual cobre o que acontece fora do CRM (audiência, reunião,
 *    diligência).
 */

export const FOLGA_MIN = 10;
/** Brasil sem horário de verão desde 2019: dia local = UTC-3. */
const FUSO_MS = 3 * 60 * 60 * 1000;

export type Origem = 'tela' | 'claude';
export type TipoAtividade =
  | 'peca' | 'prazo' | 'esteira' | 'documento' | 'tarefa' | 'atendimento' | 'cadastro' | 'andamento'
  | 'agenda' | 'financeiro' | 'dativo' | 'comercial' | 'pesquisa' | 'controladoria' | 'outro';

export const ROTULOS: Record<TipoAtividade, string> = {
  peca: 'Peças', prazo: 'Prazos', esteira: 'Esteira de produção', documento: 'Documentos', tarefa: 'Tarefas',
  atendimento: 'Atendimento', cadastro: 'Cadastros', andamento: 'Andamentos', agenda: 'Agenda',
  financeiro: 'Financeiro', dativo: 'Advocacia dativa', comercial: 'Comercial', pesquisa: 'Pesquisa jurídica',
  controladoria: 'Controladoria', outro: 'Outros',
};

/** Não são trabalho: o próprio contador, login, avisos técnicos, telas públicas. */
const FORA = ['/api/atividade', '/api/auth', '/api/push', '/api/erros', '/api/notifications', '/api/public',
  '/api/claude-chaves', '/api/claude-conector', '/api/me', '/api/tv', '/api/security'];

const FINANCEIRO = ['/api/financial', '/api/receitas', '/api/parcelas', '/api/acordos', '/api/repasses', '/api/inadimplencias',
  '/api/cashflow', '/api/bank-statement', '/api/card-statement', '/api/payments', '/api/auditoria-financeira', '/api/awards'];

/** Ordem importa: a primeira regra que casa decide. */
const REGRAS: Array<[RegExp, TipoAtividade]> = [
  [/^\/api\/mesa\/(documento|licao)\b/, 'peca'],
  [/^\/api\/claude\/(licoes|defesas)\b/, 'peca'],
  [/^\/api\/mesa\/\d+\/(analisar|revisar)$/, 'peca'],
  [/^\/api\/cases\/\d+\/production-stage$/, 'esteira'],
  [/^\/api\/(mesa|lote)\b/, 'esteira'],
  [/^\/api\/(deadlines|prazos-detectados)\b/, 'prazo'],
  [/^\/api\/(tasks|tarefas)\b/, 'tarefa'],
  [/^\/api\/documents\b/, 'documento'],
  [/^\/api\/(whatsapp-queue|atendente|phonebook)\b/, 'atendimento'],
  [/^\/api\/cases\/\d+\/movements\b/, 'andamento'],
  [/^\/api\/(andamentos|processes)\b/, 'andamento'],
  [/^\/api\/(clients|cases|intakes)\b/, 'cadastro'],
  [/^\/api\/calendar\b/, 'agenda'],
  [/^\/api\/dative\b/, 'dativo'],
  [/^\/api\/(contracts|propostas|leads)\b/, 'comercial'],
  [/^\/api\/(leis|cerebro|ai|peca-modelos|busca)\b/, 'pesquisa'],
  [/^\/api\/(controladoria|correspondente)\b/, 'controladoria'],
];

const dentro = (c: string, grupos: string[]) => grupos.some((g) => c === g || c.startsWith(g + '/'));

/** Rota sem números e sem consulta: diz o que foi feito sem guardar dado de cliente. */
export function acaoDaRota(metodo: string, caminho: string): string {
  const c = normalizarCaminho(caminho).replace(/\/\d+(?=\/|$)/g, '/:id');
  return `${String(metodo || 'GET').toUpperCase()} ${c}`.slice(0, 120);
}

/** Gravação vira atividade; consulta (GET) e rotas técnicas não. */
export function classificarAtividade(metodo: string, caminho: string): { tipo: TipoAtividade; acao: string } | null {
  const m = String(metodo || 'GET').toUpperCase();
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return null;
  const c = normalizarCaminho(caminho);
  if (!c.startsWith('/api/') || dentro(c, FORA)) return null;
  let tipo: TipoAtividade = 'outro';
  if (dentro(c, FINANCEIRO)) tipo = 'financeiro';
  else for (const [re, t] of REGRAS) if (re.test(c)) { tipo = t; break; }
  return { tipo, acao: acaoDaRota(m, caminho) };
}

/** Caso e cliente que o caminho aponta, quando aponta. */
export function idsDoCaminho(caminho: string): { caseId: number | null; clientId: number | null } {
  const c = normalizarCaminho(caminho);
  const caso = /^\/api\/(?:cases|mesa|claude\/casos)\/(\d+)(?:\/|$)/.exec(c);
  const cliente = /^\/api\/clients\/(\d+)(?:\/|$)/.exec(c);
  return { caseId: caso ? Number(caso[1]) : null, clientId: cliente ? Number(cliente[1]) : null };
}

export function minutoDe(d: Date): Date {
  return new Date(Math.floor(d.getTime() / 60_000) * 60_000);
}

/** Dia local (AAAA-MM-DD) de um instante. */
export function diaLocal(d: Date): string {
  return new Date(d.getTime() - FUSO_MS).toISOString().slice(0, 10);
}
const horaLocal = (d: Date) => new Date(d.getTime() - FUSO_MS).toISOString().slice(11, 16);

export interface MinutoAtivo { minuto: Date; origem?: Origem; caseId?: number | null }
export interface Bloco { inicio: Date; fim: Date; minutos: number }
export interface Tempo { minutos: number; blocos: Bloco[]; porCaso: Record<number, number>; semCaso: number }

export function tempoTrabalhado(lista: MinutoAtivo[], folga = FOLGA_MIN): Tempo {
  // Um minuto só uma vez, mesmo vindo da tela e do Claude; fica o caso, se algum trouxe.
  const unicos = new Map<number, number | null>();
  for (const x of lista) {
    const t = minutoDe(x.minuto).getTime();
    const caso = x.caseId ?? null;
    if (!unicos.has(t) || (unicos.get(t) == null && caso != null)) unicos.set(t, caso);
  }
  const ts = [...unicos.keys()].sort((a, b) => a - b);
  const blocos: Bloco[] = [];
  const porCaso: Record<number, number> = {};
  let semCaso = 0;
  let casoAtual: number | null = null;
  const somar = (caso: number | null, n: number) => {
    if (caso == null) semCaso += n; else porCaso[caso] = (porCaso[caso] || 0) + n;
  };
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i];
    const anterior = i > 0 ? ts[i - 1] : null;
    const pausa = anterior == null ? Infinity : (t - anterior) / 60_000 - 1;
    if (pausa > folga) {
      blocos.push({ inicio: new Date(t), fim: new Date(t), minutos: 1 });
      casoAtual = null;
    } else {
      const b = blocos[blocos.length - 1];
      b.fim = new Date(t);
      b.minutos += pausa + 1;
      somar(casoAtual, pausa); // a pausa curta é do caso em que a pessoa estava
    }
    const caso = unicos.get(t);
    if (caso != null) casoAtual = caso;
    somar(casoAtual, 1);
  }
  return { minutos: blocos.reduce((s, b) => s + b.minutos, 0), blocos, porCaso, semCaso };
}

/** Quem é medido: a equipe interna. Parceiro externo e cliente, não. */
export const PAPEIS_MEDIDOS = ['admin', 'advogado', 'estagiario', 'staff', 'comercial'];

/** Nome de ferramenta do Claude vindo do cabeçalho: só letras, números e _. */
export function nomeDeFerramenta(v: unknown): string | null {
  const s = String(v ?? '').trim();
  return /^[a-z0-9_]{3,60}$/i.test(s) ? s : null;
}

/** Alta performance do MCP: chamadas, erros e tempo de resposta (mediana e p95) de cada ferramenta. */
export function desempenhoFerramentas(linhas: Array<{ ferramenta: string; duracaoMs: number; status: number }>) {
  const grupos = new Map<string, Array<{ duracaoMs: number; status: number }>>();
  for (const l of linhas) {
    if (!grupos.has(l.ferramenta)) grupos.set(l.ferramenta, []);
    grupos.get(l.ferramenta)!.push(l);
  }
  const pct = (ord: number[], p: number) => ord[Math.min(ord.length - 1, Math.ceil((p / 100) * ord.length) - 1)];
  return [...grupos.entries()].map(([ferramenta, ls]) => {
    const ord = ls.map((x) => x.duracaoMs).sort((a, b) => a - b);
    return {
      ferramenta, chamadas: ls.length, erros: ls.filter((x) => x.status >= 400).length,
      medianaMs: pct(ord, 50), p95Ms: pct(ord, 95), lenta: pct(ord, 95) > 2000,
    };
  }).sort((a, b) => b.p95Ms - a.p95Ms);
}

export interface EventoPainel { tipo: string; origem: Origem; caseId: number | null }
export interface AjustePainel { minutos: number; tipo: string; caseId: number | null; dia?: string }
export interface PrazoPainel { cumpridoEm: Date | null; vencimento: Date }

const umDecimal = (n: number) => Math.round(n * 10) / 10;

export function montarPainel(d: {
  minutos: MinutoAtivo[]; eventos: EventoPainel[]; ajustes: AjustePainel[];
  prazos: PrazoPainel[]; prazosVencidosAbertos: number; dias: number;
}) {
  const t = tempoTrabalhado(d.minutos);
  const minutosAjustados = d.ajustes.reduce((s, a) => s + (Number(a.minutos) || 0), 0);
  const minutosTotal = t.minutos + minutosAjustados;

  // Origem: minutos ativos de cada canal (o mesmo minuto pode ter os dois).
  const porOrigem = { tela: 0, claude: 0 };
  const vistos = new Set<string>();
  for (const x of d.minutos) {
    const o = x.origem || 'tela';
    const k = `${o}:${minutoDe(x.minuto).getTime()}`;
    if (!vistos.has(k)) { vistos.add(k); porOrigem[o]++; }
  }

  // Por dia: tempo, início e fim da jornada.
  const porDia = new Map<string, MinutoAtivo[]>();
  for (const x of d.minutos) {
    const dia = diaLocal(x.minuto);
    if (!porDia.has(dia)) porDia.set(dia, []);
    porDia.get(dia)!.push(x);
  }
  const ajustesDia = new Map<string, number>();
  for (const a of d.ajustes) if (a.dia) ajustesDia.set(a.dia, (ajustesDia.get(a.dia) || 0) + (Number(a.minutos) || 0));
  const diasLista = [...new Set([...porDia.keys(), ...ajustesDia.keys()])].sort().map((dia) => {
    const lista = porDia.get(dia) || [];
    const td = tempoTrabalhado(lista);
    return {
      dia,
      minutos: td.minutos + (ajustesDia.get(dia) || 0),
      inicio: td.blocos.length ? horaLocal(td.blocos[0].inicio) : null,
      fim: td.blocos.length ? horaLocal(td.blocos[td.blocos.length - 1].fim) : null,
    };
  });

  const casos = new Map<number, number>();
  for (const [k, v] of Object.entries(t.porCaso)) casos.set(Number(k), v);
  for (const a of d.ajustes) if (a.caseId != null) casos.set(a.caseId, (casos.get(a.caseId) || 0) + (Number(a.minutos) || 0));
  const porCaso = [...casos.entries()].map(([caseId, minutos]) => ({ caseId, minutos })).sort((a, b) => b.minutos - a.minutos);
  const minutosEmCasos = porCaso.reduce((s, c) => s + c.minutos, 0);

  const porTipo: Record<string, number> = {};
  for (const e of d.eventos) porTipo[e.tipo] = (porTipo[e.tipo] || 0) + 1;
  const viaClaude = d.eventos.filter((e) => e.origem === 'claude').length;
  const porTipoTempo: Record<string, number> = {};
  for (const a of d.ajustes) porTipoTempo[a.tipo] = (porTipoTempo[a.tipo] || 0) + (Number(a.minutos) || 0);

  const cumpridos = d.prazos.filter((p) => p.cumpridoEm);
  const noPrazo = cumpridos.filter((p) => p.cumpridoEm!.getTime() <= p.vencimento.getTime()).length;

  return {
    tempo: {
      minutosRegistrados: t.minutos,
      minutosAjustados,
      minutosTotal,
      porOrigem,
      diasTrabalhados: diasLista.length,
      mediaPorDiaTrabalhado: diasLista.length ? Math.round(minutosTotal / diasLista.length) : 0,
      dias: diasLista,
      porCaso,
      percentualEmCasos: minutosTotal ? Math.round((minutosEmCasos / minutosTotal) * 100) : null,
      ajustesPorTipo: porTipoTempo,
    },
    producao: { total: d.eventos.length, porTipo, viaClaude },
    prazos: {
      cumpridos: cumpridos.length,
      noPrazo,
      percentualNoPrazo: cumpridos.length ? Math.round((noPrazo / cumpridos.length) * 100) : null,
      vencidosAbertos: d.prazosVencidosAbertos,
    },
    eficiencia: {
      atividadesPorHora: minutosTotal ? umDecimal(d.eventos.length / (minutosTotal / 60)) : 0,
      percentualViaClaude: d.eventos.length ? Math.round((viaClaude / d.eventos.length) * 100) : null,
    },
    periodoDias: d.dias,
  };
}
