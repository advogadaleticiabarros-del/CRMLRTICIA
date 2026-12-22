/**
 * Cálculos da petição inicial feitos em código (a IA só redige com eles).
 * - Repetição do indébito em dobro (art. 42, parágrafo único, do CDC). Desde o Tema 929
 *   do STJ (Corte Especial, 15/09/2026, sem modulação) TODO desconto indevido volta em
 *   dobro; a modulação antiga (EAREsp 600.663/RS: simples até 03/2021) caiu.
 * - Juros: parcela recalculada pela tabela Price com a taxa média de mercado.
 * - Valor da causa: soma do que foi calculado; o dano moral só entra se informado.
 * Aqui os valores são nominais; a correção monetária e os juros de mora entram
 * na planilha do Calculista (planilhaCalculos.ts), que atualiza o valor da causa.
 */

import type { PlanilhaAtualizada } from './planilhaCalculos';
import { analisarContratos, corteDaPrescricao, type AnaliseContratos, type ContaBancaria, type ContextoAnalise } from './analiseContratos';
import { plural } from '../utils/plural';

export interface Desconto { competencia: string; valor: number; contrato?: string | null; fonte?: string | null }

export interface ContratoCalculo {
  numero?: string | null; tipo?: string | null;
  valor_liberado?: number | null; parcela?: number | null; n_parcelas?: number | null; parcelas_pagas?: number | null;
  taxa_mensal?: number | null; taxa_media_mercado?: number | null;
  /** "aaaa-mm": 1º e último mês de desconto no benefício (extrato do INSS). */
  inicio_desconto?: string | null; fim_desconto?: string | null;
  /** Para a análise crítica (analiseContratos.ts). */
  banco?: string | null; data?: string | null; situacao?: string | null;
  origem?: string | null; motivo_exclusao?: string | null; contrato_origem?: string | null;
  conta_credito?: ContaBancaria | null;
}

export interface EntradaCalculo {
  contratos: ContratoCalculo[];
  descontos: Desconto[];
  danoMoral?: number | null;
  hoje?: Date;
  /** Descontos já apurados pelo Calculista na leitura (contabilista.ts): não estima de novo. */
  jaApurados?: boolean;
  /** Banco pagador do benefício, outros contratos do cliente e eventos de margem, para a análise crítica. */
  contexto?: ContextoAnalise;
}

const somarMeses = (c: string, n: number) => {
  const t = Number(c.slice(0, 4)) * 12 + Number(c.slice(5, 7)) - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};

/**
 * Contrato com parcela e mês de início, mas sem os descontos mês a mês: monta
 * os meses (até o fim informado, o nº de parcelas ou o mês atual, o que vier antes).
 */
export function estimarDescontos(contratos: ContratoCalculo[], lidos: Desconto[], hoje: Date): { descontos: Desconto[]; estimados: string[] } {
  const comLidos = new Set(lidos.map((d) => String(d.contrato || '').trim()).filter(Boolean));
  const mesAtual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
  const descontos: Desconto[] = []; const estimados: string[] = [];
  for (const c of contratos) {
    const num = String(c.numero || '').trim();
    if (!c.parcela || !c.inicio_desconto || !/^\d{4}-\d{2}$/.test(c.inicio_desconto) || (num && comLidos.has(num))) continue;
    const fins = [mesAtual];
    if (c.fim_desconto && /^\d{4}-\d{2}$/.test(c.fim_desconto)) fins.push(c.fim_desconto);
    if (c.n_parcelas) fins.push(somarMeses(c.inicio_desconto, c.n_parcelas - 1));
    const fim = fins.sort()[0];
    for (let m = c.inicio_desconto; m <= fim; m = somarMeses(m, 1)) descontos.push({ competencia: m, valor: c.parcela, contrato: num || c.tipo || 'sem número', fonte: 'estimado pelo contrato' });
    estimados.push(num || c.tipo || 'sem número');
  }
  return { descontos, estimados };
}

/**
 * Última competência devolvida de forma simples; null = tudo em dobro. Era '2021-03'
 * (modulação do EAREsp 600.663/RS); o Tema 929 do STJ (15/09/2026) afastou a modulação.
 * Ver docs/manual/17-decision-log.md.
 */
export const MARCO_DOBRO = null as string | null;

/**
 * Dano moral padrão do escritório (Jessica, 31/10/2026: "10.000,00 para todas as peças desse
 * mesmo perfil"): descontos de banco no benefício do INSS, empréstimo consignado ou cartão
 * consignado (RMC/RCC). Outras teses ficam sem valor ([valor do dano moral]).
 */
export const DANO_MORAL_PADRAO = 10000;
const FAMILIAS_COM_DANO_PADRAO = new Set(['emprestimo_consignado', 'cartao_consignado']);
export function danoMoralPadrao(familias: Array<string | null | undefined>): number | null {
  return familias.some((f) => f && FAMILIAS_COM_DANO_PADRAO.has(f)) ? DANO_MORAL_PADRAO : null;
}

/** Devolução do desconto daquele mês: simples ou em dobro. */
export const regraDevolucao = (competencia: string): 'simples' | 'dobro' => (MARCO_DOBRO && competencia <= MARCO_DOBRO ? 'simples' : 'dobro');

export const r2 = (n: number) => (n < 0 ? -1 : 1) * Math.round(Number((Math.abs(n) * 100).toFixed(6))) / 100;

export function brl(n: number): string {
  const neg = n < 0;
  const [int, dec] = Math.abs(r2(n)).toFixed(2).split('.');
  return `${neg ? '-' : ''}R$ ${int.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${dec}`;
}

export const mesBr = (c: string) => `${c.slice(5, 7)}/${c.slice(0, 4)}`;

/** Parcela fixa (tabela Price). i em fração ao mês (2% = 0.02). */
export function parcelaPrice(pv: number, i: number, n: number): number {
  if (!n) return 0;
  if (!i) return r2(pv / n);
  return r2((pv * i) / (1 - Math.pow(1 + i, -n)));
}

export interface IndebitoContrato {
  contrato: string; meses: number; periodo: string; descontado: number;
  simples: { meses: number; valor: number };
  dobro: { meses: number; pago: number; restituir: number };
  restituir: number;
}

export interface Indebito {
  porContrato: IndebitoContrato[];
  total: { descontado: number; restituirSimples: number; restituirDobro: number; restituir: number };
  repetidosIgnorados: number;
}

/**
 * Descontos válidos, um por contrato e mês: o mesmo desconto lido em mais de um
 * documento conta uma vez só. É a base do indébito e da planilha de cálculos.
 */
export function descontosUnicos(descontos: Desconto[]): { descontos: Desconto[]; repetidos: number } {
  const vistos = new Set<string>();
  const out: Desconto[] = [];
  let repetidos = 0;
  for (const d of descontos) {
    if (!/^\d{4}-\d{2}$/.test(d.competencia) || !(d.valor > 0)) continue;
    const contrato = String(d.contrato || 'sem número').trim() || 'sem número';
    const chave = `${contrato}|${d.competencia}`;
    if (vistos.has(chave)) { repetidos++; continue; }
    vistos.add(chave);
    out.push({ ...d, contrato });
  }
  return { descontos: out, repetidos };
}

export function calcularIndebito(descontos: Desconto[]): Indebito {
  const unicos = descontosUnicos(descontos);
  const grupos = new Map<string, Desconto[]>();
  for (const d of unicos.descontos) {
    const contrato = d.contrato as string;
    if (!grupos.has(contrato)) grupos.set(contrato, []);
    grupos.get(contrato)!.push(d);
  }
  const porContrato: IndebitoContrato[] = [];
  for (const [contrato, lista] of grupos) {
    lista.sort((a, b) => a.competencia.localeCompare(b.competencia));
    const simples = lista.filter((d) => regraDevolucao(d.competencia) === 'simples');
    const dobro = lista.filter((d) => regraDevolucao(d.competencia) === 'dobro');
    const soma = (l: Desconto[]) => r2(l.reduce((s, d) => s + d.valor, 0));
    const vSimples = soma(simples), vDobro = soma(dobro);
    porContrato.push({
      contrato, meses: lista.length,
      periodo: `${mesBr(lista[0].competencia)} a ${mesBr(lista[lista.length - 1].competencia)}`,
      descontado: r2(vSimples + vDobro),
      simples: { meses: simples.length, valor: vSimples },
      dobro: { meses: dobro.length, pago: vDobro, restituir: r2(vDobro * 2) },
      restituir: r2(vSimples + vDobro * 2),
    });
  }
  const tot = (f: (c: IndebitoContrato) => number) => r2(porContrato.reduce((s, c) => s + f(c), 0));
  return {
    porContrato,
    total: { descontado: tot((c) => c.descontado), restituirSimples: tot((c) => c.simples.valor), restituirDobro: tot((c) => c.dobro.restituir), restituir: tot((c) => c.restituir) },
    repetidosIgnorados: unicos.repetidos,
  };
}

export interface ComparacaoJuros {
  contrato?: string; taxaContratadaMensal: number; taxaMediaMensal: number; razao: number;
  parcelaContratada: number; parcelaRecalculada: number; diferencaPorParcela: number;
  parcelasPagas: number; pagoAMais: number; nParcelas: number;
}

export function compararJuros(e: {
  valorLiberado: number; nParcelas: number; taxaContratadaMensal: number; taxaMediaMensal: number;
  parcelaContratada?: number | null; parcelasPagas?: number | null; contrato?: string;
}): ComparacaoJuros {
  const parcelaContratada = e.parcelaContratada || parcelaPrice(e.valorLiberado, e.taxaContratadaMensal / 100, e.nParcelas);
  const parcelaRecalculada = parcelaPrice(e.valorLiberado, e.taxaMediaMensal / 100, e.nParcelas);
  const diferencaPorParcela = r2(Math.max(0, parcelaContratada - parcelaRecalculada));
  const parcelasPagas = Math.max(0, Math.min(e.parcelasPagas ?? 0, e.nParcelas));
  return {
    contrato: e.contrato, taxaContratadaMensal: e.taxaContratadaMensal, taxaMediaMensal: e.taxaMediaMensal,
    razao: r2(e.taxaContratadaMensal / e.taxaMediaMensal), parcelaContratada, parcelaRecalculada, diferencaPorParcela,
    parcelasPagas, pagoAMais: r2(diferencaPorParcela * parcelasPagas), nParcelas: e.nParcelas,
  };
}

export interface CalculoPeca {
  indebito: Indebito;
  juros: ComparacaoJuros[];
  /** restituicao: o total atualizado da planilha quando houver; sem ela, o nominal. */
  valorDaCausa: { restituicao: number; jurosPagosAMais: number; danoMoral: number | null; total: number };
  avisos: string[];
  /** Descontos do indébito, sem repetição (inclui os estimados pelo contrato). */
  descontos: Desconto[];
  /** Planilha com correção e juros (Calculista, planilhaCalculos.ts); null enquanto não atualizada. */
  atualizacao?: PlanilhaAtualizada | null;
  /** Descontos com mais de 5 anos, fora do cálculo (art. 27 do CDC; regra da Jessica, 11/12/2026). */
  prescricao?: Prescritos;
  /** Análise crítica: situação, cadeias de refinanciamento, pedidos e alertas (analiseContratos.ts). */
  analise?: AnaliseContratos;
}

export interface Prescritos {
  /** 1º mês que ainda entra no cálculo ("aaaa-mm"). */
  corte: string; meses: number; descontado: number;
  porContrato: Array<{ contrato: string; meses: number; periodo: string; descontado: number }>;
}

/** Parcelas pagas que caem nos últimos 5 anos: as anteriores ao corte estão prescritas. */
export function parcelasNaJanela(c: ContratoCalculo, corte: string, hoje: Date): number | null {
  if (!c.parcelas_pagas) return c.parcelas_pagas ?? null;
  if (!c.inicio_desconto || !/^\d{4}-\d{2}$/.test(c.inicio_desconto)) return null;
  const ultimoFechado = somarMeses(`${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`, -1);
  const ultimaPaga = [somarMeses(c.inicio_desconto, c.parcelas_pagas - 1), ultimoFechado].sort()[0];
  const ini = c.inicio_desconto > corte ? c.inicio_desconto : corte;
  if (ultimaPaga < ini) return 0;
  const t = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));
  return t(ultimaPaga) - t(ini) + 1;
}

export function calcularPeca(e: EntradaCalculo): CalculoPeca {
  const avisos: string[] = [];
  const hoje = e.hoje || new Date();
  const est = e.jaApurados ? { descontos: [] as Desconto[], estimados: [] as string[] } : estimarDescontos(e.contratos || [], e.descontos || [], hoje);
  for (const n of est.estimados) avisos.push(`Contrato ${n}: descontos mês a mês estimados pela parcela e pelo período do contrato — conferir com o extrato do benefício.`);
  const todos = [...(e.descontos || []), ...est.descontos];
  // Prescrição quinquenal (art. 27 do CDC): só os últimos 60 meses entram, mesmo com o contrato ativo.
  const corte = corteDaPrescricao(hoje);
  const indebito = calcularIndebito(todos.filter((d) => d.competencia >= corte));
  if (indebito.repetidosIgnorados) avisos.push(`${indebito.repetidosIgnorados} ${plural(indebito.repetidosIgnorados, 'desconto(s)', { semNumero: true })} apareceram em mais de um documento e foram contados uma vez só.`);
  const unicos = descontosUnicos(todos).descontos;
  const antigos = calcularIndebito(unicos.filter((d) => d.competencia < corte));
  const prescricao: Prescritos = {
    corte, meses: antigos.porContrato.reduce((s, c) => s + c.meses, 0), descontado: antigos.total.descontado,
    porContrato: antigos.porContrato.map((c) => ({ contrato: c.contrato, meses: c.meses, periodo: c.periodo, descontado: c.descontado })),
  };
  if (prescricao.meses) avisos.push(`${prescricao.meses} ${plural(prescricao.meses, 'desconto(s)', { semNumero: true })} anteriores a ${mesBr(corte)} (${brl(prescricao.descontado)}) ficaram fora do cálculo: mais de 5 anos, prescritos (art. 27 do CDC).`);
  const juros: ComparacaoJuros[] = [];
  for (const c of e.contratos || []) {
    if (!c.taxa_mensal) continue;
    const nome = c.numero || c.tipo || 'sem número';
    if (!c.taxa_media_mercado) { avisos.push(`Contrato ${nome}: tem taxa de ${c.taxa_mensal}% a.m., mas falta a taxa média do Bacen da data do contrato para comparar.`); continue; }
    if (!c.valor_liberado || !c.n_parcelas) { avisos.push(`Contrato ${nome}: falta o valor liberado ou o número de parcelas para recalcular os juros.`); continue; }
    const pagas = parcelasNaJanela(c, corte, hoje);
    if (pagas == null && c.parcelas_pagas) avisos.push(`Contrato ${nome}: sem o início do desconto, não deu para tirar as parcelas com mais de 5 anos do pago a mais nos juros — conferir.`);
    juros.push(compararJuros({ contrato: nome, valorLiberado: c.valor_liberado, nParcelas: c.n_parcelas, taxaContratadaMensal: c.taxa_mensal, taxaMediaMensal: c.taxa_media_mercado, parcelaContratada: c.parcela, parcelasPagas: pagas ?? c.parcelas_pagas }));
    if (!c.parcelas_pagas) avisos.push(`Contrato ${nome}: sem o número de parcelas já pagas; o valor pago a mais ficou zerado.`);
  }
  // Revisão de juros não é pedida (Dra. Letícia, 11/12/2026: nada que admita a validade do contrato):
  // a comparação com a taxa média fica só como argumento e não entra no valor da causa.
  const jurosPagosAMais = 0;
  const danoMoral = e.danoMoral ?? null;
  if (danoMoral == null) avisos.push('Dano moral sem valor definido: a peça deixa [valor do dano moral] e o valor da causa precisa somá-lo.');
  const analise = analisarContratos({ contratos: e.contratos || [], descontos: unicos, hoje, juros, danoMoral, contexto: e.contexto });
  return {
    indebito, juros,
    valorDaCausa: { restituicao: indebito.total.restituir, jurosPagosAMais, danoMoral, total: r2(indebito.total.restituir + jurosPagosAMais + (danoMoral || 0)) },
    avisos: [...avisos, ...analise.alertas],
    descontos: unicos.filter((d) => d.competencia >= corte),
    prescricao, analise,
  };
}
