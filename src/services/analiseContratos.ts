import { mesmoBanco } from './contratosDoCaso';
import { plural } from '../utils/plural';

/**
 * Análise crítica dos contratos da peça bancária (pedido da Jessica, 11/12/2026: "dar uma
 * análise crítica, entender o que precisa ser pedido, e tudo que passar só pode ser calculado
 * dos últimos 5 anos; às vezes empréstimos, às vezes refinanciamentos que não acabam").
 *
 * Feita em código, sem IA, a partir do que a leitura já trouxe (contratos e descontos):
 *  - prescrição: só os descontos dos últimos 60 meses (art. 27 do CDC) entram no cálculo;
 *    o que é mais antigo fica de fora, mesmo com o contrato ainda descontando;
 *  - situação: contrato ainda descontando (ativo) ou encerrado, e desde quando;
 *  - cadeia de refinanciamento: um contrato que termina e outro do mesmo banco que começa
 *    no mesmo mês (ou com o nº de origem escrito) é o mesmo débito rolado; a nulidade
 *    precisa alcançar o contrato de origem;
 *  - os pedidos, só os da lista fechada da Dra. (11/12/2026: gratuidade, tutela, citação,
 *    inversão do ônus, declaração de inexistência, restituição em dobro, dano moral e custas/
 *    honorários em caso de recurso), e alertas para a equipe conferir antes de protocolar.
 * Relação de consumo e Juizado Especial (Jessica, 11/12/2026): a responsabilidade é sempre
 * do banco; o valor da causa é conferido contra o teto de 40 salários mínimos.
 * Também (Jessica, 11/12/2026):
 *  - o Meu INSS só fornece contrato e dados de identificação de empréstimos feitos a partir de
 *    17/04/2023: os anteriores ficam "indisponíveis", não se pedem à advogada; o HISCON prova
 *    que existem e a peça pede que o banco os apresente;
 *  - a conta em que caiu o crédito de cada contrato é comparada com o banco pagador do benefício
 *    na época (HISCRE): crédito na conta do benefício → avisar (o banco vai alegar recebimento)
 *    e pedir o extrato dessa conta no período;
 *  - "Declaração de retenção de portabilidade" ou bancos disputando a mesma margem na mesma
 *    época são relatados.
 * Testes: tests/analiseContratos.test.mjs.
 */

export const ANOS_PRESCRICAO = 5;

/** Salário mínimo nacional por ano (Banco Central, SGS 1619). Ano sem valor: usa o último e avisa. */
export const SALARIO_MINIMO: Record<number, number> = { 2024: 1412, 2025: 1518, 2026: 1621 };
export const TETO_JUIZADO_SM = 40;

export interface ContratoAnalise {
  numero?: string | null; tipo?: string | null; banco?: string | null; data?: string | null;
  valor_liberado?: number | null; parcela?: number | null; n_parcelas?: number | null; parcelas_pagas?: number | null;
  inicio_desconto?: string | null; fim_desconto?: string | null; situacao?: string | null;
  /** HISCON: "averbação nova", "refinanciamento", "portabilidade"… */
  origem?: string | null; motivo_exclusao?: string | null; contrato_origem?: string | null;
  /** Conta em que o valor do contrato foi creditado (dados de identificação do empréstimo, contrato ou TED). */
  conta_credito?: ContaBancaria | null;
}
export interface ContaBancaria { banco: string | null; agencia?: string | null; conta?: string | null }
/** Banco (e conta) que pagava o benefício, por período (HISCRE: "banco/agência pagadora"). */
export interface PagamentoBeneficio extends ContaBancaria { desde?: string | null; ate?: string | null; fonte?: string | null }
/** Retenção de portabilidade, disputa de margem entre bancos e afins, lidos nos documentos. */
export interface EventoMargem { tipo: string; data?: string | null; bancos?: string[]; texto: string; fonte?: string | null }
export interface ContextoAnalise {
  pagamentoBeneficio?: PagamentoBeneficio[];
  /** Contratos do cliente que não são desta peça (outros bancos): para ver disputa pela mesma margem. */
  outrosContratos?: ContratoAnalise[];
  eventosMargem?: EventoMargem[];
}
export interface DescontoAnalise { competencia: string; valor: number; contrato?: string | null; fonte?: string | null }

export type Prescricao = 'nenhuma' | 'parcial' | 'total' | 'desconhecida';
export interface ContratoAnalisado {
  contrato: string; banco: string | null; tipo: string | null;
  situacao: 'ativo' | 'encerrado' | 'sem_dados';
  /** Contrato e dados de identificação no Meu INSS (só de 17/04/2023 em diante). */
  documento: DocumentoMeuInss;
  inicio: string | null; fim: string | null; prescricao: Prescricao;
  /** Descontos dentro dos 5 anos / prescritos. */
  dentro: { meses: number; valor: number; periodo: string | null };
  prescritos: { meses: number; valor: number; periodo: string | null };
}
export interface Cadeia { elos: string[]; ativa: boolean; texto: string }
export interface AnaliseContratos {
  /** 1º mês ("aaaa-mm") que ainda pode ser pedido; o mês do cálculo é o último. */
  corte: string; mesBase: string;
  contratos: ContratoAnalisado[];
  cadeias: Cadeia[];
  /** O que a peça precisa pedir, pelos dados. */
  pedidos: string[];
  /** Para a equipe conferir (não vai como texto da peça). */
  alertas: string[];
  /** Todos os contratos prescritos: nada a restituir nesta ação. */
  semRestituicao: boolean;
}

// ── meses ───────────────────────────────────────────────────────────────────

const somarMeses = (c: string, n: number) => {
  const t = Number(c.slice(0, 4)) * 12 + Number(c.slice(5, 7)) - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
const difMeses = (a: string, b: string) => (Number(b.slice(0, 4)) * 12 + Number(b.slice(5, 7))) - (Number(a.slice(0, 4)) * 12 + Number(a.slice(5, 7)));
const mesDe = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const comp = (v: string | null | undefined) => (v && /^\d{4}-\d{2}$/.test(v) ? v : null);
const mesDaData = (v: string | null | undefined) => { const m = String(v || '').match(/^\d{1,2}\/(\d{1,2})\/(\d{4})$/); return m ? `${m[2]}-${m[1].padStart(2, '0')}` : comp(v); };
const mesBr = (c: string) => `${c.slice(5, 7)}/${c.slice(0, 4)}`;
const r2 = (n: number) => Math.round(n * 100) / 100;
const brl = (n: number) => `R$ ${r2(n).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;

/** 1º mês que ainda entra: os últimos 60 meses, contando o mês do cálculo. */
export const corteDaPrescricao = (hoje: Date) => somarMeses(mesDe(hoje), -(ANOS_PRESCRICAO * 12 - 1));

export const nomeDoContrato = (c: ContratoAnalise) => String(c.numero || '').trim() || `${c.tipo || 'contrato'} ${c.banco || ''}`.trim();

export function tetoDoJuizado(ano: number): { teto: number; salarioMinimo: number; ano: number; conferir: boolean } {
  const anos = Object.keys(SALARIO_MINIMO).map(Number).sort((a, b) => a - b);
  const usado = SALARIO_MINIMO[ano] ? ano : anos.filter((a) => a <= ano).pop() ?? anos[anos.length - 1];
  return { teto: SALARIO_MINIMO[usado] * TETO_JUIZADO_SM, salarioMinimo: SALARIO_MINIMO[usado], ano: usado, conferir: usado !== ano };
}

/** Aviso quando o valor da causa passa do teto do Juizado Especial (art. 3º, I, da Lei 9.099/95). */
export function avisoTetoJuizado(valorDaCausa: number, mesBase: string): string | null {
  const t = tetoDoJuizado(Number(mesBase.slice(0, 4)));
  if (!(valorDaCausa > t.teto)) return null;
  return `Valor da causa ${brl(valorDaCausa)} passa do teto do Juizado Especial (40 salários mínimos = ${brl(t.teto)}, mínimo de ${t.ano}${t.conferir ? ' — conferir o mínimo do ano atual' : ''}). A Dra. decide: renunciar ao excedente (art. 3º, § 3º, da Lei 9.099/95) ou outra via.`;
}

// ── Meu INSS: contrato só de 17/04/2023 em diante ───────────────────────────

export const DATA_MEU_INSS = '2023-04-17';
export type DocumentoMeuInss = 'disponivel' | 'indisponivel' | 'desconhecido';

/** "dd/mm/aaaa" (data do contrato/inclusão) ou, sem ela, o mês do 1º desconto. */
export function documentoNoMeuInss(c: Pick<ContratoAnalise, 'data' | 'inicio_desconto'>): DocumentoMeuInss {
  const m = String(c.data || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` >= DATA_MEU_INSS ? 'disponivel' : 'indisponivel';
  const ini = comp(c.inicio_desconto);
  if (!ini) return 'desconhecido';
  // O 1º desconto vem depois da contratação: começou até 04/2023, o contrato é anterior.
  if (ini <= DATA_MEU_INSS.slice(0, 7)) return 'indisponivel';
  return ini >= '2023-06' ? 'disponivel' : 'desconhecido';
}
export const TEXTO_DOCUMENTO: Record<DocumentoMeuInss, string> = {
  indisponivel: 'contrato indisponível no Meu INSS (anterior a 17/04/2023): existência provada pelo HISCON; o banco apresenta',
  disponivel: 'contrato e dados de identificação disponíveis no Meu INSS',
  desconhecido: 'data do contrato não lida: conferir se é anterior a 17/04/2023',
};

const RETENCAO = /declara[çc][ãa]o\s+de\s+reten[çc][ãa]o\s+de\s+portabilidade|reten[çc][ãa]o\s+(?:da\s+|de\s+)?portabilidade|portabilidade\s+(?:foi\s+)?retida/i;

/** Procura no texto das fontes ("=== nome ===" + texto) a retenção de portabilidade. Sem IA. */
export function eventosNoTexto(texto: string): EventoMargem[] {
  const out: EventoMargem[] = [];
  const blocos = String(texto || '').split(/^=== (.+?) ===$/m);
  for (let i = 1; i < blocos.length; i += 2) {
    const nome = blocos[i], corpo = blocos[i + 1] || '';
    const m = RETENCAO.exec(corpo);
    if (!m) continue;
    const trecho = corpo.slice(Math.max(0, m.index - 80), m.index + 200).replace(/\s+/g, ' ').trim();
    out.push({ tipo: 'retencao_portabilidade', texto: trecho, fonte: nome });
  }
  return out;
}

// ── situação do contrato ────────────────────────────────────────────────────

const ENCERRADO = /exclu|encerr|liquid|cancel|quitad|finaliz|baixad/i;
const mesmaConta = (a: ContaBancaria, b: ContaBancaria) => {
  if (!mesmoBanco(a.banco, b.banco)) return false;
  const so = (x: string | null | undefined) => String(x || '').replace(/\D/g, '').replace(/^0+/, '');
  if (so(a.agencia) && so(b.agencia) && so(a.agencia) !== so(b.agencia)) return false;
  if (so(a.conta) && so(b.conta) && so(a.conta).slice(0, -1) !== so(b.conta).slice(0, -1) && so(a.conta) !== so(b.conta)) return false;
  return true;
};
const contaTxt = (c: ContaBancaria) => [c.banco, c.agencia ? `ag. ${c.agencia}` : '', c.conta ? `conta ${c.conta}` : ''].filter(Boolean).join(', ');
const ehCartao = (tipo: string | null | undefined) => /^(rmc|rcc)$/i.test(String(tipo || ''));
const ehRefin = (c: ContratoAnalise) => /refin/i.test(`${c.tipo || ''} ${c.origem || ''}`);
const ehPortabilidade = (c: ContratoAnalise) => /portab/i.test(`${c.tipo || ''} ${c.origem || ''}`);

interface Linha { c: ContratoAnalise; nome: string; ini: string | null; fim: string | null; fimPrevisto: string | null; situacao: ContratoAnalisado['situacao']; descontos: DescontoAnalise[]; nuncaDescontou: boolean }

function linhaDoContrato(c: ContratoAnalise, todos: DescontoAnalise[], ultimoFechado: string): Linha {
  const nome = nomeDoContrato(c);
  const numero = String(c.numero || '').trim();
  const descontos = todos.filter((d) => { const k = String(d.contrato || '').trim(); return k && (k === nome || (numero && k === numero)); })
    .sort((a, b) => a.competencia.localeCompare(b.competencia));
  const ini = comp(c.inicio_desconto) || descontos[0]?.competencia || null;
  const fimPrevisto = comp(c.fim_desconto) || (ini && c.n_parcelas ? somarMeses(ini, c.n_parcelas - 1) : null);
  const ultimoDesconto = descontos[descontos.length - 1]?.competencia || null;
  let situacao: ContratoAnalisado['situacao'];
  if (ENCERRADO.test(String(c.situacao || ''))) situacao = 'encerrado';
  else if (/ativ|suspens/i.test(String(c.situacao || ''))) situacao = 'ativo';
  else if (fimPrevisto) situacao = fimPrevisto >= ultimoFechado ? 'ativo' : 'encerrado';
  else if (ultimoDesconto) situacao = difMeses(ultimoDesconto, ultimoFechado) <= 2 ? 'ativo' : 'encerrado';
  else situacao = 'sem_dados';
  // HISCON com o fim antes do início: excluído antes do 1º desconto (nada foi descontado).
  const fimEscrito = comp(c.fim_desconto);
  const nuncaDescontou = !descontos.length && !!fimEscrito && !!comp(c.inicio_desconto) && fimEscrito < comp(c.inicio_desconto)!;
  if (nuncaDescontou) situacao = 'encerrado';
  // Encerrado antes do previsto (refinanciado, liquidado): vale o último desconto. Sem desconto
  // lido, o "fim" escrito no futuro é o previsto, não o real: fica sem data.
  const fim = situacao === 'ativo' ? null
    : ultimoDesconto && (!fimEscrito || ultimoDesconto <= fimEscrito) ? ultimoDesconto
      : fimEscrito && fimEscrito <= ultimoFechado ? fimEscrito : null;
  return { c, nome, ini, fim, fimPrevisto, situacao, descontos, nuncaDescontou };
}

const resumo = (l: DescontoAnalise[]) => ({
  meses: l.length, valor: r2(l.reduce((s, d) => s + d.valor, 0)),
  periodo: l.length ? `${mesBr(l[0].competencia)} a ${mesBr(l[l.length - 1].competencia)}` : null,
});

// ── cadeias de refinanciamento ──────────────────────────────────────────────

function montarCadeias(linhas: Linha[]): Map<Linha, Linha> {
  const anterior = new Map<Linha, Linha>(); // B → A (B refinanciou A)
  const usados = new Set<Linha>();
  const porInicio = linhas.filter((l) => l.ini).sort((a, b) => a.ini!.localeCompare(b.ini!));
  for (const b of porInicio) {
    const origemEscrita = String(b.c.contrato_origem || '').trim();
    let a = origemEscrita ? linhas.find((x) => x !== b && String(x.c.numero || '').trim() === origemEscrita) : undefined;
    if (!a) {
      const candidatos = linhas.filter((x) => x !== b && !usados.has(x) && !x.nuncaDescontou && x.situacao === 'encerrado' && x.fim && x.ini && x.ini < b.ini!
        && Math.abs(difMeses(x.fim, b.ini!)) <= 2 && mesmoBanco(x.c.banco, b.c.banco) && ehCartao(x.c.tipo) === ehCartao(b.c.tipo)
        // Só é refinanciamento com sinal disso: o novo diz que é, o antigo saiu por refin, ou acabou antes do previsto.
        && (ehRefin(b.c) || /refin/i.test(String(x.c.motivo_exclusao || '')) || (!!x.fimPrevisto && difMeses(x.fim, x.fimPrevisto) > 1)));
      a = candidatos.sort((p, q) => Math.abs(difMeses(p.fim!, b.ini!)) - Math.abs(difMeses(q.fim!, b.ini!)))[0];
    }
    if (a && !usados.has(a)) { anterior.set(b, a); usados.add(a); }
  }
  return anterior;
}

// ── conta do crédito ────────────────────────────────────────────────────────

function pagadorNaEpoca(mes: string | null, pagamentos: PagamentoBeneficio[]): PagamentoBeneficio | null {
  const validos = pagamentos.filter((p) => p.banco);
  if (!validos.length) return null;
  if (mes) {
    const noMes = validos.find((p) => (!comp(p.desde) || comp(p.desde)! <= mes) && (!comp(p.ate) || comp(p.ate)! >= mes));
    if (noMes) return noMes;
  }
  return validos.length === 1 && !validos[0].desde && !validos[0].ate ? validos[0] : null;
}

function conferirCredito(l: Linha, mesContrato: string | null, pagamentos: PagamentoBeneficio[]): string | null {
  const mes = mesContrato || l.ini;
  const valor = l.c.valor_liberado ? ` de ${brl(l.c.valor_liberado)}` : '';
  const conta = l.c.conta_credito;
  const pagador = pagadorNaEpoca(mes, pagamentos);
  if (!conta?.banco) {
    if (!l.c.valor_liberado) return null;
    return documentoNoMeuInss(l.c) === 'disponivel'
      ? `Contrato ${l.nome}: crédito${valor} sem a conta de destino na leitura. Juntar os dados de identificação do empréstimo (Meu INSS) para ver em que conta caiu e comparar com o banco que pagava o benefício${pagador ? ` (${contaTxt(pagador)})` : ''}.`
      : `Contrato ${l.nome}: crédito${valor}${mes ? ` em ${mesBr(mes)}` : ''}; a conta de destino só aparece no comprovante da TED, que o banco deve exibir. Se cair na conta do benefício${pagador ? ` (${contaTxt(pagador)})` : ''}, o banco vai alegar recebimento: pedir ao(à) cliente o extrato dessa conta do período.`;
  }
  if (!pagador) return `Contrato ${l.nome}: crédito${valor} na conta ${contaTxt(conta)}, mas falta o banco pagador do benefício${mes ? ` em ${mesBr(mes)}` : ''} (histórico de créditos, HISCRE, da época) para comparar.`;
  if (mesmaConta(conta, pagador)) {
    return `ATENÇÃO — Contrato ${l.nome}: o crédito${valor} caiu na conta do próprio benefício (${contaTxt(conta)})${mes ? ` em ${mesBr(mes)}` : ''}. O banco vai alegar que o(a) cliente recebeu e usou o dinheiro. Avisar a Dra. e pedir ao(à) cliente o extrato dessa conta${mes ? ` de ${mesBr(mes)} a ${mesBr(somarMeses(mes, 2))}` : ' do período'} (mostra se o dinheiro foi sacado, transferido ou ficou parado).`;
  }
  return `Contrato ${l.nome}: o crédito${valor} foi para ${contaTxt(conta)}, que NÃO é a conta do benefício na época (${contaTxt(pagador)}). Confirmar com o(a) cliente se essa conta é dele(a): se não for, é forte sinal de fraude (e argumento para a peça).`;
}

// ── análise ─────────────────────────────────────────────────────────────────

export function analisarContratos(e: {
  contratos: ContratoAnalise[]; descontos: DescontoAnalise[]; hoje: Date;
  juros?: Array<{ contrato?: string; razao: number; taxaContratadaMensal: number; taxaMediaMensal: number }>;
  danoMoral?: number | null;
  contexto?: ContextoAnalise;
}): AnaliseContratos {
  const mesBase = mesDe(e.hoje);
  const corte = corteDaPrescricao(e.hoje);
  const ultimoFechado = somarMeses(mesBase, -1);
  const validos = (e.descontos || []).filter((d) => comp(d.competencia) && d.valor > 0);
  const linhas = (e.contratos || []).map((c) => linhaDoContrato(c, validos, ultimoFechado));
  const pedidos: string[] = [];
  const alertas: string[] = [];

  const contratos: ContratoAnalisado[] = linhas.map((l) => {
    const dentro = l.descontos.filter((d) => d.competencia >= corte);
    const fora = l.descontos.filter((d) => d.competencia < corte);
    let prescricao: Prescricao;
    if (l.situacao === 'encerrado' && l.fim && l.fim < corte) prescricao = 'total';
    else if (l.ini && l.ini < corte) prescricao = 'parcial';
    else if (l.ini || dentro.length) prescricao = 'nenhuma';
    else prescricao = 'desconhecida';
    return { contrato: l.nome, banco: l.c.banco ?? null, tipo: l.c.tipo ?? null, situacao: l.situacao, documento: documentoNoMeuInss(l.c), inicio: l.ini, fim: l.fim, prescricao, dentro: resumo(dentro), prescritos: resumo(fora) };
  });

  // Cadeias: do contrato de origem até o último refinanciamento.
  const anterior = montarCadeias(linhas);
  const temSeguinte = new Set(anterior.values());
  const cadeias: Cadeia[] = [];
  for (const fimDaCadeia of linhas.filter((l) => anterior.has(l) && !temSeguinte.has(l))) {
    const elos: Linha[] = [fimDaCadeia];
    for (let x = anterior.get(fimDaCadeia); x && !elos.includes(x); x = anterior.get(x)) elos.unshift(x);
    const ativa = fimDaCadeia.situacao === 'ativo';
    const texto = elos.map((x) => `${x.nome} (${x.ini ? mesBr(x.ini) : '?'}${x.situacao === 'ativo' ? ', ainda descontando' : x.fim ? ` a ${mesBr(x.fim)}` : ''})`).join(' → ');
    cadeias.push({ elos: elos.map((x) => x.nome), ativa, texto });
  }
  const naCadeia = new Map<string, Cadeia>();
  for (const c of cadeias) for (const n of c.elos) naCadeia.set(n, c);

  // O que cada contrato pede; a lista de pedidos é montada no fim, na ordem fixa da Dra.
  const declarar: string[] = [], restituir: string[] = [], suspender: string[] = [];
  for (const [i, a] of contratos.entries()) {
    const l = linhas[i];
    if (l.nuncaDescontou) continue;
    const cad = naCadeia.get(a.contrato);
    if (a.prescricao === 'total') {
      alertas.push(cad
        ? `Contrato ${a.contrato}: encerrado em ${mesBr(a.fim!)}, há mais de 5 anos. Os descontos dele estão prescritos e não entram no cálculo, mas ele é da cadeia de refinanciamento ${cad.texto}: entra só no pedido de declaração de inexistência.`
        : `Contrato ${a.contrato}: encerrado em ${mesBr(a.fim!)}, há mais de 5 anos. Todos os descontos estão prescritos (art. 27 do CDC): não entra no cálculo nem nos pedidos.`);
      continue;
    }
    const nomeTipo = ehCartao(a.tipo) ? `cartão consignado (${String(a.tipo).toUpperCase()}) nº ${a.contrato}` : `contrato nº ${a.contrato}`;
    if (!cad) declarar.push(nomeTipo);
    if (a.dentro.meses) restituir.push(`${nomeTipo}: ${a.dentro.periodo} (${a.dentro.meses} ${plural(a.dentro.meses, 'desconto(s)', { semNumero: true })}, ${brl(a.dentro.valor)} descontados)`);
    if (a.situacao === 'ativo') suspender.push(`${nomeTipo}${l.c.parcela ? ` (${brl(l.c.parcela)} por mês)` : ''}`);
    if (a.prescricao === 'parcial' && a.prescritos.meses) {
      alertas.push(`Contrato ${a.contrato}: ${a.prescritos.meses} ${plural(a.prescritos.meses, 'desconto(s)', { semNumero: true })} de ${a.prescritos.periodo} (${brl(a.prescritos.valor)}) têm mais de 5 anos e ficaram fora do cálculo (prescrição quinquenal). Entram só os de ${mesBr(corte)} em diante.`);
    } else if (a.prescricao === 'parcial') {
      alertas.push(`Contrato ${a.contrato}: começou em ${mesBr(a.inicio!)}, antes de ${mesBr(corte)}. Os descontos anteriores a ${mesBr(corte)} estão prescritos e não entram.`);
    }
    if (a.prescricao === 'desconhecida' || a.situacao === 'sem_dados') {
      alertas.push(`Contrato ${a.contrato}: sem o início do desconto e sem desconto lido. Não dá para saber o período nem a prescrição: juntar o extrato de empréstimos (HISCON) e o histórico de créditos (HISCRE).`);
    }
  }

  for (const cad of cadeias) {
    declarar.push(`todos os contratos da cadeia de refinanciamento ${cad.elos.join(' → ')}, desde o de origem (${cad.elos[0]}), inclusive os já prescritos ou excluídos`);
    alertas.push(`Refinanciamento${cad.ativa ? ' que não acaba' : ''}: ${cad.texto}. ${cad.ativa ? 'O banco renova o contrato antes de terminar e o desconto continua: a declaração de inexistência alcança a cadeia desde a origem, e a tutela proíbe novos descontos e averbações. ' : ''}Os descontos de todos os elos nos últimos 5 anos estão no cálculo.`);
  }

  // Conferências críticas.
  for (const l of linhas) {
    if (ehRefin(l.c) && !anterior.has(l)) alertas.push(`Contrato ${l.nome}: é refinanciamento, mas o contrato de origem não aparece nos documentos. Juntar o HISCON completo (com os contratos excluídos) para achar a origem da dívida.`);
    if (ehPortabilidade(l.c)) alertas.push(`Contrato ${l.nome}: veio por portabilidade de outro banco. Conferir o contrato de origem: se também for indevido, é outra ação, contra o banco de origem.`);
    const fimEscrito = comp(l.c.fim_desconto);
    const depois = fimEscrito ? l.descontos.filter((d) => d.competencia > fimEscrito && !/estimad/i.test(String(d.fonte || ''))) : [];
    if (depois.length) alertas.push(`Contrato ${l.nome}: ${depois.length} ${plural(depois.length, 'desconto(s)', { semNumero: true })} depois do fim do contrato (${mesBr(fimEscrito!)}), de ${mesBr(depois[0].competencia)} a ${mesBr(depois[depois.length - 1].competencia)}. Argumento forte: o banco descontou sem contrato nenhum.`);
    const mesContrato = mesDaData(l.c.data);
    if (mesContrato && l.ini && difMeses(l.ini, mesContrato) > 1) alertas.push(`Contrato ${l.nome}: o desconto começou (${mesBr(l.ini)}) antes da data do contrato (${mesBr(mesContrato)}). Conferir a leitura; se estiver certo, é desconto sem contrato.`);
    if (l.c.parcelas_pagas && l.c.n_parcelas && l.c.parcelas_pagas > l.c.n_parcelas) alertas.push(`Contrato ${l.nome}: ${l.c.parcelas_pagas} parcelas pagas para um contrato de ${l.c.n_parcelas}: conferir a leitura (ou o banco cobrou além do contrato).`);
    if (l.nuncaDescontou) {
      alertas.push(`Contrato ${l.nome}: averbado e excluído antes do 1º desconto (início ${mesBr(l.ini!)}, fim ${mesBr(comp(l.c.fim_desconto)!)}). Nada foi descontado: não há o que restituir; vale só como sinal de contratação em série ou fraude.`);
      continue;
    }
    if (l.situacao !== 'sem_dados' && (l.fim == null || l.fim >= corte)) {
      const msg = conferirCredito(l, mesContrato, e.contexto?.pagamentoBeneficio || []);
      if (msg) alertas.push(msg);
    }
    const estimados = l.descontos.filter((d) => d.competencia >= corte && /estimad/i.test(String(d.fonte || ''))).length;
    const noPeriodo = l.descontos.filter((d) => d.competencia >= corte).length;
    if (noPeriodo && estimados / noPeriodo > 0.5) alertas.push(`Contrato ${l.nome}: ${estimados} de ${noPeriodo} descontos dos últimos 5 anos foram estimados pela parcela, sem extrato de pagamento. Juntar o histórico de créditos (HISCRE) do período deixa o cálculo à prova de impugnação.`);
  }

  // Meu INSS: contrato anterior a 17/04/2023 não se pede à advogada; o banco apresenta.
  const indisponiveis = contratos.filter((a) => a.documento === 'indisponivel' && a.prescricao !== 'total').map((a) => a.contrato);
  if (indisponiveis.length) {
    alertas.push(`Contrato(s) ${indisponiveis.join(', ')}: anteriores a 17/04/2023, o Meu INSS não fornece o contrato nem os dados de identificação ("Documento não disponível"). Não pedir de novo à advogada: ficam registrados como indisponíveis, a existência está provada pelo extrato de empréstimos (HISCON) e a inicial pede que o banco os apresente.`);
  }
  const duvida = contratos.filter((a) => a.documento === 'desconhecido' && a.prescricao !== 'total').map((a) => a.contrato);
  if (duvida.length) alertas.push(`Contrato(s) ${duvida.join(', ')}: sem a data do contrato na leitura. Conferir no HISCON se é anterior a 17/04/2023 (aí o documento não está no Meu INSS).`);

  // Margem: retenção de portabilidade e bancos disputando a mesma margem na mesma época.
  for (const ev of e.contexto?.eventosMargem || []) {
    alertas.push(`${ev.tipo === 'retencao_portabilidade' ? 'Retenção de portabilidade' : 'Disputa de margem'}${ev.data ? ` em ${ev.data}` : ''}${ev.bancos?.length ? ` (${ev.bancos.join(' × ')})` : ''}${ev.fonte ? `, em "${ev.fonte}"` : ''}: ${ev.texto}. Relatar à Dra.: mostra bancos brigando pela margem do benefício na época dos contratos.`);
  }
  for (const l of linhas) {
    if (!l.ini) continue;
    for (const o of e.contexto?.outrosContratos || []) {
      const oi = comp(o.inicio_desconto);
      if (!oi || !o.banco || mesmoBanco(o.banco, l.c.banco) || ehCartao(o.tipo) !== ehCartao(l.c.tipo) || Math.abs(difMeses(oi, l.ini)) > 1) continue;
      alertas.push(`Disputa pela mesma margem: o contrato ${l.nome} (${l.c.banco || 'banco?'}) começou a descontar em ${mesBr(l.ini)} e o ${nomeDoContrato(o)} (${o.banco}) em ${mesBr(oi)}. Dois bancos averbando ${ehCartao(l.c.tipo) ? 'cartão' : 'empréstimo'} no benefício na mesma época: relatar à Dra. (portabilidade ou refinanciamento disputado, ou contratação em série).`);
    }
  }

  // Pedidos: SÓ estes, nesta ordem (Dra. Letícia, 11/12/2026). Nada de pedido subsidiário que
  // admita a validade do contrato (revisão de juros, compensação) nem "ainda que se considerasse…".
  // Taxa acima da média, portabilidade com refinanciamento e seguro embutido são argumento direto.
  if (contratos.length) {
    pedidos.push('Gratuidade da justiça.');
    if (suspender.length) pedidos.push(`Tutela de urgência: suspender em 5 dias, sob multa diária, os descontos ainda ativos no benefício (${suspender.join('; ')}) e proibir o Réu de fazer novos descontos ou averbações referentes a eles.`);
    pedidos.push('Citação do Réu.');
    pedidos.push(`Inversão do ônus da prova (art. 6º, VIII, do CDC), com a apresentação pelo Réu do contrato assinado, dos registros da biometria e da assinatura eletrônica, do dossiê de cada contratação e dos comprovantes de crédito (TED) e de utilização dos valores${indisponiveis.length ? `, em especial dos contratos ${indisponiveis.join(', ')}, anteriores a 17/04/2023, que o Meu INSS não fornece e cuja existência está provada pelo extrato de empréstimos do INSS (HISCON)` : ''}.`);
    if (declarar.length) pedidos.push(`Declaração de inexistência de relação jurídica, perante o Réu, quanto a: ${declarar.join('; ')}, com o cancelamento dos descontos e das averbações.`);
    if (restituir.length) pedidos.push(`Restituição em dobro (art. 42, parágrafo único, do CDC) dos descontos dos últimos 5 anos — ${restituir.join('; ')} —${suspender.length ? ' e dos que forem descontados no curso do processo,' : ''} com correção e juros.`);
    if (e.danoMoral) pedidos.push(`Dano moral de ${brl(e.danoMoral)}.`);
    pedidos.push('Condenação em custas e honorários em caso de recurso.');
  }
  for (const j of e.juros || []) {
    if (j.razao >= 1.5) alertas.push(`Contrato ${j.contrato || 's/nº'}: taxa de ${j.taxaContratadaMensal}% a.m., ${String(j.razao).replace('.', ',')} vezes a média do Bacen (${j.taxaMediaMensal}% a.m.). Use como argumento de prática abusiva; NÃO peça revisão (regra da Dra.: nada que admita a validade do contrato).`);
  }

  const semRestituicao = contratos.length > 0 && contratos.every((a) => a.prescricao === 'total');
  if (semRestituicao) alertas.unshift(`ATENÇÃO: todos os contratos desta ação terminaram antes de ${mesBr(corte)}. Não há desconto dos últimos 5 anos para restituir: decidir com a Dra. se a ação segue.`);
  return { corte, mesBase, contratos, cadeias, pedidos, alertas, semRestituicao };
}
