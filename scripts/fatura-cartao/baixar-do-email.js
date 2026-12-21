// Baixa do Gmail da Dra. os CSV/PDF das faturas do cartão Nubank (SÓ LEITURA).
// Usa a ligação `email_integration` (gmail.readonly). A `court_email_integration`
// é só para os e-mails dos tribunais.
// Uso na VPS (copiar para /tmp antes):
//   cd /home/crmapp/app && sudo -u crmapp node /tmp/baixar-do-email.js 2026/10/01 [baixar]
// Sem "baixar", só lista. Com "baixar", grava em /tmp/faturas-cartao/. Apague tudo depois.
// Skill: .claude/skills/lancar-fatura-cartao.
const path = require('path');
const fs = require('fs');
const APP = '/home/crmapp/app';
const { google } = require(APP + '/node_modules/googleapis');
const { db } = require(APP + '/dist/config/database');
const { env } = require(APP + '/dist/config/env');
const { decryptFields } = require(APP + '/dist/utils/crypto');
const OUT = '/tmp/faturas-cartao';
const desde = process.argv[2] || '2026/01/01';
const baixar = process.argv[3] === 'baixar';

(async () => {
  const [[r0]] = await db.query('SELECT * FROM email_integration WHERE id = 1');
  const row = decryptFields(r0, ['access_token', 'refresh_token']);
  const auth = new google.auth.OAuth2(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, env.GOOGLE_REDIRECT_URI);
  auth.setCredentials({ refresh_token: row.refresh_token });
  const gmail = google.gmail({ version: 'v1', auth });
  const q = `from:todomundo@nubank.com.br has:attachment subject:fatura after:${desde}`;
  const ids = [];
  let pageToken;
  do {
    const { data } = await gmail.users.messages.list({ userId: 'me', q, maxResults: 100, pageToken });
    ids.push(...(data.messages || []).map((m) => m.id));
    pageToken = data.nextPageToken;
  } while (pageToken);
  fs.mkdirSync(OUT, { recursive: true });
  for (const id of ids) {
    const { data: m } = await gmail.users.messages.get({ userId: 'me', id });
    const assunto = (m.payload.headers.find((x) => x.name.toLowerCase() === 'subject') || {}).value || '';
    const anexos = [];
    const walk = (p) => { if (p.filename && p.body && p.body.attachmentId) anexos.push(p); (p.parts || []).forEach(walk); };
    walk(m.payload);
    const dia = new Date(Number(m.internalDate)).toISOString().slice(0, 10);
    console.log([dia, assunto, anexos.map((a) => a.filename).join(' | ')].join('\t'));
    if (!baixar) continue;
    for (const a of anexos) {
      if (!/\.(pdf|csv)$/i.test(a.filename)) continue;
      const { data: at } = await gmail.users.messages.attachments.get({ userId: 'me', messageId: id, id: a.body.attachmentId });
      fs.writeFileSync(path.join(OUT, `${dia}_${id.slice(-6)}_${a.filename.replace(/[^\w.-]/g, '_')}`), Buffer.from(at.data, 'base64'));
    }
  }
  console.log('TOTAL', ids.length);
  process.exit(0);
})().catch((e) => { console.error('ERRO', e.message); process.exit(1); });
