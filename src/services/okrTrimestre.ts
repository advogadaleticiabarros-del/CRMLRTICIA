/**
 * OKRs do trimestre (30/11/2026, pedido da Jessica).
 *
 * Regra pura, sem banco: define os 3 objetivos e os 8 resultados-chave, diz em
 * que trimestre uma data cai, avalia cada resultado contra a meta e calcula os
 * números que precisam de lógica (meses com meta batida, mediana, tempo da
 * 1ª resposta no WhatsApp). Quem busca os dados é `okrTrimestreMysql.ts`.
 * Testes: tests/okrTrimestre.test.mjs.
 */

export type Sentido = 'maior' | 'menor';
export type Unidade = 'pct' | 'dias' | 'min' | 'qtd' | 'meses';
export type Situacao = 'atingido' | 'perto' | 'longe' | 'sem_dados';

export interface DefinicaoKr {
  chave: string;
  objetivo: string;
  titulo: string;
  unidade: Unidade;
  sentido: Sentido;
  metaPadrao: number;
  explicacao: string;
}

export const OBJETIVOS = [
  { id: 'crescer', titulo: 'Crescer com previsibilidade' },
  { id: 'prazos', titulo: 'Zero risco de prazo' },
  { id: 'cliente', titulo: 'Cliente bem atendido' },
] as const;

export const KRS: DefinicaoKr[] = [
  { chave: 'meses_meta_batida', objetivo: 'crescer', titulo: 'Meses com a meta de faturamento batida', unidade: 'meses', sentido: 'maior', metaPadrao: 3,
    explicacao: 'Meses do trimestre em que o recebido (regime de caixa) chegou à meta do mês. O mês atual só conta depois de batido.' },
  { chave: 'inadimplencia_pct', objetivo: 'crescer', titulo: 'Inadimplência sobre o faturado', unidade: 'pct', sentido: 'menor', metaPadrao: 10,
    explicacao: 'Total vencido e não pago (as 6 fontes de receita) ÷ (vencido + recebido nos 3 meses do trimestre).' },
  { chave: 'conversao_leads_pct', objetivo: 'crescer', titulo: 'Leads que viraram contrato', unidade: 'pct', sentido: 'maior', metaPadrao: 25,
    explicacao: 'Leads criados no trimestre que já estão como fechados ou convertidos ÷ todos os leads do trimestre (sem newsletter).' },
  { chave: 'prazos_vencidos_sem_baixa', objetivo: 'prazos', titulo: 'Prazos vencidos sem baixa', unidade: 'qtd', sentido: 'menor', metaPadrao: 0,
    explicacao: 'Prazos processuais com data já passada que continuam pendentes. Contagem de agora; zera quando cada prazo cumprido recebe baixa.' },
  { chave: 'dias_contrato_protocolo', objetivo: 'prazos', titulo: 'Dias da contratação ao protocolo', unidade: 'dias', sentido: 'menor', metaPadrao: 15,
    explicacao: 'Mediana de dias entre o cadastro do caso e o protocolo, nos casos protocolados no trimestre.' },
  { chave: 'pecas_atrasadas', objetivo: 'prazos', titulo: 'Peças atrasadas na produção', unidade: 'qtd', sentido: 'menor', metaPadrao: 0,
    explicacao: 'Casos da esteira de produção, antes do protocolo, que já passaram do prazo interno (SLA). Contagem de agora.' },
  { chave: 'resposta_30min_pct', objetivo: 'cliente', titulo: 'Atendimentos no WhatsApp respondidos em até 30 min', unidade: 'pct', sentido: 'maior', metaPadrao: 90,
    explicacao: 'Atendimentos abertos de segunda a sexta, das 8h às 18h (1ª mensagem do contato ou depois de 4h sem conversa), que uma pessoa da equipe respondeu em até 30 min. Sem resposta conta como fora do prazo. Ficam fora as conversas da equipe e de parceiros; mensagens automáticas e dos agentes não contam como resposta.' },
  { chave: 'indicacao_pct', objetivo: 'cliente', titulo: 'Novos leads vindos de indicação', unidade: 'pct', sentido: 'maior', metaPadrao: 30,
    explicacao: 'Leads do trimestre com origem "Indicação" ÷ todos os leads do trimestre (sem newsletter).' },
];

export interface Trimestre { id: string; inicio: string; fim: string; meses: string[] }

const p2 = (n: number) => String(n).padStart(2, '0');

function montarTrimestre(ano: number, t: number): Trimestre {
  const m1 = (t - 1) * 3 + 1;
  const ultimoDia = new Date(Date.UTC(ano, m1 + 2, 0)).getUTCDate();
  return {
    id: `${ano}-T${t}`,
    inicio: `${ano}-${p2(m1)}-01`,
    fim: `${ano}-${p2(m1 + 2)}-${p2(ultimoDia)}`,
    meses: [0, 1, 2].map((i) => `${ano}-${p2(m1 + i)}`),
  };
}

/** Trimestre de uma data no formato 'AAAA-MM-DD' (ou Date). */
export function trimestreDe(data: string | Date): Trimestre {
  const s = typeof data === 'string' ? data : data.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const ano = Number(s.slice(0, 4));
  const mes = Number(s.slice(5, 7));
  return montarTrimestre(ano, Math.floor((mes - 1) / 3) + 1);
}

/** 'AAAA-Tn' → trimestre, ou null se o texto não for válido. */
export function parseTrimestre(id: string): Trimestre | null {
  const m = /^(\d{4})-T([1-4])$/.exec(String(id || ''));
  return m ? montarTrimestre(Number(m[1]), Number(m[2])) : null;
}

/** Progresso (0–100) e situação de um resultado-chave diante da meta. */
export function avaliarKr(def: Pick<DefinicaoKr, 'sentido'>, atual: number | null, meta: number): { progresso: number | null; situacao: Situacao } {
  if (atual == null || !Number.isFinite(atual)) return { progresso: null, situacao: 'sem_dados' };
  let progresso: number;
  if (def.sentido === 'maior') {
    progresso = meta <= 0 ? 100 : (atual / meta) * 100;
  } else if (atual <= meta) {
    progresso = 100;
  } else {
    // Meta zero: cada item acima de zero tira 25 pontos (1 = perto, 3 = longe).
    progresso = meta <= 0 ? 100 - atual * 25 : (meta / atual) * 100;
  }
  progresso = Math.max(0, Math.min(100, Math.round(progresso)));
  const situacao: Situacao = progresso >= 100 ? 'atingido' : progresso >= 70 ? 'perto' : 'longe';
  return { progresso, situacao };
}

/** Meses com a meta batida: meses já fechados contam sempre; o mês atual só se já bateu. Meses futuros não contam. */
export function contarMesesBatidos(meses: { mes: string; meta: number; recebido: number }[], mesAtual: string): { batidos: number; contados: number } {
  let batidos = 0; let contados = 0;
  for (const m of meses) {
    if (m.mes > mesAtual) continue;
    const bateu = m.meta > 0 && m.recebido >= m.meta;
    if (m.mes === mesAtual && !bateu) continue;
    contados++;
    if (bateu) batidos++;
  }
  return { batidos, contados };
}

export function mediana(valores: number[]): number | null {
  if (!valores.length) return null;
  const v = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(v.length / 2);
  return v.length % 2 ? v[meio] : (v[meio - 1] + v[meio]) / 2;
}

/** 'AAAA-MM-DD HH:MM:SS' (horário de Brasília, como o banco guarda) → minutos desde a época, sem fuso. */
function minutosDe(s: string): number {
  const [d, h = '00:00:00'] = String(s).split(/[ T]/);
  const [a, m, dia] = d.split('-').map(Number);
  const [hh, mm] = h.split(':').map(Number);
  return Date.UTC(a, m - 1, dia, hh, mm) / 60000;
}

/** Segunda a sexta, das 8h00 às 17h59. */
export function ehHorarioComercial(s: string): boolean {
  const [d, h = '00:00'] = String(s).split(/[ T]/);
  const [a, m, dia] = d.split('-').map(Number);
  const semana = new Date(Date.UTC(a, m - 1, dia)).getUTCDay();
  const hora = Number(h.slice(0, 2));
  return semana >= 1 && semana <= 5 && hora >= 8 && hora < 18;
}

export interface MensagemWa { phone: string; from_me: number | boolean; msg_time: string; sent_by?: string | null }

/** Mensagem nossa que não é de pessoa da equipe: avisos automáticos, assistente do CRM e agentes. */
export function ehEnvioAutomatico(sentBy?: string | null): boolean {
  return /^(autom[aá]tico|assistente|agente)(\s|$)/i.test(String(sentBy || '').trim());
}

/** DDD + 8 últimos dígitos (o WhatsApp às vezes entrega o número sem o 55 ou sem o 9º dígito). */
function chaveFone(p: string): string | null {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('55') && d.length >= 12) d = d.slice(2);
  if (d.length < 10) return null;
  return d.slice(0, 2) + d.slice(-8);
}

/** Atendimento novo = mensagem do contato depois de pelo menos 4 horas sem conversa naquele número. */
export const PAUSA_NOVO_ATENDIMENTO_MIN = 240;
/** Prazo da 1ª resposta. */
export const LIMITE_RESPOSTA_MIN = 30;

/**
 * 1ª resposta de cada atendimento: começa na mensagem do contato que abre um
 * atendimento novo (a 1ª da conversa ou depois de 4h sem mensagem) e termina
 * na próxima mensagem de uma pessoa da equipe. Mensagens no meio de uma
 * conversa em andamento não abrem atendimento. Só entram atendimentos abertos
 * em horário comercial. Mensagens automáticas, do assistente e dos agentes não
 * contam como resposta; conversas da equipe e de parceiros (`ignorarFones`)
 * ficam fora. Sem resposta conta como fora do prazo.
 */
export function primeiraResposta(msgs: MensagemWa[], opcoes: { ignorarFones?: string[] } = {}) {
  const ignorar = new Set((opcoes.ignorarFones || []).map(chaveFone).filter(Boolean));
  const porContato = new Map<string, MensagemWa[]>();
  for (const m of msgs) {
    if (ignorar.has(chaveFone(m.phone))) continue;
    if (Number(m.from_me) && ehEnvioAutomatico(m.sent_by)) continue;
    if (!porContato.has(m.phone)) porContato.set(m.phone, []);
    porContato.get(m.phone)!.push(m);
  }
  const esperas: number[] = [];
  let semResposta = 0;
  for (const lista of porContato.values()) {
    lista.sort((a, b) => minutosDe(a.msg_time) - minutosDe(b.msg_time));
    let inicio: string | null = null;
    let ultima: number | null = null;
    for (const m of lista) {
      const agora = minutosDe(m.msg_time);
      if (!Number(m.from_me)) {
        if (inicio == null && (ultima == null || agora - ultima >= PAUSA_NOVO_ATENDIMENTO_MIN)) inicio = m.msg_time;
      } else if (inicio != null) {
        if (ehHorarioComercial(inicio)) esperas.push(agora - minutosDe(inicio));
        inicio = null;
      }
      ultima = agora;
    }
    if (inicio != null && ehHorarioComercial(inicio)) semResposta++;
  }
  const med = mediana(esperas);
  const noPrazo = esperas.filter((e) => e <= LIMITE_RESPOSTA_MIN).length;
  const total = esperas.length + semResposta;
  return {
    mediana_min: med == null ? null : Math.round(med),
    respondidas: esperas.length,
    sem_resposta: semResposta,
    no_prazo: noPrazo,
    pct_no_prazo: total ? Math.round((noPrazo / total) * 1000) / 10 : null,
  };
}

export interface ValorKr { atual: number | null; detalhe?: string }

export interface EntradaOkr {
  trimestre: Trimestre;
  valores: Record<string, ValorKr | undefined>;
  metas: Record<string, number | undefined>;
}

/** Monta a tela: objetivos com seus resultados-chave avaliados e o resumo. */
export function montarOkr({ trimestre, valores, metas }: EntradaOkr) {
  const krs = KRS.map((def) => {
    const metaSalva = metas[def.chave];
    const meta = metaSalva != null && Number.isFinite(Number(metaSalva)) ? Number(metaSalva) : def.metaPadrao;
    const v = valores[def.chave];
    const atual = v?.atual ?? null;
    return {
      chave: def.chave, objetivo: def.objetivo, titulo: def.titulo, unidade: def.unidade, sentido: def.sentido,
      explicacao: def.explicacao, meta, meta_padrao: metaSalva == null, atual, detalhe: v?.detalhe ?? null,
      ...avaliarKr(def, atual, meta),
    };
  });
  return {
    trimestre,
    objetivos: OBJETIVOS.map((o) => ({ id: o.id, titulo: o.titulo, krs: krs.filter((k) => k.objetivo === o.id) })),
    resumo: {
      total: krs.length,
      com_dados: krs.filter((k) => k.situacao !== 'sem_dados').length,
      atingidos: krs.filter((k) => k.situacao === 'atingido').length,
    },
  };
}
