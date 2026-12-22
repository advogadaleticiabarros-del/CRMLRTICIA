// Assistente com o cofre, de ponta a ponta no banco — 22/12/2026. Contatos e respostas
// FICTÍCIOS; IA e WhatsApp são falsos (nenhum pedido sai da máquina).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.UAZAPI_BASE_URL = 'http://uazapi.falso'; process.env.UAZAPI_TOKEN = 'x'; process.env.OPENAI_API_KEY = 'falsa';
const enviados = [], ia = [];
let pesquisas = 0;
const MARCA = 'zzteste rescisão fictícia';
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
globalThis.fetch = async (url, o = {}) => {
  const u = String(url), corpo = o.body ? JSON.parse(o.body) : {};
  if (u.includes('/embeddings')) return json({ data: [{ embedding: [1, 0, 0] }] });
  if (u.includes('/v1/responses')) {
    pesquisas++;
    return json({ output: [{ type: 'message', content: [{ type: 'output_text', text: 'Quem é demitido sem justa causa recebe multa de 40% do FGTS.', annotations: [{ type: 'url_citation', title: 'Lei 8.036', url: 'https://www.planalto.gov.br/l8036' }] }] }] });
  }
  if (u.includes('/chat/completions')) {
    const p = String(corpo.messages.at(-1).content); ia.push(p);
    const r = p.includes('Alguma já respondida') ? { id: Number(p.match(/(\d+): .*zzteste/)?.[1]) || null }
      : p.includes('RESPOSTA CONFERIDA') ? { resposta: 'Quem é demitido sem justa causa tem direito à multa de 40% do FGTS. A Dra. Letícia precisa ver o seu caso.', intencao: 'outro', area: 'trabalhista' }
        : { resposta: 'A Dra. te responde.', intencao: 'outro', area: 'trabalhista', encaminhar: 'dra', duvida: `Qual a multa na ${MARCA} sem justa causa?`, tema: 'Rescisão' };
    return json({ choices: [{ message: { content: JSON.stringify(r) }, finish_reason: 'stop' }] });
  }
  if (u.startsWith('http://uazapi.falso')) { enviados.push({ u, corpo }); return json({ messageid: `falsa-${enviados.length}-${Date.now()}` }); }
  throw new Error(`pedido inesperado: ${u}`);
};

const { db } = await import('../dist/config/database.js');
const { gerarRascunho } = await import('../dist/services/atendenteServico.js');
const { dadosDoWhatsapp, guardarAnuncio } = await import('../dist/services/dadosWhatsappServico.js');
const { listarCofre, editarCofre } = await import('../dist/services/cofreRespostasServico.js');
const semBanco = await db.query('SELECT 1 FROM cofre_respostas LIMIT 1').then(() => false, () => 'banco indisponível neste ambiente');

const FONES = ['5500900000101', '5500900000102', '5500900000103', '5500900000104'];
const limpar = async () => {
  for (const t of ['whatsapp_messages', 'atendente_rascunhos', 'whatsapp_chat_meta', 'whatsapp_conversa_dados']) await db.query(`DELETE FROM ${t} WHERE phone IN (?)`, [FONES]);
  await db.query('DELETE FROM cofre_respostas WHERE pergunta LIKE ?', [`%${MARCA}%`]);
  await db.query("DELETE FROM office_settings WHERE setting_key = 'atendente_automatico'");
};
const chegou = (phone, body, extra = {}) => db.query('INSERT INTO whatsapp_messages (message_id, phone, from_me, body, msg_time, sent_by) VALUES (?, ?, ?, ?, NOW() - INTERVAL ? MINUTE, ?)',
  [`t-${phone}-${Math.random()}`, phone, extra.nossa ? 1 : 0, body, extra.minutos || 1, extra.quem || null]);
const ligar = (ligado) => db.query("INSERT INTO office_settings (setting_key, setting_value) VALUES ('atendente_automatico', ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)", [JSON.stringify({ ligado, horario: 'sempre' })]);
const rascunho = async (id) => (await db.query('SELECT * FROM atendente_rascunhos WHERE id = ?', [id]))[0][0];
after(async () => { if (!semBanco) await limpar(); await db.end?.(); });

test('dúvida pesquisada, guardada e reaproveitada; desligada só sugere; equipe na conversa não é interrompida', { skip: semBanco }, async () => {
  await limpar();
  await ligar(false);
  await chegou(FONES[0], 'Fui demitida, qual é a multa?');
  const a = await rascunho(await gerarRascunho(FONES[0], null, false));
  assert.equal(a.status, 'pendente'); assert.match(a.resposta, /40%/); assert.equal(enviados.length, 0, 'desligada não envia');
  assert.equal(pesquisas, 1);
  assert.ok(!ia.some((p) => p.includes('Alguma já respondida') && p.includes(FONES[0])));

  await ligar(true);
  await chegou(FONES[1], 'Olá, vi o site. Qual a multa quando demitem a gente?');
  const b = await rascunho(await gerarRascunho(FONES[1], null, false));
  assert.equal(b.status, 'enviada'); assert.equal(b.decidido_por, 'automático'); assert.equal(pesquisas, 1, 'a segunda pessoa saiu do cofre');
  assert.equal(enviados.length, 1); assert.match(JSON.stringify(enviados[0].corpo), /assistente virtual/);
  const item = (await listarCofre()).find((i) => i.pergunta.includes(MARCA));
  assert.equal(item.usos, 2); assert.equal(item.fontes[0].url, 'https://www.planalto.gov.br/l8036'); assert.ok(!('embedding' in item));

  await chegou(FONES[2], 'Oi, combinado então', { nossa: true, minutos: 9000 });
  await chegou(FONES[2], 'E a multa, quanto seria?');
  const c = await rascunho(await gerarRascunho(FONES[2], null, false));
  assert.equal(c.status, 'pendente'); assert.match(JSON.stringify(c.alertas), /equipe já conversa/);

  await editarCofre(item.id, { situacao: 'bloqueada' }, 'Teste');
  await chegou(FONES[3], 'Qual a multa da demissão?');
  const d = await rascunho(await gerarRascunho(FONES[3], null, false));
  assert.equal(d.status, 'pendente'); assert.match(JSON.stringify(d.alertas), /sem resposta no cofre: a Dra\./); assert.equal(enviados.length, 1);
});

test('dados do WhatsApp saem do banco sem erro', { skip: semBanco }, async () => {
  await guardarAnuncio(FONES[0], 'Campanha fictícia');
  const r = await dadosDoWhatsapp(30);
  assert.ok(r.cofre.usos >= 3); assert.ok(r.assistente.sozinha >= 1); assert.equal(r.porHora.length, 24); assert.equal(r.porDiaDaSemana.length, 7);
  assert.ok(r.assistente.deixou.some((m) => /equipe/.test(m.label)));
});
