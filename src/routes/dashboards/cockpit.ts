import { Router, Request, Response } from 'express';
import { db } from '../../config/database';
import { totalAProtocolarSql } from '../../services/productionSla';
import { getFinanceSummary } from '../../services/financeSummary';
import { caixaConta } from '../../services/regrasCaixa';

const router = Router();

/** Roda uma query e devolve um fallback se a tabela/coluna ainda não existir (ex.: migration não aplicada). */
async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try { return await fn(); } catch { return fallback; }
}

/** Chaves de item resolvidas HOJE (fuso America/Sao_Paulo) pelo usuário — usadas
 *  para excluir itens já tratados das listas de prazos/intimações/alertas/agenda.
 *  CURDATE() puro compararia com o dia em UTC (servidor roda em UTC), reaparecendo
 *  os itens 3h cedo demais — por isso o CONVERT_TZ explícito nos dois lados. */
async function resolvidosHoje(userId: number): Promise<Set<string>> {
  const [rows] = await db.query(
    `SELECT item_key FROM cockpit_resolutions
      WHERE user_id = ?
        AND DATE(CONVERT_TZ(resolved_at, '+00:00', '-03:00')) = DATE(CONVERT_TZ(NOW(), '+00:00', '-03:00'))`,
    [userId]
  ) as any;
  return new Set(rows.map((r: any) => r.item_key));
}

// ── GET /api/dashboards/cockpit — painel-mãe do escritório ───────────────────
// Agrega os itens ACIONÁVEIS de cada área num só lugar: dinheiro, prazos
// críticos, intimações a confirmar, alertas, agenda do dia e pendências.
router.get('/', async (req: Request, res: Response) => {
  const userId = (req as any).user.id;

  // Financeiro — a receber (hoje/7d), a pagar (7d), inadimplência (vencido).
  // CONSOLIDADO: clientes + parcerias + dativas + correspondente + repasses.
  // Sem filtro por user_id — o caixa do escritório é um só (o filtro escondia
  // lançamentos criados por outros usuários, o mesmo bug dos outros dashboards).
  const financeiro = await safe(async () => {
    const [[fr]] = await db.query(`
      SELECT
        COALESCE(SUM(CASE WHEN tipo='receita' AND status='pendente' AND due_date <= CURDATE() THEN valor END),0) AS receber_hoje,
        COALESCE(SUM(CASE WHEN tipo='receita' AND status='pendente' AND due_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY) THEN valor END),0) AS receber_7d,
        COALESCE(SUM(CASE WHEN tipo='despesa' AND status='pendente' AND due_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY) THEN valor END),0) AS pagar_7d
      FROM financial_records WHERE escopo='empresa'`) as any;
    const [[inst]] = await db.query(`
      SELECT
        COALESCE(SUM(CASE WHEN status='pendente' AND due_date <= CURDATE() THEN valor END),0) AS receber_hoje,
        COALESCE(SUM(CASE WHEN status='pendente' AND due_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY) THEN valor END),0) AS receber_7d
      FROM installments`) as any;
    const [[aud]] = await db.query(`
      SELECT
        COALESCE(SUM(CASE WHEN status IN ('agendada','realizada','faturada') AND due_date <= CURDATE() THEN value END),0) AS receber_hoje,
        COALESCE(SUM(CASE WHEN status IN ('agendada','realizada','faturada') AND due_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY) THEN value END),0) AS receber_7d
      FROM correspondent_hearings`) as any;
    const [[dat]] = await db.query(`
      SELECT
        COALESCE(SUM(CASE WHEN status='previsto' AND expected_date <= CURDATE() THEN value END),0) AS receber_hoje,
        COALESCE(SUM(CASE WHEN status='previsto' AND expected_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY) THEN value END),0) AS receber_7d
      FROM dative_payments`) as any;
    const [[parc]] = await db.query(`
      SELECT
        COALESCE(SUM(CASE WHEN status IN ('aberto','atrasado','parcial') AND data_vencimento <= CURDATE() THEN valor_final END),0) AS receber_hoje,
        COALESCE(SUM(CASE WHEN status IN ('aberto','atrasado','parcial') AND data_vencimento BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY) THEN valor_final END),0) AS receber_7d
      FROM parcelas`).catch(() => [{ receber_hoje: 0, receber_7d: 0 }]) as any;
    const [[aw]] = await db.query(`
      SELECT
        COALESCE(SUM(CASE WHEN status='aguardando' AND previsao_pagamento <= CURDATE() THEN valor_escritorio END),0) AS receber_hoje,
        COALESCE(SUM(CASE WHEN status='aguardando' AND previsao_pagamento BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY) THEN valor_escritorio END),0) AS receber_7d
      FROM case_awards`).catch(() => [{ receber_hoje: 0, receber_7d: 0 }]) as any;
    const [[rep]] = await db.query(`
      SELECT
        COALESCE(SUM(CASE WHEN status IN ('pendente','processando') AND data_vencimento BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY) THEN valor END),0) AS pagar_7d
      FROM repasses`) as any;
    // cashflow_entries (type='saida') é onde a tela "Contas a Pagar" realmente
    // grava — financial_records tipo='despesa' fica vazia em produção.
    const [[cf]] = await db.query(`
      SELECT
        COALESCE(SUM(CASE WHEN status='previsto' AND due_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY) THEN amount END),0) AS pagar_7d
      FROM cashflow_entries WHERE type='saida' AND escopo='empresa' AND ${caixaConta()}`) as any;
    // "vencido" (inadimplência) vem de getFinanceSummary() — é a MESMA conta
    // usada no topo do Financeiro, pra nunca mais divergir entre as duas
    // telas (achado da auditoria do Dashboard, 22/09/2026: existiam 4 contas
    // diferentes de "inadimplência" espalhadas pelo sistema).
    const resumo = await getFinanceSummary();
    return {
      receber_hoje: Number(fr.receber_hoje) + Number(inst.receber_hoje) + Number(aud.receber_hoje) + Number(dat.receber_hoje) + Number(parc.receber_hoje) + Number(aw.receber_hoje),
      receber_7d:   Number(fr.receber_7d)   + Number(inst.receber_7d)   + Number(aud.receber_7d)   + Number(dat.receber_7d)   + Number(parc.receber_7d)   + Number(aw.receber_7d),
      pagar_7d:     Number(fr.pagar_7d)     + Number(rep.pagar_7d)      + Number(cf.pagar_7d),
      vencido:      Number(resumo.inadimplencia),
    };
  }, { receber_hoje: 0, receber_7d: 0, pagar_7d: 0, vencido: 0 });

  const resolvidos = await safe(() => resolvidosHoje(userId), new Set<string>());

  // Prazos críticos — pendentes vencidos ou nas próximas 72h
  const prazos = await safe(async () => {
    const [rows] = await db.query(`
      SELECT d.id, d.description, d.deadline_date, c.case_number,
             cl.name AS client_name,
             TIMESTAMPDIFF(DAY, NOW(), d.deadline_date) AS days_remaining,
             (d.deadline_date < NOW()) AS vencido
        FROM deadlines d
        LEFT JOIN cases c    ON c.id  = d.case_id
        LEFT JOIN clients cl ON cl.id = d.client_id
       WHERE d.user_id = ? AND d.status = 'pendente'
         AND d.deadline_date <= DATE_ADD(NOW(), INTERVAL 3 DAY)
       ORDER BY d.deadline_date ASC LIMIT 15`, [userId]) as any;
    return rows
      .map((r: any) => ({ ...r, item_key: `prazo:${r.id}` }))
      .filter((r: any) => !resolvidos.has(r.item_key));
  }, [] as any[]);

  // Intimações a confirmar (detector DJEN) — com a análise do estagiário
  const intimacoes = await safe(async () => {
    const [rows] = await db.query(`
      SELECT d.id, COALESCE(c.name, cp.name) AS client_name, d.suggested_type,
             d.suggested_days, d.start_date, lp.process_number,
             (d.ai_draft_id IS NOT NULL) AS tem_minuta
        FROM detected_deadlines d
        LEFT JOIN legal_processes lp ON lp.id = d.process_id
        LEFT JOIN clients c  ON c.id  = d.client_id
        LEFT JOIN clients cp ON cp.id = lp.client_id
       -- ANTES havia um filtro por lp.user_id. A tabela legal_processes NAO TEM
       -- a coluna user_id: o MySQL lancava erro, o safe() engolia e esta secao
       -- ficava SEMPRE VAZIA. Intimacao nova nunca aparecia no Cockpit — risco
       -- direto de PRAZO PERDIDO. Os processos sao do escritorio, nao de um
       -- usuario: nao ha o que filtrar.
       WHERE d.status = 'a_confirmar'
       ORDER BY d.start_date DESC LIMIT 10`) as any;
    return rows
      .map((r: any) => ({ ...r, item_key: `intimacao:${r.id}` }))
      .filter((r: any) => !resolvidos.has(r.item_key));
  }, [] as any[]);

  // Alertas de movimentação sem intimação (salvaguarda DataJud)
  const alertas = await safe(async () => {
    const [rows] = await db.query(`
      SELECT ma.id, ma.title, ma.detected_keyword, lp.process_number
        FROM movement_alerts ma
        LEFT JOIN legal_processes lp ON lp.id = ma.process_id
       -- Mesmo bug: legal_processes não tem user_id. A salvaguarda do DataJud
       -- (movimentação sem intimação) ficava sempre vazia.
       WHERE ma.status = 'aberto'
       ORDER BY ma.created_at DESC LIMIT 10`) as any;
    return rows
      .map((r: any) => ({ ...r, item_key: `alerta:${r.id}` }))
      .filter((r: any) => !resolvidos.has(r.item_key));
  }, [] as any[]);

  // Agenda de hoje (reuniões/audiências/compromissos — excluindo canceladas)
  const agenda_hoje = await safe(async () => {
    const [rows] = await db.query(`
      SELECT ce.id, ce.title, ce.event_type, ce.start_datetime, cl.name AS client_name
        FROM calendar_events ce
        LEFT JOIN clients cl ON cl.id = ce.client_id
       WHERE ce.user_id = ? AND DATE(ce.start_datetime) = CURDATE() AND ce.sync_status NOT IN ('cancelado','erro')
       ORDER BY ce.start_datetime ASC`, [userId]) as any;
    return rows
      .map((r: any) => ({ ...r, item_key: `agenda:${r.id}` }))
      .filter((r: any) => !resolvidos.has(r.item_key));
  }, [] as any[]);

  // Contadores de pendências
  const [tarefas_pendentes, propostas_paradas] = await Promise.all([
    safe(async () => {
      const [[r]] = await db.query(
        "SELECT COUNT(*) total FROM tasks WHERE user_id = ? AND status NOT IN ('concluida','cancelada')", [userId]
      ) as any;
      return Number(r.total);
    }, 0),
    safe(async () => {
      const [[r]] = await db.query(
        "SELECT COUNT(*) total FROM leads WHERE user_id = ? AND status = 'proposta_em_analise'", [userId]
      ) as any;
      return Number(r.total);
    }, 0),
  ]);

  // Produção — total a protocolar (na esteira, antes do protocolo) e protocolados no mês
  const producao = await safe(async () => {
    const [[ap]] = await db.query(totalAProtocolarSql()) as any;
    const [[pm]] = await db.query(`
      SELECT COUNT(DISTINCT case_id) AS total FROM client_timeline
       WHERE event_type = 'etapa_protocolado'
         AND created_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')`) as any;
    return { a_protocolar: Number(ap.total) || 0, protocolados_mes: Number(pm.total) || 0 };
  }, { a_protocolar: 0, protocolados_mes: 0 });

  res.json({
    financeiro,
    prazos,
    intimacoes: { count: intimacoes.length, itens: intimacoes },
    alertas: { count: alertas.length, itens: alertas },
    agenda_hoje,
    tarefas_pendentes,
    propostas_paradas,
    producao,
  });
});

// ── POST /api/dashboards/cockpit/resolver — marca um item como resolvido ──
// Idempotente (ON DUPLICATE KEY UPDATE): clicar duas vezes no mesmo item não
// gera erro nem duplicata. Expira sozinho à meia-noite de Brasília — ver
// resolvidosHoje() acima, que só considera resolved_at de hoje.
const ITEM_KEY_RE = /^[a-z]+:[0-9]+$/;

router.post('/resolver', async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { item_key } = req.body || {};
  if (typeof item_key !== 'string' || !ITEM_KEY_RE.test(item_key)) {
    res.status(400).json({ error: 'item_key inválido — formato esperado: dominio:id' });
    return;
  }
  await db.query(
    `INSERT INTO cockpit_resolutions (item_key, user_id, resolved_at)
     VALUES (?, ?, NOW())
     ON DUPLICATE KEY UPDATE resolved_at = NOW()`,
    [item_key, userId]
  );
  // "alerta:N" (movement_alerts) é o único item do Cockpit sem nenhuma outra
  // tela pra fechar de vez — prazo/intimação têm fluxo próprio na tela de
  // Prazos, mas movimentação sem intimação só existia aqui. Sem isto,
  // "Resolver" era só uma soneca de 1 dia que voltava pra sempre (achado da
  // auditoria do Dashboard, 22/09/2026). A coluna já existia no banco
  // (status 'resolvido'), só nunca era escrita por código nenhum.
  const [, alertaId] = item_key.match(/^alerta:([0-9]+)$/) || [];
  if (alertaId) {
    await db.query(
      "UPDATE movement_alerts SET status = 'resolvido', resolved_by = ?, resolved_at = NOW() WHERE id = ? AND status = 'aberto'",
      [userId, alertaId]
    ).catch(() => {});
  }
  res.json({ success: true });
});

export default router;
