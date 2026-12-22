import { db } from '../config/database';
import { aiComplete, aiEmbed, aiPesquisar } from './aiAssistant';
import { registrarAcaoAgente } from './usoIa';
import { DOMINIOS_OFICIAIS, notasDoCofre, responderDuvida, type DepsCofre, type Duvida, type ItemCofre, type ResultadoCofre, type SituacaoCofre } from './cofreRespostas';

/** Cofre de respostas com banco e IA. Regras em cofreRespostas.ts. */

const json = (v: any) => { if (typeof v !== 'string') return v ?? null; try { return JSON.parse(v); } catch { return null; } };
const doBanco = (r: any): ItemCofre => ({
  id: r.id, pergunta: r.pergunta, area: r.area, tema: r.tema, resposta: r.resposta, fontes: json(r.fontes) || [],
  situacao: r.situacao, pesquisadaEm: new Date(r.pesquisada_em), vetor: json(r.embedding),
});

const deps: DepsCofre = {
  agora: () => new Date(),
  async itens() {
    const [rows] = await db.query('SELECT * FROM cofre_respostas') as any;
    return rows.map(doBanco);
  },
  vetor: (t) => aiEmbed(t, 256),
  async mesmaDuvida(p) { const r = await aiComplete(p, 'openai'); return r.ok && r.text ? r.text : ''; },
  pesquisar: (p) => aiPesquisar(p, DOMINIOS_OFICIAIS),
  async pesquisasHoje() {
    const [[r]] = await db.query('SELECT COUNT(*) AS n FROM cofre_respostas WHERE pesquisada_em >= NOW() - INTERVAL 24 HOUR') as any;
    return Number(r.n);
  },
  async guardar(d, r, vetor) {
    const [ins] = await db.query(
      'INSERT INTO cofre_respostas (pergunta, area, tema, resposta, fontes, embedding, pesquisada_em) VALUES (?, ?, ?, ?, ?, ?, NOW())',
      [d.pergunta, d.area, d.tema, r.resposta, JSON.stringify(r.fontes), vetor ? JSON.stringify(vetor.map((x) => Math.round(x * 1e5) / 1e5)) : null]) as any;
    registrarAcaoAgente('atendente', `pesquisou e guardou no cofre: ${d.pergunta.slice(0, 120)}`);
    return { ...d, ...r, id: ins.insertId, situacao: 'nova', pesquisadaEm: new Date(), vetor };
  },
  async atualizar(id, r) {
    await db.query("UPDATE cofre_respostas SET resposta = ?, fontes = ?, situacao = 'nova', conferida_por = NULL, conferida_em = NULL, pesquisada_em = NOW() WHERE id = ?",
      [r.resposta, JSON.stringify(r.fontes), id]);
  },
};

// Uma por vez: duas pessoas com a mesma dúvida ao mesmo tempo não geram pesquisa em dobro.
let fila: Promise<unknown> = Promise.resolve();
export function consultarCofre(d: Duvida): Promise<ResultadoCofre> {
  const vez = fila.then(() => responderDuvida(d, deps));
  fila = vez.catch(() => null);
  return vez;
}

export async function registrarUso(cofreId: number, rascunhoId: number, reaproveitou: boolean) {
  await db.query('INSERT INTO cofre_usos (cofre_id, rascunho_id, reaproveitou) VALUES (?, ?, ?)', [cofreId, rascunhoId, reaproveitou ? 1 : 0]);
  await db.query('UPDATE cofre_respostas SET usos = usos + 1, usada_em = NOW() WHERE id = ?', [cofreId]);
}

export async function listarCofre() {
  const [rows] = await db.query(
    `SELECT id, pergunta, area, tema, resposta, fontes, situacao, usos, usada_em, pesquisada_em, conferida_por, conferida_em
       FROM cofre_respostas ORDER BY area, tema, usos DESC, id`) as any;
  return rows.map((r: any) => ({ ...r, fontes: json(r.fontes) || [] }));
}

/** A Dra. ou a equipe corrige, confere ou bloqueia. Texto novo dela vale como conferido. */
export async function editarCofre(id: number, b: { resposta?: unknown; situacao?: unknown }, quem: string): Promise<boolean> {
  const situacao: SituacaoCofre = b.situacao === 'bloqueada' ? 'bloqueada' : b.situacao === 'nova' ? 'nova' : 'conferida';
  const texto = typeof b.resposta === 'string' ? b.resposta.trim().slice(0, 2000) : '';
  const [r] = await db.query(
    `UPDATE cofre_respostas SET situacao = ?, resposta = COALESCE(?, resposta), conferida_por = ?, conferida_em = NOW() WHERE id = ?`,
    [situacao, texto || null, quem, id]) as any;
  return r.affectedRows > 0;
}

export async function notasParaObsidian() {
  const [rows] = await db.query('SELECT * FROM cofre_respostas') as any;
  return notasDoCofre(rows.map(doBanco), new Map(rows.map((r: any) => [r.id, r.usos])));
}
