/**
 * Regras das consultas que o Claude faz ao CRM (extensão, 28/11/2026).
 * Só funções puras; o acesso ao banco fica em claudeConsultasMysql.ts.
 */
import { classificarPedidoClaude } from './acessoClaude';

/** Números de processo (20 dígitos, com ou sem máscara CNJ) e CPFs citados num texto. */
export function extrairPistas(texto: string): { processos: string[]; cpfs: string[] } {
  const t = String(texto || '');
  const processos = new Set<string>();
  for (const m of t.matchAll(/\b\d{7}-?\d{2}\.?\d{4}\.?\d\.?\d{2}\.?\d{4}\b/g)) {
    const d = m[0].replace(/\D/g, '');
    if (d.length === 20) processos.add(d);
  }
  const cpfs = new Set<string>();
  for (const m of t.matchAll(/(?<!\d)\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?!\d)/g)) {
    const d = m[0].replace(/\D/g, '');
    if (d.length === 11 && !/^(\d)\1{10}$/.test(d)) cpfs.add(d);
  }
  return { processos: [...processos], cpfs: [...cpfs] };
}

export type Certeza = 'certo' | 'duvida' | 'nenhum';

/**
 * Processo encontrado pelo número: certo. Pelo nome/CPF: certo se só um caso
 * bate, dúvida se vários. O Claude age sozinho só no "certo"; na dúvida, pergunta.
 */
export function grauDeCerteza(n: { porProcesso: number; porNome: number }): Certeza {
  if (n.porProcesso === 1) return 'certo';
  if (n.porProcesso > 1) return 'duvida';
  if (n.porNome === 1) return 'certo';
  if (n.porNome > 1) return 'duvida';
  return 'nenhum';
}

export interface GrupoRotas { grupo: string; acesso: string; rotas?: { metodo: string; caminho: string; trava: string }[] }

/**
 * Mapa da API para o Claude (30/11/2026). Sem grupo: só o índice dos grupos
 * (curto). Com grupo ("cases" ou "/api/cases"): as rotas dele e a trava de
 * cada uma ("livre", "confirmar" ou "bloqueado", de acessoClaude.ts).
 */
export function filtrarMapaRotas(md: string, grupo: string, classificar = classificarPedidoClaude): { grupos: GrupoRotas[] } {
  const alvo = String(grupo || '').trim().toLowerCase().replace(/^\/?(api\/)?/, '').replace(/\/+$/, '');
  const grupos: GrupoRotas[] = [];
  let atual: GrupoRotas | null = null;
  for (const linha of String(md || '').split(/\r?\n/)) {
    const g = /^## `\/api\/([^`]+)` · ([^·]+)/.exec(linha);
    if (g) {
      atual = { grupo: g[1], acesso: g[2].trim() };
      grupos.push(atual);
      continue;
    }
    const r = /^\| (GET|POST|PUT|PATCH|DELETE) \| `([^`]+)` \|/.exec(linha);
    if (r && atual && alvo && atual.grupo === alvo) {
      (atual.rotas ||= []).push({ metodo: r[1], caminho: r[2], trava: classificar(r[1], r[2]).tipo });
    }
  }
  return { grupos: alvo ? grupos.filter((x) => x.grupo === alvo) : grupos };
}
