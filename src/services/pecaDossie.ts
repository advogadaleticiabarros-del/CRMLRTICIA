import { brl, mesBr, type CalculoPeca } from './pecaCalculos';
import type { Parte } from './pecaConsolidacao';
import { regraEnderecamento } from './enderecamentoPeca';
import { avisoTetoJuizado, TEXTO_DOCUMENTO, type ContaBancaria, type PagamentoBeneficio, type EventoMargem } from './analiseContratos';
import { plural } from '../utils/plural';

/**
 * Regras puras da esteira da petição inicial: a ficha de fatos que a Dra. Helena
 * extrai das fontes, a escolha do modelo pelo Cérebro (guia "Como escolher" do
 * cofre), o prompt do redator, a conferência dos valores e o dossiê que fica no caso.
 */

export interface ComFonte { fonte: string | null }
export interface ContratoFicha extends ComFonte {
  numero: string | null; tipo: string | null; banco: string | null; data: string | null;
  valor_liberado: number | null; parcela: number | null; n_parcelas: number | null; parcelas_pagas: number | null;
  taxa_mensal: number | null; taxa_media_mercado: number | null;
  inicio_desconto: string | null; fim_desconto: string | null; situacao: string | null;
  /** HISCON (11/12/2026): origem da averbação, motivo da exclusão e nº do contrato refinanciado, quando o extrato mostra. */
  origem?: string | null; motivo_exclusao?: string | null; contrato_origem?: string | null;
  /** Conta em que caiu o valor do contrato (dados de identificação do empréstimo, contrato, TED). */
  conta_credito?: ContaBancaria | null;
}
export interface FichaDeFatos {
  reus: Array<{ nome: string; cnpj: string | null; endereco: string | null } & ComFonte>;
  contratos: ContratoFicha[];
  /** rubrica: como o extrato do benefício chama o desconto ("216 CONSIGNACAO EMPRESTIMO BANCARIO"); origem: lido no extrato ou estimado pela parcela (contabilista.ts). */
  descontos: Array<{ competencia: string; valor: number; contrato: string | null; banco?: string | null; rubrica?: string | null; origem?: 'extrato' | 'estimado' } & ComFonte>;
  /** Meses ("aaaa-mm") que algum extrato de pagamento do benefício (HISCRE) cobre: mês coberto sem desconto não é estimado. */
  competencias_extrato?: string[];
  /** Banco/agência/conta que pagava o benefício, por período (HISCRE). */
  pagamento_beneficio?: PagamentoBeneficio[];
  /** Retenção de portabilidade, disputa de margem entre bancos (documentos e conversa). */
  eventos_margem?: EventoMargem[];
  fatos: Array<{ data: string | null; texto: string } & ComFonte>;
  valores: Array<{ descricao: string; valor: number | null; data: string | null } & ComFonte>;
  vinculo: Record<string, string | null> | null;
  triagem: Record<string, boolean | null>;
  pedidos_do_cliente: string[];
  lacunas: string[];
}

export interface Escolha { estrategia: string | null; modelos: string[]; teses: string[]; motivo: string | null }
export interface ItemCatalogo { titulo: string; resumo?: string | null }

// ── leitura de números ──────────────────────────────────────────────────────

export function valorNumero(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const m = String(v ?? '').match(/-?\d[\d.,]*/);
  if (!m) return null;
  let t = m[0].replace(/[.,]+$/, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if ((t.match(/\./g) || []).length > 1 || /^-?\d{1,3}\.\d{3}$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export const taxaNumero = (v: unknown): number | null => (v == null || v === '' ? null : valorNumero(v));

const txt = (v: unknown, max = 500): string | null => {
  const s = typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim() : '';
  return s && !/^(null|n\/a|-|não informado|nao informado)$/i.test(s) ? s.slice(0, max) : null;
};
const lista = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const inteiro = (v: unknown) => { const n = valorNumero(v); return n == null ? null : Math.round(n); };

/** "05/2020", "2020-05", "15/05/2020" → "2020-05". */
export function competencia(v: unknown): string | null {
  const t = String(v ?? '').trim();
  let m = t.match(/^(\d{1,2})\/(\d{4})$/); if (m) return `${m[2]}-${m[1].padStart(2, '0')}`;
  m = t.match(/^\d{1,2}\/(\d{1,2})\/(\d{4})$/); if (m) return `${m[2]}-${m[1].padStart(2, '0')}`;
  m = t.match(/^(\d{4})-(\d{2})/); if (m) return `${m[1]}-${m[2]}`;
  return null;
}

function simNao(v: unknown): boolean | null {
  if (typeof v === 'boolean') return v;
  const t = String(v ?? '').trim().toLowerCase();
  if (/^(sim|s|true|yes)$/.test(t)) return true;
  if (/^(n[aã]o|n|false|no)$/.test(t)) return false;
  return null;
}

function extrairJson(texto: string): any | null {
  const t = String(texto || '');
  const ini = t.indexOf('{'), fim = t.lastIndexOf('}');
  if (ini < 0 || fim <= ini) return null;
  try { return JSON.parse(t.slice(ini, fim + 1)); } catch { return null; }
}

export function fichaVazia(lacuna?: string): FichaDeFatos {
  return { reus: [], contratos: [], descontos: [], fatos: [], valores: [], vinculo: null, triagem: {}, pedidos_do_cliente: [], lacunas: lacuna ? [lacuna] : [] };
}

function conta(v: any): ContaBancaria | null {
  const banco = txt(v?.banco, 120);
  return banco ? { banco, agencia: txt(v?.agencia, 20), conta: txt(v?.conta, 30) } : null;
}

export function parseContratos(v: unknown): ContratoFicha[] {
  return lista(v).map((c) => ({
    numero: txt(c?.numero, 80), tipo: txt(c?.tipo, 40)?.toLowerCase() || null, banco: txt(c?.banco, 255), data: txt(c?.data, 20),
    valor_liberado: valorNumero(c?.valor_liberado), parcela: valorNumero(c?.parcela), n_parcelas: inteiro(c?.n_parcelas), parcelas_pagas: inteiro(c?.parcelas_pagas),
    taxa_mensal: taxaNumero(c?.taxa_mensal), taxa_media_mercado: taxaNumero(c?.taxa_media_mercado),
    inicio_desconto: competencia(c?.inicio_desconto), fim_desconto: competencia(c?.fim_desconto), situacao: txt(c?.situacao, 60),
    origem: txt(c?.origem, 60), motivo_exclusao: txt(c?.motivo_exclusao, 120), contrato_origem: txt(c?.contrato_origem, 80),
    conta_credito: conta(c?.conta_credito), fonte: txt(c?.fonte, 255),
  }));
}

export function parseFichaDeFatos(texto: string): FichaDeFatos {
  const o = extrairJson(texto);
  if (!o || typeof o !== 'object') return fichaVazia('A leitura dos documentos pela IA falhou: a ficha de fatos ficou vazia. Conferir os documentos à mão.');
  const f = fichaVazia();
  f.reus = lista(o.reus).map((r) => ({ nome: txt(r?.nome, 255) || '', cnpj: txt(r?.cnpj ?? r?.cpf_cnpj, 30), endereco: txt(r?.endereco), fonte: txt(r?.fonte, 255) })).filter((r) => r.nome);
  f.contratos = parseContratos(o.contratos);
  f.descontos = lista(o.descontos)
    .map((d) => ({ competencia: competencia(d?.competencia), valor: valorNumero(d?.valor), contrato: txt(d?.contrato, 80), ...(txt(d?.banco, 255) ? { banco: txt(d?.banco, 255) } : {}), ...(txt(d?.rubrica, 120) ? { rubrica: txt(d?.rubrica, 120) } : {}), fonte: txt(d?.fonte, 255) }))
    .filter((d): d is FichaDeFatos['descontos'][number] => !!d.competencia && d.valor != null && d.valor > 0);
  f.competencias_extrato = [...new Set(lista(o.competencias_extrato).map((c) => competencia(c)).filter((c): c is string => !!c))].sort();
  f.pagamento_beneficio = lista(o.pagamento_beneficio).map((p) => ({ ...(conta(p) || { banco: null }), desde: competencia(p?.desde), ate: competencia(p?.ate), fonte: txt(p?.fonte, 255) })).filter((p) => p.banco);
  f.eventos_margem = lista(o.eventos_margem).map((x) => ({ tipo: txt(x?.tipo, 40) || 'disputa_margem', data: txt(x?.data, 20), bancos: lista(x?.bancos).map((b) => txt(b, 120)).filter((b): b is string => !!b), texto: txt(x?.texto, 400) || '', fonte: txt(x?.fonte, 255) })).filter((x) => x.texto);
  f.fatos = lista(o.fatos).map((x) => ({ data: txt(x?.data, 20), texto: txt(x?.texto, 1000) || '', fonte: txt(x?.fonte, 255) })).filter((x) => x.texto);
  f.valores = lista(o.valores).map((x) => ({ descricao: txt(x?.descricao, 255) || '', valor: valorNumero(x?.valor), data: txt(x?.data, 20), fonte: txt(x?.fonte, 255) })).filter((x) => x.descricao);
  if (o.vinculo && typeof o.vinculo === 'object') f.vinculo = Object.fromEntries(Object.entries(o.vinculo).map(([k, v]) => [k, txt(v, 255)]));
  if (o.triagem && typeof o.triagem === 'object') f.triagem = Object.fromEntries(Object.entries(o.triagem).map(([k, v]) => [k, simNao(v)]));
  f.pedidos_do_cliente = lista(o.pedidos_do_cliente).map((x) => txt(x, 300)).filter((x): x is string => !!x);
  f.lacunas = lista(o.lacunas).map((x) => txt(x, 300)).filter((x): x is string => !!x);
  return f;
}

// ── fontes ──────────────────────────────────────────────────────────────────

/** `muda`: fonte que cresce sempre (conversa, anotações). Entra na leitura, mas não obriga a ler tudo de novo (leituraUnica.ts). */
export interface Fonte { nome: string; texto: string; muda?: boolean }

/** Junta as fontes num texto só, cortando as grandes sem deixar nenhuma de fora. */
/** Extrato do INSS (HISCON/HISCRE): é dele que o Calculista tira contratos e descontos, então tem prioridade no espaço. */
const EXTRATO_INSS = /hiscon|hiscre|hist[oó]rico de cr[eé]ditos|extrato.{0,20}(empr[eé]stimo|consigna)/i;

/**
 * Cada fonte recebe o que precisa: as pequenas entram inteiras e o espaço que sobra vai
 * primeiro para os extratos do INSS, depois para o resto. A divisão igual (total / nº de
 * fontes) cortava os históricos de créditos do Valmirio em ~8.700 caracteres (31/10/2026).
 */
export function montarFontes(fontes: Fonte[], lim = { porFonte: 60000, total: 260000 }) {
  const lidas: string[] = [], semTexto: string[] = [];
  const blocos: string[] = [];
  const comTexto = fontes.filter((f) => { if (String(f.texto || '').trim()) return true; semTexto.push(f.nome); return false; });
  const textos = comTexto.map((f) => String(f.texto).trim());
  const extrato = comTexto.map((f, i) => EXTRATO_INSS.test(f.nome) || EXTRATO_INSS.test(textos[i].slice(0, 300)));
  const cotas = new Array<number>(comTexto.length).fill(0);
  let restante = lim.total;
  // 1º as pequenas (o que couber na parte igual de cada uma), depois os extratos, depois o resto.
  const parteIgual = Math.floor(lim.total / Math.max(1, comTexto.length));
  const fila = textos.map((t, i) => i).sort((a, b) => {
    const pa = textos[a].length <= parteIgual ? 0 : extrato[a] ? 1 : 2, pb = textos[b].length <= parteIgual ? 0 : extrato[b] ? 1 : 2;
    return pa - pb || textos[a].length - textos[b].length;
  });
  // Nenhuma fonte fica sem nada: as que ainda faltam guardam um mínimo cada.
  const minimo = Math.min(2000, parteIgual);
  for (const [k, i] of fila.entries()) {
    const reserva = (fila.length - k - 1) * minimo;
    cotas[i] = Math.max(Math.min(textos[i].length, minimo), Math.min(textos[i].length, lim.porFonte, restante - reserva));
    restante -= cotas[i];
  }
  for (const [i, f] of comTexto.entries()) {
    const t = textos[i], cota = cotas[i];
    blocos.push(`=== ${f.nome} ===\n${t.length > cota ? `${t.slice(0, cota)}\n[... trecho cortado: o documento tem ${t.length} caracteres]` : t}`);
    lidas.push(f.nome);
  }
  return { texto: blocos.join('\n\n'), lidas, semTexto };
}

// ── Dra. Helena: ficha de fatos ─────────────────────────────────────────────

/** `todasAsAcoes`: leitura única do cliente, que serve a todas as peças dele (uma por banco). */
export function promptFichaDeFatos(ctx: { area: string | null; cliente: string; casos: string[]; todasAsAcoes?: boolean }, fontesTexto: string): string {
  return `FICHA DE FATOS — você é a analista de documentos de um escritório de advocacia (área: ${ctx.area || 'não informada'}).
${ctx.todasAsAcoes
    ? `Leia TODAS as fontes abaixo (documentos, extratos, contratos, conversas de WhatsApp e relato) do(a) cliente ${ctx.cliente} e monte a ficha de fatos que vai embasar TODAS as ações dele(a): esta leitura é feita uma vez e serve a cada peça (uma por banco). Liste tudo, de todos os bancos; o sistema separa depois o que é de cada peça.
Ações do cliente:`
    : `Leia TODAS as fontes abaixo (documentos, extratos, contratos, conversas de WhatsApp e relato) do(a) cliente ${ctx.cliente} e monte a ficha de fatos que vai embasar UMA petição inicial.
Pedidos/casos reunidos nesta peça:`}
${ctx.casos.map((c) => `- ${c}`).join('\n')}

Responda SOMENTE com JSON neste formato:
{"reus":[{"nome":"...","cnpj":"...","endereco":"...","fonte":"nome da fonte"}],
 "contratos":[{"numero":"...","tipo":"emprestimo_consignado|emprestimo_pessoal|rmc|rcc|cartao_comum|refinanciamento|portabilidade|outro","banco":"...","data":"dd/mm/aaaa","valor_liberado":0,"parcela":0,"n_parcelas":0,"parcelas_pagas":0,"taxa_mensal":0,"taxa_media_mercado":0,"inicio_desconto":"mm/aaaa","fim_desconto":"mm/aaaa","situacao":"ativo|excluido|encerrado|suspenso","origem":"averbacao_nova|refinanciamento|portabilidade","motivo_exclusao":"...","contrato_origem":"...","conta_credito":{"banco":"...","agencia":"...","conta":"..."},"fonte":"..."}],
 "descontos":[{"competencia":"mm/aaaa","valor":0,"rubrica":"código e nome da rubrica, como no extrato","contrato":"nº do contrato, se o extrato mostrar","banco":"banco do desconto, se o extrato mostrar","fonte":"..."}],
 "competencias_extrato":["mm/aaaa"],
 "pagamento_beneficio":[{"banco":"...","agencia":"...","conta":"...","desde":"mm/aaaa","ate":"mm/aaaa","fonte":"..."}],
 "eventos_margem":[{"tipo":"retencao_portabilidade|disputa_margem|outro","data":"dd/mm/aaaa","bancos":["..."],"texto":"o que o documento diz","fonte":"..."}],
 "fatos":[{"data":"dd/mm/aaaa","texto":"fato objetivo","fonte":"..."}],
 "valores":[{"descricao":"...","valor":0,"data":"...","fonte":"..."}],
 "vinculo":{"empregador":"...","admissao":"...","demissao":"...","cargo":"...","salario":"...","jornada":"...","motivo_saida":"..."},
 "triagem":{"houve_saque":null,"recebeu_cartao":null,"usou_cartao":null,"assinou_termo":null,"pediu_emprestimo":null,"nunca_contratou":null,"idoso":null,"negativado":null},
 "pedidos_do_cliente":["o que o cliente quer, nas palavras dele"],
 "lacunas":["dado importante que NÃO está em nenhuma fonte"]}

Regras:
- NUNCA invente, deduza ou complete. Só o que está escrito nas fontes. Campo sem informação: null. Lista sem itens: [].
- TODO item leva "fonte" com o nome exato da fonte de onde saiu (o título depois de "===").
- "descontos": TODO desconto mensal de empréstimo ou cartão que aparece em extrato de pagamento do benefício (histórico de créditos do INSS, HISCRE), holerite ou fatura: um item por linha de desconto, em todos os meses do extrato, sem pular nenhum. O histórico de créditos NÃO mostra o banco: copie a "rubrica" exatamente como está (ex.: "216 CONSIGNACAO EMPRESTIMO BANCARIO", "217 EMPRESTIMO SOBRE A RMC", "268 CONSIGNACAO - CARTAO") e o valor; deixe "contrato" e "banco" null quando o extrato não mostrar. O sistema liga cada desconto ao contrato do extrato de empréstimos pelo valor da parcela. Dois descontos iguais no mesmo mês são dois itens. Não liste imposto de renda, pensão alimentícia nem o crédito do benefício.
- "conta_credito": a conta em que o valor do contrato foi depositado (banco, agência, conta), só se algum documento mostrar (dados de identificação do empréstimo do Meu INSS, contrato, comprovante de TED). Senão null.
- "pagamento_beneficio": o banco, a agência e a conta que pagavam o benefício, por período, como aparecem no histórico de créditos (HISCRE: "Banco", "Agência", "Conta"/"Órgão pagador", "Forma de pagamento"). Um item por troca de banco ou conta, com o 1º e o último mês.
- "eventos_margem": "Declaração de retenção de portabilidade", pedido de portabilidade recusado ou retido, dois bancos disputando a mesma margem, bloqueio ou desbloqueio de margem para outro banco. Um item por ocorrência, com a data, os bancos e o que o documento diz.
- "competencias_extrato": todos os meses (mm/aaaa) que os extratos de pagamento do benefício cobrem, com ou sem desconto. Serve para saber em que meses NÃO houve desconto.
- "contratos": TODOS os contratos das fontes, de qualquer banco, cada um com o seu banco ("banco" é obrigatório quando o documento mostra). O mesmo contrato em duas fontes aparece uma vez só (mesmo número). O sistema separa depois o que é de cada peça.
- Extrato de empréstimos do INSS (HISCON): cada contrato com nº, banco, tipo (empréstimo, RMC = reserva de margem de cartão, RCC = reserva de cartão consignado de benefício), data de inclusão, valor liberado/emprestado, valor da parcela, quantidade de parcelas, competência de início e de fim do desconto e situação. Leia TODAS as colunas da tabela (o HISCON é largo: "Início de desconto", "Fim de desconto", "Qtde. parcelas", "Data inclusão" costumam ficar à direita). "inicio_desconto" e "parcela" são essenciais para o cálculo: não os deixe null se aparecerem. Liste também os contratos EXCLUÍDOS/ENCERRADOS (o histórico inteiro, não só os ativos): é por eles que se vê o refinanciamento. "origem": como o contrato entrou ("Origem da averbação": averbação nova, refinanciamento, portabilidade); "motivo_exclusao": o motivo escrito da exclusão; "contrato_origem": o nº do contrato refinanciado ou portado, só se estiver escrito.
- Tipo do contrato: "emprestimo_consignado" quando a parcela é descontada no benefício ou na folha (inclui refinanciamento e portabilidade); "emprestimo_pessoal" quando é pago por boleto ou débito em conta (crédito pessoal, CDC); "rmc"/"rcc" para cartão consignado; "cartao_comum" para cartão de crédito sem desconto no benefício. Na dúvida, "outro".
- Taxas em % ao mês, como número (2,14% a.m. → 2.14). "taxa_media_mercado" só se alguma fonte trouxer a taxa média do Bacen.
- "triagem": responda pelas fontes (conversa e relato contam). Ex.: cliente disse que nunca recebeu o cartão → "recebeu_cartao": false. Sem informação → null.
- "vinculo" só em caso trabalhista; senão null.
- Valores em número (R$ 1.234,56 → 1234.56).

FONTES:
${fontesTexto}`;
}

// ── Cérebro: escolha do modelo pelo guia do cofre ───────────────────────────

const norm = (s: string) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

export function resumoDaFicha(f: FichaDeFatos): string {
  const linhas: string[] = [];
  if (f.reus.length) linhas.push(`Réus: ${f.reus.map((r) => r.nome).join('; ')}`);
  for (const c of f.contratos) linhas.push(`Contrato ${c.numero || 's/nº'} · ${c.tipo || 'tipo?'} · ${c.banco || ''}${c.valor_liberado ? ` · liberado ${brl(c.valor_liberado)}` : ''}${c.parcela ? ` · parcela ${brl(c.parcela)}` : ''}${c.taxa_mensal ? ` · ${c.taxa_mensal}% a.m.` : ''}${c.situacao ? ` · ${c.situacao}` : ''}`);
  const tri = Object.entries(f.triagem).filter(([, v]) => v != null).map(([k, v]) => `${k}: ${v ? 'sim' : 'não'}`);
  if (tri.length) linhas.push(`Triagem: ${tri.join(', ')}`);
  if (f.pedidos_do_cliente.length) linhas.push(`O cliente quer: ${f.pedidos_do_cliente.join('; ')}`);
  for (const x of f.fatos.slice(0, 15)) linhas.push(`Fato${x.data ? ` (${x.data})` : ''}: ${x.texto}`);
  return linhas.join('\n') || '[ficha de fatos vazia]';
}

export function promptEscolhaModelo(ctx: { area: string | null; casos: string[]; relato: string }, guia: string, itens: ItemCatalogo[], ficha: FichaDeFatos): string {
  return `ESCOLHA DO MODELO — você é o Cérebro, a biblioteca do escritório. Escolha, no cofre de peças do escritório, a estratégia e os modelos para a PETIÇÃO INICIAL deste caso, seguindo o guia do próprio escritório.

GUIA DO ESCRITÓRIO (como escolher):
${guia.slice(0, 12000) || '[sem guia para esta área: escolha pelo assunto]'}

CATÁLOGO DE PEÇAS DO COFRE (área ${ctx.area || '—'}):
${itens.slice(0, 250).map((i) => `- ${i.titulo}${i.resumo ? ` — ${String(i.resumo).replace(/\s+/g, ' ').slice(0, 220)}` : ''}`).join('\n')}

CASO (pedidos reunidos numa só peça):
${ctx.casos.map((c) => `- ${c}`).join('\n')}
${resumoDaFicha(ficha)}
Relato: ${ctx.relato.slice(0, 3000) || '—'}

Regras:
- Escolha de 1 a 2 modelos que sejam PETIÇÃO INICIAL (nunca réplica, agravo, contrarrazões ou roteiro), com o título EXATAMENTE como no catálogo.
- Siga o guia: a estratégia depende das respostas da triagem (ex.: sacou ou não o dinheiro, recebeu o cartão). Se a triagem não responde, diga isso no motivo e escolha a estratégia mais segura pelo guia.
- Se houver mais de um pedido contra o mesmo réu (ex.: RMC + RCC, empréstimo + juros), escolha modelos que, juntos, cubram todos.
- "teses": os títulos das notas de tese citadas no guia ou nos modelos que se aplicam a este caso.
Responda SOMENTE com JSON: {"estrategia":"...","modelos":["..."],"teses":["..."],"motivo":"por que, em 2 a 4 frases, citando o fato da ficha que decidiu"}`;
}

export function parseEscolha(texto: string, catalogo: ItemCatalogo[]): Escolha {
  const o = extrairJson(texto) || {};
  const porNome = new Map(catalogo.map((c) => [norm(c.titulo), c.titulo]));
  const modelos = [...new Set(lista(o.modelos).map((m) => porNome.get(norm(String(m)))).filter((m): m is string => !!m))].slice(0, 2);
  const teses = [...new Set(lista(o.teses).map((t) => txt(String(t).replace(/[[\]]/g, ''), 200)).filter((t): t is string => !!t))].slice(0, 8);
  return { estrategia: txt(o.estrategia, 200), modelos, teses, motivo: txt(o.motivo, 1500) };
}

// ── redator ─────────────────────────────────────────────────────────────────

export function blocoCalculos(c: CalculoPeca): string {
  const l: string[] = [];
  if (!c.indebito.porContrato.length) {
    l.push('SEM DESCONTOS APURADOS nos documentos: NÃO escreva "R$ 0,00" como restituição nem como valor da causa. Use [valor a apurar — juntar o histórico de créditos do INSS] e peça a exibição dos descontos pelo réu.');
  } else {
    l.push(`Repetição do indébito em dobro dos descontos dos últimos 5 anos${c.prescricao ? `, de ${mesBr(c.prescricao.corte)} em diante` : ''} (art. 42, parágrafo único, do CDC; STJ, Tema 929: sem o marco de 30/03/2021; prescrição quinquenal do art. 27 do CDC):`);
    for (const p of c.indebito.porContrato) {
      const est = c.descontos.filter((d) => d.contrato === p.contrato && /estimado/i.test(String(d.fonte || ''))).length;
      l.push(`- Contrato ${p.contrato}: ${p.meses} ${plural(p.meses, 'desconto(s)', { semNumero: true })} de ${p.periodo}${est ? ` (${est} deles estimados pela parcela do contrato, nos meses sem extrato)` : ''}, total descontado ${brl(p.descontado)}; a restituir ${brl(p.restituir)}${p.simples.meses ? ` (simples ${brl(p.simples.valor)}; em dobro ${brl(p.dobro.restituir)})` : ' (em dobro)'}.`);
    }
    l.push(`- TOTAL descontado ${brl(c.indebito.total.descontado)} · TOTAL a restituir ${brl(c.indebito.total.restituir)}.`);
  }
  if (c.prescricao?.meses) {
    l.push(`PRESCRITOS (não pedir): ${c.prescricao.meses} ${plural(c.prescricao.meses, 'desconto(s)', { semNumero: true })} anteriores a ${mesBr(c.prescricao.corte)}, ${brl(c.prescricao.descontado)} — ${c.prescricao.porContrato.map((p) => `contrato ${p.contrato}, ${p.periodo}`).join('; ')}. Peça a restituição só do período calculado acima; os fatos podem contar desde quando o desconto começou.`);
  }
  for (const j of c.juros) {
    l.push(`ARGUMENTO, NÃO É PEDIDO (sem revisão de juros, regra da Dra.) — juros do contrato ${j.contrato}: taxa contratada ${j.taxaContratadaMensal}% a.m. contra taxa média de ${j.taxaMediaMensal}% a.m. (${String(j.razao).replace('.', ',')} vezes a média). Serve para mostrar a prática abusiva; não peça a diferença nem some ao valor da causa.`);
  }
  const a = c.atualizacao;
  if (a?.dataBase) {
    l.push(`Valores atualizados até ${mesBr(a.dataBase)}, conforme a planilha de cálculos anexa (correção monetária e juros de mora desde cada desconto, Súmulas 43 e 54 do STJ: INPC e 1% a.m. até 08/2024; IPCA e Taxa Legal do Bacen a partir de 09/2024, art. 406 do Código Civil e Resolução CMN 5.171/2024):`);
    for (const p of a.porContrato) l.push(`- Contrato ${p.contrato}: a restituir ${brl(p.restituir)}; corrigido ${brl(p.corrigido)}; juros de mora ${brl(p.juros)}; total atualizado ${brl(p.total)}.`);
    l.push(`- TOTAL ATUALIZADO a restituir: ${brl(a.total.total)}.`);
  }
  const an = c.analise;
  if (an?.contratos.length) {
    const sit = { ativo: 'ainda descontando', encerrado: 'encerrado', sem_dados: 'sem dados do período' } as const;
    const pre = { nenhuma: 'tudo nos últimos 5 anos', parcial: 'parte prescrita', total: 'todo prescrito', desconhecida: 'prescrição a conferir' } as const;
    l.push('ANÁLISE DOS CONTRATOS (feita pelo sistema):');
    for (const a of an.contratos) l.push(`- ${a.contrato}${a.banco ? ` (${a.banco})` : ''}: ${sit[a.situacao]}${a.inicio ? `, desconta desde ${mesBr(a.inicio)}` : ''}${a.situacao === 'encerrado' && a.fim ? ` até ${mesBr(a.fim)}` : ''}; ${pre[a.prescricao]}; ${TEXTO_DOCUMENTO[a.documento]}.`);
    for (const cad of an.cadeias) l.push(`- Cadeia de refinanciamento${cad.ativa ? ' (ainda ativa)' : ''}: ${cad.texto}.`);
    if (an.pedidos.length) {
      l.push('PEDIDOS QUE OS DADOS EXIGEM (todos devem estar em DOS PEDIDOS, além dos de praxe do modelo):');
      for (const p of an.pedidos) l.push(`- ${p}`);
    }
  }
  const v = c.valorDaCausa;
  if (v.danoMoral != null) l.push(`DANO MORAL: pedir ${brl(v.danoMoral)} (padrão do escritório para descontos de banco no benefício do INSS).`);
  const dano = v.danoMoral != null ? brl(v.danoMoral) : '[valor do dano moral]';
  if (!(v.total - (v.danoMoral || 0))) { l.push(`VALOR DA CAUSA: [valor a apurar] + ${dano} — sem descontos apurados, não use R$ 0,00.`); return l.join('\n'); }
  const teto = an?.contratos.length ? avisoTetoJuizado(v.total, an.mesBase) : null;
  if (teto) l.push(`ATENÇÃO — TETO DO JUIZADO: ${teto} Não decida: escreva [renúncia ao excedente do teto do Juizado — a Dra. confirma].`);
  l.push(`VALOR DA CAUSA: ${brl(v.total)}${v.danoMoral == null ? ' + [valor do dano moral] (somar o dano moral pedido ao valor da causa)' : ''} = restituição${a?.dataBase ? ' atualizada' : ''} ${brl(v.restituicao)}${v.jurosPagosAMais ? ` + juros pagos a mais ${brl(v.jurosPagosAMais)}` : ''}${v.danoMoral != null ? ` + dano moral ${brl(v.danoMoral)}` : ''}.`);
  return l.join('\n');
}

export interface DossieRedacao {
  qualificacao: string; area: string | null; advogada: string;
  casos: Array<{ id: number; titulo: string | null }>;
  partesContrarias: Parte[];
  ficha: FichaDeFatos; calculo: CalculoPeca; fontesTexto: string;
  escolha: Escolha; modelos: Array<{ titulo: string; conteudo: string | null }>; teses: Array<{ titulo: string; texto: string }>;
  fundamentos: string; relato: string;
  /** Regras aprendidas com as correções da Dra. */
  regras?: string[];
  /** Contratos lidos nos documentos que NÃO são desta peça (outro banco, outra tese ou decisão da Dra.). */
  fora?: Array<{ contrato: ContratoFicha; motivo: string }>;
}

const linhaFora = (f: { contrato: ContratoFicha; motivo: string }) =>
  `${f.contrato.numero || 's/nº'} · ${f.contrato.tipo || 'tipo?'} · ${f.contrato.banco || 'banco não identificado'} — ${f.motivo}`;

/**
 * Ações contra banco (Jessica, 11/12/2026): "todos os processos desse âmbito são consumidor e
 * juizado, não é civil, a responsabilidade é sempre do banco".
 */
export const REGRA_CONSUMO = 'RELAÇÃO DE CONSUMO E JUIZADO (regra fixa do escritório para ação contra banco): a ação é de CONSUMIDOR, no JUIZADO ESPECIAL CÍVEL (Lei 9.099/95), nunca vara cível (Justiça Comum só quando a advogada indicar) nem tese de responsabilidade civil comum. O CDC se aplica aos bancos (Súmula 297 do STJ) e a responsabilidade do banco é OBJETIVA (art. 14 do CDC): responde pela falha do serviço e pela fraude de terceiro, que é fortuito interno (Súmula 479 do STJ), sem discutir culpa do(a) autor(a). O Código Civil entra só para correção monetária e juros. O valor da causa respeita o teto de 40 salários mínimos (art. 3º, I, da Lei 9.099/95). PEDIDOS (regra da Dra. Letícia): SOMENTE gratuidade da justiça, tutela de urgência, citação, inversão do ônus da prova, declaração de inexistência de relação jurídica, restituição em dobro, dano moral e custas/honorários em caso de recurso. NUNCA inclua pedido subsidiário que admita a validade do contrato (revisão, compensação ou similar) nem frases como "ainda que se considerasse alguma das operações". Práticas abusivas (portabilidade com refinanciamento, seguro embutido, taxa acima da média) entram como argumento direto em DO DIREITO, sem condicionar à validade do contrato. Sem a seção DAS PROVAS.';
const ehConsumo = (d: DossieRedacao) => /consum/i.test(String(d.area || '')) || d.ficha.contratos.length > 0;

export function montarPromptRedacao(d: DossieRedacao): string {
  const varios = d.casos.length > 1;
  const json = (o: unknown) => JSON.stringify(o);
  return `Você é advogado(a) brasileiro(a), redator(a) de peças, minucioso(a). Redija uma PETIÇÃO INICIAL completa e profissional, pronta para a revisão final da advogada.

${varios ? `ATENÇÃO — PEDIDOS REUNIDOS: estes ${d.casos.length} casos são do mesmo cliente contra a mesma parte contrária. Redija UMA ÚNICA petição inicial que cubra TODOS os pedidos, com os fatos e os pedidos de cada um:\n${d.casos.map((c) => `- Caso #${c.id}: ${c.titulo || 'sem título'}`).join('\n')}\n` : `CASO #${d.casos[0]?.id}: ${d.casos[0]?.titulo || 'sem título'}\n`}
REGRAS ANTI-INVENÇÃO (obrigatórias):
- Use SOMENTE os fatos da FICHA DE FATOS, do relato e das fontes. Nada de inventar, deduzir ou "corrigir" dados.
- Nunca crie números (CPF, CNPJ, contrato, benefício, processo, datas, valores). O que faltar vai em [colchete indicando o dado a preencher].
- Dados da parte contrária só se constarem de documento ou do cadastro abaixo; o que vier só do relato vai como alegação, marcado "[a comprovar — não consta em documento]".
- Os CÁLCULOS abaixo foram feitos pelo sistema a partir dos documentos: use exatamente estes valores, sem recalcular nem arredondar, numa seção "DOS CÁLCULOS" e nos pedidos. Onde o cálculo indica [colchete], mantenha o colchete.${d.calculo.atualizacao?.dataBase ? '\n- Os valores atualizados vêm da PLANILHA DE CÁLCULOS que acompanha a petição: na seção "DOS CÁLCULOS", diga que o detalhamento mês a mês está na planilha anexa e liste-a em "DAS PROVAS"/documentos.' : ''}
- Cite leis e súmulas só da lista de FUNDAMENTOS VERIFICADOS ou das teses do escritório; qualquer outra citação vai marcada [conferir].
- A peça é DESTE caso, não do modelo: em DOS FATOS, conte a história do cliente com os dados concretos da ficha e dos cálculos (quem é, o benefício e o valor, cada contrato com número, banco, data, valor e parcela, desde quando descontam, quantos meses, quanto já foi descontado, o que o cliente diz). Os descontos mês a mês estão apurados nos CÁLCULOS: nunca diga que os documentos "não individualizam" os descontos quando o cálculo os traz. Em DOS CÁLCULOS, uma tabela por contrato (período, nº de descontos, total descontado, a restituir em dobro, total atualizado). Não repita a mesma ressalva em várias seções.
- Os "avisos" das lacunas são para a equipe conferir: não os transcreva como texto da peça.
- Siga a ESTRATÉGIA escolhida e use os MODELOS DO ESCRITÓRIO como referência de estrutura, teses e estilo — adapte aos fatos; nunca copie nomes, números ou valores do modelo.

${ehConsumo(d) ? `${REGRA_CONSUMO}\n\n` : ''}${d.regras?.length ? `REGRAS DO ESCRITÓRIO (aprendidas com as correções da advogada; valem acima do modelo):\n${d.regras.map((r) => `- ${r}`).join('\n')}\n\n` : ''}${regraEnderecamento(d.area) ? `${regraEnderecamento(d.area)}\n\n` : ''}Estrutura: endereçamento ao juízo competente; qualificação do autor; qualificação do(s) réu(s); DOS FATOS (cronológico, cada fato com a prova que o sustenta, ex.: "conforme extrato do INSS anexo"); DO DIREITO (teses do escritório e fundamentos verificados); DOS CÁLCULOS; DA TUTELA DE URGÊNCIA (se cabível pelos fatos); DOS PEDIDOS (com os valores calculados); DAS PROVAS; DO VALOR DA CAUSA; fecho. Português jurídico formal.

QUALIFICAÇÃO DO AUTOR (cadastro):
${d.qualificacao}
Área: ${d.area || '[área]'} · Advogada subscritora: ${d.advogada}

PARTE(S) CONTRÁRIA(S) (cadastro do caso):
${d.partesContrarias.length ? d.partesContrarias.map((p) => `- ${p.nome}${p.cpf_cnpj ? ` · CPF/CNPJ ${p.cpf_cnpj}` : ''}`).join('\n') : '- [não cadastrada: usar o que constar dos documentos]'}

ESTRATÉGIA (escolhida pelo Cérebro com o guia do escritório): ${d.escolha.estrategia || '[não definida]'}
Motivo: ${d.escolha.motivo || '—'}

FICHA DE FATOS (extraída das fontes pela analista; cada item com a fonte):
${json({ reus: d.ficha.reus, contratos: d.ficha.contratos, fatos: d.ficha.fatos, valores: d.ficha.valores, vinculo: d.ficha.vinculo, triagem: d.ficha.triagem, pedidos_do_cliente: d.ficha.pedidos_do_cliente })}
Lacunas (dados que não estão nas fontes — usar [colchete]): ${[...d.ficha.lacunas, ...d.calculo.avisos].join(' | ') || 'nenhuma'}

${d.fora?.length ? `CONTRATOS QUE NÃO SÃO DESTA PEÇA (aparecem nas fontes, mas são de outro banco, de outra tese ou a advogada tirou): NÃO mencione, não descreva e não peça nada sobre eles, nem como "o documento indica". A peça trata só dos contratos da FICHA DE FATOS.\n${d.fora.map((f) => `- ${linhaFora(f)}`).join('\n')}\n\n` : ''}CÁLCULOS (feitos pelo sistema — use exatamente):
${blocoCalculos(d.calculo)}

RELATO DO CLIENTE:
${d.relato.slice(0, 8000) || '[sem relato cadastrado]'}
${d.modelos.map((m) => `\nMODELO DO ESCRITÓRIO — ${m.titulo}:\n${String(m.conteudo || '[modelo sem texto]').slice(0, 25000)}`).join('\n')}
${d.teses.map((t) => `\nTESE DO ESCRITÓRIO — ${t.titulo}:\n${t.texto.slice(0, 6000)}`).join('\n')}
${d.fundamentos}

TRECHOS DAS FONTES (para citar as provas):
${d.fontesTexto.slice(0, 60000)}`;
}

// ── conferência e dossiê ────────────────────────────────────────────────────

const semRS = (n: number) => brl(n).replace('R$ ', '');

export function conferirValores(peticao: string, c: CalculoPeca): Array<{ rotulo: string; valor: number; presente: boolean }> {
  const t = String(peticao || '');
  const itens: Array<{ rotulo: string; valor: number }> = [];
  if (c.indebito.total.restituir > 0) itens.push({ rotulo: 'Total a restituir', valor: c.indebito.total.restituir });
  if (c.valorDaCausa.jurosPagosAMais > 0) itens.push({ rotulo: 'Juros pagos a mais', valor: c.valorDaCausa.jurosPagosAMais });
  if (c.valorDaCausa.danoMoral) itens.push({ rotulo: 'Dano moral (padrão)', valor: c.valorDaCausa.danoMoral });
  if (c.atualizacao?.dataBase && c.atualizacao.total.total > 0) itens.push({ rotulo: 'Total atualizado (planilha)', valor: c.atualizacao.total.total });
  if (c.valorDaCausa.total > 0) itens.push({ rotulo: 'Valor da causa (calculado)', valor: c.valorDaCausa.total });
  return itens.map((i) => ({ ...i, presente: t.includes(semRS(i.valor)) }));
}

export function relatorioDossie(d: {
  cliente: string; casos: Array<{ id: number; titulo: string | null }>; lidas: string[]; semTexto: string[];
  ficha: FichaDeFatos; calculo: CalculoPeca; escolha: Escolha; conferencia: ReturnType<typeof conferirValores>;
  fora?: Array<{ contrato: ContratoFicha; motivo: string }>;
}): string {
  const l: string[] = [`# Dossiê da peça — ${d.cliente}`, ''];
  l.push('Como a petição foi montada: o que os agentes leram, o que calcularam e por que escolheram o modelo.', '');
  l.push('## Casos nesta peça');
  for (const c of d.casos) l.push(`- #${c.id} — ${c.titulo || 'sem título'}`);
  if (d.casos.length > 1) l.push('', 'Mesmo cliente e mesma parte contrária: os pedidos foram reunidos numa única petição inicial.');
  l.push('', `## Fontes lidas pela Dra. Helena (${d.lidas.length})`);
  for (const f of d.lidas) l.push(`- ${f}`);
  if (d.semTexto.length) { l.push('', '**Não foi possível ler (conferir à mão):**'); for (const f of d.semTexto) l.push(`- ${f}`); }
  l.push('', '## Estratégia e modelo (Cérebro)');
  l.push(`- Estratégia: ${d.escolha.estrategia || 'não definida'}`);
  l.push(`- Modelos do cofre: ${d.escolha.modelos.join('; ') || 'nenhum encontrado'}`);
  if (d.escolha.teses.length) l.push(`- Teses: ${d.escolha.teses.join('; ')}`);
  if (d.escolha.motivo) l.push(`- Motivo: ${d.escolha.motivo}`);
  const f = d.ficha;
  l.push('', '## Ficha de fatos');
  for (const r of f.reus) l.push(`- Réu: ${r.nome}${r.cnpj ? ` · ${r.cnpj}` : ''} _(fonte: ${r.fonte || '—'})_`);
  if (f.contratos.length) {
    l.push('', '| Contrato | Tipo | Banco | Liberado | Parcela | Parcelas | Taxa a.m. | Fonte |', '|---|---|---|---|---|---|---|---|');
    for (const c of f.contratos) l.push(`| ${c.numero || '—'} | ${c.tipo || '—'} | ${c.banco || '—'} | ${c.valor_liberado != null ? brl(c.valor_liberado) : '—'} | ${c.parcela != null ? brl(c.parcela) : '—'} | ${c.n_parcelas ?? '—'} | ${c.taxa_mensal != null ? `${c.taxa_mensal}%` : '—'} | ${c.fonte || '—'} |`);
  }
  if (d.fora?.length) {
    l.push('', `**Ficaram fora desta peça (${d.fora.length})** — para mudar, use "Contratos nos documentos" na aba Caso da mesa:`);
    for (const x of d.fora) l.push(`- ${linhaFora(x)}`);
  }
  if (f.descontos.length) l.push('', `Descontos lidos nos extratos: ${f.descontos.length}.`);
  for (const x of f.fatos.slice(0, 30)) l.push(`- ${x.data ? `${x.data}: ` : ''}${x.texto} _(fonte: ${x.fonte || '—'})_`);
  const tri = Object.entries(f.triagem).filter(([, v]) => v != null);
  if (tri.length) l.push('', `Triagem: ${tri.map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v ? 'sim' : 'não'}`).join(' · ')}`);
  l.push('', '## Cálculos (feitos pelo sistema)', blocoCalculos(d.calculo));
  if (d.calculo.atualizacao) l.push('', 'Detalhe mês a mês, com os índices usados, na "Planilha de cálculos" (aba Cálculos da mesa; o .xlsx é para anexar à petição).');
  const pend = [...f.lacunas, ...d.calculo.avisos];
  if (pend.length) { l.push('', '## Faltando ou a conferir'); for (const p of pend) l.push(`- ${p}`); }
  if (d.conferencia.length) {
    l.push('', '## Conferência da peça');
    for (const c of d.conferencia) l.push(`- ${c.presente ? '✓' : '✗'} ${c.rotulo}: ${brl(c.valor)}${c.presente ? '' : ' — NÃO aparece na peça; conferir'}`);
  }
  return l.join('\n');
}
