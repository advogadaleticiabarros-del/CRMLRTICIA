/**
 * Peças do meio do processo pelo Claude (17/12/2026, Fase 2 do MCP jurídico).
 *
 * Mesmo desenho da inicial bancária: o CRM prepara, sem IA, tudo o que a peça
 * precisa e o Claude só redige. Aqui ficam as regras puras:
 *  - PECAS: cada tipo de peça (réplica, contrarrazões, recursos, embargos,
 *    manifestação...) com prazo e fundamento por rito, estrutura e cuidados;
 *  - tipoDaPeca: o tipo a partir do ato da intimação (analisarPrazoIntimacao);
 *  - classificarDocumento: o que é cada documento do caso (contestação do réu,
 *    sentença, recurso da outra parte, minuta da IA...);
 *  - DEFESAS_BANCARIAS e detectarDefesas: as defesas que os bancos repetem nas
 *    contestações e a resposta do escritório a cada uma. Base SUGERIDA: só vira
 *    resposta do escritório quando a Dra. aprova (tabela defesas_reu); cada
 *    citação passa pelo crm_conferir_citacoes antes de ir para a peça.
 */

export type Rito = 'juizado' | 'trabalho' | 'cpc';
export type TipoPeca =
  | 'replica' | 'contrarrazoes' | 'recurso_inominado' | 'apelacao' | 'embargos_declaracao' | 'recurso_ordinario'
  | 'recurso_revista' | 'agravo_instrumento' | 'manifestacao' | 'impugnacao_laudo' | 'contestacao' | 'cumprimento_sentenca';
export type TipoDocumento = 'contestacao' | 'sentenca' | 'acordao' | 'recurso' | 'inicial' | 'decisao' | 'laudo' | 'minuta_ia' | 'outro';

interface PrazoRito { dias: number | null; fundamento: string }
export interface Peca {
  nome: string;
  prazo: Partial<Record<Rito, PrazoRito>>;
  /** Qual documento da outra parte ou do juízo a peça responde. */
  responde: TipoDocumento | null;
  estrutura: string[];
  cuidados: string[];
}

const SEM_PRAZO_LEGAL = 'O prazo é o fixado pelo juízo; sem prazo fixado, 5 dias (CPC, art. 218, §3º).';

export const PECAS: Record<TipoPeca, Peca> = {
  replica: {
    nome: 'Réplica (manifestação sobre a contestação)',
    prazo: {
      cpc: { dias: 15, fundamento: 'CPC, arts. 350 e 351 (15 dias úteis)' },
      juizado: { dias: null, fundamento: 'No Juizado não há réplica obrigatória: responde-se quando o juízo abrir prazo para manifestação sobre a contestação. ' + SEM_PRAZO_LEGAL },
      trabalho: { dias: null, fundamento: 'Na Justiça do Trabalho, o prazo para manifestação sobre a defesa e os documentos é o fixado pelo juízo.' },
    },
    responde: 'contestacao',
    estrutura: [
      'Endereçamento ao juízo e identificação do processo; "vem, no prazo legal, apresentar RÉPLICA à contestação".',
      'Síntese da contestação em poucas linhas (o que o réu alegou, sem repetir os fatos da inicial).',
      'Preliminares e prejudiciais do réu, uma a uma, cada uma rebatida em item próprio.',
      'Mérito: quadro "o réu alega / a resposta / a prova", na ordem da contestação.',
      'Impugnação específica dos documentos juntados pelo réu (CPC, art. 436), apontando as inconsistências.',
      'Reiteração dos pedidos da inicial e, se for o caso, do ônus da prova do réu.',
      'Fecho com local, data e assinatura.',
    ],
    cuidados: [
      'Não repetir a inicial: responder só o que o réu trouxe.',
      'Todo documento novo do réu precisa ser impugnado de forma específica, senão vale como aceito (CPC, art. 411, III, e art. 436).',
      'Na ação bancária, seguir crm_regras_acao_bancaria (linguagem cautelosa, tese da ausência de prova de contratação válida, pedidos da lista fechada).',
      'Não trazer pedido novo (CPC, art. 329).',
    ],
  },
  contrarrazoes: {
    nome: 'Contrarrazões',
    prazo: {
      cpc: { dias: 15, fundamento: 'CPC, art. 1.010, §1º (15 dias úteis)' },
      juizado: { dias: 10, fundamento: 'Lei 9.099/1995, art. 42, §2º (10 dias)' },
      trabalho: { dias: 8, fundamento: 'CLT, art. 900 (8 dias)' },
    },
    responde: 'recurso',
    estrutura: [
      'Petição de juntada ao juízo de origem e razões dirigidas à Turma ou ao Tribunal.',
      'Preliminares de não conhecimento do recurso, quando houver (intempestividade, falta de preparo, falta de impugnação específica, inovação recursal).',
      'Mérito: defesa dos fundamentos da decisão, ponto a ponto contra as razões do recorrente.',
      'Pedido: não conhecimento ou não provimento, com a manutenção da decisão.',
    ],
    cuidados: [
      'Conferir tempestividade e preparo do recurso da outra parte antes do mérito.',
      'Nas contrarrazões não se pede a reforma do que perdemos: para isso, recurso próprio ou adesivo (CPC, art. 997).',
    ],
  },
  recurso_inominado: {
    nome: 'Recurso inominado',
    prazo: { juizado: { dias: 10, fundamento: 'Lei 9.099/1995, art. 42 (10 dias) e art. 12-A (dias úteis)' } },
    responde: 'sentenca',
    estrutura: [
      'Petição de interposição ao juízo do Juizado e razões à Turma Recursal.',
      'Tempestividade e preparo (ou pedido de gratuidade).',
      'Síntese da sentença e dos pontos recorridos.',
      'Razões: o erro da sentença em cada ponto, com a prova dos autos.',
      'Pedido de reforma, item por item.',
    ],
    cuidados: [
      'Preparo nas 48 horas seguintes à interposição, sem nova intimação (Lei 9.099/1995, art. 42, §1º); sem ele, deserção. Com gratuidade, pedir ou reiterar no recurso.',
      'Recorrer só do que perdemos; não discutir o que foi ganho.',
    ],
  },
  apelacao: {
    nome: 'Apelação',
    prazo: { cpc: { dias: 15, fundamento: 'CPC, art. 1.003, §5º (15 dias úteis), e arts. 1.009 e 1.010' } },
    responde: 'sentenca',
    estrutura: [
      'Petição de interposição ao juízo de origem e razões ao Tribunal.',
      'Tempestividade, preparo (ou gratuidade) e cabimento.',
      'Exposição do fato e do direito, razões do pedido de reforma ou de invalidação (CPC, art. 1.010, II e III).',
      'Pedido de nova decisão (CPC, art. 1.010, IV).',
    ],
    cuidados: ['Impugnar especificamente os fundamentos da sentença (princípio da dialeticidade).', 'Preparo comprovado no ato da interposição (CPC, art. 1.007), salvo gratuidade.'],
  },
  embargos_declaracao: {
    nome: 'Embargos de declaração',
    prazo: {
      cpc: { dias: 5, fundamento: 'CPC, art. 1.023 (5 dias úteis)' },
      juizado: { dias: 5, fundamento: 'Lei 9.099/1995, arts. 48 e 49 (5 dias)' },
      trabalho: { dias: 5, fundamento: 'CLT, art. 897-A (5 dias)' },
    },
    responde: 'decisao',
    estrutura: [
      'Endereçamento ao próprio juízo que decidiu.',
      'Indicação precisa do ponto omisso, contraditório, obscuro ou do erro material (CPC, art. 1.022).',
      'Pedido de integração da decisão e, se for o caso, de efeito modificativo, com prequestionamento.',
    ],
    cuidados: ['Não usar para rediscutir o mérito: embargos protelatórios geram multa (CPC, art. 1.026, §2º).', 'Os embargos interrompem o prazo dos outros recursos (CPC, art. 1.026; Lei 9.099/1995, art. 50).'],
  },
  recurso_ordinario: {
    nome: 'Recurso ordinário',
    prazo: { trabalho: { dias: 8, fundamento: 'CLT, art. 895, I (8 dias) e art. 775 (dias úteis)' } },
    responde: 'sentenca',
    estrutura: ['Petição de interposição à Vara e razões ao TRT.', 'Pressupostos (tempestividade, preparo: custas e depósito recursal, quando devidos).', 'Razões por capítulo da sentença.', 'Pedido de reforma.'],
    cuidados: ['Recorrente empregado com gratuidade não paga custas; depósito recursal é do empregador.', 'Impugnar cada capítulo de forma específica.'],
  },
  recurso_revista: {
    nome: 'Recurso de revista',
    prazo: { trabalho: { dias: 8, fundamento: 'CLT, art. 896 (8 dias)' } },
    responde: 'acordao',
    estrutura: ['Petição ao Presidente do TRT e razões ao TST.', 'Transcendência (CLT, art. 896-A).', 'Para cada tema: trecho do acórdão que prequestiona, dispositivo violado ou divergência, e cotejo analítico (CLT, art. 896, §1º-A).', 'Pedido de reforma.'],
    cuidados: ['Sem a transcrição do trecho do acórdão e o cotejo, o recurso não é conhecido (CLT, art. 896, §1º-A).', 'Não cabe reexame de fatos e provas (Súmula 126 do TST).'],
  },
  agravo_instrumento: {
    nome: 'Agravo de instrumento',
    prazo: {
      cpc: { dias: 15, fundamento: 'CPC, arts. 1.003, §5º, 1.015 e 1.016 (15 dias úteis)' },
      trabalho: { dias: 8, fundamento: 'CLT, art. 897, b (8 dias), contra a decisão que nega seguimento a recurso' },
    },
    responde: 'decisao',
    estrutura: ['Petição dirigida diretamente ao Tribunal (CPC, art. 1.016).', 'Cabimento (rol do CPC, art. 1.015).', 'Razões e pedido de reforma, com pedido de efeito suspensivo ou ativo quando urgente (CPC, art. 1.019, I).', 'Peças obrigatórias, se os autos não forem eletrônicos (CPC, art. 1.017).'],
    cuidados: ['Conferir se a decisão está no rol do art. 1.015 do CPC.', 'Na Justiça do Trabalho, o agravo de instrumento serve só para destrancar recurso.'],
  },
  manifestacao: {
    nome: 'Manifestação / cumprimento de despacho',
    prazo: {
      cpc: { dias: null, fundamento: SEM_PRAZO_LEGAL },
      juizado: { dias: null, fundamento: SEM_PRAZO_LEGAL },
      trabalho: { dias: null, fundamento: 'O prazo é o fixado pelo juízo.' },
    },
    responde: 'decisao',
    estrutura: ['Endereçamento e identificação do processo.', 'O que o despacho determinou, em uma linha.', 'O cumprimento ou a manifestação, objetiva.', 'Pedido de prosseguimento.'],
    cuidados: ['Responder exatamente o que foi pedido, sem rediscutir o mérito.'],
  },
  impugnacao_laudo: {
    nome: 'Manifestação sobre o laudo pericial',
    prazo: { cpc: { dias: 15, fundamento: 'CPC, art. 477, §1º (15 dias úteis)' }, trabalho: { dias: null, fundamento: 'O prazo é o fixado pelo juízo.' } },
    responde: 'laudo',
    estrutura: ['Concordância ou impugnação, ponto a ponto do laudo.', 'Pedido de esclarecimentos ao perito (CPC, art. 477, §2º) ou de nova perícia (art. 480), quando for o caso.'],
    cuidados: ['Quesitos complementares precisam ser objetivos e ligados ao objeto da perícia.'],
  },
  contestacao: {
    nome: 'Contestação',
    prazo: {
      cpc: { dias: 15, fundamento: 'CPC, art. 335 (15 dias úteis)' },
      juizado: { dias: null, fundamento: 'Lei 9.099/1995, art. 30: a defesa é apresentada até a audiência de instrução.' },
      trabalho: { dias: null, fundamento: 'CLT, art. 847: a defesa é apresentada na audiência (no PJe, até a audiência).' },
    },
    responde: 'inicial',
    estrutura: ['Preliminares (CPC, art. 337).', 'Prejudiciais de mérito (prescrição, decadência).', 'Mérito: impugnação específica de cada fato (CPC, art. 341).', 'Provas e pedidos.'],
    cuidados: ['Fato não impugnado de forma específica se presume verdadeiro (CPC, art. 341).', 'Toda a defesa vai na contestação (princípio da eventualidade, CPC, art. 336).'],
  },
  cumprimento_sentenca: {
    nome: 'Cumprimento de sentença',
    prazo: { cpc: { dias: null, fundamento: 'Depois do trânsito em julgado, a requerimento (CPC, art. 523).' }, juizado: { dias: null, fundamento: 'Lei 9.099/1995, art. 52.' } },
    responde: 'sentenca',
    estrutura: ['Requerimento com o demonstrativo do débito atualizado (CPC, art. 524).', 'Intimação do devedor para pagar em 15 dias, sob multa de 10% e honorários de 10% (CPC, art. 523, §1º).', 'Pedidos de penhora, se não houver pagamento.'],
    cuidados: ['Os valores vêm do cálculo do CRM, nunca de memória.'],
  },
};

const semAcento = (s: string) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** O tipo de peça a partir do ato da intimação ("Recurso inominado", "Réplica", "Cumprir / manifestar"...). */
export function tipoDaPeca(ato: string | null | undefined, rito: Rito): TipoPeca {
  const a = semAcento(ato || '');
  if (/contrarraz|contraminuta/.test(a)) return 'contrarrazoes';
  if (/embargos de declara|embargos declarat/.test(a)) return 'embargos_declaracao';
  if (/manifestar sobre os embargos/.test(a)) return 'contrarrazoes';
  if (/inominado/.test(a)) return 'recurso_inominado';
  if (/recurso ordinario/.test(a)) return 'recurso_ordinario';
  if (/revista/.test(a)) return 'recurso_revista';
  if (/agravo/.test(a)) return 'agravo_instrumento';
  if (/apela/.test(a)) return 'apelacao';
  if (/replica|impugna\w* (a|da) contesta|sobre a contesta/.test(a)) return 'replica';
  if (/laudo|pericia/.test(a)) return 'impugnacao_laudo';
  if (/contesta|defesa|citacao/.test(a)) return 'contestacao';
  if (/cumprimento de sentenca|execucao/.test(a)) return 'cumprimento_sentenca';
  if (/recurso/.test(a)) return rito === 'juizado' ? 'recurso_inominado' : rito === 'trabalho' ? 'recurso_ordinario' : 'apelacao';
  return 'manifestacao';
}

/** O que é o documento, pelo nome e pelo começo do texto. Minuta da IA nunca conta como peça da parte. */
export function classificarDocumento(nome: string, inicio: string, tipo?: string | null): TipoDocumento {
  const n = semAcento(nome);
  if (tipo === 'ia' || /^(minuta|revisao da peticao)/.test(n)) return 'minuta_ia';
  const t = semAcento(String(inicio || '').slice(0, 3000));
  const tudo = `${n} ${t}`;
  if (/\bcontestacao\b|apresentar (sua )?contestacao|vem.{0,80}contestar|defesa (escrita|previa)/.test(tudo)) return 'contestacao';
  if (/contrarrazoes|recurso inominado|razoes (do|de) recurso|recurso ordinario|apelacao|razoes recursais/.test(tudo) && !/\bsentenca\b.{0,40}(julgo|ante o exposto)/.test(t)) return 'recurso';
  if (/\bacordao\b|acordam os/.test(tudo)) return 'acordao';
  if (/\bsentenca\b|julgo (parcialmente )?(im)?procedente|julgo extinto|resolvo o merito/.test(tudo)) return 'sentenca';
  if (/laudo pericial|\blaudo\b/.test(n)) return 'laudo';
  if (/peticao inicial|\binicial\b|vem propor|vem.{0,60}ajuizar/.test(tudo)) return 'inicial';
  if (/\bdecisao\b|\bdespacho\b|defiro|indefiro/.test(tudo)) return 'decisao';
  return 'outro';
}

export interface Defesa {
  chave: string;
  area: string;
  titulo: string;
  /** Sinais no texto da contestação (sem acento, minúsculas). */
  sinais: RegExp[];
  resposta: string;
  fundamentos: string[];
}

/**
 * Defesas que os bancos repetem nas contestações de ação de consignado, e a
 * resposta na linha do escritório (tese: ausência de prova de contratação
 * válida, ônus do banco). SUGERIDAS: a Dra. aprova ou ajusta (defesas_reu).
 */
export const DEFESAS_BANCARIAS: Defesa[] = [
  {
    chave: 'contrato_assinado', area: 'consumidor', titulo: 'Contratação regular, com contrato assinado',
    sinais: [/contrat\w* (foi )?(regularmente|devidamente|validamente) (firmad|celebrad|assinad|contratad)/, /contrato (devidamente )?assinado/, /regularidade da contratacao/, /livre e espontanea vontade/],
    resposta: 'A juntada de um instrumento não prova contratação válida. Impugnada a autenticidade da assinatura, cabe a quem produziu o documento provar que ela é verdadeira (Tema 1.061 do STJ; CPC, art. 429, II). O documento do réu é impugnado de forma específica, com as inconsistências apontadas (CPC, art. 436). Na relação de consumo, o ônus é do banco (CDC, art. 6º, VIII, e art. 14, §3º).',
    fundamentos: ['CPC, art. 429, II', 'CPC, art. 436', 'CDC, art. 6º, VIII', 'CDC, art. 14, §3º', 'STJ, Tema repetitivo 1.061'],
  },
  {
    chave: 'biometria_assinatura_eletronica', area: 'consumidor', titulo: 'Biometria facial, selfie ou assinatura eletrônica',
    sinais: [/biometria/, /selfie/, /reconhecimento facial/, /assinatura (eletronica|digital)/, /geolocaliza/, /endereco (de )?ip\b/, /dossie (de|da) contratacao/],
    resposta: 'Foto ou selfie isolada não prova manifestação de vontade para aquela operação. O réu não trouxe o dossiê técnico completo (data e hora, IP, geolocalização, identificação do aparelho, trilha da assinatura), e as inconsistências do próprio documento afastam a presunção de validade. Assinatura eletrônica fora da ICP-Brasil só vale se admitida pela parte a quem é oposta (MP 2.200-2/2001, art. 10, §2º), o que não ocorre aqui.',
    fundamentos: ['MP 2.200-2/2001, art. 10, §2º', 'CPC, art. 429, II', 'CDC, art. 6º, VIII'],
  },
  {
    chave: 'credito_em_conta', area: 'consumidor', titulo: 'O valor foi creditado na conta da parte autora',
    sinais: [/(valor|quantia|montante) (foi )?(creditad|depositad|disponibilizad|liberad)/, /\bted\b/, /comprovante de (transferencia|credito|deposito)/, /usufruiu|se beneficiou|utilizou o (valor|credito)/],
    resposta: 'Crédito feito pelo banco por conta própria não substitui o consentimento. Produto ou crédito enviado sem solicitação equipara-se a amostra grátis (CDC, art. 39, III e parágrafo único). O comprovante juntado não identifica a solicitação da parte autora, e a conta e a data devem ser conferidas contra o extrato do benefício.',
    fundamentos: ['CDC, art. 39, III e parágrafo único'],
  },
  {
    chave: 'prescricao', area: 'consumidor', titulo: 'Prescrição',
    sinais: [/prescricao/, /prescrit/],
    resposta: 'A pretensão decorre de fato do serviço e prescreve em 5 anos (CDC, art. 27). Os descontos são de trato sucessivo: o prazo corre de cada desconto. A ação já limita a restituição aos últimos 5 anos antes do ajuizamento.',
    fundamentos: ['CDC, art. 27'],
  },
  {
    chave: 'decadencia', area: 'consumidor', titulo: 'Decadência (CDC, art. 26)',
    sinais: [/decadencia/, /decai/, /art\.? 26 do (cdc|codigo de defesa)/],
    resposta: 'Não se trata de vício do produto ou do serviço (CDC, art. 26), e sim de inexistência de relação jurídica e de fato do serviço, sujeitos ao prazo do art. 27 do CDC.',
    fundamentos: ['CDC, art. 26', 'CDC, art. 27'],
  },
  {
    chave: 'incompetencia_juizado_pericia', area: 'consumidor', titulo: 'Incompetência do Juizado por complexidade ou necessidade de perícia',
    sinais: [/incompetencia (absoluta )?do (juizado|juizo)/, /complexidade da (causa|materia)/, /pericia grafotecnica/, /necessidade de pericia/],
    resposta: 'A complexidade se mede pelo objeto da prova (Enunciado 54 do FONAJE). A prova aqui é documental e o ônus de provar a contratação é do réu. A assinatura eletrônica e a biometria se conferem pelos registros técnicos que o próprio banco tem, sem perícia grafotécnica.',
    fundamentos: ['Lei 9.099/1995, art. 3º', 'Enunciado 54 do FONAJE'],
  },
  {
    chave: 'falta_interesse_agir', area: 'consumidor', titulo: 'Falta de interesse de agir (sem pedido administrativo prévio)',
    sinais: [/falta de interesse (de agir|processual)/, /ausencia de interesse/, /pretensao resistida/, /requerimento administrativo/, /consumidor\.gov/],
    resposta: 'O acesso ao Judiciário não depende de reclamação prévia ao banco (CF, art. 5º, XXXV). A resistência está na própria contestação, que defende a cobrança.',
    fundamentos: ['CF, art. 5º, XXXV'],
  },
  {
    chave: 'ilegitimidade_passiva', area: 'consumidor', titulo: 'Ilegitimidade passiva (correspondente, cessão ou outro banco)',
    sinais: [/ilegitimidade passiva/, /correspondente bancario/, /cessao de credito/, /parte ilegitima/],
    resposta: 'O fornecedor responde, de forma solidária, pelos atos de seus prepostos e representantes autônomos (CDC, art. 34), e todos os que participam da cadeia de fornecimento respondem pelo dano (CDC, art. 7º, parágrafo único). Os descontos são feitos em favor do réu.',
    fundamentos: ['CDC, art. 34', 'CDC, art. 7º, parágrafo único'],
  },
  {
    chave: 'impugnacao_gratuidade', area: 'consumidor', titulo: 'Impugnação à gratuidade da justiça',
    sinais: [/impugna\w* (a|da) (gratuidade|justica gratuita|assistencia judiciaria)/, /revoga\w* (da|a) gratuidade/],
    resposta: 'A declaração de pessoa natural se presume verdadeira (CPC, art. 99, §3º) e o réu não trouxe prova em contrário (CPC, art. 100). No Juizado, o primeiro grau não tem custas (Lei 9.099/1995, art. 54).',
    fundamentos: ['CPC, art. 99, §3º', 'CPC, art. 100', 'Lei 9.099/1995, art. 54'],
  },
  {
    chave: 'repeticao_simples_ma_fe', area: 'consumidor', titulo: 'Restituição em dobro exige má-fé',
    sinais: [/ma-?fe/, /devolucao (de forma )?simples/, /restituicao (de forma )?simples/, /engano justificavel/],
    resposta: 'A restituição em dobro não depende de má-fé: basta a cobrança contrária à boa-fé objetiva (STJ, EAREsp 600.663/RS, Corte Especial). Para relações que não envolvem serviço público, a tese vale para cobranças feitas depois de 30/03/2021. O desconto sem contrato válido não é engano justificável (CDC, art. 42, parágrafo único).',
    fundamentos: ['CDC, art. 42, parágrafo único', 'STJ, EAREsp 600.663/RS'],
  },
  {
    chave: 'mero_aborrecimento', area: 'consumidor', titulo: 'Não há dano moral (mero aborrecimento)',
    sinais: [/mero aborrecimento/, /mero dissabor/, /inexistencia de dano moral/, /ausencia de dano moral/, /nao (ha|houve) dano moral/],
    resposta: 'Os descontos atingiram benefício previdenciário, verba de natureza alimentar, por período prolongado e sem contrato válido. Isso ultrapassa o aborrecimento comum. A responsabilidade do banco é objetiva (CDC, art. 14; Súmula 479 do STJ).',
    fundamentos: ['CDC, art. 14', 'STJ, Súmula 479'],
  },
  {
    chave: 'portabilidade_refinanciamento_validos', area: 'consumidor', titulo: 'Portabilidade ou refinanciamento pedidos pela parte autora',
    sinais: [/portabilidade/, /refinanciamento/, /refin\b/, /quitacao (do|de) contrato anterior/],
    resposta: 'O réu não prova o pedido da parte autora para cada portabilidade ou refinanciamento. A cadeia de operações aumentou a dívida e o prazo em troca de valor pequeno liberado, prática abusiva (CDC, art. 39, IV e V). Cada operação precisa de prova própria de contratação válida.',
    fundamentos: ['CDC, art. 39, IV e V', 'CDC, art. 6º, VIII'],
  },
  {
    chave: 'litispendencia_conexao', area: 'consumidor', titulo: 'Litispendência ou conexão com outra ação',
    sinais: [/litispendencia/, /conexao/, /coisa julgada/, /outra acao/, /fracionamento/],
    resposta: 'Cada ação trata de contratos diferentes, com causa de pedir própria (CPC, art. 337, §§1º a 3º): não há identidade de partes, causa de pedir e pedido. Indicar, por número, os contratos desta ação e os da outra.',
    fundamentos: ['CPC, art. 337, §§1º a 3º'],
  },
];

export interface DefesaAchada {
  chave: string;
  titulo: string;
  /** Trecho da contestação onde a defesa aparece (até 300 caracteres). */
  trecho: string;
  resposta: string;
  fundamentos: string[];
  status: 'aprovada' | 'sugerida';
}

/**
 * Acha as defesas do catálogo no texto da contestação (sem IA). A ordem segue
 * a da contestação, para a réplica responder na mesma sequência.
 */
export function detectarDefesas(texto: string, catalogo: Array<Defesa & { status?: 'aprovada' | 'sugerida' | 'descartada' }>): DefesaAchada[] {
  const original = String(texto || '');
  const t = semAcento(original);
  const achadas: Array<DefesaAchada & { pos: number }> = [];
  for (const d of catalogo) {
    if (d.status === 'descartada') continue;
    let pos = -1;
    for (const re of d.sinais) {
      const m = new RegExp(re.source, re.flags.replace('g', '')).exec(t);
      if (m && (pos < 0 || m.index < pos)) pos = m.index;
    }
    if (pos < 0) continue;
    const ini = Math.max(0, pos - 80);
    const trecho = original.slice(ini, ini + 300).replace(/\s+/g, ' ').trim();
    achadas.push({ chave: d.chave, titulo: d.titulo, trecho, resposta: d.resposta, fundamentos: d.fundamentos, status: d.status === 'aprovada' ? 'aprovada' : 'sugerida', pos });
  }
  return achadas.sort((a, b) => a.pos - b.pos).map(({ pos: _pos, ...x }) => x);
}

/** Sinais guardados no banco (texto) viram expressões; expressão inválida é ignorada. */
export function sinaisDeTexto(lista: unknown): RegExp[] {
  const arr = Array.isArray(lista) ? lista : [];
  const out: RegExp[] = [];
  for (const s of arr) {
    const p = semAcento(String(s || '')).trim();
    if (p.length < 4 || p.length > 200) continue;
    try { out.push(new RegExp(p)); } catch { /* inválida: fica de fora */ }
  }
  return out;
}

export function prazoDaPeca(tipo: TipoPeca, rito: Rito): PrazoRito {
  const p = PECAS[tipo].prazo;
  return p[rito] || p.cpc || p.juizado || p.trabalho || { dias: null, fundamento: SEM_PRAZO_LEGAL };
}

/** As instruções curtas que vão junto do dossiê para o Claude redigir. */
export function pedidoDeRedacao(tipo: TipoPeca, o: { area: string | null; temDefesas: boolean; temDocumentoRespondido: boolean }): string[] {
  const p = PECAS[tipo];
  const passos = [
    `Redija: ${p.nome}. Siga a "estrutura" e os "cuidados" deste dossiê.`,
    'Use o modelo do escritório indicado (crm_modelos_de_peca com o id) para estilo e teses. Nunca copie dados do modelo.',
    'Aplique as "regrasAprendidas" (correções da Dra.): valem acima do modelo.',
  ];
  if (p.responde && !o.temDocumentoRespondido) {
    passos.push(`Falta o texto do documento a responder (${p.responde}). Peça à pessoa o PDF e leia-o uma vez. Na extensão, guarde com crm_enviar_arquivo.`);
  }
  if (tipo === 'replica' || tipo === 'contrarrazoes') {
    passos.push(o.temDefesas
      ? 'Responda cada defesa de "defesasDoReu" na ordem em que aparece. Resposta "aprovada" é a do escritório; "sugerida" é ponto de partida, a ser adaptada ao caso.'
      : 'Com o texto da contestação ou do recurso, chame crm_defesas_do_reu para reconhecer as defesas e trazer as respostas do escritório.');
  }
  if (o.area === 'consumidor') passos.push('Ação bancária: siga também crm_regras_acao_bancaria (linguagem, tese e pedidos).');
  passos.push('Antes de dar a peça por pronta: crm_conferir_citacoes com o texto. Depois: guarde no caso e, com o protocolo, marque o prazo como cumprido.');
  passos.push('Se a Dra. corrigir: crm_registrar_licao. Se ela escrever uma resposta nova a uma defesa: crm_registrar_defesa.');
  return passos;
}
