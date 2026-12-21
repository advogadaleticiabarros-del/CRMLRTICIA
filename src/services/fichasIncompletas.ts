/**
 * Fichas incompletas (21/12/2026, pedido da Jessica: "para o ano que vem, a ficha
 * do cliente o máximo preenchida possível").
 *
 * Mostra, por cliente ativo, o que falta e quem pode completar:
 *  - o TRIBUNAL (MNI do TJES 1º grau): CPF, endereço, nascimento, mãe e RG, quando
 *    o cliente tem processo ativo que a consulta ainda não leu (`fichaPeloTribunal`);
 *  - o CLIENTE ou a equipe: telefone e e-mail sempre, e o resto quando o tribunal não tem.
 * Regras puras testadas em tests/fichasIncompletas.test.mjs.
 */
import { db } from '../config/database';
import { sistemaDoProcesso } from './termometroCasos';

export interface FichaParaConferir {
  tipo?: string | null; cpf_cnpj?: string | null; phone?: string | null; email?: string | null; address?: string | null;
  birth_date?: string | Date | null; nome_mae?: string | null; rg?: string | null;
}

type Campo = { chave: keyof FichaParaConferir; rotulo: string; doTribunal: boolean; soPessoa: boolean };
const CAMPOS: Campo[] = [
  { chave: 'cpf_cnpj', rotulo: 'CPF', doTribunal: true, soPessoa: false },
  { chave: 'phone', rotulo: 'telefone', doTribunal: false, soPessoa: false },
  { chave: 'email', rotulo: 'e-mail', doTribunal: false, soPessoa: false },
  { chave: 'address', rotulo: 'endereço', doTribunal: true, soPessoa: false },
  { chave: 'birth_date', rotulo: 'nascimento', doTribunal: true, soPessoa: true },
  { chave: 'nome_mae', rotulo: 'nome da mãe', doTribunal: true, soPessoa: true },
  { chave: 'rg', rotulo: 'RG', doTribunal: true, soPessoa: true },
];

const vazio = (v: unknown) => v == null || (typeof v === 'string' && !v.trim());

export function faltasDaFicha(f: FichaParaConferir, ctx: { tribunalAindaVaiLer: boolean }) {
  const pj = String(f.tipo || '').toUpperCase() === 'PJ';
  const faltando: string[] = [], tribunalCompleta: string[] = [], pedirAoCliente: string[] = [];
  for (const c of CAMPOS) {
    if (pj && c.soPessoa) continue;
    if (!vazio(f[c.chave])) continue;
    const rotulo = c.chave === 'cpf_cnpj' && pj ? 'CNPJ' : c.rotulo;
    faltando.push(rotulo);
    (c.doTribunal && ctx.tribunalAindaVaiLer ? tribunalCompleta : pedirAoCliente).push(rotulo);
  }
  // Mantém a ordem de leitura da tela (CPF, endereço, nascimento…) dentro de cada grupo.
  return { faltando, tribunalCompleta, pedirAoCliente };
}

export function ordenarFichas<T extends { processos_ativos: number; faltando: string[] }>(lista: T[]): T[] {
  return [...lista].sort((a, b) => (Number(b.processos_ativos > 0) - Number(a.processos_ativos > 0)) || (b.faltando.length - a.faltando.length));
}

/** Lista para a tela Clientes → Fichas incompletas. */
export async function listarFichasIncompletas() {
  const [clientes] = await db.query(
    `SELECT c.id, c.name, c.tipo, c.cpf_cnpj, c.phone, c.email, c.address, c.birth_date, c.nome_mae, c.rg, c.is_dative
       FROM clients c WHERE c.status = 'ativo' ORDER BY c.name`
  ) as any;
  const [procs] = await db.query(
    `SELECT client_id, process_number, dados_tribunal_em FROM legal_processes
      WHERE client_id IS NOT NULL AND status = 'ativo' AND monitoring_enabled = 1`
  ) as any;
  const porCliente = new Map<number, any[]>();
  for (const p of procs as any[]) { const l = porCliente.get(p.client_id) || []; l.push(p); porCliente.set(p.client_id, l); }
  const itens = [];
  for (const c of clientes as any[]) {
    const ps = porCliente.get(c.id) || [];
    // Só o TJES 1º grau devolve as partes com CPF/endereço pela ligação oficial (MNI).
    const tribunalAindaVaiLer = ps.some((p) => !p.dados_tribunal_em && sistemaDoProcesso(p.process_number).id === 'tjes_pje1g');
    const r = faltasDaFicha(c, { tribunalAindaVaiLer });
    if (!r.faltando.length) continue;
    itens.push({ id: c.id, nome: c.name, tipo: c.tipo, dativo: !!c.is_dative, processos_ativos: ps.length, ...r });
  }
  const [[semCliente]] = await db.query(
    "SELECT COUNT(*) AS n FROM legal_processes WHERE client_id IS NULL AND status = 'ativo'"
  ) as any;
  return { total_ativos: (clientes as any[]).length, incompletas: ordenarFichas(itens), processos_sem_cliente: Number(semCliente?.n || 0) };
}
