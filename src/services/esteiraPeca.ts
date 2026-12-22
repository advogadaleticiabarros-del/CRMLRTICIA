import { calcularPeca, brl, mesBr, danoMoralPadrao, type CalculoPeca } from './pecaCalculos';
import { eventosNoTexto } from './analiseContratos';
import { atualizarCalculo } from './planilhaCalculos';
import type { IndicesMensais } from './indicesEconomicos';
import { mesmaParte, reusDoCaso, familiaDaTese, type CasoParaJuntar, type Parte } from './pecaConsolidacao';
import {
  montarFontes, promptFichaDeFatos, parseFichaDeFatos, fichaVazia, promptEscolhaModelo, parseEscolha, resumoDaFicha,
  montarPromptRedacao, conferirValores, relatorioDossie,
  type Fonte, type FichaDeFatos, type Escolha, type ItemCatalogo, type ContratoFicha,
} from './pecaDossie';
import { chaveLeituraCliente } from './leituraUnica';
import { aplicarEnderecamento } from './enderecamentoPeca';
import { apurarFicha, calcularPorBanco, type CalculoDoBanco } from './contabilista';
import { juntarHiscre } from './hiscre';
import { separarParaPeca, mesmoBanco, familiaDoContrato, chaveContrato, conferirPecasPorBanco, type ContratoSalvo, type PecaAlvo, type AcaoParaConferir, type ConferenciaPecas } from './contratosDoCaso';
import { plural } from '../utils/plural';

/**
 * Esteira da petição inicial — cada agente faz a sua parte, nesta ordem:
 *  1. junta os pedidos que a Dra. confirmou como um processo só (mesmo réu e mesma família de tese);
 *  2. Dra. Helena lê todas as fontes e monta a ficha de fatos (com a fonte de cada dado);
 *     todos os contratos lidos ficam guardados no cliente, mas na peça só entram os do
 *     réu e da tese do processo, ou os que a Dra. escolheu (contratosDoCaso.ts);
 *  3. o sistema calcula (indébito simples/dobro, juros, valor da causa) — em código —
 *     e o Calculista atualiza cada desconto (correção + juros de mora) na planilha;
 *  4. Cérebro escolhe estratégia e modelos pelo guia "Como escolher" do cofre;
 *  5. Dra. Júlia separa os fundamentos verificados;
 *  6. o redator escreve com raciocínio alto, e a peça é conferida contra os cálculos.
 * Banco e IA entram por `DepsEsteira` (esteiraPecaMysql.ts); testes em tests/esteiraPeca.test.mjs.
 */

export interface CasoEsteira extends CasoParaJuntar {
  titulo: string | null; cliente: string; qualificacao: string; advogada: string; relato: string; phone: string | null;
}

export type NivelIa = 'leitura' | 'escolha' | 'redacao';

export interface DepsEsteira {
  caso(id: number): Promise<CasoEsteira>;
  candidatosCorrelatos(caso: CasoEsteira): Promise<CasoParaJuntar[]>;
  fontes(caseIds: number[], caso: CasoEsteira): Promise<Fonte[]>;
  catalogo(area: string | null): Promise<{ guia: string; itens: ItemCatalogo[] }>;
  modelos(titulos: string[]): Promise<Array<{ titulo: string; conteudo: string | null }>>;
  teses(titulos: string[]): Promise<Array<{ titulo: string; texto: string }>>;
  fundamentos(texto: string, area: string | null): Promise<string>;
  /** Regras aprendidas com as correções da Dra. (aprovadas para a área, ou só para estes casos). */
  regras(area: string | null, caseIds: number[]): Promise<string[]>;
  ia(prompt: string, nivel: NivelIa): Promise<{ ok: boolean; text?: string; message?: string }>;
  /** Contratos do cliente já lidos, com a decisão da Dra. (cliente_contratos). */
  contratosSalvos?(clientId: number): Promise<ContratoSalvo[]>;
  /** Guarda (ou atualiza) os contratos lidos, sem mexer na decisão da Dra. */
  guardarContratos?(clientId: number, contratos: ContratoFicha[]): Promise<void>;
  /** Ações do cliente (processos, com o réu), para conferir uma peça por banco; pedido unido conta no principal. */
  acoesDoCliente?(clientId: number): Promise<AcaoParaConferir[]>;
  /**
   * Planilhas do cliente feitas na leitura, uma por banco (Calculista, 31/10/2026): ficam
   * no cliente para a Dra. conferir e servem de base para cada peça.
   */
  guardarPlanilhasDoCliente?(clientId: number, cliente: string, porBanco: CalculoDoBanco[]): Promise<void>;
  /** Índices do Bacen (INPC, IPCA, Selic, Taxa Legal) para a planilha de cálculos; sem eles a planilha sai nominal. */
  indices?(): Promise<{ indices: IndicesMensais; avisos: string[] } | null>;
  registrar(agente: string, texto: string): void;
  /**
   * Leitura única (30/10/2026): documentos de TODAS as ações do cliente em produção, sem
   * repetir conteúdo. Com ela, a ficha de fatos é lida uma vez e serve a todas as peças.
   * Sem ela, lê só as fontes desta peça.
   */
  fontesDoCliente?(clientId: number, caso: CasoEsteira): Promise<Fonte[]>;
  /** Ficha já lida desses mesmos documentos (chave de leituraUnica.ts). */
  leituraGuardada?(chave: string): Promise<FichaDeFatos | null>;
  guardarLeitura?(chave: string, ficha: FichaDeFatos): Promise<void>;
  /** Avisa a etapa que começa (barra de progresso da tela). */
  etapa?(nome: 'leitura' | 'calculos' | 'estrategia' | 'fundamentos' | 'redacao' | 'conferencia'): void;
  hoje?(): Date;
}

export type ResultadoEsteira =
  | { ok: false; message: string }
  | {
    ok: true; peticao: string; dossie: string; cliente: string;
    casos: Array<{ id: number; titulo: string | null }>; fontesLidas: string[];
    ficha: FichaDeFatos; calculo: CalculoPeca; escolha: Escolha;
    conferencia: ReturnType<typeof conferirValores>;
    fora: Array<{ contrato: ContratoFicha; motivo: string }>;
    /** A ficha veio da leitura já feita para outra peça do cliente (sem nova leitura pela IA). */
    leituraReaproveitada: boolean;
  };

function juntarPartes(casos: CasoEsteira[]): Parte[] {
  const out: Parte[] = [];
  for (const p of casos.flatMap((c) => c.partes)) if (!out.some((q) => mesmaParte(p, q))) out.push(p);
  return out;
}

/** O caso e os pedidos que a Dra. confirmou como UM processo com ele (cases.unido_ao_caso). */
async function casosDaPeca(caseId: number, deps: DepsEsteira): Promise<CasoEsteira[]> {
  const caso = await deps.caso(caseId);
  const juntos = (await deps.candidatosCorrelatos(caso).catch(() => [])).filter((c, i, l) => c.id !== caso.id && l.findIndex((x) => x.id === c.id) === i);
  return [caso, ...(await Promise.all(juntos.map((c) => deps.caso(c.id))))];
}

/** Os casos da peça e os réus deles (a parte contrária cadastrada ou, sem ela, o banco do título). */
export function pecaAlvo(casos: Array<Pick<CasoEsteira, 'id' | 'titulo' | 'partes'>>): PecaAlvo {
  const reus: Parte[] = [];
  for (const p of casos.flatMap((c) => reusDoCaso({ partes: c.partes, titulo: c.titulo }))) if (!reus.some((q) => mesmaParte(p, q))) reus.push(p);
  return { casos: casos.map((c) => ({ id: c.id, titulo: c.titulo })), reus };
}

/**
 * Uma peça por banco (regra da Jessica, 30/10/2026): RMC de um banco e RCC de outro são
 * duas peças. Confere os contratos guardados mais os recém-lidos contra as ações do
 * cliente. Sem a dependência (ou se falhar), não confere: null.
 */
async function conferirLeitura(clientId: number, salvos: ContratoSalvo[], lidos: ContratoFicha[], deps: DepsEsteira): Promise<ConferenciaPecas | null> {
  if (!deps.acoesDoCliente) return null;
  const acoes = await deps.acoesDoCliente(clientId).catch(() => null);
  if (!acoes) return null;
  const chaves = new Set(salvos.map((s) => s.chave));
  const novos = lidos.filter((c) => !chaves.has(chaveContrato(c))).map((c) => ({ id: 0, chave: chaveContrato(c), case_id: null, fora: false, dados: c }));
  return conferirPecasPorBanco([...salvos, ...novos], acoes);
}

const problemasDaConferencia = (c: ConferenciaPecas | null) => (c?.problemas || []).filter((p) => p.tipo !== 'nao_lidos');

interface LeituraDoCliente { ficha: FichaDeFatos; lidas: number; ok: boolean; message?: string; reaproveitada: boolean }
const FALHOU = /^A leitura dos documentos pela IA falhou/;
// Peças do mesmo cliente pedidas juntas esperam a mesma leitura. Chave pela função
// fontesDoCliente: cada geração usa uma cópia das deps, mas a função é a mesma.
const lendoAgora = new WeakMap<object, Map<number, Promise<LeituraDoCliente>>>();

/**
 * Dra. Helena lê os documentos do cliente e monta a ficha de fatos com tudo, de todos os
 * bancos. Com a leitura única, lê uma vez por cliente: enquanto os documentos forem os
 * mesmos, as outras peças (e "Ler os contratos") usam a ficha guardada; cada peça separa
 * depois o que é do seu banco (separarParaPeca).
 */
async function lerDocumentos(casos: CasoEsteira[], deps: DepsEsteira): Promise<LeituraDoCliente> {
  const caso = casos[0];
  const unica = caso.client_id != null && deps.fontesDoCliente ? deps.fontesDoCliente : null;
  if (!unica || caso.client_id == null) return lerAgora(casos, deps, null);
  let porCliente = lendoAgora.get(unica);
  if (!porCliente) lendoAgora.set(unica, (porCliente = new Map()));
  const emCurso = porCliente.get(caso.client_id);
  if (emCurso) return emCurso.then((l) => ({ ...l, reaproveitada: l.ok }));
  const p = lerAgora(casos, deps, caso.client_id);
  porCliente.set(caso.client_id, p);
  try { return await p; } finally { porCliente.delete(caso.client_id); }
}

async function lerAgora(casos: CasoEsteira[], deps: DepsEsteira, clientId: number | null): Promise<LeituraDoCliente> {
  const caso = casos[0];
  const todas = clientId != null ? await deps.fontesDoCliente!(clientId, caso).catch(() => null) : null;
  const brutas = todas ?? await deps.fontes(casos.map((c) => c.id), caso).catch(() => []);
  const fontes = montarFontes(brutas);
  if (!fontes.lidas.length) return { ficha: fichaVazia(), lidas: 0, ok: false, message: 'nenhuma fonte com texto', reaproveitada: false };
  const chave = todas && clientId != null ? chaveLeituraCliente(clientId, brutas) : null;
  const guardada = chave ? await deps.leituraGuardada?.(chave).catch(() => null) : null;
  if (guardada) {
    deps.registrar('analista', `reaproveitou a leitura dos documentos de ${caso.cliente} (os mesmos já lidos para outra peça): sem nova leitura pela IA`);
    return { ficha: juntarHiscre(guardada, brutas), lidas: fontes.lidas.length, ok: true, reaproveitada: true };
  }
  const rotulos = todas
    ? ((await deps.acoesDoCliente?.(clientId!).catch(() => null)) || casos).map((c) => `Ação #${c.id}: ${('titulo' in c && c.titulo) || 'sem título'}`)
    : casos.map((c) => `Caso #${c.id}: ${c.titulo || 'sem título'}`);
  const r = await deps.ia(promptFichaDeFatos({ area: caso.legal_area, cliente: caso.cliente, casos: rotulos, todasAsAcoes: !!todas }, fontes.texto), 'leitura')
    .catch((e) => ({ ok: false, message: e?.message, text: undefined }));
  if (!r.ok || !r.text) return { ficha: fichaVazia(), lidas: fontes.lidas.length, ok: false, message: r.message || 'sem resposta', reaproveitada: false };
  const ficha = parseFichaDeFatos(r.text);
  const falhou = ficha.lacunas.some((l) => FALHOU.test(l));
  if (chave && !falhou) await deps.guardarLeitura?.(chave, ficha).catch(() => {});
  // Os descontos do histórico de créditos saem da transcrição, em código: a IA não lista centenas de linhas.
  return { ficha: falhou ? ficha : juntarHiscre(ficha, brutas), lidas: fontes.lidas.length, ok: !falhou, message: falhou ? 'resposta sem JSON' : undefined, reaproveitada: false };
}

/**
 * Só a leitura dos contratos (sem redigir): a Dra. Helena lista todos os contratos
 * das fontes, de qualquer banco, e eles ficam guardados no cliente para a Dra.
 * dizer em qual processo cada um entra.
 */
export async function levantarContratos(caseId: number, deps: DepsEsteira): Promise<{ ok: boolean; contratos?: number; fontes?: number; message?: string; conferencia?: ConferenciaPecas | null; reaproveitada?: boolean; porBanco?: Array<{ banco: string; modalidade: string; restituir: number; descontos: number }>; avisos?: string[] }> {
  const casos = await casosDaPeca(caseId, deps);
  const caso = casos[0];
  if (caso.client_id == null) return { ok: false, message: 'O caso não tem cliente cadastrado' };
  // A mesma leitura da peça (ficha de fatos): "Ler os contratos" e depois a peça = uma leitura só.
  const l = await lerDocumentos(casos, deps);
  if (!l.lidas) return { ok: false, message: 'Nenhum documento com texto para ler' };
  if (!l.ok) return { ok: false, message: `A leitura dos contratos falhou (${l.message || 'resposta sem JSON'})` };
  const contratos = l.ficha.contratos;
  await deps.guardarContratos?.(caso.client_id, contratos);
  deps.registrar('analista', `listou ${contratos.length} ${plural(contratos.length, 'contrato(s)', { semNumero: true })} de ${caso.cliente} em ${l.lidas} ${plural(l.lidas, 'fonte(s)', { semNumero: true })}, para a Dra. associar aos processos`);
  const salvos = (await deps.contratosSalvos?.(caso.client_id).catch(() => [])) ?? [];
  const conferencia = await conferirLeitura(caso.client_id, salvos, contratos, deps);
  const problemas = problemasDaConferencia(conferencia);
  if (problemas.length) deps.registrar('analista', `conferiu uma peça por banco para ${caso.cliente}: ${problemas.map((p) => p.texto).join(' | ')}`);
  // Calculista na leitura: cada desconto no contrato e no banco certos, e a planilha de cada banco.
  const c = await calculoNaLeitura(caso.client_id, caso.cliente, l.ficha, deps);
  return { ok: true, contratos: contratos.length, fontes: l.lidas, conferencia, reaproveitada: l.reaproveitada, porBanco: c.porBanco, avisos: c.avisos };
}

/** O Calculista apura os descontos da ficha por contrato e guarda a planilha de cada banco do cliente. */
async function calculoNaLeitura(clientId: number, cliente: string, ficha: FichaDeFatos, deps: DepsEsteira) {
  const hoje = deps.hoje?.() || new Date();
  const apurada = apurarFicha(ficha, hoje);
  const ind = deps.indices ? await deps.indices().catch(() => null) : null;
  const porBanco = calcularPorBanco(apurada, ind?.indices ?? null, hoje);
  if (porBanco.length) await deps.guardarPlanilhasDoCliente?.(clientId, cliente, porBanco).catch(() => {});
  const resumo = porBanco.map((b) => ({ banco: b.banco, modalidade: b.modalidade, restituir: b.calculo.valorDaCausa.restituicao, descontos: b.calculo.descontos.length }));
  if (resumo.length) deps.registrar('calculista', `apurou os descontos de ${cliente} por banco e modalidade: ${resumo.map((b) => `${b.banco} (${b.modalidade}) ${b.descontos} ${plural(b.descontos, 'desconto(s)', { semNumero: true })}, ${brl(b.restituir)} a restituir`).join(' · ')}`);
  return { porBanco: resumo, avisos: apurada.lacunas.slice(ficha.lacunas.length) };
}

/**
 * Tudo o que a peça precisa ANTES da redação (etapas 1 a 5 e as regras aprendidas): a mesma
 * preparação serve à esteira do CRM (produzirPeticao, que redige com a IA do servidor) e ao
 * Claude ligado pelo conector (briefingDaPeca, 11/12/2026), que redige ele mesmo sem reler
 * os documentos.
 */
export interface PecaPreparada {
  casos: CasoEsteira[]; caso: CasoEsteira; rotulos: string[]; relato: string;
  ficha: FichaDeFatos; calculo: CalculoPeca; escolha: Escolha;
  modelos: Array<{ titulo: string; conteudo: string | null }>; teses: Array<{ titulo: string; texto: string }>;
  fundamentos: string; regras: string[]; partesContrarias: Parte[];
  fora: Array<{ contrato: ContratoFicha; motivo: string }>;
  fontes: ReturnType<typeof montarFontes>; leituraReaproveitada: boolean;
}

export async function prepararPeca(caseId: number, deps: DepsEsteira): Promise<PecaPreparada> {
  // Só junta o que a Dra. confirmou como UM processo (cases.unido_ao_caso).
  const casos = await casosDaPeca(caseId, deps);
  const caso = casos[0];
  const rotulos = casos.map((c) => `Caso #${c.id}: ${c.titulo || 'sem título'}`);
  const relato = casos.map((c) => c.relato).filter((r) => r && r.trim()).join('\n\n');

  // 2) Dra. Helena: lê tudo e monta a ficha de fatos.
  deps.etapa?.('leitura');
  const leitura = await lerDocumentos(casos, deps);
  // O Calculista liga cada desconto do extrato do benefício ao contrato (e ao banco) certo.
  const lida = leitura.ok
    ? apurarFicha(leitura.ficha, deps.hoje?.() || new Date())
    : fichaVazia(`A leitura dos documentos pela IA falhou (${leitura.message || 'sem resposta'}): a ficha de fatos ficou vazia. Conferir os documentos à mão.`);
  // Leitura nova (não reaproveitada): o Calculista refaz as planilhas do cliente, uma por banco.
  if (leitura.ok && !leitura.reaproveitada && caso.client_id != null) await calculoNaLeitura(caso.client_id, caso.cliente, leitura.ficha, deps).catch(() => null);
  // A redação usa os documentos desta peça (com os textos já guardados, sem nova leitura).
  const fontes = montarFontes(await deps.fontes(casos.map((c) => c.id), caso).catch(() => []));

  // Todos os contratos lidos ficam no cliente; na peça, só os do réu e da tese (ou os que a Dra. escolheu).
  const alvo = pecaAlvo(casos);
  if (caso.client_id != null && lida.contratos.length) await deps.guardarContratos?.(caso.client_id, lida.contratos).catch(() => {});
  const salvos = caso.client_id != null ? (await deps.contratosSalvos?.(caso.client_id).catch(() => [])) ?? [] : [];
  const sep = separarParaPeca({ contratos: lida.contratos, descontos: lida.descontos, salvos, peca: alvo });
  const porBanco = caso.client_id != null ? problemasDaConferencia(await conferirLeitura(caso.client_id, salvos, lida.contratos, deps)) : [];
  const ficha: FichaDeFatos = {
    ...lida, contratos: sep.entram, descontos: sep.descontos, lacunas: [...lida.lacunas, ...sep.avisos, ...porBanco.map((p) => `Uma peça por banco: ${p.texto}`)],
    reus: alvo.reus.length ? lida.reus.filter((r) => alvo.reus.some((q) => mesmoBanco(r.nome, q.nome))) : lida.reus,
  };

  // 3) Cálculos em código; o Calculista atualiza cada desconto (planilha de cálculos).
  deps.etapa?.('calculos');
  const hoje = deps.hoje?.() || new Date();
  // Dano moral padrão pelo perfil da ação (tese do título e contratos da peça).
  const danoMoral = danoMoralPadrao([...casos.map((c) => familiaDaTese(c.titulo)), ...ficha.contratos.map((c) => familiaDoContrato(c.tipo))]);
  // Contexto da análise crítica: banco pagador do benefício, contratos dos outros bancos e retenção de portabilidade.
  const contexto = {
    pagamentoBeneficio: lida.pagamento_beneficio || [],
    outrosContratos: sep.fora.map((f) => f.contrato),
    eventosMargem: [...(lida.eventos_margem || []), ...eventosNoTexto(fontes.texto)],
  };
  let calculo = calcularPeca({ contratos: ficha.contratos, descontos: ficha.descontos, hoje, jaApurados: leitura.ok, danoMoral, contexto });
  if (calculo.descontos.length && deps.indices) {
    const ind = await deps.indices().catch(() => null);
    calculo = atualizarCalculo(calculo, ind?.indices ?? null, hoje);
    if (ind?.avisos.length) calculo.avisos.push(...ind.avisos);
    const a = calculo.atualizacao;
    if (a) deps.registrar('calculista', `montou a planilha de cálculos de ${caso.cliente}: ${a.linhas.length} ${plural(a.linhas.length, 'desconto(s)', { semNumero: true })}, ${brl(a.total.total)} ${a.dataBase ? `atualizados até ${mesBr(a.dataBase)}` : 'sem atualização (Bacen indisponível)'}`);
  }
  deps.registrar('analista', `leu ${fontes.lidas.length} ${plural(fontes.lidas.length, 'fonte(s)', { semNumero: true })} de ${caso.cliente} para a petição inicial: ${ficha.contratos.length} ${plural(ficha.contratos.length, 'contrato(s)', { semNumero: true })} desta peça${sep.fora.length ? ` (${sep.fora.length} de outro banco/tese ficaram fora)` : ''}, ${ficha.descontos.length} ${plural(ficha.descontos.length, 'desconto(s)', { semNumero: true })}${calculo.indebito.total.restituir ? `, ${brl(calculo.indebito.total.restituir)} a restituir` : ''}`);

  // 4) Cérebro: estratégia e modelos pelo guia do escritório.
  deps.etapa?.('estrategia');
  const cat = await deps.catalogo(caso.legal_area).catch(() => ({ guia: '', itens: [] as ItemCatalogo[] }));
  let escolha: Escolha = { estrategia: null, modelos: [], teses: [], motivo: null };
  if (cat.itens.length) {
    const r = await deps.ia(promptEscolhaModelo({ area: caso.legal_area, casos: rotulos, relato }, cat.guia, cat.itens, ficha), 'escolha').catch(() => null);
    if (r?.ok && r.text) escolha = parseEscolha(r.text, cat.itens);
  }
  const [modelos, teses] = await Promise.all([
    deps.modelos(escolha.modelos).catch(() => []),
    deps.teses(escolha.teses).catch(() => []),
  ]);
  deps.registrar('cerebro', escolha.modelos.length
    ? `escolheu ${escolha.modelos.join(' + ')} (${escolha.estrategia || 'estratégia'}) para a petição de ${caso.cliente}`
    : `não achou modelo no cofre para a petição de ${caso.cliente}`);

  // 5) Dra. Júlia: fundamentos que existem, com o texto oficial (ela registra a própria ação).
  deps.etapa?.('fundamentos');
  const fundamentos = await deps.fundamentos(`${rotulos.join('\n')}\n${escolha.estrategia || ''}\n${resumoDaFicha(ficha)}\n${relato.slice(0, 2000)}`, caso.legal_area).catch(() => '');
  const regras = await deps.regras(caso.legal_area, casos.map((c) => c.id)).catch(() => []);

  return {
    casos, caso, rotulos, relato, ficha, calculo, escolha, modelos, teses, fundamentos, regras,
    partesContrarias: juntarPartes(casos), fora: sep.fora, fontes, leituraReaproveitada: leitura.reaproveitada,
  };
}

const dossieDe = (p: PecaPreparada, fontesTexto: string) => ({
  qualificacao: p.caso.qualificacao, area: p.caso.legal_area, advogada: p.caso.advogada,
  casos: p.casos.map((c) => ({ id: c.id, titulo: c.titulo })), partesContrarias: p.partesContrarias,
  ficha: p.ficha, calculo: p.calculo, fontesTexto, escolha: p.escolha, modelos: p.modelos, teses: p.teses,
  fundamentos: p.fundamentos, relato: p.relato, regras: p.regras, fora: p.fora,
});

export async function produzirPeticao(caseId: number, deps: DepsEsteira): Promise<ResultadoEsteira> {
  const p = await prepararPeca(caseId, deps);
  const { casos, caso, ficha, calculo, escolha, fontes } = p;

  // 6) Redação com raciocínio alto, seguindo as regras aprendidas, e conferência dos valores.
  deps.etapa?.('redacao');
  const prompt = montarPromptRedacao(dossieDe(p, fontes.texto));
  const out = await deps.ia(prompt, 'redacao').catch((e) => ({ ok: false, message: e?.message, text: undefined }));
  if (!out.ok || !out.text) return { ok: false, message: out.message || 'A IA não devolveu a petição' };
  out.text = aplicarEnderecamento(out.text, caso.legal_area);
  deps.registrar('estagiario', `redigiu a petição inicial de ${caso.cliente}${casos.length > 1 ? ` reunindo ${casos.length} casos contra a mesma parte` : ''}`);

  deps.etapa?.('conferencia');
  const conferencia = conferirValores(out.text, calculo);
  const lista = casos.map((c) => ({ id: c.id, titulo: c.titulo }));
  return {
    ok: true, peticao: out.text, cliente: caso.cliente, casos: lista, fontesLidas: fontes.lidas, ficha, calculo, escolha, conferencia, fora: p.fora,
    leituraReaproveitada: p.leituraReaproveitada,
    dossie: relatorioDossie({ cliente: caso.cliente, casos: lista, lidas: fontes.lidas, semTexto: fontes.semTexto, ficha, calculo, escolha, conferencia, fora: p.fora }),
  };
}

/**
 * Pacote para o Claude redigir a peça (conector MCP, 11/12/2026): o mesmo pedido que a esteira
 * daria ao redator do servidor, com a ficha de fatos, os contratos SÓ deste banco e desta tese,
 * os cálculos, o modelo, os fundamentos verificados e as regras da Dra. Os documentos já foram
 * lidos pelo CRM (uma vez por cliente): por padrão o texto bruto deles não vai, o que economiza
 * a maior parte dos tokens. `trechos` manda até `limite` caracteres das fontes, para citar provas.
 */
export async function briefingDaPeca(caseId: number, deps: DepsEsteira, opcoes: { trechos?: boolean; limite?: number } = {}) {
  return briefingDaPreparada(await prepararPeca(caseId, deps), opcoes);
}

/** O pacote do Claude a partir da peça já preparada (a rota grava antes a planilha e o demonstrativo dela). */
export function briefingDaPreparada(p: PecaPreparada, opcoes: { trechos?: boolean; limite?: number } = {}) {
  const limite = Math.max(0, Math.min(opcoes.limite ?? 20000, 60000));
  const fontesTexto = opcoes.trechos
    ? p.fontes.texto.slice(0, limite)
    : `[O CRM já leu os documentos (${p.fontes.lidas.length}): use a FICHA DE FATOS, que traz a fonte de cada dado. Para citar a prova, escreva "conforme <documento> anexo". Se faltar um trecho literal, peça o dossiê de novo com trechos.]`;
  const lista = p.casos.map((c) => ({ id: c.id, titulo: c.titulo }));
  return {
    cliente: p.caso.cliente,
    casos: lista,
    leituraReaproveitada: p.leituraReaproveitada,
    documentosLidos: p.fontes.lidas,
    resumo: {
      contratosDestaPeca: p.ficha.contratos.map((c) => `${c.tipo || 'contrato'} nº ${c.numero || 's/nº'} · ${c.banco || 'banco?'}`),
      foraDestaPeca: p.fora.map((f) => `${f.contrato.numero || 's/nº'} (${f.contrato.banco || 'banco?'}): ${f.motivo}`),
      descontos: p.calculo.descontos.length,
      restituir: p.calculo.indebito.total.restituir,
      /** Só os últimos 5 anos entram; o resto ficou fora (prescrito). */
      prescritos: p.calculo.prescricao?.meses ? `${p.calculo.prescricao.meses} ${plural(p.calculo.prescricao.meses, 'desconto(s)', { semNumero: true })} antes de ${mesBr(p.calculo.prescricao.corte)} (${brl(p.calculo.prescricao.descontado)}) fora do cálculo` : null,
      analise: p.calculo.analise ? {
        contratos: p.calculo.analise.contratos.map((a) => `${a.contrato}: ${a.situacao === 'ativo' ? 'ainda descontando' : a.situacao === 'encerrado' ? 'encerrado' : 'sem dados'} · prescrição ${a.prescricao}`),
        refinanciamentos: p.calculo.analise.cadeias.map((c) => c.texto),
        pedidos: p.calculo.analise.pedidos,
      } : null,
      valorDaCausa: p.calculo.valorDaCausa.total,
      modelos: p.escolha.modelos,
      lacunas: [...p.ficha.lacunas, ...p.calculo.avisos],
    },
    pedidoDeRedacao: montarPromptRedacao(dossieDe(p, fontesTexto)),
  };
}
