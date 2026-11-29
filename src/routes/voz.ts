import { Router, Request, Response } from 'express';

/**
 * Assistente de voz (29/11/2026). O navegador manda o texto já reconhecido;
 * a resposta sai do banco (assistenteVoz.ts). Só leitura. Equipe interna
 * (parceiro externo não entra: mesma regra do WhatsApp, por LGPD).
 */
const router = Router();

/** No máximo 30 perguntas por minuto por pessoa (protege o banco e a reserva de IA). */
const LIMITE = 30;
const janelas = new Map<number, { inicio: number; n: number }>();
export function dentroDoLimite(userId: number, agora = Date.now()): boolean {
  const j = janelas.get(userId);
  if (!j || agora - j.inicio > 60_000) { janelas.set(userId, { inicio: agora, n: 1 }); return true; }
  j.n += 1;
  return j.n <= LIMITE;
}

const idOuNulo = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };

router.post('/perguntar', async (req: Request, res: Response) => {
  const user = req.user!;
  if (!dentroDoLimite(user.id)) { res.status(429).json({ error: 'Muitas perguntas em sequência. Espere alguns segundos.' }); return; }
  const pergunta = String(req.body?.pergunta || '').slice(0, 500);
  const ctx = req.body?.contexto || {};
  try {
    const { perguntarAoCrm } = await import('../services/assistenteVozMysql');
    const r = await perguntarAoCrm(pergunta, { id: user.id, role: user.role, name: user.name }, {
      cliente_id: idOuNulo(ctx.cliente_id), caso_id: idOuNulo(ctx.caso_id),
    });
    res.json(r);
  } catch (e: any) {
    console.error('[voz] erro ao responder:', e?.message || e);
    res.status(500).json({ error: 'Não consegui consultar o CRM agora.', fala: 'Não consegui consultar o CRM agora. Tente de novo em instantes.' });
  }
});

export default router;
