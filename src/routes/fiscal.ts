import { Router, Request, Response } from 'express';
import {
  resumoFiscal, carregarEmitentes, salvarEmitente, salvarClassificacao, csvContador,
  carregarAjusteAliquotas, avisarFechamentoFiscal,
} from '../services/fiscal/fiscalMysql';
import { aliquotasDoAno } from '../services/fiscal/regrasFiscais';
import { db } from '../config/database';

/**
 * Reforma tributária (CBS/IBS) — Financeiro → Impostos (reforma).
 * Pesquisa: docs/pesquisas/2026-12-17-reforma-tributaria-advocacia.md
 * Gravações aqui passam pela trava do Claude (acessoClaude: '/api/fiscal').
 */
const router = Router();
const mesValido = (v: unknown) => (/^\d{4}-\d{2}$/.test(String(v)) ? String(v) : new Date().toISOString().slice(0, 7));
const isAdmin = (req: Request) => (req as any).user?.role === 'admin';

router.get('/resumo', async (req: Request, res: Response) => {
  res.json(await resumoFiscal(mesValido(req.query.mes)));
});

router.get('/emitentes', async (_req: Request, res: Response) => {
  const extra = await carregarAjusteAliquotas();
  const anos = [2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033].map((a) => aliquotasDoAno(a, extra));
  res.json({ emitentes: await carregarEmitentes(), aliquotas: anos });
});

router.put('/emitentes/:id', async (req: Request, res: Response) => {
  if (!isAdmin(req)) { res.status(403).json({ error: 'Só o administrador muda o perfil fiscal.' }); return; }
  try { await salvarEmitente(Number(req.params.id), req.body || {}); res.json({ ok: true }); }
  catch (e: any) { res.status(400).json({ error: e.message }); }
});

// Troca de alíquota quando sair norma nova: { "2029": { "cbs": 10.5, "ibs": 1.8 } }
router.put('/aliquotas', async (req: Request, res: Response) => {
  if (!isAdmin(req)) { res.status(403).json({ error: 'Só o administrador muda as alíquotas.' }); return; }
  const limpo: Record<string, { cbs?: number; ibs?: number }> = {};
  for (const [ano, v] of Object.entries(req.body || {})) {
    if (!/^20\d{2}$/.test(ano)) continue;
    const o: any = v || {};
    const n = (x: any) => (x === '' || x === null || x === undefined || isNaN(Number(x)) ? undefined : Math.max(0, Math.min(50, Number(x))));
    limpo[ano] = { ...(n(o.cbs) !== undefined ? { cbs: n(o.cbs) } : {}), ...(n(o.ibs) !== undefined ? { ibs: n(o.ibs) } : {}) };
  }
  await db.query(
    `INSERT INTO office_settings (setting_key, setting_value) VALUES ('fiscal_aliquotas', ?)
     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`, [JSON.stringify(limpo)]);
  res.json({ ok: true, aliquotas: limpo });
});

// Correção de um recebimento (fonte = origem do A Receber) ou despesa (fonte = 'despesa').
router.patch('/classificacao/:fonte/:id', async (req: Request, res: Response) => {
  try {
    const b = req.body || {};
    const patch: any = {};
    for (const k of ['emitente_id', 'natureza', 'nfse_numero', 'com_credito']) if (k in b) patch[k] = b[k];
    await salvarClassificacao(String(req.params.fonte), Number(req.params.id), patch, (req as any).user?.id ?? null);
    res.json({ ok: true });
  } catch (e: any) { res.status(400).json({ error: e.message }); }
});

router.get('/contador.csv', async (req: Request, res: Response) => {
  const mes = mesValido(req.query.mes);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="impostos-${mes}.csv"`);
  res.send(await csvContador(mes));
});

// Rodar o aviso mensal à mão (só administrador; vai para o WhatsApp do escritório).
router.post('/aviso-mensal', async (req: Request, res: Response) => {
  if (!isAdmin(req)) { res.status(403).json({ error: 'Só o administrador.' }); return; }
  res.json(await avisarFechamentoFiscal());
});

export default router;
