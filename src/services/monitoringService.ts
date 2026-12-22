import { analisarPrazoIntimacao, poloDoCliente } from './prazoIntimacao';
import { identificarGatilho } from '../utils/deteccaoPrazo';
import { melhorFase } from '../utils/faseProcesso';
import crypto from 'crypto';
import { db } from '../config/database';
import { getActiveProvider, getProvider } from './processProviders';
import { aliasFromProcessNumber } from './datajud';
import { fetchDjenByOAB, groupPublicationsByProcess, DjenPublication, DjenProcess } from './djen';
import { notificationService } from './NotificationService';
import { telegramNotificationService } from './TelegramNotificationService';
import { logTimeline } from './TimelineService';
import { runIntimacaoPlaybooks } from './automationService';
import { interpretarMovimentacao, extrairNomeacaoDativa, extrairArbitramentoDativo, aiComplete, aiCompleteJson } from './aiAssistant';
import { lerDecisaoEAvisar, ResultadoLeitura, chaveLeitura, TEXTO_MINIMO_LEITURA } from './leitorDecisao';
import { registrarAcaoAgente } from './usoIa';
import { sendText, avisarFalhaEnvioWhatsapp } from './uazapiInstance';
import { plural } from '../utils/plural';

// ── Sugestão de fase processual a partir do texto das movimentações ──────────
// Regras em src/utils/faseProcesso.ts (puras, com teste).
/** Recalcula a fase SUGERIDA do processo (maior estágio detectado nas movimentações). */
export async function recomputeSuggestedPhase(processId: number): Promise<void> {
  try {
    const [movs] = await db.query('SELECT title, description FROM process_movements WHERE process_id = ?', [processId]) as any;
    const best = melhorFase(movs.map((m: any) => `${m.title || ''} ${m.description || ''}`));
    if (best) await db.query('UPDATE legal_processes SET suggested_phase = ? WHERE id = ?', [best, processId]);
  } catch { /* best-effort */ }
}

function hashMovement(processNumber: string, date: string | null, description: string): string {
  return crypto.createHash('sha256').update(`${processNumber}|${date || ''}|${description}`).digest('hex');
}

// Compartilhado entre este arquivo e courtEmailMonitorService.ts — os dois
// montam aviso de WhatsApp de processo e os dois já tiveram o mesmo bug
// (mensagem sem nome do cliente mesmo já vinculado, corrigido separadamente
// em 03 e 04/09/2026). Extraído pra não copiar essa consulta uma 3ª vez.
export async function buscarNomeCliente(clientId: number | null): Promise<string | null> {
  if (!clientId) return null;
  const [[cl]] = await db.query('SELECT name FROM clients WHERE id = ?', [clientId]) as any;
  return cl?.name || null;
}

function isDatajudSource(source: string): boolean {
  // Ligação oficial com o tribunal (MNI, `mni_*`): como o DataJud, traz só o
  // nome do andamento, sem o teor — então gera ALERTA, nunca prazo presumido.
  return ['datajud', 'api_publica_tjes', 'api_publica_trt17', 'api_publica_trf2', 'api_publica_tjpr', 'api_publica_trt9', 'api_publica_trf4', 'api_publica_stj', 'api_publica_tst'].includes(source)
    || source.startsWith('api_publica_') || source.startsWith('mni_');
}

/**
 * Resume as partes já identificadas na publicação (DJEN manda `parties` por
 * publicação — src/services/djen.ts) pro aviso de marco processual quando o
 * processo ainda não tem cliente vinculado no CRM. `client_name` sai null em
 * casos ambíguos (múltiplas partes, advogada não é a única intimada) — mas o
 * dado bruto das partes já existe, só não chegava na mensagem de WhatsApp,
 * que ficava só com o número do processo (pedido: "não existe... nome da
 * parte, vem apenas o número do processo").
 */
export function resumoPartesIdentificadas(parties: Array<{ nome?: string | null }> | null | undefined, max = 3): string | null {
  if (!parties || !parties.length) return null;
  const nomes = [...new Set(parties.map((p) => (p.nome || '').trim()).filter(Boolean))];
  if (!nomes.length) return null;
  const mostrados = nomes.slice(0, max);
  const resto = nomes.length - mostrados.length;
  return mostrados.join(', ') + (resto > 0 ? ` (+${resto})` : '');
}

/** Cria alerta de movimentação sem intimação (salvaguarda DataJud). */
async function createMovementAlert(processId: number, clientId: number | null, m: { movement_date: string | null; title?: string; description?: string }, keyword: string): Promise<void> {
  try {
    await db.query(
      `INSERT INTO movement_alerts (process_id, movement_date, title, description, alert_type, detected_keyword, status)
       VALUES (?, ?, ?, ?, 'movimento_sem_intimacao', ?, 'aberto')`,
      [processId, toDate(m.movement_date), m.title?.slice(0, 500), (m.description || '').slice(0, 2000), keyword]
    );
    const [admins] = await db.query("SELECT id FROM users WHERE role = 'admin' AND active = 1") as any;
    for (const a of admins) {
      await db.query(
        `INSERT INTO notifications (user_id, client_id, title, message, notification_type, channel, scheduled_at, status)
         VALUES (?, ?, ?, ?, 'alerta_movimentacao', 'sistema', NOW(), 'pendente')`,
        [a.id, clientId, 'Movimentação sem intimação — verificar', `Movimento "${keyword}" detectado no DataJud sem intimação DJEN correspondente.`]
      );
    }
  } catch { /* best-effort */ }
}

/** Resolve alertas abertos quando a intimação DJEN correspondente chega. */
async function resolveMatchingAlerts(processId: number, movementDate: Date | null, description: string): Promise<void> {
  if (!description) return;
  const prefix = description.slice(0, 180);
  try {
    await db.query(
      `UPDATE movement_alerts
          SET status = 'resolvido', resolution = 'Intimação DJEN recebida', resolved_at = NOW()
        WHERE process_id = ?
          AND status = 'aberto'
          AND (movement_date <=> ? OR movement_date IS NULL)
          AND LEFT(?, 180) = LEFT(description, 180)`,
      [processId, movementDate, prefix]
    );
  } catch { /* best-effort */ }
}

/** Converte data (ISO/string) para Date aceito pelo MySQL, ou null. */
function toDate(val: string | null): Date | null {
  if (!val) return null;
  const d = new Date(val);
  return isNaN(d.getTime()) ? null : d;
}

// Palavras-gatilho que normalmente iniciam um prazo (sugestão; o advogado
// confirma) — ver src/utils/deteccaoPrazo.ts: gatilho ESPECÍFICO vence o
// genérico, e o título do ato pesa mais que a descrição. sentença/acórdão são
// MARCO do processo (não rotina): a advogada quer saber na hora, no WhatsApp,
// e não só como mais um item numa lista de prazos/alertas.

/** IA do Leitor: OpenAI (Luna) primeiro, que aguenta sentença longa; Groq/Gemini em modo JSON de reserva. */
async function iaLeitor(prompt: string): Promise<string | null> {
  const r = await aiComplete(prompt, 'openai').catch(() => null);
  if (r?.ok && r.text) return r.text;
  const j = await aiCompleteJson(prompt, 'groq').catch(() => null);
  return j?.ok && j.text ? j.text : null;
}

/** Liga o Leitor de decisões (regras em leitorDecisao.ts) ao banco e ao WhatsApp do escritório. */
async function lerDecisaoDoMarco(
  processId: number, clientId: number | null,
  m: { movement_date: string | null; title?: string; description?: string },
  processNumber: string | undefined, tipoGatilho: string,
): Promise<ResultadoLeitura> {
  const [[proc]] = await db.query('SELECT court FROM legal_processes WHERE id = ?', [processId]) as any;
  const publicada = toDate(m.movement_date);
  const tipo = tipoGatilho === 'Recurso (apelação)' ? 'sentenca' : 'acordao';
  const r = await lerDecisaoEAvisar({
    processId,
    processo: processNumber || '(sem número)',
    cliente: await buscarNomeCliente(clientId),
    orgao: proc?.court || null,
    tipo,
    texto: m.description || '',
    publicadaEm: publicada ? publicada.toISOString().slice(0, 10) : null,
  }, {
    ia: iaLeitor,
    registrar: async (chave, l) => {
      const [r] = await db.query(
        `INSERT IGNORE INTO decisao_leituras (process_id, chave, tipo, resultado, favoravel, leitura)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [processId, chave, l.tipo, l.resultado, l.favoravel_ao_cliente, JSON.stringify(l)]
      ) as any;
      return r.affectedRows === 1;
    },
    enviar: async (texto) => {
      for (const num of ESCRITORIO_WHATSAPP_NUMEROS) {
        const ok = await sendText(num, texto).catch(() => false);
        if (!ok) await avisarFalhaEnvioWhatsapp('prazo_processual', num);
      }
    },
    hojeISO: () => new Date().toISOString().slice(0, 10),
  });
  if (r === 'enviado') {
    registrarAcaoAgente('leitor', `leu ${tipo === 'acordao' ? 'o acórdão' : 'a sentença'} do proc. ${processNumber || '?'} e mandou à Dra.`);
    registrarAcaoAgente('secretaria', `entregou à Dra. a leitura da decisão do proc. ${processNumber || '?'}`);
  }
  return r;
}

/**
 * Lê as sentenças/acórdãos dos últimos `dias` que já estão no banco e ainda
 * não foram lidos (a Dra. pediu o Leitor aplicado já, não só nas próximas).
 * Pula sem chamar a IA o que já está em `decisao_leituras`. Limite de envios
 * por rodada para não despejar mensagens de uma vez.
 */
export async function lerDecisoesRecentes(dias = 15, maxEnvios = 12): Promise<{ lidas: number; enviadas: number; puladas: number }> {
  const [rows] = await db.query(
    `SELECT pm.process_id, pm.movement_date, pm.title, pm.description, lp.client_id, lp.process_number
       FROM process_movements pm
       JOIN legal_processes lp ON lp.id = pm.process_id
      WHERE pm.movement_date >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
        AND CHAR_LENGTH(pm.description) >= ?
        AND (pm.title LIKE '%senten%' OR pm.description LIKE '%senten%' OR pm.description LIKE '%ac_rd_o%')
      ORDER BY pm.movement_date ASC`,
    [dias, TEXTO_MINIMO_LEITURA]
  ) as any;
  let lidas = 0, enviadas = 0, puladas = 0;
  for (const r of rows) {
    if (enviadas >= maxEnvios) break;
    const trig = identificarGatilho(r.title, r.description);
    if (!trig?.marco) continue;
    const tipo = trig.type === 'Recurso (apelação)' ? 'sentenca' : 'acordao';
    const [ja] = await db.query('SELECT 1 FROM decisao_leituras WHERE chave = ? LIMIT 1',
      [chaveLeitura({ processId: r.process_id, tipo, texto: r.description })]) as any;
    if (ja.length) { puladas++; continue; }
    lidas++;
    const m = { movement_date: r.movement_date ? new Date(r.movement_date).toISOString() : null, title: r.title, description: r.description };
    const res = await lerDecisaoDoMarco(r.process_id, r.client_id, m, r.process_number, trig.type).catch(() => 'ia_falhou');
    if (res === 'enviado') enviadas++;
  }
  return { lidas, enviadas, puladas };
}

/** Cria "prazo a confirmar" (DJEN) ou alerta (DataJud) quando a movimentação contém palavra-gatilho. Nunca derruba o sync. */
async function detectDeadline(processId: number, clientId: number | null, m: { movement_date: string | null; title?: string; description?: string; metadata?: { parties?: Array<{ nome?: string | null }>; orgao?: string | null; classe?: string | null; tipoComunicacao?: string | null } | null }, processNumber?: string, movementId: number | null = null, source?: string): Promise<void> {
  try {
    const trig = identificarGatilho(m.title, m.description);
    const ehDatajud = !source || isDatajudSource(source);
    // DataJud só tem o nome do andamento: sem palavra-gatilho, nada a fazer.
    // DJEN/e-mail trazem o teor: toda publicação passa pela análise de prazo.
    if (!trig && ehDatajud) return;
    const start = toDate(m.movement_date) || new Date();
    const DETECT_MAX_AGE_DAYS = 45;
    if ((Date.now() - start.getTime()) / 86_400_000 > DETECT_MAX_AGE_DAYS) return;

    // Marco processual (sentença/acórdão) — avisa no WhatsApp independente da
    // fonte (DataJud ou DJEN) e do que acontece depois (prazo/alerta).
    // Deduplicado por (processo, tipo de marco) em marco_processual_avisos —
    // sem isso, o mesmo evento chegando por DataJud E DJEN como movimentações
    // tecnicamente distintas (ou republicado pelo tribunal) gerava um novo
    // WhatsApp a cada vez (reportado: "múltiplas mensagens da mesma
    // movimentação e/ou processo"). INSERT IGNORE decide atomicamente: só
    // quem inserir de verdade (afetou 1 linha) manda a mensagem.
    if (trig?.marco) {
      // Leitor de sentença/acórdão: com a íntegra (DJEN), a Dra. recebe a
      // decisão resumida, com ganhos/perdas e prazos de recurso. Só o nome do
      // andamento (DataJud) → cai no aviso curto abaixo, como antes.
      const leitura = await lerDecisaoDoMarco(processId, clientId, m, processNumber, trig.type)
        .catch((e) => { console.error('[leitor-decisao]', e?.message || e); return 'ia_falhou' as const; });
      const [marcaResp] = await db.query(
        'INSERT IGNORE INTO marco_processual_avisos (process_id, marco_type) VALUES (?, ?)',
        [processId, trig.type]
      ) as any;
      if (marcaResp.affectedRows === 1 && leitura !== 'enviado' && leitura !== 'ja_lido') {
        const marco = trig.type === 'Recurso (apelação)' ? 'Sentença publicada' : 'Acórdão publicado';
        const clienteNome = await buscarNomeCliente(clientId);
        // Sem cliente vinculado: o DJEN já manda as partes da publicação
        // (metadata.parties) mesmo quando `client_name` sai null por
        // ambiguidade — antes esse dado ficava só no banco, a mensagem só
        // trazia o número do processo (pedido: "não existe... nome da
        // parte").
        const partesTexto = !clienteNome ? resumoPartesIdentificadas(m.metadata?.parties) : null;
        const resumo = [
          `⚖️ ${marco}`,
          '',
          `Processo: ${processNumber || '(sem número)'}`,
          clienteNome ? `Cliente: ${clienteNome}` : null,
          !clienteNome && partesTexto ? `Partes identificadas: ${partesTexto} (processo ainda não vinculado a um cliente — confira em Processos)` : null,
          !clienteNome && !partesTexto ? 'Processo ainda não vinculado a um cliente no CRM — confira em Processos.' : null,
          (m.description || m.title) ? `Trecho: ${(m.description || m.title || '').replace(/\s+/g, ' ').trim().slice(0, 300)}` : null,
        ].filter(Boolean).join('\n');
        for (const num of ESCRITORIO_WHATSAPP_NUMEROS) {
          const ok = await sendText(num, resumo).catch(() => false);
          if (!ok) await avisarFalhaEnvioWhatsapp('prazo_processual', num);
        }
      }
    }

    // DataJud: cria ALERTA em vez de falso prazo
    if (ehDatajud) {
      if (trig) await createMovementAlert(processId, clientId, m, trig.type);
      return;
    }

    // DJEN / e-mail do tribunal: prazo pelo tipo de justiça, contado da
    // publicação, com a data limite já calculada (prazoIntimacao.ts). Ato sem
    // prazo para nós (ata, alvará, ciência...) não vira prazo: aparece só no
    // relatório diário de intimações.
    const [[procInfo]] = await db.query('SELECT court FROM legal_processes WHERE id = ?', [processId]) as any;
    // Lado do cliente no processo: prazo "da parte requerida" só é nosso se defendemos a requerida (10/12/2026).
    const { polosDasPartes } = await import('./relatorioIntimacoes');
    const polos = polosDasPartes(m.metadata?.parties as any);
    const nossoPolo = poloDoCliente(await buscarNomeCliente(clientId).catch(() => null), polos.ativo, polos.passivo);
    const analise = analisarPrazoIntimacao({
      numeroProcesso: processNumber, tribunal: procInfo?.court || null,
      orgao: m.metadata?.orgao || null, classe: m.metadata?.classe || null,
      tipo: m.metadata?.tipoComunicacao || m.title || null, texto: m.description || m.title || '',
      disponibilizacao: start.toISOString().split('T')[0], nossoPolo,
    });
    if (analise.categoria === 'sem_prazo') return;

    const tipoPrazo = analise.categoria === 'prazo' ? analise.ato : `Revisão humana — ${analise.ato}`;
    const startStr = analise.publicacao; // a contagem começa no dia útil seguinte (contarPrazo exclui o início)
    const movementText = (m.description || m.title || '');

    // Não recriar um prazo que já foi detectado para esta movimentação — mesmo que
    // o usuário já tenha CONFIRMADO ou DESCARTADO. Evita reenvio a cada sincronização.
    const [dup] = await db.query(
      `SELECT id FROM detected_deadlines
        WHERE process_id = ?
          AND (movement_id = ? OR (suggested_type = ? AND start_date = ?))
        LIMIT 1`,
      [processId, movementId, tipoPrazo, startStr]
    ) as any;
    if (dup.length) return;

    const [ddRes] = await db.query(
      `INSERT INTO detected_deadlines (process_id, movement_id, client_id, movement_text, detected_keyword, suggested_type, suggested_days, start_date, due_date, protocolar_ate, analise, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'a_confirmar')`,
      [processId, movementId, clientId, movementText, (trig?.type || analise.ato).slice(0, 60), tipoPrazo, analise.dias, startStr,
        analise.termoFinal, analise.protocolarAte, JSON.stringify(analise)]
    ) as any;

    // Playbooks da intimação (estagiário IA + aviso Telegram, conforme ligados).
    await runIntimacaoPlaybooks({
      detectedDeadlineId: ddRes.insertId, clientId, movementText,
      suggestedType: tipoPrazo, suggestedDays: analise.dias ?? 0, processNumber, processId,
    });

    const dataBr = (iso: string | null) => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';
    const [admins] = await db.query("SELECT id FROM users WHERE role = 'admin' AND active = 1") as any;
    if (admins.length) {
      await db.query(
        `INSERT INTO tasks (user_id, client_id, title, description, due_date, priority, status, detected_deadline_id)
         VALUES (?, ?, ?, ?, ?, 'alta', 'pendente', ?)`,
        [admins[0].id, clientId, `Analisar ${tipoPrazo}${processNumber ? ' — proc. ' + processNumber : ''}`,
          [analise.providencia, analise.explicacao, (m.description || m.title || '').slice(0, 800)].join('\n\n').slice(0, 2000),
          analise.protocolarAte ? new Date(analise.protocolarAte + 'T12:00:00Z') : new Date(), ddRes.insertId]
      );
    }
    const mensagem = analise.categoria === 'prazo'
      ? `${analise.ato} (${analise.dias} dias úteis): data limite ${dataBr(analise.termoFinal)}, protocolar até ${dataBr(analise.protocolarAte)}${processNumber ? ` — proc. ${processNumber}` : ''}. Confira em Prazos.`
      : `Intimação precisa de revisão humana (${analise.ato})${processNumber ? ` — proc. ${processNumber}` : ''}. Abra Prazos.`;
    for (const a of admins) {
      await notificationService.create({
        userId: a.id, clientId: clientId ?? undefined,
        title: analise.categoria === 'prazo' ? 'Prazo detectado' : 'Intimação para revisar',
        message: mensagem,
        notificationType: 'prazo_detectado', channel: 'sistema', scheduledAt: new Date(),
      });
    }
  } catch { /* detecção é best-effort */ }
}

// Termos que indicam nomeação de defensor(a) dativo(a) — precisa achar "nome*"
// e "dativ*" a uma distância curta um do outro, nas duas ordens possíveis
// ("nomeio... dativa" ou "dativa... nomeação"), pra não disparar em falso com
// um "dativo" citado de passagem em outro contexto do processo.
const DATIVA_NOMEACAO_RE = /nome(?:io|ada|ado|a[çc][ãa]o)[\s\S]{0,150}?dativ|dativ[\s\S]{0,150}?nome(?:io|ada|ado|a[çc][ãa]o)/i;

// Termos que indicam a decisão que ARBITRA (fixa) o valor dos honorários
// dativos — evento SEPARADO da nomeação, publicado depois no andamento do
// processo (a nomeação vem primeiro, o arbitramento do valor só sai quando o
// juízo decide o montante). Exige "arbitr*"/"fix*" perto de "honorário" e
// "dativ" perto disso (nas várias ordens possíveis de redação), MAIS um
// valor em R$ em algum lugar do texto — sem valor não há o que extrair.
const HONOR_DATIVO_ARBITRAMENTO_RE =
  /(?:arbitr\w*|fix\w*)[\s\S]{0,150}?honor[aá]rio[\s\S]{0,150}?dativ|dativ[\s\S]{0,150}?(?:arbitr\w*|fix\w*)[\s\S]{0,150}?honor[aá]rio|honor[aá]rio[\s\S]{0,150}?dativ[\s\S]{0,150}?(?:arbitr\w*|fix\w*)|(?:arbitr\w*|fix\w*)[\s\S]{0,150}?dativ[\s\S]{0,150}?honor[aá]rio|honor[aá]rio[\s\S]{0,150}?(?:arbitr\w*|fix\w*)[\s\S]{0,150}?dativ|dativ[\s\S]{0,150}?honor[aá]rio[\s\S]{0,150}?(?:arbitr\w*|fix\w*)/i;
const VALOR_REAIS_RE = /R\$\s*\d{1,3}(?:\.\d{3})*,\d{2}/;

// Números que recebem os avisos automáticos de eventos de alto valor no
// WhatsApp (nomeação dativa detectada, sentença/acórdão publicados) — a
// advogada (44) e a assistente Jessica (27), confirmado por elas.
const ESCRITORIO_WHATSAPP_NUMEROS = ['5544991011402', '5527988798093'];

/**
 * Detecta, no texto de UMA publicação DJEN já baixada, se é uma decisão de
 * nomeação dativa e — se for, e ainda não existir demanda cadastrada pra esse
 * processo — extrai os dados (IA) e já cria a demanda em dative_cases.
 * Nunca lança: é chamado dentro da descoberta por OAB, best-effort.
 */
async function maybeRegisterDativeNomination(proc: DjenProcess, clientId: number | null): Promise<void> {
  try {
    const texto = proc.movements.map((m) => m.description).join('\n\n');
    if (!DATIVA_NOMEACAO_RE.test(texto)) return;

    // Compara só os dígitos dos dois lados: a demanda pode ter sido
    // cadastrada à mão com o número formatado (0000000-00.0000.0.00.0000,
    // como aparece na tela) enquanto o DJEN manda proc.process_number sem
    // pontuação — comparação exata deixava passar duplicata real (bug
    // reportado: o mesmo processo/cliente entrou 2x, um manual e um 'Auto').
    const [existing] = await db.query(
      `SELECT id FROM dative_cases
        WHERE REPLACE(REPLACE(REPLACE(process_number,'.',''),'-',''),' ','')
            = REPLACE(REPLACE(REPLACE(?,'.',''),'-',''),' ','')
        LIMIT 1`,
      [proc.process_number]
    ) as any;
    if (existing.length) return; // já cadastrada — não duplica

    const [[owner]] = await db.query("SELECT id FROM users WHERE role = 'admin' AND active = 1 ORDER BY id LIMIT 1") as any;
    if (!owner) return; // sem usuário dono, não há como cadastrar (user_id é NOT NULL)

    const trecho = proc.movements.find((m) => DATIVA_NOMEACAO_RE.test(m.description))?.description || texto;
    const ai = await extrairNomeacaoDativa(trecho);
    const ext = ai.extraction || { juizo: '', comarca: '', vara: '', qualificacao_parte: '', decisao_id: '', assunto: '' };

    // comarca é NOT NULL no schema — sem extração da IA, cai pro nome do órgão/tribunal.
    const comarca = ext.comarca || proc.orgao || proc.court || 'Não identificada';
    const nomeacaoDate = dateOnly(proc.last_date);

    const [ins] = await db.query(
      `INSERT INTO dative_cases
         (user_id, client_id, process_number, comarca, vara, juizo, assisted_name, area, assunto,
          decisao_id, qualificacao_parte, nomeacao_date, estimated_value, notes, status, origem)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'outro', ?, ?, ?, ?, 0, ?, 'nomeada', 'auto_djen')`,
      [
        owner.id, clientId, proc.process_number, comarca, ext.vara || proc.orgao || null, ext.juizo || null,
        proc.client_name || null, ext.assunto || null, ext.decisao_id || null, ext.qualificacao_parte || null,
        nomeacaoDate,
        `Nomeação dativa detectada automaticamente via DJEN/OAB (processo ${proc.process_masked || proc.process_number}).`,
      ]
    ) as any;

    if (clientId) {
      await db.query('UPDATE clients SET is_dative = 1 WHERE id = ?', [clientId]);
      await logTimeline({
        clientId, eventType: 'demanda_dativa_detectada',
        description: `Nomeação dativa detectada e cadastrada automaticamente — processo ${proc.process_number}.`, userId: null,
      });
    }

    await notificationService.create({
      userId: owner.id, clientId: clientId ?? undefined, title: 'Nomeação dativa detectada e cadastrada',
      message: `Processo ${proc.process_masked || proc.process_number} (${comarca}) — confira/complete os dados em Dativo.`,
      notificationType: 'dativo_detectado', channel: 'sistema', scheduledAt: new Date(),
    });

    const resumo = [
      'Olá Dra. Letícia, você foi nomeada novamente, parabéns! 🎉',
      '',
      `Processo: ${proc.process_masked || proc.process_number}`,
      `Comarca: ${comarca}`,
      proc.client_name ? `Assistido(a): ${proc.client_name}` : null,
      ext.qualificacao_parte ? `Qualificação: ${ext.qualificacao_parte}` : null,
      ext.assunto ? `Assunto: ${ext.assunto}` : null,
    ].filter(Boolean).join('\n');
    for (const num of ESCRITORIO_WHATSAPP_NUMEROS) {
      const ok = await sendText(num, resumo).catch(() => false);
      if (!ok) await avisarFalhaEnvioWhatsapp('nomeacao_dativo', num);
    }

    await logMonitor(null as any, null, 'nova_movimentacao', 'djen_oab', `Demanda dativa auto-cadastrada (dative_cases id ${ins.insertId}) para o processo ${proc.process_number}`);
  } catch { /* detecção é best-effort — nunca derruba a descoberta */ }
}

/**
 * Detecta, no texto de UMA publicação DJEN já baixada, se é a decisão que
 * ARBITRA (fixa) o valor dos honorários dativos — e, se for, extrai o valor
 * (IA) e grava em dative_cases. É um evento separado da nomeação (chega
 * depois, no andamento do processo): pode achar o dative_case já cadastrado
 * pela nomeação, ou não achar nenhum (processo antigo, nomeação anterior à
 * automação) — nesse caso não inventa um caso do zero, só notifica pra não
 * perder a informação. Nunca sobrescreve estimated_value já preenchido
 * manualmente pela usuária. Nunca lança: best-effort, igual à nomeação.
 */
async function maybeRegisterDativeArbitramento(proc: DjenProcess, clientId: number | null): Promise<void> {
  try {
    const texto = proc.movements.map((m) => m.description).join('\n\n');
    if (!HONOR_DATIVO_ARBITRAMENTO_RE.test(texto) || !VALOR_REAIS_RE.test(texto)) return;

    const [[owner]] = await db.query("SELECT id FROM users WHERE role = 'admin' AND active = 1 ORDER BY id LIMIT 1") as any;
    if (!owner) return;

    const trecho = proc.movements.find((m) => HONOR_DATIVO_ARBITRAMENTO_RE.test(m.description) && VALOR_REAIS_RE.test(m.description))?.description || texto;
    const ai = await extrairArbitramentoDativo(trecho);
    if (!ai.ok || !ai.extraction || !ai.extraction.valor) return; // sem valor extraído, nada a gravar

    const { valor, beneficiario } = ai.extraction;
    const processNumber = ai.extraction.process_number || proc.process_number;

    const [existing] = await db.query('SELECT id, estimated_value, arbitrated_value FROM dative_cases WHERE process_number = ? LIMIT 1', [processNumber]) as any;

    if (existing.length) {
      const c = existing[0];
      if (c.arbitrated_value != null) return; // já tem valor arbitrado registrado — não sobrescreve (best-effort, evita duplicar aviso a cada nova sincronização)
      // estimated_value é preenchido manualmente pela usuária: só espelha o valor
      // arbitrado ali se ela ainda não tiver preenchido nada (0/NULL).
      const estimatedUpdate = !c.estimated_value || Number(c.estimated_value) === 0 ? ', estimated_value = ?' : '';
      const params = estimatedUpdate ? [valor, valor, c.id] : [valor, c.id];
      await db.query(
        `UPDATE dative_cases SET arbitrated_value = ?, arbitrated_value_detected_at = NOW()${estimatedUpdate} WHERE id = ?`,
        params
      );
      await notificationService.create({
        userId: owner.id, clientId: clientId ?? undefined, title: 'Valor arbitrado de honorários dativos identificado',
        message: `Processo ${proc.process_masked || processNumber} — R$ ${valor.toFixed(2)} ${plural(valor.toFixed(2), 'arbitrado(s)', { semNumero: true })}. Confira em Dativo.`,
        notificationType: 'dativo_valor_arbitrado', channel: 'sistema', scheduledAt: new Date(),
      });
    } else {
      // Decisão de arbitramento chegou sem o caso cadastrado (processo antigo,
      // nomeação anterior à automação). Não inventa o caso — só avisa, pra não
      // perder a informação.
      await notificationService.create({
        userId: owner.id, clientId: clientId ?? undefined, title: 'Valor arbitrado de honorários dativos identificado (sem demanda cadastrada)',
        message: `Processo ${proc.process_masked || processNumber} — R$ ${valor.toFixed(2)} ${plural(valor.toFixed(2), 'arbitrado(s)', { semNumero: true })}${beneficiario ? ` para ${beneficiario}` : ''}. Não há demanda dativa cadastrada pra esse processo — confira e cadastre manualmente se for o caso.`,
        notificationType: 'dativo_valor_arbitrado', channel: 'sistema', scheduledAt: new Date(),
      });
    }

    const resumo = [
      'Valor arbitrado de honorários dativos identificado 💰',
      '',
      `Processo: ${proc.process_masked || processNumber}`,
      beneficiario ? `Dativo(a): ${beneficiario}` : null,
      `Valor arbitrado: R$ ${valor.toFixed(2)}`,
      !existing.length ? 'Obs.: não há demanda dativa cadastrada pra esse processo ainda — confira em Dativo.' : null,
    ].filter(Boolean).join('\n');
    for (const num of ESCRITORIO_WHATSAPP_NUMEROS) {
      const ok = await sendText(num, resumo).catch(() => false);
      if (!ok) await avisarFalhaEnvioWhatsapp('arbitramento_dativo', num);
    }

    await logMonitor(null as any, null, 'nova_movimentacao', 'djen_oab', `Valor arbitrado de honorários dativos detectado (R$ ${valor.toFixed(2)}) para o processo ${processNumber}`);
  } catch { /* detecção é best-effort — nunca derruba a descoberta */ }
}

interface SyncResult {
  processId: number;
  status: 'sem_novidade' | 'nova_movimentacao' | 'nao_encontrado' | 'erro';
  newMovements: number;
  message?: string;
  /** DataJud limitou ou o freio barrou: o monitoramento para a rodada. */
  limitado?: boolean;
}

/** Sincroniza UM processo: consulta o provider, salva movimentações novas, notifica. */
export async function syncProcess(processId: number, opts: { manual?: boolean } = {}): Promise<SyncResult> {
  const [rows] = await db.query('SELECT * FROM legal_processes WHERE id = ?', [processId]) as any;
  if (!rows.length) return { processId, status: 'erro', newMovements: 0, message: 'Processo não encontrado' };
  const proc = rows[0];

  // processos manuais não consultam fonte externa
  const provider = proc.source === 'manual' ? getProvider('manual') : getActiveProvider();

  let result;
  try {
    result = await provider.getMovements(proc.process_number, proc.court_alias, { prioridade: !!opts.manual });
  } catch (err: any) {
    await logMonitor(processId, proc.lawyer_id, 'erro', provider.name, err.message);
    return { processId, status: 'erro', newMovements: 0, message: err.message };
  }

  if (!result.found && (result as any).limitado) {
    // CNJ limitando: não conta como consulta feita (last_sync_at fica igual, o
    // processo continua no começo da fila) e só registra o que veio do clique.
    if (opts.manual) await logMonitor(processId, proc.lawyer_id, 'erro', provider.name, result.error);
    return { processId, status: 'erro', newMovements: 0, message: result.error, limitado: true };
  }

  if (!result.found) {
    const status = result.error === 'Processo não encontrado' ? 'nao_encontrado' : 'erro';
    await logMonitor(processId, proc.lawyer_id, status, provider.name, result.error);
    await db.query('UPDATE legal_processes SET last_sync_at = NOW() WHERE id = ?', [processId]);
    return { processId, status, newMovements: 0, message: result.error };
  }

  // insere movimentações novas (dedupe por hash)
  let novas = 0;
  let latest: string | null = proc.last_movement_at;
  for (const m of result.movements) {
    // Já chegou antes pela ligação oficial com o tribunal (MNI)? Mesmo dia e
    // mesmo nome de andamento = mesmo evento: não duplica.
    if (await jaVeioPeloTribunal(processId, m.movement_date, m.title)) continue;
    const hash = hashMovement(proc.process_number, m.movement_date, m.description);
    try {
      const [ins] = await db.query(
        `INSERT INTO process_movements (process_id, movement_date, title, description, source, movement_type, unique_hash)
         VALUES (?, ?, ?, ?, ?, 'movimento', ?)`,
        [processId, toDate(m.movement_date), m.title?.slice(0, 500), m.description, provider.name, hash]
      ) as any;
      if (ins.affectedRows) {
        novas++;
        if (m.movement_date && (!latest || m.movement_date > latest)) latest = m.movement_date;
        await detectDeadline(processId, proc.client_id, m, proc.process_number, ins.insertId, provider.name);
        // Acordo homologado/juntado → fila "Acordos a registrar" (best-effort).
        await import('./acordosDetectados').then((x) => x.registrarSeForAcordo(processId, ins.insertId, `${m.title || ''} | ${m.description || ''}`))
          .catch((e) => console.error('[acordo-detectado]', e?.message || e));
        // Interpretação para o briefing matinal — best-effort, nunca trava a sincronização.
        await interpretarMovimentacao(ins.insertId, `${m.title || ''}\n${m.description || ''}`.trim())
          .catch((e) => console.error(`[movimentação ${ins.insertId}] falha ao interpretar:`, e?.message || e));
        // Audiência com data e hora no texto → agenda da Dra. (best-effort).
        await import('./audienciaDetectada').then((x) => x.registrarAudienciaSeHouver(ins.insertId, processId, `${m.title || ''}\n${m.description || ''}`))
          .catch((e) => console.error('[audiencia-detectada]', e?.message || e));
      }
    } catch (e: any) {
      // duplicada (unique_hash) — ignora
      if (e.code !== 'ER_DUP_ENTRY') throw e;
    }
  }

  await db.query(
    'UPDATE legal_processes SET last_sync_at = NOW(), last_movement_at = ? WHERE id = ?',
    [toDate(latest), processId]
  );
  if (novas > 0) await recomputeSuggestedPhase(processId);

  if (novas > 0) {
    await logMonitor(processId, proc.lawyer_id, 'nova_movimentacao', provider.name, `${novas} ${plural(novas, 'nova(s)', { semNumero: true })}`);
    await notifyNewMovements(proc, novas);
  } else {
    await logMonitor(processId, proc.lawyer_id, 'sem_novidade', provider.name, 'Sem novidades');
  }

  return { processId, status: novas > 0 ? 'nova_movimentacao' : 'sem_novidade', newMovements: novas };
}

async function notifyNewMovements(proc: any, novas: number) {
  // NÃO inunda o sininho/Telegram a cada movimentação (eram 50+ por sincronização).
  // O que é PRIORIDADE — prazos detectados — continua notificando em detectDeadline().
  // Aqui apenas registramos no histórico do cliente, sem gerar notificação no sino.
  if (proc.client_id) {
    await logTimeline({
      clientId: proc.client_id, eventType: 'movimentacao_processual',
      description: `${novas} ${plural(novas, 'nova(s) movimentação(ões)', { semNumero: true })} no processo ${proc.process_number}.`, userId: null,
    });
  }
}

async function logMonitor(processId: number, lawyerId: number | null, status: string, source: string, message?: string) {
  await db.query(
    'INSERT INTO monitoring_logs (process_id, lawyer_id, status, source, message) VALUES (?, ?, ?, ?, ?)',
    [processId, lawyerId ?? null, status, source, message?.slice(0, 500) ?? null]
  );
}

/** Insere movimentações novas (dedupe por hash) de um processo já cadastrado. Retorna quantas entraram. */
async function saveMovements(processId: number, processNumber: string, movements: ({
  movement_date: string | null; title: string; description: string;
  movement_type?: string; djen_id?: number | null; is_deadline_trigger?: boolean; metadata?: Record<string, any> | null;
})[], source: string, clientId: number | null = null): Promise<number> {
  let novas = 0;
  for (const m of movements) {
    const desc = m.description || '';
    const prefix = desc.slice(0, 180);
    const [exist] = await db.query(
      'SELECT id, CHAR_LENGTH(description) AS len FROM process_movements WHERE process_id = ? AND movement_date <=> ? AND LEFT(description, 180) = ? LIMIT 1',
      [processId, toDate(m.movement_date), prefix]
    ) as any;
    if (exist.length) {
      if (desc.length > (exist[0].len || 0)) {
        await db.query('UPDATE process_movements SET description = ? WHERE id = ?', [desc, exist[0].id]);
      }
      continue;
    }
    const movementType = m.movement_type || 'publicacao';
    const isTrigger = m.is_deadline_trigger ? 1 : 0;
    const metadata = m.metadata ? JSON.stringify(m.metadata) : null;
    const hash = hashMovement(processNumber, m.movement_date, desc);
    try {
      const [ins] = await db.query(
        `INSERT INTO process_movements
           (process_id, movement_date, title, description, source, movement_type, djen_id, is_deadline_trigger, movement_metadata, unique_hash)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [processId, toDate(m.movement_date), m.title?.slice(0, 500), desc, source, movementType, m.djen_id ?? null, isTrigger, metadata, hash]
      ) as any;
      if (ins.affectedRows) {
        novas++;
        await detectDeadline(processId, clientId, m, processNumber, ins.insertId, source);
        // Acordo homologado/juntado → fila "Acordos a registrar" (best-effort).
        await import('./acordosDetectados').then((x) => x.registrarSeForAcordo(processId, ins.insertId, `${m.title || ''} | ${m.description || ''}`))
          .catch((e) => console.error('[acordo-detectado]', e?.message || e));
        if (isTrigger) {
          await resolveMatchingAlerts(processId, toDate(m.movement_date), desc);
        }
        // Audiência com data e hora no texto → agenda da Dra. (best-effort).
        await import('./audienciaDetectada').then((x) => x.registrarAudienciaSeHouver(ins.insertId, processId, `${m.title || ''}\n${desc}`))
          .catch((e) => console.error('[audiencia-detectada]', e?.message || e));
      }
    } catch (e: any) {
      if (e.code !== 'ER_DUP_ENTRY') throw e;
    }
  }
  return novas;
}

const dateOnly = (val: string | null): string | null => {
  const d = toDate(val);
  return d ? d.toISOString().split('T')[0] : null;
};

interface DiscoveryResult { lawyerId: number; oab: string; found: number; novos: number; tribunais: number; clientesNovos?: number; clientesVinculados?: number; blocked?: boolean; }

/**
 * Descobre por OAB todos os processos de UM advogado e cadastra os novos (source = djen_oab).
 * Fonte: DJEN/Comunica do CNJ (busca por OAB) — o DataJud público NÃO indexa advogado/OAB.
 * Cada publicação vira movimentação; intimações disparam o detector de prazos.
 */
export async function discoverProcessesByOAB(lawyerId: number, _scope: 'national' | 'state' = 'national'): Promise<DiscoveryResult> {
  const [rows] = await db.query('SELECT * FROM lawyers WHERE id = ?', [lawyerId]) as any;
  if (!rows.length) return { lawyerId, oab: '', found: 0, novos: 0, tribunais: 0 };
  const lawyer = rows[0];
  if (!lawyer.oab_number) {
    await logMonitor(null as any, lawyerId, 'erro', 'djen_oab', 'Advogado sem número de OAB');
    return { lawyerId, oab: '', found: 0, novos: 0, tribunais: 0 };
  }

  const { publications, blocked } = await fetchDjenByOAB(lawyer.oab_number, lawyer.oab_uf || 'ES', { maxPages: 15 });
  const result = await ingestDjenForLawyer(lawyerId, publications, lawyer);
  if (blocked) {
    await logMonitor(null as any, lawyerId, 'erro', 'djen_oab',
      `DJEN bloqueou as requisições (429/403 persistente) para a OAB ${lawyer.oab_number}/${lawyer.oab_uf} — busca interrompida, dados parciais.`);
  }
  return { ...result, blocked };
}

/**
 * Grava no banco as publicações DJEN de um advogado (descobre processos novos,
 * adiciona movimentações e dispara o detector de prazos). Reusada tanto pela
 * descoberta server-side quanto pela ingestão vinda do navegador (que contorna
 * o bloqueio de IP do CloudFront).
 */
export async function ingestDjenForLawyer(lawyerId: number, pubs: DjenPublication[], lawyerRow?: any, createdBy: number | null = null): Promise<DiscoveryResult> {
  let lawyer = lawyerRow;
  if (!lawyer) {
    const [rows] = await db.query('SELECT * FROM lawyers WHERE id = ?', [lawyerId]) as any;
    if (!rows.length) return { lawyerId, oab: '', found: 0, novos: 0, tribunais: 0 };
    lawyer = rows[0];
  }
  const processes = groupPublicationsByProcess(pubs);
  const tribunais = new Set<string>();

  // Cria o cliente (parte representada) sem duplicar, e devolve o id. Dedup por nome.
  let clientesNovos = 0;
  const ensureClient = async (name: string, tipo: 'PF' | 'PJ'): Promise<number | null> => {
    // Uma pessoa = uma ficha (fichaUnica): reaproveita a existente; publicação
    // com várias partes juntas num nome só não vira ficha "misturada". Exceção:
    // representante + iniciais do menor (segredo de justiça) → ficha do representante.
    const { encontrarOuCriarCliente, representanteDoNome } = await import('./fichaUnica');
    const nm = representanteDoNome(name || '');
    if (!nm) return null;
    const r = await encontrarOuCriarCliente({ nome: nm, tipo, notes: 'Cadastrado automaticamente a partir do DJEN/OAB.', createdBy });
    if (r.criado) clientesNovos++;
    return r.id;
  };

  let novos = 0;
  let vinculados = 0;
  for (const p of processes) {
    if (p.court) tribunais.add(p.court);
    const alias = aliasFromProcessNumber(p.process_number);
    let processId: number;
    let clientId: number | null;

    // Compara só os dígitos: o mesmo processo chegava com e sem máscara e era cadastrado 2x.
    const [exists] = await db.query("SELECT id, client_id FROM legal_processes WHERE REGEXP_REPLACE(process_number, '[^0-9]', '') = ? ORDER BY id LIMIT 1", [String(p.process_number).replace(/\D/g, '')]) as any;
    if (exists.length) {
      processId = exists[0].id;
      clientId = exists[0].client_id ?? null;
      await saveMovements(processId, p.process_number, p.movements, 'djen_oab', clientId);
      await db.query('UPDATE legal_processes SET last_movement_at = (SELECT MAX(movement_date) FROM process_movements WHERE process_id = ?) WHERE id = ?', [processId, processId]);
      await recomputeSuggestedPhase(processId);
    } else {
      const [ins] = await db.query(
        `INSERT INTO legal_processes
           (lawyer_id, process_number, court, court_alias, status, source, confidential, distribution_date, last_sync_at)
         VALUES (?, ?, ?, ?, 'ativo', 'djen_oab', 0, ?, NOW())`,
        [lawyerId, p.process_number, p.court || null, alias, dateOnly(p.last_date)]
      ) as any;
      processId = ins.insertId;
      clientId = null;
      const novasMovs = await saveMovements(processId, p.process_number, p.movements, 'djen_oab', null);
      await db.query('UPDATE legal_processes SET last_movement_at = (SELECT MAX(movement_date) FROM process_movements WHERE process_id = ?) WHERE id = ?', [processId, processId]);
      await recomputeSuggestedPhase(processId);
      novos++;
      await logMonitor(processId, lawyerId, 'nova_movimentacao', 'djen_oab', `Processo descoberto via DJEN (${novasMovs} publicação/ões)`);
    }

    // Vincula o cliente (parte representada) se o processo ainda não tiver um
    if (!clientId && p.client_name) {
      const cid = await ensureClient(p.client_name, p.client_type);
      if (cid) {
        await db.query('UPDATE legal_processes SET client_id = ? WHERE id = ? AND client_id IS NULL', [cid, processId]);
        vinculados++;
        clientId = cid;
      }
    }

    // Auto-vincula o processo a um CASO quando não há ambiguidade: se o
    // cliente já tem exatamente 1 caso ativo, é claramente esse. Com 2+
    // casos possíveis, fica pendente de vínculo manual — só ela sabe qual.
    if (clientId) {
      const [[semCase]] = await db.query('SELECT case_id FROM legal_processes WHERE id = ?', [processId]) as any;
      if (!semCase?.case_id) {
        const [candidatos] = await db.query(
          'SELECT id FROM cases WHERE client_id = ? AND status = \'ativo\'', [clientId]
        ) as any;
        if (candidatos.length === 1) {
          await db.query('UPDATE legal_processes SET case_id = ? WHERE id = ?', [candidatos[0].id, processId]);
        }
      }
    }

    await maybeRegisterDativeNomination(p, clientId);
    await maybeRegisterDativeArbitramento(p, clientId);
  }

  await db.query('UPDATE lawyers SET last_sync_at = NOW() WHERE id = ?', [lawyerId]);
  await logMonitor(null as any, lawyerId, novos > 0 ? 'nova_movimentacao' : 'sem_novidade', 'djen_oab',
    `OAB ${lawyer.oab_number}/${lawyer.oab_uf}: ${processes.length} processos, ${pubs.length} publicações, ${novos} novos`);

  if (novos > 0) {
    const [admins] = await db.query("SELECT id FROM users WHERE role = 'admin' AND active = 1") as any;
    for (const a of admins) {
      await notificationService.create({
        userId: a.id, title: 'Novos processos encontrados (OAB)',
        message: `${novos} ${plural(novos, 'novo(s) processo(s) vinculado(s)', { semNumero: true })} à OAB ${lawyer.oab_number}/${lawyer.oab_uf} (via DJEN).`,
        notificationType: 'descoberta_oab', channel: 'sistema', scheduledAt: new Date(),
      });
    }
  }

  return { lawyerId, oab: `${lawyer.oab_number}/${lawyer.oab_uf}`, found: processes.length, novos, tribunais: tribunais.size, clientesNovos, clientesVinculados: vinculados };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** Atraso entre uma OAB e outra na descoberta — evita rajada de requisições
 *  saindo todas juntas para o DJEN, que poderia parecer padrão de bot pro WAF
 *  do CloudFront. Fixo com uma pequena variação aleatória (1-3s). */
const staggerDelay = () => sleep(1000 + Math.floor(Math.random() * 2000));

/**
 * Avisa os admins que o DJEN bloqueou as requisições nesta rodada — best-effort,
 * nunca derruba a rotina. Reaproveita o padrão de notificação já usado abaixo
 * para "novos processos encontrados".
 */
async function avisarBloqueioDjen(oab: string): Promise<void> {
  try {
    const [admins] = await db.query("SELECT id FROM users WHERE role = 'admin' AND active = 1") as any;
    for (const a of admins) {
      await notificationService.create({
        userId: a.id, title: '⚠️ DJEN bloqueou o monitoramento temporariamente',
        message: `O DJEN (comunica.pje.jus.br) começou a responder 429/403 durante a busca por OAB ${oab}. ` +
          'O monitoramento foi pausado nesta rodada para não insistir contra o bloqueio — ele volta a tentar normalmente na próxima janela.',
        notificationType: 'djen_bloqueado', channel: 'sistema', scheduledAt: new Date(),
      });
    }
  } catch { /* aviso é best-effort */ }
}

/**
 * Roda a descoberta por OAB para todos os advogados ativos com monitoramento ligado.
 * Circuit breaker simples: se o DJEN sinalizar bloqueio (429/403 persistente,
 * ver fetchDjenByOAB) para uma OAB, a rotina PARA nesta rodada em vez de seguir
 * batendo nas demais OABs contra um bloqueio já detectado — evita piorar a
 * situação — e avisa os admins. Volta a tentar normalmente na próxima execução
 * do cron.
 */
export async function runDiscoveryJob(): Promise<{ lawyers: number; totalNovos: number; blocked?: boolean }> {
  const [lawyers] = await db.query(
    "SELECT id, oab_number, oab_uf FROM lawyers WHERE active = 1 AND monitoring_enabled = 1 AND oab_number IS NOT NULL AND oab_number <> ''"
  ) as any;
  let totalNovos = 0;
  for (let i = 0; i < lawyers.length; i++) {
    const l = lawyers[i];
    try {
      const r = await discoverProcessesByOAB(l.id, 'national');
      totalNovos += r.novos;
      if (r.blocked) {
        console.warn(`[monitoramento] DJEN bloqueado na OAB ${l.oab_number}/${l.oab_uf} — interrompendo a rodada de descoberta (${lawyers.length - i - 1} ${plural(lawyers.length - i - 1, 'OAB(s) não verificada(s)', { semNumero: true })} desta vez).`);
        await avisarBloqueioDjen(`${l.oab_number}/${l.oab_uf}`);
        return { lawyers: lawyers.length, totalNovos, blocked: true };
      }
    } catch (e: any) {
      await logMonitor(null as any, l.id, 'erro', 'djen_oab', e.message);
    }
    // Stagger: pequena pausa entre OABs (menos a última) para não sair em rajada.
    if (i < lawyers.length - 1) await staggerDelay();
  }
  return { lawyers: lawyers.length, totalNovos };
}

/**
 * Registra (se for realmente novidade) uma movimentação encontrada pelo
 * monitoramento por E-MAIL (item 7 do plano — plano B do DJEN/DataJud, ver
 * courtEmailMonitorService.ts). Reaproveita o MESMO pipeline de dedupe/
 * prazo/aviso de `saveMovements` — só muda a fonte (`email_monitoramento`
 * em vez de `djen_oab`/`datajud`).
 *
 * CROSS-CHECK: antes de registrar, verifica se já existe QUALQUER
 * movimentação (de outra fonte) para esse processo numa janela de ±3 dias
 * da data do e-mail. Não compara o texto — o texto de um e-mail de
 * notificação raramente bate palavra por palavra com a publicação do DJEN
 * (redações diferentes para o mesmo evento) — se já há algo próximo dessa
 * data, assume que o caminho normal (DJEN) já capturou e NÃO duplica.
 */
export async function registrarMovimentacaoDeEmail(
  processId: number, processNumber: string, clientId: number | null,
  m: { movement_date: string | null; title: string; description: string }
): Promise<{ novo: boolean; jaCapturadoPeloDjen: boolean }> {
  const alvo = toDate(m.movement_date) || new Date();
  const [existing] = await db.query(
    `SELECT id FROM process_movements
      WHERE process_id = ? AND source != 'email_monitoramento'
        AND movement_date IS NOT NULL
        AND ABS(DATEDIFF(movement_date, ?)) <= 3
      LIMIT 1`,
    [processId, alvo]
  ) as any;
  if (existing.length) return { novo: false, jaCapturadoPeloDjen: true };

  const novas = await saveMovements(processId, processNumber, [m], 'email_monitoramento', clientId);
  if (novas > 0) {
    await db.query(
      'UPDATE legal_processes SET last_movement_at = (SELECT MAX(movement_date) FROM process_movements WHERE process_id = ?) WHERE id = ?',
      [processId, processId]
    );
    await recomputeSuggestedPhase(processId);
    await logMonitor(processId, null, 'nova_movimentacao', 'email_monitoramento', 'Movimentação encontrada por e-mail (fora do DJEN)');
  }
  return { novo: novas > 0, jaCapturadoPeloDjen: false };
}

/**
 * Um movimento lido do e-mail Push do PJe (pushTribunal.ts), já com data e
 * texto do próprio tribunal. Diferente de registrarMovimentacaoDeEmail, a
 * conferência com as outras fontes é pelo DIA e pelo texto (um e-mail Push
 * traz vários movimentos; a janela de ±3 dias descartaria movimentos novos
 * só porque o DataJud trouxe outro na mesma semana).
 */
export async function registrarMovimentoDoPush(
  processId: number, processNumber: string, clientId: number | null,
  m: { data: string | null; texto: string; tribunal: string }
): Promise<{ novo: boolean; jaCapturado: boolean }> {
  const dia = toDate(m.data);
  const texto = m.texto.slice(0, 500);
  if (dia) {
    const [r] = await db.query(
      `SELECT id FROM process_movements
        WHERE process_id = ? AND source != 'email_monitoramento' AND DATE(movement_date) = DATE(?)
          AND (LOWER(title) = LOWER(?) OR LOWER(description) LIKE CONCAT('%', LOWER(?), '%'))
        LIMIT 1`,
      [processId, dia, texto, texto.slice(0, 80)]
    ) as any;
    if (r.length) return { novo: false, jaCapturado: true };
  }
  const novas = await saveMovements(processId, processNumber, [{
    movement_date: m.data, title: texto, description: m.texto,
    movement_type: 'movimentacao', metadata: { push: m.tribunal },
  }], 'email_monitoramento', clientId);
  if (novas > 0) {
    await db.query(
      'UPDATE legal_processes SET last_movement_at = (SELECT MAX(movement_date) FROM process_movements WHERE process_id = ?) WHERE id = ?',
      [processId, processId]
    );
    await recomputeSuggestedPhase(processId);
    await logMonitor(processId, null, 'nova_movimentacao', 'email_monitoramento', `Movimento do Push do ${m.tribunal} (e-mail)`);
  }
  return { novo: novas > 0, jaCapturado: false };
}

async function jaVeioPeloTribunal(processId: number, data: string | null, titulo: string | null | undefined): Promise<boolean> {
  const d = toDate(data);
  if (!d || !titulo) return false;
  const [r] = await db.query(
    `SELECT id FROM process_movements
      WHERE process_id = ? AND source LIKE 'mni\\_%' AND DATE(movement_date) = DATE(?) AND LOWER(title) = LOWER(?) LIMIT 1`,
    [processId, d, String(titulo).slice(0, 500)]
  ) as any;
  return r.length > 0;
}

/**
 * Movimentações vindas da ligação oficial com o tribunal (MNI, ver
 * services/mni/). Entram no mesmo lugar das outras fontes, com dois cuidados:
 *  - primeira vez deste sistema no processo: só entra o que for MAIS NOVO que a
 *    última movimentação já registrada (o histórico antigo já veio pelo
 *    DataJud/DJEN com outra redação e duplicaria a linha do tempo);
 *  - mesmo dia e mesmo nome de andamento já registrado por outra fonte: não duplica.
 * Retorna quantas entraram.
 */
export async function registrarMovimentacoesMni(
  processId: number, processNumber: string,
  movs: Array<{ movement_date: string | null; title: string; description: string }>, source: string,
): Promise<number> {
  const [[proc]] = await db.query('SELECT client_id FROM legal_processes WHERE id = ?', [processId]) as any;
  if (!proc) return 0;
  const [[prev]] = await db.query(
    `SELECT (SELECT COUNT(*) FROM process_movements WHERE process_id = ? AND source = ?) AS desta_fonte,
            (SELECT MAX(movement_date) FROM process_movements WHERE process_id = ?) AS ultima`,
    [processId, source, processId]
  ) as any;
  const primeiraVez = Number(prev?.desta_fonte || 0) === 0;
  const ultima = prev?.ultima ? new Date(prev.ultima) : null;

  const filtrados = [];
  for (const m of movs) {
    const d = toDate(m.movement_date);
    if (primeiraVez && ultima && d && d <= ultima) continue;
    const [dup] = await db.query(
      `SELECT id FROM process_movements
        WHERE process_id = ? AND movement_date IS NOT NULL AND DATE(movement_date) = DATE(?) AND LOWER(title) = LOWER(?) LIMIT 1`,
      [processId, d, m.title.slice(0, 500)]
    ) as any;
    if (dup.length) continue;
    filtrados.push({ ...m, movement_type: 'movimento' });
  }
  if (!filtrados.length) return 0;

  const novas = await saveMovements(processId, processNumber, filtrados, source, proc.client_id ?? null);
  if (novas > 0) {
    await db.query(
      'UPDATE legal_processes SET last_sync_at = NOW(), last_movement_at = (SELECT MAX(movement_date) FROM process_movements WHERE process_id = ?) WHERE id = ?',
      [processId, processId]
    );
    await recomputeSuggestedPhase(processId);
    await logMonitor(processId, null, 'nova_movimentacao', source, `${novas} ${plural(novas, 'nova(s)', { semNumero: true })} pela ligação oficial com o tribunal`);
  }
  return novas;
}

/** Roda o monitoramento de todos os processos ativos com monitoring_enabled. */
// Incidente de 23/11/2026 (DataJud HTTP 429): antes cada rodada consultava os
// 136 processos (1h43 por rodada, toda hora, uma por cima da outra) e o CNJ
// recusava 400-650 consultas por dia. Agora cada rodada pega só os processos
// sincronizados há mais tempo (lote, MONITOR_LOTE, padrão 25), não começa se a
// anterior ainda estiver rodando e para no primeiro limite do CNJ.
let monitorRodando = false;
export async function runMonitoringJob(lote = Number(process.env.MONITOR_LOTE || 25)):
  Promise<{ processed: number; withNews: number; pendentes?: number; limitado?: boolean; pulado?: string }> {
  if (monitorRodando) return { processed: 0, withNews: 0, pulado: 'a rodada anterior ainda está em andamento' };
  monitorRodando = true;
  try {
    const [procs] = await db.query(
      `SELECT lp.id FROM legal_processes lp
       JOIN lawyers l ON l.id = lp.lawyer_id
       WHERE lp.monitoring_enabled = 1 AND lp.status = 'ativo'
         AND l.monitoring_enabled = 1 AND l.active = 1
       ORDER BY lp.last_sync_at IS NOT NULL, lp.last_sync_at, lp.id
       LIMIT ?`, [Math.max(1, lote)]
    ) as any;

    let withNews = 0;
    let processed = 0;
    let limitado = false;
    for (const p of procs) {
      const r = await syncProcess(p.id);
      if (r.limitado) { limitado = true; break; }
      processed++;
      if (r.status === 'nova_movimentacao') withNews++;
    }
    await db.query('UPDATE lawyers SET last_sync_at = NOW() WHERE monitoring_enabled = 1');
    return { processed, withNews, pendentes: procs.length - processed, ...(limitado ? { limitado } : {}) };
  } finally {
    monitorRodando = false;
  }
}
