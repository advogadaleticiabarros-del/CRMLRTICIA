import { situacaoNaPeca, familiaDoContrato, nomeDoTipo, nucleoBanco, type ContratoSalvo, type AcaoParaConferir, type PecaAlvo } from './contratosDoCaso';
import { documentoNoMeuInss, TEXTO_DOCUMENTO } from './analiseContratos';
import { NOME_FAMILIA } from './pecaConsolidacao';

/**
 * Plano do cliente (11/12/2026, pedido da Jessica: "a maioria são os mesmos documentos para
 * 1 ou 5 processos de bancos diferentes"). Sem IA e sem ler PDF: com os contratos já lidos
 * do cliente (cliente_contratos, leitura única) e as ações dele, diz quais contratos entram
 * em cada ação (mesmo banco e mesma tese, ou o que a Dra. decidiu) e o que ainda não tem
 * ação. É o mapa que o Claude usa antes de pedir o dossiê de cada peça.
 * Regra de cada contrato: situacaoNaPeca (contratosDoCaso.ts). Testes: tests/planoDoCliente.test.mjs.
 */

export interface ContratoNoPlano {
  numero: string | null; tipo: string; banco: string | null; data: string | null;
  parcela: number | null; motivo: string;
  /** Meu INSS só fornece contrato de 17/04/2023 em diante; o anterior o banco apresenta. */
  documento: string;
}
export interface AcaoNoPlano { id: number; titulo: string | null; reus: string[]; contratos: ContratoNoPlano[] }
export interface GrupoSemAcao { banco: string; tese: string; contratos: ContratoNoPlano[] }
export interface PlanoCliente {
  lidos: boolean;
  acoes: AcaoNoPlano[];
  /** Contratos lidos que não entram em nenhuma ação: cada grupo (banco + tese) seria uma ação nova. */
  semAcao: GrupoSemAcao[];
  tiradosPelaDra: number;
  avisos: string[];
}

const linha = (s: ContratoSalvo, motivo: string): ContratoNoPlano => ({
  numero: s.dados.numero ?? null, tipo: nomeDoTipo(s.dados.tipo), banco: s.dados.banco ?? null,
  data: s.dados.data ?? null, parcela: s.dados.parcela ?? null, motivo,
  documento: TEXTO_DOCUMENTO[documentoNoMeuInss(s.dados)],
});

export function planoDoCliente(salvos: ContratoSalvo[], acoes: AcaoParaConferir[]): PlanoCliente {
  const avisos: string[] = [];
  const pecas = acoes.map((a) => ({
    acao: a,
    // Pedidos unidos contam no principal: as teses deles também valem para a ação.
    alvo: { casos: [{ id: a.id, titulo: a.titulo }, ...(a.titulos || []).map((t) => ({ id: -1, titulo: t }))], reus: a.reus } as PecaAlvo,
    contratos: [] as ContratoNoPlano[],
  }));
  for (const p of pecas) if (!p.acao.reus.length) avisos.push(`A ação #${p.acao.id} não tem réu cadastrado: cadastre a parte contrária para o plano saber quais contratos são dela.`);

  const sem = new Map<string, GrupoSemAcao>();
  let tirados = 0;
  for (const s of salvos) {
    if (s.fora) { tirados++; continue; }
    let achou = false;
    for (const p of pecas) {
      if (!p.acao.reus.length) continue; // sem réu, situacaoNaPeca poria tudo nela
      const sit = situacaoNaPeca(s.dados, s, p.alvo);
      if (sit.entra) { p.contratos.push(linha(s, sit.motivo)); achou = true; }
    }
    if (achou) continue;
    if (s.case_id != null && !pecas.some((p) => p.acao.id === s.case_id)) {
      avisos.push(`O contrato ${s.dados.numero || 's/nº'} foi posto pela Dra. no caso #${s.case_id}, que não é uma ação ativa deste cliente.`);
    }
    const f = familiaDoContrato(s.dados.tipo);
    const banco = s.dados.banco || 'Banco não identificado';
    const chave = `${nucleoBanco(banco)}|${f || ''}`;
    if (!sem.has(chave)) sem.set(chave, { banco, tese: f ? NOME_FAMILIA[f] : 'Tese não identificada', contratos: [] });
    sem.get(chave)!.contratos.push(linha(s, 'nenhuma ação deste banco e desta tese'));
  }

  if (!salvos.length) avisos.push('Os documentos deste cliente ainda não foram lidos: peça o dossiê de uma das ações (a leitura é feita uma vez e serve para todas).');
  for (const p of pecas) if (p.acao.reus.length && salvos.length && !p.contratos.length) {
    avisos.push(`A ação #${p.acao.id} (${p.acao.reus.map((r) => r.nome).join(', ')}) não tem nenhum contrato nos documentos lidos: conferir o réu e os documentos.`);
  }
  return {
    lidos: salvos.length > 0,
    acoes: pecas.map((p) => ({ id: p.acao.id, titulo: p.acao.titulo, reus: p.acao.reus.map((r) => r.nome || '').filter(Boolean), contratos: p.contratos })),
    semAcao: [...sem.values()],
    tiradosPelaDra: tirados,
    avisos,
  };
}
