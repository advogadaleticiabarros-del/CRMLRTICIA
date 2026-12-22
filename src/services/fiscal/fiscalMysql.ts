import { db } from '../../config/database';
import { montarAReceber } from '../aReceberMontar';
import { caixaConta } from '../regrasCaixa';
import {
  classificar, resumirMes, calendarioFiscal, linhaContador, CABECALHO_CONTADOR, dia,
  type Emitente, type Classificacao, type ItemFiscal, type DespesaCredito, type Aliquotas, type Natureza, type Regime,
  NATUREZA_PT, REGIME_PT,
} from './regrasFiscais';
import { plural } from '../../utils/plural';

/**
 * Banco da reforma tributária: liga as regras puras (regrasFiscais.ts) a TODAS
 * as fontes de recebimento, pela mesma lista do A Receber (montarAReceber:
 * lançamentos, parcelas de proposta e de contrato, dativo, correspondente,
 * êxitos/RPV, parceria e acordos). Área nova que entrar no A Receber entra aqui
 * sozinha. Só as correções manuais ficam gravadas (fiscal_classificacao).
 */

type Extra = Record<string, Partial<Omit<Aliquotas, 'ano'>>>;
const NATUREZAS = Object.keys(NATUREZA_PT) as Natureza[];
const REGIMES = Object.keys(REGIME_PT) as Regime[];

export async function carregarEmitentes(): Promise<Emitente[]> {
  const [rows] = await db.query('SELECT * FROM fiscal_emitentes ORDER BY FIELD(tipo, "pf", "sociedade")').catch(() => [[]]) as any;
  return (rows as any[]).map((r) => ({
    id: Number(r.id), tipo: r.tipo, nome: r.nome, documento: r.documento, regime: r.regime,
    reducao30: !!Number(r.reducao30), inicio: dia(r.inicio), ativo: !!Number(r.ativo), observacao: r.observacao,
  } as Emitente & { observacao?: string }));
}

/** Troca de alíquota feita pelo administrador quando sair norma nova (office_settings.fiscal_aliquotas). */
export async function carregarAjusteAliquotas(): Promise<Extra> {
  const [[r]] = await db.query("SELECT setting_value FROM office_settings WHERE setting_key = 'fiscal_aliquotas'").catch(() => [[null]]) as any;
  try { return r?.setting_value ? JSON.parse(r.setting_value) : {}; } catch { return {}; }
}

async function carregarClassificacoes(): Promise<Map<string, any>> {
  const [rows] = await db.query('SELECT * FROM fiscal_classificacao').catch(() => [[]]) as any;
  return new Map((rows as any[]).map((r) => [`${r.fonte}:${r.fonte_id}`, r]));
}

/** Classifica qualquer lista no formato do A Receber (usada também na própria tela A Receber). */
export async function classificarLista(rows: any[]): Promise<{ itens: (ItemFiscal & { cliente?: string; processo?: string })[]; emitentes: Emitente[]; extra: Extra }> {
  const [emitentes, manual, extra] = await Promise.all([carregarEmitentes(), carregarClassificacoes(), carregarAjusteAliquotas()]);
  const itens = rows.map((r: any) => {
    const m = manual.get(`${r.fonte}:${r.id}`) as Classificacao | undefined;
    return { ...classificar(r, emitentes, m || null, extra), cliente: r.cliente, processo: r.processo };
  });
  return { itens, emitentes, extra };
}

export async function itensFiscais() {
  return classificarLista(await montarAReceber());
}

/** Acrescenta `fiscal` (CNPJ que recebe, natureza, imposto) em cada linha do A Receber. Não derruba a tela se falhar. */
export async function anotarFiscal(rows: any[]): Promise<void> {
  try {
    const { itens } = await classificarLista(rows);
    rows.forEach((r, i) => {
      const x = itens[i];
      r.fiscal = {
        cnpj: x.emitente ? (x.emitente.tipo === 'pf' ? 'Pessoa física' : 'Sociedade') : null,
        natureza: NATUREZA_PT[x.natureza], incide: x.tributos.incide, imposto: x.tributos.total,
        fato_gerador: x.fato_gerador, nfse: x.nfse_numero,
      };
    });
  } catch { /* tabela fiscal ainda não criada: segue sem anotar */ }
}

/** Despesas pagas da empresa no mês (mesma regra do caixa) com a marca de crédito. */
export async function despesasDoMes(mes: string, emitentes: Emitente[]) {
  const [rows] = await db.query(
    `SELECT ce.id, ce.description, ce.amount, ce.category, DATE(COALESCE(ce.paid_at, ce.due_date)) AS data,
            fc.com_credito, fc.emitente_id
       FROM cashflow_entries ce
       LEFT JOIN fiscal_classificacao fc ON fc.fonte = 'despesa' AND fc.fonte_id = ce.id
      WHERE ce.type = 'saida' AND ce.status = 'realizado' AND ce.escopo = 'empresa' AND ${caixaConta('ce')}
        AND DATE_FORMAT(COALESCE(ce.paid_at, ce.due_date), '%Y-%m') = ?
      ORDER BY data`, [mes]).catch(() => [[]]) as any;
  const soc = emitentes.find((e) => e.tipo === 'sociedade' && e.inicio);
  const pf = emitentes.find((e) => e.tipo === 'pf');
  return (rows as any[]).map((r) => {
    const data = dia(r.data);
    const padrao = soc && data && data >= (soc.inicio as string) ? soc : pf;
    return {
      id: Number(r.id), descricao: r.description, valor: Number(r.amount) || 0, categoria: r.category, data,
      com_credito: !!Number(r.com_credito), emitente_id: r.emitente_id ? Number(r.emitente_id) : padrao?.id ?? null,
    };
  });
}

export async function resumoFiscal(mes: string) {
  const { itens, emitentes, extra } = await itensFiscais();
  const despesas = await despesasDoMes(mes, emitentes);
  const creditos: DespesaCredito[] = despesas.filter((d) => d.com_credito).map((d) => ({ id: d.id, valor: d.valor, data: d.data, emitente_id: d.emitente_id }));
  const resumo = resumirMes(itens, mes, emitentes, creditos, extra);
  const hoje = new Date().toISOString().slice(0, 10);
  return {
    ...resumo,
    itens: itens.filter((x) => (x.fato_gerador || '').startsWith(mes)),
    sem_data: itens.filter((x) => !x.fato_gerador && !x.recebido).length,
    despesas,
    calendario: calendarioFiscal(hoje, emitentes, 3),
    rotulos: { natureza: NATUREZA_PT, regime: REGIME_PT },
  };
}

/** Só o número do mês, para a Visão geral e o fechamento (não falha a tela se der erro). */
export async function impostoDoMes(mes: string): Promise<{ reservar: number; controverso: number; sem_nfse: number } | null> {
  try {
    const { itens, emitentes, extra } = await itensFiscais();
    const r = resumirMes(itens, mes, emitentes, [], extra);
    return { reservar: r.total_reservar, controverso: r.total_controverso, sem_nfse: r.sem_nfse };
  } catch { return null; }
}

export async function salvarClassificacao(
  fonte: string, fonteId: number,
  patch: { emitente_id?: number | null; natureza?: string | null; nfse_numero?: string | null; com_credito?: boolean },
  userId: number | null,
): Promise<void> {
  if (!/^[a-z_]{3,30}$/.test(fonte) || !Number.isInteger(fonteId) || fonteId <= 0) throw new Error('Recebimento inválido');
  const natureza = patch.natureza && NATUREZAS.includes(patch.natureza as Natureza) ? patch.natureza : null;
  if (patch.natureza && !natureza) throw new Error('Natureza inválida');
  const nfse = patch.nfse_numero ? String(patch.nfse_numero).trim().slice(0, 60) || null : null;
  await db.query(
    `INSERT INTO fiscal_classificacao (fonte, fonte_id, emitente_id, natureza, nfse_numero, com_credito, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       emitente_id = IF(? , VALUES(emitente_id), emitente_id),
       natureza    = IF(? , VALUES(natureza), natureza),
       nfse_numero = IF(? , VALUES(nfse_numero), nfse_numero),
       com_credito = IF(? , VALUES(com_credito), com_credito),
       updated_by  = VALUES(updated_by)`,
    [fonte, fonteId, patch.emitente_id || null, natureza, nfse, patch.com_credito ? 1 : 0, userId,
      'emitente_id' in patch, 'natureza' in patch, 'nfse_numero' in patch, 'com_credito' in patch],
  );
}

export async function salvarEmitente(id: number, b: any): Promise<void> {
  const sets: string[] = []; const vals: any[] = [];
  if (b.nome !== undefined) { sets.push('nome = ?'); vals.push(String(b.nome).trim().slice(0, 160) || 'Sem nome'); }
  if (b.documento !== undefined) { sets.push('documento = ?'); vals.push(String(b.documento || '').replace(/\D/g, '').slice(0, 14) || null); }
  if (b.regime !== undefined) {
    if (!REGIMES.includes(b.regime)) throw new Error('Regime inválido');
    sets.push('regime = ?'); vals.push(b.regime);
  }
  if (b.reducao30 !== undefined) { sets.push('reducao30 = ?'); vals.push(b.reducao30 ? 1 : 0); }
  if (b.inicio !== undefined) { sets.push('inicio = ?'); vals.push(dia(b.inicio)); }
  if (b.ativo !== undefined) { sets.push('ativo = ?'); vals.push(b.ativo ? 1 : 0); }
  if (!sets.length) return;
  vals.push(id);
  await db.query(`UPDATE fiscal_emitentes SET ${sets.join(', ')} WHERE id = ?`, vals);
}

export async function csvContador(mes: string): Promise<string> {
  const { itens } = await itensFiscais();
  const linhas = itens.filter((x) => (x.fato_gerador || '').startsWith(mes)).map(linhaContador);
  return '﻿' + [CABECALHO_CONTADOR, ...linhas].map((l) => l.join(';')).join('\r\n');
}

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Texto do aviso mensal (só para o escritório; nada vai a cliente). */
export function textoAvisoMensal(r: Awaited<ReturnType<typeof resumoFiscal>>): string {
  const [a, m] = r.mes.split('-');
  const linhas = [`🧾 *Impostos da reforma — ${m}/${a}*`, ''];
  for (const e of r.emitentes) {
    linhas.push(`*${e.emitente.nome}* (${REGIME_PT[e.emitente.regime]})`);
    linhas.push(`Recebido: ${brl(e.recebido)} · Reservar CBS/IBS: *${brl(e.reservar)}*`);
    if (e.no_das) linhas.push(`No DAS do Simples: base ${brl(e.no_das)}`);
    if (e.sucumbencia_controversa) linhas.push(`Sucumbência (à parte, até o contador decidir): ${brl(e.sucumbencia_controversa)}`);
    if (e.credito_estimado) linhas.push(`Créditos das despesas: ${brl(e.credito_estimado)}`);
    if (e.sem_nfse) linhas.push(`⚠️ ${e.sem_nfse} ${plural(e.sem_nfse, 'recebimento(s)', { semNumero: true })} sem nota fiscal`);
    if (e.alerta_lucros) linhas.push('⚠️ Acima de R$ 50 mil no mês: lucro distribuído acima disso tem 10% de IR retido.');
    linhas.push('');
  }
  linhas.push(`Total a reservar: *${brl(r.total_reservar)}*`);
  linhas.push('Relatório do contador: Financeiro → Impostos (reforma) → Baixar planilha.');
  return linhas.join('\n');
}

/** Rotina do dia 1º: fecha o mês anterior e avisa o escritório. Não envia nada antes de 2027. */
export async function avisarFechamentoFiscal(hoje = new Date()): Promise<{ enviado: boolean; mes: string }> {
  const ref = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() - 1, 1));
  const mes = ref.toISOString().slice(0, 7);
  if (mes < '2027-01') return { enviado: false, mes };
  const r = await resumoFiscal(mes);
  const { sendText } = await import('../uazapiInstance');
  const { destinoWhatsappPessoal } = await import('../destinoWhatsappPessoal');
  const destino = await destinoWhatsappPessoal();
  const ok = await sendText(destino, textoAvisoMensal(r), 'Automático — impostos do mês').catch(() => false);
  return { enviado: !!ok, mes };
}
