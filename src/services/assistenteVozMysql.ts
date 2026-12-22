/**
 * Banco e IA do assistente de voz (29/11/2026). Só leitura.
 * Reaproveita as consultas que já existem (assistente do WhatsApp e extensão
 * do Claude); aqui ficam só as poucas que faltavam.
 */
import { db } from '../config/database';
import { chaveIa } from './usoIa';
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
    // Mesma conta da tela A Receber (montarAReceber + filtrarAReceber + kpisAReceber). Antes usava a
    // conta do WhatsApp, que não trazia o recebido, o total em aberto nem o dativo disponível
    // (29/11: "não acha os valores corretos a receber, não mostra os atrasados").
    async aReceber(de, ate) {
      const { montarAReceber } = await import('./aReceberMontar');
      const { filtrarAReceber, kpisAReceber, dia } = await import('./aReceberFiltro');
      const todos = await montarAReceber();
      const noPeriodo = filtrarAReceber(todos, { de, ate });
      const kP = kpisAReceber(noPeriodo), kT = kpisAReceber(todos);
      const hoje = hojeSP();
      const linha = (r: any) => ({ cliente: r.cliente || '—', descricao: r.descricao || '', valor: Number(r.valor) || 0, seu: Number(r.seu ?? r.valor) || 0, vencimento: dia(r.vencimento) });
      const vencidos = todos.filter((r: any) => r.vencido && !r.recebido).map(linha)
        .map((r) => ({ ...r, dias_atraso: r.vencimento ? Math.round((Date.parse(hoje) - Date.parse(r.vencimento)) / 86400000) : null }))
        .sort((x, y) => y.valor - x.valor);
      // atrasados somados por cliente: "quem está devendo mais"
      const porCliente = new Map<string, number>();
      for (const v of vencidos) porCliente.set(v.cliente, (porCliente.get(v.cliente) || 0) + v.valor);
      const proximos = noPeriodo.filter((r: any) => !r.recebido && !r.vencido).map(linha).sort((x, y) => String(x.vencimento).localeCompare(String(y.vencimento)));
      return {
        // campos usados pelo interpretador antigo (reserva)
        aReceber: kP.a_receber, qtd: noPeriodo.filter((r: any) => !r.recebido).length, vencidoTotal: kT.vencido, vencidos, proximos,
        // números da tela A Receber
        periodo: { de, ate },
        no_periodo: { a_receber: kP.a_receber, ja_recebido: kP.recebido, programado: kP.programado, vencido: kP.vencido, seu_a_receber: kP.seu_a_receber, da_parceira_a_receber: kP.parceiro_a_receber },
        total_geral_em_aberto: { a_receber: kT.a_receber, seu: kT.seu_a_receber, da_parceira: kT.parceiro_a_receber },
        total_em_atraso: kT.vencido,
        dativo_disponivel_para_saque: kT.disponivel,
        atrasados_por_cliente: [...porCliente.entries()].map(([cliente, valor]) => ({ cliente, valor: Math.round(valor * 100) / 100 })).sort((x, y) => y.valor - x.valor),
      } as any;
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

/**
 * Uma chamada ao chat da OpenAI com ferramentas, no GPT Luna de esforço baixo
 * (openaiModelos.ts), caindo no modelo reserva se o principal for recusado.
 */
async function chatOpenAI(body: { messages: any[]; tools: any[] }) {
  const chave = chaveIa('OPENAI_API_KEY');
  if (!chave) throw new Error('sem_openai');
  const { tentativasPara } = await import('./openaiModelos');
  const { registrarUsoIa } = await import('./usoIa');
  const { sinalIa, lerJsonIa } = await import('./iaHttp');
  let ultimo = 'Erro OpenAI';
  for (const t of tentativasPara('baixo', process.env)) {
    // Com ferramentas, o chat da OpenAI só aceita reasoning_effort 'none' nesses modelos (sem ele,
    // o padrão também é recusado: "use /v1/responses or set reasoning_effort to 'none'"). É também
    // o modo mais rápido e barato, e basta para escolher as consultas.
    const req: Record<string, unknown> = { model: t.modelo, messages: body.messages, tools: body.tools, tool_choice: 'auto', reasoning_effort: 'none' };
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${chave}` },
      body: JSON.stringify(req), signal: sinalIa(25_000),
    });
    const d: any = await lerJsonIa(r);
    if (r.ok) { registrarUsoIa(t.uso); return d?.choices?.[0]?.message || {}; }
    ultimo = d?.error?.message || `HTTP ${r.status}`;
    if (![400, 403, 404].includes(r.status)) break; // limite ou servidor: não adianta outro modelo agora
  }
  throw new Error(ultimo);
}

/**
 * Responde uma pergunta em nome da pessoa logada. A IA entende e consulta o CRM
 * (assistenteVozIa.ts); se ela falhar ou estiver desligada (VOZ_IA=0), responde o
 * interpretador por palavras-chave.
 */
export async function perguntarAoCrm(pergunta: string, user: Usuario, contexto: { cliente_id?: number | null; caso_id?: number | null }, historico: Array<{ pergunta: string; fala: string }> = []) {
  const repo = repoPara(user);
  const t0 = Date.now();
  if (process.env.OPENAI_API_KEY && process.env.VOZ_IA !== '0' && String(pergunta || '').trim()) {
    try {
      const { criarAgenteVoz } = await import('./assistenteVozIa');
      const r = await criarAgenteVoz({ repo, hoje: hojeSP, chat: chatOpenAI })(pergunta, user, contexto, historico);
      console.log(`[voz] ia ok em ${Date.now() - t0} ms; consultas: ${r.ferramentas.join(', ') || 'nenhuma'}`);
      return r;
    } catch (e: any) {
      console.error(`[voz] ia falhou (${String(e?.message || e).slice(0, 120)}); usando o interpretador`);
    }
  }
  const perguntar = criarAssistenteVoz({ repo, hoje: hojeSP, classificarComIa });
  return perguntar(pergunta, user, contexto);
}
