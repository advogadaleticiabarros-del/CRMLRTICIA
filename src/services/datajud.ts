/**
 * Integração com a API Pública do DataJud/CNJ (gratuita).
 * Doc: https://datajud-wiki.cnj.jus.br/api-publica/
 * A chave (APIKey pública do CNJ) vem de DATAJUD_API_KEY no .env — nunca fixa no código.
 */

import { criarFreio } from './freioDataJud';

const BASE_URL = process.env.DATAJUD_BASE_URL || 'https://api-publica.datajud.cnj.jus.br';

/** Um freio só para todas as consultas por número (monitoramento, classificação, botão). Ver freioDataJud.ts. */
export const freioDataJud = criarFreio();

const horaBrasilia = (ms: number) =>
  new Date(ms).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
/** Mensagem para a equipe quando o DataJud recusa por sobrecarga (mantém "429" para quem filtra pelo código).
 *  O 429 do DataJud vem do Elasticsearch do CNJ com a fila de buscas cheia
 *  (es_rejected_execution_exception): é sobrecarga do serviço, para todos. */
function msgLimitado(ate: number, motivo = 'HTTP 429'): string {
  return `O DataJud (CNJ) está sobrecarregado e recusando consultas agora (${motivo}). Tente de novo depois das ${horaBrasilia(ate || Date.now())}. ` +
    'As movimentações também chegam pela ligação oficial com o tribunal e pelo DJEN.';
}

// Tribunais monitorados (ES e PR) + superiores
export const TRIBUNAIS: Record<string, { sigla: string; estado: string; nome: string }> = {
  api_publica_tjes: { sigla: 'TJES',  estado: 'ES', nome: 'Tribunal de Justiça do ES' },
  api_publica_trt17:{ sigla: 'TRT17', estado: 'ES', nome: 'TRT 17ª Região (ES)' },
  api_publica_trf2: { sigla: 'TRF2',  estado: 'ES', nome: 'TRF 2ª Região' },
  api_publica_tjpr: { sigla: 'TJPR',  estado: 'PR', nome: 'Tribunal de Justiça do PR' },
  api_publica_trt9: { sigla: 'TRT9',  estado: 'PR', nome: 'TRT 9ª Região (PR)' },
  api_publica_trf4: { sigla: 'TRF4',  estado: 'PR', nome: 'TRF 4ª Região' },
  api_publica_trees: { sigla: 'TRE-ES', estado: 'ES', nome: 'Tribunal Regional Eleitoral do ES' },
  api_publica_trepr: { sigla: 'TRE-PR', estado: 'PR', nome: 'Tribunal Regional Eleitoral do PR' },
  api_publica_stj:  { sigla: 'STJ',   estado: 'BR', nome: 'Superior Tribunal de Justiça' },
  api_publica_tst:  { sigla: 'TST',   estado: 'BR', nome: 'Tribunal Superior do Trabalho' },
};

// Sugestão automática de tribunal por área + estado
export function suggestCourtAlias(area: string, uf: string): string | null {
  const a = (area || '').toLowerCase();
  const u = (uf || 'ES').toUpperCase();
  if (u === 'ES') {
    if (a === 'trabalhista') return 'api_publica_trt17';
    if (a === 'previdenciario') return 'api_publica_trf2';
    return 'api_publica_tjes'; // familia, civel, etc.
  }
  if (u === 'PR') {
    if (a === 'trabalhista') return 'api_publica_trt9';
    if (a === 'previdenciario') return 'api_publica_trf4';
    return 'api_publica_tjpr';
  }
  return null;
}

// ─── Cobertura nacional para descoberta por OAB ──────────────────────────────
// Lista de tribunais (slugs DataJud) varridos numa busca nacional por OAB.
export const TRIBUNAIS_NACIONAIS = [
  'tjac','tjal','tjam','tjap','tjba','tjce','tjdft','tjes','tjgo','tjma','tjmg',
  'tjms','tjmt','tjpa','tjpb','tjpe','tjpi','tjpr','tjrj','tjrn','tjro','tjrr',
  'tjrs','tjsc','tjse','tjsp','tjto',
  'trf1','trf2','trf3','trf4','trf5','trf6',
  'trt1','trt2','trt3','trt4','trt5','trt6','trt7','trt8','trt9','trt10','trt11',
  'trt12','trt13','trt14','trt15','trt16','trt17','trt18','trt19','trt20','trt21',
  'trt22','trt23','trt24',
];

// Código TR da Justiça Estadual e Eleitoral pela Res. CNJ 65/2008 — NÃO é a
// ordem alfabética da UF (até 04/12/2026 era, e 8.13/TJMG virava TJMT, 8.16/TJPR virava TJPE).
const TJ_BY_CODE: Record<number, string> = {
  1:'ac',2:'al',3:'ap',4:'am',5:'ba',6:'ce',7:'dft',8:'es',9:'go',10:'ma',
  11:'mt',12:'ms',13:'mg',14:'pa',15:'pb',16:'pr',17:'pe',18:'pi',19:'rj',
  20:'rn',21:'rs',22:'ro',23:'rr',24:'sc',25:'se',26:'sp',27:'to',
};
const TRT_BY_UF: Record<string, string> = {
  AC:'14',AL:'19',AM:'11',AP:'8',BA:'5',CE:'7',DF:'10',ES:'17',GO:'18',MA:'16',
  MG:'3',MS:'24',MT:'23',PA:'8',PB:'13',PE:'6',PI:'22',PR:'9',RJ:'1',RN:'21',
  RO:'14',RR:'11',RS:'4',SC:'12',SE:'20',SP:'2',TO:'10',
};

/** Slug do tribunal a partir do número CNJ (NNNNNNN-DD.AAAA.J.TR.OOOO). */
export function tribunalSlugFromNumber(processNumber: string): string | null {
  const c = cleanNumber(processNumber);
  if (c.length < 20) return null;
  const justica = c.charAt(13);        // segmento de justiça (J) — Res. CNJ 65: 4=Federal, 5=Trabalho, 6=Eleitoral, 7=Militar da União, 8=Estadual
  const tribunal = parseInt(c.substring(14, 16)); // código do tribunal (TR)
  const uf = TJ_BY_CODE[tribunal];
  if (justica === '8') return uf ? `tj${uf}` : null;  // estadual
  if (justica === '4') return tribunal > 0 ? `trf${tribunal}` : null;  // federal
  if (justica === '5') return tribunal > 0 ? `trt${tribunal}` : null;  // trabalhista
  if (justica === '6') return uf ? `tre${uf}` : null;  // eleitoral
  if (justica === '7') return 'stm';   // militar da união
  return null;
}

/** Alias DataJud (api_publica_*) a partir do número CNJ, ou null se indecifrável. */
export function aliasFromProcessNumber(processNumber: string): string | null {
  const slug = tribunalSlugFromNumber(processNumber);
  return slug ? `api_publica_${slug}` : null;
}

const ALIAS_RE = /^api_publica_[a-z0-9]+$/;

const MAX_TENTATIVAS = 3;

/** POST ao DataJud com nova tentativa em instabilidade do CNJ (5xx, timeout,
 *  erro de rede). 4xx de cliente volta na hora — repetir não ajuda. 429 também
 *  volta na hora desde 23/11/2026: repetir só gastava mais limite; quem trata é
 *  o freio (pausa das consultas automáticas).
 *  Espera cresce a cada tentativa (DATAJUD_RETRY_DELAY_MS, padrão 1,5s). */
async function postComRetry(url: string, apiKey: string, body: unknown): Promise<Response> {
  const base = Number(process.env.DATAJUD_RETRY_DELAY_MS || 1500);
  let ultimoErro: any;
  for (let tentativa = 1; tentativa <= MAX_TENTATIVAS; tentativa++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `APIKey ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));
      const transitorio = res.status >= 500;
      if (!transitorio || tentativa === MAX_TENTATIVAS) return res;
    } catch (err) {
      ultimoErro = err;
      if (tentativa === MAX_TENTATIVAS) throw err;
    }
    await new Promise((r) => setTimeout(r, base * tentativa));
  }
  throw ultimoErro;
}

export interface NormalizedMovement {
  movement_date: string | null;
  title: string;
  description: string;
}

export interface DataJudResult {
  found: boolean;
  error?: string;
  /** O CNJ limitou (429/timeout) ou o freio barrou a consulta automática. */
  limitado?: boolean;
  metadata?: any;
  movements: NormalizedMovement[];
}

const cleanNumber = (n: string) => (n || '').replace(/[.\-\s/]/g, '');

export async function consultarProcessoDataJud(
  numeroProcesso: string,
  tribunalAlias?: string | null,
  opts: { prioridade?: boolean } = {},
): Promise<DataJudResult> {
  const apiKey = process.env.DATAJUD_API_KEY;
  if (!apiKey) return { found: false, error: 'DATAJUD_API_KEY não configurada', movements: [] };

  // Usa o alias informado se válido; senão tenta deduzir do próprio número CNJ.
  const alias = (tribunalAlias && ALIAS_RE.test(tribunalAlias))
    ? tribunalAlias
    : aliasFromProcessNumber(numeroProcesso);
  if (!alias) return { found: false, error: 'Não foi possível identificar o tribunal pelo número', movements: [] };

  const numero = cleanNumber(numeroProcesso);
  const url = `${BASE_URL}/${alias}/_search`;

  try {
    const res = await freioDataJud.executar(
      () => postComRetry(url, apiKey, { query: { match: { numeroProcesso: numero } } }), opts);
    if (!res) return { found: false, limitado: true, error: msgLimitado(freioDataJud.pausadoAte(), 'pausa depois de um limite'), movements: [] };
    if (res.status === 429) {
      freioDataJud.registrarLimite();
      return { found: false, limitado: true, error: msgLimitado(freioDataJud.pausadoAte()), movements: [] };
    }
    if (!res.ok) return { found: false, error: `DataJud HTTP ${res.status}`, movements: [] };

    const data: any = await res.json();
    const hits: any[] = data?.hits?.hits ?? [];
    if (!hits.length) return { found: false, error: 'Processo não encontrado', movements: [] };

    // O mesmo número de processo pode aparecer em mais de um registro do
    // DataJud — um por grau/instância (1º grau, 2º grau/recurso, turma
    // recursal...). Junta as movimentações de TODOS os hits, não só do
    // primeiro, para não perder silenciosamente o histórico de um recurso.
    const movements: NormalizedMovement[] = [];
    for (const h of hits) {
      const hit = h?._source;
      if (!hit) continue;
      const grau = hit.grau ? String(hit.grau) : null;
      const prefixoGrau = grau ? `${grau === 'G1' ? '1º grau' : grau === 'G2' ? '2º grau' : grau} — ` : '';
      const movimentos: any[] = Array.isArray(hit.movimentos) ? hit.movimentos : [];
      for (const m of movimentos) {
        const descricaoBase = [m.nome, ...(m.complementosTabelados || []).map((c: any) => c.descricao || c.nome)]
          .filter(Boolean).join(' — ');
        movements.push({
          movement_date: m.dataHora ?? null,
          title: m.nome ?? (m.complementosTabelados?.[0]?.nome) ?? 'Movimentação',
          description: hits.length > 1 ? `${prefixoGrau}${descricaoBase}` : descricaoBase,
        });
      }
    }

    const primeiro = hits[0]?._source ?? {};
    // O registro atualizado por último é onde o processo está agora (ex.: subiu para a turma recursal).
    const fontes = hits.map((h) => h?._source).filter(Boolean);
    const recente = [...fontes].sort((a, b) => String(b.dataHoraUltimaAtualizacao || '').localeCompare(String(a.dataHoraUltimaAtualizacao || '')))[0] ?? primeiro;
    const assuntos: string[] = [];
    for (const f of fontes) for (const a of (Array.isArray(f.assuntos) ? f.assuntos.flat() : [])) {
      if (a?.nome && !assuntos.includes(a.nome)) assuntos.push(a.nome);
    }
    const datasAjuiz = fontes.map((f) => f.dataAjuizamento).filter(Boolean).sort();
    return {
      found: true,
      metadata: {
        classe: primeiro.classe?.nome, orgao: primeiro.orgaoJulgador?.nome,
        grau: primeiro.grau, distribuicao: primeiro.dataAjuizamento,
        classeAtual: recente.classe?.nome ?? null,
        orgaoAtual: recente.orgaoJulgador?.nome ?? null,
        graus: fontes.map((f) => f.grau).filter(Boolean),
        assuntos,
        primeiroAjuizamento: datasAjuiz[0] ?? null,
        sigilo: Math.max(0, ...fontes.map((f) => Number(f.nivelSigilo ?? 0) || 0)),
      },
      movements,
    };
  } catch (err: any) {
    if (err.name === 'AbortError') {
      // Não respondeu em nenhuma das tentativas: costuma ser o CNJ segurando por excesso de consultas.
      freioDataJud.registrarLimite();
      return { found: false, limitado: true, error: `Timeout na consulta DataJud. ${msgLimitado(freioDataJud.pausadoAte(), 'sem resposta')}`, movements: [] };
    }
    return { found: false, error: err.message || 'Erro na consulta', movements: [] };
  }
}

// ─── Descoberta por OAB ───────────────────────────────────────────────────────

export interface DiscoveredProcess {
  process_number: string;
  court_slug: string;        // tjes, trt17, ...
  court_alias: string;       // api_publica_tjes
  court_name: string;        // sigla amigável
  classe: string | null;
  orgao: string | null;
  distribution_date: string | null;
  sigilo: number;
  movements: NormalizedMovement[];
}

export interface FalhaTribunal { tribunal: string; erro: string }

/**
 * Consulta UM tribunal buscando processos onde a OAB aparece como advogado.
 * Ideia 9 da auditoria de Processos e prazos (28/09/2026): antes qualquer erro
 * (500, timeout, rede) virava lista vazia — indistinguível de "0 processos".
 * 404 continua ignorado (tribunal sem índice não é falha).
 */
async function searchTribunalByOAB(slug: string, oabNumber: string, oabUf: string): Promise<{ processos: DiscoveredProcess[]; erro?: string }> {
  const apiKey = process.env.DATAJUD_API_KEY;
  if (!apiKey) return { processos: [], erro: 'DATAJUD_API_KEY não configurada' };
  const url = `${BASE_URL}/api_publica_${slug}/_search`;
  const advQuery = (oabValue: string) => ({
    nested: {
      path: 'partes',
      query: { nested: { path: 'partes.advogados', query: { bool: { must: [
        { match: { 'partes.advogados.OAB': oabValue } },
      ] } } } },
    },
  });

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `APIKey ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        size: 100,
        sort: [{ dataUltimaAtualizacao: { order: 'desc' } }],
        query: { bool: {
          should: [advQuery(`${oabUf}${oabNumber}`), advQuery(oabNumber)],
          minimum_should_match: 1,
        } },
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.status === 404) return { processos: [] }; // tribunal sem dados / sem índice — ignora
    if (!res.ok) return { processos: [], erro: `HTTP ${res.status}` };

    const data: any = await res.json();
    const hits: any[] = data?.hits?.hits ?? [];
    const processos = hits.map((h) => {
      const s = h._source ?? {};
      const movimentos: any[] = Array.isArray(s.movimentos) ? s.movimentos : [];
      return {
        process_number: s.numeroProcesso,
        court_slug: slug,
        court_alias: `api_publica_${slug}`,
        court_name: slug.toUpperCase(),
        classe: s.classe?.nome ?? null,
        orgao: s.orgaoJulgador?.nome ?? null,
        distribution_date: s.dataAjuizamento ?? null,
        sigilo: Number(s.nivelSigilo ?? 0),
        movements: movimentos.map((m) => ({
          movement_date: m.dataHora ?? null,
          title: m.nome ?? 'Movimentação',
          description: [m.nome, ...((m.complementosTabelados || []).map((c: any) => c.descricao || c.nome))]
            .filter(Boolean).join(' — '),
        })),
      } as DiscoveredProcess;
    }).filter((p) => p.process_number);
    return { processos };
  } catch (e: any) {
    const abortou = e?.name === 'AbortError';
    return { processos: [], erro: abortou ? 'tempo esgotado (15s)' : String(e?.message || e) };
  }
}

/** Busca todos os processos de uma OAB. scope 'state' = TJ+TRT do estado; 'national' = país todo. */
export async function searchByOAB(
  oabNumber: string,
  oabUf: string,
  scope: 'national' | 'state' = 'national'
): Promise<{ total: number; processes: DiscoveredProcess[]; tribunaisConsultados: number; falhas: FalhaTribunal[] }> {
  const uf = (oabUf || 'ES').toUpperCase();
  const tribunais = scope === 'state'
    ? [`tj${uf.toLowerCase()}`, `trt${TRT_BY_UF[uf] ?? '17'}`]
    : TRIBUNAIS_NACIONAIS;

  const all: DiscoveredProcess[] = [];
  const falhas: FalhaTribunal[] = [];
  if (!process.env.DATAJUD_API_KEY) {
    return { total: 0, processes: [], tribunaisConsultados: 0, falhas: [{ tribunal: '*', erro: 'DATAJUD_API_KEY não configurada' }] };
  }
  const BATCH = 8; // lotes para não estourar rate limit
  for (let i = 0; i < tribunais.length; i += BATCH) {
    const batch = tribunais.slice(i, i + BATCH);
    const results = await Promise.all(batch.map((t) => searchTribunalByOAB(t, oabNumber, uf)));
    results.forEach((r, idx) => {
      all.push(...r.processos);
      if (r.erro) falhas.push({ tribunal: batch[idx], erro: r.erro });
    });
  }

  // Dedup por número de processo
  const seen = new Set<string>();
  const unique = all.filter((p) => (seen.has(p.process_number) ? false : (seen.add(p.process_number), true)));
  return { total: unique.length, processes: unique, tribunaisConsultados: tribunais.length, falhas };
}
