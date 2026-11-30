import { Router, Request, Response } from 'express';
import { trimestreDe, parseTrimestre } from '../../services/okrTrimestre';
import { relatorioOkr, salvarMetaOkr } from '../../services/okrTrimestreMysql';

const router = Router();

// GET /api/dashboards/okr?trimestre=2026-T4 — objetivos e resultados-chave do trimestre
// (sem o parâmetro, o trimestre de hoje).
router.get('/', async (req: Request, res: Response) => {
  const pedido = String(req.query.trimestre || '');
  const t = pedido ? parseTrimestre(pedido) : trimestreDe(new Date());
  if (!t) { res.status(400).json({ error: 'Trimestre inválido (use 2026-T4)' }); return; }
  try {
    res.json(await relatorioOkr(t));
  } catch (err) {
    console.error('[okr]', (err as Error).message);
    res.status(500).json({ error: 'Erro ao calcular os OKRs' });
  }
});

// PUT /api/dashboards/okr/meta — { trimestre, chave, meta } (meta null volta à padrão). Só administrador.
router.put('/meta', async (req: Request, res: Response) => {
  const user = (req as any).user;
  if (user?.role !== 'admin') { res.status(403).json({ error: 'Só o administrador muda as metas' }); return; }
  const { trimestre, chave, meta } = req.body || {};
  const t = parseTrimestre(String(trimestre || ''));
  if (!t) { res.status(400).json({ error: 'Trimestre inválido' }); return; }
  const valor = meta === null || meta === '' ? null : Number(meta);
  if (valor !== null && (!Number.isFinite(valor) || valor < 0 || valor > 1e9)) { res.status(400).json({ error: 'Meta inválida' }); return; }
  try {
    await salvarMetaOkr(t.id, String(chave || ''), valor, user.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

export default router;
