import { createHash } from 'crypto';

/**
 * Leitura única (pedido da Jessica, 30/10/2026: "os documentos de todos os processos do
 * Valmiro são os mesmos, leia uma vez só"). O que a IA já leu fica guardado pelo
 * CONTEÚDO, não pelo documento: o mesmo PDF juntado em várias ações, ou a mesma pasta
 * de documentos do cliente, não volta para a IA. A memória entra por `CacheLeitura`
 * (documento_leituras no banco, em esteiraPecaMysql.ts).
 */

export interface CacheLeitura {
  buscar(ref: string): Promise<string | null>;
  guardar(ref: string, fonte: string, texto: string): Promise<void>;
}

const sha1 = (partes: Array<string | Buffer>) => {
  const h = createHash('sha1');
  for (const p of partes) h.update(p);
  return h.digest('hex');
};

/** Referência do conteúdo para a memória (cabe nos 60 caracteres de documento_leituras.ref). */
export function refDoConteudo(prefixo: string, ...conteudo: Array<string | Buffer>): string {
  return `${prefixo.slice(0, 18)}:${sha1(conteudo)}`;
}

// Leituras em curso por memória: o mesmo conteúdo pedido ao mesmo tempo (cópias do mesmo
// PDF na pasta, transcritas em paralelo) espera a mesma chamada da IA.
const emCurso = new WeakMap<CacheLeitura, Map<string, Promise<string | null>>>();

/** Lê pela IA só se esse conteúdo nunca foi lido. Leitura que falhou (null/vazia) não fica guardada. */
export async function lerUmaVez(cache: CacheLeitura, ref: string, fonte: string, ler: () => Promise<string | null>): Promise<string | null> {
  let doCache = emCurso.get(cache);
  if (!doCache) emCurso.set(cache, (doCache = new Map()));
  const jaLendo = doCache.get(ref);
  if (jaLendo) return jaLendo;
  const p = (async () => {
    const guardado = await cache.buscar(ref).catch(() => null);
    if (guardado) return guardado;
    const texto = await ler();
    if (texto && texto.trim()) await cache.guardar(ref, fonte, texto).catch(() => {});
    return texto;
  })();
  doCache.set(ref, p);
  try { return await p; } finally { doCache.delete(ref); }
}

/**
 * Roda `fn` em cada item com no máximo `limite` ao mesmo tempo e devolve na ordem dos itens.
 * Com `reserva`, o erro de um item vira o valor de reserva e os outros continuam.
 * (30/11/2026: a pasta da cliente tinha ~20 PDFs e a transcrição um por vez levava 17 min.)
 */
export async function emParalelo<T, R>(itens: T[], limite: number, fn: (item: T, i: number) => Promise<R>, reserva?: (e: unknown, item: T, i: number) => R): Promise<R[]> {
  const out = new Array<R>(itens.length);
  let proximo = 0;
  const trabalhador = async () => {
    while (proximo < itens.length) {
      const i = proximo++;
      try { out[i] = await fn(itens[i], i); } catch (e) {
        if (!reserva) throw e;
        out[i] = reserva(e, itens[i], i);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limite, itens.length)) }, trabalhador));
  return out;
}

/**
 * Chave da leitura dos documentos do cliente: muda só quando muda o conteúdo de algum
 * documento (nome e ordem não contam; o mesmo conteúdo repetido conta uma vez). Fontes
 * marcadas `muda` (conversa do WhatsApp, anotações) entram na leitura, mas mensagem
 * nova não obriga a IA a ler tudo de novo.
 */
/**
 * Versão do que a ficha guarda. Sobe quando o pedido de leitura muda: a ficha antiga não
 * serve mais e os documentos são lidos de novo. v2 (31/10/2026): rubrica de cada desconto
 * do HISCRE e os meses que o extrato cobre, para o Calculista (contabilista.ts). v3 (31/10/2026):
 * os extratos deixaram de ir cortados para a leitura (montarFontes).
 */
export const VERSAO_FICHA = 3;

export function chaveLeituraCliente(clientId: number, fontes: Array<{ texto: string; muda?: boolean }>): string {
  const textos = [...new Set(fontes.filter((f) => !f.muda).map((f) => String(f.texto || '').trim()).filter(Boolean))].sort();
  return `ficha${VERSAO_FICHA}:${clientId}:${sha1(textos.map((t) => `${t.length}:${t}`))}`;
}

/**
 * Quais ações do cliente entram na leitura única (11/12/2026). Tem de ser o MESMO conjunto
 * partindo de qualquer ação, senão a chave muda e o cliente é lido de novo pela IA. Antes,
 * as ações protocoladas ficavam de fora (menos a de partida): cada ação de um cliente com
 * várias já protocoladas via outro conjunto (40 documentos numa, 32 na outra) e pagava outra
 * leitura. Agora: todas as ações da mesma área que já entraram na produção, menos as recusadas.
 */
export function acoesDaLeituraUnica(
  casos: Array<{ id: number; legal_area: string | null; production_stage: string | null }>,
  principal: { id: number; legal_area: string | null },
): number[] {
  const ids = casos
    .filter((c) => c.id === principal.id || (
      (c.legal_area ?? null) === (principal.legal_area ?? null)
      && c.production_stage != null && c.production_stage !== 'recusado'))
    .map((c) => c.id);
  return [...new Set([principal.id, ...ids])].sort((a, b) => a - b);
}
