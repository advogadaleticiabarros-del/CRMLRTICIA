/**
 * Ferramentas que o Claude ganha com a extensão.
 * Versão 0.2 (30/11/2026): além das consultas, o Claude grava no CRM:
 * qualquer rota da API (crm_chamar), com o mapa das rotas (crm_rotas), e
 * envia ao CRM os arquivos que produziu no computador (crm_enviar_arquivo).
 * Cada uma: nome, título, descrição (o Claude lê para decidir quando usar),
 * parâmetros simples, se só lê, e a função que chama o CRM.
 */
import { readFile, stat } from 'node:fs/promises';

const PASTAS = ['contratos', 'procuracoes', 'documentos_pessoais', 'processos', 'financeiro', 'audiencias', 'nomeacao', 'certidao_audiencia', 'comprovante_atuacao', 'outros'];
/** Nome do arquivo, com barra do Windows ou do Linux. */
const nomeDoArquivo = (c) => String(c).split(/[\\/]/).pop();
const extensao = (c) => { const m = /\.[^.]+$/.exec(nomeDoArquivo(c)); return m ? m[0].toLowerCase() : ''; };
const MAX_ARQUIVO = 15 * 1024 * 1024;
const TIPOS = {
  '.pdf': 'application/pdf', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.doc': 'application/msword', '.odt': 'application/vnd.oasis.opendocument.text', '.txt': 'text/plain', '.md': 'text/markdown',
  '.rtf': 'application/rtf', '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.csv': 'text/csv',
};

export const FERRAMENTAS = [
  {
    nome: 'crm_quem_sou',
    titulo: 'Quem sou no CRM',
    descricao: 'Confere a ligação com o CRM jurídico e diz em nome de quem o Claude está agindo. Use se a pessoa perguntar se o CRM está conectado.',
    parametros: {},
    somenteLeitura: true,
    executar: (crm) => crm.get('/eu'),
  },
  {
    nome: 'crm_minha_semana',
    titulo: 'Prazos e tarefas da semana',
    descricao: 'Lista os prazos processuais pendentes e as tarefas da pessoa até daqui a 7 dias, incluindo os atrasados, e quantas intimações aguardam confirmação. Use quando perguntarem "o que tenho esta semana", "quais prazos vencem", "o que está atrasado".',
    parametros: {},
    somenteLeitura: true,
    executar: (crm) => crm.get('/semana'),
  },
  {
    nome: 'crm_identificar_caso',
    titulo: 'Identificar o caso no CRM',
    descricao: 'Acha no CRM o caso de que a conversa trata, pelo número do processo, CPF ou nome do cliente. Chame SEMPRE que aparecer na conversa (no texto, numa peça, numa intimação ou no nome de um arquivo) um número de processo ou o nome de um cliente, antes de produzir algo para ele. Devolve os casos candidatos e a certeza: "certo" (um caso só) ou "duvida" (vários: pergunte à pessoa qual é).',
    parametros: {
      texto: { tipo: 'string', descricao: 'Trecho da conversa ou do documento com o número do processo ou CPF (pode colar o cabeçalho da peça).', opcional: true },
      nome: { tipo: 'string', descricao: 'Nome do cliente, se não houver número de processo.', opcional: true },
    },
    somenteLeitura: true,
    executar: (crm, a) => crm.get('/identificar', { texto: a.texto, nome: a.nome }),
  },
  {
    nome: 'crm_resumo_caso',
    titulo: 'Resumo do caso',
    descricao: 'Traz do CRM o resumo de um caso: cliente, área, etapa, processos, prazos abertos e as últimas movimentações. Use depois de identificar o caso, antes de redigir uma peça ou responder sobre o andamento.',
    parametros: {
      caso_id: { tipo: 'number', descricao: 'Número do caso no CRM (caso_id devolvido por crm_identificar_caso).' },
    },
    somenteLeitura: true,
    executar: (crm, a) => crm.get(`/casos/${encodeURIComponent(a.caso_id)}`),
  },
  {
    nome: 'crm_plano_do_cliente',
    titulo: 'Plano das ações do cliente',
    descricao: 'Mostra, sem ler PDF, quais contratos do cliente (empréstimos, refinanciamentos, portabilidades, cartões RMC/RCC) entram em cada ação: uma ação por banco e por tese, ou o que a Dra. decidiu. Também lista os contratos que ainda não têm ação e os avisos (ação sem réu, ação sem contrato). Use antes de produzir as peças de um cliente com vários bancos. Se a resposta trouxer "preparando", o CRM está lendo os documentos pela primeira vez: espere cerca de 1 minuto e chame de novo.',
    parametros: {
      caso_id: { tipo: 'number', descricao: 'Qualquer caso do cliente (caso_id de crm_identificar_caso).' },
    },
    somenteLeitura: true,
    executar: (crm, a) => crm.get(`/casos/${encodeURIComponent(a.caso_id)}/plano`),
  },
  {
    nome: 'crm_dossie_da_peca',
    titulo: 'Dossiê pronto para redigir a peça',
    descricao: 'Traz do CRM a peça já preparada para você redigir, sem reler os documentos: a ficha de fatos com a fonte de cada dado, só os contratos deste banco e desta tese (os outros vêm listados como fora), os descontos e os cálculos feitos pelo sistema (indébito em dobro, juros, valor da causa, planilha), o modelo do escritório escolhido, os fundamentos verificados e as regras aprendidas com as correções da Dra. Os documentos do cliente são lidos uma vez só e servem para todas as ações dele. Use para petição inicial de ação bancária (consignado, RMC, RCC). Redija seguindo "pedidoDeRedacao" à risca e use os valores exatamente como vêm. Se a resposta trouxer "preparando", espere cerca de 1 minuto e chame de novo. Peça trechos = true só se precisar citar um trecho literal de documento.',
    parametros: {
      caso_id: { tipo: 'number', descricao: 'Caso da ação (uma ação = um banco e uma tese).' },
      trechos: { tipo: 'boolean', descricao: 'Também mandar trechos do texto dos documentos (gasta mais). Padrão: não.', opcional: true },
      novo: { tipo: 'boolean', descricao: 'Refazer a preparação (ex.: a Dra. mudou os contratos da ação). Padrão: não.', opcional: true },
    },
    somenteLeitura: true,
    executar: (crm, a) => crm.get(`/casos/${encodeURIComponent(a.caso_id)}/dossie`, {
      trechos: a.trechos ? '1' : undefined, novo: a.novo ? '1' : undefined,
    }),
  },
  {
    nome: 'crm_rotas',
    titulo: 'Mapa da API do CRM',
    descricao: 'Mostra as rotas da API do CRM para achar a que faz o que a pessoa pediu. Sem "grupo": a lista dos grupos (cases, clients, deadlines, tasks, documents, financial...). Com "grupo": as rotas dele e a trava de cada uma ("livre" faz direto; "confirmar" pede o sim da pessoa antes; "bloqueado" o Claude não usa). Use antes de crm_chamar quando não souber a rota.',
    parametros: {
      grupo: { tipo: 'string', descricao: 'Grupo da API, ex.: "cases", "deadlines", "tasks", "documents", "clients", "receitas".', opcional: true },
    },
    somenteLeitura: true,
    executar: (crm, a) => crm.get('/rotas', { grupo: a.grupo }),
  },
  {
    nome: 'crm_chamar',
    titulo: 'Fazer no CRM',
    descricao: 'Lê ou grava no CRM pela API, com as permissões da pessoa: cadastrar cliente e processo, mudar a etapa do caso, protocolar, marcar prazo cumprido, criar e concluir tarefa, lançar movimentação, salvar texto de peça, e tudo o mais que a tela do CRM faz. Para achar a rota, use crm_rotas e, se precisar do formato, leia o registro antes (GET). Se a resposta disser "PRECISA DE CONFIRMAÇÃO", mostre à pessoa exatamente o que vai fazer, espere o sim e chame de novo com confirmado = true. Nunca passe confirmado = true sem o sim da pessoa nesta conversa.',
    parametros: {
      metodo: { tipo: 'enum', valores: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], descricao: 'Método HTTP da rota.' },
      caminho: { tipo: 'string', descricao: 'Caminho começando com /api/, já com os números no lugar de :id. Ex.: /api/cases/12/production-stage.' },
      consulta: { tipo: 'object', descricao: 'Parâmetros de consulta (?a=b), se houver.', opcional: true },
      corpo: { tipo: 'object', descricao: 'Corpo JSON do pedido (POST, PUT, PATCH).', opcional: true },
      confirmado: { tipo: 'boolean', descricao: 'true só depois que a pessoa disse sim nesta conversa a esta ação (excluir, financeiro, administração ou mensagem a cliente).', opcional: true },
    },
    somenteLeitura: false,
    executar: (crm, a) => {
      const caminho = String(a.caminho || '').trim();
      if (!caminho.startsWith('/api/')) throw new Error('O caminho precisa começar com /api/ (ex.: /api/cases/12).');
      return crm.api(a.metodo, caminho, { consulta: a.consulta, corpo: a.corpo, confirmado: a.confirmado === true });
    },
  },
  {
    nome: 'crm_enviar_arquivo',
    titulo: 'Enviar arquivo ao CRM',
    descricao: `Envia ao CRM um arquivo deste computador (a peça que o Claude produziu, um PDF, o print do protocolo, um documento do cliente) e o guarda nos documentos do cliente, ligado ao caso. Até 15 MB. Pastas: ${PASTAS.join(', ')}. Identifique o caso antes (crm_identificar_caso) para ter o client_id e o caso_id.`,
    parametros: {
      arquivo: { tipo: 'string', descricao: 'Caminho completo do arquivo neste computador, ex.: C:\\Users\\nome\\Documents\\peca.docx.' },
      cliente_id: { tipo: 'number', descricao: 'Número do cliente no CRM (client_id).' },
      caso_id: { tipo: 'number', descricao: 'Número do caso no CRM, para ligar o documento ao processo.', opcional: true },
      nome: { tipo: 'string', descricao: 'Nome do documento no CRM. Se faltar, usa o nome do arquivo.', opcional: true },
      pasta: { tipo: 'enum', valores: PASTAS, descricao: 'Pasta do documento no CRM. Peça e petição: "processos".', opcional: true },
    },
    somenteLeitura: false,
    executar: async (crm, a, fs = { readFile, stat }) => {
      const arq = String(a.arquivo || '').trim();
      if (!arq) throw new Error('Diga o caminho do arquivo.');
      let info;
      try { info = await fs.stat(arq); } catch { throw new Error(`Não achei o arquivo ${arq}.`); }
      if (info.size > MAX_ARQUIVO) throw new Error('O arquivo passa de 15 MB, o limite do CRM.');
      const dados = await fs.readFile(arq);
      const doc = await crm.api('POST', '/api/documents', {
        corpo: {
          client_id: a.cliente_id, case_id: a.caso_id ?? null,
          name: String(a.nome || '').trim() || nomeDoArquivo(arq),
          folder: PASTAS.includes(a.pasta) ? a.pasta : 'processos',
          file_base64: Buffer.from(dados).toString('base64'),
          mime: TIPOS[extensao(arq)] || 'application/octet-stream',
        },
      });
      return { ok: true, documento_id: doc && doc.id, nome: doc && doc.name, pasta: doc && doc.folder };
    },
  },
];

/**
 * Conector por login (30/11/2026): o servidor do CRM roda as ferramentas, e
 * não o computador da pessoa. Por isso sai crm_enviar_arquivo (lê um arquivo
 * do disco) e entra crm_guardar_documento, que recebe o texto da peça que o
 * Claude escreveu na conversa e o guarda na ficha do cliente.
 */
// Sem .html: um HTML aberto pelo CRM rodaria no endereço do CRM.
const TIPOS_TEXTO = { '.md': 'text/markdown', '.txt': 'text/plain' };
export const MAX_TEXTO = 2_000_000;

export const FERRAMENTAS_CONECTOR = [
  ...FERRAMENTAS.filter((f) => f.nome !== 'crm_enviar_arquivo'),
  {
    nome: 'crm_guardar_documento',
    titulo: 'Guardar documento no CRM',
    descricao: `Guarda nos documentos do cliente, ligado ao caso, o texto que você escreveu nesta conversa (a peça, uma minuta, um parecer, um resumo). Nome terminado em .md (padrão) ou .txt. Pastas: ${PASTAS.join(', ')}. Identifique o caso antes (crm_identificar_caso) para ter o client_id e o caso_id. Para arquivos do computador (PDF, DOCX, prints), a pessoa usa a extensão do CRM no Claude Desktop ou envia pelo CRM.`,
    parametros: {
      cliente_id: { tipo: 'number', descricao: 'Número do cliente no CRM (client_id).' },
      caso_id: { tipo: 'number', descricao: 'Número do caso no CRM, para ligar o documento ao processo.', opcional: true },
      nome: { tipo: 'string', descricao: 'Nome do documento, ex.: "Réplica - Maria x Banco.md".', max: 200 },
      texto: { tipo: 'string', descricao: 'Conteúdo completo do documento.', max: MAX_TEXTO },
      pasta: { tipo: 'enum', valores: PASTAS, descricao: 'Pasta do documento no CRM. Peça e petição: "processos".', opcional: true },
    },
    somenteLeitura: false,
    executar: async (crm, a) => {
      const texto = String(a.texto || '');
      if (!texto.trim()) throw new Error('O documento está vazio.');
      let nome = String(a.nome || '').trim().slice(0, 200) || 'Documento do Claude.md';
      if (!TIPOS_TEXTO[extensao(nome)]) nome += '.md';
      const doc = await crm.api('POST', '/api/documents', {
        corpo: {
          client_id: a.cliente_id, case_id: a.caso_id ?? null, name: nome,
          folder: PASTAS.includes(a.pasta) ? a.pasta : 'processos',
          file_base64: Buffer.from(texto, 'utf8').toString('base64'),
          mime: TIPOS_TEXTO[extensao(nome)],
        },
      });
      return { ok: true, documento_id: doc && doc.id, nome: doc && doc.name, pasta: doc && doc.folder };
    },
  },
];
