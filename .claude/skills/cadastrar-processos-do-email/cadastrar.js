// Cadastra os processos do quadro "Processos que chegam por e-mail do tribunal e não estão no CRM"
// (Andamentos → Ações novas de clientes) e tira da lista os que não são da Dra.
// Roda na VPS, como crmapp, dentro de /home/crmapp/app:  node ./_cadastrar.js ./_lista.json
//
// Modelo do JSON:
// {
//   "cadastrar": [
//     { "numero": "5000194-12.2026.8.08.0031", "client_id": 182, "area": "familia", "dative_case_id": 27 }
//   ],
//   "ignorar": [
//     { "numero": "5039677-15.2025.4.02.5001", "motivo": "parte não é cliente; advogado é outro" }
//   ]
// }
// - Não duplica: se o número (só dígitos) já existe em legal_processes, reaproveita o processo.
// - dative_case_id: liga a demanda dativa ao processo, só se ela ainda não tiver processo ligado.
// - "ignorar" marca os e-mails como 'ignorado' (sai da lista; volta se mudar o status de novo).
require('dotenv').config();
const fs = require('fs');
const mysql = require('mysql2/promise');
const { TRIBUNAIS, aliasFromProcessNumber } = require('./dist/services/datajud');

/** Número CNJ: NNNNNNN DD AAAA J TR OOOO, com DD = 98 - (N AAAA J TR OOOO 00 mod 97). */
function cnjValido(d) {
  if (!/^\d{20}$/.test(d)) return false;
  const resto = BigInt(d.slice(0, 7) + d.slice(9) + '00') % 97n;
  return Number(98n - resto) === Number(d.slice(7, 9));
}

(async () => {
  const entrada = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const c = await mysql.createConnection(process.env.DATABASE_URL || {
    host: process.env.DB_HOST, user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
  });
  await c.beginTransaction();
  try {
    const [[adv]] = await c.query('SELECT id FROM lawyers WHERE active = 1 ORDER BY id LIMIT 1');
    for (const p of entrada.cadastrar || []) {
      const dig = String(p.numero).replace(/\D/g, '');
      if (!cnjValido(dig)) { console.log(`${p.numero}: número CNJ inválido (dígito verificador), pulado`); continue; }
      if (p.client_id) {
        const [[cl]] = await c.query('SELECT id FROM clients WHERE id = ?', [p.client_id]);
        if (!cl) throw new Error(`Cliente ${p.client_id} não existe (${p.numero})`);
      }
      const [[ja]] = await c.query("SELECT id FROM legal_processes WHERE REGEXP_REPLACE(process_number, '[^0-9]', '') = ? LIMIT 1", [dig]);
      let id = ja && ja.id;
      if (id) {
        console.log(`${p.numero}: já existia (processo ${id}), reaproveitado`);
      } else {
        const alias = aliasFromProcessNumber(p.numero);
        const court = (alias && TRIBUNAIS[alias] && TRIBUNAIS[alias].nome) || (alias ? alias.replace('api_publica_', '').toUpperCase() : null);
        const [ins] = await c.query(
          `INSERT INTO legal_processes (client_id, lawyer_id, process_number, court, court_alias, judicial_area, status, source, confidential, monitoring_enabled)
           VALUES (?, ?, ?, ?, ?, ?, 'ativo', 'email_tribunal', ?, 1)`,
          [p.client_id || null, adv ? adv.id : null, p.numero, court, alias, p.area || null, p.sigilo ? 1 : 0]
        );
        id = ins.insertId;
        console.log(`${p.numero}: cadastrado (processo ${id}, cliente ${p.client_id || '-'}, ${court})`);
      }
      for (const did of [].concat(p.dative_case_id || [])) {
        const [r] = await c.query('UPDATE dative_cases SET legal_process_id = ? WHERE id = ? AND legal_process_id IS NULL', [id, did]);
        console.log(`   demanda dativa ${did}: ${r.affectedRows ? 'ligada' : 'já tinha processo, não mexi'}`);
        if (p.corrigir_numero_do_dativo) {
          // Número digitado errado na demanda (dígito verificador não fechava): grava o certo e anota o antigo.
          await c.query(
            "UPDATE dative_cases SET notes = CONCAT(COALESCE(notes,''), ?), process_number = ? WHERE id = ? AND REGEXP_REPLACE(process_number,'[^0-9]','') <> ?",
            [`\nNúmero corrigido em ${new Date().toLocaleDateString('pt-BR')}: era ${p.corrigir_numero_do_dativo} (${p.motivo_correcao || 'dígito verificador não conferia'}).`, p.numero, did, dig]);
          console.log(`   número da demanda ${did} corrigido (era ${p.corrigir_numero_do_dativo})`);
        }
      }
      await c.query("UPDATE court_email_messages SET process_id = ? WHERE status = 'sem_processo_identificado' AND REGEXP_REPLACE(process_number, '[^0-9]', '') = ? AND process_id IS NULL", [id, dig]);
    }
    for (const p of entrada.ignorar || []) {
      const dig = String(p.numero).replace(/\D/g, '');
      const [r] = await c.query(
        "UPDATE court_email_messages SET status = 'ignorado', detail = CONCAT(COALESCE(detail, ''), ' · ignorado: ', ?) WHERE status = 'sem_processo_identificado' AND REGEXP_REPLACE(process_number, '[^0-9]', '') = ?",
        [String(p.motivo || 'não é da Dra.').slice(0, 200), dig]
      );
      console.log(`${p.numero}: ${r.affectedRows} e-mail(s) marcados como ignorados`);
    }
    if (entrada.simular) { await c.rollback(); console.log('SIMULAÇÃO: nada gravado'); }
    else { await c.commit(); console.log('Gravado.'); }
  } catch (e) {
    await c.rollback(); console.error('Erro, nada gravado:', e.message); process.exitCode = 1;
  } finally { await c.end(); }
})();
