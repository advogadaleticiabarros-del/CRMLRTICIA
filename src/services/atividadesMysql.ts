import type { Request, Response, NextFunction } from 'express';
import { db } from '../config/database';
import {
  classificarAtividade, idsDoCaminho, minutoDe, montarPainel, desempenhoFerramentas, nomeDeFerramenta,
  PAPEIS_MEDIDOS, ROTULOS, type Origem,
} from './atividades';

/**
 * Contador de atividades e tempo trabalhado: gravação e leitura no banco
 * (regras em atividades.ts, tabelas na migration 200).
 *
 * Desempenho: a gravação acontece DEPOIS da resposta (res.on('finish')), sem
 * atrasar ninguém; o minuto é gravado no máximo uma vez por pessoa, minuto e
 * origem (memória), e erro de gravação nunca derruba o pedido.
 */

const ultimoMinuto = new Map<string, { t: number; caso: number | null }>();

async function gravarMinuto(userId: number, origem: Origem, quando: Date, caseId: number | null): Promise<void> {
  const t = minutoDe(quando).getTime();
  const chave = `${userId}:${origem}`;
  const ultimo = ultimoMinuto.get(chave);
  if (ultimo && ultimo.t === t && (caseId == null || ultimo.caso === caseId)) return;
  ultimoMinuto.set(chave, { t, caso: caseId ?? ultimo?.caso ?? null });
  if (ultimoMinuto.size > 5000) ultimoMinuto.clear();
  await db.query(
    `INSERT INTO atividade_minutos (user_id, minuto, origem, case_id) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE case_id = COALESCE(VALUES(case_id), case_id)`,
    [userId, new Date(t), origem, caseId],
  );
}

/** Middleware: registra o que a equipe faz, pela tela ou pelo Claude. Montado antes das rotas da API. */
export function registrarAtividade(req: Request, res: Response, next: NextFunction): void {
  const inicio = Date.now();
  res.on('finish', () => {
    const u = req.user;
    if (!u || !PAPEIS_MEDIDOS.includes(u.role) || res.statusCode >= 500) return;
    const origem: Origem = req.viaClaude ? 'claude' : 'tela';
    const caminho = req.originalUrl;
    const ok = res.statusCode < 400;
    const classe = ok ? classificarAtividade(req.method, caminho) : null;
    const ferramenta = req.viaClaude ? nomeDeFerramenta(req.headers['x-claude-ferramenta']) : null;
    const { caseId, clientId } = idsDoCaminho(caminho);
    const agora = new Date();
    const tarefas: Promise<unknown>[] = [];
    // Tempo: toda gravação conta; do Claude, também a consulta (foi a pessoa que pediu).
    if (ok && (classe || req.viaClaude)) tarefas.push(gravarMinuto(u.id, origem, agora, caseId));
    // Evento: gravação (produção) ou chamada de ferramenta do Claude (desempenho do MCP).
    if (classe || ferramenta) {
      tarefas.push(db.query(
        `INSERT INTO atividade_eventos (user_id, ocorreu_em, origem, tipo, acao, status, case_id, client_id, ferramenta, duracao_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [u.id, agora, origem, classe ? classe.tipo : 'consulta', (classe?.acao || `${req.method} ${caminho.split('?')[0]}`).slice(0, 120),
          res.statusCode, caseId, clientId, ferramenta, Math.min(Date.now() - inicio, 4_000_000_000)],
      ));
    }
    Promise.all(tarefas).catch(() => { /* contador é best-effort: nunca atrapalha o trabalho */ });
  });
  next();
}

/** Sinal da tela: a pessoa está mexendo (mouse ou teclado) nesta aba. */
export async function marcarPresenca(userId: number, caseId: number | null): Promise<void> {
  await gravarMinuto(userId, 'tela', new Date(), caseId);
}

export interface Periodo { de: string; ate: string } // AAAA-MM-DD, dias locais, inclusive

/** Limites UTC de um período em dias locais (UTC-3). */
function limitesUtc(p: Periodo): [Date, Date] {
  const ini = new Date(`${p.de}T03:00:00.000Z`);
  const fim = new Date(new Date(`${p.ate}T03:00:00.000Z`).getTime() + 24 * 3600_000);
  return [ini, fim];
}
const diasDoPeriodo = (p: Periodo) => Math.max(1, Math.round((limitesUtc(p)[1].getTime() - limitesUtc(p)[0].getTime()) / 86_400_000));

export async function painelDaPessoa(userId: number, p: Periodo) {
  const [ini, fim] = limitesUtc(p);
  const [[minutos], [eventos], [ajustes], [prazos], [[vencidos]]] = await Promise.all([
    db.query('SELECT minuto, origem, case_id FROM atividade_minutos WHERE user_id = ? AND minuto >= ? AND minuto < ?', [userId, ini, fim]),
    db.query("SELECT tipo, origem, case_id FROM atividade_eventos WHERE user_id = ? AND ocorreu_em >= ? AND ocorreu_em < ? AND tipo <> 'consulta' AND status < 400", [userId, ini, fim]),
    db.query('SELECT id, dia, minutos, tipo, case_id, descricao FROM atividade_ajustes WHERE user_id = ? AND dia BETWEEN ? AND ? ORDER BY dia, id', [userId, p.de, p.ate]),
    db.query("SELECT cumprido_em, deadline_date FROM deadlines WHERE user_id = ? AND status = 'cumprido' AND cumprido_em >= ? AND cumprido_em < ?", [userId, ini, fim]),
    db.query("SELECT COUNT(*) AS n FROM deadlines WHERE user_id = ? AND status = 'pendente' AND deadline_date < NOW()", [userId]),
  ]) as any;
  const painel = montarPainel({
    minutos: minutos.map((m: any) => ({ minuto: new Date(m.minuto), origem: m.origem, caseId: m.case_id })),
    eventos: eventos.map((e: any) => ({ tipo: e.tipo, origem: e.origem, caseId: e.case_id })),
    ajustes: ajustes.map((a: any) => ({ minutos: a.minutos, tipo: a.tipo, caseId: a.case_id, dia: diaIso(a.dia) })),
    prazos: prazos.map((x: any) => ({ cumpridoEm: x.cumprido_em ? new Date(x.cumprido_em) : null, vencimento: new Date(x.deadline_date) })),
    prazosVencidosAbertos: Number(vencidos?.n || 0),
    dias: diasDoPeriodo(p),
  });
  // Nome dos casos com mais tempo (os 10 primeiros), para o painel e o Claude.
  const top = painel.tempo.porCaso.slice(0, 10);
  if (top.length) {
    const [casos] = await db.query(
      `SELECT c.id, c.title, c.case_number, cl.name AS cliente FROM cases c LEFT JOIN clients cl ON cl.id = c.client_id WHERE c.id IN (?)`,
      [top.map((c) => c.caseId)],
    ) as any;
    const porId = new Map(casos.map((c: any) => [c.id, c]));
    painel.tempo.porCaso = top.map((c) => {
      const x: any = porId.get(c.caseId);
      return { ...c, titulo: x?.title || null, numero: x?.case_number || null, cliente: x?.cliente || null };
    }) as any;
  }
  return {
    ...painel,
    rotulos: ROTULOS,
    ajustes: ajustes.map((a: any) => ({ id: a.id, dia: diaIso(a.dia), minutos: a.minutos, tipo: a.tipo, caseId: a.case_id, descricao: a.descricao })),
    periodo: p,
  };
}

function diaIso(d: unknown): string {
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  return String(d).slice(0, 10);
}

/** Visão da administração: o resumo de cada pessoa da equipe. */
export async function painelDaEquipe(p: Periodo) {
  const [pessoas] = await db.query(
    `SELECT id, name, role FROM users WHERE active = 1 AND role IN (?) ORDER BY name`, [PAPEIS_MEDIDOS],
  ) as any;
  const linhas = await Promise.all(pessoas.map(async (u: any) => {
    const x = await painelDaPessoa(u.id, p);
    return {
      userId: u.id, nome: u.name, papel: u.role,
      minutosTotal: x.tempo.minutosTotal, mediaPorDia: x.tempo.mediaPorDiaTrabalhado, diasTrabalhados: x.tempo.diasTrabalhados,
      atividades: x.producao.total, pecas: x.producao.porTipo.peca || 0, viaClaude: x.producao.viaClaude,
      prazosNoPrazo: x.prazos.percentualNoPrazo, prazosVencidosAbertos: x.prazos.vencidosAbertos,
      atividadesPorHora: x.eficiencia.atividadesPorHora, percentualEmCasos: x.tempo.percentualEmCasos,
    };
  }));
  return { periodo: p, equipe: linhas };
}

/** Desempenho das ferramentas do Claude no período (alta performance do MCP). */
export async function desempenhoDoClaude(p: Periodo) {
  const [ini, fim] = limitesUtc(p);
  const [linhas] = await db.query(
    'SELECT ferramenta, duracao_ms, status FROM atividade_eventos WHERE ferramenta IS NOT NULL AND ocorreu_em >= ? AND ocorreu_em < ? LIMIT 50000',
    [ini, fim],
  ) as any;
  return desempenhoFerramentas(linhas.map((l: any) => ({ ferramenta: l.ferramenta, duracaoMs: Number(l.duracao_ms) || 0, status: l.status })));
}

export const TIPOS_AJUSTE = ['audiencia', 'reuniao', 'diligencia', 'atendimento', 'peca', 'estudo', 'deslocamento', 'outro'];

export async function lancarAjuste(a: {
  userId: number; dia: string; minutos: number; tipo: string; caseId: number | null; descricao: string | null; criadoPor: number;
}): Promise<number> {
  const [r] = await db.query(
    'INSERT INTO atividade_ajustes (user_id, dia, minutos, tipo, case_id, descricao, criado_por) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [a.userId, a.dia, a.minutos, a.tipo, a.caseId, a.descricao, a.criadoPor],
  ) as any;
  return r.insertId;
}

/** Apaga um ajuste: o dono apaga o seu; a administração, qualquer um. */
export async function apagarAjuste(id: number, quem: { id: number; role: string }): Promise<boolean> {
  const [r] = await db.query(
    quem.role === 'admin' ? 'DELETE FROM atividade_ajustes WHERE id = ?' : 'DELETE FROM atividade_ajustes WHERE id = ? AND user_id = ?',
    quem.role === 'admin' ? [id] : [id, quem.id],
  ) as any;
  return r.affectedRows > 0;
}
