/**
 * Cofre de respostas da assistente (22/12/2026, pedido da Jessica: "a cada resposta é
 * preciso guardar num cofre com um índice, caso chegue outro cliente perguntando a mesma
 * coisa").
 *
 * Dúvida jurídica geral → procura no cofre → se não houver, pesquisa só em sites oficiais
 * (lei e tribunais) → guarda com a fonte. A mesma dúvida não paga pesquisa duas vezes.
 * O cofre guarda a pergunta GERAL: nada de nome, telefone ou caso.
 *
 * Regras puras e fluxo com dependências injetadas; banco e IA em cofreRespostasServico.ts.
 */
import { mascararDadosPessoais } from './tomDeVoz';

export type SituacaoCofre = 'nova' | 'conferida' | 'bloqueada';
export interface Fonte { titulo: string; url: string }
export interface ItemCofre {
  id: number; pergunta: string; area: string; tema: string; resposta: string; fontes: Fonte[];
  situacao: SituacaoCofre; pesquisadaEm: Date; vetor: number[] | null;
}
export interface Duvida { pergunta: string; area: string; tema: string }

export const AREAS_COFRE = ['trabalhista', 'gestante', 'previdenciario', 'familia', 'consumidor', 'civel', 'outro'];
export const DOMINIOS_OFICIAIS = ['planalto.gov.br', 'gov.br', 'jus.br', 'leg.br'];
/** A lei muda: depois disso a resposta é pesquisada de novo (a conferida pela Dra. também). */
export const VALIDADE_DIAS = 180;
export const MAX_PESQUISAS_DIA = 40;

export function fonteOficial(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && DOMINIOS_OFICIAIS.some((d) => u.hostname === d || u.hostname.endsWith(`.${d}`));
  } catch { return false; }
}

/** Só entra no cofre pergunta geral. Com dado pessoal ou curta demais, não guarda nem pesquisa. */
export function lerDuvida(pergunta: unknown, area: unknown, tema: unknown): Duvida | null {
  const p = String(pergunta || '').replace(/\s+/g, ' ').trim();
  if (p.length < 12 || p.length > 400 || p === 'null') return null;
  if (mascararDadosPessoais(p) !== p) return null;
  const a = String(area || '').toLowerCase();
  const t = String(tema || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  return { pergunta: p, area: AREAS_COFRE.includes(a) ? a : 'outro', tema: t && t !== 'null' ? t[0].toUpperCase() + t.slice(1) : 'Geral' };
}

const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function semelhanca(a: number[] | null, b: number[] | null): number {
  if (!a?.length || !b?.length || a.length !== b.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** Pergunta igual: usa direto. Parecidas: candidatas, e a IA diz se é mesmo a mesma dúvida. */
export function procurar(pergunta: string, vetor: number[] | null, itens: ItemCofre[]): { igual: ItemCofre | null; parecidas: ItemCofre[] } {
  const alvo = normalizar(pergunta);
  const igual = itens.find((i) => normalizar(i.pergunta) === alvo) || null;
  if (igual) return { igual, parecidas: [] };
  const parecidas = itens.map((i) => ({ i, s: semelhanca(vetor, i.vetor) })).filter((x) => x.s >= 0.55)
    .sort((a, b) => b.s - a.s).slice(0, 5).map((x) => x.i);
  return { igual: null, parecidas };
}

export function promptMesmaDuvida(pergunta: string, candidatas: ItemCofre[]): string {
  return `Dúvida nova: "${pergunta}"
Dúvidas já respondidas:
${candidatas.map((c) => `${c.id}: ${c.pergunta}`).join('\n')}
Alguma já respondida é a MESMA dúvida, de modo que a mesma resposta serve por inteiro? Assunto parecido com situação diferente (outro tipo de demissão, outro benefício, outro prazo) NÃO é a mesma.
Responda SOMENTE com JSON: {"id": número ou null}`;
}

export function lerMesmaDuvida(texto: string, candidatas: ItemCofre[]): ItemCofre | null {
  const m = String(texto || '').match(/"id"\s*:\s*(\d+)/);
  return (m && candidatas.find((c) => c.id === Number(m[1]))) || null;
}

export function promptPesquisa(d: Duvida): string {
  return `Pesquise em fontes oficiais brasileiras (lei, tribunais, órgãos do governo) e responda a dúvida geral abaixo, com a regra em vigor hoje.
DÚVIDA (${d.area}): ${d.pergunta}

Regras:
- De 3 a 6 frases curtas, em português simples, sem juridiquês e sem formatação.
- Fale em geral ("quem é demitido sem justa causa..."), nunca sobre um caso.
- Confira também as súmulas e teses dos tribunais superiores (TST, STJ, STF, TNU): se elas mudam a leitura da lei, valem elas.
- Diga a lei ou súmula que sustenta a resposta.
- Diga a principal exceção só se for pacífica. Ponto em que os tribunais divergem fica de fora.
- Se as fontes não respondem com segurança, escreva só: SEM_RESPOSTA`;
}

/** Lê a resposta da pesquisa. Sem citação de site oficial, não serve. */
export function lerPesquisa(dados: any): { resposta: string; fontes: Fonte[] } | null {
  const partes = (dados?.output || []).filter((o: any) => o?.type === 'message').flatMap((o: any) => o.content || []).filter((c: any) => c?.type === 'output_text');
  const fontes: Fonte[] = [];
  let texto = '';
  for (const p of partes) {
    let t = String(p.text || '');
    for (const a of p.annotations || []) {
      if (a?.type !== 'url_citation' || !fonteOficial(a.url)) continue;
      const url = String(a.url).replace(/[?&]utm_source=openai/, '');
      if (!fontes.some((f) => f.url === url)) fontes.push({ titulo: String(a.title || new URL(url).hostname).slice(0, 160), url });
    }
    // O link vai no campo de fontes; no texto ao cliente ele só atrapalha.
    t = t.replace(/\s*\(?\[[^\]]*\]\([^)]*\)\)?/g, '').replace(/\*\*/g, '').replace(/https?:\/\/\S+/g, '');
    texto += t;
  }
  texto = texto.replace(/[ \t]+/g, ' ').replace(/ ([.,;])/g, '$1').trim();
  if (!texto || /SEM_RESPOSTA/.test(texto) || !fontes.length) return null;
  return { resposta: texto.slice(0, 2000), fontes: fontes.slice(0, 5) };
}

export const vencida = (pesquisadaEm: Date, agora: Date) => agora.getTime() - pesquisadaEm.getTime() > VALIDADE_DIAS * 86_400_000;

export interface DepsCofre {
  agora(): Date;
  itens(): Promise<ItemCofre[]>;
  vetor(texto: string): Promise<number[] | null>;
  mesmaDuvida(prompt: string): Promise<string>;
  pesquisar(prompt: string): Promise<any>;
  pesquisasHoje(): Promise<number>;
  guardar(d: Duvida, r: { resposta: string; fontes: Fonte[] }, vetor: number[] | null): Promise<ItemCofre>;
  atualizar(id: number, r: { resposta: string; fontes: Fonte[] }): Promise<void>;
}
export type ResultadoCofre =
  | { achou: true; item: ItemCofre; reaproveitou: boolean }
  | { achou: false; motivo: string };

export async function responderDuvida(d: Duvida, deps: DepsCofre): Promise<ResultadoCofre> {
  const itens = await deps.itens();
  const vetor = await deps.vetor(d.pergunta);
  const { igual, parecidas } = procurar(d.pergunta, vetor, itens);
  const item = igual || (parecidas.length ? lerMesmaDuvida(await deps.mesmaDuvida(promptMesmaDuvida(d.pergunta, parecidas)), parecidas) : null);
  if (item?.situacao === 'bloqueada') return { achou: false, motivo: 'a Dra. pediu para não responder essa dúvida' };
  if (item && !vencida(item.pesquisadaEm, deps.agora())) return { achou: true, item, reaproveitou: true };
  if (await deps.pesquisasHoje() >= MAX_PESQUISAS_DIA) return { achou: false, motivo: 'limite de pesquisas do dia' };
  const r = lerPesquisa(await deps.pesquisar(promptPesquisa(d)));
  if (!r) return { achou: false, motivo: 'não achei resposta em fonte oficial' };
  if (item) {
    await deps.atualizar(item.id, r);
    return { achou: true, item: { ...item, ...r, situacao: 'nova' }, reaproveitou: false };
  }
  return { achou: true, item: await deps.guardar(d, r, vetor), reaproveitou: false };
}

/** O que a assistente pode dizer sobre a dúvida, e como. */
export function instrucaoConhecimento(i: Pick<ItemCofre, 'pergunta' | 'resposta'>): string {
  return `RESPOSTA CONFERIDA EM FONTE OFICIAL PARA A DÚVIDA "${i.pergunta}":
${i.resposta}

Responda a dúvida com base SÓ nesse texto, em até 5 frases curtas, no tom da Dra.:
- Explique a regra em geral ("quem é demitido sem justa causa recebe..."). Nunca diga que a pessoa tem direito, nem que o caso dela se encaixa.
- Não acrescente prazo, valor, percentual ou lei que não esteja no texto.
- Não mande link.
- Feche dizendo que a Dra. Letícia precisa ver o caso para dizer como fica a situação dela, com no máximo uma pergunta.
- Com essa resposta, "encaminhar" é null, a não ser que a pessoa peça análise do caso, tenha prazo correndo ou situação urgente.`;
}

/** Todo número com % ou R$ da mensagem está na resposta do cofre? (nada de número inventado) */
export function numerosVieramDoCofre(mensagem: string, cofre: string): boolean {
  const nums = (t: string) => [...String(t).matchAll(/R\$\s*[\d.,]*\d|\d+(?:[.,]\d+)?\s*%/g)].map((m) => m[0].replace(/\s/g, ''));
  const permitidos = new Set(nums(cofre));
  return nums(mensagem).every((n) => permitidos.has(n));
}

const NOME_AREA: Record<string, string> = { trabalhista: 'Trabalhista', gestante: 'Gestante', previdenciario: 'Previdenciário', familia: 'Família', consumidor: 'Consumidor', civel: 'Cível', outro: 'Outros' };
export const nomeDaArea = (a: string) => NOME_AREA[a] || 'Outros';

/** Notas para o Obsidian: um índice por área e tema, e uma nota por área. */
export function notasDoCofre(itens: ItemCofre[], usos: Map<number, number>): Array<{ caminho: string; texto: string }> {
  const vivos = itens.filter((i) => i.situacao !== 'bloqueada');
  if (!vivos.length) return [];
  const dataBr = (d: Date) => d.toISOString().slice(0, 10).split('-').reverse().join('/');
  const areas = AREAS_COFRE.filter((a) => vivos.some((i) => i.area === a));
  const doArea = (a: string) => vivos.filter((i) => i.area === a).sort((x, y) => x.tema.localeCompare(y.tema, 'pt-BR') || x.id - y.id);
  const notas = areas.map((a) => ({
    caminho: `Cofre de Respostas/${nomeDaArea(a)}.md`,
    texto: `# Respostas: ${nomeDaArea(a)}\n\nNota gerada pelo CRM. Corrija em WhatsApp → Assistente → Cofre de respostas.\n\n${doArea(a).map((i) =>
      `## ${i.pergunta}\n\n${i.resposta}\n\n- Tema: ${i.tema}\n- Situação: ${i.situacao === 'conferida' ? 'conferida pela Dra.' : 'ainda não conferida'}\n- Pesquisada em ${dataBr(i.pesquisadaEm)}\n${i.fontes.map((f) => `- Fonte: [${f.titulo.replace(/[[\]]/g, '')}](${f.url})`).join('\n')}`).join('\n\n')}\n`,
  }));
  const indice = `# Cofre de respostas: índice\n\n${vivos.length} respostas guardadas.\n\n${areas.map((a) =>
    `## [[Cofre de Respostas/${nomeDaArea(a)}|${nomeDaArea(a)}]]\n\n${doArea(a).map((i) => `- **${i.tema}:** ${i.pergunta} (${usos.get(i.id) || 0} usos)`).join('\n')}`).join('\n\n')}\n`;
  return [{ caminho: 'Cofre de Respostas/Índice.md', texto: indice }, ...notas];
}
