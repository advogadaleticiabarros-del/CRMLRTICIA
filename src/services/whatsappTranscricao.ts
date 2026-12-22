// Transcrição de áudio (Whisper/Groq) e descrição de imagem (Gemini Vision)
// das mensagens de WhatsApp recebidas — usado tanto pelos botões manuais
// quanto pelo orquestrador automático chamado pelo botão de Resumo.

import { db } from '../config/database';
import { aiExtractFromFile } from './aiAssistant';
import { registrarUsoIa } from './usoIa';
import { TEMPO_IA_MS, sinalIa, lerJsonIa } from './iaHttp';

export interface MediaRow {
  id: number;
  file_name: string;
  mime: string;
  data: Buffer;
}

export type TranscricaoResultado = { ok: true; texto: string } | { ok: false; erro: string };

/**
 * Quanto esperar quando o Groq responde 429. Usa o cabeçalho Retry-After ou o
 * "try again in 6s" / "1m2.5s" da mensagem; sem pista, 10 s. Arredonda para cima
 * e soma 1 s de folga.
 */
export function segundosParaTentarDeNovo(retryAfter: string | null | undefined, mensagem?: string): number {
  const h = Number(retryAfter);
  if (retryAfter && Number.isFinite(h) && h >= 0) return Math.ceil(h) + 1;
  const m = /try again in\s+(?:(\d+)m)?\s*(?:([\d.]+)s)?/i.exec(String(mensagem || ''));
  if (m && (m[1] || m[2])) return Math.ceil(Number(m[1] || 0) * 60 + Number(m[2] || 0)) + 1;
  return 10;
}

/**
 * Janela deslizante: no máximo `max` chamadas a cada `janelaMs`. O Groq gratuito
 * aceita 10 transcrições por minuto; o CRM usa 9 para sobrar uma de folga.
 * `agora` e `dormir` são injetáveis para teste.
 */
export function criarLimitador(max: number, janelaMs: number,
  agora: () => number = Date.now, dormir: (ms: number) => Promise<void> = (ms) => new Promise((ok) => setTimeout(ok, ms))) {
  const chamadas: number[] = [];
  let fila: Promise<void> = Promise.resolve();
  return {
    esperarVaga(): Promise<void> {
      const vez = fila.then(async () => {
        for (;;) {
          const t = agora();
          while (chamadas.length && t - chamadas[0] >= janelaMs) chamadas.shift();
          if (chamadas.length < max) { chamadas.push(t); return; }
          await dormir(janelaMs - (t - chamadas[0]) + 50);
        }
      });
      fila = vez.catch(() => {});
      return vez;
    },
  };
}

const limiteGroq = criarLimitador(9, 60_000);

/** Chama o Whisper (Groq) para transcrever um áudio/vídeo. NÃO grava no banco. */
export async function transcreverAudio(media: MediaRow): Promise<TranscricaoResultado> {
  const key = process.env.GROQ_API_KEY;
  if (!key) return { ok: false, erro: 'Transcrição requer GROQ_API_KEY configurada' };
  if (!String(media.mime).startsWith('audio/') && !String(media.mime).startsWith('video/')) {
    return { ok: false, erro: 'Este arquivo não é um áudio' };
  }
  try {
    let r: Response; let d: any;
    for (let tentativa = 0; ; tentativa++) {
      await limiteGroq.esperarVaga();
      const fd = new FormData();
      fd.append('file', new Blob([media.data], { type: media.mime }), media.file_name || 'audio.ogg');
      fd.append('model', 'whisper-large-v3');
      fd.append('language', 'pt');
      r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: fd as any,
        signal: sinalIa(TEMPO_IA_MS.normal),
      });
      d = await lerJsonIa(r);
      // Limite por minuto do Groq (22/12/2026): espera o tempo pedido e tenta de novo.
      if (r.status !== 429 || tentativa >= 2) break;
      const seg = segundosParaTentarDeNovo(r.headers.get('retry-after'), d?.error?.message);
      if (seg > 60) break;
      await new Promise((ok) => setTimeout(ok, seg * 1000));
    }
    if (!r.ok) return { ok: false, erro: d?.error?.message || 'Falha na transcrição' };
    registrarUsoIa('groq');
    const texto = String(d.text || '').trim();
    if (!texto) return { ok: false, erro: 'Não foi possível entender o áudio' };
    return { ok: true, texto };
  } catch (e: any) {
    return { ok: false, erro: e?.message || 'Falha na transcrição' };
  }
}

const INSTRUCAO_IMAGEM = 'Descreva em português, de forma objetiva e factual, o conteúdo '
  + 'desta imagem enviada por um cliente de escritório de advocacia. Se for documento, '
  + 'extraia os dados visíveis (nome, datas, valores, número de processo). Se for foto/print, '
  + 'descreva o que se vê. Não invente informação que não está na imagem. Máximo 500 caracteres.';

/** Descreve uma imagem via Gemini Vision. NÃO grava no banco. */
export async function descreverImagem(media: MediaRow): Promise<TranscricaoResultado> {
  if (!process.env.GEMINI_API_KEY) return { ok: false, erro: 'A leitura de imagens exige GEMINI_API_KEY' };
  const r = await aiExtractFromFile(media.data.toString('base64'), media.mime, INSTRUCAO_IMAGEM);
  if (!r.ok) return { ok: false, erro: r.message || 'Falha ao descrever a imagem' };
  const texto = String(r.text || '').trim();
  if (!texto) return { ok: false, erro: 'Não foi possível descrever a imagem' };
  return { ok: true, texto: texto.slice(0, 500) };
}

const TIPOS_DOCUMENTO = ['rg', 'ctps', 'comprovante_residencia', 'procuracao', 'outro'] as const;

const INSTRUCAO_CLASSIFICACAO = 'Classifique este documento/foto enviado por um cliente de escritório de '
  + 'advocacia em UMA destas categorias exatas, respondendo APENAS a palavra da categoria, sem mais nada: '
  + 'rg, ctps, comprovante_residencia, procuracao, outro. Se não tiver certeza, responda outro.';

/**
 * Classifica o tipo de um documento (imagem ou PDF) via Gemini Vision, para
 * preencher documents.type automaticamente. Best-effort: qualquer falha ou
 * resposta fora da lista fixa devolve null — quem chama mantém o valor atual
 * ('recebido') nesse caso, nunca quebra o salvamento do documento.
 */
export async function classificarTipoDocumento(media: MediaRow): Promise<string | null> {
  const mime = String(media.mime);
  if (!mime.startsWith('image/') && mime !== 'application/pdf') return null;
  if (!process.env.GEMINI_API_KEY) return null;
  try {
    const r = await aiExtractFromFile(media.data.toString('base64'), mime, INSTRUCAO_CLASSIFICACAO);
    if (!r.ok) return null;
    const valor = String(r.text || '').trim().toLowerCase();
    return (TIPOS_DOCUMENTO as readonly string[]).includes(valor) ? valor : null;
  } catch {
    return null;
  }
}

// Alerta os admins quando transcrição de áudio ou descrição de imagem falha —
// mesmo padrão throttled de avisarFalhaMidia (whatsapp-webhook.ts): antes essa
// falha só resultava em a mídia ficar sem o texto extraído, sem log nenhum
// visível pra usuária, nem no Painel de Saúde nem em aviso — só apareceria
// desconfiando por que uma conversa não tem transcrição. Throttle de 30min
// pra não spammar se a Groq/Gemini ficar instável por um tempo.
async function avisarFalhaTranscricao(tipo: 'audio' | 'imagem', erro: string): Promise<void> {
  const janela = Math.floor(Date.now() / (30 * 60 * 1000));
  const [dup] = await db.query(
    'INSERT IGNORE INTO sent_reminders (ref_key, channel) VALUES (?, ?)',
    [`wa_transcricao_falhou_${janela}`, 'sino']) as any;
  if (!dup.affectedRows) return;
  const [admins] = await db.query("SELECT id FROM users WHERE role = 'admin' AND active = 1") as any;
  for (const a of admins) {
    await db.query(
      `INSERT INTO notifications (user_id, title, message, notification_type, channel, scheduled_at, status)
       VALUES (?, ?, ?, 'whatsapp_transcricao_falhou', 'sistema', NOW(), 'pendente')`,
      [a.id, `⚠️ ${tipo === 'audio' ? 'Transcrição de áudio' : 'Leitura de imagem'} do WhatsApp falhou`,
       `Motivo: ${erro}. A mensagem ficou sem o texto extraído — confira no Painel de Saúde do WhatsApp.`]
    ).catch(() => {});
  }
}

const LIMITE_MIDIA_POR_CHAMADA = 15;

/**
 * Antes de gerar o resumo da conversa, garante que todo áudio e toda foto
 * pendentes (ainda sem transcrição/descrição gravada no body) sejam
 * processados — para o resumo por IA "enxergar" esse conteúdo sem precisar de
 * cliques manuais item a item. Falha individual não interrompe os demais.
 */
export async function garantirMidiaTranscrita(phone: string): Promise<void> {
  const [pendentes] = await db.query(
    `SELECT w.id AS msg_id, w.media_id, wm.mime, wm.file_name, wm.data
       FROM whatsapp_messages w
       JOIN whatsapp_media wm ON wm.id = w.media_id
      WHERE w.phone = ?
        AND w.body NOT LIKE '%📝 Transcrição:%'
        AND w.body NOT LIKE '%🖼️ Descrição:%'
      ORDER BY w.msg_time DESC
      LIMIT ?`, [phone, LIMITE_MIDIA_POR_CHAMADA]) as any;

  for (const row of pendentes) {
    const media: MediaRow = { id: row.media_id, file_name: row.file_name, mime: row.mime, data: row.data };
    try {
      if (String(row.mime).startsWith('audio/') || String(row.mime).startsWith('video/')) {
        const r = await transcreverAudio(media);
        if (r.ok) {
          await db.query(
            "UPDATE whatsapp_messages SET body = CONCAT(body, '\n📝 Transcrição: ', ?) WHERE id = ? AND body NOT LIKE '%📝 Transcrição:%'",
            [r.texto.slice(0, 3000), row.msg_id]);
        } else {
          await avisarFalhaTranscricao('audio', r.erro).catch(() => {});
        }
      } else if (String(row.mime).startsWith('image/')) {
        const r = await descreverImagem(media);
        if (r.ok) {
          await db.query(
            "UPDATE whatsapp_messages SET body = CONCAT(body, '\n🖼️ Descrição: ', ?) WHERE id = ? AND body NOT LIKE '%🖼️ Descrição:%'",
            [r.texto, row.msg_id]);
        } else {
          await avisarFalhaTranscricao('imagem', r.erro).catch(() => {});
        }
      }
      // outros mimes (pdf, vcard etc.) são ignorados — fora de escopo
    } catch {
      // falha individual não interrompe o loop — o resumo final só não terá esse item
    }
  }
}
