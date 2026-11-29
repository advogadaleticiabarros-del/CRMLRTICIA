/**
 * Assistente de voz com IA no entendimento (29/11/2026). A Jessica: "o entendimento está
 * péssimo". O interpretador por palavras-chave (assistenteVoz.ts) só acerta frases no
 * padrão. Agora a IA entende a pergunta do jeito que ela foi falada, escolhe as consultas
 * do CRM (só leitura) e escreve a resposta com os dados que voltaram. Nada é inventado:
 * a IA só fala o que as consultas devolveram.
 *
 * Custo: GPT Luna com esforço baixo, cerca de 2 a 4 mil tokens por pergunta (fração de
 * centavo). Se a IA falhar ou não houver chave, o interpretador antigo responde.
 *
 * Puro: o envio à OpenAI e o banco entram por dependência. Testado em
 * tests/assistenteVozIa.test.mjs.
 */
import { encontrarClientes } from './assistenteBusca';
import type { ReposVoz, Usuario, ContextoVoz, RespostaVoz } from './assistenteVoz';

export interface TurnoVoz { pergunta: string; fala: string }

type Ferramenta = { type: 'function'; function: { name: string; description: string; parameters: Record<string, unknown> } };

const PERIODO = {
  type: 'object',
  properties: { de: { type: 'string', description: 'AAAA-MM-DD' }, ate: { type: 'string', description: 'AAAA-MM-DD' } },
  required: ['de', 'ate'],
};

const TODAS: Array<Ferramenta & { soAdmin?: boolean }> = [
  { type: 'function', function: { name: 'agenda', description: 'Compromissos, audiências, reuniões, prazos e tarefas do escritório num período.', parameters: PERIODO } },
  { type: 'function', function: { name: 'prazos', description: 'Prazos processuais pendentes que vencem no período (para atrasados, use um "de" no passado).', parameters: PERIODO } },
  { type: 'function', function: { name: 'buscar_cliente', description: 'Acha clientes pelo nome (tolera erro de fala). Devolve id e nome. Use antes das consultas de um cliente.', parameters: { type: 'object', properties: { nome: { type: 'string' } }, required: ['nome'] } } },
  { type: 'function', function: { name: 'processo_por_numero', description: 'Acha processo, caso e cliente pelo número do processo (pode ser parcial, só dígitos).', parameters: { type: 'object', properties: { numero: { type: 'string' } }, required: ['numero'] } } },
  { type: 'function', function: { name: 'casos_do_cliente', description: 'Casos ativos de um cliente, com processos e quantidade de prazos.', parameters: { type: 'object', properties: { cliente_id: { type: 'integer' } }, required: ['cliente_id'] } } },
  { type: 'function', function: { name: 'resumo_do_caso', description: 'Resumo de um caso: fase, etapa, processos, prazos abertos e últimas movimentações.', parameters: { type: 'object', properties: { caso_id: { type: 'integer' } }, required: ['caso_id'] } } },
  { type: 'function', function: { name: 'andamentos', description: 'Últimas movimentações dos processos de um cliente (ou de um nº de processo).', parameters: { type: 'object', properties: { cliente_id: { type: 'integer' }, numero: { type: 'string' } } } } },
  { type: 'function', function: { name: 'numeros_do_escritorio', description: 'Totais: clientes, casos ativos, prazos pendentes e atrasados, intimações a confirmar, audiências em 7 dias.', parameters: { type: 'object', properties: {} } } },
  { type: 'function', function: { name: 'intimacoes_a_confirmar', description: 'Intimações detectadas que esperam confirmação da equipe.', parameters: { type: 'object', properties: {} } } },
  { type: 'function', function: { name: 'a_receber', description: 'Financeiro, os mesmos números da tela A Receber: no período, quanto há a receber, quanto já foi recebido e o vencido; o total em aberto de todos os meses; o total em atraso e os atrasados por cliente (com dias de atraso); o dativo disponível para saque. Para "a receber" sem período, use o mês atual.', parameters: PERIODO }, soAdmin: true },
  { type: 'function', function: { name: 'contas_a_pagar', description: 'Financeiro: contas a pagar do escritório no período (e as vencidas).', parameters: PERIODO }, soAdmin: true },
];

/** Ferramentas que a pessoa pode usar: financeiro só para admin. */
export function ferramentasPara(role: string): Ferramenta[] {
  return TODAS.filter((f) => !f.soAdmin || role === 'admin').map(({ type, function: fn }) => ({ type, function: fn }));
}

const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

export function promptSistema(user: Usuario, hoje: string, ctx: ContextoVoz, nomeCliente: string | null): string {
  const dia = DIAS[new Date(`${hoje}T12:00:00Z`).getUTCDay()];
  return [
    'Você é a Ravena, a assistente de voz do CRM do escritório da Dra. Letícia Barros (advocacia trabalhista, previdenciária, família e consumidor, em Vitória/ES).',
    `Hoje é ${dia}, ${hoje}. Quem pergunta: ${user.name || 'equipe'} (${user.role}).`,
    nomeCliente ? `Na conversa, o último cliente citado foi ${nomeCliente} (cliente_id ${ctx.cliente_id}${ctx.caso_id ? `, caso_id ${ctx.caso_id}` : ''}). "Ele", "ela", "dele", "dela", "esse caso" se referem a ele.` : '',
    'Regras:',
    '- Entenda a pergunta do jeito que foi falada (pode ter erro de transcrição) e use as ferramentas para buscar no CRM. Nunca invente dado: fale só o que as ferramentas devolveram.',
    '- Para perguntas sobre um cliente, chame buscar_cliente primeiro. Se vierem várias pessoas parecidas, pergunte de quem se fala, citando os nomes.',
    '- Pergunta ampla ("financeiro", "como está o mês", "o que tem de importante"): consulte tudo o que se aplica e resuma. No financeiro, chame a_receber e contas_a_pagar do mês atual. Não pergunte de volta o que dá para buscar; só pergunte quando não der para saber de qual cliente se fala.',
    '- Use as ferramentas pelo mecanismo de ferramentas; nunca escreva o nome de uma ferramenta ou os argumentos dela no texto.',
    '- No financeiro, sempre diga também o que está em atraso (total e os maiores devedores), além do que há a receber e do que já entrou no período.',
    '- Converta "amanhã", "semana que vem", "sexta", "este mês" em datas AAAA-MM-DD. "Esta semana" vai de hoje até domingo; no sábado e no domingo, até o domingo seguinte.',
    '- Se a pergunta não for sobre o CRM, responda em uma frase que você consulta agenda, prazos, casos, andamentos, intimações e financeiro.',
    '- Responda em português do Brasil, falado e natural, como uma secretária experiente: de 1 a 4 frases curtas, sem markdown, sem asteriscos, sem listas com símbolos.',
    '- Não leia número de processo nem CPF em voz; diga o nome do cliente e o assunto. Datas por extenso ("terça, dia 2"). Valores em reais ("1.234 reais").',
    '- Responda SOMENTE com JSON: {"fala": "o que será dito", "detalhes": ["até 10 linhas curtas para a tela, com datas dd/mm e nomes"], "casos": [ids dos casos citados]}.',
  ].filter(Boolean).join('\n');
}

/** Corta listas e textos longos antes de devolver à IA (menos tokens, menos custo). */
export function compactar(v: unknown, max = 6000): string {
  const corta = (x: any, prof = 0): any => {
    if (Array.isArray(x)) return x.slice(0, 25).map((y) => corta(y, prof + 1));
    if (x && typeof x === 'object') { const o: any = {}; for (const [k, y] of Object.entries(x)) o[k] = corta(y, prof + 1); return o; }
    if (typeof x === 'string' && x.length > 300) return `${x.slice(0, 300)}…`;
    return x;
  };
  const s = JSON.stringify(corta(v));
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

export interface DepsAgenteVoz {
  repo: ReposVoz;
  hoje: () => string;
  /** Uma chamada ao chat da OpenAI (com tools). Devolve a mensagem do assistente ou lança erro. */
  chat: (body: { messages: any[]; tools: Ferramenta[] }) => Promise<{ content?: string | null; tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }> }>;
}

const dataOk = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function criarAgenteVoz(deps: DepsAgenteVoz) {
  const r = deps.repo;

  return async function perguntar(pergunta: string, user: Usuario, ctx: ContextoVoz = {}, historico: TurnoVoz[] = []): Promise<RespostaVoz & { ferramentas: string[] }> {
    const hoje = deps.hoje();
    const permitidas = new Set(ferramentasPara(user.role).map((f) => f.function.name));
    const usadas: string[] = [];
    const rotulos = new Map<number, string>();
    const novoCtx: ContextoVoz = { ...ctx };
    let nomeCtx: string | null = null;
    if (ctx.cliente_id) nomeCtx = (await r.clientes()).find((c) => c.id === ctx.cliente_id)?.name || null;

    async function executar(nome: string, args: any): Promise<unknown> {
      if (!permitidas.has(nome)) return { erro: 'consulta não permitida para este usuário' };
      usadas.push(nome);
      const periodo = () => (dataOk(args?.de) && dataOk(args?.ate) ? [args.de, args.ate] as const : [hoje, hoje] as const);
      switch (nome) {
        case 'agenda': return r.agenda(...periodo());
        case 'prazos': return r.prazos(...periodo());
        case 'buscar_cliente': {
          const achou = encontrarClientes(String(args?.nome || ''), await r.clientes());
          const lista = achou.unico ? [achou.unico] : achou.opcoes;
          if (lista.length === 1) { novoCtx.cliente_id = lista[0].id; novoCtx.caso_id = null; }
          return { encontrados: lista.map((c) => ({ cliente_id: c.id, nome: c.name })), certeza: achou.unico ? 'um só' : lista.length ? 'vários parecidos' : 'nenhum' };
        }
        case 'processo_por_numero': {
          const ps = await r.processosPorNumero(String(args?.numero || '').replace(/\D/g, ''));
          if (ps.length === 1 && ps[0].client_id) { novoCtx.cliente_id = ps[0].client_id; novoCtx.caso_id = ps[0].case_id; }
          return ps.map((p) => ({ cliente_id: p.client_id, caso_id: p.case_id, cliente: p.cliente }));
        }
        case 'casos_do_cliente': {
          const casos = await r.casosDoCliente(Number(args?.cliente_id));
          novoCtx.cliente_id = Number(args?.cliente_id) || novoCtx.cliente_id;
          for (const c of casos) rotulos.set(c.caso_id, c.titulo);
          if (casos.length === 1) novoCtx.caso_id = casos[0].caso_id;
          return casos.map((c) => ({ caso_id: c.caso_id, titulo: c.titulo, area: c.area, etapa: c.etapa, situacao: c.situacao, prazos_abertos: c.prazos_abertos, qtd_processos: c.processos.length }));
        }
        case 'resumo_do_caso': {
          const s = await r.resumoCaso(Number(args?.caso_id));
          if (s) { rotulos.set(s.caso_id, s.titulo); novoCtx.caso_id = s.caso_id; }
          return s ? { ...s, processos: (s.processos || []).map((p: any) => ({ juizo: p.juizo, classe: p.classe, fase: p.fase, ultima_movimentacao: p.ultima_movimentacao })) } : { erro: 'caso não encontrado' };
        }
        case 'andamentos': {
          const cid = Number(args?.cliente_id) || null;
          const ands = await r.andamento(cid, cid ? null : String(args?.numero || '').replace(/\D/g, '') || null);
          return ands.map((a) => ({ cliente: a.cliente, movimentos: a.movimentos }));
        }
        case 'numeros_do_escritorio': return r.numeros();
        case 'intimacoes_a_confirmar': { const i = await r.intimacoes(); return { total: i.total, ultimas: i.itens.slice(0, 10).map((x) => ({ data: x.data, cliente: x.cliente, resumo: x.resumo })) }; }
        case 'a_receber': return r.aReceber(...periodo());
        case 'contas_a_pagar': return r.contasAPagar(...periodo());
        default: return { erro: 'consulta desconhecida' };
      }
    }

    const messages: any[] = [{ role: 'system', content: promptSistema(user, hoje, ctx, nomeCtx) }];
    for (const t of historico.slice(-4)) {
      messages.push({ role: 'user', content: String(t.pergunta || '').slice(0, 300) });
      messages.push({ role: 'assistant', content: String(t.fala || '').slice(0, 500) });
    }
    messages.push({ role: 'user', content: String(pergunta).slice(0, 500) });
    const tools = ferramentasPara(user.role);

    for (let rodada = 0; rodada < 5; rodada++) {
      const msg = await deps.chat({ messages, tools });
      // Às vezes o modelo escreve a consulta como texto ("functions.areceber{...}") em vez de chamar a
      // ferramenta (print da Jessica, 29/11). Nesse caso, as chamadas são lidas do texto e executadas.
      if ((!msg.tool_calls || !msg.tool_calls.length) && /functions\.\w+/.test(String(msg.content || ''))) {
        const vazadas = chamadasVazadas(String(msg.content || ''));
        if (vazadas.length) { msg.tool_calls = vazadas; msg.content = null; }
      }
      if (msg.tool_calls && msg.tool_calls.length) {
        messages.push({ role: 'assistant', content: msg.content || null, tool_calls: msg.tool_calls.map((tc) => ({ id: tc.id, type: 'function', function: tc.function })) });
        for (const tc of msg.tool_calls.slice(0, 6)) {
          let args: any = {};
          try { args = JSON.parse(tc.function.arguments || '{}'); } catch { args = {}; }
          let saida: unknown;
          try { saida = await executar(tc.function.name, args); } catch (e: any) { saida = { erro: 'falha na consulta' }; void e; }
          messages.push({ role: 'tool', tool_call_id: tc.id, content: compactar(saida) });
        }
        continue;
      }
      return montarResposta(String(msg.content || ''), usadas, rotulos, novoCtx);
    }
    throw new Error('A IA não concluiu a resposta');
  };
}

/** Lê o JSON final da IA; se vier texto solto, ele mesmo vira a fala. */
export function montarResposta(texto: string, usadas: string[], rotulos: Map<number, string>, ctx: ContextoVoz): RespostaVoz & { ferramentas: string[] } {
  const j: any = objetoComFala(texto);
  const limpar = (s: string) => String(s || '').replace(/[*#_`]/g, '').replace(/\s+/g, ' ').trim();
  // Sem o JSON, aproveita o texto solto, tirando qualquer resto técnico (chaves, functions.x).
  const solto = limpar(String(texto || '').replace(/\S*functions\.\w+/g, ' ').replace(/\{[^{}]*\}/g, ' ').replace(/[^\p{L}\p{N}\s.,;:!?()%$ºª/-]/gu, ' '));
  let fala = limpar(j?.fala ?? solto);
  if (!fala || /[{}]|functions\.|"\w+"\s*:/.test(fala) || fala.length < 3) fala = 'Não consegui montar a resposta. Pode perguntar de novo?';
  const detalhes = Array.isArray(j?.detalhes) ? j.detalhes.map((d: unknown) => limpar(String(d))).filter(Boolean).slice(0, 12) : [];
  const ids: number[] = Array.isArray(j?.casos) ? j.casos.map(Number).filter((n: number) => Number.isInteger(n) && n > 0) : [];
  const links = [...new Set(ids)].filter((id) => rotulos.has(id)).slice(0, 4).map((id) => ({ tipo: 'caso' as const, id, rotulo: rotulos.get(id)! }));
  const ASSUNTO: Record<string, RespostaVoz['assunto']> = {
    agenda: 'agenda', prazos: 'prazos', andamentos: 'andamento', numeros_do_escritorio: 'numeros', intimacoes_a_confirmar: 'intimacoes',
    a_receber: 'a_receber', contas_a_pagar: 'contas_pagar', buscar_cliente: 'caso', casos_do_cliente: 'caso', resumo_do_caso: 'caso', processo_por_numero: 'caso',
  };
  const assunto = usadas.length ? (ASSUNTO[usadas[usadas.length - 1]] || 'caso') : 'desconhecido';
  return { fala, detalhes, links, contexto: ctx, entendeu: 'ia', assunto, ferramentas: usadas };
}

/** Acha o objeto JSON que tem "fala" (pode vir depois de lixo com outras chaves). */
export function objetoComFala(texto: string): any {
  const t = String(texto || '');
  let i = t.indexOf('{"fala"');
  if (i < 0) i = t.search(/\{\s*"fala"/);
  if (i < 0) return null;
  let prof = 0, dentroStr = false, esc = false;
  for (let k = i; k < t.length; k++) {
    const c = t[k];
    if (dentroStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') dentroStr = false; continue; }
    if (c === '"') dentroStr = true;
    else if (c === '{') prof++;
    else if (c === '}') { prof--; if (prof === 0) { try { return JSON.parse(t.slice(i, k + 1)); } catch { return null; } } }
  }
  return null;
}

/** Lê do texto as consultas que o modelo escreveu em vez de chamar ("functions.areceber{...}"). */
export function chamadasVazadas(texto: string): Array<{ id: string; function: { name: string; arguments: string } }> {
  const normal = (n: string) => n.toLowerCase().replace(/[^a-z]/g, '');
  const porNome = new Map(TODAS.map((f) => [normal(f.function.name), f.function.name]));
  const out: Array<{ id: string; function: { name: string; arguments: string } }> = [];
  const re = /functions\.([A-Za-z_]+)\s*(\{[^{}]*\})?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto)) && out.length < 6) {
    const nome = porNome.get(normal(m[1]));
    if (!nome) continue;
    let args = '{}';
    if (m[2]) { try { JSON.parse(m[2]); args = m[2]; } catch { args = '{}'; } }
    out.push({ id: `vazada_${out.length}`, function: { name: nome, arguments: args } });
  }
  return out;
}
