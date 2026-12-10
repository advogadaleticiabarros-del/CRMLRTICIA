/**
 * Resumo do dia (10/12/2026, pedido da Jessica): janela que abre na primeira
 * entrada do dia no CRM com as demandas mais importantes e, quando ganhamos
 * uma decisão, os parabéns com o caso.
 *
 * Regras puras. As demandas vêm da tela Hoje (`hojeRegras.montarItens`), sem
 * recalcular nada; as vitórias vêm do Leitor de decisões (`decisao_leituras`),
 * que já leu cada sentença/acórdão. Banco e rota: `routes/hoje.ts`.
 *
 * Decisões da Jessica: os parabéns só para a Dra. e a Jessica (perfis advogado
 * e admin); decisão parcial entra mostrando só o que ganhamos.
 */
import type { ItemHoje } from './hojeRegras';

/** Campos da leitura do Leitor de decisões (`leitorDecisao.LeituraDecisao`) que a janela usa. */
export interface LeituraDecisao {
  tipo: 'sentenca' | 'acordao';
  favoravel_ao_cliente: 'sim' | 'parcial' | 'nao' | 'indefinido';
  resumo: string;
  ganhamos: string[];
  valor_condenacao: number | null;
  valor_texto: string | null;
  honorarios_sucumbencia: string | null;
}

export const MAX_ITENS = 5;

export interface VitoriaBruta {
  id: number;
  processId: number;
  processo: string;
  cliente: string | null;
  contrarias: string[];
  orgao: string | null;
  publicadaEm: string | null;
  leitura: LeituraDecisao;
}

export interface Vitoria {
  id: number;
  carimbo: 'PROCEDENTE' | 'PROCEDENTE EM PARTE';
  parcial: boolean;
  peca: 'A sentença' | 'O acórdão';
  cliente: string | null;
  contra: string | null;
  processo: string;
  orgao: string | null;
  publicadaEm: string | null;
  ganhamos: string[];
  valores: [string, string][];
  href: string;
}

export interface LinhaDia { id: string; quando: string; titulo: string; detalhe: string; acao: { label: string; href: string } }

export interface ResumoDoDia { urgente: LinhaDia[]; proximos: LinhaDia[]; restantes: number; vitorias: Vitoria[] }

export interface EntradaResumo {
  itens: ItemHoje[];
  /** "13:00 Título" — como a tela Hoje já monta. */
  audienciasHoje: string[];
  vitorias: VitoriaBruta[];
  veVitorias: boolean;
}

/** Os parabéns são da Dra. (advogado) e da Jessica (admin). */
export function veVitorias(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'advogado';
}

const QUANDO: [RegExp, string][] = [
  [/^prazo-hoje-/, 'Hoje'], [/^prazos-urgentes$/, 'Até 5 dias'], [/^whatsapp$/, 'Esperando'],
  [/^leads$/, '+24h'], [/^cobranca$/, 'Atrasado'], [/^prazos-confirmar$/, 'A conferir'], [/^repasses$/, 'A repassar'],
];
const quandoDe = (id: string) => QUANDO.find(([re]) => re.test(id))?.[1] || '';

const linha = (i: ItemHoje): LinhaDia => ({ id: i.id, quando: quandoDe(i.id), titulo: i.titulo, detalhe: i.detalhe, acao: i.acao });

function linhasAudiencia(i: ItemHoje, audiencias: string[]): LinhaDia[] {
  if (!audiencias.length) return [linha(i)];
  return audiencias.map((a, n) => {
    const m = /^(\d{1,2}:\d{2})\s+(.*)$/.exec(a.trim());
    return { id: `audiencia-${n}`, quando: m ? m[1] : 'Hoje', titulo: m ? m[2] : a, detalhe: 'Audiência de hoje', acao: { label: 'Ver agenda', href: '#agenda' } };
  });
}

const brl = (n: number) => `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function montarVitoria(b: VitoriaBruta): Vitoria | null {
  const l = b.leitura;
  const fav = l?.favoravel_ao_cliente;
  if (fav !== 'sim' && fav !== 'parcial') return null;
  const parcial = fav === 'parcial';
  const ganhos = (l.ganhamos || []).map((x) => String(x).trim()).filter(Boolean);
  if (!ganhos.length) {
    if (parcial || !l.resumo) return null; // parcial sem nada ganho listado não é vitória para comemorar
    ganhos.push(l.resumo);
  }
  const valor = typeof l.valor_condenacao === 'number' && l.valor_condenacao > 0 ? brl(l.valor_condenacao) : (l.valor_texto || null);
  const valores: [string, string][] = [];
  if (valor) valores.push(['Valor da condenação', valor]);
  if (l.honorarios_sucumbencia) valores.push(['Honorários de sucumbência', l.honorarios_sucumbencia]);
  const contra = (b.contrarias || []).map((x) => String(x || '').trim()).filter(Boolean);
  return {
    id: b.id,
    carimbo: parcial ? 'PROCEDENTE EM PARTE' : 'PROCEDENTE',
    parcial,
    peca: l.tipo === 'acordao' ? 'O acórdão' : 'A sentença',
    cliente: b.cliente ? String(b.cliente).trim() || null : null,
    contra: contra.length ? contra[0] + (contra.length > 1 ? ' e outros' : '') : null,
    processo: b.processo,
    orgao: b.orgao,
    publicadaEm: b.publicadaEm,
    ganhamos: ganhos,
    valores,
    href: `#monitor?processo=${b.processId}`,
  };
}

export function montarResumoDoDia(e: EntradaResumo): ResumoDoDia {
  const urgente: LinhaDia[] = [];
  const proximos: LinhaDia[] = [];
  let total = 0;
  for (const i of e.itens) {
    if (i.nivel === 'rotina') { total++; continue; }
    const ls = i.id === 'audiencias' ? linhasAudiencia(i, e.audienciasHoje) : [linha(i)];
    total += ls.length;
    for (const l of ls) {
      if (urgente.length + proximos.length >= MAX_ITENS) break;
      (i.nivel === 'critico' ? urgente : proximos).push(l);
    }
  }
  const vitorias = e.veVitorias ? e.vitorias.map(montarVitoria).filter((v): v is Vitoria => v !== null) : [];
  return { urgente, proximos, restantes: total - urgente.length - proximos.length, vitorias };
}

/** Sem demanda e sem vitória, a janela nem abre. */
export function temAlgo(r: Pick<ResumoDoDia, 'urgente' | 'proximos' | 'vitorias'>): boolean {
  return r.urgente.length + r.proximos.length + r.vitorias.length > 0;
}
