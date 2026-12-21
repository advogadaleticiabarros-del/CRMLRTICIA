/**
 * Reserva (RDB da conta Nubank da Dra.) — pedido da Jessica, 21/12/2026:
 * gráfico de evolução a partir dos R$ 15.000 do fim de 2025, com meta e
 * supermeta.
 *
 * O extrato só traz aplicações e resgates ("Aplicação RDB"/"Resgate RDB",
 * transferência interna). O SALDO vem de pontos informados à mão
 * (`reserva_registros`, tipo 'saldo'). Entre dois pontos, o rendimento é o
 * que sobra depois das movimentações; a curva o espalha a uma taxa diária
 * constante, para passar exatamente pelos dois saldos informados.
 */
import { db } from '../config/database';

export interface Ponto { data: string; valor: number }
export interface Meta { tipo: 'meta' | 'supermeta'; data: string; valor: number; nota?: string | null }
export interface MesReserva {
  mes: string; saldo: number; aplicado: number; resgatado: number; rendimento: number; informado: boolean;
}

const DIA = 86400000;
const t = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`);
const r2 = (n: number) => Math.round(n * 100) / 100;

function fimDoMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}
function proxMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
}

/** Saldo em `fim` partindo de `saldoInicial`, com os fluxos no caminho e a taxa diária r. */
function projetar(inicio: string, fim: string, saldoInicial: number, fluxos: Ponto[], r: number): number {
  let saldo = saldoInicial; let dia = t(inicio);
  for (const f of fluxos.filter((x) => t(x.data) > t(inicio) && t(x.data) <= t(fim)).sort((a, b) => t(a.data) - t(b.data))) {
    saldo = saldo * Math.pow(1 + r, (t(f.data) - dia) / DIA) + f.valor;
    dia = t(f.data);
  }
  return saldo * Math.pow(1 + r, (t(fim) - dia) / DIA);
}

/** Taxa diária constante que leva o saldo inicial ao final, dadas as movimentações. */
export function taxaPorDia(p: { inicio: string; fim: string; saldoInicial: number; saldoFinal: number; fluxos: Ponto[] }): number {
  let lo = -0.01; let hi = 0.01;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (projetar(p.inicio, p.fim, p.saldoInicial, p.fluxos, mid) < p.saldoFinal) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

export function evolucaoReserva(p: { saldos: Ponto[]; fluxos: Ponto[]; ate: string; metas?: Meta[] }) {
  const saldos = [...p.saldos].sort((a, b) => t(a.data) - t(b.data));
  const metas = (p.metas || []).map((m) => ({ ...m, valor: Number(m.valor) }));
  if (!saldos.length) return { meses: [] as MesReserva[], saldo_atual: null as number | null, data_saldo: null as string | null, metas };

  // taxa de cada trecho entre saldos informados; depois do último, sem rendimento estimado
  const trechos = saldos.slice(0, -1).map((s, i) => ({
    de: s.data, ate: saldos[i + 1].data,
    r: taxaPorDia({ inicio: s.data, fim: saldos[i + 1].data, saldoInicial: s.valor, saldoFinal: saldos[i + 1].valor, fluxos: p.fluxos }),
  }));
  const taxaEm = (d: string) => trechos.find((x) => t(d) > t(x.de) && t(d) <= t(x.ate))?.r ?? 0;

  // saldo diário simulado, ancorado em cada saldo informado
  const saldoEm = (d: string): number => {
    const ancora = [...saldos].reverse().find((s) => t(s.data) <= t(d))!;
    if (!ancora) return 0;
    const r = taxaEm(d) || (trechos.find((x) => x.de === ancora.data)?.r ?? 0);
    return projetar(ancora.data, d, ancora.valor, p.fluxos, r);
  };

  const meses: MesReserva[] = [];
  let mes = saldos[0].data.slice(0, 7);
  let anterior = saldos[0].valor;
  let ini = saldos[0].data;
  const ultimoInformado = saldos[saldos.length - 1];
  meses.push({ mes, saldo: r2(anterior), aplicado: 0, resgatado: 0, rendimento: 0, informado: true });
  while (mes < p.ate) {
    mes = proxMes(mes);
    const fim = mes === ultimoInformado.data.slice(0, 7) ? ultimoInformado.data : fimDoMes(mes);
    const doMes = p.fluxos.filter((f) => t(f.data) > t(ini) && t(f.data) <= t(fim));
    const aplicado = doMes.filter((f) => f.valor > 0).reduce((s, f) => s + f.valor, 0);
    const resgatado = -doMes.filter((f) => f.valor < 0).reduce((s, f) => s + f.valor, 0);
    const saldo = saldoEm(fim);
    meses.push({
      mes, saldo: r2(saldo), aplicado: r2(aplicado), resgatado: r2(resgatado),
      rendimento: r2(saldo - anterior - aplicado + resgatado),
      informado: saldos.some((s) => s.data.slice(0, 7) === mes && t(s.data) === t(fim)),
    });
    anterior = saldo;
    ini = fim;
  }

  const atual = ultimoInformado.valor;
  return {
    meses, saldo_atual: atual, data_saldo: ultimoInformado.data,
    metas: metas.map((m) => ({ ...m, falta: r2(Math.max(0, m.valor - atual)) })),
  };
}

// ── banco ────────────────────────────────────────────────────────────────

export async function getEvolucaoReserva(ate?: string) {
  const [regs] = await db.query(
    "SELECT tipo, DATE_FORMAT(data, '%Y-%m-%d') AS data, valor, nota FROM reserva_registros ORDER BY data"
  ) as any;
  const [flx] = await db.query(
    `SELECT DATE_FORMAT(COALESCE(paid_at, due_date), '%Y-%m-%d') AS data,
            CASE WHEN type = 'saida' THEN amount ELSE -amount END AS valor
       FROM cashflow_entries
      WHERE origin = 'extrato_nubank' AND is_transferencia_interna = 1
        AND counterparty IN ('Aplicação RDB', 'Resgate RDB')`
  ) as any;
  const hoje = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 7);
  return evolucaoReserva({
    saldos: regs.filter((r: any) => r.tipo === 'saldo').map((r: any) => ({ data: r.data, valor: Number(r.valor) })),
    fluxos: flx.map((f: any) => ({ data: f.data, valor: Number(f.valor) })),
    metas: regs.filter((r: any) => r.tipo !== 'saldo').map((r: any) => ({ tipo: r.tipo, data: r.data, valor: Number(r.valor), nota: r.nota })),
    ate: ate || hoje,
  });
}

export const TIPOS_REGISTRO = ['saldo', 'meta', 'supermeta'] as const;

/** Grava um saldo informado, ou a meta/supermeta (uma por tipo e data). */
export async function registrarReserva(p: { tipo: string; data: string; valor: number; nota?: string | null; userId: number }) {
  if (!(TIPOS_REGISTRO as readonly string[]).includes(p.tipo)) throw Object.assign(new Error('tipo inválido'), { status: 400 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.data)) throw Object.assign(new Error('data inválida (AAAA-MM-DD)'), { status: 400 });
  if (!Number.isFinite(p.valor) || p.valor < 0 || p.valor > 100_000_000) throw Object.assign(new Error('valor inválido'), { status: 400 });
  if (p.tipo !== 'saldo') {
    // meta e supermeta: uma de cada; a nova substitui a anterior
    await db.query('DELETE FROM reserva_registros WHERE tipo = ?', [p.tipo]);
  }
  await db.query(
    `INSERT INTO reserva_registros (tipo, data, valor, nota, created_by) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE valor = VALUES(valor), nota = VALUES(nota), created_by = VALUES(created_by)`,
    [p.tipo, p.data, p.valor, p.nota || null, p.userId]
  );
}
