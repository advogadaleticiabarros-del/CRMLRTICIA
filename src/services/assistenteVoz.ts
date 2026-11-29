/**
 * Assistente de voz do CRM (29/11/2026, pedido da Jessica: "pergunto e ele
 * responde com agilidade [...] focar em economia, usar o menos possível a
 * chave da OpenAI, tentar fazer nativo").
 *
 * Como funciona:
 *  1. O navegador transforma a fala em texto (reconhecimento nativo, sem custo).
 *  2. `interpretar()` entende a pergunta SEM IA: assunto (agenda, prazos,
 *     audiências, andamento, caso, a receber, contas, números), período
 *     ("amanhã", "semana que vem", "sexta", "dia 15") e de quem se fala
 *     (nº do processo, nome do cliente com erro de fala, ou "dele/dela" =
 *     o último cliente da conversa).
 *  3. Só se o interpretador não entender, a IA é chamada — e apenas para
 *     CLASSIFICAR a pergunta no mesmo formato (poucos tokens, nenhum dado do
 *     banco vai para a OpenAI). A resposta sempre sai do banco, pelo código.
 *  4. Tudo é só leitura. Financeiro só para admin.
 *
 * Puro: o banco e a IA entram por `DepsVoz` (assistenteVozMysql.ts).
 * Testado em tests/assistenteVoz.test.mjs.
 */
import { normalizar, encontrarClientes } from './assistenteBusca';

// ───────────────────────── datas ─────────────────────────

const DIAS_SEMANA = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function aData(iso: string): Date { return new Date(`${iso}T12:00:00Z`); }
function aIso(d: Date): string { return d.toISOString().slice(0, 10); }
export function somarDias(iso: string, n: number): string { const d = aData(iso); d.setUTCDate(d.getUTCDate() + n); return aIso(d); }
function diaDaSemana(iso: string): number { return aData(iso).getUTCDay(); }
function fimDoMes(iso: string): string { const d = aData(iso); return aIso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0, 12))); }
function inicioDoMes(iso: string): string { return `${iso.slice(0, 7)}-01`; }

export interface Periodo { de: string; ate: string; rotulo: string; explicito: boolean }

const NUM_POR_EXTENSO: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
  quinze: 15, vinte: 20, trinta: 30,
};

/** Período citado na frase (já normalizada). Sem citação: null. */
export function lerPeriodo(t: string, hoje: string): Periodo | null {
  const p = (de: string, ate: string, rotulo: string): Periodo => ({ de, ate, rotulo, explicito: true });
  if (/\bdepois de amanha\b/.test(t)) { const d = somarDias(hoje, 2); return p(d, d, 'depois de amanhã'); }
  if (/\bamanha\b/.test(t)) { const d = somarDias(hoje, 1); return p(d, d, 'amanhã'); }
  if (/\bontem\b/.test(t)) { const d = somarDias(hoje, -1); return p(d, d, 'ontem'); }
  if (/\bhoje\b|\bagora\b/.test(t)) return p(hoje, hoje, 'hoje');
  const proxN = /\bproxim[oa]s (\d+|[a-z]+) dias\b/.exec(t);
  if (proxN) {
    const n = Number(proxN[1]) || NUM_POR_EXTENSO[proxN[1]] || 7;
    return p(hoje, somarDias(hoje, Math.min(n, 90)), `próximos ${n} dias`);
  }
  if (/\b(semana que vem|proxima semana)\b/.test(t)) {
    const ini = somarDias(hoje, ((8 - diaDaSemana(hoje)) % 7) || 7); // próxima segunda
    return p(ini, somarDias(ini, 6), 'semana que vem');
  }
  if (/\b(essa|esta|nessa|nesta|da|de) semana\b|\bsemana\b/.test(t)) {
    // Até domingo. No sábado e no domingo, "esta semana" é a que começa: vai até o outro domingo.
    const dds = diaDaSemana(hoje);
    const dom = somarDias(hoje, (7 - dds) % 7 + (dds === 0 || dds === 6 ? 7 : 0));
    return p(hoje, dom, 'esta semana');
  }
  if (/\b(mes que vem|proximo mes)\b/.test(t)) {
    const ini = somarDias(fimDoMes(hoje), 1);
    return p(ini, fimDoMes(ini), 'mês que vem');
  }
  if (/\b(esse|este|nesse|neste|do) mes\b|\bmes\b/.test(t)) return p(inicioDoMes(hoje), fimDoMes(hoje), 'este mês');
  const mesNome = new RegExp(`\\b(${MESES.join('|')})\\b`).exec(t);
  const diaNum = /\bdia (\d{1,2})\b/.exec(t);
  if (diaNum) {
    const n = Number(diaNum[1]);
    if (n >= 1 && n <= 31) {
      let ano = Number(hoje.slice(0, 4));
      let mes = mesNome ? MESES.indexOf(mesNome[1]) + 1 : Number(hoje.slice(5, 7));
      if (!mesNome && n < Number(hoje.slice(8, 10))) { mes += 1; if (mes > 12) { mes = 1; ano += 1; } }
      if (mesNome && mes < Number(hoje.slice(5, 7))) ano += 1;
      const iso = `${ano}-${String(mes).padStart(2, '0')}-${String(n).padStart(2, '0')}`;
      if (!Number.isNaN(aData(iso).getTime()) && aIso(aData(iso)) === iso) return p(iso, iso, `dia ${n}`);
    }
  }
  if (mesNome) {
    let ano = Number(hoje.slice(0, 4));
    const mes = MESES.indexOf(mesNome[1]) + 1;
    if (mes < Number(hoje.slice(5, 7))) ano += 1;
    const ini = `${ano}-${String(mes).padStart(2, '0')}-01`;
    return p(ini, fimDoMes(ini), mesNome[1] === 'marco' ? 'março' : mesNome[1]);
  }
  const dia = new RegExp(`\\b(${DIAS_SEMANA.join('|')})(?: feira)?\\b`).exec(t);
  if (dia) {
    const alvo = DIAS_SEMANA.indexOf(dia[1]);
    const d = somarDias(hoje, (alvo - diaDaSemana(hoje) + 7) % 7);
    const nomes = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
    return p(d, d, d === hoje ? 'hoje' : nomes[alvo]);
  }
  return null;
}

// ───────────────────────── interpretação ─────────────────────────

export type Assunto =
  | 'saudacao' | 'ajuda' | 'agenda' | 'prazos' | 'audiencias' | 'semana'
  | 'caso' | 'andamento' | 'a_receber' | 'contas_pagar' | 'numeros' | 'intimacoes' | 'desconhecido';

export interface Intencao {
  assunto: Assunto;
  periodo: Periodo | null;
  /** Nome falado (o que sobrou da frase depois de tirar as palavras do pedido). */
  nome: string | null;
  /** Dígitos de nº de processo citados (7 ou mais). */
  numero: string | null;
  /** "dele", "dela", "desse caso": refere ao último cliente da conversa. */
  referencia: boolean;
}

/** Palavras que indicam o assunto (já normalizadas). Ordem importa: o mais específico primeiro. */
const SINAIS: Array<[Assunto, RegExp]> = [
  ['a_receber', /\b(a receber|receber|recebiveis|entrar de dinheiro|entra de dinheiro|vai entrar|faturamento|faturar|honorarios? a receber|inadimplen\w*|atrasad[oa]s? (de )?pagamento|quem (me )?deve|devendo|cobranc\w*)\b/],
  ['contas_pagar', /\b(a pagar|pagar|contas?|despesas?|boletos?|gastos?)\b/],
  ['intimacoes', /\b(intimac\w*|publicac\w*|djen|diario)\b/],
  ['audiencias', /\b(audiencias?|pericias?|sessao|sessoes)\b/],
  ['andamento', /\b(andamentos?|movimentac\w*|movimentou|novidades?|o que (saiu|aconteceu)|ultim[oa]s? (noticias|atualizac\w*))\b/],
  ['prazos', /\b(prazos?|vencimentos? (de )?prazos?|vence|vencem|fatal|fatais)\b/],
  ['numeros', /\b(quant[oa]s|total de|numeros?|estatistic\w*|resumo do escritorio|panorama|como (esta|anda) o escritorio)\b/],
  ['agenda', /\b(agenda|compromissos?|reunio\w*|reuniao|eventos?|o que (eu )?tenho|tenho o que|minha (manha|tarde)|programac\w*)\b/],
  ['semana', /\b(minha semana|como (esta|fica|anda|vai) (a )?(minha )?semana|resumo da semana|panorama da semana)\b/],
  ['caso', /\b(caso|processo|situac\w*|como (esta|anda|ta)|status|fase|etapa|resumo|ficha|cliente)\b/],
  ['ajuda', /\b(ajuda|o que voce (sabe|faz|pode)|como (te )?(uso|usar)|comandos?)\b/],
  ['saudacao', /^(oi|ola|bom dia|boa tarde|boa noite|e ai|opa|alo)\b/],
];

/** Tudo o que é "palavra do pedido" — sai antes de procurar o nome do cliente. */
const VOCAB = new Set([
  ...'o a os as um uma de da do das dos e em no na nos nas para pra pro por com sem que qual quais quanto quanta quantos quantas quem como onde quando eu me meu minha meus minhas mim voce voces ele ela eles elas dele dela deles delas esse essa este esta isso isto aquele aquela desse dessa deste desta nesse nessa neste nesta tem tenho temos ter tinha ha hoje amanha ontem depois agora semana mes que vem proxima proximo proximos proximas dia dias feira ja ainda tambem mais menos muito pouco todo toda todos todas algum alguma alguns algumas nenhum nenhuma me fala diga diz mostra mostre mostrar ver veja quero queria gostaria saber sabe pode poderia consegue por favor obrigado obrigada ok certo sim nao ai la aqui ta esta estao anda andam foi vai vao sera seria fica ficou saiu aconteceu teve tem houve existe existem preciso precisa devo deve doutora dra doutor dr senhora senhor crm assistente olá oi ola bom boa tarde noite manha tudo bem favor entao beleza algo coisa novo nova rapido rapidinho so apenas'.split(' '),
  ...DIAS_SEMANA, ...MESES,
  'agenda', 'compromisso', 'compromissos', 'reuniao', 'reunioes', 'evento', 'eventos', 'programacao',
  'prazo', 'prazos', 'vencimento', 'vencimentos', 'vence', 'vencem', 'fatal', 'fatais',
  'audiencia', 'audiencias', 'pericia', 'pericias', 'sessao', 'sessoes',
  'andamento', 'andamentos', 'movimentacao', 'movimentacoes', 'movimentou', 'novidade', 'novidades', 'ultima', 'ultimas', 'ultimo', 'ultimos', 'noticias', 'atualizacao', 'atualizacoes',
  'caso', 'casos', 'processo', 'processos', 'situacao', 'status', 'fase', 'etapa', 'resumo', 'ficha', 'cliente', 'clientes',
  'receber', 'recebiveis', 'dinheiro', 'entrar', 'entra', 'faturamento', 'faturar', 'honorario', 'honorarios', 'inadimplencia', 'inadimplentes', 'inadimplente', 'atrasado', 'atrasados', 'atrasada', 'atrasadas', 'pagamento', 'pagamentos', 'deve', 'devendo', 'cobranca', 'cobrancas',
  'pagar', 'conta', 'contas', 'despesa', 'despesas', 'boleto', 'boletos', 'gasto', 'gastos',
  'intimacao', 'intimacoes', 'publicacao', 'publicacoes', 'djen', 'diario', 'confirmar',
  'total', 'numero', 'numeros', 'estatistica', 'estatisticas', 'panorama', 'escritorio', 'ativos', 'ativo', 'abertos', 'aberto', 'pendentes', 'pendente',
  'ajuda', 'comando', 'comandos', 'usar', 'uso', 'faz', 'sabe',
]);

const REFERENCIA = /\b(dele|dela|desse cliente|dessa cliente|desse caso|desse processo|nesse caso|nele|nela|esse caso|esse processo|essa cliente|esse cliente|ele|ela)\b/;

export function interpretar(texto: string, hoje: string): Intencao {
  const t = normalizar(texto);
  // Nº de processo: a fala pode vir com espaços entre os dígitos ("5001 234 ...").
  const digitos = (String(texto).match(/\d[\d\s.\-/]{5,}\d/g) || []).map((s) => s.replace(/\D/g, '')).filter((s) => s.length >= 7);
  const numero = digitos.sort((a, b) => b.length - a.length)[0] || null;
  const periodo = lerPeriodo(t, hoje);
  let assunto: Assunto = 'desconhecido';
  for (const [a, re] of SINAIS) { if (re.test(t)) { assunto = a; break; } }
  // "o que tenho amanhã" sem outra palavra = agenda
  if (assunto === 'desconhecido' && periodo) assunto = 'agenda';
  // "semana" sozinha (sem agenda/prazo) = visão da semana
  if (assunto === 'agenda' && /\bminha semana\b|\bcomo (esta|fica) (a )?minha semana\b/.test(t)) assunto = 'semana';
  const referencia = REFERENCIA.test(t);
  const sobra = t.split(' ').filter((w) => w.length >= 2 && !VOCAB.has(w) && !/^\d+$/.test(w));
  const nome = sobra.length ? sobra.join(' ') : null;
  // Só um nome ("Maria Aparecida") = quer saber do caso dela.
  if (assunto === 'desconhecido' && (nome || numero)) assunto = 'caso';
  if (assunto === 'saudacao' && (nome && sobra.length >= 2)) assunto = 'caso';
  return { assunto, periodo, nome, numero, referencia };
}

// ───────────────────────── formatação para falar ─────────────────────────

const NOMES_DIA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

/** "2026-12-01" → "terça, dia 1º" (ou "hoje", "amanhã"). */
export function dataFalada(iso: string | null | undefined, hoje: string): string {
  if (!iso) return 'sem data';
  if (iso === hoje) return 'hoje';
  if (iso === somarDias(hoje, 1)) return 'amanhã';
  if (iso === somarDias(hoje, -1)) return 'ontem';
  const d = Number(iso.slice(8, 10));
  const mesmoMes = iso.slice(0, 7) === hoje.slice(0, 7);
  const mes = mesmoMes ? '' : ` de ${['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][Number(iso.slice(5, 7)) - 1]}`;
  const perto = Math.abs((aData(iso).getTime() - aData(hoje).getTime()) / 86400000) <= 6;
  return `${perto ? `${NOMES_DIA[diaDaSemana(iso)]}, ` : ''}dia ${d === 1 ? '1º' : d}${mes}`;
}

/** "07/12" para a tela. */
export function dataCurta(iso: string | null | undefined): string {
  return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—';
}

/** 1234.5 → "1.234 reais e 50 centavos" (a voz do navegador lê "R$" mal). */
export function dinheiroFalado(v: number): string {
  const n = Math.round((Number(v) || 0) * 100);
  const reais = Math.floor(n / 100); const cent = n % 100;
  const r = reais.toLocaleString('pt-BR');
  if (!reais && cent) return `${cent} centavos`;
  return `${r} ${reais === 1 ? 'real' : 'reais'}${cent ? ` e ${cent} centavos` : ''}`;
}

export function dinheiro(v: number): string {
  return (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** "Maria Aparecida da Silva" → "Maria Aparecida" (falar o nome inteiro cansa). */
export function nomeCurto(nome: string | null | undefined): string {
  const ps = String(nome || '').trim().split(/\s+/).filter(Boolean);
  if (ps.length <= 2) return ps.join(' ');
  const [a, b] = ps;
  return ['de', 'da', 'do', 'das', 'dos'].includes(b.toLowerCase()) ? `${a} ${b} ${ps[2]}` : `${a} ${b}`;
}

function plural(n: number, um: string, varios: string): string { return `${n} ${n === 1 ? um : varios}`; }

function listaFalada(itens: string[], max = 4): string {
  const l = itens.slice(0, max);
  const resto = itens.length - l.length;
  const base = l.length <= 1 ? l.join('') : `${l.slice(0, -1).join('; ')}; e ${l[l.length - 1]}`;
  return resto > 0 ? `${base}. E mais ${resto}` : base;
}

/** Hora "14:30" → "14h30"; "09:00" → "9h". */
function horaFalada(h: string | null | undefined): string {
  if (!h) return '';
  const [hh, mm] = h.split(':');
  return `${Number(hh)}h${mm && mm !== '00' ? mm : ''}`;
}

// ───────────────────────── contratos com o banco ─────────────────────────

export interface ItemAgendaVoz { data: string; hora: string | null; tipo: string; titulo: string; local: string | null }
export interface PrazoVoz { data: string; descricao: string; processo: string | null; cliente: string | null }
export interface CasoVoz { caso_id: number; titulo: string; cliente: string; area?: string | null; etapa?: string | null; situacao?: string | null; processos: string[]; prazos_abertos: number }
export interface AndamentoVoz { processo: string; cliente: string; movimentos: Array<{ data: string | null; titulo: string; resumo: string | null }> }
export interface ProcessoAchado { client_id: number | null; case_id: number | null; cliente: string | null; numero: string }

export interface ReposVoz {
  clientes(): Promise<Array<{ id: number; name: string }>>;
  agenda(de: string, ate: string): Promise<ItemAgendaVoz[]>;
  prazos(de: string, ate: string): Promise<PrazoVoz[]>;
  casosDoCliente(clientId: number): Promise<CasoVoz[]>;
  resumoCaso(caseId: number): Promise<any | null>;
  andamento(clientId: number | null, numero: string | null): Promise<AndamentoVoz[]>;
  processosPorNumero(digitos: string): Promise<ProcessoAchado[]>;
  aReceber(de: string, ate: string): Promise<{ aReceber: number; qtd: number; vencidoTotal: number; vencidos: any[]; proximos: any[] }>;
  contasAPagar(de: string, ate: string): Promise<Array<{ descricao: string; valor: number; vencimento: string | null; vencida: boolean }>>;
  numeros(): Promise<{ clientes: number; casos_ativos: number; prazos_pendentes: number; prazos_atrasados: number; intimacoes_a_confirmar: number; audiencias_7_dias: number }>;
  intimacoes(): Promise<{ total: number; itens: Array<{ data: string | null; processo: string | null; cliente: string | null; resumo: string | null }> }>;
}

export interface DepsVoz {
  repo: ReposVoz;
  hoje: () => string;
  /**
   * Reserva com IA: só classifica a pergunta (devolve o mesmo formato de
   * `Intencao`, ou null). Recebe só o texto da pergunta — nenhum dado do banco.
   */
  classificarComIa?: (pergunta: string, hoje: string) => Promise<Partial<Intencao> | null>;
}

export interface Usuario { id: number; role: string; name?: string }
export interface ContextoVoz { cliente_id?: number | null; caso_id?: number | null }

export interface RespostaVoz {
  /** O que a voz fala (curto, sem símbolos). */
  fala: string;
  /** Linhas para mostrar na tela. */
  detalhes: string[];
  /** Atalhos para abrir no CRM. */
  links: Array<{ tipo: 'caso'; id: number; rotulo: string }>;
  /** Memória da conversa para a próxima pergunta ("e os prazos dela?"). */
  contexto: ContextoVoz;
  /** De onde veio o entendimento: interpretador do CRM ou IA (reserva). */
  entendeu: 'crm' | 'ia' | 'nao';
  assunto: Assunto;
}

const FINANCEIRO: Assunto[] = ['a_receber', 'contas_pagar'];

export const SUGESTOES = [
  'O que eu tenho amanhã?',
  'Quais prazos vencem esta semana?',
  'Como está o caso da Maria?',
  'Teve andamento no processo do João?',
  'Quanto tenho a receber este mês?',
  'Quantas intimações estão para confirmar?',
];

// ───────────────────────── orquestrador ─────────────────────────

export function criarAssistenteVoz(deps: DepsVoz) {
  const r = deps.repo;

  function resposta(p: Partial<RespostaVoz> & { fala: string; assunto: Assunto }): RespostaVoz {
    return { detalhes: [], links: [], contexto: {}, entendeu: 'crm', ...p };
  }

  /** Acha o cliente pelo nome falado, pelo nº ou pela conversa. */
  async function quem(it: Intencao, ctx: ContextoVoz): Promise<{ id: number; nome: string } | { opcoes: string[] } | null> {
    if (it.numero) {
      const ps = await r.processosPorNumero(it.numero);
      const ids = [...new Set(ps.map((p) => p.client_id).filter((x): x is number => !!x))];
      if (ids.length === 1) return { id: ids[0], nome: ps.find((p) => p.client_id === ids[0])?.cliente || 'cliente' };
      if (ids.length > 1) return { opcoes: [...new Set(ps.map((p) => p.cliente || p.numero))].slice(0, 5) };
    }
    if (it.nome) {
      const lista = await r.clientes();
      const achou = encontrarClientes(it.nome, lista);
      if (achou.unico) return { id: achou.unico.id, nome: achou.unico.name };
      if (achou.opcoes.length) return { opcoes: achou.opcoes.map((c) => c.name) };
    }
    if ((it.referencia || !it.nome) && ctx.cliente_id) {
      const c = (await r.clientes()).find((x) => x.id === ctx.cliente_id);
      if (c) return { id: c.id, nome: c.name };
    }
    return null;
  }

  function perguntarQual(opcoes: string[], assunto: Assunto): RespostaVoz {
    return resposta({
      assunto,
      fala: `Encontrei mais de uma pessoa: ${listaFalada(opcoes.map(nomeCurto), 4)}. De quem você está falando?`,
      detalhes: opcoes.map((o) => `• ${o}`),
    });
  }

  async function responderAgenda(it: Intencao, hoje: string, soAudiencias: boolean): Promise<RespostaVoz> {
    const per = it.periodo || (soAudiencias
      ? { de: hoje, ate: somarDias(hoje, 30), rotulo: 'próximos 30 dias', explicito: false }
      : { de: hoje, ate: hoje, rotulo: 'hoje', explicito: false });
    let itens = await r.agenda(per.de, per.ate);
    if (soAudiencias) itens = itens.filter((i) => /audien|peric|sess/i.test(`${i.tipo} ${i.titulo}`));
    itens.sort((a, b) => `${a.data} ${a.hora || '99'}`.localeCompare(`${b.data} ${b.hora || '99'}`));
    if (!itens.length) {
      return resposta({ assunto: soAudiencias ? 'audiencias' : 'agenda', fala: `Você não tem nenhum${soAudiencias ? 'a audiência' : ' compromisso'} ${per.rotulo === 'hoje' || per.rotulo === 'amanhã' ? per.rotulo : `para ${per.rotulo}`}.` });
    }
    const umDia = per.de === per.ate;
    const falados = itens.map((i) => {
      const q = [umDia ? '' : dataFalada(i.data, hoje), horaFalada(i.hora) ? `às ${horaFalada(i.hora)}` : ''].filter(Boolean).join(' ');
      return `${q ? `${q}, ` : ''}${paraFalar(i.titulo.replace(/^Prazo: /, 'prazo de '))}`;
    });
    const inicio = soAudiencias
      ? `${per.rotulo === 'próximos 30 dias' ? 'Nos próximos 30 dias você tem' : `${cap(per.rotulo)} você tem`} ${plural(itens.length, 'audiência', 'audiências')}`
      : `${cap(per.rotulo)} você tem ${plural(itens.length, 'item', 'itens')} na agenda`;
    return resposta({
      assunto: soAudiencias ? 'audiencias' : 'agenda',
      fala: `${inicio}: ${listaFalada(falados, 5)}.`,
      detalhes: itens.map((i) => `${dataCurta(i.data)}${i.hora ? ` ${i.hora}` : ''} · ${i.titulo}${i.local ? ` · ${i.local}` : ''}`),
    });
  }

  async function responderPrazos(it: Intencao, hoje: string, ctx: ContextoVoz): Promise<RespostaVoz> {
    // Prazos de um cliente específico
    if (it.nome || it.numero || it.referencia) {
      const q = await quem(it, ctx);
      if (q && 'opcoes' in q) return perguntarQual(q.opcoes, 'prazos');
      if (q) {
        const casos = await r.casosDoCliente(q.id);
        const resumos = (await Promise.all(casos.filter((c) => c.prazos_abertos > 0).slice(0, 4).map((c) => r.resumoCaso(c.caso_id)))).filter(Boolean);
        const prazos = resumos.flatMap((s: any) => (s.prazos_abertos || []).map((p: any) => ({ ...p, caso: s.titulo, caso_id: s.caso_id })))
          .sort((a: any, b: any) => String(a.vence_em).localeCompare(String(b.vence_em)));
        const ctxN = { cliente_id: q.id, caso_id: casos[0]?.caso_id ?? null };
        if (!prazos.length) return resposta({ assunto: 'prazos', fala: `${nomeCurto(q.nome)} não tem prazo em aberto.`, contexto: ctxN });
        return resposta({
          assunto: 'prazos', contexto: ctxN,
          fala: `${nomeCurto(q.nome)} tem ${plural(prazos.length, 'prazo aberto', 'prazos abertos')}: ${listaFalada(prazos.map((p: any) => `${p.descricao}, ${p.vence_em && p.vence_em < hoje ? 'atrasado desde' : 'vence'} ${dataFalada(p.vence_em, hoje)}`), 4)}.`,
          detalhes: prazos.map((p: any) => `${dataCurta(p.vence_em)} · ${p.descricao} · ${p.caso}`),
          links: casos.slice(0, 3).map((c) => ({ tipo: 'caso' as const, id: c.caso_id, rotulo: c.titulo })),
        });
      }
    }
    const per = it.periodo || { de: hoje, ate: somarDias(hoje, 7), rotulo: 'próximos 7 dias', explicito: false };
    const atrasados = (await r.prazos(somarDias(hoje, -60), somarDias(hoje, -1)));
    const lista = await r.prazos(per.de, per.ate);
    const det = [...atrasados.map((p) => `ATRASADO ${dataCurta(p.data)} · ${p.descricao}${p.cliente ? ` · ${p.cliente}` : ''}`),
      ...lista.map((p) => `${dataCurta(p.data)} · ${p.descricao}${p.cliente ? ` · ${p.cliente}` : ''}`)];
    const avisoAtraso = atrasados.length ? ` Atenção: ${plural(atrasados.length, 'prazo está atrasado', 'prazos estão atrasados')}.` : '';
    if (!lista.length) return resposta({ assunto: 'prazos', fala: `Nenhum prazo ${per.rotulo === 'hoje' || per.rotulo === 'amanhã' ? `vence ${per.rotulo}` : `nos ${per.rotulo}`.replace('nos esta semana', 'nesta semana').replace('nos este mês', 'neste mês')}.${avisoAtraso}`, detalhes: det });
    const falados = lista.map((p) => `${dataFalada(p.data, hoje)}, ${paraFalar(p.descricao)}${p.cliente ? `, de ${nomeCurto(p.cliente)}` : ''}`);
    return resposta({
      assunto: 'prazos',
      fala: `${cap(per.rotulo)}: ${plural(lista.length, 'prazo', 'prazos')}. ${listaFalada(falados, 4)}.${avisoAtraso}`,
      detalhes: det,
    });
  }

  async function responderCaso(it: Intencao, hoje: string, ctx: ContextoVoz): Promise<RespostaVoz> {
    const q = await quem(it, ctx);
    if (!q) return resposta({ assunto: 'caso', entendeu: 'nao', fala: it.nome ? `Não encontrei nenhum cliente parecido com "${it.nome}". Pode repetir o nome?` : 'De qual cliente ou processo você quer saber?' });
    if ('opcoes' in q) return perguntarQual(q.opcoes, 'caso');
    const casos = await r.casosDoCliente(q.id);
    if (!casos.length) return resposta({ assunto: 'caso', fala: `${nomeCurto(q.nome)} não tem caso ativo no CRM.`, contexto: { cliente_id: q.id } });
    const principal = casos[0];
    const s = await r.resumoCaso(principal.caso_id);
    const partes: string[] = [];
    partes.push(casos.length > 1
      ? `${nomeCurto(q.nome)} tem ${casos.length} casos ativos. O mais recente é ${principal.titulo}`
      : `O caso de ${nomeCurto(q.nome)} é ${principal.titulo}`);
    const etapa = s?.etapa || principal.etapa; const situacao = s?.situacao || principal.situacao;
    if (etapa || situacao) partes.push(`está ${etapa ? `na etapa ${String(etapa).replace(/_/g, ' ')}` : ''}${etapa && situacao ? ', ' : ''}${situacao ? `situação ${String(situacao).replace(/_/g, ' ')}` : ''}`);
    const mov = s?.ultimas_movimentacoes?.[0];
    if (mov) partes.push(`a última movimentação foi ${dataFalada(mov.data, hoje)}: ${limparTexto(mov.titulo || mov.texto, 140)}`);
    const pz = s?.prazos_abertos?.[0];
    if (pz) partes.push(`o próximo prazo é ${pz.descricao}, ${dataFalada(pz.vence_em, hoje)}`);
    else partes.push('sem prazo em aberto');
    return resposta({
      assunto: 'caso',
      contexto: { cliente_id: q.id, caso_id: principal.caso_id },
      fala: `${partes.join('; ')}.`,
      detalhes: [
        ...casos.map((c) => `Caso #${c.caso_id} · ${c.titulo}${c.processos.length ? ` · ${c.processos.join(', ')}` : ''}${c.prazos_abertos ? ` · ${plural(c.prazos_abertos, 'prazo', 'prazos')}` : ''}`),
        ...(s?.ultimas_movimentacoes || []).slice(0, 3).map((m: any) => `${dataCurta(m.data)} · ${limparTexto(m.titulo || m.texto, 120)}`),
      ],
      links: casos.slice(0, 4).map((c) => ({ tipo: 'caso' as const, id: c.caso_id, rotulo: `${nomeCurto(q.nome)} · ${c.titulo}` })),
    });
  }

  async function responderAndamento(it: Intencao, hoje: string, ctx: ContextoVoz): Promise<RespostaVoz> {
    const q = await quem(it, ctx);
    if (q && 'opcoes' in q) return perguntarQual(q.opcoes, 'andamento');
    if (!q && !it.numero) return resposta({ assunto: 'andamento', entendeu: 'nao', fala: 'De qual cliente ou processo você quer o andamento?' });
    const ands = await r.andamento(q ? q.id : null, q ? null : it.numero);
    const comMov = ands.filter((a) => a.movimentos.length);
    if (!comMov.length) return resposta({ assunto: 'andamento', fala: `Não há movimentação registrada${q ? ` nos processos de ${nomeCurto(q.nome)}` : ' nesse processo'}.`, contexto: q ? { cliente_id: q.id } : {} });
    const ult = comMov.map((a) => ({ a, m: a.movimentos[0] })).sort((x, y) => String(y.m.data).localeCompare(String(x.m.data)));
    const { a, m } = ult[0];
    return resposta({
      assunto: 'andamento',
      contexto: q ? { cliente_id: q.id, caso_id: ctx.caso_id ?? null } : {},
      fala: `A última movimentação${comMov.length > 1 ? ` de ${nomeCurto(a.cliente)}` : ''} foi ${dataFalada(m.data, hoje)}: ${limparTexto(m.resumo || m.titulo, 220)}.`,
      detalhes: comMov.flatMap((x) => [`Processo ${x.processo} · ${x.cliente}`, ...x.movimentos.slice(0, 4).map((mv) => `   ${dataCurta(mv.data)} · ${limparTexto(mv.titulo, 90)}`)]),
    });
  }

  async function responderAReceber(it: Intencao, hoje: string): Promise<RespostaVoz> {
    const per = it.periodo || { de: inicioDoMes(hoje), ate: fimDoMes(hoje), rotulo: 'este mês', explicito: false };
    const ar = await r.aReceber(per.de, per.ate);
    const venc = ar.vencidos.length ? ` Em atraso: ${dinheiroFalado(ar.vencidoTotal)}, de ${plural(ar.vencidos.length, 'lançamento', 'lançamentos')}.` : ' Nada em atraso.';
    return resposta({
      assunto: 'a_receber',
      fala: `${cap(per.rotulo)} há ${dinheiroFalado(ar.aReceber)} a receber, em ${plural(ar.qtd, 'lançamento', 'lançamentos')}.${venc}`,
      detalhes: [
        `A receber (${per.rotulo}): ${dinheiro(ar.aReceber)} · ${ar.qtd}`,
        ...ar.proximos.slice(0, 8).map((p: any) => `${dataCurta(p.vencimento)} · ${p.cliente} · ${dinheiro(p.valor)}`),
        ...(ar.vencidos.length ? [`Em atraso: ${dinheiro(ar.vencidoTotal)}`] : []),
        ...ar.vencidos.slice(0, 8).map((p: any) => `ATRASADO ${dataCurta(p.vencimento)} · ${p.cliente} · ${dinheiro(p.valor)}`),
      ],
    });
  }

  async function responderContas(it: Intencao, hoje: string): Promise<RespostaVoz> {
    const per = it.periodo || { de: hoje, ate: somarDias(hoje, 7), rotulo: 'próximos 7 dias', explicito: false };
    const cs = await r.contasAPagar(per.de, per.ate);
    if (!cs.length) return resposta({ assunto: 'contas_pagar', fala: `Nenhuma conta a pagar ${per.rotulo === 'hoje' || per.rotulo === 'amanhã' ? per.rotulo : `nos ${per.rotulo}`}.`.replace('nos esta semana', 'nesta semana').replace('nos este mês', 'neste mês') });
    const total = cs.reduce((s, c) => s + c.valor, 0);
    const vencidas = cs.filter((c) => c.vencida);
    return resposta({
      assunto: 'contas_pagar',
      fala: `${plural(cs.length, 'conta', 'contas')} a pagar, somando ${dinheiroFalado(total)}${vencidas.length ? `; ${plural(vencidas.length, 'já venceu', 'já venceram')}` : ''}. ${listaFalada(cs.map((c) => `${c.descricao}, ${dataFalada(c.vencimento, hoje)}`), 3)}.`,
      detalhes: cs.map((c) => `${c.vencida ? 'VENCIDA ' : ''}${dataCurta(c.vencimento)} · ${c.descricao} · ${dinheiro(c.valor)}`),
    });
  }

  async function responderNumeros(): Promise<RespostaVoz> {
    const n = await r.numeros();
    return resposta({
      assunto: 'numeros',
      fala: `Hoje o escritório tem ${plural(n.clientes, 'cliente', 'clientes')} e ${plural(n.casos_ativos, 'caso ativo', 'casos ativos')}. São ${plural(n.prazos_pendentes, 'prazo pendente', 'prazos pendentes')}${n.prazos_atrasados ? `, ${n.prazos_atrasados} atrasados` : ''}, ${plural(n.intimacoes_a_confirmar, 'intimação para confirmar', 'intimações para confirmar')} e ${plural(n.audiencias_7_dias, 'audiência', 'audiências')} nos próximos 7 dias.`,
      detalhes: [
        `Clientes: ${n.clientes}`, `Casos ativos: ${n.casos_ativos}`, `Prazos pendentes: ${n.prazos_pendentes}`,
        `Prazos atrasados: ${n.prazos_atrasados}`, `Intimações a confirmar: ${n.intimacoes_a_confirmar}`, `Audiências (7 dias): ${n.audiencias_7_dias}`,
      ],
    });
  }

  async function responderIntimacoes(hoje: string): Promise<RespostaVoz> {
    const { total, itens: l } = await r.intimacoes();
    if (!total) return resposta({ assunto: 'intimacoes', fala: 'Nenhuma intimação esperando confirmação.' });
    return resposta({
      assunto: 'intimacoes',
      fala: `${plural(total, 'intimação espera', 'intimações esperam')} confirmação. ${listaFalada(l.slice(0, 3).map((i) => `${i.cliente ? nomeCurto(i.cliente) : `processo ${i.processo || ''}`}, ${dataFalada(i.data, hoje)}`), 3)}${total > 3 ? `. E mais ${total - 3}` : ''}. Confira em Andamentos nos tribunais.`,
      detalhes: l.map((i) => `${dataCurta(i.data)} · ${i.cliente || '—'} · ${i.processo || ''}${i.resumo ? ` · ${limparTexto(i.resumo, 80)}` : ''}`),
    });
  }

  async function responderSemana(hoje: string): Promise<RespostaVoz> {
    const fim = (lerPeriodo('esta semana', hoje) as Periodo).ate; // mesma regra do resto (no domingo, a semana que começa)
    const [ag, pz] = await Promise.all([r.agenda(hoje, fim), r.prazos(hoje, fim)]);
    const aud = ag.filter((i) => /audien|peric/i.test(`${i.tipo} ${i.titulo}`));
    const outros = ag.filter((i) => i.tipo !== 'prazo' && !aud.includes(i));
    return resposta({
      assunto: 'semana',
      fala: `Até domingo: ${plural(pz.length, 'prazo', 'prazos')}, ${plural(aud.length, 'audiência', 'audiências')} e ${plural(outros.length, 'outro compromisso', 'outros compromissos')}.${pz[0] ? ` O primeiro prazo é ${paraFalar(pz[0].descricao)}, ${dataFalada(pz[0].data, hoje)}.` : ''}`,
      detalhes: ag.sort((a, b) => `${a.data}${a.hora || ''}`.localeCompare(`${b.data}${b.hora || ''}`)).map((i) => `${dataCurta(i.data)}${i.hora ? ` ${i.hora}` : ''} · ${i.titulo}`),
    });
  }

  async function executar(it: Intencao, user: Usuario, ctx: ContextoVoz, hoje: string): Promise<RespostaVoz> {
    if (FINANCEIRO.includes(it.assunto) && user.role !== 'admin') {
      return resposta({ assunto: it.assunto, fala: 'Os números do financeiro só aparecem para a administradora do escritório.' });
    }
    switch (it.assunto) {
      case 'saudacao': return resposta({ assunto: 'saudacao', fala: `${saudacao()}${user.name ? `, ${String(user.name).split(' ')[0]}` : ''}. Pode perguntar: agenda, prazos, andamento de um cliente ou o financeiro.` });
      case 'ajuda': return resposta({ assunto: 'ajuda', fala: 'Posso dizer sua agenda, os prazos, as audiências, o andamento e o resumo do caso de um cliente, as intimações para confirmar e, para a administradora, o que há a receber e a pagar. Pergunte do seu jeito.', detalhes: SUGESTOES });
      case 'agenda': return responderAgenda(it, hoje, false);
      case 'audiencias': return responderAgenda(it, hoje, true);
      case 'semana': return responderSemana(hoje);
      case 'prazos': return responderPrazos(it, hoje, ctx);
      case 'caso': return responderCaso(it, hoje, ctx);
      case 'andamento': return responderAndamento(it, hoje, ctx);
      case 'a_receber': return responderAReceber(it, hoje);
      case 'contas_pagar': return responderContas(it, hoje);
      case 'numeros': return responderNumeros();
      case 'intimacoes': return responderIntimacoes(hoje);
      default: return resposta({ assunto: 'desconhecido', entendeu: 'nao', fala: 'Não entendi. Pode perguntar, por exemplo: o que eu tenho amanhã, ou como está o caso da Maria.', detalhes: SUGESTOES });
    }
  }

  return async function perguntar(pergunta: string, user: Usuario, ctx: ContextoVoz = {}): Promise<RespostaVoz> {
    const texto = String(pergunta || '').slice(0, 500).trim();
    const hoje = deps.hoje();
    if (!texto) return resposta({ assunto: 'desconhecido', entendeu: 'nao', fala: 'Não ouvi nada. Pode repetir?' });
    let it = interpretar(texto, hoje);
    let via: 'crm' | 'ia' = 'crm';
    // "Caso" sem nome, sem nº e sem conversa anterior não tem como responder: deixa a IA tentar.
    const fraco = it.assunto === 'desconhecido' || (it.assunto === 'caso' && !it.nome && !it.numero && !ctx.cliente_id);
    if (fraco && deps.classificarComIa) {
      try {
        const ia = await deps.classificarComIa(texto, hoje);
        if (ia && ia.assunto && ia.assunto !== 'desconhecido') {
          it = { ...it, ...ia, periodo: ia.periodo ?? it.periodo, nome: ia.nome ?? it.nome, numero: ia.numero ?? it.numero } as Intencao;
          via = 'ia';
        }
      } catch { /* reserva falhou: segue com o que o CRM entendeu */ }
    }
    const out = await executar(it, user, ctx, hoje);
    if (out.entendeu !== 'nao') out.entendeu = via;
    if (!Object.keys(out.contexto).length) out.contexto = ctx; // mantém a conversa
    return out;
  };
}

function cap(s: string): string { return s ? s[0].toUpperCase() + s.slice(1) : s; }

function saudacao(): string {
  const h = Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'America/Sao_Paulo' }));
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

/**
 * Texto de título para a voz: sem nº de processo (a voz lê dígito por dígito),
 * sem nome entre parênteses e sem os traços de separação.
 */
export function paraFalar(s: string | null | undefined): string {
  return String(s || '')
    .replace(/\b\d{7}-?\d{2}\.?\d{4}\.?\d\.?\d{2}\.?\d{4}\b/g, '')
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s+[—–-]\s+/g, ', ')
    .replace(/(,\s*)+$/g, '').replace(/\s{2,}/g, ' ').replace(/\s+,/g, ',').trim();
}

/** Tira quebras, códigos e excesso para a voz ler. */
export function limparTexto(s: string | null | undefined, max: number): string {
  const t = String(s || '').replace(/\s+/g, ' ').replace(/[#*_`|<>]/g, '').trim();
  return t.length > max ? `${t.slice(0, max).replace(/\s+\S*$/, '')}…` : t;
}

/**
 * Prompt curto da reserva com IA: só classifica. Nenhum dado do banco vai junto.
 * Resposta esperada: JSON {assunto, de, ate, rotulo, nome, numero}.
 */
export function promptClassificacao(pergunta: string, hoje: string): string {
  return `Classifique a pergunta de uma advogada ao CRM do escritório. Hoje é ${hoje}.
Responda só JSON: {"assunto": um de [agenda, prazos, audiencias, semana, caso, andamento, a_receber, contas_pagar, numeros, intimacoes, ajuda, desconhecido], "de": "AAAA-MM-DD" ou null, "ate": "AAAA-MM-DD" ou null, "nome": nome do cliente citado ou null, "numero": dígitos do nº do processo ou null}.
Pergunta: ${JSON.stringify(pergunta)}`;
}

/** Converte o JSON da IA em `Intencao` parcial, descartando o que não vale. */
export function lerClassificacao(texto: string): Partial<Intencao> | null {
  const m = /\{[\s\S]*\}/.exec(String(texto || ''));
  if (!m) return null;
  let j: any;
  try { j = JSON.parse(m[0]); } catch { return null; }
  const validos: Assunto[] = ['agenda', 'prazos', 'audiencias', 'semana', 'caso', 'andamento', 'a_receber', 'contas_pagar', 'numeros', 'intimacoes', 'ajuda', 'desconhecido'];
  if (!validos.includes(j.assunto)) return null;
  const dataOk = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const out: Partial<Intencao> = { assunto: j.assunto };
  if (dataOk(j.de)) out.periodo = { de: j.de, ate: dataOk(j.ate) ? j.ate : j.de, rotulo: 'no período', explicito: true };
  if (typeof j.nome === 'string' && j.nome.trim().length >= 2) out.nome = j.nome.trim().slice(0, 80);
  const dig = String(j.numero ?? '').replace(/\D/g, '');
  if (dig.length >= 7) out.numero = dig;
  return out;
}

/**
 * Texto que o Whisper devolve quando só ouviu silêncio ou ruído (ele "inventa" frases de
 * legenda de vídeo). Esses casos viram "não ouvi", e não uma pergunta ao CRM.
 */
const ALUCINACOES = [
  /legendas? (pela|por) (comunidade|amara)/i, /amara\.org/i, /obrigad[oa] por assistir/i, /inscreva-se/i,
  /^\W*(obrigad[oa]|tchau|\.+|…)\W*$/i, /^\W*$/,
];
export function transcricaoValida(texto: string | null | undefined): string | null {
  const t = String(texto || '').replace(/\s+/g, ' ').trim();
  if (t.length < 2) return null;
  if (ALUCINACOES.some((re) => re.test(t))) return null;
  return t.slice(0, 500);
}

/** Tira a palavra de ativação do começo da frase ("Ravena, o que eu tenho amanhã?" → "o que eu tenho amanhã?"). */
export function semPalavraDeAtivacao(texto: string): string {
  return String(texto || '').replace(/^\s*(ei|oi|olá|ola|hey)?[\s,]*r[aá]v[eé]nn?a[\s,.:!?-]*/i, '').trim();
}
