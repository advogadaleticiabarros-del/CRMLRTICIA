import { db } from '../config/database';
import { aiComplete } from './aiAssistant';
import { sendText } from './uazapiInstance';
import { registrarAcaoAgente } from './usoIa';
import { COMANDANTES_PADRAO, parseNumerosComandantes } from './assistenteRegras';
import { trechosDeConversa, promptGuia, parseGuia, guiaEmTexto, ehMensagemHumana } from './tomDeVoz';
import { PERGUNTAS_POR_AREA, deveResponder, montarPromptAtendente, parseRespostaAtendente, alertasDaResposta, type ContatoAtendente } from './atendente';
import { comApresentacao, instrucoesAutomatico, lerConfig, origemDoContato, podeResponderSozinha, type ConfigAutomatico } from './atendimentoAutomatico';
import { instrucaoConhecimento, numerosVieramDoCofre } from './cofreRespostas';
import { calcularCapacidade, perguntasQueFaltam } from './copilotoComercial';

/**
 * Dra. Lívia com banco, IA e WhatsApp (regras em atendente.ts e tomDeVoz.ts).
 * Modo rascunho: ela prepara a resposta, a equipe envia/edita/descarta. Com o
 * atendimento automático LIGADO na tela, responde sozinha só o que passa em
 * podeResponderSozinha (atendimentoAutomatico.ts).
 * Desligar de emergência: ATENDENTE_DESLIGADO=1 no .env.
 */

const fim8 = (p: string | null | undefined) => String(p || '').replace(/\D/g, '').slice(-8);
const NUMERO_DRA = COMANDANTES_PADRAO.split(',')[0];

async function comandantes(): Promise<string[]> {
  const [[r]] = await db.query("SELECT setting_value FROM office_settings WHERE setting_key = 'assistente_whatsapp_numeros'").catch(() => [[null]]) as any;
  return parseNumerosComandantes(r?.setting_value || COMANDANTES_PADRAO);
}

async function salvarConfig(chave: string, valor: string) {
  await db.query('INSERT INTO office_settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)', [chave, valor]);
}

// ── Tom de voz ──────────────────────────────────────────────────────────────

/** Lê 90 dias de conversas escritas pela equipe e atualiza o guia de tom de voz (CRM + Cérebro). */
export async function estudarTomDeVoz() {
  const [msgs] = await db.query(
    "SELECT phone, from_me, body, sent_by, msg_time FROM whatsapp_messages WHERE msg_time >= NOW() - INTERVAL 90 DAY AND body <> '' ORDER BY msg_time DESC LIMIT 8000") as any;
  const trechos = trechosDeConversa(msgs, await comandantes());
  if (trechos.length < 3) return { conversas: trechos.length, guia: false };
  const r = await aiComplete(promptGuia(trechos), 'openai');
  const g = r.ok && r.text ? parseGuia(r.text) : null;
  if (!g) return { conversas: trechos.length, guia: false };
  await salvarConfig('guia_tom_de_voz', JSON.stringify(g));
  await import('./cerebroServico').then((m) => m.importarNotas([{ caminho: 'CRM/Guia de tom de voz do escritório.md', texto: guiaEmTexto(g) }])).catch(() => {});
  registrarAcaoAgente('atendente', `estudou ${trechos.length} conversas da equipe e atualizou o guia de tom de voz`);
  return { conversas: trechos.length, guia: true };
}

export async function guiaAtual(): Promise<{ texto: string; guia: any | null }> {
  const [[r]] = await db.query("SELECT setting_value FROM office_settings WHERE setting_key = 'guia_tom_de_voz'").catch(() => [[null]]) as any;
  try { const g = r?.setting_value ? JSON.parse(r.setting_value) : null; return { texto: g ? guiaEmTexto(g) : '', guia: g }; } catch { return { texto: '', guia: null }; }
}

// ── Atendimento automático ──────────────────────────────────────────────────
export async function configAutomatico(): Promise<ConfigAutomatico> {
  const [[r]] = await db.query("SELECT setting_value FROM office_settings WHERE setting_key = 'atendente_automatico'").catch(() => [[null]]) as any;
  return lerConfig(r?.setting_value);
}
export async function salvarConfigAutomatico(c: unknown, quem: string): Promise<ConfigAutomatico> {
  const nova = lerConfig(c), antes = await configAutomatico();
  await salvarConfig('atendente_automatico', JSON.stringify(nova));
  if (nova.ligado !== antes.ligado) registrarAcaoAgente('atendente', `teve o atendimento automático ${nova.ligado ? 'ligado' : 'desligado'} por ${quem}`);
  return nova;
}

/** Tenta responder sozinha o rascunho recém-criado. Na dúvida, deixa a sugestão com o motivo. */
async function tentarSozinha(id: number, d: { phone: string; contato: ContatoAtendente; config: ConfigAutomatico; lista: any[]; resposta: string; urgente: boolean; encaminhar: string | null; alertas: string[]; duvida: { conhecimento: string | null; motivo: string } | null }): Promise<boolean> {
  const doCliente = d.lista.filter((m) => !m.from_me), ultima = doCliente[doCliente.length - 1];
  const [[l]] = await db.query("SELECT source, utm_source FROM leads WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone,''), '[^0-9]', ''), 8) = ? ORDER BY id DESC LIMIT 1", [fim8(d.phone)]).catch(() => [[null]]) as any;
  const [[n]] = await db.query("SELECT COUNT(*) AS total, SUM(decidido_em >= NOW() - INTERVAL 24 HOUR) AS hoje FROM atendente_rascunhos WHERE phone = ? AND decidido_por = 'automático' AND status = 'enviada'", [d.phone]) as any;
  const [escreveram] = await db.query('SELECT DISTINCT sent_by FROM whatsapp_messages WHERE phone = ? AND from_me = 1', [d.phone]) as any;
  const [[m]] = await db.query(
    `SELECT m.triagem_categoria, m.blocked, s.name AS etapa, w.tipo FROM (SELECT ? AS phone) p LEFT JOIN whatsapp_chat_meta m ON m.phone = p.phone
       LEFT JOIN whatsapp_stages s ON s.id = m.stage_id LEFT JOIN whatsapp_conversa_dados w ON w.phone = p.phone`, [d.phone]) as any;
  const r = podeResponderSozinha({
    config: d.config, tipoContato: d.contato.tipo, origem: origemDoContato(l?.utm_source || l?.source || null, doCliente.map((m) => String(m.body || ''))),
    ultimaDoCliente: String(ultima?.body || ''), temMidia: !!ultima?.media_id, resposta: d.resposta, urgente: d.urgente, encaminhar: d.encaminhar,
    alertas: d.alertas, jaRespondeu: Number(n?.hoje) || 0, duvida: d.duvida, agora: new Date(),
    equipeJaConversou: escreveram.some((x: any) => ehMensagemHumana(x.sent_by)),
    foraDoAtendimento: !!m?.blocked || [m?.triagem_categoria, m?.tipo].some((x) => ['pessoal', 'parceiro', 'parte_contraria', 'servico'].includes(x)) || /pessoal|parceir|parte contr|arquivad/i.test(m?.etapa || ''),
  });
  if (!r.pode) {
    if (d.config.ligado) await db.query('UPDATE atendente_rascunhos SET alertas = ? WHERE id = ?', [JSON.stringify([...d.alertas, `não respondi sozinha: ${r.motivo}`]), id]);
    return false;
  }
  const { executarEnvioAprovado } = await import('./envioAprovado');
  const texto = comApresentacao(d.resposta, !Number(n?.total));
  if (!(await executarEnvioAprovado(d.phone, texto, { tipo: 'texto' }, 'Agente Lívia, assistente virtual (automático)'))) return false;
  await db.query("UPDATE atendente_rascunhos SET status = 'enviada', resposta_final = ?, decidido_por = 'automático', decidido_em = NOW() WHERE id = ?", [texto, id]);
  registrarAcaoAgente('atendente', `respondeu sozinha ${d.contato.nome || 'um contato novo'}`);
  return true;
}

/** Sugestão pendente desta conversa, para aparecer junto da caixa de mensagem. */
export async function sugestaoDaConversa(phone: string) {
  const [[r]] = await db.query(
    "SELECT id, agente, resposta, mensagem_cliente, urgente, alertas, encaminhar, created_at FROM atendente_rascunhos WHERE phone = ? AND status = 'pendente' AND created_at >= NOW() - INTERVAL 15 DAY ORDER BY id DESC LIMIT 1",
    [String(phone).replace(/\D/g, '')]) as any;
  if (!r) return null;
  const { NOME_AGENTE } = await import('./aprovacaoMensagens');
  let alertas = r.alertas;
  if (typeof alertas === 'string') { try { alertas = JSON.parse(alertas); } catch { alertas = []; } }
  return { ...r, quem: NOME_AGENTE[r.agente] || 'Agente', alertas: Array.isArray(alertas) ? alertas : [] };
}

// ── Rascunhos ───────────────────────────────────────────────────────────────

// Cliente costuma mandar várias mensagens seguidas: espera 90 s e responde tudo de uma vez.
const espera = new Map<string, NodeJS.Timeout>();
export function agendarRascunho(phone: string, clientId: number | null, parceiro: boolean): void {
  if (process.env.ATENDENTE_DESLIGADO === '1') return;
  const k = fim8(phone);
  const t = espera.get(k);
  if (t) clearTimeout(t);
  espera.set(k, setTimeout(() => {
    espera.delete(k);
    gerarRascunho(phone, clientId, parceiro).catch((e) => console.error('[atendente] falhou:', e?.message || e));
  }, 90_000));
}

async function contatoDe(phone: string, clientId: number | null): Promise<ContatoAtendente> {
  if (clientId) {
    const [[c]] = await db.query('SELECT name FROM clients WHERE id = ?', [clientId]) as any;
    const [[cs]] = await db.query('SELECT legal_area FROM cases WHERE client_id = ? ORDER BY id DESC LIMIT 1', [clientId]).catch(() => [[null]]) as any;
    const [procs] = await db.query(
      `SELECT lp.process_number,
              (SELECT CONCAT(DATE_FORMAT(pm.movement_date, '%d/%m/%Y'), ': ', COALESCE(JSON_UNQUOTE(JSON_EXTRACT(pm.ai_summary, '$.resumo')), pm.title, ''))
                 FROM process_movements pm WHERE pm.process_id = lp.id ORDER BY pm.movement_date DESC LIMIT 1) AS ultima
         FROM legal_processes lp WHERE lp.client_id = ? AND lp.status = 'ativo' LIMIT 5`, [clientId]).catch(() => [[]]) as any;
    return { tipo: 'cliente', nome: c?.name || null, area: cs?.legal_area || null, processos: procs.map((p: any) => ({ numero: p.process_number, ultimaMov: p.ultima ? String(p.ultima).slice(0, 300) : null })) };
  }
  const [[l]] = await db.query("SELECT name, legal_area FROM leads WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone,''), '[^0-9]', ''), 8) = ? ORDER BY id DESC LIMIT 1", [fim8(phone)]).catch(() => [[null]]) as any;
  return l ? { tipo: 'possivel_cliente', nome: l.name, area: l.legal_area, processos: [] } : { tipo: 'novo', nome: null, area: null, processos: [] };
}

/** A próxima pergunta sutil que o Dr. Otávio ainda precisa (situação, salário, verbas, decisão, pagamento). */
async function perguntaSutilDo(phone: string): Promise<string | null> {
  const [[l]] = await db.query(
    "SELECT capacidade_sinais FROM leads WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone,''), '[^0-9]', ''), 8) = ? ORDER BY id DESC LIMIT 1", [fim8(phone)]).catch(() => [[null]]) as any;
  let sinais = {};
  try { const s = typeof l?.capacidade_sinais === 'string' ? JSON.parse(l.capacidade_sinais) : l?.capacidade_sinais; sinais = s?.sinais || {}; } catch { /* sem qualificação */ }
  return perguntasQueFaltam(calcularCapacidade(sinais), 1)[0] || null;
}

export async function gerarRascunho(phone: string, clientId: number | null, parceiro: boolean): Promise<number | null> {
  const [msgs] = await db.query(
    'SELECT from_me, body, sent_by, msg_time, media_id FROM whatsapp_messages WHERE phone = ? ORDER BY msg_time DESC LIMIT 30', [phone]) as any;
  const lista = [...msgs].reverse();
  const ultimaCliente = [...lista].reverse().find((m: any) => !m.from_me);
  if (!ultimaCliente) return null;
  const ultimaHumana = [...lista].reverse().find((m: any) => m.from_me && ehMensagemHumana(m.sent_by));
  const ultimaHumanaHaMin = ultimaHumana ? (Date.now() - new Date(ultimaHumana.msg_time).getTime()) / 60000 : null;
  const ehComandante = (await comandantes()).some((c) => fim8(c) === fim8(phone));
  if (!deveResponder({ comandante: ehComandante, parceiro, texto: ultimaCliente.body, ultimaHumanaHaMin })) return null;

  const guia = (await guiaAtual()).texto;
  // Objeção a uma proposta enviada: quem responde é o Dr. Rafael (negociação).
  const negociacao = await import('./negociadorServico')
    .then((m) => m.tentarNegociacao({ phone, clientId, lista, guia }))
    .catch((e) => { console.error('[negociador] falhou:', e?.message || e); return null; });
  if (negociacao) return negociacao;

  const contato = await contatoDe(phone, clientId);
  const [mem] = await db.query("SELECT texto FROM agente_memorias WHERE agente = 'atendente' ORDER BY id DESC LIMIT 8").catch(() => [[]]) as any;
  const area = String(contato.area || '').toLowerCase();
  const config = await configAutomatico();
  const automatico = config.ligado && contato.tipo !== 'cliente';
  const sutil = contato.tipo === 'cliente' ? null : await perguntaSutilDo(phone);
  const montar = (conhecimento: string) => montarPromptAtendente({
    extra: [automatico ? instrucoesAutomatico(config) : '', conhecimento].filter(Boolean).join('\n\n'),
    guia, correcoes: mem.map((m: any) => m.texto), contato,
    conversa: lista.map((m: any) => `${m.from_me ? 'Escritório' : 'Cliente'}: ${String(m.body || '').replace(/\s+/g, ' ').slice(0, 500)}`),
    perguntas: PERGUNTAS_POR_AREA[area] || PERGUNTAS_POR_AREA.geral,
    perguntaSutil: sutil,
  });
  const perguntar = async (conhecimento: string) => {
    const r = await aiComplete(montar(conhecimento), 'openai');
    return r.ok && r.text ? parseRespostaAtendente(r.text) : null;
  };
  let resp = await perguntar('');
  if (!resp) return null;

  // Dúvida jurídica: a resposta vem do cofre (ou de pesquisa em fonte oficial, que entra no cofre).
  let duvida: { conhecimento: string | null; motivo: string } | null = null, doCofre: { id: number; reaproveitou: boolean } | null = null;
  if (resp.duvida) {
    const c = await import('./cofreRespostasServico').then((m) => m.consultarCofre(resp!.duvida!))
      .catch((e) => { console.error('[cofre] falhou:', e?.message || e); return { achou: false as const, motivo: 'o cofre não respondeu' }; });
    const nova = c.achou ? await perguntar(instrucaoConhecimento(c.item)) : null;
    if (c.achou && nova) {
      resp = { ...nova, urgente: nova.urgente || resp.urgente, motivo_urgencia: nova.motivo_urgencia || resp.motivo_urgencia };
      duvida = { conhecimento: c.item.resposta, motivo: '' };
      doCofre = { id: c.item.id, reaproveitou: c.reaproveitou };
    } else duvida = { conhecimento: null, motivo: c.achou ? 'a IA não montou a resposta' : c.motivo };
  }

  // Só substitui rascunhos de atendimento: os dos outros agentes (documentos, assinatura) ficam para aprovar.
  await db.query("UPDATE atendente_rascunhos SET status = 'substituida' WHERE phone = ? AND status = 'pendente' AND agente IN ('atendente','negociador')", [phone]);
  // Percentual ou valor que está na resposta do cofre é informação da lei, não preço do escritório.
  const alertas = alertasDaResposta(resp.resposta).filter((a) => !(a === 'fala de valores' && duvida?.conhecimento
    && numerosVieramDoCofre(resp!.resposta, duvida.conhecimento) && !/honor[aá]rio|valor da consulta/i.test(resp!.resposta)));
  const [ins] = await db.query(
    `INSERT INTO atendente_rascunhos (phone, client_id, nome, mensagem_cliente, resposta, intencao, area, urgente, motivo_urgencia, encaminhar, alertas)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [phone, clientId, contato.nome, String(ultimaCliente.body).slice(0, 4000), resp.resposta, resp.intencao, resp.area, resp.urgente ? 1 : 0,
     resp.motivo_urgencia || null, resp.encaminhar, JSON.stringify(alertas)]) as any;
  if (doCofre) await import('./cofreRespostasServico').then((m) => m.registrarUso(doCofre!.id, ins.insertId, doCofre!.reaproveitou)).catch((e) => console.error('[cofre] uso:', e?.message || e));
  if (automatico && await tentarSozinha(ins.insertId, { phone, contato, config, lista, resposta: resp.resposta, urgente: resp.urgente, encaminhar: resp.encaminhar, alertas, duvida })) return ins.insertId;
  const nome = contato.nome || `+${phone}`;
  const [admins] = await db.query("SELECT id FROM users WHERE role IN ('admin','advogado','staff') AND active = 1").catch(() => [[]]) as any;
  for (const a of admins) {
    await db.query(
      `INSERT INTO notifications (user_id, client_id, title, message, notification_type, channel, scheduled_at, status)
       VALUES (?, ?, ?, ?, 'atendente_rascunho', 'sistema', NOW(), 'pendente')`,
      [a.id, clientId, `${resp.urgente ? '🚨 ' : '💬 '}Dra. Lívia preparou uma resposta para ${nome}`,
       `${resp.resposta.slice(0, 200)}\n\nA sugestão está na conversa do WhatsApp.`]).catch(() => {});
  }
  if (resp.urgente) await sendText(NUMERO_DRA, `🚨 *Atendimento urgente* — ${nome}\n${resp.motivo_urgencia || ultimaCliente.body.slice(0, 200)}\n\nA Dra. Lívia deixou uma resposta pronta para aprovar no CRM (Escritório virtual).`, 'Agente Dra. Lívia').catch(() => false);
  registrarAcaoAgente('atendente', `preparou resposta para ${nome} (${resp.intencao.replace('_', ' ')})`);
  return ins.insertId;
}

export async function listarRascunhos(status = 'pendente') {
  const [rows] = await db.query(
    'SELECT * FROM atendente_rascunhos WHERE status = ? ORDER BY urgente DESC, created_at DESC LIMIT 50', [status]) as any;
  return rows;
}

export async function enviarRascunho(id: number, texto: string, quem: string): Promise<{ ok: boolean; erro?: string }> {
  const [[r]] = await db.query('SELECT * FROM atendente_rascunhos WHERE id = ?', [id]) as any;
  if (!r) return { ok: false, erro: 'Rascunho não encontrado' };
  if (r.status !== 'pendente') return { ok: false, erro: `Este rascunho já está como "${r.status}".` };
  const final = String(texto || r.resposta).trim();
  const agente = r.agente || 'atendente';
  const { NOME_AGENTE } = await import('./aprovacaoMensagens');
  // "Agente" no sent_by: o estudo de tom de voz não aprende com o texto dos agentes.
  // Sai do jeito que o agente ou a automação montou (texto, botões, PIX): ver envioAprovado.ts.
  const { executarEnvioAprovado, lerEnvio } = await import('./envioAprovado');
  const ok = await executarEnvioAprovado(r.phone, final.slice(0, 4000), lerEnvio(r.envio), `Agente ${NOME_AGENTE[agente] || 'Dra. Lívia'} (aprovado por ${quem})`);
  if (!ok) return { ok: false, erro: (await import('./uazapiInstance')).getLastError() || 'Não deu para enviar: confira se o WhatsApp está conectado.' };
  const editada = final !== String(r.resposta).trim();
  await db.query("UPDATE atendente_rascunhos SET status = ?, resposta_final = ?, decidido_por = ?, decidido_em = NOW() WHERE id = ?",
    [editada ? 'editada' : 'enviada', final, quem, id]);
  if (editada) {
    await db.query("INSERT INTO agente_memorias (agente, tipo, texto) VALUES (?, 'correcao', ?)",
      [agente, `Em vez de "${String(r.resposta).slice(0, 220)}", a equipe enviou "${final.slice(0, 220)}".`]);
  }
  registrarAcaoAgente(agente, `teve a resposta para ${r.nome || r.phone} ${editada ? 'ajustada e enviada' : 'aprovada e enviada'} por ${quem}`);
  return { ok: true };
}

export async function descartarRascunho(id: number, quem: string, motivo: string | null) {
  const [[r]] = await db.query('SELECT agente FROM atendente_rascunhos WHERE id = ?', [id]) as any;
  await db.query("UPDATE atendente_rascunhos SET status = 'descartada', decidido_por = ?, decidido_em = NOW() WHERE id = ? AND status = 'pendente'", [quem, id]);
  if (motivo && motivo.trim()) {
    await db.query("INSERT INTO agente_memorias (agente, tipo, texto) VALUES (?, 'correcao', ?)",
      [r?.agente || 'atendente', `Resposta descartada: ${motivo.trim().slice(0, 400)}`]);
  }
}
