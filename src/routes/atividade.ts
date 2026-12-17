import { Router, Request, Response } from 'express';
import {
  marcarPresenca, painelDaPessoa, painelDaEquipe, desempenhoDoClaude, lancarAjuste, apagarAjuste, TIPOS_AJUSTE, type Periodo,
} from '../services/atividadesMysql';
import { PAPEIS_MEDIDOS } from '../services/atividades';

/**
 * Contador de atividades e tempo trabalhado (17/12/2026).
 *   POST   /api/atividade/presenca            { case_id? }  sinal da tela (mouse/teclado nesta aba)
 *   GET    /api/atividade/painel?de&ate&user_id          o painel; user_id de outra pessoa só para admin
 *   GET    /api/atividade/equipe?de&ate                  resumo de cada pessoa (admin)
 *   GET    /api/atividade/claude?de&ate                  desempenho das ferramentas do Claude (admin)
 *   POST   /api/atividade/ajustes  { dia, minutos, tipo, case_id?, descricao?, user_id? }
 *   DELETE /api/atividade/ajustes/:id
 * Decisão da Jessica: cada pessoa vê o seu; a administração vê todos.
 */
const router = Router();

const DIA = /^\d{4}-\d{2}-\d{2}$/;
function hojeLocal(): string { return new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10); }

/** Período pedido; padrão: os últimos 7 dias. No máximo 1 ano. */
function periodo(req: Request): Periodo | null {
  const ate = String(req.query.ate || hojeLocal());
  const de = String(req.query.de || new Date(new Date(`${ate}T12:00:00Z`).getTime() - 6 * 86_400_000).toISOString().slice(0, 10));
  if (!DIA.test(de) || !DIA.test(ate) || de > ate) return null;
  if ((Date.parse(ate) - Date.parse(de)) / 86_400_000 > 366) return null;
  return { de, ate };
}

const ehAdmin = (req: Request) => req.user?.role === 'admin';
const idOuNull = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };

router.post('/presenca', async (req: Request, res: Response) => {
  if (!PAPEIS_MEDIDOS.includes(req.user!.role)) { res.status(204).end(); return; }
  try { await marcarPresenca(req.user!.id, idOuNull(req.body?.case_id)); } catch { /* best-effort */ }
  res.status(204).end();
});

router.get('/painel', async (req: Request, res: Response) => {
  const p = periodo(req);
  if (!p) { res.status(400).json({ error: 'Período inválido (use de e ate no formato AAAA-MM-DD, até 1 ano).' }); return; }
  const pedido = idOuNull(req.query.user_id);
  if (pedido && pedido !== req.user!.id && !ehAdmin(req)) { res.status(403).json({ error: 'Cada pessoa vê só o próprio painel.' }); return; }
  res.json(await painelDaPessoa(pedido || req.user!.id, p));
});

router.get('/equipe', async (req: Request, res: Response) => {
  if (!ehAdmin(req)) { res.status(403).json({ error: 'Só a administração vê a equipe.' }); return; }
  const p = periodo(req);
  if (!p) { res.status(400).json({ error: 'Período inválido.' }); return; }
  res.json(await painelDaEquipe(p));
});

router.get('/claude', async (req: Request, res: Response) => {
  if (!ehAdmin(req)) { res.status(403).json({ error: 'Só a administração vê o desempenho do Claude.' }); return; }
  const p = periodo(req);
  if (!p) { res.status(400).json({ error: 'Período inválido.' }); return; }
  res.json({ periodo: p, ferramentas: await desempenhoDoClaude(p) });
});

router.post('/ajustes', async (req: Request, res: Response) => {
  const b = req.body || {};
  const dia = String(b.dia || '');
  const minutos = Number(b.minutos);
  const tipo = String(b.tipo || '');
  if (!DIA.test(dia) || dia > hojeLocal()) { res.status(400).json({ error: 'Informe o dia (AAAA-MM-DD), até hoje.' }); return; }
  if (!Number.isInteger(minutos) || minutos < 1 || minutos > 960) { res.status(400).json({ error: 'Minutos entre 1 e 960 (16 horas).' }); return; }
  if (!TIPOS_AJUSTE.includes(tipo)) { res.status(400).json({ error: `Tipo inválido. Use: ${TIPOS_AJUSTE.join(', ')}.` }); return; }
  const dono = idOuNull(b.user_id) || req.user!.id;
  if (dono !== req.user!.id && !ehAdmin(req)) { res.status(403).json({ error: 'Cada pessoa lança só o próprio tempo.' }); return; }
  const id = await lancarAjuste({
    userId: dono, dia, minutos, tipo, caseId: idOuNull(b.case_id),
    descricao: b.descricao ? String(b.descricao).slice(0, 255) : null, criadoPor: req.user!.id,
  });
  res.status(201).json({ id });
});

router.delete('/ajustes/:id', async (req: Request, res: Response) => {
  const id = idOuNull(req.params.id);
  if (!id) { res.status(400).json({ error: 'Ajuste inválido.' }); return; }
  const ok = await apagarAjuste(id, req.user!);
  res.status(ok ? 200 : 404).json(ok ? { success: true } : { error: 'Ajuste não encontrado.' });
});

export default router;
