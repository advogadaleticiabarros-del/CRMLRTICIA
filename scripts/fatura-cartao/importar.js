// Importa faturas Nubank (CSV) no CRM, em Financeiro → Fatura do Cartão.
// Só detalhe: não entra no saldo (o pagamento da fatura já é saída do extrato).
// Entrada: /tmp/carga-cartao.json = { files: [{name: "Nubank_AAAA-MM-08.csv", csv: "..."}],
//          cls: { "AAAA-MM|data|título|valor": "categoria" } }  (cls é opcional)
// Uso na VPS: cd /home/crmapp/app && sudo -u crmapp node /tmp/importar.js
// Faça antes a cópia: mysqldump ... card_statement_entries card_statement_rules card_statement_imports
// Skill: .claude/skills/lancar-fatura-cartao.
const fs = require('fs');
const APP = '/home/crmapp/app';
const { db } = require(APP + '/dist/config/database');
const svc = require(APP + '/dist/services/cardStatementService');

(async () => {
  const { files, cls = {} } = JSON.parse(fs.readFileSync('/tmp/carga-cartao.json', 'utf8'));
  const [[u]] = await db.query("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1");
  for (const f of files) console.log(f.name, JSON.stringify(await svc.importCardStatement(f.csv, f.name, u.id)));

  let n = 0;
  for (const [k, cat] of Object.entries(cls)) {
    const [mes, data, ...resto] = k.split('|');
    const valor = Number(resto.pop());
    const [res] = await db.query(
      "UPDATE card_statement_entries SET category=?, review_status='ok' WHERE bill_ref_month=? AND purchase_date=? AND title=? AND amount=? AND is_payment_or_refund=0",
      [cat, mes, data, resto.join('|'), valor]);
    n += res.affectedRows;
  }
  console.log('categorias aplicadas', n);

  // Regra por loja (título sem "- Parcela x/y"), só quando não conflita com outra loja de categoria diferente.
  const [rows] = await db.query("SELECT DISTINCT TRIM(REGEXP_REPLACE(title,' - Parcela [0-9]+/[0-9]+$','')) t, category c FROM card_statement_entries WHERE is_payment_or_refund=0 AND review_status='ok'");
  const por = {};
  for (const r of rows) (por[r.t] = por[r.t] || new Set()).add(r.c);
  const [exist] = await db.query('SELECT match_value FROM card_statement_rules');
  const ja = new Set(exist.map((e) => e.match_value.toUpperCase()));
  let ins = 0;
  for (const [t, cs] of Object.entries(por)) {
    if (cs.size !== 1 || ja.has(t.toUpperCase())) continue;
    const c = [...cs][0];
    const conflito = Object.entries(por).some(([o, oc]) => o !== t && o.toUpperCase().includes(t.toUpperCase()) && ![...oc].every((x) => x === c));
    if (conflito) continue;
    await db.query('INSERT INTO card_statement_rules (match_value, category) VALUES (?, ?) ON DUPLICATE KEY UPDATE active=1', [t, c]);
    ins++;
  }
  console.log('regras novas', ins);
  const [s] = await db.query("SELECT bill_ref_month m, ROUND(SUM(CASE WHEN is_payment_or_refund=0 THEN amount END),2) compras, SUM(review_status='pendente') pend FROM card_statement_entries GROUP BY 1 ORDER BY 1");
  console.table(s);
  process.exit(0);
})().catch((e) => { console.error('ERRO', e); process.exit(1); });
