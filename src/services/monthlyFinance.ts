import { db } from '../config/database';
import { caixaConta } from './regrasCaixa';

const CONTA = caixaConta();
// Dativo previsto só conta quando a demanda saiu na lista da Sefaz (16/11/2026),
// igual à Visão geral (financeSummary).
const DATIVO_NA_LISTA = `(dp.dative_case_id IS NULL OR EXISTS (SELECT 1 FROM dative_cases dc WHERE dc.id = dp.dative_case_id AND dc.status = 'a_receber'))`;

/**
 * Fonte ÚNICA de verdade para "quanto entrou/vai entrar", usada por TODOS os
 * relatórios (DRE do contador, Relatório Executivo, projeção de caixa,
 * painel do Dashboard). Antes cada endpoint tinha sua própria query — foram
 * divergindo com o tempo (alguns esqueciam dativo/correspondente, outros
 * esqueciam a tabela `parcelas` ou os êxitos de `case_awards`, um ainda
 * filtrava por usuário). Centralizar aqui impede que voltem a divergir.
 */

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const N = (x: any) => Number(x) || 0;

export interface ReceitasMes {
  parcelas_contratos: number;   // installments (propostas) + parcelas (contratos)
  avulsas_clientes: number;     // financial_records receita de cliente próprio (sem parceiro)
  entradas_parceria: number;    // financial_records receita ligada a caso de PARCERIA (entrada/êxito/sucumbência)
  dativo: number;
  correspondente: number;
  exitos: number;               // case_awards (RPV/precatório/alvará/acordo) recebidos
  total: number;
}

/** Receita efetivamente RECEBIDA (regime de caixa) num mês específico, por origem. */
export async function getReceitasRecebidasNoMes(month: string): Promise<ReceitasMes> {
  const one = async (sql: string, params: any[] = []) => { const [[r]] = await db.query(sql, params) as any; return r; };

  const inst = await one(`SELECT COALESCE(SUM(valor),0) AS v FROM installments WHERE status='pago' AND DATE_FORMAT(paid_at,'%Y-%m') = ?`, [month]);
  const parc = await one(`SELECT COALESCE(SUM(valor_final),0) AS v FROM parcelas WHERE status='pago' AND DATE_FORMAT(data_pagamento,'%Y-%m') = ?`, [month]).catch(() => ({ v: 0 }));
  // Parceria = caso vinculado tem partner_id, OU (fallback p/ lançamentos
  // antigos sem case_id) descrição começa com "Entrada parceria". Um JOIN
  // puro por case_id classificaria errado registros legados sem caso
  // vinculado (existe pelo menos 1 em produção — entrada de cliente com
  // vários protocolos, lançada sem o case_id de referência).
  const ehParceria = "(c.partner_id IS NOT NULL OR (fr.case_id IS NULL AND fr.description LIKE 'Entrada parceria%'))";
  const avulsasCli = await one(`
    SELECT COALESCE(SUM(fr.valor),0) AS v FROM financial_records fr LEFT JOIN cases c ON c.id = fr.case_id
     WHERE fr.tipo='receita' AND fr.status='pago' AND fr.escopo='empresa' AND NOT ${ehParceria}
       AND DATE_FORMAT(COALESCE(fr.paid_at, fr.due_date),'%Y-%m') = ?`, [month]);
  const parceria = await one(`
    SELECT COALESCE(SUM(fr.valor),0) AS v FROM financial_records fr LEFT JOIN cases c ON c.id = fr.case_id
     WHERE fr.tipo='receita' AND fr.status='pago' AND fr.escopo='empresa' AND ${ehParceria}
       AND DATE_FORMAT(COALESCE(fr.paid_at, fr.due_date),'%Y-%m') = ?`, [month]);
  const dativo = await one(`SELECT COALESCE(SUM(value),0) AS v FROM dative_payments WHERE status='recebido' AND DATE_FORMAT(received_date,'%Y-%m') = ?`, [month]);
  const correspondente = await one(`SELECT COALESCE(SUM(value),0) AS v FROM correspondent_hearings WHERE status='paga' AND DATE_FORMAT(paid_at,'%Y-%m') = ?`, [month]);
  const exitos = await one(`SELECT COALESCE(SUM(valor_escritorio),0) AS v FROM case_awards WHERE status='recebido' AND DATE_FORMAT(data_recebimento,'%Y-%m') = ?`, [month]).catch(() => ({ v: 0 }));

  const parcelas_contratos = round2(N(inst.v) + N(parc.v));
  const avulsas_clientes = round2(N(avulsasCli.v));
  const entradas_parceria = round2(N(parceria.v));
  const dativoV = round2(N(dativo.v));
  const correspondenteV = round2(N(correspondente.v));
  const exitosV = round2(N(exitos.v));

  return {
    parcelas_contratos, avulsas_clientes, entradas_parceria,
    dativo: dativoV, correspondente: correspondenteV, exitos: exitosV,
    total: round2(parcelas_contratos + avulsas_clientes + entradas_parceria + dativoV + correspondenteV + exitosV),
  };
}

/** Receita RECEBIDA no ano inteiro (mesmas fontes, granularidade anual). */
export async function getReceitasRecebidasNoAno(year: number): Promise<number> {
  const one = async (sql: string, params: any[] = []) => { const [[r]] = await db.query(sql, params) as any; return N(r.v); };
  const inst = await one(`SELECT COALESCE(SUM(valor),0) AS v FROM installments WHERE status='pago' AND YEAR(paid_at) = ?`, [year]);
  const parc = await one(`SELECT COALESCE(SUM(valor_final),0) AS v FROM parcelas WHERE status='pago' AND YEAR(data_pagamento) = ?`, [year]).catch(() => 0);
  const fr = await one(`SELECT COALESCE(SUM(valor),0) AS v FROM financial_records WHERE tipo='receita' AND status='pago' AND escopo='empresa' AND YEAR(COALESCE(paid_at, due_date)) = ?`, [year]);
  const dativo = await one(`SELECT COALESCE(SUM(value),0) AS v FROM dative_payments WHERE status='recebido' AND YEAR(received_date) = ?`, [year]);
  const correspondente = await one(`SELECT COALESCE(SUM(value),0) AS v FROM correspondent_hearings WHERE status='paga' AND YEAR(paid_at) = ?`, [year]);
  const exitos = await one(`SELECT COALESCE(SUM(valor_escritorio),0) AS v FROM case_awards WHERE status='recebido' AND YEAR(data_recebimento) = ?`, [year]).catch(() => 0);
  return round2(inst + parc + fr + dativo + correspondente + exitos);
}

export interface JanelaCaixa { entradas: number; saidas: number; saldo: number }

/** Fluxo de caixa PREVISTO numa janela de dias a partir de hoje (todas as fontes). */
export async function getJanelaFluxoCaixa(deDias: number, ateDias: number): Promise<JanelaCaixa> {
  const [[e]] = await db.query(`
    SELECT
      COALESCE((SELECT SUM(valor) FROM installments
               WHERE status IN ('pendente','vencido','em_processamento')
                 AND due_date BETWEEN DATE_ADD(CURDATE(), INTERVAL ? DAY) AND DATE_ADD(CURDATE(), INTERVAL ? DAY)),0)
    + COALESCE((SELECT SUM(valor_final) FROM parcelas
               WHERE status IN ('aberto','atrasado','parcial')
                 AND data_vencimento BETWEEN DATE_ADD(CURDATE(), INTERVAL ? DAY) AND DATE_ADD(CURDATE(), INTERVAL ? DAY)),0)
    + COALESCE((SELECT SUM(valor) FROM financial_records
               WHERE tipo='receita' AND status IN ('pendente','vencido') AND escopo='empresa'
                 AND due_date BETWEEN DATE_ADD(CURDATE(), INTERVAL ? DAY) AND DATE_ADD(CURDATE(), INTERVAL ? DAY)),0)
    + COALESCE((SELECT SUM(value) FROM dative_payments dp
               WHERE status='previsto' AND ${DATIVO_NA_LISTA}
                 AND expected_date BETWEEN DATE_ADD(CURDATE(), INTERVAL ? DAY) AND DATE_ADD(CURDATE(), INTERVAL ? DAY)),0)
    + COALESCE((SELECT SUM(value) FROM correspondent_hearings
               WHERE status IN ('agendada','realizada','faturada')
                 AND due_date BETWEEN DATE_ADD(CURDATE(), INTERVAL ? DAY) AND DATE_ADD(CURDATE(), INTERVAL ? DAY)),0)
    + COALESCE((SELECT SUM(valor_escritorio) FROM case_awards
               WHERE status='aguardando'
                 AND previsao_pagamento BETWEEN DATE_ADD(CURDATE(), INTERVAL ? DAY) AND DATE_ADD(CURDATE(), INTERVAL ? DAY)),0) AS entradas,
      COALESCE((SELECT SUM(valor) FROM financial_records
               WHERE tipo='despesa' AND status IN ('pendente','vencido') AND escopo='empresa'
                 AND due_date BETWEEN DATE_ADD(CURDATE(), INTERVAL ? DAY) AND DATE_ADD(CURDATE(), INTERVAL ? DAY)),0)
    + COALESCE((SELECT SUM(amount) FROM cashflow_entries
               WHERE type='saida' AND status='previsto' AND escopo='empresa' AND ${CONTA}
                 AND due_date BETWEEN DATE_ADD(CURDATE(), INTERVAL ? DAY) AND DATE_ADD(CURDATE(), INTERVAL ? DAY)),0)
    + COALESCE((SELECT SUM(valor) FROM repasses
               WHERE status IN ('pendente','processando')
                 AND data_vencimento BETWEEN DATE_ADD(CURDATE(), INTERVAL ? DAY) AND DATE_ADD(CURDATE(), INTERVAL ? DAY)),0) AS saidas
  `, [deDias, ateDias, deDias, ateDias, deDias, ateDias, deDias, ateDias, deDias, ateDias, deDias, ateDias, deDias, ateDias, deDias, ateDias, deDias, ateDias]) as any;
  const entradas = N(e.entradas), saidas = N(e.saidas);
  return { entradas: round2(entradas), saidas: round2(saidas), saldo: round2(entradas - saidas) };
}

export interface DespesasMes {
  pagas: number; a_pagar: number; vencidas: number;
  repasses_pagos: number; repasses_a_pagar: number;
  por_categoria: { categoria: string; total: number }[];
}

/**
 * Despesas do escritório — GRANDE lacuna encontrada na auditoria: a tela
 * "Contas a Pagar" grava em `cashflow_entries` (type='saida'), não em
 * `financial_records` (que só tem uns poucos lançamentos avulsos, quase
 * sempre vazia). Nenhum relatório olhava para `cashflow_entries` — por isso
 * "despesas pagas" e "a pagar" apareciam sempre zerados.
 *
 * escopo='empresa' é OBRIGATÓRIO em toda query de cashflow_entries aqui: a
 * tabela mistura despesas do escritório com despesas PESSOAIS da família
 * (ex.: cartão de crédito pessoal). O DRE vai para o contador — incluir
 * despesa pessoal nele já foi um bug real, corrigido depois de detectado.
 */
export async function getDespesasDoMes(month: string): Promise<DespesasMes> {
  const one = async (sql: string, params: any[] = []) => { const [[r]] = await db.query(sql, params) as any; return r; };

  const frPagas = await one(`SELECT COALESCE(SUM(valor),0) AS v FROM financial_records WHERE tipo='despesa' AND status='pago' AND escopo='empresa' AND DATE_FORMAT(COALESCE(paid_at, due_date),'%Y-%m') = ?`, [month]);
  const cfPagas = await one(`SELECT COALESCE(SUM(amount),0) AS v FROM cashflow_entries WHERE type='saida' AND status='realizado' AND escopo='empresa' AND ${CONTA} AND DATE_FORMAT(COALESCE(paid_at, due_date),'%Y-%m') = ?`, [month]);
  const repassesPagos = await one(`SELECT COALESCE(SUM(valor),0) AS v FROM repasses WHERE status='repassado' AND DATE_FORMAT(data_repasse,'%Y-%m') = ?`, [month]);

  const frAPagar = await one(`SELECT COALESCE(SUM(valor),0) AS v FROM financial_records WHERE tipo='despesa' AND status IN ('pendente','vencido') AND escopo='empresa' AND DATE_FORMAT(due_date,'%Y-%m') = ?`, [month]);
  const cfAPagar = await one(`SELECT COALESCE(SUM(amount),0) AS v FROM cashflow_entries WHERE type='saida' AND status='previsto' AND escopo='empresa' AND ${CONTA} AND DATE_FORMAT(due_date,'%Y-%m') = ?`, [month]);
  const repassesAPagar = await one(`SELECT COALESCE(SUM(valor),0) AS v FROM repasses WHERE status IN ('pendente','processando') AND DATE_FORMAT(data_vencimento,'%Y-%m') = ?`, [month]);

  const [porCat] = await db.query(`
    SELECT categoria, SUM(total) AS total FROM (
      SELECT COALESCE(cost_center,'Sem categoria') AS categoria, valor AS total
        FROM financial_records WHERE tipo='despesa' AND status='pago' AND escopo='empresa' AND DATE_FORMAT(COALESCE(paid_at, due_date),'%Y-%m') = ?
      UNION ALL
      SELECT COALESCE(cost_center, category) AS categoria, amount AS total
        FROM cashflow_entries WHERE type='saida' AND status='realizado' AND escopo='empresa' AND ${CONTA} AND DATE_FORMAT(COALESCE(paid_at, due_date),'%Y-%m') = ?
    ) t GROUP BY categoria ORDER BY total DESC`, [month, month]) as any;

  const pagas = round2(N(frPagas.v) + N(cfPagas.v));
  const a_pagar = round2(N(frAPagar.v) + N(cfAPagar.v));

  const [[venc]] = await db.query(`
    SELECT
      COALESCE((SELECT SUM(valor) FROM financial_records WHERE tipo='despesa' AND status IN ('pendente','vencido') AND escopo='empresa' AND due_date < CURDATE()),0)
    + COALESCE((SELECT SUM(amount) FROM cashflow_entries WHERE type='saida' AND status='previsto' AND escopo='empresa' AND ${CONTA} AND due_date < CURDATE()),0) AS v
  `) as any;

  return {
    pagas, a_pagar, vencidas: round2(N(venc.v)),
    repasses_pagos: round2(N(repassesPagos.v)), repasses_a_pagar: round2(N(repassesAPagar.v)),
    por_categoria: porCat,
  };
}

/** Tudo que está A RECEBER agora (não depende do mês — é a foto de hoje). */
export async function getReceitasAReceberHoje(): Promise<number> {
  const { getFinanceSummary } = await import('./financeSummary');
  const s = await getFinanceSummary();
  return s.receita_prevista;
}

/** Tudo que está A PAGAR agora (não depende do mês — foto de hoje). */
export async function getDespesasAPagarHoje(): Promise<number> {
  const one = async (sql: string) => { const [[r]] = await db.query(sql) as any; return N(r.v); };
  const fr = await one(`SELECT COALESCE(SUM(valor),0) AS v FROM financial_records WHERE tipo='despesa' AND status IN ('pendente','vencido') AND escopo='empresa'`);
  const cf = await one(`SELECT COALESCE(SUM(amount),0) AS v FROM cashflow_entries WHERE type='saida' AND status='previsto' AND escopo='empresa' AND ${CONTA}`);
  const rep = await one(`SELECT COALESCE(SUM(valor),0) AS v FROM repasses WHERE status IN ('pendente','processando')`);
  return round2(fr + cf + rep);
}

export interface Inadimplencia { ate_30: number; de_31_60: number; mais_60: number; total: number }

/**
 * O que está VENCIDO e não recebido, em todas as fontes com data de
 * vencimento — as MESMAS 6 fontes de getFinanceSummary() (achado da
 * auditoria do Dashboard, 22/09/2026: esta consulta só olhava 3 das 6,
 * então o total do aging nunca batia com o "Inadimplência" mostrado em
 * outras telas — a soma das 3 faixas agora bate com getFinanceSummary().inadimplencia).
 */
export async function getInadimplencia(): Promise<Inadimplencia> {
  const [[r]] = await db.query(`
    SELECT
      COALESCE((SELECT SUM(valor) FROM financial_records WHERE tipo='receita' AND escopo='empresa' AND status IN ('pendente','vencido') AND due_date < CURDATE() AND DATEDIFF(CURDATE(),due_date) BETWEEN 1 AND 30),0)
    + COALESCE((SELECT SUM(valor) FROM installments WHERE status IN ('pendente','vencido') AND due_date < CURDATE() AND DATEDIFF(CURDATE(),due_date) BETWEEN 1 AND 30),0)
    + COALESCE((SELECT SUM(valor_final) FROM parcelas WHERE status IN ('aberto','atrasado','parcial') AND data_vencimento < CURDATE() AND DATEDIFF(CURDATE(),data_vencimento) BETWEEN 1 AND 30),0)
    + COALESCE((SELECT SUM(value) FROM correspondent_hearings WHERE status IN ('realizada','faturada') AND due_date < CURDATE() AND DATEDIFF(CURDATE(),due_date) BETWEEN 1 AND 30),0)
    + COALESCE((SELECT SUM(value) FROM dative_payments dp WHERE status='previsto' AND ${DATIVO_NA_LISTA} AND expected_date < CURDATE() AND DATEDIFF(CURDATE(),expected_date) BETWEEN 1 AND 30),0)
    + COALESCE((SELECT SUM(valor_escritorio) FROM case_awards WHERE status='aguardando' AND previsao_pagamento < CURDATE() AND DATEDIFF(CURDATE(),previsao_pagamento) BETWEEN 1 AND 30),0) AS ate_30,
      COALESCE((SELECT SUM(valor) FROM financial_records WHERE tipo='receita' AND escopo='empresa' AND status IN ('pendente','vencido') AND due_date < CURDATE() AND DATEDIFF(CURDATE(),due_date) BETWEEN 31 AND 60),0)
    + COALESCE((SELECT SUM(valor) FROM installments WHERE status IN ('pendente','vencido') AND due_date < CURDATE() AND DATEDIFF(CURDATE(),due_date) BETWEEN 31 AND 60),0)
    + COALESCE((SELECT SUM(valor_final) FROM parcelas WHERE status IN ('aberto','atrasado','parcial') AND data_vencimento < CURDATE() AND DATEDIFF(CURDATE(),data_vencimento) BETWEEN 31 AND 60),0)
    + COALESCE((SELECT SUM(value) FROM correspondent_hearings WHERE status IN ('realizada','faturada') AND due_date < CURDATE() AND DATEDIFF(CURDATE(),due_date) BETWEEN 31 AND 60),0)
    + COALESCE((SELECT SUM(value) FROM dative_payments dp WHERE status='previsto' AND ${DATIVO_NA_LISTA} AND expected_date < CURDATE() AND DATEDIFF(CURDATE(),expected_date) BETWEEN 31 AND 60),0)
    + COALESCE((SELECT SUM(valor_escritorio) FROM case_awards WHERE status='aguardando' AND previsao_pagamento < CURDATE() AND DATEDIFF(CURDATE(),previsao_pagamento) BETWEEN 31 AND 60),0) AS de_31_60,
      COALESCE((SELECT SUM(valor) FROM financial_records WHERE tipo='receita' AND escopo='empresa' AND status IN ('pendente','vencido') AND due_date < CURDATE() AND DATEDIFF(CURDATE(),due_date) > 60),0)
    + COALESCE((SELECT SUM(valor) FROM installments WHERE status IN ('pendente','vencido') AND due_date < CURDATE() AND DATEDIFF(CURDATE(),due_date) > 60),0)
    + COALESCE((SELECT SUM(valor_final) FROM parcelas WHERE status IN ('aberto','atrasado','parcial') AND data_vencimento < CURDATE() AND DATEDIFF(CURDATE(),data_vencimento) > 60),0)
    + COALESCE((SELECT SUM(value) FROM correspondent_hearings WHERE status IN ('realizada','faturada') AND due_date < CURDATE() AND DATEDIFF(CURDATE(),due_date) > 60),0)
    + COALESCE((SELECT SUM(value) FROM dative_payments dp WHERE status='previsto' AND ${DATIVO_NA_LISTA} AND expected_date < CURDATE() AND DATEDIFF(CURDATE(),expected_date) > 60),0)
    + COALESCE((SELECT SUM(valor_escritorio) FROM case_awards WHERE status='aguardando' AND previsao_pagamento < CURDATE() AND DATEDIFF(CURDATE(),previsao_pagamento) > 60),0) AS mais_60
  `) as any;
  const ate_30 = round2(N(r.ate_30)), de_31_60 = round2(N(r.de_31_60)), mais_60 = round2(N(r.mais_60));
  return { ate_30, de_31_60, mais_60, total: round2(ate_30 + de_31_60 + mais_60) };
}
