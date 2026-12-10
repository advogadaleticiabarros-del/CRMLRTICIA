/**
 * Busca no DJEN pelo NOME da advogada, com variações de grafia (10/12/2026,
 * pedido da Jessica, como o Égide faz).
 *
 * A busca pela OAB já traz quase tudo; o nome serve para pegar a publicação
 * em que o tribunal digitou a OAB errada ou não pôs OAB. Por isso a regra é
 * rigorosa: primeiro e último nome iguais (aceita 1 letra trocada), nomes do
 * meio só se baterem com os dela, e OAB do mesmo estado ou sem OAB. Homônima
 * de outro estado ("Letícia Barros Ribeiro", OAB/TO) fica de fora.
 *
 * Regras puras e testadas; quem busca e grava é `buscaPorNomeJob.ts`.
 */

export interface AdvogadoDjen { nome: string; oab: string; uf: string }
export interface PublicacaoComAdvogados { id: number; process_number: string; advogados?: AdvogadoDjen[] }
export interface AlvoBusca { nome: string; oab: string; uf: string }
export interface AchadoPorNome<P extends PublicacaoComAdvogados> { pub: P; advogado: string; motivo: string }

const PARTICULAS = new Set(['DE', 'DA', 'DO', 'DOS', 'DAS']);
const digitos = (s: string | null | undefined) => String(s ?? '').replace(/\D/g, '');

/** Sem acento, maiúsculo, sem pontuação e sem "de/da/do/dos/das". */
export function tokensDoNome(nome: string): string[] {
  return String(nome || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
    .replace(/[^A-Z\s]/g, ' ').split(/\s+/).filter((t) => t && !PARTICULAS.has(t));
}

function distancia(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  let ant = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(ant[j] + 1, cur[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    ant = cur;
  }
  return ant[n];
}

/** Mesma palavra, aceitando 1 letra a mais, a menos ou trocada (palavras de 4+ letras). */
const parecida = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && distancia(a, b) <= 1);
/** Nome do meio: igual, parecido ou só a inicial ("E." de Elias). */
const meioBate = (c: string, a: string) => parecida(c, a) || (c.length === 1 && a.startsWith(c));

export function ehVariacaoDoNome(candidato: string, alvo: string): boolean {
  const c = tokensDoNome(candidato), a = tokensDoNome(alvo);
  if (c.length < 2 || a.length < 2) return false;
  if (!parecida(c[0], a[0]) || !parecida(c[c.length - 1], a[a.length - 1])) return false;
  const meioAlvo = a.slice(1, -1);
  return c.slice(1, -1).every((t) => meioAlvo.some((m) => meioBate(t, m)));
}

/** O que perguntar ao DJEN: nome inteiro, primeiro + último e os dois últimos (sem repetir). */
export function termosDeBusca(nome: string): string[] {
  const t = tokensDoNome(nome);
  if (t.length < 3) return t.length ? [t.join(' ')] : [];
  return [...new Set([t.join(' '), `${t[0]} ${t[t.length - 1]}`, t.slice(-2).join(' ')])];
}

/**
 * Das publicações achadas pelo nome, as que interessam: algum advogado com o
 * nome dela (ou variação), OAB do mesmo estado ou sem OAB, e que NÃO trazem a
 * OAB dela (essas já chegam pela busca da OAB).
 */
export function classificarPorNome<P extends PublicacaoComAdvogados>(pubs: P[], alvo: AlvoBusca): AchadoPorNome<P>[] {
  const oabAlvo = digitos(alvo.oab), ufAlvo = String(alvo.uf || '').toUpperCase();
  const vistos = new Set<number>();
  const out: AchadoPorNome<P>[] = [];
  for (const p of pubs) {
    if (vistos.has(p.id)) continue;
    vistos.add(p.id);
    const advs = p.advogados || [];
    if (advs.some((a) => digitos(a.oab) === oabAlvo && (!a.uf || a.uf.toUpperCase() === ufAlvo))) continue;
    const achado = advs.find((a) => (!a.uf || a.uf.toUpperCase() === ufAlvo) && ehVariacaoDoNome(a.nome, alvo.nome));
    if (!achado) continue;
    const oab = digitos(achado.oab);
    out.push({
      pub: p, advogado: achado.nome,
      motivo: oab ? `nome da Dra. com a OAB ${oab}/${(achado.uf || ufAlvo).toUpperCase()}, diferente da dela` : 'nome da Dra. sem número de OAB',
    });
  }
  return out;
}
