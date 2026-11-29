/**
 * Banco e IA do assistente de voz (29/11/2026). Só leitura.
 * Reaproveita as consultas que já existem (assistente do WhatsApp e extensão
 * do Claude); aqui ficam só as poucas que faltavam.
 */
import { db } from '../config/database';
import { criarAssistenteVoz, promptClassificacao, lerClassificacao, type ReposVoz, type Usuario } from './assistenteVoz';

const isoDia = (d: any) => (d ? (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10)) : null);
const BR = (col: string) => `DATE(CONVERT_TZ(${col},'+00:00','-03:00'))`;
const HOJE = "DATE(CONVERT_TZ(NOW(),'+00:00','-03:00'))";

/** Lista de clientes para achar o nome falado: 1 minuto em memória. */
let cacheClientes: { em: number; lista: Array<{ id: number; name: string }> } | null = null;
async function clientes() {
  if (cacheClientes && Date.now() - cacheClientes.em < 60_000) return cacheClientes.lista;
  const [rows] = await db.query("SELECT id, name FROM clients WHERE COALESCE(name,'') <> '' ORDER BY id") as any;
  cacheClientes = { em: Date.now(), lista: rows };
  return rows as Array<{ id: number; name: string }>;
}

/** Compromissos pessoais (remédio, recado, pessoal) só aparecem para a admin. */
const PESSOAIS = new Set(['pessoal', 'medicamento', 'recado']);

function repoPara(user: Usuario): ReposVoz {
  return {
    clientes,
    async agenda(de, ate) {
      const { repo } = await import('./assistenteWhatsappMysql');
      const itens = await repo.agenda(de, ate);
      return user.role === 'admin' ? itens : itens.filter((i: any) => !PESSOAIS.has(String(i.tipo)));
    },
    async prazos(de, ate) {
      const { repo } = await import('./assistenteWhatsappMysql');
      return repo.prazos(de, ate);
    },
    async casosDoCliente(clientId) {
      const { casosDosClientes } = await import('./claudeConsultasMysql');
      return casosDosClientes([clientId]);
    },
    async resumoCaso(caseId) {
      const { resumoDoCaso } = await import('./claudeConsultasMysql');
      return resumoDoCaso(caseId);
    },
    async andamento(clientId, numero) {
      const { repo } = await import('./assistenteWhatsappMysql');
      return repo.andamento(clientId, numero || '') as any;
    },
    async processosPorNumero(digitos) {
      const [rows] = await db.query(
        `SELECT COALESCE(c.client_id, lp.client_id) AS client_id, lp.case_id, cl.name AS cliente, lp.process_number AS numero
           FROM legal_processes lp
           LEFT JOIN cases c ON c.id = lp.case_id
           LEFT JOIN clients cl ON cl.id = COALESCE(c.client_id, lp.client_id)
          WHERE REGEXP_REPLACE(lp.process_number, '[^0-9]', '') LIKE ? LIMIT 10`, [`%${digitos}%`]) as any;
      return rows;
    },
    async aReceber(de, ate) {
      const { repo } = await import('./assistenteWhatsappMysql');
      return repo.resumoAReceber(de, ate) as any;
    },
    async contasAPagar(de, ate) {
      const { repo } = await import('./assistenteWhatsappMysql');
      return repo.contasAPagar(de, ate) as any;
    },
    async numeros() {
      const [[r]] = await db.query(
        `SELECT
           (SELECT COUNT(*) FROM clients) AS clientes,
           (SELECT COUNT(*) FROM cases WHERE COALESCE(status,'') NOT IN ('encerrado','arquivado') AND unido_ao_caso IS NULL) AS casos_ativos,
           (SELECT COUNT(*) FROM deadlines WHERE status = 'pendente') AS prazos_pendentes,
           (SELECT COUNT(*) FROM deadlines WHERE status = 'pendente' AND ${BR('deadline_date')} < ${HOJE}) AS prazos_atrasados,
           (SELECT COUNT(*) FROM detected_deadlines WHERE status = 'a_confirmar') AS intimacoes_a_confirmar,
           (SELECT COUNT(*) FROM calendar_events WHERE status <> 'cancelado' AND event_type = 'audiencia'
              AND ${BR('start_datetime')} BETWEEN ${HOJE} AND ${HOJE} + INTERVAL 7 DAY) AS audiencias_7_dias`) as any;
      const n = (k: string) => Number(r?.[k]) || 0;
      return {
        clientes: n('clientes'), casos_ativos: n('casos_ativos'), prazos_pendentes: n('prazos_pendentes'),
        prazos_atrasados: n('prazos_atrasados'), intimacoes_a_confirmar: n('intimacoes_a_confirmar'), audiencias_7_dias: n('audiencias_7_dias'),
      };
    },
    async intimacoes() {
      const [rows] = await db.query(
        `SELECT dd.created_at, lp.process_number, cl.name AS cliente, COALESCE(dd.deadline_type, dd.suggested_type, LEFT(dd.movement_text, 160)) AS resumo
           FROM detected_deadlines dd
           LEFT JOIN legal_processes lp ON lp.id = dd.process_id
           LEFT JOIN cases c ON c.id = lp.case_id
           LEFT JOIN clients cl ON cl.id = COALESCE(dd.client_id, c.client_id, lp.client_id)
          WHERE dd.status = 'a_confirmar' ORDER BY dd.created_at DESC LIMIT 30`) as any;
      const [[n]] = await db.query("SELECT COUNT(*) AS n FROM detected_deadlines WHERE status = 'a_confirmar'") as any;
      return {
        total: Number(n?.n) || 0,
        itens: rows.map((x: any) => ({ data: isoDia(x.created_at), processo: x.process_number || null, cliente: x.cliente || null, resumo: x.resumo || null })),
      };
    },
  };
}

function hojeSP(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

/** Reserva: a IA só classifica a pergunta (GPT Luna, esforço baixo, ~200 tokens). Desligável por VOZ_IA_RESERVA=0. */
async function classificarComIa(pergunta: string, hoje: string) {
  if (process.env.VOZ_IA_RESERVA === '0') return null;
  const { aiComplete } = await import('./aiAssistant');
  const r = await aiComplete(promptClassificacao(pergunta, hoje), 'openai');
  return r.ok && r.text ? lerClassificacao(r.text) : null;
}

/** Responde uma pergunta em nome da pessoa logada. */
export async function perguntarAoCrm(pergunta: string, user: Usuario, contexto: { cliente_id?: number | null; caso_id?: number | null }) {
  const perguntar = criarAssistenteVoz({ repo: repoPara(user), hoje: hojeSP, classificarComIa });
  return perguntar(pergunta, user, contexto);
}
