import { db } from '../config/database';
import {
  PECAS, DEFESAS_BANCARIAS, tipoDaPeca, classificarDocumento, detectarDefesas, sinaisDeTexto, prazoDaPeca, pedidoDeRedacao,
  type Defesa, type TipoDocumento, type TipoPeca,
} from './pecasIntermediarias';
import { ritoDoProcesso, analisarPrazoIntimacao } from './prazoIntimacao';
import { resumoDoCaso } from './claudeConsultasMysql';

/**
 * Dossiê da próxima peça (réplica, contrarrazões, recursos, embargos,
 * manifestação...) e a biblioteca de defesas do réu, no banco. Regras em
 * pecasIntermediarias.ts; tabela defesas_reu na migration 201.
 * Sem IA: tudo vem do banco e de regras fixas (rápido e de graça).
 */

type StatusDefesa = 'sugerida' | 'aprovada' | 'descartada';
type DefesaCatalogo = Defesa & { status: StatusDefesa; origem: 'base' | 'claude' | 'tela' };

const json = (v: unknown): unknown[] => {
  if (Array.isArray(v)) return v;
  try { const p = JSON.parse(String(v ?? '[]')); return Array.isArray(p) ? p : []; } catch { return []; }
};

/** Base do código + decisões da Dra. e defesas novas guardadas no banco. */
export async function catalogoDeDefesas(area: string | null = 'consumidor'): Promise<DefesaCatalogo[]> {
  const [linhas] = await db.query('SELECT * FROM defesas_reu' + (area ? ' WHERE area = ?' : ''), area ? [area] : []) as any;
  const porChave = new Map<string, any>(linhas.map((l: any) => [l.chave, l]));
  const out: DefesaCatalogo[] = [];
  for (const d of DEFESAS_BANCARIAS) {
    if (area && d.area !== area) continue;
    const l = porChave.get(d.chave);
    porChave.delete(d.chave);
    out.push({
      ...d, origem: 'base',
      status: (l?.status as StatusDefesa) || 'sugerida',
      titulo: l?.titulo || d.titulo,
      resposta: l?.resposta || d.resposta,
      fundamentos: l ? (json(l.fundamentos) as string[]).filter(Boolean) : d.fundamentos,
      sinais: [...d.sinais, ...(l ? sinaisDeTexto(json(l.sinais)) : [])],
    });
  }
  for (const l of porChave.values()) {
    out.push({
      chave: l.chave, area: l.area, titulo: l.titulo, resposta: l.resposta, origem: l.origem,
      fundamentos: (json(l.fundamentos) as string[]).filter(Boolean), sinais: sinaisDeTexto(json(l.sinais)), status: l.status,
    });
  }
  return out;
}

export async function defesasNoTexto(texto: string, area: string | null) {
  const catalogo = await catalogoDeDefesas(area || 'consumidor');
  return detectarDefesas(texto, catalogo);
}

const slug = (s: string) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60);

/** Resposta nova (ou nova redação de uma existente): entra como SUGERIDA, para a Dra. aprovar. */
export async function registrarDefesa(d: {
  chave?: string | null; area: string; titulo: string; sinais: string[]; resposta: string; fundamentos: string[];
  caseId: number | null; userId: number;
}): Promise<{ chave: string; status: StatusDefesa }> {
  const chave = slug(d.chave || d.titulo);
  if (chave.length < 3) throw new Error('Título da defesa muito curto.');
  await db.query(
    `INSERT INTO defesas_reu (chave, area, titulo, sinais, resposta, fundamentos, status, origem, case_id, criada_por)
     VALUES (?, ?, ?, ?, ?, ?, 'sugerida', 'claude', ?, ?)
     ON DUPLICATE KEY UPDATE titulo = VALUES(titulo), sinais = VALUES(sinais), resposta = VALUES(resposta),
       fundamentos = VALUES(fundamentos), status = 'sugerida', case_id = VALUES(case_id), decidida_por = NULL, decidida_em = NULL`,
    [chave, d.area, d.titulo, JSON.stringify(d.sinais), d.resposta, JSON.stringify(d.fundamentos), d.caseId, d.userId],
  );
  return { chave, status: 'sugerida' };
}

/** A Dra. aprova ou descarta (só a administração). Defesa da base ganha a linha na primeira decisão. */
export async function decidirDefesa(chave: string, status: 'aprovada' | 'descartada' | 'sugerida', userId: number): Promise<boolean> {
  const base = DEFESAS_BANCARIAS.find((d) => d.chave === chave);
  if (base) {
    await db.query(
      `INSERT INTO defesas_reu (chave, area, titulo, resposta, fundamentos, status, origem, decidida_por, decidida_em)
       VALUES (?, ?, ?, ?, ?, ?, 'base', ?, NOW())
       ON DUPLICATE KEY UPDATE status = VALUES(status), decidida_por = VALUES(decidida_por), decidida_em = NOW()`,
      [chave, base.area, base.titulo, base.resposta, JSON.stringify(base.fundamentos), status, userId],
    );
    return true;
  }
  const [r] = await db.query('UPDATE defesas_reu SET status = ?, decidida_por = ?, decidida_em = NOW() WHERE chave = ?', [status, userId, chave]) as any;
  return r.affectedRows > 0;
}

/** Que documento a peça responde (a sentença serve para embargos; o acórdão, para a revista). */
const RESPONDE: Record<TipoPeca, TipoDocumento[]> = {
  replica: ['contestacao'], contrarrazoes: ['recurso'], recurso_inominado: ['sentenca'], apelacao: ['sentenca'],
  recurso_ordinario: ['sentenca'], recurso_revista: ['acordao'], embargos_declaracao: ['sentenca', 'acordao', 'decisao'],
  agravo_instrumento: ['decisao'], manifestacao: ['decisao', 'sentenca', 'acordao'], impugnacao_laudo: ['laudo'],
  contestacao: ['inicial'], cumprimento_sentenca: ['sentenca', 'acordao'],
};

/** Palavras que identificam o modelo de cada tipo no cofre (tipo e título do peca_modelos). */
const PALAVRAS_DO_MODELO: Record<TipoPeca, string[]> = {
  replica: ['réplica', 'replica', 'impugnação à contestação'], contrarrazoes: ['contrarraz'], recurso_inominado: ['inominado'],
  apelacao: ['apelação', 'apelacao'], embargos_declaracao: ['embargos de declaração', 'embargos de declaracao'],
  recurso_ordinario: ['recurso ordinário', 'recurso ordinario'], recurso_revista: ['revista'], agravo_instrumento: ['agravo'],
  manifestacao: ['manifestação', 'manifestacao'], impugnacao_laudo: ['laudo', 'perícia', 'pericia'], contestacao: ['contestação', 'contestacao'],
  cumprimento_sentenca: ['cumprimento de sentença', 'execução', 'execucao'],
};

const dia = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : d ? String(d).slice(0, 10) : null);

export async function dossieDaProximaPeca(caseId: number, o: { prazoId?: number | null; trechos?: boolean } = {}) {
  const caso = await resumoDoCaso(caseId);
  if (!caso) return null;
  const area: string | null = caso.area || null;
  const [[proc]] = await db.query(
    'SELECT process_number, court, orgao_julgador, classe FROM legal_processes WHERE case_id = ? ORDER BY last_movement_at DESC LIMIT 1', [caseId],
  ) as any;
  const rito = ritoDoProcesso({ numeroProcesso: proc?.process_number, tribunal: proc?.court, orgao: proc?.orgao_julgador, classe: proc?.classe });

  // O prazo: o pedido, ou o pendente que vence primeiro.
  const [[prazo]] = await db.query(
    `SELECT d.id, d.description, d.deadline_date, d.movement_id, LEFT(d.movement_text, 6000) AS movement_text,
            pm.movement_date, pm.title AS mov_titulo, LEFT(pm.description, 6000) AS mov_texto
       FROM deadlines d LEFT JOIN process_movements pm ON pm.id = d.movement_id
      WHERE d.case_id = ? AND ${o.prazoId ? 'd.id = ?' : "d.status = 'pendente'"}
      ORDER BY d.deadline_date LIMIT 1`,
    o.prazoId ? [caseId, o.prazoId] : [caseId],
  ) as any;
  const textoAto = String(prazo?.mov_texto || prazo?.movement_text || '');
  const analise = prazo && textoAto && prazo.movement_date
    ? analisarPrazoIntimacao({
      numeroProcesso: proc?.process_number, tribunal: proc?.court, orgao: proc?.orgao_julgador, classe: proc?.classe,
      tipo: prazo.mov_titulo, texto: textoAto, disponibilizacao: dia(prazo.movement_date)!,
    })
    : null;
  const tipo = tipoDaPeca(analise?.ato || prazo?.description || '', rito);
  const peca = PECAS[tipo];

  // Documentos do caso, classificados (o começo do texto basta para classificar).
  const [docs] = await db.query(
    `SELECT id, name, type, folder, final_em, created_at, LEFT(content, 3000) AS inicio, CHAR_LENGTH(content) AS tamanho
       FROM documents WHERE case_id = ? AND duplicado_de IS NULL ORDER BY created_at DESC LIMIT 80`, [caseId],
  ) as any;
  const lista = docs.map((d: any) => ({
    id: d.id, nome: d.name, pasta: d.folder, data: dia(d.created_at), final: !!d.final_em,
    tipo: classificarDocumento(d.name || '', d.inicio || '', d.type), temTexto: Number(d.tamanho) > 0, tamanho: Number(d.tamanho) || 0,
  }));
  const aceitos = RESPONDE[tipo];
  const respondido = lista.find((d: any) => aceitos.includes(d.tipo) && d.temTexto) || null;
  let textoRespondido: string | null = null;
  if (respondido) {
    const limite = o.trechos ? 60000 : 15000;
    const [[x]] = await db.query('SELECT LEFT(content, ?) AS t FROM documents WHERE id = ?', [limite, respondido.id]) as any;
    textoRespondido = x?.t || null;
  }
  const nossaInicial = ['replica', 'contrarrazoes', 'recurso_inominado', 'apelacao', 'recurso_ordinario'].includes(tipo)
    ? lista.find((d: any) => d.tipo === 'inicial' && d.final && d.temTexto) || lista.find((d: any) => d.tipo === 'inicial' && d.temTexto) || null
    : null;
  let resumoInicial: string | null = null;
  if (nossaInicial) {
    const [[x]] = await db.query('SELECT LEFT(content, 4000) AS t FROM documents WHERE id = ?', [nossaInicial.id]) as any;
    resumoInicial = x?.t || null;
  }
  const minuta = lista.find((d: any) => d.tipo === 'minuta_ia') || null;

  const defesas = textoRespondido && (tipo === 'replica' || tipo === 'contrarrazoes') ? await defesasNoTexto(textoRespondido, area) : [];

  // Modelos do cofre para este tipo de peça (por palavras do tipo; sem IA).
  const palavras = PALAVRAS_DO_MODELO[tipo];
  // Todas as áreas: a da causa vem primeiro; sem modelo do tipo na área, serve o de outra (estrutura e estilo).
  const [modelos] = await db.query('SELECT id, titulo, tipo, area, assunto FROM peca_modelos') as any;
  const pontuados = modelos.map((m: any) => {
    const alvo = `${m.tipo || ''} ${m.titulo || ''}`.toLowerCase();
    const pts = palavras.reduce((s, w) => s + (alvo.includes(w) ? 1 : 0), 0);
    return { m, pts: pts ? pts + (m.area === area ? 0.5 : 0) : 0 };
  }).filter((x: any) => x.pts > 0).sort((a: any, b: any) => b.pts - a.pts).slice(0, 3)
    .map((x: any) => ({ id: x.m.id, titulo: x.m.titulo, tipo: x.m.tipo, area: x.m.area, assunto: x.m.assunto, outraArea: x.m.area !== area }));

  const [regras] = await db.query(
    "SELECT titulo, regra FROM peca_licoes WHERE decisao = 'regra' AND area = ? ORDER BY id DESC LIMIT 40", [area || ''],
  ) as any;

  const prazoLei = prazoDaPeca(tipo, rito);
  return {
    caso: { id: caso.caso_id, titulo: caso.titulo, cliente: caso.cliente, area, processo: proc?.process_number || null, juizo: proc?.orgao_julgador || proc?.court || null, rito },
    prazo: prazo ? {
      id: prazo.id, descricao: prazo.description, vence_em: dia(prazo.deadline_date),
      ato: analise?.ato || null, providencia: analise?.providencia || null, fundamento: analise?.fundamento || prazoLei.fundamento,
      termo_final: analise?.termoFinal || null, protocolar_ate: analise?.protocolarAte || null, alertas: analise?.alertas || [],
      texto_do_ato: textoAto ? textoAto.slice(0, 4000) : null,
    } : null,
    peca: { tipo, nome: peca.nome, prazo_na_lei: prazoLei, estrutura: peca.estrutura, cuidados: peca.cuidados },
    documentoRespondido: respondido ? { id: respondido.id, nome: respondido.nome, tipo: respondido.tipo, texto: textoRespondido, cortado: (respondido.tamanho || 0) > (textoRespondido?.length || 0) } : null,
    nossaInicial: nossaInicial ? { id: nossaInicial.id, nome: nossaInicial.nome, inicio: resumoInicial } : null,
    defesasDoReu: defesas,
    minutaDaIa: minuta ? { id: minuta.id, nome: minuta.nome, aviso: 'Rascunho automático da IA: só ponto de partida, conferir tudo.' } : null,
    modelosSugeridos: pontuados,
    regrasAprendidas: regras.map((r: any) => `${r.titulo}: ${r.regra}`),
    documentos: lista.filter((d: any) => d.tipo !== 'minuta_ia').slice(0, 30).map(({ tamanho: _t, ...d }: any) => d),
    pedidoDeRedacao: pedidoDeRedacao(tipo, { area, temDefesas: defesas.length > 0, temDocumentoRespondido: !!respondido }),
  };
}
