/**
 * OKRs do trimestre — busca no banco os números de cada resultado-chave e
 * entrega à regra pura `okrTrimestre.ts`. O banco guarda datas em UTC; o
 * horário de Brasília é UTC−3 (sem horário de verão desde 2019).
 */
import { db } from '../config/database';
import { getFinanceSummary } from './financeSummary';
import { getReceitasRecebidasNoMes } from './monthlyFinance';
import { pecasAtrasadasSql } from './productionSla';
import { COMANDANTES_PADRAO, parseNumerosComandantes } from './assistenteRegras';
import {
  Trimestre, ValorKr, KRS, montarOkr, contarMesesBatidos, mediana, primeiraResposta,
} from './okrTrimestre';
import { plural } from '../utils/plural';

const N = (v: any) => Number(v) || 0;
const r1 = (v: number) => Math.round(v * 10) / 10;
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

/** Início e fim do trimestre em UTC (meia-noite de Brasília = 3h UTC). */
function janelaUtc(t: Trimestre): [string, string] {
  const fim = new Date(`${t.fim}T00:00:00Z`);
  fim.setUTCDate(fim.getUTCDate() + 1);
  return [`${t.inicio} 03:00:00`, `${fim.toISOString().slice(0, 10)} 03:00:00`];
}

function mesAtualBrasilia(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 7);
}

/** Cada número isolado: se uma consulta falhar, só aquele resultado fica "sem dados". */
async function seguro(fn: () => Promise<ValorKr>): Promise<ValorKr> {
  try { return await fn(); } catch (e) { console.error('[okr]', (e as Error).message); return { atual: null }; }
}

export async function calcularValoresOkr(t: Trimestre): Promise<Record<string, ValorKr>> {
  const [de, ate] = janelaUtc(t);
  const mesAtual = mesAtualBrasilia();
  const mesesAteAgora = t.meses.filter((m) => m <= mesAtual);

  const recebidoPorMes = new Map<string, number>();
  const recebido = async (m: string) => {
    if (!recebidoPorMes.has(m)) recebidoPorMes.set(m, (await getReceitasRecebidasNoMes(m)).total);
    return recebidoPorMes.get(m)!;
  };

  const [meses_meta_batida, inadimplencia_pct, leads, prazos_vencidos_sem_baixa, dias_contrato_protocolo, pecas_atrasadas, resposta_30min_pct] = await Promise.all([
    seguro(async () => {
      const [metas] = await db.query('SELECT month, target_value FROM monthly_goals WHERE month IN (?)', [t.meses]) as any;
      const meses = [];
      for (const g of metas) meses.push({ mes: g.month, meta: N(g.target_value), recebido: await recebido(g.month) });
      if (!meses.some((m) => m.mes <= mesAtual)) return { atual: null };
      const { batidos, contados } = contarMesesBatidos(meses, mesAtual);
      return { atual: batidos, detalhe: `${batidos} de ${contados} ${plural(contados, 'mês(es) avaliado(s)', { semNumero: true })}` };
    }),
    seguro(async () => {
      const vencido = N((await getFinanceSummary()).inadimplencia);
      let rec = 0;
      for (const m of mesesAteAgora) rec += await recebido(m);
      if (vencido + rec === 0) return { atual: null };
      return { atual: r1((vencido / (vencido + rec)) * 100), detalhe: `${brl(vencido)} vencido · ${brl(rec)} recebido no trimestre` };
    }),
    (async () => {
      try {
        const [[l]] = await db.query(`
          SELECT COUNT(*) AS total,
                 SUM(status IN ('fechada','convertido')) AS fechados,
                 SUM(LOWER(COALESCE(source,'')) LIKE 'indica%') AS indicacao
            FROM leads WHERE created_at >= ? AND created_at < ? AND status <> 'newsletter'`, [de, ate]) as any;
        return { total: N(l.total), fechados: N(l.fechados), indicacao: N(l.indicacao) };
      } catch (e) { console.error('[okr]', (e as Error).message); return null; }
    })(),
    seguro(async () => {
      const [[r]] = await db.query("SELECT COUNT(*) AS n FROM deadlines WHERE status = 'pendente' AND deadline_date < NOW()") as any;
      return { atual: N(r.n), detalhe: 'contagem de agora' };
    }),
    seguro(async () => {
      const [rows] = await db.query(`
        SELECT DATEDIFF(p.primeiro, c.created_at) AS dias
          FROM (SELECT case_id, MIN(created_at) AS primeiro FROM client_timeline
                 WHERE event_type = 'etapa_protocolado' GROUP BY case_id) p
          JOIN cases c ON c.id = p.case_id
         WHERE p.primeiro >= ? AND p.primeiro < ?`, [de, ate]) as any;
      // Caso cadastrado depois do protocolo (processo antigo importado) dá dias negativos: fica fora.
      const dias = rows.map((r: any) => N(r.dias)).filter((d: number) => d >= 0);
      const med = mediana(dias);
      return { atual: med == null ? null : r1(med), detalhe: `${dias.length} ${plural(dias.length, 'caso(s) protocolado(s)', { semNumero: true })} no trimestre` };
    }),
    seguro(async () => {
      const [[r]] = await db.query(pecasAtrasadasSql()) as any;
      return { atual: N(r.n), detalhe: 'contagem de agora' };
    }),
    seguro(async () => {
      const [msgs] = await db.query(`
        SELECT phone, from_me, sent_by, DATE_FORMAT(msg_time - INTERVAL 3 HOUR, '%Y-%m-%d %H:%i:%s') AS msg_time
          FROM whatsapp_messages
         WHERE msg_time >= ? AND msg_time < ? AND phone NOT LIKE '%@g.us'`, [de, ate]) as any;
      // Fora da conta: a equipe (números que comandam o assistente) e os parceiros.
      const [[cfg]] = await db.query(
        "SELECT setting_value FROM office_settings WHERE setting_key = 'assistente_whatsapp_numeros'").catch(() => [[null]]) as any;
      const [parceiros] = await db.query(
        "SELECT phone FROM whatsapp_chat_meta WHERE labels LIKE '%Parceiro%'").catch(() => [[]]) as any;
      const ignorarFones = [...parseNumerosComandantes(cfg?.setting_value || COMANDANTES_PADRAO), ...parceiros.map((p: any) => p.phone)];
      const r = primeiraResposta(msgs, { ignorarFones });
      if (r.pct_no_prazo == null) return { atual: null };
      const total = r.respondidas + r.sem_resposta;
      return { atual: r.pct_no_prazo, detalhe: `${r.no_prazo} de ${total} ${plural(total, 'atendimento(s)', { semNumero: true })} · mediana de ${r.mediana_min ?? '—'} min${r.sem_resposta ? ` · ${r.sem_resposta} sem resposta` : ''}` };
    }),
  ]);

  const pct = (n: number, d: number) => (d > 0 ? r1((n / d) * 100) : null);
  return {
    meses_meta_batida, inadimplencia_pct, prazos_vencidos_sem_baixa, dias_contrato_protocolo, pecas_atrasadas, resposta_30min_pct,
    conversao_leads_pct: leads ? { atual: pct(leads.fechados, leads.total), detalhe: `${leads.fechados} de ${leads.total} ${plural(leads.total, 'lead(s)', { semNumero: true })}` } : { atual: null },
    indicacao_pct: leads ? { atual: pct(leads.indicacao, leads.total), detalhe: `${leads.indicacao} de ${leads.total} ${plural(leads.total, 'lead(s)', { semNumero: true })}` } : { atual: null },
  };
}

export async function lerMetasOkr(trimestreId: string): Promise<Record<string, number>> {
  const [rows] = await db.query('SELECT chave, meta FROM okr_metas WHERE trimestre = ?', [trimestreId]) as any;
  const metas: Record<string, number> = {};
  for (const r of rows) metas[r.chave] = N(r.meta);
  return metas;
}

export async function salvarMetaOkr(trimestreId: string, chave: string, meta: number | null, userId: number): Promise<void> {
  if (!KRS.some((k) => k.chave === chave)) throw new Error('Resultado-chave desconhecido');
  if (meta == null) {
    await db.query('DELETE FROM okr_metas WHERE trimestre = ? AND chave = ?', [trimestreId, chave]);
    return;
  }
  await db.query(
    `INSERT INTO okr_metas (trimestre, chave, meta, updated_by) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE meta = VALUES(meta), updated_by = VALUES(updated_by)`,
    [trimestreId, chave, meta, userId]);
}

export async function relatorioOkr(t: Trimestre) {
  const [valores, metas] = await Promise.all([calcularValoresOkr(t), lerMetasOkr(t.id)]);
  return montarOkr({ trimestre: t, valores, metas });
}
