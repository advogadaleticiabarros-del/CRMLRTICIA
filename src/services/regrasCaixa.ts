/**
 * Regra ÚNICA de "o que conta no resultado" para os lançamentos de caixa
 * (`cashflow_entries`: Contas a Pagar, entradas manuais e o extrato do Nubank).
 *
 * Auditoria de 12/12/2026 ("todo o meu financeiro está errado"): cada tela
 * filtrava de um jeito e o mesmo dinheiro entrava duas vezes. O extrato do
 * banco é uma CÓPIA do que já está no CRM, então nele só conta o que não
 * existe em outro lugar:
 *
 *  - transferência interna (aplicação/resgate da reserva RDB) nunca conta:
 *    o dinheiro só muda de bolso (R$ 11.804,66 em ago/2026 viravam "despesa");
 *  - crédito do extrato na EMPRESA não conta: o recebimento de cliente,
 *    parceria, acordo, dativo e correspondente é lançado no próprio CRM
 *    (fonte da verdade), e o extrato só serve para conferir;
 *  - pagamento de fatura de cartão no extrato não conta: a fatura já é
 *    lançada à mão em Contas a Pagar (ex.: "Nubank Leticia" R$ 5.483);
 *  - repasse ao cliente de acordo não conta: é dinheiro do cliente, que
 *    também não entra como receita (só os honorários entram).
 *
 * O resto do extrato conta normalmente (gasto do dia a dia, estorno pessoal,
 * correspondente contratado).
 */

export const ORIGEM_EXTRATO = 'extrato_nubank';
export const CATEGORIAS_SO_CONFERENCIA = ['cartao', 'repasse_cliente'] as const;

export interface LancamentoCaixa {
  type: 'entrada' | 'saida' | string;
  escopo?: string | null;
  category?: string | null;
  origin?: string | null;
  is_transferencia_interna?: number | boolean | null;
}

/** Mesma regra do SQL abaixo, em JS (para testes e para a tela). */
export function contaNoResultado(e: LancamentoCaixa): boolean {
  if (Number(e.is_transferencia_interna) === 1 || e.is_transferencia_interna === true) return false;
  if ((e.origin || '') !== ORIGEM_EXTRATO) return true;
  if (e.type === 'entrada' && (e.escopo || 'empresa') === 'empresa') return false;
  if ((CATEGORIAS_SO_CONFERENCIA as readonly string[]).includes(e.category || '')) return false;
  return true;
}

/**
 * Condição SQL equivalente a `contaNoResultado`. Use em TODA consulta de
 * relatório sobre `cashflow_entries`. `alias` é o apelido da tabela, se houver.
 */
export function caixaConta(alias = ''): string {
  const a = alias ? `${alias}.` : '';
  const cats = CATEGORIAS_SO_CONFERENCIA.map((c) => `'${c}'`).join(',');
  return `(${a}is_transferencia_interna = 0 AND NOT (COALESCE(${a}origin,'') = '${ORIGEM_EXTRATO}' AND ((${a}type = 'entrada' AND COALESCE(${a}escopo,'empresa') = 'empresa') OR COALESCE(${a}category,'') IN (${cats}))))`;
}
