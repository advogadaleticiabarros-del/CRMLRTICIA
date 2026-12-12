/**
 * Do "a peça está pronta" ao protocolo, pelo Claude (11/12/2026, pedido da Jessica).
 * Tudo passa pelas rotas que a tela do CRM já usa (mesmas travas, histórico e automações):
 *  - preparar: versão final (se veio o texto) → nomes padronizados → "Aguardando protocolo"
 *    → kit (.zip com a peça no timbrado e os anexos renomeados e na ordem) → pasta no computador;
 *  - protocolar: "Protocolado" com o nº (o CRM lança a entrada da parceria, liga o
 *    monitoramento e avisa o parceiro) → comprovante no caso → situação da mesa do cliente.
 * A mesa (card do cliente) só fica "protocolada" quando todas as ações forem protocoladas:
 * a regra é do CRM (etapaDoLote em src/services/loteProducao.ts); aqui só se informa.
 * Testes: tests/protocoloPeloClaude.test.mjs.
 */
import path from 'node:path';
import os from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { lerZip } from './zip.js';

const PROTOCOLADO = ['protocolado', 'concluido'];
const ANTES_DE_AGUARDAR = ['em_analise', 'separacao_documentos', 'criacao_inicial', 'revisao_inicial'];

const nomeEtapa = {
  em_analise: 'Em análise', separacao_documentos: 'Separação de documentos', criacao_inicial: 'Criação inicial',
  revisao_inicial: 'Revisão inicial', aguardando_protocolo: 'Aguardando protocolo', protocolado: 'Protocolado', concluido: 'Concluído',
};

/** O que o Claude conta à pessoa: a ação (kit, o que falta) e a mesa do cliente. */
export function resumoDaMesa(lote, caseId) {
  const acoes = (lote && lote.acoes) || [];
  const acao = acoes.find((a) => a.id === caseId) || null;
  const protocoladas = acoes.filter((a) => PROTOCOLADO.includes(a.production_stage));
  const pendentes = acoes.filter((a) => !PROTOCOLADO.includes(a.production_stage));
  return {
    acao: acao && {
      id: acao.id, reu: acao.reu, etapa: nomeEtapa[acao.production_stage] || acao.production_stage,
      peca: acao.peca ? { nome: acao.peca.nome, final: !!acao.peca.final } : null,
      kit: (acao.kit || []).map((k) => k.nome),
      faltam: (acao.faltam || []).map((f) => `${f.rotulo}${f.bloqueia ? ' (obrigatório)' : ''}: ${f.motivo}`),
    },
    faltamParaTodas: ((lote && lote.faltamComuns) || []).map((f) => `${f.rotulo}: ${f.motivo}`),
    mesa: {
      cliente: lote && lote.cliente,
      total: acoes.length,
      protocoladas: protocoladas.length,
      todasProtocoladas: acoes.length > 0 && !pendentes.length,
      pendentes: pendentes.map((a) => ({ id: a.id, reu: a.reu, etapa: nomeEtapa[a.production_stage] || a.production_stage })),
    },
  };
}

/**
 * Pasta do kit no computador: Downloads/Protocolo - <cliente> x <banco> (regra 12 do escritório,
 * 11/12/2026), sem caractere proibido no Windows e sem ponto no fim (o Windows corta esse ponto;
 * por isso o "S.A." do fim do nome do banco sai).
 */
export function pastaDoKit(nomeKit, base = path.join(os.homedir(), 'Downloads')) {
  let limpo = String(nomeKit || 'Kit').replace(/\.zip$/i, '').replace(/^\s*Kit\s+/i, '');
  limpo = limpo.replace(/[\s,]+S\.?\s*\/?\s*A\.?\s*$/i, '');
  limpo = limpo.replace(/[<>:"/\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '').slice(0, 150).replace(/[.\s]+$/, '');
  return path.join(base, `Protocolo - ${limpo || 'Kit'}`);
}

/** Grava os arquivos do kit na pasta; nenhum nome sai da pasta (nada de "..", nem caminho absoluto). */
export async function gravarKit(pasta, arquivos, fs = { mkdir, writeFile }) {
  await fs.mkdir(pasta, { recursive: true });
  const gravados = [];
  for (const a of arquivos) {
    const nome = path.basename(String(a.nome).replace(/\\/g, '/'));
    if (!nome || nome === '.' || nome === '..') continue;
    await fs.writeFile(path.join(pasta, nome), a.dados);
    gravados.push(nome);
  }
  return gravados;
}

/**
 * Prepara a ação para o protocolo. `local` (só na extensão do computador) baixa o kit e grava a pasta.
 * Sem peça final e sem texto, não segue: a Dra. marca a versão final no CRM ou manda o texto.
 */
export async function prepararProtocolo(crm, a, local = null) {
  const c = Number(a.cliente_id), k = Number(a.caso_id);
  const base = `/api/lote/${c}/acao/${k}`;
  if (a.texto && String(a.texto).trim()) await crm.api('POST', `${base}/versao-final`, { corpo: { texto: String(a.texto) } });
  let lote = await crm.api('GET', `/api/lote/${c}`);
  const acao = (lote.acoes || []).find((x) => x.id === k);
  if (!acao) throw new Error('Esta ação não está na produção deste cliente.');
  if (!acao.peca) throw new Error('Esta ação ainda não tem peça. Mande o texto da peça final (parâmetro texto) ou envie a versão final pelo CRM.');
  await crm.api('POST', `/api/lote/${c}/padronizar`);
  if (ANTES_DE_AGUARDAR.includes(acao.production_stage)) {
    await crm.api('PATCH', `/api/cases/${k}/production-stage`, { corpo: { stage: 'aguardando_protocolo' } });
  }
  lote = await crm.api('GET', `/api/lote/${c}`);
  const resumo = resumoDaMesa(lote, k);
  let pasta = null, arquivos = [];
  if (local) {
    const kit = await crm.baixar(`${base}/kit`);
    pasta = local.pasta || pastaDoKit(kit.nome);
    arquivos = await (local.gravar || gravarKit)(pasta, lerZip(kit.dados));
  }
  return {
    ok: true,
    pasta, arquivos,
    pecaFinal: resumo.acao?.peca?.final ?? false,
    ...resumo,
    proximoPasso: 'Protocole com os arquivos na ordem do kit e mande o print (ou o recibo) do protocolo: eu registro no CRM.',
    ...(local ? {} : { kitNoCrm: 'O kit (.zip) baixa no CRM: Produção → card do cliente → Baixar o kit.' }),
  };
}

/** Registra o protocolo da ação e conta como ficou a mesa e o financeiro. */
export async function registrarProtocolo(crm, a, guardarComprovante = null) {
  const c = Number(a.cliente_id), k = Number(a.caso_id);
  const numero = String(a.numero_processo || '').trim();
  if (!numero) throw new Error('Diga o número do processo que aparece no protocolo.');
  const r = await crm.api('PATCH', `/api/cases/${k}/production-stage`, {
    corpo: { stage: 'protocolado', case_number: numero, ...(a.valor_causa != null && String(a.valor_causa).trim() ? { valor_causa: a.valor_causa } : {}) },
  });
  const comprovante = guardarComprovante ? await guardarComprovante().catch((e) => ({ erro: e.message })) : null;
  const lote = await crm.api('GET', `/api/lote/${c}`).catch(() => null);
  const resumo = lote ? resumoDaMesa(lote, k) : null;
  return {
    ok: true,
    protocolado: { caso_id: k, numero: r && r.case_number },
    financeiro: r && r.entrada_parceria
      ? `Entrada da parceria lançada a receber: R$ ${Number(r.entrada_parceria).toFixed(2).replace('.', ',')}.`
      : 'Nada novo no financeiro (não é parceria ou a entrada deste cliente já estava lançada).',
    comprovante,
    mesa: resumo && resumo.mesa,
  };
}
