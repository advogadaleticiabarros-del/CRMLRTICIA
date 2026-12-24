/**
 * Central de andamentos (pedido da Dra., 17/11/2026): tudo o que chega dos
 * tribunais num lugar só, com situação da EQUIPE (não lida → lida → tratada,
 * com quem e quando). Fonte única: `process_movements` (DJEN, PJe/eproc pelo
 * MNI, DataJud, e-mail). As regras puras (tipo e fonte) ficam exportadas e
 * testadas; o resto lê e grava no banco.
 */
import { db } from '../config/database';

export type Situacao = 'precisa_agir' | 'rotina' | 'nao_lidas' | 'lidas' | 'tratadas' | 'todas';

/** "Precisa de você" e "Rotina" olham os andamentos ainda não tratados destes últimos dias. */
const DIAS_TRIAGEM = 45;

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Tipo do andamento para a etiqueta e o filtro. A análise da IA, quando existe, manda. */
export function tipoDoAndamento(titulo: string | null, descricao: string | null, aiTipo?: string | null): string {
  const mapaIa: Record<string, string> = {
    sentenca: 'Sentença', acordao: 'Acórdão', decisao: 'Decisão', despacho: 'Despacho', intimacao: 'Intimação',
    citacao: 'Citação', audiencia: 'Audiência', recurso: 'Recurso', transito_julgado: 'Trânsito em julgado', juntada: 'Juntada',
  };
  if (aiTipo && mapaIa[aiTipo]) return mapaIa[aiTipo];
  const t = semAcento(`${titulo || ''} ${String(descricao || '').slice(0, 300)}`);
  const titulo0 = semAcento(titulo || '');
  const regras: Array<[RegExp, string]> = [
    [/transit\w* em julgado/, 'Trânsito em julgado'],
    [/acordao|acordam/, 'Acórdão'],
    [/sentenca|julgo (im)?procedente|julgo parcialmente/, 'Sentença'],
    [/audiencia/, 'Audiência'],
    [/citacao|cite-se/, 'Citação'],
    [/tutela|liminar|decisao/, 'Decisão'],
    [/despacho|mero expediente/, 'Despacho'],
    [/intimacao|intime-se|intimad/, 'Intimação'],
    [/juntada/, 'Juntada'],
  ];
  for (const [re, nome] of regras) if (re.test(titulo0)) return nome;
  for (const [re, nome] of regras) if (re.test(t)) return nome;
  return 'Andamento';
}

export type QuemAge = 'advogada' | 'equipe' | 'rotina';

/**
 * Quem precisa agir neste andamento (23/12/2026, varredura). Em 30 dias chegaram 1.796
 * andamentos e só ~60 pediam decisão da advogada; o resto é rotina do cartório ou tarefa
 * da equipe (alvará, RPV, perícia). Regra fixa, sem IA (sem custo). Quando a IA já leu,
 * a leitura dela ajuda, mas nunca rebaixa sentença, decisão, citação ou prazo para rotina.
 * Testes: tests/quemPrecisaAgir.test.mjs.
 */
export function quemPrecisaAgir(a: { titulo: string | null; descricao: string | null; aiTipo?: string | null; aiAcao?: string | null; aiPrioridade?: string | null }): { nivel: QuemAge; motivo: string } {
  const titulo = semAcento(a.titulo || '');
  const texto = semAcento(`${a.titulo || ''} ${String(a.descricao || '').slice(0, 600)}`);
  const advogada: Array<[RegExp, string]> = [
    [/transit\w* em julgado/, 'trânsito em julgado: conferir cumprimento ou execução'],
    [/sentenca|julgo (im)?procedente|julgad[oa] (im)?procedente|procedente em parte|improcedente|improcedencia|procedencia|extin(cao|to) (do processo|com|sem)|homologacao de decisao de juiz leigo/, 'sentença: ler e decidir sobre recurso'],
    [/^intimacao/, 'intimação da advogada: ler o teor'],
    [/acordao|acordam/, 'acórdão: ler e decidir sobre recurso'],
    [/tutela|liminar|antecipacao/, 'decisão sobre tutela ou liminar'],
    [/cita(cao|do|da)|cite-se/, 'citação: prazo de defesa'],
    [/audiencia/, 'audiência: preparar'],
    [/embargos|recurso inominado|apelacao|agravo|contrarraz/, 'recurso: conferir prazo'],
  ];
  const prazo = /(para,? querendo|manifest|no prazo de|prazo de \d+|replica|impugna|contestar|especificar provas|emend|intimem-se as partes para|intime-se a parte .{0,40}para|cumpra-se|sob pena)/;
  const equipe: Array<[RegExp, string]> = [
    [/alvara|rpv|requisicao de pequeno valor|precatorio|deposito|levantamento|transferencia de valores|pagamento/, 'dinheiro: conferir valor e repasse'],
    [/pericia|perito|laudo/, 'perícia: avisar o cliente e marcar na agenda'],
  ];
  // Títulos reais medidos em 23/12/2026 (30 dias, 1.796 andamentos): DataJud e MNI mandam
  // nomes genéricos ("Petição", "Documento", "Expedição de documento", "Decurso de Prazo").
  const rotina = /^(juntada|conclus|remetid|remessa|recebid|recebimento|certid|decorrido|decurso de prazo|publicad|publicacao|disponibiliza|mero expediente|distribuid|distribuicao|redistribu|evolu(cao|ida) da classe|ato ordinatorio|expedi(cao|da)|expedida\/certificada|mandado|confirmada|peticao$|documento$|movimento \(codigo|arquivad|desarquivad|baixa definitiva|retificad|autos devolvidos|devolvidos os autos|remicao)/;

  for (const [re, motivo] of advogada) if (re.test(titulo)) return { nivel: 'advogada', motivo };
  const tipoIa = String(a.aiTipo || '');
  if (['sentenca', 'acordao', 'citacao', 'audiencia', 'transito_julgado'].includes(tipoIa)) return { nivel: 'advogada', motivo: `${TIPO_RESUMO[tipoIa] || tipoIa}: conferir` };
  if (prazo.test(texto)) return { nivel: 'advogada', motivo: 'intimação com prazo ou pedido de manifestação' };
  for (const [re, motivo] of equipe) if (re.test(texto)) return { nivel: 'equipe', motivo };
  for (const [re, motivo] of advogada) if (re.test(texto) && !rotina.test(titulo)) return { nivel: 'advogada', motivo };

  const acao = semAcento(a.aiAcao || '');
  const prioridade = semAcento(a.aiPrioridade || '');
  if (acao && acao !== 'nenhuma') return prioridade === 'alta'
    ? { nivel: 'advogada', motivo: `a leitura do andamento pede: ${String(a.aiAcao).slice(0, 80)}` }
    : { nivel: 'equipe', motivo: `a leitura do andamento pede: ${String(a.aiAcao).slice(0, 80)}` };
  if (rotina.test(titulo) || acao === 'nenhuma') return { nivel: 'rotina', motivo: 'andamento de rotina do cartório' };
  return { nivel: 'equipe', motivo: 'sem regra: a equipe confere' };
}
const TIPO_RESUMO: Record<string, string> = { sentenca: 'Sentença', acordao: 'Acórdão', citacao: 'Citação', audiencia: 'Audiência', transito_julgado: 'Trânsito em julgado' };

/** Nome curto da fonte para a etiqueta. */
export function nomeDaFonte(source: string | null): string {
  const s = String(source || '');
  if (s === 'mni_tjes_pje1g') return 'PJe TJES';
  if (s === 'mni_tjes_pje2g') return 'PJe TJES 2º grau';
  if (s === 'mni_eproc_jfes') return 'eproc JFES';
  if (s === 'mni_eproc_trf2') return 'eproc TRF2';
  const jt = s.match(/^mni_(trt\d+|tst)_pje(1g|2g)?$/);
  if (jt) return `PJe ${jt[1].toUpperCase()}${jt[2] === '2g' ? ' 2º grau' : ''}`;
  if (s.startsWith('mni_')) return 'Tribunal (MNI)';
  if (s.startsWith('djen')) return 'DJEN';
  if (s === 'email_monitoramento') return 'E-mail';
  if (s === 'datajud' || s.startsWith('api_publica_')) return 'DataJud';
  if (s === 'manual') return 'Manual';
  return s || '—';
}

export const TIPOS_FILTRO = ['Sentença', 'Acórdão', 'Decisão', 'Despacho', 'Intimação', 'Citação', 'Audiência', 'Trânsito em julgado', 'Juntada', 'Andamento'];

export async function listarAndamentos(f: { situacao?: Situacao; q?: string; tribunal?: string; tipo?: string; limite?: number }) {
  const situacao: Situacao = (['precisa_agir', 'rotina', 'nao_lidas', 'lidas', 'tratadas', 'todas'] as const).includes(f.situacao as any) ? f.situacao as Situacao : 'nao_lidas';
  const triagem = situacao === 'precisa_agir' || situacao === 'rotina';
  const where: string[] = [];
  const params: any[] = [];
  if (situacao === 'nao_lidas') where.push('pm.lida_em IS NULL AND pm.tratada_em IS NULL');
  if (situacao === 'lidas') where.push('pm.lida_em IS NOT NULL AND pm.tratada_em IS NULL');
  if (situacao === 'tratadas') where.push('pm.tratada_em IS NOT NULL');
  if (situacao === 'precisa_agir') where.push(`pm.tratada_em IS NULL AND pm.created_at >= NOW() - INTERVAL ${DIAS_TRIAGEM} DAY`);
  if (situacao === 'rotina') where.push(`pm.lida_em IS NULL AND pm.tratada_em IS NULL AND pm.created_at >= NOW() - INTERVAL ${DIAS_TRIAGEM} DAY`);
  // Lidas/tratadas/todas: janela de 120 dias para a lista não ficar pesada.
  if (situacao !== 'nao_lidas' && !triagem) where.push('pm.created_at >= NOW() - INTERVAL 120 DAY');
  if (f.tribunal) { where.push('lp.court LIKE ?'); params.push(`%${String(f.tribunal).slice(0, 60)}%`); }
  const q = String(f.q || '').trim();
  if (q) {
    const dig = q.replace(/\D/g, '');
    if (dig.length >= 7) { where.push("REGEXP_REPLACE(lp.process_number, '[^0-9]', '') LIKE ?"); params.push(`%${dig}%`); }
    else { where.push('c.name LIKE ?'); params.push(`%${q.slice(0, 80)}%`); }
  }
  const limite = Math.min(Math.max(Number(f.limite) || 150, 1), 400);
  const [rows] = await db.query(
    `SELECT pm.id, pm.process_id, pm.movement_date, pm.title, LEFT(pm.description, 700) AS description, pm.source,
            pm.created_at, pm.lida_em, pm.tratada_em, ul.name AS lida_por_nome, ut.name AS tratada_por_nome,
            JSON_UNQUOTE(JSON_EXTRACT(pm.ai_summary, '$.tipo')) AS ai_tipo,
            JSON_UNQUOTE(JSON_EXTRACT(pm.ai_summary, '$.resumo')) AS ai_resumo,
            JSON_UNQUOTE(JSON_EXTRACT(pm.ai_summary, '$.acao')) AS ai_acao,
            JSON_UNQUOTE(JSON_EXTRACT(pm.ai_summary, '$.prioridade')) AS ai_prioridade,
            lp.process_number, lp.court, lp.case_id, lp.client_id, c.name AS client_name,
            ad.inicio AS audiencia_inicio, ad.event_id AS audiencia_evento
       FROM process_movements pm
       JOIN legal_processes lp ON lp.id = pm.process_id
       LEFT JOIN clients c ON c.id = lp.client_id
       LEFT JOIN users ul ON ul.id = pm.lida_por
       LEFT JOIN users ut ON ut.id = pm.tratada_por
       LEFT JOIN audiencias_detectadas ad ON ad.movement_id = pm.id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY COALESCE(pm.movement_date, pm.created_at) DESC, pm.id DESC
      LIMIT ${triagem ? 3000 : limite}`,
    params
  ) as any;
  const tipoFiltro = f.tipo && TIPOS_FILTRO.includes(f.tipo) ? f.tipo : null;
  const lista = rows
    .map((r: any) => {
      const q = quemPrecisaAgir({ titulo: r.title, descricao: r.description, aiTipo: r.ai_tipo, aiAcao: r.ai_acao, aiPrioridade: r.ai_prioridade });
      return {
        ...r,
        tipo: tipoDoAndamento(r.title, r.description, r.ai_tipo),
        fonte: nomeDaFonte(r.source),
        situacao: r.tratada_em ? 'tratada' : r.lida_em ? 'lida' : 'nao_lida',
        quem_age: q.nivel,
        quem_age_motivo: q.motivo,
      };
    })
    .filter((r: any) => !tipoFiltro || r.tipo === tipoFiltro)
    .filter((r: any) => situacao !== 'precisa_agir' || r.quem_age === 'advogada')
    .filter((r: any) => situacao !== 'rotina' || r.quem_age === 'rotina');
  return triagem ? lista.slice(0, limite) : lista;
}

export async function resumoAndamentos() {
  const [[a]] = await db.query('SELECT COUNT(*) AS n FROM process_movements WHERE lida_em IS NULL AND tratada_em IS NULL') as any;
  const [[i]] = await db.query(
    'SELECT COUNT(*) AS n, MIN(ciencia_automatica_em) AS proxima FROM mni_avisos WHERE resolvido_em IS NULL'
  ) as any;
  const [[n]] = await db.query("SELECT COUNT(*) AS n FROM acoes_novas_clientes WHERE status = 'pendente'") as any;
  const [[au]] = await db.query(
    "SELECT COUNT(*) AS n FROM calendar_events WHERE event_type = 'audiencia' AND start_datetime >= UTC_TIMESTAMP() AND start_datetime < UTC_TIMESTAMP() + INTERVAL 30 DAY"
  ) as any;
  // Quantos pedem a advogada (mesma regra da lista, sem IA).
  const [triar] = await db.query(
    `SELECT title, LEFT(description, 600) AS description,
            JSON_UNQUOTE(JSON_EXTRACT(ai_summary, '$.tipo')) AS t, JSON_UNQUOTE(JSON_EXTRACT(ai_summary, '$.acao')) AS a,
            JSON_UNQUOTE(JSON_EXTRACT(ai_summary, '$.prioridade')) AS p
       FROM process_movements WHERE tratada_em IS NULL AND created_at >= NOW() - INTERVAL ${DIAS_TRIAGEM} DAY`
  ) as any;
  let precisaAgir = 0, rotinaNaoLida = 0;
  for (const r of triar as any[]) {
    const n = quemPrecisaAgir({ titulo: r.title, descricao: r.description, aiTipo: r.t, aiAcao: r.a, aiPrioridade: r.p }).nivel;
    if (n === 'advogada') precisaAgir++; else if (n === 'rotina') rotinaNaoLida++;
  }
  return {
    precisa_agir: precisaAgir,
    rotina_nao_tratada: rotinaNaoLida,
    nao_lidas: Number(a.n || 0),
    intimacoes_pendentes: Number(i.n || 0),
    ciencia_mais_proxima: i.proxima ?? null,
    acoes_novas: Number(n.n || 0),
    audiencias_30d: Number(au.n || 0),
  };
}

/** Marca como lidas: lista de ids ou todas as não lidas. */
export async function marcarLidas(userId: number, ids: number[] | 'todas'): Promise<number> {
  if (ids === 'todas') {
    const [r] = await db.query('UPDATE process_movements SET lida_em = NOW(), lida_por = ? WHERE lida_em IS NULL', [userId]) as any;
    return r.affectedRows || 0;
  }
  const lista = ids.map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500);
  if (!lista.length) return 0;
  const [r] = await db.query('UPDATE process_movements SET lida_em = NOW(), lida_por = ? WHERE lida_em IS NULL AND id IN (?)', [userId, lista]) as any;
  return r.affectedRows || 0;
}

/** Tratada = alguém cuidou (prazo criado, tarefa, nada a fazer). Também conta como lida. */
export async function marcarTratada(userId: number, id: number, desfazer = false): Promise<boolean> {
  const [r] = desfazer
    ? await db.query('UPDATE process_movements SET tratada_em = NULL, tratada_por = NULL WHERE id = ?', [id]) as any
    : await db.query(
      'UPDATE process_movements SET tratada_em = NOW(), tratada_por = ?, lida_em = COALESCE(lida_em, NOW()), lida_por = COALESCE(lida_por, ?) WHERE id = ?',
      [userId, userId, id]
    ) as any;
  return (r.affectedRows || 0) > 0;
}
