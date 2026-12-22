/**
 * Gráficos de gestão (22/12/2026, pedido da Jessica). Só monta para desenhar o que
 * outros serviços já calculam:
 *  - caixa: sai de getMonthlyCashflow, a regra única auditada em 12/12/2026. O
 *    "Fluxo mensal" antigo lia só financial_records e mostrava o caixa pela metade;
 *  - dias por etapa da peça: sai do registro "Movido na esteira: A → B";
 *  - tempo do dativo: sai das datas do fluxo de pagamento.
 * Regras puras exportadas (testadas); `*DoBanco()` só lê o banco.
 */
export interface CaixaBase {
  meses: { mes: string; entrada_previsto: number; entrada_realizado: number; saida_previsto: number; saida_realizado: number }[];
  /** realizado por mês, com a chave "entrada:categoria" ou "saida:categoria" */
  porMes: Record<string, Record<string, number>>;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Frente de trabalho de cada entrada. lanc_receita = parceria, acordos e avulsos. */
function frente(categoria: string): 'clientes' | 'parceria' | 'dativo' | 'correspondente' {
  if (categoria === 'dativo' || categoria === 'correspondente') return categoria;
  return categoria === 'lanc_receita' ? 'parceria' : 'clientes';
}

export function montarCaixa(cx: CaixaBase, mesAtual: string) {
  const ate = cx.meses.filter((m) => m.mes <= mesAtual);
  const fluxo = ate.map((m) => ({ mes: m.mes, entrou: r2(m.entrada_realizado), saiu: r2(m.saida_realizado), sobrou: r2(m.entrada_realizado - m.saida_realizado) }));
  const gastos: Record<string, number> = {};
  const origem = ate.map((m) => {
    const o = { mes: m.mes, clientes: 0, parceria: 0, dativo: 0, correspondente: 0 };
    for (const [chave, valor] of Object.entries(cx.porMes[m.mes] || {})) {
      const [tipo, cat] = chave.split(':');
      if (tipo === 'entrada') o[frente(cat)] = r2(o[frente(cat)] + valor);
      else gastos[cat] = r2((gastos[cat] || 0) + valor);
    }
    return o;
  });
  const destino = Object.entries(gastos).filter(([, t]) => t > 0).map(([categoria, total]) => ({ categoria, total }))
    .sort((a, b) => b.total - a.total || a.categoria.localeCompare(b.categoria));
  const a_receber = cx.meses.filter((m) => m.mes >= mesAtual)
    .map((m) => ({ mes: m.mes, valor: r2(Math.max(0, m.entrada_previsto - m.entrada_realizado)) }));
  return { fluxo, origem, destino, a_receber };
}

const FIM_DA_ESTEIRA = /^(protocolado|conclu[ií]do|recusado)/i;
const DIA = 86_400_000;

/** Média de dias que as peças ficam em cada etapa, da mais lenta para a mais rápida. */
export function diasPorEtapa(notas: { case_id: number; created_at: string | Date; text: string }[], hoje = new Date()) {
  const porCaso = new Map<number, { em: number; para: string }[]>();
  for (const n of notas) {
    const m = String(n.text).match(/^Movido na esteira: .*? → (.+)$/);
    if (!m) continue;
    const l = porCaso.get(n.case_id) || [];
    l.push({ em: new Date(n.created_at).getTime(), para: m[1].trim() });
    porCaso.set(n.case_id, l);
  }
  const soma = new Map<string, { dias: number; casos: number }>();
  for (const l of porCaso.values()) {
    l.sort((a, b) => a.em - b.em);
    l.forEach((p, i) => {
      if (FIM_DA_ESTEIRA.test(p.para)) return;
      const s = soma.get(p.para) || { dias: 0, casos: 0 };
      s.dias += ((l[i + 1]?.em ?? hoje.getTime()) - p.em) / DIA; s.casos++;
      soma.set(p.para, s);
    });
  }
  return [...soma].map(([etapa, s]) => ({ etapa, dias: Math.round((s.dias / s.casos) * 10) / 10, casos: s.casos })).sort((a, b) => b.dias - a.dias);
}

const PASSOS_DATIVO: [string, string, string][] = [
  ['Da nomeação à certidão', 'nomeacao_date', 'certidao_date'],
  ['Da certidão ao protocolo', 'certidao_date', 'eflow_protocolo_date'],
  ['Do protocolo à decisão', 'eflow_protocolo_date', 'decisao_pagamento_date'],
  ['Da decisão à lista da Sefaz', 'decisao_pagamento_date', 'sefaz_lista_date'],
];

/** Média de dias em cada passo do pagamento do dativo, na ordem do fluxo. */
export function temposDativo(casos: Record<string, any>[]) {
  return PASSOS_DATIVO.map(([passo, de, ate]) => {
    const d = casos.filter((c) => c[de] && c[ate])
      .map((c) => Math.round((new Date(c[ate]).getTime() - new Date(c[de]).getTime()) / DIA)).filter((n) => n >= 0);
    return { passo, dias: d.length ? Math.round(d.reduce((a, b) => a + b, 0) / d.length) : 0, demandas: d.length };
  }).filter((p) => p.demandas > 0);
}

/** Seis meses até hoje (realizado) e seis à frente (a receber), só do escritório. */
export async function caixaDoBanco(hoje = new Date()) {
  const { getMonthlyCashflow, CATEGORY_PT } = await import('./cashflowService');
  const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const cx = await getMonthlyCashflow(ym(new Date(hoje.getFullYear(), hoje.getMonth() - 5, 1)), 11, 'empresa');
  const r = montarCaixa({ meses: cx.meses, porMes: cx.realizado_por_mes }, ym(hoje));
  return { ...r, destino: r.destino.slice(0, 10).map((d) => ({ ...d, label: CATEGORY_PT[d.categoria] || d.categoria })) };
}

export async function diasPorEtapaDoBanco() {
  const { db } = await import('../config/database');
  const [notas] = await db.query("SELECT case_id, created_at, text FROM production_notes WHERE kind = 'atualizacao' AND text LIKE 'Movido na esteira:%' AND created_at >= NOW() - INTERVAL 180 DAY") as any;
  return diasPorEtapa(notas);
}

export async function temposDativoDoBanco() {
  const { db } = await import('../config/database');
  const [casos] = await db.query("SELECT nomeacao_date, certidao_date, eflow_protocolo_date, decisao_pagamento_date, sefaz_lista_date FROM dative_cases WHERE status <> 'recusada'") as any;
  return temposDativo(casos);
}
