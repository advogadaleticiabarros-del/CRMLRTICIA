/**
 * Partes contrárias (04/12/2026, pedido da Jessica: "contra quem tenho mais processos [...] qual nós mais ganhamos").
 *
 * Junta as partes contrárias de `process_parties` (nossa_parte = 0) por grupo econômico
 * (as empresas do BMG viram "BMG") e mede, por grupo: processos, ativos, decisões
 * (temperatura do processo: quente = a nosso favor, frio = contra, morno = sem decisão),
 * taxa de êxito, valor em causa, áreas, tipos de ação, juízos e clientes.
 *
 * `grupoDaParte` e `resumoPartesContrarias` são puros (testados em
 * tests/partesContrarias.test.mjs); `partesContrariasDoBanco()` só lê o banco.
 * Processo em segredo de justiça não mostra o nome da parte.
 */

export type Temperatura = 'quente' | 'morno' | 'frio';

export interface ProcessoComPartes {
  id: number;
  process_number: string | null;
  client_id: number | null;
  client_name: string | null;
  status: string;
  temperatura: string | null;
  judicial_area: string | null;
  classe: string | null;
  orgao_julgador: string | null;
  valor_causa: number | string | null;
  distribution_date: string | Date | null;
  ultimo_movimento_em: string | Date | null;
  confidential: number | boolean;
  contrarias: string[];
}

const SEGREDO = 'Em segredo de justiça';

/** Ordem importa: o primeiro padrão que casar define o grupo. */
const GRUPOS: Array<[RegExp, string]> = [
  [/\bBMG\b/, 'BMG'],
  [/\bITAU\b/, 'Itaú'],
  [/\bINSTITUTO NACIONAL DO SEGURO SOCIAL\b|\bINSS\b/, 'INSS'],
  [/\bAGIBANK\b|\bAGIPLAN\b/, 'Agibank'],
  [/\bBANCO PAN\b|^PAN S\.?A/, 'Pan'],
  [/\bC6\b/, 'C6'],
  [/\bFACTA\b/, 'Facta'],
  [/\bPINE\b/, 'Pine'],
  [/\bBRADESCO\b/, 'Bradesco'],
  [/\bSANTANDER\b|\bOLE CONSIGNADO\b/, 'Santander'],
  [/\bCAIXA ECONOMICA\b/, 'Caixa'],
  [/\bBANCO DO BRASIL\b/, 'Banco do Brasil'],
  [/\bBANRISUL\b|\bESTADO DO RIO GRANDE DO SUL\b/, 'Banrisul'],
  [/\bMERCANTIL\b/, 'Mercantil'],
  [/\bDAYCOVAL\b/, 'Daycoval'],
  [/\bSAFRA\b/, 'Safra'],
  [/\bMAXIMA\b|\bBANCO MASTER\b/, 'Banco Master'],
  [/\bCAPITAL CONSIG\b/, 'Capital Consig'],
  [/\bPICPAY\b/, 'PicPay'],
  [/\bNU PAGAMENTOS\b|\bNUBANK\b/, 'Nubank'],
  [/\bCETELEM\b|\bBNP PARIBAS\b/, 'Cetelem'],
  [/\bUNIMED\b/, 'Unimed'],
  [/^UNIAO\b|\bFAZENDA NACIONAL\b/, 'União'],
  [/\bESTADO DO ESPIRITO SANTO\b/, 'Estado do ES'],
];

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const titulo = (s: string) => s.toLowerCase()
  .replace(/(^|[\s(/-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
  .replace(/(?<=\s)(E|De|Da|Do|Das|Dos)(?=\s)/g, (m) => m.toLowerCase())
  .replace(/\bS\.a\.?(?=\s|$)/g, 'S.A.').replace(/\bS\/a\b/g, 'S/A').replace(/\b(Me|Epp|Eireli)$/g, (m) => m.toUpperCase());

/** Grupo econômico (ou nome arrumado) de uma parte contrária. */
export function grupoDaParte(nome: string | null | undefined): string | null {
  const limpo = String(nome || '').replace(/\s+/g, ' ').trim();
  if (!limpo) return null;
  const n = semAcento(limpo).toUpperCase();
  for (const [re, grupo] of GRUPOS) if (re.test(n)) return grupo;
  const mun = n.match(/^MUNICIPIO DE (.+)$/);
  if (mun) return `Município de ${titulo(mun[1])}`;
  return titulo(limpo);
}

const dia = (d: string | Date | null) => (d ? new Date(d instanceof Date ? d : String(d).slice(0, 10) + 'T00:00:00Z') : null);
const iso = (d: string | Date | null) => { const x = dia(d); return x && !isNaN(+x) ? x.toISOString().slice(0, 10) : null; };
const temp = (t: string | null): Temperatura => (t === 'quente' || t === 'frio' ? t : 'morno');
const ATIVO = (s: string) => s === 'ativo' || s === 'suspenso';

function contar(valores: Array<string | null>, limite = 8) {
  const m = new Map<string, number>();
  for (const v of valores) if (v) m.set(v, (m.get(v) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limite).map(([nome, n]) => ({ nome, n }));
}

const taxa = (q: number, f: number) => (q + f ? Math.round((q / (q + f)) * 100) : null);

/** Ranking das partes contrárias, mais processos primeiro. */
export function resumoPartesContrarias(processos: ProcessoComPartes[], hoje = new Date()) {
  const grupos = new Map<string, { nomes: Set<string>; procs: Map<number, ProcessoComPartes> }>();
  let semParte = 0;
  for (const p of processos) {
    const nomes = p.contrarias.map((n) => String(n || '').trim()).filter(Boolean);
    if (!nomes.length) { semParte++; continue; }
    const pares: Array<[string, string | null]> = Number(p.confidential)
      ? [[SEGREDO, null]]
      : nomes.map((n) => [grupoDaParte(n) as string, n]);
    for (const [g, nome] of pares) {
      if (!grupos.has(g)) grupos.set(g, { nomes: new Set(), procs: new Map() });
      const it = grupos.get(g)!;
      if (nome) it.nomes.add(nome);
      it.procs.set(p.id, p);
    }
  }

  const diasDesde = (d: string | Date | null) => { const x = dia(d); return x && !isNaN(+x) ? Math.floor((+hoje - +x) / 86400000) : null; };

  const partes = [...grupos.entries()].map(([grupo, it]) => {
    const lista = [...it.procs.values()];
    const decisoes = { quente: 0, morno: 0, frio: 0 };
    const decAtivos = { quente: 0, morno: 0, frio: 0 };
    let valor = 0; let ativos = 0; let parados = 0;
    for (const p of lista) {
      const t = temp(p.temperatura);
      decisoes[t]++;
      if (ATIVO(p.status)) { ativos++; decAtivos[t]++; const d = diasDesde(p.ultimo_movimento_em); if (d == null || d > 100) parados++; }
      valor += Number(p.valor_causa) || 0;
    }
    const datas = lista.map((p) => iso(p.distribution_date)).filter(Boolean).sort() as string[];
    return {
      grupo,
      nomes: [...it.nomes].sort(),
      processos: lista.length,
      ativos,
      encerrados: lista.length - ativos,
      parados,
      decisoes,
      decisoes_ativos: decAtivos,
      taxa_exito: taxa(decisoes.quente, decisoes.frio),
      valor_em_causa: Math.round(valor * 100) / 100,
      clientes: new Set(lista.map((p) => p.client_id).filter((x) => x != null)).size,
      primeiro_ajuizamento: datas[0] || null,
      ultimo_ajuizamento: datas[datas.length - 1] || null,
      por_area: contar(lista.map((p) => p.judicial_area)),
      por_classe: contar(lista.map((p) => p.classe)),
      por_orgao: contar(lista.map((p) => p.orgao_julgador), 5),
      lista: lista.map((p) => ({
        id: p.id, process_number: p.process_number, client_name: p.client_name, status: p.status,
        temperatura: temp(p.temperatura), judicial_area: p.judicial_area, classe: p.classe, orgao_julgador: p.orgao_julgador,
        valor_causa: Number(p.valor_causa) || null, distribution_date: iso(p.distribution_date),
        ultimo_movimento_em: iso(p.ultimo_movimento_em), dias_parado: diasDesde(p.ultimo_movimento_em),
      })).sort((a, b) => String(b.distribution_date || '').localeCompare(String(a.distribution_date || ''))),
    };
  }).sort((a, b) => b.processos - a.processos || b.valor_em_causa - a.valor_em_causa || a.grupo.localeCompare(b.grupo));

  const decisoes = { quente: 0, morno: 0, frio: 0 };
  for (const p of processos) decisoes[temp(p.temperatura)]++;
  return {
    total_processos: processos.length,
    sem_parte_contraria: semParte,
    total_partes: partes.length,
    decisoes,
    taxa_exito: taxa(decisoes.quente, decisoes.frio),
    partes,
  };
}

/** Lê os processos e as partes contrárias do banco e monta o resumo. */
export async function partesContrariasDoBanco() {
  const { db } = await import('../config/database');
  const [procs] = await db.query(
    `SELECT lp.id, lp.process_number, lp.client_id, c.name AS client_name, lp.status, lp.temperatura, lp.judicial_area,
            lp.classe, lp.orgao_julgador, COALESCE(NULLIF(lp.valor_causa, 0), cs.valor_causa) AS valor_causa,
            lp.distribution_date, lp.confidential,
            GREATEST(COALESCE(mv.ult, '1000-01-01'), COALESCE(lp.last_movement_at, '1000-01-01')) AS ultimo_raw
       FROM legal_processes lp
       LEFT JOIN clients c ON c.id = lp.client_id
       LEFT JOIN cases cs ON cs.id = lp.case_id
       LEFT JOIN (SELECT process_id, MAX(movement_date) AS ult FROM process_movements GROUP BY process_id) mv ON mv.process_id = lp.id`
  ) as any;
  const [partes] = await db.query(
    "SELECT process_id, nome FROM process_parties WHERE nossa_parte = 0 AND polo IN ('ativo', 'passivo')"
  ) as any;
  const porProc = new Map<number, string[]>();
  for (const p of partes) { if (!porProc.has(p.process_id)) porProc.set(p.process_id, []); porProc.get(p.process_id)!.push(p.nome); }
  return resumoPartesContrarias(procs.map((p: any) => {
    const ult = p.ultimo_raw && String(p.ultimo_raw instanceof Date ? p.ultimo_raw.toISOString() : p.ultimo_raw).slice(0, 4) !== '1000' ? p.ultimo_raw : null;
    return { ...p, ultimo_movimento_em: ult, contrarias: porProc.get(p.id) || [] };
  }));
}
