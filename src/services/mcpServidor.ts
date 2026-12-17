/**
 * Servidor MCP do CRM (conector do Claude por login, 30/11/2026).
 *
 * Fala o protocolo MCP (JSON-RPC 2.0) no transporte "Streamable HTTP" sem
 * sessão: cada POST em /mcp traz uma mensagem e recebe a resposta em JSON.
 * As ferramentas são as MESMAS da extensão (extensao-claude/server/
 * ferramentas.js): quem chama o CRM é o objeto `crm`, que fala com a própria
 * API usando o token da pessoa, então a trava (acessoClaude.ts) vale igual.
 */

export interface ParametroFerramenta { tipo: string; descricao: string; opcional?: boolean; valores?: string[]; max?: number }
export interface FerramentaMcp {
  nome: string; titulo: string; descricao: string;
  parametros: Record<string, ParametroFerramenta>;
  somenteLeitura: boolean;
  executar: (crm: any, args: Record<string, unknown>) => Promise<unknown> | unknown;
}

export const VERSOES_PROTOCOLO = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

interface MensagemRpc { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: any }

function esquemaJson(parametros: Record<string, ParametroFerramenta>) {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const [nome, p] of Object.entries(parametros)) {
    let s: Record<string, unknown>;
    if (p.tipo === 'number') s = { type: 'integer', minimum: 1 };
    else if (p.tipo === 'boolean') s = { type: 'boolean' };
    else if (p.tipo === 'enum') s = { type: 'string', enum: p.valores || [] };
    else if (p.tipo === 'object') s = { type: 'object', additionalProperties: true };
    else s = { type: 'string', maxLength: p.max || 4000 };
    properties[nome] = { ...s, description: p.descricao };
    if (!p.opcional) required.push(nome);
  }
  return { type: 'object', properties, required, additionalProperties: false };
}

/** Confere os argumentos pelo mesmo contrato do esquema. Devolve a mensagem do problema, ou null. */
function problemaNosArgumentos(f: FerramentaMcp, args: Record<string, unknown>): string | null {
  for (const nome of Object.keys(args)) if (!f.parametros[nome]) return `Parâmetro desconhecido: ${nome}.`;
  for (const [nome, p] of Object.entries(f.parametros)) {
    const v = args[nome];
    if (v === undefined || v === null) { if (!p.opcional) return `Falta o parâmetro ${nome}.`; continue; }
    const ok = p.tipo === 'number' ? Number.isInteger(v) && (v as number) > 0
      : p.tipo === 'boolean' ? typeof v === 'boolean'
        : p.tipo === 'enum' ? (p.valores || []).includes(v as string)
          : p.tipo === 'object' ? typeof v === 'object' && !Array.isArray(v)
            : typeof v === 'string' && v.length <= (p.max || 4000);
    if (!ok) return `Valor inválido em ${nome}.`;
  }
  return null;
}

export function criarServidorMcp(o: { nome: string; versao: string; instrucoes: string; ferramentas: FerramentaMcp[] }) {
  const porNome = new Map(o.ferramentas.map((f) => [f.nome, f]));
  const lista = o.ferramentas.map((f) => ({
    name: f.nome, title: f.titulo, description: f.descricao, inputSchema: esquemaJson(f.parametros),
    annotations: { title: f.titulo, readOnlyHint: f.somenteLeitura, destructiveHint: !f.somenteLeitura, openWorldHint: false },
  }));

  const erro = (id: unknown, code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
  const ok = (id: unknown, result: unknown) => ({ jsonrpc: '2.0', id, result });

  return {
    /**
     * Trata uma mensagem. Devolve a resposta, ou null para notificação
     * (o HTTP responde 202 sem corpo).
     */
    async tratar(m: MensagemRpc, crm: unknown): Promise<object | null> {
      if (!m || typeof m !== 'object' || Array.isArray(m) || m.jsonrpc !== '2.0' || typeof m.method !== 'string') {
        return erro(m && (m as MensagemRpc).id, -32600, 'Pedido JSON-RPC inválido.');
      }
      const notificacao = !('id' in m) || m.id === undefined;
      if (notificacao) return null;
      const { id, method } = m;
      const params = m.params && typeof m.params === 'object' ? m.params : {};

      if (method === 'initialize') {
        const pedida = String(params.protocolVersion || '');
        return ok(id, {
          protocolVersion: VERSOES_PROTOCOLO.includes(pedida) ? pedida : VERSOES_PROTOCOLO[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: o.nome, title: 'CRM jurídico', version: o.versao },
          instructions: o.instrucoes,
        });
      }
      if (method === 'ping') return ok(id, {});
      if (method === 'tools/list') return ok(id, { tools: lista });
      if (method === 'tools/call') {
        const f = porNome.get(String(params.name || ''));
        if (!f) return erro(id, -32602, `Ferramenta desconhecida: ${String(params.name || '')}.`);
        const args = params.arguments && typeof params.arguments === 'object' && !Array.isArray(params.arguments) ? params.arguments : {};
        const problema = problemaNosArgumentos(f, args);
        if (problema) return ok(id, { isError: true, content: [{ type: 'text', text: problema }] });
        try {
          // Cada pedido leva o nome da ferramenta: o painel mede o tempo de resposta de cada uma.
          const c: any = crm;
          const r = await f.executar(typeof c?.comFerramenta === 'function' ? c.comFerramenta(f.nome) : crm, args);
          return ok(id, { content: [{ type: 'text', text: JSON.stringify(r ?? null, null, 2) }] });
        } catch (e: any) {
          return ok(id, { isError: true, content: [{ type: 'text', text: String(e && e.message ? e.message : e) }] });
        }
      }
      return erro(id, -32601, `Método não suportado: ${method}.`);
    },
  };
}
