/**
 * Espelho do WhatsApp (22/12/2026, pedido da Jessica: "precisa estar inteiramente
 * espelhada"). Três defeitos medidos em produção:
 *  - a confirmação de entrega nunca chegava: o evento se chama "messages_update",
 *    e o CRM assinava "message_status", que não existe;
 *  - mensagem que chegava durante uma publicação (502) ou com a conexão caída se
 *    perdia: 61 fora do CRM só nas 40 conversas mais recentes;
 *  - um eco sem status apagava o status já conhecido.
 * Aqui: status num vocabulário só, que nunca anda para trás, e a conferência
 * periódica com a Uazapi, que grava o que faltou. Só lê e grava; nunca envia.
 */
export type StatusEntrega = 'queued' | 'sent' | 'delivered' | 'read' | 'played' | 'failed';
export const ORDEM_STATUS: StatusEntrega[] = ['queued', 'failed', 'sent', 'delivered', 'read', 'played'];

/** Traduz os nomes que a Uazapi usa. Nome desconhecido vira null (não inventa). */
export function statusEntrega(bruto: unknown): StatusEntrega | null {
  const s = String(bruto ?? '').trim().toLowerCase();
  if (!s) return null;
  if (s.includes('played')) return 'played';
  if (s.includes('read')) return 'read';
  if (s.includes('deliver')) return 'delivered';
  if (s === 'failed' || s === 'error' || s === 'canceled') return 'failed';
  if (s === 'sent' || s === 'server_ack') return 'sent';
  if (s === 'queued' || s === 'pending') return 'queued';
  return null;
}

/** Evento messages_update → ids e status. Outros tipos (fixada, apagada…) são ignorados. */
export function lerAtualizacao(payload: any): { ids: string[]; status: StatusEntrega } | null {
  const e = payload?.event || {};
  if (e.IsGroup) return null;
  const status = statusEntrega(payload?.state) || statusEntrega(e.Type);
  const ids = (Array.isArray(e.MessageIDs) ? e.MessageIDs : []).map(String).filter(Boolean);
  return status && ids.length ? { ids, status } : null;
}

/** SQL que só deixa o status avançar (eventos podem chegar fora de ordem). */
export function sqlStatusAvanca(novo: string): string {
  const l = ORDEM_STATUS.map((s) => `'${s}'`).join(',');
  return `status = IF(FIELD(${novo}, ${l}) > FIELD(COALESCE(status,''), ${l}), ${novo}, status)`;
}

/** Telefone para envio: com DDD e sem o 55, completa o 55. */
export function telefoneDeEnvio(v: unknown): string {
  const d = String(v ?? '').replace(/\D/g, '');
  return d.length === 10 || d.length === 11 ? `55${d}` : d;
}

/** Motivo da falha em português, para a tela dizer o que fazer. */
export function motivoDaFalha(e: { status?: number; message?: string } | null | undefined, digitos = ''): string {
  if (digitos && (digitos.length < 12 || digitos.length > 13)) return 'Este contato não mostra o número de telefone, ou o número está incompleto. Confira o telefone na ficha.';
  const m = String(e?.message || '').toLowerCase();
  if (e?.status === 463) return 'O WhatsApp limitou o envio deste número por enquanto. Espere algumas horas e responda só quem já escreveu para vocês.';
  if (e?.status === 429) return 'Muitas mensagens seguidas. Espere um minuto e envie de novo.';
  if (e?.status === 401 || /disconnect|not connected|session|logged out/.test(m)) return 'O WhatsApp do escritório está desconectado. Conecte de novo na aba Conexão.';
  if (/not on whatsapp|not a whatsapp|invalid (number|jid)|not registered/.test(m)) return 'Este número não tem WhatsApp. Confira o telefone.';
  if (/fetch failed|timeout|econn|network/.test(m)) return 'O serviço do WhatsApp não respondeu. A mensagem não saiu; tente de novo.';
  return `A mensagem não saiu${e?.message ? ` (${String(e.message).slice(0, 120)})` : ''}. Tente de novo.`;
}

export interface MensagemUazapi { messageid?: string; chatid?: string; isGroup?: boolean; fromMe?: boolean; status?: string; messageType?: string; messageTimestamp?: number }

/** Das mensagens da Uazapi, separa as que o CRM não tem e os status que mudaram. */
export function compararComCrm(uaz: MensagemUazapi[], crm: Map<string, string | null>) {
  const faltam: MensagemUazapi[] = [], status: { id: string; status: StatusEntrega }[] = [];
  for (const m of uaz) {
    if (!m.messageid || m.isGroup) continue;
    if (!crm.has(m.messageid)) { faltam.push(m); continue; }
    const novo = m.fromMe ? statusEntrega(m.status) : null, atual = statusEntrega(crm.get(m.messageid));
    if (novo && ORDEM_STATUS.indexOf(novo) > (atual ? ORDEM_STATUS.indexOf(atual) : -1)) status.push({ id: m.messageid, status: novo });
  }
  faltam.sort((a, b) => Number(a.messageTimestamp || 0) - Number(b.messageTimestamp || 0));
  return { faltam, status };
}

export async function aplicarStatus(ids: string[], status: StatusEntrega): Promise<void> {
  const { db } = await import('../config/database');
  const [r] = await db.query(`UPDATE whatsapp_messages SET ${sqlStatusAvanca('?')} WHERE message_id IN (?) AND from_me = 1`, [status, status, ids]) as any;
  if (!r.changedRows) return;
  const [tel] = await db.query('SELECT DISTINCT phone FROM whatsapp_messages WHERE message_id IN (?)', [ids]) as any;
  const { emitWaUpdate } = await import('./waSocket');
  for (const t of tel) emitWaUpdate(t.phone);
}

const EVENTOS = ['messages', 'messages_update', 'presence', 'connection'];

/** Confere se a Uazapi avisa o CRM de entrega e leitura; corrige sem precisar reconectar. */
export async function garantirWebhook(): Promise<boolean> {
  const { uazapi } = await import('./uazapiClient');
  const [w] = (await uazapi.getWebhook()) || [];
  if (w?.enabled && EVENTOS.every((e) => (w.events || []).includes(e))) return false;
  const base = (process.env.APP_BASE_URL || 'https://crm.advogadaleticiabarros.com.br').replace(/\/+$/, '');
  await uazapi.setWebhook(`${base}/api/public/uazapi-webhook`, EVENTOS);
  return true;
}

let rodando = false;
/**
 * Confere as conversas mais recentes com a Uazapi. Mensagem que falta entra na conversa
 * (as antigas sem disparar agente, aviso nem lead novo).
 */
export async function espelharRecentes(conversas = 15, porConversa = 40): Promise<{ conversas: number; recuperadas: number; status: number }> {
  if (rodando) return { conversas: 0, recuperadas: 0, status: 0 };
  rodando = true;
  try {
    const { uazapi, uazapiConfigured } = await import('./uazapiClient');
    if (!uazapiConfigured()) return { conversas: 0, recuperadas: 0, status: 0 };
    const { db } = await import('../config/database');
    const { processarMensagem } = await import('../routes/whatsapp-webhook');
    const r = await uazapi.findChats({ sort: '-wa_lastMsgTimestamp', limit: conversas });
    const chats = (r?.chats || []).filter((c: any) => c.wa_chatid && !c.wa_isGroup && /@(s\.whatsapp\.net|lid)$/.test(c.wa_chatid));
    let recuperadas = 0, mudou = 0;
    for (const c of chats) {
      const q = await uazapi.findMessages({ chatid: c.wa_chatid, limit: porConversa }).catch(() => null);
      const msgs: MensagemUazapi[] = q?.messages || [];
      if (!msgs.length) continue;
      const [ja] = await db.query('SELECT message_id, status FROM whatsapp_messages WHERE message_id IN (?)', [msgs.map((m) => m.messageid || '')]) as any;
      const { faltam, status } = compararComCrm(msgs, new Map(ja.map((x: any) => [x.message_id, x.status])));
      for (const s of status) { await aplicarStatus([s.id], s.status); mudou++; }
      for (const m of faltam) if (await processarMensagem(m, { phone: c.phone, wa_name: c.wa_name }, { recuperada: true })) recuperadas++;
    }
    return { conversas: chats.length, recuperadas, status: mudou };
  } finally { rodando = false; }
}
