import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { db } from '../config/database';
import { env } from '../config/env';
import {
  startInstance, disconnectInstance, sendText, sendMedia, getStatus, getLastError, setAutoSend, editarMensagem, apagarMensagem,
  reagirMensagem, marcarComoLida, bloquearContato, obterNotaDoChat, salvarNotaDoChat, enviarPresenca,
  arquivarConversaNativo, fixarConversaNativo, marcarChatLido, silenciarChat, apagarConversaWhatsapp,
  configurarMensagensEfemeras, solicitarHistoricoAntigo, listarRespostasRapidas, salvarRespostaRapida, excluirRespostaRapida,
} from '../services/uazapiInstance';
import { uazapi } from '../services/uazapiClient';
import { reprocessarMensagemMidia } from './whatsapp-webhook';
import { emitWaUpdate } from '../services/waSocket';
import { stripDataUrlPrefix } from '../utils/dataUrl';
import { buscarExpediente, buscarEventosExistentes, hojeStrBrasilia, addDaysToDateStr } from './agenda-public';
import { calcularSlotsDisponiveis } from '../services/agendaSlots';

const router = Router();

// ── URLs de mídia ASSINADAS (HMAC) ───────────────────────────────────────────
// Links de anexo abrem em nova aba (sem header Authorization). Em vez de expor
// o token de sessão na URL (fica em logs), assinamos o link com HMAC curto e
// validade de 24h — o link só serve para AQUELE arquivo.
function mediaSig(id: string | number, exp: number): string {
  return crypto.createHmac('sha256', env.JWT_SECRET).update(`media:${id}:${exp}`).digest('hex').slice(0, 32);
}
export function signMediaUrl(url: string): string {
  const m = String(url || '').match(/^\/api\/whatsapp-instance\/media\/(\d+)/);
  if (!m) return url;
  const exp = Math.floor(Date.now() / 1000) + 24 * 3600;
  return `/api/whatsapp-instance/media/${m[1]}?e=${exp}&s=${mediaSig(m[1], exp)}`;
}

/** Handler PÚBLICO da mídia (montado antes do authenticate no app.ts):
 *  aceita a assinatura HMAC (?e=&s=) — sem ela, cai no fluxo autenticado normal. */
export async function mediaHandler(req: Request, res: Response, next: () => void): Promise<void> {
  const exp = Number(req.query.e);
  const sig = String(req.query.s || '');
  const okSig = exp && sig.length === 32 && exp > Math.floor(Date.now() / 1000)
    && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(mediaSig(req.params.id, exp)));
  if (!okSig) { next(); return; } // sem assinatura válida → exige login (rota autenticada)
  const [rows] = await db.query(
    'SELECT file_name, mime, data FROM whatsapp_media WHERE id = ?', [req.params.id]) as any;
  if (!rows.length) { res.status(404).json({ error: 'Arquivo não encontrado' }); return; }
  const f = rows[0];
  res.setHeader('Content-Type', f.mime || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(f.file_name)}"`);
  res.send(f.data);
}

// ── GET /api/whatsapp-instance/status — conexão + QR (quando aguardando) ────
// getStatus() consulta a Uazapi ao vivo (não é mais estado em memória só) — precisa de await.
router.get('/status', async (_req: Request, res: Response) => {
  res.json(await getStatus());
});

// ── GET /api/whatsapp-instance/saude — painel de saúde da integração ────────
// Junta o que já existe de verdade sobre a saúde do WhatsApp: status ao vivo
// da conexão (getStatus, igual /status), a última mensagem recebida (proxy
// honesto pra "o webhook está vivo?" — não existe um heartbeat próprio, mas
// se chega mensagem, o webhook está funcionando) e o histórico de falhas.
// IMPORTANTE (mostrar isso na tela, não esconder): esses tipos de falha são
// throttled a 1 aviso a cada 30min (ver avisarFalha* nos respectivos
// serviços) — os números aqui são "pelo menos N", não a contagem exata de
// toda falha que aconteceu.
// Desde 22/09/2026: transcrição/descrição que falha e erro genérico do
// webhook também ficam registrados aqui (whatsapp_transcricao_falhou,
// whatsapp_webhook_erro) — antes só existiam no console do servidor, que se
// perde (achado na auditoria de fluxos do WhatsApp). Queda de conexão
// detectada pelo watchdog (`whatsapp:verificar-conexao`, a cada 20min)
// também entra em "recentes" via o mesmo mecanismo de `rotina_falhou`.
// 23/09/2026: 'whatsapp_risco_bloqueio' (HTTP 463 da Uazapi) entra separado
// dos demais — não é "falha comum", é sinal de risco de banimento do número.
const TIPOS_FALHA_WHATSAPP = ['whatsapp_midia_falhou', 'whatsapp_envio_falhou', 'whatsapp_transcricao_falhou', 'whatsapp_webhook_erro', 'whatsapp_risco_bloqueio'];

router.get('/saude', async (_req: Request, res: Response) => {
  const status = await getStatus();

  const [[ultima]] = await db.query(
    'SELECT MAX(msg_time) AS t FROM whatsapp_messages WHERE from_me = 0'
  ) as any;

  const [[contagens]] = await db.query(`
    SELECT
      SUM(CASE WHEN notification_type = 'whatsapp_midia_falhou' AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) THEN 1 ELSE 0 END) AS midia_7d,
      SUM(CASE WHEN notification_type = 'whatsapp_midia_falhou' AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY) THEN 1 ELSE 0 END) AS midia_30d,
      SUM(CASE WHEN notification_type = 'whatsapp_envio_falhou' AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) THEN 1 ELSE 0 END) AS envio_7d,
      SUM(CASE WHEN notification_type = 'whatsapp_envio_falhou' AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY) THEN 1 ELSE 0 END) AS envio_30d,
      SUM(CASE WHEN notification_type = 'whatsapp_transcricao_falhou' AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) THEN 1 ELSE 0 END) AS transcricao_7d,
      SUM(CASE WHEN notification_type = 'whatsapp_transcricao_falhou' AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY) THEN 1 ELSE 0 END) AS transcricao_30d,
      SUM(CASE WHEN notification_type = 'whatsapp_webhook_erro' AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) THEN 1 ELSE 0 END) AS webhook_7d,
      SUM(CASE WHEN notification_type = 'whatsapp_webhook_erro' AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY) THEN 1 ELSE 0 END) AS webhook_30d,
      SUM(CASE WHEN notification_type = 'whatsapp_risco_bloqueio' AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) THEN 1 ELSE 0 END) AS risco_bloqueio_7d,
      SUM(CASE WHEN notification_type = 'whatsapp_risco_bloqueio' AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY) THEN 1 ELSE 0 END) AS risco_bloqueio_30d,
      SUM(CASE WHEN notification_type = 'rotina_falhou' AND title LIKE '%whatsapp:verificar-conexao%' AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) THEN 1 ELSE 0 END) AS conexao_7d,
      SUM(CASE WHEN notification_type = 'rotina_falhou' AND title LIKE '%whatsapp:verificar-conexao%' AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY) THEN 1 ELSE 0 END) AS conexao_30d
    FROM notifications
    WHERE notification_type IN (${TIPOS_FALHA_WHATSAPP.map(() => '?').join(',')}, 'rotina_falhou')
  `, TIPOS_FALHA_WHATSAPP) as any;

  const [recentes] = await db.query(`
    SELECT notification_type, title, message, created_at
      FROM notifications
     WHERE notification_type IN (${TIPOS_FALHA_WHATSAPP.map(() => '?').join(',')})
        OR (notification_type = 'rotina_falhou' AND title LIKE '%whatsapp:verificar-conexao%')
     ORDER BY created_at DESC LIMIT 15
  `, TIPOS_FALHA_WHATSAPP) as any;

  res.json({
    ...status,
    ultima_mensagem_recebida: ultima?.t || null,
    falhas: {
      midia_7d: Number(contagens?.midia_7d) || 0,
      midia_30d: Number(contagens?.midia_30d) || 0,
      envio_7d: Number(contagens?.envio_7d) || 0,
      envio_30d: Number(contagens?.envio_30d) || 0,
      transcricao_7d: Number(contagens?.transcricao_7d) || 0,
      transcricao_30d: Number(contagens?.transcricao_30d) || 0,
      webhook_7d: Number(contagens?.webhook_7d) || 0,
      webhook_30d: Number(contagens?.webhook_30d) || 0,
      risco_bloqueio_7d: Number(contagens?.risco_bloqueio_7d) || 0,
      risco_bloqueio_30d: Number(contagens?.risco_bloqueio_30d) || 0,
      conexao_7d: Number(contagens?.conexao_7d) || 0,
      conexao_30d: Number(contagens?.conexao_30d) || 0,
    },
    recentes: recentes.map((r: any) => ({
      tipo: r.notification_type, titulo: r.title, mensagem: r.message, quando: r.created_at,
    })),
  });
});

// ── GET /api/whatsapp-instance/desempenho — tempo médio de resposta + volume ─
// Pedido explícito da Dra. Letícia (23/09/2026): painel de desempenho do
// atendimento de WhatsApp em geral — diferente do SLA de lead comercial
// (leads.first_response_at), que só cobre lead novo. Aqui é QUALQUER
// conversa: quanto tempo o escritório demora a responder, e quantas
// mensagens entram/saem por dia.
//
// Tempo de resposta = para cada mensagem recebida, a primeira mensagem NOSSA
// na mesma conversa depois dela, dentro de 24h (resposta que vem depois de
// 1 dia não é "resposta daquela mensagem", é uma conversa nova). Janela de
// 30 dias na mensagem recebida — sem isso, a subquery correlacionada
// varreria a tabela inteira (anos de histórico) a cada carregamento do painel.
router.get('/desempenho', async (_req: Request, res: Response) => {
  const [[tempo]] = await db.query(`
    SELECT AVG(resposta_min) AS media_min, COUNT(*) AS amostras
      FROM (
        SELECT TIMESTAMPDIFF(MINUTE, m1.msg_time, (
          SELECT MIN(m2.msg_time) FROM whatsapp_messages m2
           WHERE m2.phone = m1.phone AND m2.from_me = 1 AND m2.msg_time > m1.msg_time
             AND m2.msg_time < DATE_ADD(m1.msg_time, INTERVAL 1 DAY)
        )) AS resposta_min
        FROM whatsapp_messages m1
       WHERE m1.from_me = 0 AND m1.msg_time >= DATE_SUB(NOW(), INTERVAL 30 DAY)
      ) t
     WHERE resposta_min IS NOT NULL
  `) as any;

  const [volume] = await db.query(`
    SELECT DATE(msg_time) AS dia,
           SUM(CASE WHEN from_me = 0 THEN 1 ELSE 0 END) AS recebidas,
           SUM(CASE WHEN from_me = 1 THEN 1 ELSE 0 END) AS enviadas
      FROM whatsapp_messages
     WHERE msg_time >= DATE_SUB(CURDATE(), INTERVAL 13 DAY)
     GROUP BY DATE(msg_time)
     ORDER BY dia ASC
  `) as any;

  res.json({
    tempo_medio_resposta_min: tempo?.media_min != null ? Math.round(Number(tempo.media_min)) : null,
    amostras_resposta: Number(tempo?.amostras) || 0,
    volume_por_dia: volume.map((v: any) => ({
      dia: v.dia, recebidas: Number(v.recebidas) || 0, enviadas: Number(v.enviadas) || 0,
    })),
  });
});

// ── POST /api/whatsapp-instance/connect — inicia (gera QR se sem sessão) ────
router.post('/connect', async (_req: Request, res: Response) => {
  await startInstance();
  res.json(await getStatus());
});

// ── POST /api/whatsapp-instance/disconnect — encerra e apaga a sessão ───────
router.post('/disconnect', async (_req: Request, res: Response) => {
  await disconnectInstance();
  res.json(await getStatus());
});

// ── POST /api/whatsapp-instance/auto — liga/desliga o envio automático ──────
router.post('/auto', async (req: Request, res: Response) => {
  setAutoSend(!!req.body?.on);
  res.json(await getStatus());
});

// ── Editar/apagar uma mensagem já enviada (só as nossas) ────────────────────
router.put('/messages/:id', async (req: Request, res: Response) => {
  const texto = String(req.body?.text || '').trim();
  if (!texto) { res.status(400).json({ error: 'Escreva o novo texto' }); return; }
  const ok = await editarMensagem(Number(req.params.id), texto);
  if (!ok) { res.status(400).json({ error: 'Não deu pra editar — pode ter passado do prazo do WhatsApp (~15min), ou a mensagem não é sua' }); return; }
  res.json({ success: true });
});
router.delete('/messages/:id', async (req: Request, res: Response) => {
  const reason = String(req.body?.reason || '').trim();
  if (!reason) { res.status(400).json({ error: 'Informe o motivo da exclusão' }); return; }
  const ok = await apagarMensagem(Number(req.params.id), reason, req.user!.id);
  if (!ok) { res.status(400).json({ error: 'Não deu pra apagar — pode ter passado do prazo do WhatsApp, ou a mensagem não é sua' }); return; }
  res.json({ success: true });
});

// ── GET /api/whatsapp-instance/messages/deletions — auditoria de exclusões ──
router.get('/messages/deletions', async (_req: Request, res: Response) => {
  const [rows] = await db.query(`
    SELECT d.id, d.phone, d.body_original, d.reason, d.deleted_at, u.name AS deleted_by_name
      FROM whatsapp_message_deletions d
      LEFT JOIN users u ON u.id = d.deleted_by
     ORDER BY d.deleted_at DESC LIMIT 200`) as any;
  res.json(rows);
});

// ── POST /api/whatsapp-instance/media/:id/transcricao — áudio → texto (Whisper)
// Usa o Whisper do Groq (grátis com a GROQ_API_KEY já usada na IA). A transcrição
// fica gravada na própria mensagem — vira prova legível e entra na busca.
// ── POST /media/:id/ler-comprovante — lê valor e data de um comprovante
// recebido no WhatsApp (IA visão) e diz de qual cliente é. Só sugere: quem
// grava é a advogada, conferindo no formulário "Recebi um pagamento".
router.post('/media/:id/ler-comprovante', async (req: Request, res: Response) => {
  const [[m]] = await db.query('SELECT id, phone, client_id, mime, data FROM whatsapp_media WHERE id = ?', [req.params.id]) as any;
  if (!m) { res.status(404).json({ error: 'Arquivo não encontrado' }); return; }
  let clientId = m.client_id;
  if (!clientId) {
    const [[cl]] = await db.query(
      "SELECT id FROM clients WHERE REGEXP_REPLACE(COALESCE(phone,''), '[^0-9]', '') LIKE ? LIMIT 1", [`%${String(m.phone).slice(-8)}`]) as any;
    clientId = cl?.id ?? null;
  }
  let valor: number | null = null; let data: string | null = null;
  if (/^image\/|pdf/.test(String(m.mime)) && m.data && m.data.length < 8 * 1024 * 1024) {
    const { aiExtractFromFile } = await import('../services/aiAssistant');
    const r = await aiExtractFromFile(Buffer.from(m.data).toString('base64'), m.mime,
      'Este arquivo é um comprovante de pagamento (PIX, transferência, boleto pago)? Responda SOMENTE JSON: {"comprovante": true|false, "valor": "1234,56", "data": "dd/mm/aaaa"}. Não invente: deixe vazio o que não estiver escrito.').catch(() => null);
    try {
      const t = String(r?.text || '').replace(/```(?:json)?/g, '');
      const j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
      if (j.comprovante !== false) {
        const v = String(j.valor || '').replace(/[^\d,.]/g, '');
        valor = v ? Number(/,\d{1,2}$/.test(v) ? v.replace(/\./g, '').replace(',', '.') : v) || null : null;
        const d = String(j.data || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
        data = d ? `${d[3]}-${d[2]}-${d[1]}` : null;
      }
    } catch { /* leitura é só sugestão */ }
  }
  res.json({ client_id: clientId, valor, data, media_id: m.id });
});

router.post('/media/:id/transcricao', async (req: Request, res: Response) => {
  const [[m]] = await db.query('SELECT id, file_name, mime, data FROM whatsapp_media WHERE id = ?', [req.params.id]) as any;
  if (!m) { res.status(404).json({ error: 'Áudio não encontrado' }); return; }
  const { transcreverAudio } = await import('../services/whatsappTranscricao');
  const r = await transcreverAudio(m);
  if (!r.ok) { res.status(400).json({ error: r.erro }); return; }
  // Grava na mensagem (vira registro permanente e pesquisável)
  await db.query(
    "UPDATE whatsapp_messages SET body = CONCAT(body, '\n📝 Transcrição: ', ?) WHERE media_id = ? AND body NOT LIKE '%📝 Transcrição:%'",
    [r.texto.slice(0, 3000), m.id]).catch(() => {});
  res.json({ texto: r.texto });
});

// ── GET /api/whatsapp-instance/chats — conversas (última msg + etiquetas + não lidas)
// ?q= busca também DENTRO das mensagens (nome, telefone ou conteúdo/assunto)
router.get('/chats', async (req: Request, res: Response) => {
  const q = String((req.query as any).q || '').trim();
  const like = `%${q}%`;
  const whereQ = q
    ? `WHERE (w.phone LIKE ?
          OR w.client_id IN (SELECT id FROM clients WHERE name LIKE ?)
          OR w.client_id IN (SELECT client_id FROM cases WHERE case_number LIKE ?)
          OR w.phone IN (SELECT DISTINCT phone FROM whatsapp_messages WHERE body LIKE ?))`
    : '';
  const [rows] = await db.query(`
    SELECT w.phone,
           MAX(w.msg_time) AS last_time,
           SUBSTRING_INDEX(GROUP_CONCAT(w.body ORDER BY w.msg_time DESC, w.id DESC SEPARATOR '\\n§§'), '\\n§§', 1) AS last_body,
           SUBSTRING_INDEX(GROUP_CONCAT(w.from_me ORDER BY w.msg_time DESC, w.id DESC), ',', 1) AS last_from_me,
           MAX(w.client_id) AS client_id,
           MAX(cl.name) AS client_name,
           MAX(m.unread) AS unread,
           MAX(m.labels) AS labels,
           MAX(m.greeting_only) AS greeting_only,
           MAX(m.push_name) AS push_name,
           MAX(m.pinned) AS pinned,
           MAX(m.archived) AS archived,
           MAX(m.blocked) AS blocked,
           MAX(m.muted_until) AS muted_until,
           MAX(m.assigned_user_id) AS assigned_user_id,
           MAX(au.name) AS assigned_user_name,
           MIN(aud.dias) AS proxima_audiencia_dias,
           MIN(parc.dias) AS parcela_vencendo_dias
      FROM whatsapp_messages w
      LEFT JOIN clients cl ON cl.id = w.client_id
      LEFT JOIN whatsapp_chat_meta m ON m.phone = w.phone
      LEFT JOIN users au ON au.id = m.assigned_user_id
      LEFT JOIN (
        SELECT COALESCE(ce.client_id, c.client_id) AS client_id, DATEDIFF(ce.start_datetime, CURDATE()) AS dias
          FROM calendar_events ce
          LEFT JOIN cases c ON c.id = ce.case_id
         WHERE ce.event_type = 'audiencia' AND ce.start_datetime >= CURDATE() AND ce.start_datetime < DATE_ADD(CURDATE(), INTERVAL 8 DAY)
      ) aud ON aud.client_id = w.client_id
      LEFT JOIN (
        SELECT client_id, DATEDIFF(due_date, CURDATE()) AS dias
          FROM installments
         WHERE status IN ('pendente', 'vencido', 'em_processamento') AND due_date < DATE_ADD(CURDATE(), INTERVAL 4 DAY)
      ) parc ON parc.client_id = w.client_id
     ${whereQ}
     GROUP BY w.phone
     ORDER BY last_time DESC LIMIT 500`, q ? [like, like, like, like] : []) as any;
  await marcarPropostaEmAnalise(rows);
  res.json(rows);
});

/**
 * "Analisando proposta": marca em cada conversa (lista e quadro) se há
 * proposta enviada/em negociação para o telefone (ou o lead dele) e se o
 * cliente já abriu o link. Falha aqui nunca derruba a tela.
 */
async function marcarPropostaEmAnalise(rows: { phone: string; proposta_analise?: boolean; proposta_vista?: boolean }[]): Promise<void> {
  const [emAnalise] = await db.query(
    `SELECT RIGHT(REGEXP_REPLACE(COALESCE(NULLIF(p.phone,''), l.phone, ''), '[^0-9]', ''), 8) AS tail,
            MAX(p.visualizada_em IS NOT NULL) AS vista
       FROM propostas p LEFT JOIN leads l ON l.id = p.lead_id
      WHERE p.status IN ('enviada','em_negociacao')
      GROUP BY tail`).catch(() => [[]]) as any;
  const mapa = new Map<string, number>(emAnalise.map((r: any) => [r.tail, Number(r.vista)]));
  for (const r of rows) {
    const v = mapa.get(String(r.phone).slice(-8));
    r.proposta_analise = v !== undefined;
    r.proposta_vista = v === 1;
  }
}

// ── POST /api/whatsapp-instance/chats/:phone/pin — fixa/desfixa a conversa ──
// Sincroniza com o WhatsApp de verdade (best-effort — se a Uazapi falhar,
// o estado local abaixo já garante o comportamento na tela do CRM).
router.post('/chats/:phone/pin', async (req: Request, res: Response) => {
  const phone = String(req.params.phone).replace(/\D/g, '');
  const pinned = req.body?.pinned ? 1 : 0;
  await db.query(
    'INSERT INTO whatsapp_chat_meta (phone, pinned) VALUES (?, ?) ON DUPLICATE KEY UPDATE pinned = VALUES(pinned)',
    [phone, pinned]);
  fixarConversaNativo(phone, !!pinned).catch(() => {});
  res.json({ success: true, pinned: !!pinned });
});

// ── POST /api/whatsapp-instance/chats/:phone/archive — arquiva/desarquiva ───
router.post('/chats/:phone/archive', async (req: Request, res: Response) => {
  const phone = String(req.params.phone).replace(/\D/g, '');
  const archived = req.body?.archived ? 1 : 0;
  await db.query(
    'INSERT INTO whatsapp_chat_meta (phone, archived) VALUES (?, ?) ON DUPLICATE KEY UPDATE archived = VALUES(archived)',
    [phone, archived]);
  arquivarConversaNativo(phone, !!archived).catch(() => {});
  res.json({ success: true, archived: !!archived });
});

// ── POST /api/whatsapp-instance/chats/:phone/mute — silencia notificações ───
router.post('/chats/:phone/mute', async (req: Request, res: Response) => {
  const phone = String(req.params.phone).replace(/\D/g, '');
  const horas = [0, 8, 168, -1].includes(Number(req.body?.hours)) ? Number(req.body.hours) as 0 | 8 | 168 | -1 : 0;
  const mutedUntil = horas === 0 ? null : (horas === -1 ? -1 : Date.now() + horas * 3600_000);
  const ok = await silenciarChat(phone, horas);
  if (!ok) { res.status(400).json({ error: 'Não deu pra silenciar — confira se o WhatsApp está conectado' }); return; }
  await db.query(
    'INSERT INTO whatsapp_chat_meta (phone, muted_until) VALUES (?, ?) ON DUPLICATE KEY UPDATE muted_until = VALUES(muted_until)',
    [phone, mutedUntil]);
  res.json({ success: true, muted_until: mutedUntil });
});

// ── POST /api/whatsapp-instance/chats/:phone/delete — apaga/limpa a conversa ─
// Sempre limpa (não deleta) o chat NO WHATSAPP por padrão — deletar de fato
// exigiria confirmar de novo do lado da usuária; "limpar" já resolve o caso
// de uso real (conversa de teste, dado sujo) sem correr risco de some sem querer.
router.post('/chats/:phone/delete', async (req: Request, res: Response) => {
  const phone = String(req.params.phone).replace(/\D/g, '');
  const apagarNoWhatsapp = !!req.body?.deleteChatWhatsApp;
  const ok = await apagarConversaWhatsapp(phone, {
    clearChatWhatsApp: !apagarNoWhatsapp,
    deleteChatWhatsApp: apagarNoWhatsapp,
    deleteChatDB: true,
    deleteMessagesDB: true,
  });
  await db.query('DELETE FROM whatsapp_messages WHERE phone = ?', [phone]).catch(() => {});
  await db.query('DELETE FROM whatsapp_media WHERE phone = ?', [phone]).catch(() => {});
  await db.query('DELETE FROM whatsapp_chat_meta WHERE phone = ?', [phone]).catch(() => {});
  if (!ok) { res.status(400).json({ error: 'A conversa foi removida do CRM, mas não deu pra limpar do lado do WhatsApp (confira a conexão)' }); return; }
  res.json({ success: true });
});

// ── POST /api/whatsapp-instance/chats/:phone/ephemeral — mensagens temporárias ─
router.post('/chats/:phone/ephemeral', async (req: Request, res: Response) => {
  const phone = String(req.params.phone).replace(/\D/g, '');
  const duration = ['off', '1d', '7d', '90d'].includes(req.body?.duration) ? req.body.duration : 'off';
  const ok = await configurarMensagensEfemeras(phone, duration);
  if (!ok) { res.status(400).json({ error: 'Não deu pra configurar — confira se o WhatsApp está conectado' }); return; }
  res.json({ success: true, duration });
});

// ── POST /api/whatsapp-instance/chats/:phone/historico — pede mensagens antigas ─
router.post('/chats/:phone/historico', async (req: Request, res: Response) => {
  const phone = String(req.params.phone).replace(/\D/g, '');
  const ok = await solicitarHistoricoAntigo(phone, req.body?.count ? Number(req.body.count) : 50);
  if (!ok) { res.status(400).json({ error: 'Não deu pra pedir o histórico — confira se o WhatsApp está conectado' }); return; }
  res.json({ success: true, aviso: 'As mensagens antigas chegam aos poucos pelo webhook — pode levar alguns segundos' });
});

// ── POST /api/whatsapp-instance/chats/:phone/assign — atendente responsável ─
// Atribuição manual (não é fila automática). user_id null = "sem atendente".
router.post('/chats/:phone/assign', async (req: Request, res: Response) => {
  const phone = String(req.params.phone).replace(/\D/g, '');
  const userId = req.body?.user_id ? Number(req.body.user_id) : null;
  if (userId) {
    const [[u]] = await db.query("SELECT id FROM users WHERE id = ? AND active = 1", [userId]) as any;
    if (!u) { res.status(400).json({ error: 'Usuário não encontrado' }); return; }
  }
  await db.query(
    'INSERT INTO whatsapp_chat_meta (phone, assigned_user_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE assigned_user_id = VALUES(assigned_user_id)',
    [phone, userId]);
  res.json({ success: true, assigned_user_id: userId });
});

// ── POST /api/whatsapp-instance/chats/:phone/read — zera as não lidas ───────
router.post('/chats/:phone/read', async (req: Request, res: Response) => {
  const phone = String(req.params.phone).replace(/\D/g, '');
  await db.query(
    'INSERT INTO whatsapp_chat_meta (phone, unread) VALUES (?, 0) ON DUPLICATE KEY UPDATE unread = 0', [phone]);
  marcarChatLido(phone, true).catch(() => {});
  res.json({ success: true });
});

// ── POST /api/whatsapp-instance/chats/:phone/labels — etiquetas da conversa ─
router.post('/chats/:phone/labels', async (req: Request, res: Response) => {
  const phone = String(req.params.phone).replace(/\D/g, '');
  const labels = Array.isArray(req.body?.labels)
    ? req.body.labels.map((l: any) => String(l).trim().slice(0, 30)).filter(Boolean).slice(0, 6)
    : [];
  await db.query(
    'INSERT INTO whatsapp_chat_meta (phone, labels) VALUES (?, ?) ON DUPLICATE KEY UPDATE labels = VALUES(labels)',
    [phone, JSON.stringify(labels)]);
  res.json({ success: true, labels });
});

// ── POST /api/whatsapp-instance/chats/:phone/dispensar-saudacao ─────────────
// Fecha o cartão inline de sugestão de saudação sem enviar nada — ela decidiu
// que não quer responder com o modelo pronto agora.
router.post('/chats/:phone/dispensar-saudacao', async (req: Request, res: Response) => {
  const phone = String(req.params.phone).replace(/\D/g, '');
  await db.query('UPDATE whatsapp_chat_meta SET greeting_only = 0 WHERE phone = ?', [phone]);
  res.json({ success: true });
});

// ── POST /api/whatsapp-instance/messages/:id/react — reage com emoji (ou remove) ─
router.post('/messages/:id/react', async (req: Request, res: Response) => {
  const emoji = String(req.body?.emoji ?? '');
  const phone = String(req.body?.phone || '').replace(/\D/g, '');
  if (!phone) { res.status(400).json({ error: 'Informe o telefone da conversa' }); return; }
  const ok = await reagirMensagem(phone, Number(req.params.id), emoji);
  if (!ok) { res.status(400).json({ error: 'Não deu pra reagir a essa mensagem' }); return; }
  res.json({ success: true });
});

// ── POST /api/whatsapp-instance/messages/markread — confirma leitura no WhatsApp ─
router.post('/messages/markread', async (req: Request, res: Response) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Boolean) : [];
  if (!ids.length) { res.status(400).json({ error: 'Informe os ids das mensagens' }); return; }
  const ok = await marcarComoLida(ids);
  res.json({ success: ok });
});

// ── POST /api/whatsapp-instance/chats/:phone/block — bloqueia/desbloqueia contato ─
router.post('/chats/:phone/block', async (req: Request, res: Response) => {
  const phone = String(req.params.phone).replace(/\D/g, '');
  const block = !!req.body?.block;
  const ok = await bloquearContato(phone, block);
  if (!ok) { res.status(400).json({ error: 'Não deu pra bloquear/desbloquear — confira se o WhatsApp está conectado' }); return; }
  await db.query(
    'INSERT INTO whatsapp_chat_meta (phone, blocked) VALUES (?, ?) ON DUPLICATE KEY UPDATE blocked = VALUES(blocked)',
    [phone, block ? 1 : 0]);
  res.json({ success: true, blocked: block });
});

// ── POST /chats/:phone/lead-para-proposta — "Gerar proposta" na conversa.
// Lê o que o contato ESCREVEU na conversa (nome, CPF, e-mail, endereço,
// estado civil, profissão) e: se ainda não é lead, cadastra; se JÁ é lead,
// completa os campos vazios (07/10/2026: lead em "triagem" mandou os dados e a
// proposta saiu em branco — antes só lia a conversa quando não havia lead).
// Nunca sobrescreve o que já está na ficha; o que diverge volta como aviso.
router.post('/chats/:phone/lead-para-proposta', async (req: Request, res: Response) => {
  const phone = String(req.params.phone).replace(/\D/g, '');
  const tail = `%${phone.slice(-8)}`;
  const semMascara = "REGEXP_REPLACE(COALESCE(phone,''), '[^0-9]', '')";
  const [[cl]] = await db.query(`SELECT id FROM clients WHERE ${semMascara} LIKE ? LIMIT 1`, [tail]) as any;
  if (cl) { res.status(400).json({ error: 'Este número já é cliente — use a proposta pela ficha do cliente.' }); return; }

  const [msgs] = await db.query(
    `SELECT body FROM whatsapp_messages WHERE phone = ? AND from_me = 0 AND body IS NOT NULL AND body <> ''
      ORDER BY msg_time DESC LIMIT 30`, [phone]) as any;
  const texto = msgs.map((m: any) => m.body).reverse().join('\n').slice(0, 6000);
  const [[meta]] = await db.query('SELECT push_name FROM whatsapp_chat_meta WHERE phone = ?', [phone]).catch(() => [[null]]) as any;

  const { lerDadosRotulados, juntarDados, camposParaPreencher } = await import('../services/dadosPropostaConversa');
  let ia: any = {};
  if (texto) {
    const { aiComplete } = await import('../services/aiAssistant');
    const r = await aiComplete(`Leia as mensagens que um contato mandou a um escritório de advocacia pelo WhatsApp e devolva APENAS um JSON válido com o que estiver escrito (deixe "" quando não houver — não invente nada):
{"nome_completo": "", "cpf": "", "email": "", "cep": "", "street": "", "number": "", "neighborhood": "", "city": "", "state": "", "marital_status": "solteiro|casado|divorciado|viuvo|uniao_estavel|outro ou vazio", "profession": ""}
"street" é só o nome da rua (com complemento, se houver); "number" o número; "state" a sigla da UF se identificável.

MENSAGENS:
${texto}`, 'groq').catch(() => ({ ok: false } as any));
    if (r.ok && r.text) {
      try { const c = String(r.text).replace(/```json|```/g, ''); ia = JSON.parse(c.slice(c.indexOf('{'), c.lastIndexOf('}') + 1)); } catch { ia = {}; }
    }
  }
  const dados = juntarDados(lerDadosRotulados(texto), ia);
  const s = (v: any, n = 255) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);

  const [[existente]] = await db.query(`SELECT * FROM leads WHERE ${semMascara} LIKE ? ORDER BY id DESC LIMIT 1`, [tail]) as any;
  if (existente) {
    const { preencher, divergencias } = camposParaPreencher(existente, dados);
    const cols = Object.keys(preencher);
    if (cols.length) {
      await db.query(`UPDATE leads SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, [...cols.map((c) => preencher[c]), existente.id]);
    }
    res.json({ id: existente.id, criado: false, preenchidos: cols, divergencias });
    return;
  }

  const nome = s(dados.nome_completo) || s(meta?.push_name?.replace(/^~\s*/, '')) || `WhatsApp ${phone.slice(-4)}`;
  const [ins] = await db.query(
    `INSERT INTO leads (user_id, name, email, phone, source, status, cpf_cnpj, cep, street, number, neighborhood, city, state, marital_status, profession)
     VALUES (?, ?, ?, ?, 'whatsapp', 'triagem', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [(req as any).user.id, nome, s(dados.email), phone, s(dados.cpf, 20), s(dados.cep, 12), s(dados.street || dados.endereco), s(dados.number, 20),
     s(dados.neighborhood), s(dados.city), s(dados.state, 2)?.toUpperCase() || null, s(dados.marital_status, 30), s(dados.profession)]) as any;
  res.status(201).json({ id: ins.insertId, criado: true, dados_lidos: Object.values(dados).some((v) => s(v)) });
});

// Proposta mais recente (ainda viva) de quem está na conversa. Acha pelo
// telefone da proposta/lead OU pela ficha do cliente: proposta nova para quem
// já é cliente fica ligada ao client_id e pode não ter telefone próprio.
async function propostaDoContato(tail: string): Promise<any> {
  const [[p]] = await db.query(`SELECT p.id, p.title, p.valor, p.status, p.public_token, p.enviada_em, p.visualizada_em, p.ultima_visualizacao_em,
            COALESCE(p.contact_name, c.name, l.name) AS nome
       FROM propostas p
       LEFT JOIN leads l ON l.id = p.lead_id
       LEFT JOIN clients c ON c.id = p.client_id
      WHERE (RIGHT(REGEXP_REPLACE(COALESCE(NULLIF(p.phone,''), l.phone, ''), '[^0-9]', ''), 8) = ?
             OR RIGHT(REGEXP_REPLACE(COALESCE(c.phone, ''), '[^0-9]', ''), 8) = ?)
        AND p.status NOT IN ('recusada','expirada')
      ORDER BY p.id DESC LIMIT 1`, [tail, tail]) as any;
  return p || null;
}

// ── GET /chats/:phone/proposta — proposta mais recente deste contato ────────
router.get('/chats/:phone/proposta', async (req: Request, res: Response) => {
  const tail = String(req.params.phone).replace(/\D/g, '').slice(-8);
  const p = await propostaDoContato(tail);
  if (!p) { res.json(null); return; }
  // Garante o link público (gerar token não muda status nem dispara follow-up).
  if (!p.public_token) {
    p.public_token = (await import('crypto')).randomUUID();
    await db.query('UPDATE propostas SET public_token = ? WHERE id = ?', [p.public_token, p.id]);
  }
  const { linkProposta, textoEnvioProposta, emAnalise } = await import('../services/propostaWhatsapp');
  const url = linkProposta(p.public_token);
  const { resumoVisitas } = await import('../services/propostaVisitas');
  const [vs] = await db.query(
    'SELECT iniciada_em, segundos, scroll_max, dispositivo FROM proposta_visitas WHERE proposta_id = ? ORDER BY iniciada_em', [p.id]
  ).catch(() => [[]]) as any;
  res.json({ leitura: resumoVisitas(vs), visitas: vs.slice(-10).reverse(), id: p.id, title: p.title, valor: p.valor, status: p.status, enviada_em: p.enviada_em,
    visualizada_em: p.visualizada_em, ultima_visualizacao_em: p.ultima_visualizacao_em,
    em_analise: emAnalise(p.status), url, texto: textoEnvioProposta(p.nome || '', p.title || '', url) });
});

// ── POST /chats/:phone/enviar-proposta — manda o link da proposta por WhatsApp ─
router.post('/chats/:phone/enviar-proposta', async (req: Request, res: Response) => {
  const phone = String(req.params.phone).replace(/\D/g, '');
  const p = await propostaDoContato(phone.slice(-8));
  if (!p) { res.status(404).json({ error: 'Nenhuma proposta encontrada para este contato — gere a proposta primeiro.' }); return; }
  const { linkProposta, textoEnvioProposta } = await import('../services/propostaWhatsapp');
  let token = p.public_token;
  if (!token) {
    token = (await import('crypto')).randomUUID();
    await db.query('UPDATE propostas SET public_token = ? WHERE id = ?', [token, p.id]);
  }
  const url = linkProposta(token);
  const texto = String(req.body?.texto || '').trim() || textoEnvioProposta(p.nome || '', p.title || '', url);
  if (!texto.includes(url)) { res.status(400).json({ error: 'O texto precisa conter o link da proposta.' }); return; }
  const ok = await sendText(phone, texto.slice(0, 4000), (req as any).user?.name || 'Equipe');
  if (!ok) { res.status(400).json({ error: 'Não deu pra enviar — confira se o WhatsApp está conectado.' }); return; }
  // Mesmo efeito do "compartilhar link": vira enviada e começa o follow-up 48h/5d/7d.
  await db.query(
    "UPDATE propostas SET enviada_em = COALESCE(enviada_em, NOW()), status = IF(status = 'rascunho', 'enviada', status) WHERE id = ?", [p.id]);
  await db.query(
    `UPDATE leads l JOIN propostas p ON p.lead_id = l.id SET l.status = 'proposta'
      WHERE p.id = ? AND l.status IN ('triagem','atendimento_inicial','reuniao','documentacao_pendente')`, [p.id]).catch(() => {});
  res.json({ success: true, proposta_id: p.id, url });
});

// ── Triagem em lote dos números sem cadastro ─────────────────────────────────
router.get('/sem-cadastro', async (_req: Request, res: Response) => {
  const { listarSemCadastro } = await import('../services/triagemSemCadastroJob');
  res.json(await listarSemCadastro());
});
router.post('/sem-cadastro/sugerir', async (_req: Request, res: Response) => {
  const { sugerirLote } = await import('../services/triagemSemCadastroJob');
  res.json(await sugerirLote(25));
});
router.post('/sem-cadastro/aplicar', async (req: Request, res: Response) => {
  const { aplicarLote } = await import('../services/triagemSemCadastroJob');
  res.json(await aplicarLote(Array.isArray(req.body?.itens) ? req.body.itens : [], (req as any).user.id));
});

// ── Ler dados dos documentos recebidos → sugestões (nada é gravado aqui) ────
router.post('/chats/:phone/extrair-dados', async (req: Request, res: Response) => {
  const { lerDadosDosDocumentos } = await import('../services/extracaoDocumentosJob');
  const r = await lerDadosDosDocumentos(String(req.params.phone));
  if ('erro' in r) { res.status(400).json({ error: r.erro }); return; }
  res.json(r);
});

// ── Grava SÓ os campos que a advogada confirmou na tela de conferência ─────
router.post('/chats/:phone/aplicar-dados', async (req: Request, res: Response) => {
  const { aplicarDados } = await import('../services/extracaoDocumentosJob');
  const r = await aplicarDados(String(req.params.phone), req.body?.campos || {});
  if (!r.ok) { res.status(400).json({ error: r.erro }); return; }
  res.json(r);
});

// ── PUT /chats/:phone/case — "essa conversa é sobre qual processo?" (opcional) ─
router.put('/chats/:phone/case', async (req: Request, res: Response) => {
  const phone = String(req.params.phone).replace(/\D/g, '');
  const caseId = req.body?.case_id ? Number(req.body.case_id) : null;
  if (caseId) {
    // Só aceita processo do cliente dono deste telefone.
    const [[ok]] = await db.query(
      `SELECT c.id FROM cases c JOIN clients cl ON cl.id = c.client_id
        WHERE c.id = ? AND REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(cl.phone,''),'(',''),')',''),'-',''),' ','') LIKE ?`,
      [caseId, `%${phone.slice(-8)}`]) as any;
    if (!ok) { res.status(400).json({ error: 'Processo não pertence a este contato' }); return; }
  }
  await db.query(
    'INSERT INTO whatsapp_chat_meta (phone, case_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE case_id = VALUES(case_id)',
    [phone, caseId]);
  res.json({ success: true, case_id: caseId });
});

// ── Nota interna do chat (nativa do WhatsApp Business) ──────────────────────
router.get('/chats/:phone/notes', async (req: Request, res: Response) => {
  const notes = await obterNotaDoChat(String(req.params.phone));
  res.json({ notes });
});
router.post('/chats/:phone/notes', async (req: Request, res: Response) => {
  const ok = await salvarNotaDoChat(String(req.params.phone), String(req.body?.notes || ''));
  if (!ok) { res.status(400).json({ error: 'Não deu pra salvar a nota' }); return; }
  res.json({ success: true });
});

// ── POST /api/whatsapp-instance/chats/:phone/presence — "digitando…"/"gravando…" ─
router.post('/chats/:phone/presence', async (req: Request, res: Response) => {
  const tipo = req.body?.tipo === 'recording' ? 'recording' : 'composing';
  await enviarPresenca(String(req.params.phone), tipo, req.body?.delay ? Number(req.body.delay) : undefined);
  res.json({ success: true });
});

// ── POST /api/whatsapp-instance/chats/:phone/staff-typing — "Fulana está
// respondendo esta conversa" ENTRE A EQUIPE (nunca chega ao WhatsApp do
// contato — é só um aviso ao vivo pra outra pessoa da equipe não responder
// a mesma pessoa ao mesmo tempo sem saber). Achado da auditoria do módulo
// WhatsApp (23/09/2026): hoje qualquer atendente pode abrir e responder
// qualquer conversa, sem nenhum aviso de "alguém já está respondendo esta".
// Puramente efêmero — mesmo padrão do indicador de "digitando…" do contato
// (whatsapp-webhook.ts, evento de presence): transmite via Socket.IO e não
// grava nada no banco.
router.post('/chats/:phone/staff-typing', async (req: Request, res: Response) => {
  emitWaUpdate(String(req.params.phone).replace(/\D/g, ''), {
    staffTyping: { userId: req.user!.id, userName: req.user!.name },
  });
  res.json({ success: true });
});

// ── GET /api/whatsapp-instance/message-limits — diagnóstico de restrição de envio ─
router.get('/message-limits', async (_req: Request, res: Response) => {
  try { res.json(await uazapi.getMessageLimits()); }
  catch (e: any) { res.status(500).json({ error: e?.message || 'Falha ao consultar limites' }); }
});

// ── POST /api/whatsapp-instance/chats/:phone/vincular-cliente — liga a um
// cliente já cadastrado. O reconhecimento de "de quem é essa conversa" no
// resto do módulo é todo por clients.phone (LIKE nos últimos 8 dígitos) —
// então vincular aqui é justamente gravar esse número no cadastro do
// cliente. Se o cliente já tem outro telefone, troca (é uma ação explícita
// da usuária, não automática).
router.post('/chats/:phone/vincular-cliente', async (req: Request, res: Response) => {
  const phone = String(req.params.phone).replace(/\D/g, '');
  const clientId = Number(req.body?.client_id);
  if (!clientId) { res.status(400).json({ error: 'Selecione um cliente' }); return; }
  const [[cli]] = await db.query('SELECT id, name, phone FROM clients WHERE id = ?', [clientId]) as any;
  if (!cli) { res.status(404).json({ error: 'Cliente não encontrado' }); return; }
  await db.query('UPDATE clients SET phone = ? WHERE id = ?', [phone, clientId]);
  res.json({ success: true, client: { id: cli.id, name: cli.name } });
});

// ── POST /api/whatsapp-instance/messages/:id/reprocessar-midia — tenta baixar
// de novo uma mídia que falhou. Achado real (25/09/2026): uma rajada de
// mídias de uma cliente falhou ao baixar da Uazapi (todas ao mesmo tempo,
// sinal de instabilidade pontual do lado deles) — a conversa registrou só o
// aviso, sem o arquivo. O messageId da Uazapi já é guardado mesmo quando o
// download falha (whatsapp-webhook.ts), então dá pra tentar de novo sem
// precisar pedir reenvio pro cliente. Reaproveita a mesma storeMedia do
// webhook — mesma regra de tamanho máximo, mesmo registro em Documentos.
router.post('/messages/:id/reprocessar-midia', async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const [[msg]] = await db.query(
    'SELECT id, message_id, phone, client_id, body, media_id, from_me FROM whatsapp_messages WHERE id = ?', [id]
  ) as any;
  if (!msg) { res.status(404).json({ error: 'Mensagem não encontrada' }); return; }
  const r = await reprocessarMensagemMidia(msg);
  if (!r.ok) { res.status(400).json({ error: `Não foi possível baixar: ${r.erro}. Se a mídia expirou no WhatsApp, peça pro remetente reenviar.` }); return; }
  res.json({ success: true, media_id: r.mediaId, label: r.label });
});

// ── GET /api/whatsapp-instance/chats/:phone — mensagens da conversa ─────────
// As 300 mais RECENTES, em ordem de leitura; ?antes=<id> traz as 300 anteriores. Até
// 22/12/2026 vinham as 300 mais antigas: em conversa longa, tudo o que era novo sumia.
router.get('/chats/:phone', async (req: Request, res: Response) => {
  const phone = String(req.params.phone).replace(/\D/g, '');
  const antes = Number(req.query.antes) || 0;
  const [rows] = await db.query(
    `SELECT w.id, w.from_me, w.body, w.msg_time, w.media_id, w.sent_by, w.status, wm.mime AS media_mime,
            w.reply_to_message_id, w.reply_to_body, w.reply_to_from_me
       FROM whatsapp_messages w LEFT JOIN whatsapp_media wm ON wm.id = w.media_id
      WHERE w.phone = ? ${antes ? 'AND (w.msg_time, w.id) < (SELECT msg_time, id FROM whatsapp_messages WHERE id = ?)' : ''}
      ORDER BY w.msg_time DESC, w.id DESC LIMIT 300`, antes ? [phone, antes] : [phone]) as any;
  rows.reverse();
  for (const r of rows) if (r.media_id) r.media_url = signMediaUrl(`/api/whatsapp-instance/media/${r.media_id}`);
  res.json(rows);

  // LGPD: registra o acesso à conversa (best-effort, não bloqueia) — mesma
  // trilha de auditoria já usada em clients.ts (ficha_cliente). Achado da
  // auditoria do módulo WhatsApp (23/09/2026): abrir a ficha de cliente
  // ficava registrado, abrir a conversa de WhatsApp desse mesmo cliente não.
  const tail = phone.slice(-8);
  db.query(
    `SELECT id FROM clients
      WHERE REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(phone,''),'(',''),')',''),'-',''),' ','') LIKE ? LIMIT 1`,
    [`%${tail}`]
  ).then(([cliRows]: any) => import('../services/accessLog').then(({ logAccess }) => logAccess({
    userId: req.user!.id, userName: req.user!.name,
    clientId: cliRows[0]?.id ?? null, action: 'conversa_whatsapp', ip: req.ip,
  }))).catch(() => {});
});

// ── GET /api/whatsapp-instance/media/:id — arquivo recebido pelo WhatsApp ───
router.get('/media/:id', async (req: Request, res: Response) => {
  const [rows] = await db.query(
    'SELECT file_name, mime, data FROM whatsapp_media WHERE id = ?', [req.params.id]) as any;
  if (!rows.length) { res.status(404).json({ error: 'Arquivo não encontrado' }); return; }
  const f = rows[0];
  res.setHeader('Content-Type', f.mime || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(f.file_name)}"`);
  res.send(f.data);
});

// ── GET /api/whatsapp-instance/chats/:phone/context — painel do cliente ─────
// Tudo que importa sobre quem está do outro lado: ficha, processos, próxima
// audiência, financeiro e última conversa — sem sair do chat.
router.get('/chats/:phone/context', async (req: Request, res: Response) => {
  const phone = String(req.params.phone).replace(/\D/g, '');
  const tail = phone.slice(-8);

  const [cliRows] = await db.query(
    `SELECT id, name, cpf_cnpj, email FROM clients
      WHERE REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(phone,''),'(',''),')',''),'-',''),' ','') LIKE ? LIMIT 1`,
    [`%${tail}`]) as any;
  const client = cliRows[0] || null;

  let lead: any = null;
  if (!client) {
    const [leadRows] = await db.query(
      `SELECT id, name, legal_area, status, source FROM leads
        WHERE REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(phone,''),'(',''),')',''),'-',''),' ','') LIKE ? LIMIT 1`,
      [`%${tail}`]).catch(() => [[]]) as any;
    lead = leadRows[0] || null;
  }

  let cases: any[] = [];
  let audiencia: any = null;
  let financeiro: any = null;
  let propostas: any[] = [];
  if (client) {
    const [cs] = await db.query(
      `SELECT id, title, case_number, legal_area, production_stage, status FROM cases
        WHERE client_id = ? ORDER BY created_at DESC LIMIT 6`, [client.id]) as any;
    cases = cs;
    const [[aud]] = await db.query(
      `SELECT title, start_datetime, location, video_link FROM calendar_events
        WHERE event_type = 'audiencia' AND start_datetime >= NOW()
          AND (client_id = ? OR case_id IN (SELECT id FROM cases WHERE client_id = ?))
        ORDER BY start_datetime ASC LIMIT 1`, [client.id, client.id]) as any;
    audiencia = aud || null;
    const [[fin]] = await db.query(
      `SELECT COUNT(*) AS pendentes,
              COALESCE(SUM(valor), 0) AS valor_aberto,
              SUM(CASE WHEN due_date < CURDATE() THEN 1 ELSE 0 END) AS vencidas
         FROM installments WHERE client_id = ? AND status IN ('pendente', 'em_processamento')`, [client.id]) as any;
    financeiro = fin;
    const [ps] = await db.query(
      `SELECT id, title, status, valor, enviada_em, visualizada_em FROM propostas
        WHERE client_id = ? ORDER BY id DESC LIMIT 5`, [client.id]).catch(() => [[]]) as any;
    propostas = ps;
  }

  const [[metaCaso]] = await db.query('SELECT case_id FROM whatsapp_chat_meta WHERE phone = ?', [phone]).catch(() => [[]]) as any;
  const caseIdVinculado = metaCaso?.case_id && cases.some((k) => k.id === metaCaso.case_id) ? metaCaso.case_id : null;

  const [[ultima]] = await db.query(
    'SELECT MAX(msg_time) AS t FROM whatsapp_messages WHERE phone = ? AND from_me = 0', [phone]) as any;

  let leadSugerido: any = null;
  if (!client && !lead) {
    const [[meta]] = await db.query(
      'SELECT lead_summary, lead_area, lead_nome FROM whatsapp_chat_meta WHERE phone = ?', [phone]).catch(() => [[]]) as any;
    if (meta?.lead_summary) leadSugerido = { resumo: meta.lead_summary, area: meta.lead_area, nome: meta.lead_nome };
  }

  res.json({ case_id: caseIdVinculado, client, lead, cases, propostas, audiencia, financeiro, ultima_resposta: ultima?.t || null, lead_sugerido: leadSugerido });
});

// ── POST /api/whatsapp-instance/chats/:phone/send — responder pela instância ─
router.post('/chats/:phone/send', async (req: Request, res: Response) => {
  const text = String(req.body?.text || '').trim();
  if (!text) { res.status(400).json({ error: 'Escreva a mensagem' }); return; }
  const replyTo = req.body?.reply_to ? Number(req.body.reply_to) : undefined;
  const ok = await sendText(req.params.phone, text, req.user!.name, replyTo);
  if (!ok) { res.status(400).json({ error: getLastError() || 'A mensagem não saiu. Confira a aba Conexão.' }); return; }
  res.json({ success: true });
  // Dr. Otávio (copiloto): a Dra. falou em proposta pela tela do CRM? Ele sugere a ela.
  import('../services/copilotoServico').then((m) => m.agendarCopiloto(req.params.phone)).catch(() => {});
});

// ── POST /api/whatsapp-instance/chats/:phone/send-media — envia arquivo ─────
// Duas origens possíveis: um documento já existente no GED do cliente
// (document_id) ou um upload novo do computador (file_base64). Em ambos os
// casos o arquivo é copiado pra whatsapp_media primeiro — é o que permite
// reusar o link assinado (signMediaUrl) que a Uazapi busca, e faz a mensagem
// enviada aparecer na conversa igual a uma recebida.
const MEDIA_ENVIO_MAX = 15 * 1024 * 1024;
router.post('/chats/:phone/send-media', async (req: Request, res: Response) => {
  const phone = req.params.phone;
  const text = String(req.body?.text || '').trim();
  const { document_id, file_base64 } = req.body || {};
  let fileName: string, mime: string, data: Buffer;

  if (document_id) {
    const [[doc]] = await db.query('SELECT name, mime, data FROM documents WHERE id = ?', [document_id]) as any;
    if (!doc || !doc.data) { res.status(400).json({ error: 'Documento sem arquivo anexado' }); return; }
    fileName = doc.name || 'documento'; mime = doc.mime || 'application/octet-stream'; data = doc.data;
  } else if (file_base64) {
    const nome = String(req.body?.file_name || 'arquivo').slice(0, 255);
    const m = String(req.body?.mime || 'application/octet-stream');
    const buf = Buffer.from(stripDataUrlPrefix(file_base64), 'base64');
    if (!buf.length) { res.status(400).json({ error: 'Arquivo vazio' }); return; }
    if (buf.length > MEDIA_ENVIO_MAX) { res.status(400).json({ error: 'Arquivo maior que 15MB' }); return; }
    fileName = nome; mime = m; data = buf;
  } else {
    res.status(400).json({ error: 'Envie document_id ou file_base64' }); return;
  }

  const tail = phone.replace(/\D/g, '').slice(-8);
  const [[cli]] = await db.query(
    "SELECT id FROM clients WHERE REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(phone,''),'(',''),')',''),'-',''),' ','') LIKE ? LIMIT 1",
    [`%${tail}`]) as any;
  const [ins] = await db.query(
    'INSERT INTO whatsapp_media (phone, client_id, file_name, mime, data) VALUES (?, ?, ?, ?, ?)',
    [phone.replace(/\D/g, ''), cli?.id ?? null, fileName.slice(0, 255), mime, data]) as any;

  const ok = await sendMedia(phone, ins.insertId, text, req.user!.name, !!req.body?.as_voice);
  if (!ok) { res.status(400).json({ error: getLastError() || 'Falha ao enviar — confira a conexão na aba Conexão' }); return; }
  res.json({ success: true });
});

// ── POST /api/whatsapp-instance/chats/:phone/anotacao — anotação na timeline ─
router.post('/chats/:phone/anotacao', async (req: Request, res: Response) => {
  const texto = String(req.body?.texto || '').trim();
  if (!texto) { res.status(400).json({ error: 'Escreva a anotação' }); return; }
  const phone = String(req.params.phone).replace(/\D/g, '');
  const tail = phone.slice(-8);
  const [cli] = await db.query(
    `SELECT id FROM clients WHERE REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(phone,''),'(',''),')',''),'-',''),' ','') LIKE ? LIMIT 1`,
    [`%${tail}`]) as any;
  if (!cli.length) { res.status(400).json({ error: 'Este contato ainda não é um cliente cadastrado' }); return; }
  const { logTimeline } = await import('../services/TimelineService');
  await logTimeline({
    clientId: cli[0].id, eventType: 'whatsapp',
    description: `Anotação do atendimento (WhatsApp): ${texto}`,
    userId: req.user!.id,
  });
  res.status(201).json({ success: true });
});

// ── Etapas do quadro Kanban de contatos — totalmente editáveis pela usuária ──
router.get('/stages', async (_req: Request, res: Response) => {
  const [rows] = await db.query('SELECT id, name, color, position FROM whatsapp_stages ORDER BY position ASC, id ASC') as any;
  res.json(rows);
});

router.post('/stages', async (req: Request, res: Response) => {
  const name = String(req.body?.name || '').trim().slice(0, 60);
  if (!name) { res.status(400).json({ error: 'Nome da etapa é obrigatório' }); return; }
  const color = String(req.body?.color || '#6366f1').slice(0, 20);
  const [[mx]] = await db.query('SELECT COALESCE(MAX(position), -1) + 1 AS pos FROM whatsapp_stages') as any;
  const [r] = await db.query('INSERT INTO whatsapp_stages (name, color, position) VALUES (?, ?, ?)', [name, color, mx.pos]) as any;
  res.status(201).json({ id: r.insertId, name, color, position: mx.pos });
});

router.put('/stages/:id', async (req: Request, res: Response) => {
  const fields: string[] = []; const params: any[] = [];
  if (req.body?.name !== undefined) { fields.push('name = ?'); params.push(String(req.body.name).trim().slice(0, 60)); }
  if (req.body?.color !== undefined) { fields.push('color = ?'); params.push(String(req.body.color).slice(0, 20)); }
  if (req.body?.position !== undefined) { fields.push('position = ?'); params.push(Number(req.body.position) || 0); }
  if (!fields.length) { res.status(400).json({ error: 'Nada para atualizar' }); return; }
  params.push(req.params.id);
  await db.query(`UPDATE whatsapp_stages SET ${fields.join(', ')} WHERE id = ?`, params);
  res.json({ success: true });
});

router.delete('/stages/:id', async (req: Request, res: Response) => {
  // ON DELETE SET NULL em whatsapp_chat_meta.stage_id — contatos dessa etapa
  // voltam a cair na 1ª coluna do quadro, não somem.
  await db.query('DELETE FROM whatsapp_stages WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

// ── GET /api/whatsapp-instance/board — contatos agrupados por etapa ─────────
router.get('/board', async (_req: Request, res: Response) => {
  const [stages] = await db.query('SELECT id, name, color, position FROM whatsapp_stages ORDER BY position ASC, id ASC') as any;
  // Mesmas junções de audiência/parcela do GET /chats (whatsappSeveridade.ts
  // no front espelha a mesma lógica) — os cards do quadro também mostram a
  // etiqueta de urgência e o atendente responsável, não só na lista de Conversas.
  const [rows] = await db.query(`
    SELECT w.phone, MAX(w.client_id) AS client_id, MAX(cl.name) AS client_name,
           MAX(m.stage_id) AS stage_id, MAX(w.msg_time) AS last_time, MAX(m.push_name) AS push_name,
           MAX(m.unread) AS unread, MAX(m.labels) AS labels, MAX(au.name) AS assigned_user_name,
           MIN(aud.dias) AS proxima_audiencia_dias, MIN(parc.dias) AS parcela_vencendo_dias,
           SUBSTRING_INDEX(GROUP_CONCAT(w.body ORDER BY w.msg_time DESC, w.id DESC SEPARATOR '\\n§§'), '\\n§§', 1) AS last_body,
           SUBSTRING_INDEX(GROUP_CONCAT(w.from_me ORDER BY w.msg_time DESC, w.id DESC), ',', 1) AS last_from_me
      FROM whatsapp_messages w
      LEFT JOIN clients cl ON cl.id = w.client_id
      LEFT JOIN whatsapp_chat_meta m ON m.phone = w.phone
      LEFT JOIN users au ON au.id = m.assigned_user_id
      LEFT JOIN (
        SELECT COALESCE(ce.client_id, c.client_id) AS client_id, DATEDIFF(ce.start_datetime, CURDATE()) AS dias
          FROM calendar_events ce
          LEFT JOIN cases c ON c.id = ce.case_id
         WHERE ce.event_type = 'audiencia' AND ce.start_datetime >= CURDATE() AND ce.start_datetime < DATE_ADD(CURDATE(), INTERVAL 8 DAY)
      ) aud ON aud.client_id = w.client_id
      LEFT JOIN (
        SELECT client_id, DATEDIFF(due_date, CURDATE()) AS dias
          FROM installments
         WHERE status IN ('pendente', 'vencido', 'em_processamento') AND due_date < DATE_ADD(CURDATE(), INTERVAL 4 DAY)
      ) parc ON parc.client_id = w.client_id
     GROUP BY w.phone
     ORDER BY last_time DESC`) as any;
  const primeiraEtapa = stages[0]?.id ?? null;
  const board: Record<string, any[]> = {};
  for (const s of stages) board[s.id] = [];
  for (const r of rows) {
    const sid = r.stage_id ?? primeiraEtapa;
    if (sid == null || !board[sid]) continue;
    let labels: string[] = [];
    try { labels = JSON.parse(r.labels || '[]'); } catch { /* mantém vazio */ }
    board[sid].push({
      phone: r.phone, name: r.client_name || r.push_name || ('+' + r.phone), client_id: r.client_id,
      last_time: r.last_time, last_body: r.last_body, last_from_me: r.last_from_me, unread: r.unread, labels,
      assigned_user_name: r.assigned_user_name,
      proxima_audiencia_dias: r.proxima_audiencia_dias, parcela_vencendo_dias: r.parcela_vencendo_dias,
    });
  }
  await marcarPropostaEmAnalise(Object.values(board).flat());
  res.json({ stages, board });
});

// ── POST /api/whatsapp-instance/chats/:phone/stage — move no quadro ─────────
// Ao mover pra uma etapa, a etiqueta com o mesmo nome é aplicada ao contato
// automaticamente (pedido explícito — etapa e etiqueta ficam em sincronia).
router.post('/chats/:phone/stage', async (req: Request, res: Response) => {
  const phone = String(req.params.phone).replace(/\D/g, '');
  const stageId = req.body?.stage_id ? Number(req.body.stage_id) : null;
  let nomeEtapa: string | null = null;
  if (stageId) {
    const [[st]] = await db.query('SELECT name FROM whatsapp_stages WHERE id = ?', [stageId]) as any;
    nomeEtapa = st?.name || null;
  }
  const [[atual]] = await db.query('SELECT labels FROM whatsapp_chat_meta WHERE phone = ?', [phone]) as any;
  let labels: string[] = [];
  try { labels = JSON.parse(atual?.labels || '[]'); } catch { /* mantém vazio */ }
  if (nomeEtapa && !labels.includes(nomeEtapa)) labels.push(nomeEtapa);
  await db.query(
    `INSERT INTO whatsapp_chat_meta (phone, stage_id, labels) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE stage_id = VALUES(stage_id), labels = VALUES(labels)`,
    [phone, stageId, JSON.stringify(labels)]);
  res.json({ success: true, labels });
});

// ── Helpers de IA (leem a conversa) ─────────────────────────────────────────
async function conversaTexto(phone: string, limite = 250): Promise<string> {
  const [msgs] = await db.query(
    `SELECT from_me, body, msg_time FROM whatsapp_messages
      WHERE phone = ? ORDER BY msg_time DESC, id DESC LIMIT ?`, [phone, limite]) as any;
  return msgs.reverse().map((m: any) =>
    `[${new Date(m.msg_time).toLocaleString('pt-BR')}] ${m.from_me ? 'ESCRITÓRIO' : 'CLIENTE'}: ${m.body}`).join('\n');
}

// ── POST /api/whatsapp-instance/chats/:phone/resumo — resumo da conversa (IA)
router.post('/chats/:phone/resumo', async (req: Request, res: Response) => {
  const phone = String(req.params.phone).replace(/\D/g, '');
  const { garantirMidiaTranscrita } = await import('../services/whatsappTranscricao');
  await garantirMidiaTranscrita(phone);
  const texto = await conversaTexto(phone);
  if (!texto) { res.status(400).json({ error: 'Conversa vazia' }); return; }
  const { aiComplete } = await import('../services/aiAssistant');
  const r = await aiComplete(`Você é assistente de um escritório de advocacia (trabalhista, previdenciário, família e consumidor).
Leia a conversa de WhatsApp abaixo e produza um RESUMO CRONOLÓGICO DOS FATOS relatados pelo cliente, em português claro:
- fatos com datas (demissão, gravidez, descontos, negativas etc.);
- o que o cliente pede/espera;
- documentos que ele JÁ enviou ou mencionou;
- o que ainda FALTA (documentos ou informações);
- próximos passos sugeridos.
Seja fiel à conversa — NÃO invente nada. Formato: texto corrido com marcadores simples, sem markdown pesado.

CONVERSA:
${texto}`, 'groq');
  if (!r.ok) { res.status(400).json({ error: r.message || 'IA não configurada (defina GEMINI_API_KEY ou GROQ_API_KEY)' }); return; }
  res.json({ resumo: r.text });
});

// ── POST /api/whatsapp-instance/chats/:phone/extrair — dados p/ ficha (IA) ──
router.post('/chats/:phone/extrair', async (req: Request, res: Response) => {
  const phone = String(req.params.phone).replace(/\D/g, '');
  const texto = await conversaTexto(phone);
  if (!texto) { res.status(400).json({ error: 'Conversa vazia' }); return; }
  const { aiComplete } = await import('../services/aiAssistant');
  const r = await aiComplete(`Leia a conversa de WhatsApp abaixo (escritório de advocacia) e devolva APENAS um JSON válido, sem comentários, no formato:
{"nome": "nome completo do cliente ou vazio", "area": "trabalhista|previdenciario|consumidor|familia|gestante|civel|outro", "cidade": "cidade/UF ou vazio", "resumo": "resumo dos fatos em até 400 caracteres", "faltantes": ["documento ou informação que falta", "..."]}
Não invente dados — use vazio quando não houver.

CONVERSA:
${texto}`, 'groq');
  if (!r.ok) { res.status(400).json({ error: r.message || 'IA não configurada' }); return; }
  try {
    const clean = String(r.text || '').replace(/```json|```/g, '').trim();
    const j = JSON.parse(clean.slice(clean.indexOf('{'), clean.lastIndexOf('}') + 1));
    res.json({ nome: j.nome || '', area: j.area || '', cidade: j.cidade || '', resumo: j.resumo || '', faltantes: Array.isArray(j.faltantes) ? j.faltantes : [] });
  } catch { res.status(400).json({ error: 'A IA não devolveu um formato válido — tente de novo' }); }
});

// ── Respostas rápidas (templates de atalho, ex: digitar "/saudacao") ────────
// Guardadas na própria Uazapi (POST /quickreply/edit) — não duplicamos numa
// tabela local, ela já é a fonte da verdade e sincroniza com o app oficial
// do WhatsApp Business quando marcado onWhatsApp.
router.get('/quickreplies', async (_req: Request, res: Response) => {
  res.json(await listarRespostasRapidas());
});
router.post('/quickreplies', async (req: Request, res: Response) => {
  const shortCut = String(req.body?.shortCut || '').trim();
  const text = String(req.body?.text || '').trim();
  if (!shortCut || !text) { res.status(400).json({ error: 'Informe o atalho e o texto' }); return; }
  const r = await salvarRespostaRapida({ shortCut, type: 'text', text });
  if (!r.ok) { res.status(400).json({ error: r.error || 'Não deu pra salvar' }); return; }
  res.status(201).json({ success: true });
});
router.put('/quickreplies/:id', async (req: Request, res: Response) => {
  const shortCut = String(req.body?.shortCut || '').trim();
  const text = String(req.body?.text || '').trim();
  if (!shortCut || !text) { res.status(400).json({ error: 'Informe o atalho e o texto' }); return; }
  const r = await salvarRespostaRapida({ id: req.params.id, shortCut, type: 'text', text });
  if (!r.ok) { res.status(400).json({ error: r.error || 'Não deu pra salvar' }); return; }
  res.json({ success: true });
});
router.delete('/quickreplies/:id', async (req: Request, res: Response) => {
  const ok = await excluirRespostaRapida(req.params.id);
  if (!ok) { res.status(400).json({ error: 'Não deu pra excluir' }); return; }
  res.json({ success: true });
});

// ── GET /api/whatsapp-instance/proximos-horarios?n=2 ─────────────────────────
// Puxa os próximos N horários livres de verdade na agenda (mesmo cálculo do
// agendamento público — ver agenda-public.ts) pra sugerir no chat, pronto
// pra colar e mandar. Endpoint AUTENTICADO e independente do toggle
// "agenda_self_service_ativo": ela quer sugerir horário manualmente pelo
// WhatsApp mesmo que o link de auto-agendamento esteja desligado.
const DIAS_SEMANA_PT = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
function fmtSlotPt(startLocalStr: string): string {
  const [dataStr, horaStr] = startLocalStr.split('T');
  const [y, m, d] = dataStr.split('-').map(Number);
  const diaSemana = DIAS_SEMANA_PT[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${diaSemana}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')} às ${horaStr}`;
}
router.get('/proximos-horarios', async (req: Request, res: Response) => {
  const n = Math.min(5, Math.max(1, parseInt(String(req.query.n || '2'), 10) || 2));
  const dataInicioStr = hojeStrBrasilia();
  const dataFimStr = addDaysToDateStr(dataInicioStr, 20); // janela maior que os 14 dias públicos — garante achar N livres mesmo com agenda cheia
  const expediente = await buscarExpediente();
  const eventosExistentes = await buscarEventosExistentes(dataInicioStr, dataFimStr);
  const slots = calcularSlotsDisponiveis(expediente, eventosExistentes, dataInicioStr, dataFimStr).slice(0, n);

  if (!slots.length) { res.json({ slots: [], texto_sugerido: null }); return; }
  const formatados = slots.map((s) => fmtSlotPt(s.start_datetime));
  const texto_sugerido = slots.length === 1
    ? `Tenho disponibilidade em ${formatados[0]}. Esse horário funciona pra você?`
    : `Tenho disponibilidade em ${formatados.slice(0, -1).join(', ')} ou ${formatados[formatados.length - 1]}. Qual dessas opções funciona melhor para você?`;
  res.json({ slots, formatados, texto_sugerido });
});

export default router;
