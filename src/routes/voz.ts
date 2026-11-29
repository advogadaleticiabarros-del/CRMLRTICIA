import express, { Router, Request, Response } from 'express';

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
/** Últimas trocas da conversa (para "e os prazos dela?"), saneadas. */
function lerHistorico(v: unknown): Array<{ pergunta: string; fala: string }> {
  let lista: unknown = v;
  if (typeof v === 'string') { try { lista = JSON.parse(v); } catch { return []; } }
  if (!Array.isArray(lista)) return [];
  return lista.slice(-4).map((t: any) => ({ pergunta: String(t?.pergunta || '').slice(0, 300), fala: String(t?.fala || '').slice(0, 500) })).filter((t) => t.pergunta);
}

router.post('/perguntar', async (req: Request, res: Response) => {
  const user = req.user!;
  if (!dentroDoLimite(user.id)) { res.status(429).json({ error: 'Muitas perguntas em sequência. Espere alguns segundos.' }); return; }
  const pergunta = String(req.body?.pergunta || '').slice(0, 500);
  const ctx = req.body?.contexto || {};
  try {
    const { perguntarAoCrm } = await import('../services/assistenteVozMysql');
    const r = await perguntarAoCrm(pergunta, { id: user.id, role: user.role, name: user.name }, {
      cliente_id: idOuNulo(ctx.cliente_id), caso_id: idOuNulo(ctx.caso_id),
    }, lerHistorico(req.body?.historico));
    res.json(r);
  } catch (e: any) {
    console.error('[voz] erro ao responder:', e?.message || e);
    res.status(500).json({ error: 'Não consegui consultar o CRM agora.', fala: 'Não consegui consultar o CRM agora. Tente de novo em instantes.' });
  }
});

/**
 * Fala gravada pela tela (Firefox e navegadores sem reconhecimento confiável): transcreve
 * com o Whisper da Groq (o mesmo dos áudios do WhatsApp; não usa a OpenAI) e já responde.
 * O áudio não é guardado.
 */
router.post('/falar', express.raw({ type: ['audio/*', 'video/webm'], limit: '6mb' }), async (req: Request, res: Response) => {
  const user = req.user!;
  if (!dentroDoLimite(user.id)) { res.status(429).json({ error: 'Muitas perguntas em sequência. Espere alguns segundos.' }); return; }
  const dados = Buffer.isBuffer(req.body) ? req.body : null;
  if (!dados || dados.length < 800) { res.json({ fala: 'Não ouvi nada. Toque de novo e fale.', detalhes: [], links: [], entendeu: 'nao', contexto: {} }); return; }
  const mime = String(req.headers['content-type'] || 'audio/webm').split(';')[0];
  const ext = /ogg/.test(mime) ? 'ogg' : /mp4|m4a|aac/.test(mime) ? 'm4a' : /wav/.test(mime) ? 'wav' : 'webm';
  try {
    const { transcreverAudio } = await import('../services/whatsappTranscricao');
    const t = await transcreverAudio({ id: 0, file_name: `fala.${ext}`, mime: mime.startsWith('video/') ? 'audio/webm' : mime, data: dados });
    const { transcricaoValida, semPalavraDeAtivacao } = await import('../services/assistenteVoz');
    const pergunta = t.ok ? transcricaoValida(semPalavraDeAtivacao(t.texto)) : null;
    if (!pergunta) {
      if (!t.ok) console.error('[voz] transcrição falhou:', t.erro);
      res.json({ fala: t.ok ? 'Não entendi o que você disse. Pode repetir?' : 'Não consegui entender o áudio agora. Tente de novo ou digite a pergunta.', detalhes: [], links: [], entendeu: 'nao', contexto: {} });
      return;
    }
    const { perguntarAoCrm } = await import('../services/assistenteVozMysql');
    const r = await perguntarAoCrm(pergunta, { id: user.id, role: user.role, name: user.name }, {
      cliente_id: idOuNulo(req.query.cliente_id), caso_id: idOuNulo(req.query.caso_id),
    }, lerHistorico(req.headers['x-voz-historico'] ? Buffer.from(String(req.headers['x-voz-historico']), 'base64').toString('utf8') : null));
    res.json({ ...r, pergunta });
  } catch (e: any) {
    console.error('[voz] erro ao ouvir:', e?.message || e);
    res.status(500).json({ error: 'Não consegui consultar o CRM agora.', fala: 'Não consegui consultar o CRM agora. Tente de novo em instantes.' });
  }
});

export default router;
