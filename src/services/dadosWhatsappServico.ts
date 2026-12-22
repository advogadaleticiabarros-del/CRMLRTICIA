import { db } from '../config/database';
import { aiComplete } from './aiAssistant';
import { mascararDadosPessoais } from './tomDeVoz';
import { canalDoContato, lerClassificacao, motivosDeixados, promptClassificar, resumirContatos, type LinhaContato } from './dadosWhatsapp';

/** Dados do WhatsApp com banco e IA. Regras em dadosWhatsapp.ts. */

const POR_CHAMADA = 8;
const fim8 = (p: string) => String(p || '').replace(/\D/g, '').slice(-8);

async function fontesPorTelefone(): Promise<Map<string, string>> {
  const [rows] = await db.query("SELECT phone, COALESCE(NULLIF(utm_source,''), source) AS fonte FROM leads WHERE phone IS NOT NULL ORDER BY id") as any;
  return new Map(rows.filter((r: any) => fim8(r.phone).length === 8 && r.fonte).map((r: any) => [fim8(r.phone), r.fonte]));
}

export async function guardarAnuncio(phone: string, anuncio: string) {
  await db.query("INSERT INTO whatsapp_conversa_dados (phone, canal, anuncio) VALUES (?, 'anuncio', ?) ON DUPLICATE KEY UPDATE anuncio = COALESCE(anuncio, VALUES(anuncio))", [phone, anuncio]);
}

/** Classifica as conversas que mudaram e já esfriaram (30 min). Dados pessoais são mascarados antes da IA. */
export async function classificarConversas(limite = 40): Promise<{ classificadas: number; faltam: number }> {
  const [pend] = await db.query(
    `SELECT m.phone, MAX(m.msg_time) AS ultima, MAX(m.client_id) AS client_id, MAX(d.anuncio) AS anuncio
       FROM whatsapp_messages m LEFT JOIN whatsapp_conversa_dados d ON d.phone = m.phone
      GROUP BY m.phone
     HAVING ultima < NOW() - INTERVAL 30 MINUTE AND (MAX(d.lida_ate) IS NULL OR ultima > MAX(d.lida_ate))
      ORDER BY ultima DESC`) as any;
  const fontes = await fontesPorTelefone();
  let classificadas = 0;
  for (let i = 0; i < Math.min(limite, pend.length); i += POR_CHAMADA) {
    const lote = pend.slice(i, Math.min(i + POR_CHAMADA, limite)), textos: string[][] = [];
    for (const p of lote) {
      // O começo diz como a pessoa chegou e o que queria; o fim, como está.
      const [msgs] = await db.query(
        `(SELECT id, from_me, body, msg_time FROM whatsapp_messages WHERE phone = ? AND body <> '' ORDER BY msg_time LIMIT 12)
         UNION (SELECT id, from_me, body, msg_time FROM whatsapp_messages WHERE phone = ? AND body <> '' ORDER BY msg_time DESC LIMIT 8) ORDER BY msg_time`, [p.phone, p.phone]) as any;
      p.linhas = msgs.map((m: any) => `${m.from_me ? 'Escritório' : 'Contato'}: ${mascararDadosPessoais(String(m.body).replace(/\s+/g, ' ').slice(0, 300))}`);
      textos.push(msgs.filter((m: any) => !m.from_me).map((m: any) => String(m.body)));
    }
    const r = await aiComplete(promptClassificar(lote.map((p: any, k: number) => ({ n: k + 1, cliente: !!p.client_id, texto: p.linhas.join('\n') }))), 'openai');
    const lidas = r.ok && r.text ? lerClassificacao(r.text) : [];
    if (!lidas.length) break; // IA fora do ar: tenta na próxima rodada
    for (const c of lidas) {
      const p = lote[c.n - 1];
      if (!p) continue;
      const regra = canalDoContato(fontes.get(fim8(p.phone)) || null, textos[c.n - 1], p.anuncio);
      await db.query(
        `INSERT INTO whatsapp_conversa_dados (phone, tipo, canal, area, assunto, cidade, lida_ate) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE tipo = VALUES(tipo), canal = VALUES(canal), area = COALESCE(VALUES(area), area), assunto = COALESCE(VALUES(assunto), assunto),
           cidade = COALESCE(VALUES(cidade), cidade), lida_ate = VALUES(lida_ate)`,
        [p.phone, p.client_id ? 'cliente' : c.tipo, regra !== 'nao_informado' ? regra : c.canal || 'nao_informado', c.area, c.assunto, c.cidade, p.ultima]);
      classificadas++;
    }
  }
  return { classificadas, faltam: Math.max(0, pend.length - classificadas) };
}

export async function dadosDoWhatsapp(dias: number) {
  const [contatos] = await db.query(
    `SELECT x.phone, x.primeira, d.tipo, d.canal, d.area, d.assunto, d.cidade, c.created_at AS cliente_desde, x.client_id,
            TIMESTAMPDIFF(MINUTE, x.primeira, (SELECT MIN(r.msg_time) FROM whatsapp_messages r WHERE r.phone = x.phone AND r.from_me = 1 AND r.msg_time >= x.primeira)) AS resposta_min
       FROM (SELECT phone, MIN(CASE WHEN from_me = 0 THEN msg_time END) AS primeira, MAX(client_id) AS client_id FROM whatsapp_messages GROUP BY phone) x
       LEFT JOIN whatsapp_conversa_dados d ON d.phone = x.phone
       LEFT JOIN clients c ON c.id = x.client_id
      WHERE x.primeira >= NOW() - INTERVAL ? DAY`, [dias]) as any;
  const linhas: LinhaContato[] = contatos.map((c: any) => ({
    phone: c.phone, tipo: c.tipo, canal: c.canal, area: c.area, assunto: c.assunto, cidade: c.cidade, primeira: new Date(c.primeira),
    clienteDesde: c.cliente_desde ? new Date(c.cliente_desde) : null, ehCliente: !!c.client_id, respostaMin: c.resposta_min === null ? null : Number(c.resposta_min),
  }));
  const [[msgs]] = await db.query('SELECT SUM(from_me = 0) AS recebidas, SUM(from_me = 1) AS enviadas, COUNT(DISTINCT phone) AS conversas, MIN(msg_time) AS desde FROM whatsapp_messages WHERE msg_time >= NOW() - INTERVAL ? DAY', [dias]) as any;
  // msg_time está em UTC; o dia e a hora do gráfico são os de Brasília.
  const [horas] = await db.query("SELECT HOUR(msg_time - INTERVAL 3 HOUR) AS h, COUNT(*) AS n FROM whatsapp_messages WHERE from_me = 0 AND msg_time >= NOW() - INTERVAL ? DAY GROUP BY h", [dias]) as any;
  const [semana] = await db.query("SELECT WEEKDAY(msg_time - INTERVAL 3 HOUR) AS d, COUNT(*) AS n FROM whatsapp_messages WHERE from_me = 0 AND msg_time >= NOW() - INTERVAL ? DAY GROUP BY d", [dias]) as any;
  const [[livia]] = await db.query(
    `SELECT COUNT(*) AS preparadas, SUM(decidido_por = 'automático') AS sozinha, SUM(status IN ('enviada','editada') AND COALESCE(decidido_por,'') <> 'automático') AS pela_equipe
       FROM atendente_rascunhos WHERE agente = 'atendente' AND created_at >= NOW() - INTERVAL ? DAY`, [dias]) as any;
  const [alertas] = await db.query("SELECT alertas FROM atendente_rascunhos WHERE agente = 'atendente' AND alertas LIKE '%respondi sozinha%' AND created_at >= NOW() - INTERVAL ? DAY", [dias]) as any;
  const [[cofre]] = await db.query('SELECT COUNT(*) AS usos, SUM(reaproveitou) AS reaproveitadas FROM cofre_usos WHERE created_at >= NOW() - INTERVAL ? DAY', [dias]) as any;
  const [perguntas] = await db.query(
    `SELECT c.id, c.pergunta, c.area, COUNT(*) AS n FROM cofre_usos u JOIN cofre_respostas c ON c.id = u.cofre_id
      WHERE u.created_at >= NOW() - INTERVAL ? DAY GROUP BY c.id, c.pergunta, c.area ORDER BY n DESC, c.id LIMIT 10`, [dias]) as any;
  const total = (lista: any[], k: string, n: number) => Array.from({ length: n }, (_, i) => Number(lista.find((x) => x[k] === i)?.n || 0));
  return {
    dias, ...resumirContatos(linhas),
    conversas: Number(msgs.conversas), recebidas: Number(msgs.recebidas || 0), enviadas: Number(msgs.enviadas || 0), historicoDesde: msgs.desde,
    porHora: total(horas, 'h', 24), porDiaDaSemana: total(semana, 'd', 7),
    assistente: { preparadas: Number(livia.preparadas), sozinha: Number(livia.sozinha || 0), pelaEquipe: Number(livia.pela_equipe || 0), deixou: motivosDeixados(alertas.map((a: any) => a.alertas)) },
    cofre: { usos: Number(cofre.usos), reaproveitadas: Number(cofre.reaproveitadas || 0), perguntas },
  };
}
