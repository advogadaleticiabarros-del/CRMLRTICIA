/**
 * Regras da reforma tributária (CBS/IBS) para os recebimentos do escritório.
 * Puro: sem banco, sem relógio. Pesquisa: docs/pesquisas/2026-12-17-reforma-tributaria-advocacia.md
 *
 * Decisão da Dra. (17/12/2026): dois "bolsos" a partir de 2027.
 *  - Pessoa física com CNPJ técnico (contribuinte da CBS/IBS, LC 214 art. 21);
 *  - Sociedade individual de advocacia (CNPJ próprio).
 * Dativo, RPV/alvará/precatório e sucumbência saem no CPF dela -> pessoa física.
 * O que é contratado depois que a sociedade existe -> sociedade.
 * Toda escolha automática pode ser corrigida na tela (tabela fiscal_classificacao).
 */

export type Regime = 'pf_regular' | 'simples_das' | 'simples_regular' | 'presumido' | 'nao_contribuinte';
export type Natureza =
  | 'contratual' | 'exito' | 'sucumbencia' | 'dativo' | 'correspondente'
  | 'entrada_parceria' | 'acordo' | 'reembolso';
export type Incidencia = 'sim' | 'nao' | 'controverso' | 'no_das' | 'teste';

export interface Emitente {
  id: number;
  tipo: 'pf' | 'sociedade';
  nome: string;
  documento?: string | null;
  regime: Regime;
  reducao30: boolean;
  /** Data em que passa a receber (sociedade: abertura do CNPJ). Sem data = ainda não existe. */
  inicio?: string | null;
  ativo?: boolean;
}

export interface ItemRecebimento {
  fonte: string;            // lancamento | parcela | contrato | dativo | dativo_caso | correspondente | exito
  id: number;
  descricao?: string | null;
  valor: number;
  vencimento?: string | Date | null;
  recebido?: boolean;
  pago_em?: string | Date | null;
  parceiro?: number;        // parte da parceira (A Receber)
  parceiroNome?: string | null;
}

export interface Aliquotas { ano: number; cbs: number; ibs: number; teste: boolean; estimativa: boolean; fonte: string }

export const NATUREZA_PT: Record<Natureza, string> = {
  contratual: 'Honorário contratual', exito: 'Honorário de êxito', sucumbencia: 'Sucumbência',
  dativo: 'Dativo (pago pelo Estado)', correspondente: 'Correspondente', entrada_parceria: 'Entrada de parceria',
  acordo: 'Honorário de acordo', reembolso: 'Reembolso de despesa (não é honorário)',
};
export const REGIME_PT: Record<Regime, string> = {
  pf_regular: 'Pessoa física contribuinte (CNPJ técnico)',
  simples_das: 'Simples Nacional — CBS/IBS dentro do DAS',
  simples_regular: 'Simples Nacional — CBS/IBS por fora (regime regular)',
  presumido: 'Lucro presumido (regime regular)',
  nao_contribuinte: 'Não contribuinte (nanoempreendedor)',
};

/** Percentuais (ex.: 10.4 = 10,4%). Fontes na pesquisa. */
const TABELA: Record<number, Omit<Aliquotas, 'ano'>> = {
  2026: { cbs: 0.9, ibs: 0.1, teste: true, estimativa: false, fonte: 'LC 214/2025 — ano de teste, compensável com PIS/Cofins' },
  2027: { cbs: 10.4, ibs: 0.1, teste: false, estimativa: false, fonte: 'Res. Senado 61/2026: referência 10,5%, cobrada 10,4%; IBS 0,1%' },
  2028: { cbs: 10.4, ibs: 0.1, teste: false, estimativa: false, fonte: 'Res. Senado 61/2026 (CBS 2027–2028 menos 0,1 p.p.); IBS 0,1%' },
};

/** Alíquotas do ano. `extra` são as trocas feitas pelo administrador (norma nova). */
export function aliquotasDoAno(ano: number, extra: Record<string, Partial<Omit<Aliquotas, 'ano'>>> = {}): Aliquotas {
  const ajuste = extra[String(ano)];
  let base: Omit<Aliquotas, 'ano'>;
  if (ano < 2026) base = { cbs: 0, ibs: 0, teste: false, estimativa: false, fonte: 'Antes da reforma' };
  else if (TABELA[ano]) base = TABELA[ano];
  else base = { cbs: 10.5, ibs: 0.1, teste: false, estimativa: true, fonte: 'Estimativa: alíquotas de 2029 em diante ainda não fixadas (IBS sobe até 2033)' };
  return { ano, ...base, ...(ajuste || {}), estimativa: ajuste ? false : base.estimativa };
}

export function dia(v: unknown): string | null {
  if (!v) return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  const s = String(v);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
}

/** Natureza pelo que o CRM já sabe da origem e da descrição. */
export function naturezaDoItem(i: ItemRecebimento): Natureza {
  if (i.fonte === 'dativo' || i.fonte === 'dativo_caso') return 'dativo';
  if (i.fonte === 'correspondente') return 'correspondente';
  const d = String(i.descricao || '').toLowerCase();
  if (/reembols|custas|despesa processual|ressarc/.test(d)) return 'reembolso';
  if (/sucumb/.test(d)) return 'sucumbencia';
  if (i.fonte === 'exito') return /acordo/.test(d) ? 'acordo' : 'exito';
  if (/^entrada parceria/.test(d)) return 'entrada_parceria';
  if (/êxito|exito|rpv|alvar|precat/.test(d)) return 'exito';
  if (/acordo/.test(d)) return 'acordo';
  return 'contratual';
}

/**
 * Quando nasce o imposto (LC 214, art. 10). Administração pública (dativo):
 * no pagamento (§2). Demais: o primeiro entre a exigibilidade (vencimento) e o
 * pagamento (§3, redação da LC 227/2026). Sem data nenhuma: null.
 */
export function fatoGerador(i: ItemRecebimento, natureza: Natureza): string | null {
  const pago = i.recebido ? dia(i.pago_em) : null;
  if (natureza === 'dativo') return pago;
  const venc = dia(i.vencimento);
  if (pago && venc) return pago < venc ? pago : venc;
  return pago || venc;
}

/** Dinheiro que sai no CPF da Dra. (nomeação pessoal, RPV/alvará, sucumbência). */
const SEMPRE_PF: Natureza[] = ['dativo', 'sucumbencia'];

export function emitentePadrao(i: ItemRecebimento, natureza: Natureza, emitentes: Emitente[], data: string | null): Emitente | null {
  const pf = emitentes.find((e) => e.tipo === 'pf' && e.ativo !== false) || null;
  const soc = emitentes.find((e) => e.tipo === 'sociedade' && e.ativo !== false && dia(e.inicio)) || null;
  if (SEMPRE_PF.includes(natureza) || i.fonte === 'exito') return pf || soc;
  if (soc && data && data >= (dia(soc.inicio) as string)) return soc;
  return pf || soc;
}

export interface Tributos {
  base: number; cbs: number; ibs: number; total: number;
  incide: Incidencia; aliquotas: Aliquotas; reducao30: boolean; observacao: string;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function calcularTributos(
  args: { valor: number; natureza: Natureza; emitente: Emitente | null; data: string | null; parceiro?: number },
  extra: Record<string, Partial<Omit<Aliquotas, 'ano'>>> = {},
): Tributos {
  const ano = Number((args.data || '').slice(0, 4)) || 0;
  const aliq = aliquotasDoAno(ano, extra);
  const base = r2(Number(args.valor) || 0);
  const red = !!args.emitente?.reducao30;
  const fator = red ? 0.7 : 1;
  const cbs = r2(base * aliq.cbs * fator / 100);
  const ibs = r2(base * aliq.ibs * fator / 100);
  const obsParc = args.parceiro && args.parceiro > 0
    ? ` A base é o total recebido; R$ ${args.parceiro.toFixed(2)} são da parceira — se ela emitir nota própria da parte dela, a base cai.` : '';
  const zero = (incide: Incidencia, observacao: string): Tributos =>
    ({ base, cbs: 0, ibs: 0, total: 0, incide, aliquotas: aliq, reducao30: red, observacao });

  if (args.natureza === 'reembolso') return zero('nao', 'Reembolso de despesa do cliente não é honorário: fica fora da base.');
  if (!args.data) return zero('nao', 'Sem data: o imposto nasce no pagamento (dativo) ou no vencimento.');
  if (ano < 2026) return zero('nao', 'Antes da reforma.');
  if (!args.emitente) return zero('nao', 'Sem emitente cadastrado: preencha o perfil fiscal.');
  if (args.emitente.regime === 'nao_contribuinte') return zero('nao', 'Nanoempreendedor: não é contribuinte (LC 214, art. 26, IV).');
  if (args.emitente.regime === 'simples_das') return zero('no_das', 'Simples Nacional: CBS/IBS são pagos dentro do DAS.' + obsParc);
  const calc = { base, cbs, ibs, total: r2(cbs + ibs), aliquotas: aliq, reducao30: red };
  if (aliq.teste) return { ...calc, incide: 'teste', total: 0, observacao: '2026 é ano de teste: o valor sai na nota, mas é compensado com PIS/Cofins.' };
  if (args.natureza === 'sucumbencia') {
    return { ...calc, incide: 'controverso', observacao: 'Sucumbência: a lei não trata expressamente; a OAB defende que não incide. Guardar à parte até o contador decidir.' + obsParc };
  }
  return { ...calc, incide: 'sim', observacao: (red ? 'Com o desconto de 30% (LC 214, art. 127, II).' : 'Sem o desconto de 30%.') + (aliq.estimativa ? ' Alíquota estimada.' : '') + obsParc };
}

export interface Classificacao {
  emitente_id?: number | null; natureza?: Natureza | null; nfse_numero?: string | null;
}
export interface ItemFiscal extends ItemRecebimento {
  natureza: Natureza; natureza_auto: boolean;
  emitente: Emitente | null; emitente_auto: boolean;
  fato_gerador: string | null; nfse_numero: string | null; tributos: Tributos;
}

/** Junta a regra automática com a correção manual (se houver). */
export function classificar(
  i: ItemRecebimento, emitentes: Emitente[], manual: Classificacao | null,
  extra: Record<string, Partial<Omit<Aliquotas, 'ano'>>> = {},
): ItemFiscal {
  const natAuto = naturezaDoItem(i);
  const natureza = (manual?.natureza as Natureza) || natAuto;
  const data = fatoGerador(i, natureza);
  const manualEm = manual?.emitente_id ? emitentes.find((e) => e.id === Number(manual.emitente_id)) || null : null;
  const emitente = manualEm || emitentePadrao(i, natureza, emitentes, data);
  return {
    ...i, natureza, natureza_auto: !manual?.natureza, emitente, emitente_auto: !manualEm,
    fato_gerador: data, nfse_numero: manual?.nfse_numero || null,
    tributos: calcularTributos({ valor: i.valor, natureza, emitente, data, parceiro: i.parceiro }, extra),
  };
}

export interface DespesaCredito { id: number; valor: number; data: string | null; emitente_id: number | null }

export interface ResumoEmitente {
  emitente: Emitente; recebido: number; base: number; cbs: number; ibs: number; reservar: number;
  sucumbencia_controversa: number; no_das: number; teste: number; credito_estimado: number;
  sem_nfse: number; alerta_lucros: boolean;
}

/** Resumo do mês (AAAA-MM) por emitente: só o que tem fato gerador no mês. */
export function resumirMes(
  itens: ItemFiscal[], mes: string, emitentes: Emitente[], despesas: DespesaCredito[] = [],
  extra: Record<string, Partial<Omit<Aliquotas, 'ano'>>> = {},
): { mes: string; aliquotas: Aliquotas; emitentes: ResumoEmitente[]; total_reservar: number; total_controverso: number; sem_nfse: number } {
  const aliq = aliquotasDoAno(Number(mes.slice(0, 4)), extra);
  const doMes = itens.filter((x) => (x.fato_gerador || '').startsWith(mes));
  const out: ResumoEmitente[] = emitentes.filter((e) => e.ativo !== false).map((e) => {
    const meus = doMes.filter((x) => x.emitente?.id === e.id);
    const soma = (f: (x: ItemFiscal) => number) => r2(meus.reduce((s, x) => s + f(x), 0));
    const sim = meus.filter((x) => x.tributos.incide === 'sim');
    const regular = e.regime === 'pf_regular' || e.regime === 'simples_regular' || e.regime === 'presumido';
    const cred = regular
      ? r2(despesas.filter((d) => d.emitente_id === e.id && (d.data || '').startsWith(mes))
        .reduce((s, d) => s + d.valor * (aliq.teste ? 0 : (aliq.cbs + aliq.ibs)) / 100, 0))
      : 0;
    const bruto = r2(sim.reduce((s, x) => s + x.tributos.total, 0));
    const recebido = soma((x) => (x.recebido ? x.valor : 0));
    return {
      emitente: e,
      recebido,
      base: r2(sim.reduce((s, x) => s + x.tributos.base, 0)),
      cbs: r2(sim.reduce((s, x) => s + x.tributos.cbs, 0)),
      ibs: r2(sim.reduce((s, x) => s + x.tributos.ibs, 0)),
      reservar: r2(Math.max(0, bruto - cred)),
      sucumbencia_controversa: soma((x) => (x.tributos.incide === 'controverso' ? x.tributos.total : 0)),
      no_das: soma((x) => (x.tributos.incide === 'no_das' ? x.tributos.base : 0)),
      teste: soma((x) => (x.tributos.incide === 'teste' ? r2(x.tributos.cbs + x.tributos.ibs) : 0)),
      credito_estimado: cred,
      sem_nfse: meus.filter((x) => x.recebido && !x.nfse_numero && x.natureza !== 'reembolso' && e.regime !== 'nao_contribuinte').length,
      // Lei 15.270/2025: lucro acima de R$ 50 mil/mês ao mesmo sócio tem 10% retido.
      alerta_lucros: e.tipo === 'sociedade' && recebido > 50000,
    };
  });
  return {
    mes, aliquotas: aliq, emitentes: out,
    total_reservar: r2(out.reduce((s, e) => s + e.reservar, 0)),
    total_controverso: r2(out.reduce((s, e) => s + e.sucumbencia_controversa, 0)),
    sem_nfse: out.reduce((s, e) => s + e.sem_nfse, 0),
  };
}

export interface EventoFiscal { data: string; titulo: string; detalhe: string }

/** Prazos fiscais conhecidos a partir de `hoje`, mais o fechamento mensal. */
export function calendarioFiscal(hoje: string, emitentes: Emitente[], meses = 3): EventoFiscal[] {
  const ev: EventoFiscal[] = [
    { data: '2026-12-20', titulo: 'Último dia para cancelar a opção do Simples / regime regular de CBS-IBS (1º semestre de 2027)', detalhe: 'Comitê Gestor do IBS: cancelamento de 03/11 a 20/12/2026.' },
    { data: '2027-01-01', titulo: 'CBS cobrada (10,4%) e CNPJ técnico obrigatório para a pessoa física contribuinte', detalhe: 'Pedido pelo app "CNPJ Pessoa Física" no Portal de Serviços da Receita (gov.br prata/ouro).' },
  ];
  const soc = emitentes.find((e) => e.tipo === 'sociedade' && dia(e.inicio));
  if (soc) {
    const ini = new Date(dia(soc.inicio) + 'T12:00:00Z');
    ini.setUTCDate(ini.getUTCDate() + 60);
    ev.push({ data: ini.toISOString().slice(0, 10), titulo: 'Limite para a sociedade nova optar pelo Simples Nacional', detalhe: 'Até 30 dias da última inscrição (municipal), sem passar de 60 dias da abertura do CNPJ (Res. CGSN 140/2018, art. 6º). Decidir com o contador: CBS/IBS no DAS ou por fora.' });
  }
  const [y, m] = hoje.slice(0, 7).split('-').map(Number);
  for (let k = 0; k <= meses; k++) {
    const d = new Date(Date.UTC(y, m - 1 + k, 1));
    const ref = new Date(Date.UTC(y, m - 2 + k, 1));
    if (d.getUTCFullYear() < 2027 || (d.getUTCFullYear() === 2027 && d.getUTCMonth() === 0)) continue;
    const refTxt = `${String(ref.getUTCMonth() + 1).padStart(2, '0')}/${ref.getUTCFullYear()}`;
    ev.push({ data: d.toISOString().slice(0, 10), titulo: `Fechar CBS/IBS de ${refTxt}`, detalhe: 'Apuração mensal (LC 214, art. 43). Enviar o relatório ao contador; o vencimento é fixado em regulamento.' });
  }
  return ev.filter((e) => e.data >= hoje).sort((a, b) => a.data.localeCompare(b.data));
}

/** Linha do relatório do contador (CSV com ;). */
export function linhaContador(x: ItemFiscal): string[] {
  const f = (n: number) => n.toFixed(2).replace('.', ',');
  return [
    x.fato_gerador || '', x.emitente?.nome || '', x.emitente ? REGIME_PT[x.emitente.regime] : '',
    NATUREZA_PT[x.natureza], x.fonte, String(x.id), String(x.descricao || '').replace(/[;\n]/g, ' '),
    f(x.valor), x.recebido ? 'sim' : 'não', x.nfse_numero || '', x.tributos.incide,
    f(x.tributos.cbs), f(x.tributos.ibs), f(x.tributos.total),
  ];
}
export const CABECALHO_CONTADOR = ['fato_gerador', 'emitente', 'regime', 'natureza', 'origem', 'id', 'descricao', 'valor', 'recebido', 'nfse', 'incidencia', 'cbs', 'ibs', 'total'];
