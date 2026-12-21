/**
 * Fechamento financeiro do mês (pedido da Jessica, 21/12/2026):
 * "O financeiro sempre precisa estar 100% correto e consolidado, preciso de
 * lembretes para lançar as faturas do cartão, e preciso lançar o extrato
 * bancário, todo dia 01 de cada mês."
 *
 * Dia 1º: cria a tarefa do mês anterior e avisa o escritório no WhatsApp.
 * Dias 5 e 10: avisa de novo só se a tarefa continuar aberta.
 * O aviso vai só para o número do escritório (destinoWhatsappPessoal), nunca a cliente.
 * Processo do fechamento: skill `separar-extrato-bancario`.
 */
import { db } from '../config/database';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** 'YYYY-MM' do mês anterior à data (YYYY-MM-DD). */
export function mesDeReferencia(hojeISO: string): string {
  const [a, m] = hojeISO.split('-').map(Number);
  const ano = m === 1 ? a - 1 : a;
  const mes = m === 1 ? 12 : m - 1;
  return `${ano}-${String(mes).padStart(2, '0')}`;
}

export function nomeDoMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number);
  return `${MESES[m - 1]}/${a}`;
}

export function tituloTarefaFechamento(mes: string): string {
  return `Fechamento financeiro de ${nomeDoMes(mes)}: extrato bancário e faturas do cartão`;
}

/** Dia 1 sempre (se ainda não concluiu); dias 5 e 10 só com a tarefa aberta. */
export function deveLembrar(dia: number, statusTarefa: string | null): boolean {
  if (statusTarefa === 'concluida' || statusTarefa === 'cancelada') return false;
  return dia === 1 || dia === 5 || dia === 10;
}

export function textoLembreteFechamento(p: { mes: string; extratoNoCrm: number; insistencia: boolean }): string {
  const nome = nomeDoMes(p.mes);
  const linhas = [
    p.insistencia
      ? `📌 *Fechamento financeiro de ${nome}*: ainda não foi concluído.`
      : `📌 *Fechamento financeiro de ${nome}*`,
    '',
    'Para o financeiro ficar 100% certo e consolidado, falta lançar:',
    `1. *Extrato bancário* de ${nome}: no app do Nubank, Extrato → Exportar → OFX (ou PDF), e salvar em Downloads.`,
    `2. *Faturas do cartão* de ${nome}: baixar o PDF de cada cartão e salvar em Downloads, para separar escritório e pessoal.`,
    '',
    p.extratoNoCrm > 0
      ? `No CRM já há ${p.extratoNoCrm} movimentações do extrato de ${nome}.`
      : `O CRM ainda não tem nenhuma movimentação do extrato de ${nome}.`,
    'Depois de salvar, peça ao Claude: "lance o extrato e as faturas do mês". Ao terminar, marque a tarefa do fechamento como concluída.',
  ];
  return linhas.join('\n');
}

const hojeBrasilia = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);

export async function lembrarFechamentoMensal(hojeISO = hojeBrasilia()): Promise<{ mes: string; tarefa: 'criada' | 'existente' | 'nenhuma'; enviado: boolean }> {
  const mes = mesDeReferencia(hojeISO);
  const dia = Number(hojeISO.slice(8, 10));
  const titulo = tituloTarefaFechamento(mes);

  const [[tarefa]] = await db.query('SELECT id, status FROM tasks WHERE title = ? ORDER BY id DESC LIMIT 1', [titulo]) as any;
  if (!deveLembrar(dia, tarefa?.status ?? null)) return { mes, tarefa: tarefa ? 'existente' : 'nenhuma', enviado: false };

  let situacao: 'criada' | 'existente' = 'existente';
  if (!tarefa) {
    const [[admin]] = await db.query("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1") as any;
    if (admin) {
      await db.query(
        `INSERT INTO tasks (user_id, title, description, due_date, priority, status)
         VALUES (?, ?, ?, ?, 'alta', 'pendente')`,
        [admin.id, titulo,
         `Lançar no CRM o extrato bancário e as faturas do cartão de ${nomeDoMes(mes)} (skill separar-extrato-bancario). O financeiro só fecha com os dois lançados e conferidos.`,
         new Date(`${hojeISO.slice(0, 8)}05T18:00:00-03:00`)]
      );
      situacao = 'criada';
    }
  }

  const [[ext]] = await db.query(
    "SELECT COUNT(*) AS n FROM cashflow_entries WHERE origin = 'extrato_nubank' AND DATE_FORMAT(COALESCE(paid_at, due_date), '%Y-%m') = ?",
    [mes]
  ).catch(() => [[{ n: 0 }]]) as any;

  const { sendText } = await import('./uazapiInstance');
  const { destinoWhatsappPessoal } = await import('./destinoWhatsappPessoal');
  const destino = await destinoWhatsappPessoal();
  const texto = textoLembreteFechamento({ mes, extratoNoCrm: Number(ext?.n || 0), insistencia: dia !== 1 });
  const ok = await sendText(destino, texto, 'Automático — fechamento financeiro do mês').catch(() => false);
  return { mes, tarefa: situacao, enviado: !!ok };
}
