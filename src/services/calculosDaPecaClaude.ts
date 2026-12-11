import { db } from '../config/database';
import { planilhaMarkdown, planilhaXlsx } from './planilhaCalculos';
import { montarDemonstrativo, demonstrativoMarkdown, demonstrativoPdf } from './demonstrativoDescontos';
import type { PecaPreparada } from './esteiraPeca';

/**
 * Planilha e demonstrativo da peça que o Claude redige (11/12/2026). Na esteira do CRM,
 * cada versão da peça grava a sua planilha de cálculos (.xlsx, mês a mês, com correção e
 * juros) e o demonstrativo de descontos (PDF, por contrato), e o kit leva os mais novos da
 * ação. Pelo conector, o Claude recebe os mesmos números no dossiê; aqui eles viram os
 * mesmos anexos, com o número de versão seguinte, para o kit levar a planilha que bate
 * com a peça. Um dossiê novo da mesma ação troca os do Claude (não acumula).
 * Testes: tests/calculosDaPecaClaude.test.mjs.
 */

const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const versaoDoNome = (nome: string) => Number(String(nome).match(/\(v(\d+)/)?.[1] || 0);

/** Versão seguinte da ação, contando as peças e os cálculos dela; os do próprio Claude que serão trocados não contam. */
export function proximaVersao(nomes: string[]): number {
  return Math.max(0, ...nomes.filter((n) => !/· Claude\)/.test(n)).map(versaoDoNome)) + 1;
}

export const nomesDosCalculos = (cliente: string, versao: number) => ({
  planilha: `Planilha de cálculos — ${cliente} (v${versao} · Claude)`.slice(0, 255),
  demonstrativo: `Demonstrativo de descontos — ${cliente} (v${versao} · Claude)`.slice(0, 255),
});

export async function guardarCalculosDaPeca(p: PecaPreparada, autorId: number): Promise<string[]> {
  const caso = p.caso;
  if (caso.client_id == null) return [];
  if (!p.calculo.descontos.length && !p.ficha.contratos.length) return [];
  const [rows] = await db.query(
    `SELECT name FROM documents WHERE case_id = ?
       AND (name LIKE 'Petição Inicial%' OR name LIKE 'Planilha de cálculos%' OR name LIKE 'Demonstrativo de descontos%')`, [caso.id]) as any;
  const versao = proximaVersao(rows.map((r: any) => String(r.name)));
  const nomes = nomesDosCalculos(caso.cliente, versao);
  await db.query(
    "DELETE FROM documents WHERE case_id = ? AND type = 'ia' AND (name LIKE 'Planilha de cálculos — %· Claude)' OR name LIKE 'Demonstrativo de descontos — %· Claude)')",
    [caso.id]);
  const cab = { cliente: caso.cliente, reus: p.ficha.reus.map((x) => x.nome), casos: p.casos.map((c) => ({ id: c.id, titulo: c.titulo })) };
  const gravados: string[] = [];
  const demo = montarDemonstrativo({ calculo: p.calculo, contratos: p.ficha.contratos, fora: p.fora, cab });
  const pdf = await demonstrativoPdf(demo).catch(() => null);
  await db.query(
    `INSERT INTO documents (client_id, case_id, name, type, folder, content, data, mime, status, created_by)
     VALUES (?, ?, ?, 'ia', 'processos', ?, ?, ?, 'pendente', ?)`,
    [caso.client_id, caso.id, nomes.demonstrativo, demonstrativoMarkdown(demo), pdf, pdf ? 'application/pdf' : null, autorId]);
  gravados.push(nomes.demonstrativo);
  if (p.calculo.atualizacao) {
    const xlsx = await planilhaXlsx(p.calculo, cab).catch(() => null);
    await db.query(
      `INSERT INTO documents (client_id, case_id, name, type, folder, content, data, mime, status, created_by)
       VALUES (?, ?, ?, 'ia', 'processos', ?, ?, ?, 'pendente', ?)`,
      [caso.client_id, caso.id, nomes.planilha, planilhaMarkdown(p.calculo, cab), xlsx, xlsx ? MIME_XLSX : null, autorId]);
    gravados.push(nomes.planilha);
  }
  return gravados;
}
