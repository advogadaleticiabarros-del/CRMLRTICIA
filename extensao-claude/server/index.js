#!/usr/bin/env node
/**
 * Extensão do CRM jurídico para o Claude (servidor MCP local, stdio).
 * Serve ao Claude Desktop (arquivo .mcpb) e ao Claude Code (claude mcp add).
 * Lê o endereço do CRM e a chave da pessoa das variáveis CRM_URL e CRM_CHAVE.
 */
import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { criarCrm } from './crm.js';
import { FERRAMENTAS } from './ferramentas.js';
import { INSTRUCOES } from './instrucoes.js';

const crm = criarCrm({ url: process.env.CRM_URL, chave: process.env.CRM_CHAVE });
const { version: VERSAO } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const server = new McpServer({ name: 'crm-juridico', version: VERSAO }, { instructions: INSTRUCOES });

function campo(p) {
  if (p.tipo === 'number') return z.number().int().positive();
  if (p.tipo === 'boolean') return z.boolean();
  if (p.tipo === 'enum') return z.enum(p.valores);
  if (p.tipo === 'object') return z.record(z.any());
  return z.string().max(4000);
}

function esquema(parametros) {
  const forma = {};
  for (const [nome, p] of Object.entries(parametros)) {
    const c = campo(p).describe(p.descricao);
    forma[nome] = p.opcional ? c.optional() : c;
  }
  return forma;
}

for (const f of FERRAMENTAS) {
  server.registerTool(
    f.nome,
    {
      title: f.titulo,
      description: f.descricao,
      inputSchema: esquema(f.parametros),
      annotations: { readOnlyHint: f.somenteLeitura, destructiveHint: !f.somenteLeitura, openWorldHint: false },
    },
    async (args) => {
      try {
        const r = await f.executar(crm.comFerramenta(f.nome), args || {});
        return { content: [{ type: 'text', text: JSON.stringify(r, null, 2) }] };
      } catch (e) {
        return { isError: true, content: [{ type: 'text', text: String(e && e.message ? e.message : e) }] };
      }
    },
  );
}

await server.connect(new StdioServerTransport());
