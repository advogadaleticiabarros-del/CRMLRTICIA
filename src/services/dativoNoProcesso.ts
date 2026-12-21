/**
 * Demanda dativa com número de processo vira processo monitorado (21/12/2026).
 *
 * Antes, 17 demandas tinham o número mas nunca viraram processo: o tribunal
 * nunca era consultado, os andamentos não chegavam e a ficha do assistido
 * ficava vazia (CPF, nascimento, mãe e endereço vêm do MNI, `fichaPeloTribunal`).
 * Roda antes de cada rodada do MNI (crons/index.ts), então o processo criado
 * já é lido na mesma passada.
 *
 * Regras:
 *  - número com dígito verificador errado não vira processo (aparece no resumo);
 *  - processo que já existe (mesmos dígitos) só é ligado, nunca duplicado;
 *  - processo novo nasce com o cliente da demanda, monitorado, e sigiloso se for de família.
 */
import { db } from '../config/database';
import { cnjValido, formatarCnj } from '../utils/cnj';

export interface DativoSemProcesso { id: number; process_number: string | null; client_id: number | null; area: string | null }
export type AcaoDativo =
  | { dativoId: number; acao: 'ligar'; processId: number }
  | { dativoId: number; acao: 'criar'; numero: string; digitos: string; clientId: number | null; area: string | null; sigilo: boolean }
  | { dativoId: number; acao: 'ligar_ao_criado'; digitos: string }
  | { dativoId: number; acao: 'numero_invalido'; numero: string };

/** Regra pura: o que fazer com cada demanda sem processo ligado. Demanda sem número fica de fora. */
export function planoLigacaoDativos(dativos: DativoSemProcesso[], existentes: Map<string, number>): AcaoDativo[] {
  const criados = new Set<string>();
  const out: AcaoDativo[] = [];
  for (const d of dativos) {
    const digitos = String(d.process_number ?? '').replace(/\D/g, '');
    if (!digitos) continue;
    if (!cnjValido(digitos)) { out.push({ dativoId: d.id, acao: 'numero_invalido', numero: String(d.process_number) }); continue; }
    const pid = existentes.get(digitos);
    if (pid) { out.push({ dativoId: d.id, acao: 'ligar', processId: pid }); continue; }
    if (criados.has(digitos)) { out.push({ dativoId: d.id, acao: 'ligar_ao_criado', digitos }); continue; }
    criados.add(digitos);
    out.push({ dativoId: d.id, acao: 'criar', numero: formatarCnj(digitos), digitos, clientId: d.client_id, area: d.area || null, sigilo: d.area === 'familia' });
  }
  return out;
}

/** Executa o plano no banco. Devolve o resumo para o registro da rotina. */
export async function ligarDativosAosProcessos(): Promise<{ ligados: number; criados: number; numerosInvalidos: string[] }> {
  const [dativos] = await db.query(
    `SELECT id, process_number, client_id, area FROM dative_cases
      WHERE legal_process_id IS NULL AND process_number IS NOT NULL AND process_number <> ''
        AND status <> 'recusada' ORDER BY id`
  ) as any;
  if (!dativos.length) return { ligados: 0, criados: 0, numerosInvalidos: [] };
  const digs = [...new Set(dativos.map((d: any) => String(d.process_number).replace(/\D/g, '')).filter(Boolean))];
  const [procs] = digs.length
    ? await db.query("SELECT id, REGEXP_REPLACE(process_number, '[^0-9]', '') AS d FROM legal_processes WHERE REGEXP_REPLACE(process_number, '[^0-9]', '') IN (?)", [digs]) as any
    : [[]];
  const existentes = new Map<string, number>(procs.map((p: any) => [String(p.d), Number(p.id)]));
  const plano = planoLigacaoDativos(dativos, existentes);

  const { TRIBUNAIS, aliasFromProcessNumber } = await import('./datajud');
  const [[adv]] = await db.query('SELECT id FROM lawyers WHERE active = 1 ORDER BY id LIMIT 1') as any;
  const criadosAgora = new Map<string, number>();
  const ligar = (pid: number, did: number) => db.query('UPDATE dative_cases SET legal_process_id = ? WHERE id = ? AND legal_process_id IS NULL', [pid, did]);
  let ligados = 0, criados = 0;
  const numerosInvalidos: string[] = [];
  for (const a of plano) {
    if (a.acao === 'numero_invalido') { numerosInvalidos.push(`demanda ${a.dativoId}: ${a.numero}`); continue; }
    if (a.acao === 'ligar') { await ligar(a.processId, a.dativoId); ligados++; continue; }
    if (a.acao === 'ligar_ao_criado') { const pid = criadosAgora.get(a.digitos); if (pid) { await ligar(pid, a.dativoId); ligados++; } continue; }
    const alias = aliasFromProcessNumber(a.digitos);
    const court = (alias && (TRIBUNAIS as any)[alias]?.nome) || (alias ? alias.replace('api_publica_', '').toUpperCase() : null);
    const [ins] = await db.query(
      `INSERT INTO legal_processes (client_id, lawyer_id, process_number, court, court_alias, judicial_area, status, source, confidential, monitoring_enabled)
       VALUES (?, ?, ?, ?, ?, ?, 'ativo', 'dativo', ?, 1)`,
      [a.clientId, adv?.id ?? null, a.numero, court, alias, a.area, a.sigilo ? 1 : 0]
    ) as any;
    criadosAgora.set(a.digitos, ins.insertId);
    await ligar(ins.insertId, a.dativoId);
    criados++; ligados++;
  }
  return { ligados, criados, numerosInvalidos };
}
