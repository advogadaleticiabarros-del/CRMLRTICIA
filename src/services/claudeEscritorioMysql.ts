/**
 * Consultas do escritório para o Claude (MCP, 22/12/2026): conversa do WhatsApp, prazos e
 * financeiro. Respostas enxutas, sem CPF nem endereço. A ficha do cliente usa montarVisao.
 */
import { db } from '../config/database';

const diaBr = (v: unknown) => { if (!v) return null; const d = v instanceof Date ? v : new Date(String(v)); return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }); };
const fim8 = (p: unknown) => String(p || '').replace(/\D/g, '').slice(-8);
const somaDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const reais = (n: number) => Math.round(n * 100) / 100;
/** Data pura (vencimento) não passa por fuso, para não voltar um dia. */
const diaDe = (v: unknown): string | null => {
  if (!v) return null;
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  return String(v).slice(0, 10);
};

export interface AlvoConversa { phone: string; clientId: number | null; nome: string | null }

/** Número da conversa (como o WhatsApp grava) a partir do cliente ou do telefone. */
export async function acharConversa(o: { clientId?: number; telefone?: string }): Promise<AlvoConversa | null> {
  let cliente: any = null, final = fim8(o.telefone);
  if (o.clientId) {
    [[cliente]] = await db.query('SELECT id, name, phone FROM clients WHERE id = ?', [o.clientId]) as any;
    if (!cliente) return null;
    final = fim8(cliente.phone);
  }
  if (final.length < 8 && !o.clientId) return null;
  const [[m]] = await db.query(
    `SELECT phone, client_id FROM whatsapp_messages WHERE client_id = ? OR (? <> '' AND RIGHT(phone, 8) = ?) ORDER BY msg_time DESC LIMIT 1`,
    [o.clientId || 0, final, final]) as any;
  if (!m) return null;
  if (!cliente) {
    [[cliente]] = await db.query(
      "SELECT id, name FROM clients WHERE id = ? OR RIGHT(REGEXP_REPLACE(COALESCE(phone,''), '[^0-9]', ''), 8) = ? ORDER BY id = ? DESC LIMIT 1",
      [m.client_id || 0, final, m.client_id || 0]) as any;
  }
  const [[meta]] = await db.query('SELECT push_name FROM whatsapp_chat_meta WHERE phone = ?', [m.phone]) as any;
  return { phone: m.phone, clientId: cliente?.id || null, nome: cliente?.name || meta?.push_name || null };
}

export async function conversaWhatsapp(alvo: AlvoConversa, limite: number) {
  const [rows] = await db.query(
    `SELECT w.from_me, w.body, w.msg_time, w.sent_by, w.media_id, m.mime FROM whatsapp_messages w LEFT JOIN whatsapp_media m ON m.id = w.media_id
      WHERE w.phone = ? ORDER BY w.msg_time DESC, w.id DESC LIMIT ?`, [alvo.phone, limite]) as any;
  const [[p]] = await db.query("SELECT id, resposta FROM atendente_rascunhos WHERE phone = ? AND status = 'pendente' ORDER BY id DESC LIMIT 1", [alvo.phone]) as any;
  return {
    contato: alvo.nome || 'sem cadastro', cliente_id: alvo.clientId, final_do_telefone: alvo.phone.slice(-4),
    mensagens: rows.reverse().map((r: any) => ({
      quando: new Date(r.msg_time).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }),
      quem: r.from_me ? `escritório${r.sent_by ? ` (${r.sent_by})` : ''}` : 'contato',
      texto: String(r.body || '').slice(0, 1500), arquivo: r.media_id ? r.mime || 'arquivo' : undefined,
    })),
    rascunho_para_aprovar: p ? { id: p.id, texto: p.resposta } : null,
  };
}

/** Prazos pendentes (atrasados e até `dias`) e intimações a confirmar. Admin vê o escritório todo. */
export async function prazosDoEscritorio(user: { id: number; role: string }, dias: number) {
  const admin = user.role === 'admin', hoje = diaBr(new Date())!, ate = somaDias(hoje, dias);
  const [pend] = await db.query(
    `SELECT d.id, d.description, d.deadline_date, d.priority, d.case_id, cl.name AS cliente,
            (SELECT lp.process_number FROM legal_processes lp WHERE lp.case_id = d.case_id ORDER BY lp.id LIMIT 1) AS processo
       FROM deadlines d LEFT JOIN cases c ON c.id = d.case_id LEFT JOIN clients cl ON cl.id = COALESCE(d.client_id, c.client_id)
      WHERE d.status = 'pendente' ${admin ? '' : 'AND d.user_id = ?'} ORDER BY d.deadline_date LIMIT 200`, admin ? [] : [user.id]) as any;
  const [conf] = await db.query(
    `SELECT d.id, d.suggested_type, d.suggested_days, d.start_date, d.protocolar_ate, d.agente_nota, lp.process_number, lp.case_id,
            COALESCE(c.name, cp.name) AS cliente, LEFT(COALESCE(pm.description, d.movement_text, ''), 500) AS trecho
       FROM detected_deadlines d LEFT JOIN legal_processes lp ON lp.id = d.process_id
       LEFT JOIN clients c ON c.id = d.client_id LEFT JOIN clients cp ON cp.id = lp.client_id
       LEFT JOIN process_movements pm ON pm.id = d.movement_id
      WHERE d.status = 'a_confirmar' ORDER BY d.start_date DESC, d.id DESC LIMIT 100`) as any;
  const prazos = pend.map((p: any) => ({
    prazo_id: p.id, vence_em: diaBr(p.deadline_date), descricao: p.description, prioridade: p.priority, cliente: p.cliente, processo: p.processo, caso_id: p.case_id,
  }));
  return {
    hoje, atrasados: prazos.filter((p: any) => p.vence_em && p.vence_em < hoje),
    proximos: prazos.filter((p: any) => p.vence_em && p.vence_em >= hoje && p.vence_em <= ate),
    a_confirmar: conf.map((d: any) => ({
      intimacao_id: d.id, tipo: d.suggested_type, dias_sugeridos: d.suggested_days, publicacao: diaDe(d.start_date), protocolar_ate: diaDe(d.protocolar_ate),
      cliente: d.cliente, processo: d.process_number, caso_id: d.case_id, trecho: d.trecho, observacao: d.agente_nota,
    })),
  };
}

export type AcaoPrazo = 'cumprir' | 'confirmar' | 'descartar';

/** Dá baixa em prazos da agenda e trata intimações a confirmar. Nada é apagado. */
export async function tratarPrazos(user: { id: number; role: string; name: string }, o: { acao: AcaoPrazo; prazos: number[]; intimacoes: number[] }) {
  const feitos: string[] = [], falhas: string[] = [], admin = user.role === 'admin';
  const origem = `informado por ${user.name}, pelo Claude, em ${new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`;
  for (const id of o.prazos) {
    if (o.acao === 'confirmar') { falhas.push(`prazo ${id}: já está na agenda`); continue; }
    const dono = admin ? '' : 'AND user_id = ?', quem = admin ? [] : [user.id];
    const [r] = (o.acao === 'cumprir'
      ? await db.query(`UPDATE deadlines SET status = 'cumprido', cumprido_em = NOW(), cumprido_evidencia = ? WHERE id = ? AND status = 'pendente' ${dono}`, [`Cumprido, ${origem}`, id, ...quem])
      : await db.query(`UPDATE deadlines SET status = 'cancelado' WHERE id = ? AND status = 'pendente' ${dono}`, [id, ...quem])) as any;
    if (r.affectedRows) feitos.push(`prazo ${id}`); else falhas.push(`prazo ${id}: não está pendente ou é de outra pessoa`);
  }
  for (const id of o.intimacoes) {
    try {
      if (await tratarIntimacao(user, o.acao, id, origem)) feitos.push(`intimação ${id}`); else falhas.push(`intimação ${id}: não está mais a confirmar`);
    } catch (e: any) { falhas.push(`intimação ${id}: ${e?.message || 'erro'}`); }
  }
  return { acao: o.acao, feitos, falhas };
}

async function tratarIntimacao(user: { id: number }, acao: AcaoPrazo, id: number, origem: string): Promise<boolean> {
  if (acao === 'confirmar') {
    const [[d]] = await db.query("SELECT suggested_days FROM detected_deadlines WHERE id = ? AND status = 'a_confirmar'", [id]) as any;
    if (!d) return false;
    // Sem os dias, o CRM contaria 15 por padrão: prazo errado é pior que prazo pendente.
    if (!d.suggested_days) throw new Error('sem dias definidos; leia o ato, calcule com crm_calcular_prazo e crie o prazo');
    const { confirmarPrazoDetectado } = await import('../routes/detected-deadlines');
    return !!(await confirmarPrazoDetectado(id, user));
  }
  const [r] = await db.query(
    "UPDATE detected_deadlines SET status = 'descartado', agente_nota = LEFT(CONCAT(?, COALESCE(agente_nota, '')), 600) WHERE id = ? AND status = 'a_confirmar'",
    [`${acao === 'cumprir' ? 'Cumprido' : 'Descartado'}, ${origem}. `, id]) as any;
  if (!r.affectedRows) return false;
  await (await import('./tarefasPrazoDetectado')).fecharTarefasDoPrazo([id]);
  return true;
}

/** Caixa por mês (mesma conta do Fluxo de Caixa) e contas a receber (mesma da tela A Receber). */
export async function financeiroDoEscritorio(meses: number, escopo: unknown) {
  const { getMonthlyCashflow, normalizarEscopo } = await import('./cashflowService');
  const { montarAReceber } = await import('./aReceberMontar');
  const hoje = diaBr(new Date())!, em30 = somaDias(hoje, 30), mesAtual = hoje.slice(0, 7);
  const inicio = new Date(`${mesAtual}-15T12:00:00Z`);
  inicio.setUTCMonth(inicio.getUTCMonth() - 2); // dois meses antes, para comparar
  const caixa = await getMonthlyCashflow(inicio.toISOString().slice(0, 7), meses + 2, normalizarEscopo(escopo));
  const aberto: { cliente: string | null; descricao: string; valor: number; vencimento: string | null }[] = (await montarAReceber())
    .filter((r: any) => !r.recebido)
    .map((r: any) => ({ cliente: r.cliente, descricao: r.descricao, valor: reais(Number(r.seu ?? r.valor) || 0), vencimento: diaDe(r.vencimento) }))
    .sort((a: any, b: any) => String(a.vencimento).localeCompare(String(b.vencimento)));
  const grupo = (l: typeof aberto) => ({ total: reais(l.reduce((s, x) => s + x.valor, 0)), quantidade: l.length, itens: l.slice(0, 30) });
  return {
    hoje, mes_atual: mesAtual, escopo: caixa.escopo,
    meses: caixa.meses.map((m: any) => ({
      mes: m.mes, entrou: m.entrada_realizado, entrada_prevista: m.entrada_previsto, saiu: m.saida_realizado, saida_prevista: m.saida_previsto,
      saldo: m.saldo_realizado, saldo_previsto: m.saldo_previsto,
    })),
    a_receber: {
      observacao: 'parte do escritório, sem a parte do parceiro',
      vencido: grupo(aberto.filter((r) => r.vencimento && r.vencimento < hoje)),
      proximos_30_dias: grupo(aberto.filter((r) => r.vencimento && r.vencimento >= hoje && r.vencimento <= em30)),
      sem_data: grupo(aberto.filter((r) => !r.vencimento)),
    },
  };
}
