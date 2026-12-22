import type { Request, Response, NextFunction } from 'express';
import { db } from '../config/database';
import { criarLicencaSaas, rotaGravaSemLicenca } from './licencaSaas';

/**
 * Licença com as dependências reais: banco, rede e relógio (regras em licencaSaas.ts).
 * No CRM da Dra. Letícia (sem SAAS_LICENCA_* no .env) tudo aqui fica desligado.
 */

// Só a equipe ocupa vaga do plano; cliente e parceiro que entram pelo portal não contam.
export const PAPEIS_FORA_DA_VAGA = ['cliente', 'parceiro_portal'];

const inicioDoMesSP = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }).slice(0, 8) + '01';

export async function contarUsoIaMes(): Promise<number> {
  const [r] = await db.query(
    "SELECT COALESCE(SUM(chamadas),0) AS n FROM ia_uso_diario WHERE dia >= ? AND provedor <> 'laya'", [inicioDoMesSP()]
  ) as any;
  return Number(r[0]?.n || 0);
}

export async function contarUsuariosDaEquipe(): Promise<number> {
  const [r] = await db.query(
    `SELECT COUNT(*) AS n FROM users WHERE active = 1 AND role NOT IN (${PAPEIS_FORA_DA_VAGA.map(() => '?').join(',')})`, PAPEIS_FORA_DA_VAGA
  ) as any;
  return Number(r[0]?.n || 0);
}

function versaoDoCrm(): string {
  try { return String(require('../../package.json').version || ''); } catch { return ''; }
}

export const licencaSaas = criarLicencaSaas({
  env: process.env,
  agora: () => Date.now(),
  enviar: async (url, op) => {
    const r = await fetch(url, { ...op, signal: AbortSignal.timeout(15000) });
    return { status: r.status, dados: await r.json().catch(() => ({})) };
  },
  contarUsoIaMes,
  contarUsuarios: contarUsuariosDaEquipe,
  versao: versaoDoCrm(),
});

// Em só leitura, recusa toda gravação vinda da tela, da API ou do Claude (menos as rotas livres).
export function exigirLicencaParaGravar(req: Request, res: Response, next: NextFunction) {
  if (licencaSaas.modoCasa() || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (rotaGravaSemLicenca(String(req.originalUrl || '').split('?')[0])) return next();
  const l = licencaSaas.atual();
  if (l.pode_gravar) return next();
  res.status(403).json({ error: l.aviso || 'O CRM está só para consulta.', licenca: true });
}

// Vaga para mais um usuário da equipe? null = pode; texto = motivo da recusa.
export async function motivoSemVagaDeUsuario(papel: string): Promise<string | null> {
  if (licencaSaas.modoCasa() || PAPEIS_FORA_DA_VAGA.includes(papel)) return null;
  const lim = licencaSaas.atual().limites?.usuarios;
  if (lim == null) return null;
  const n = await contarUsuariosDaEquipe();
  return n >= lim ? `O plano do escritório permite ${lim} usuários da equipe, e todos estão em uso. Desative alguém ou fale com a Satelis para contratar usuário extra.` : null;
}

let timer: NodeJS.Timeout | null = null;
// Liga a consulta à Central (na subida e a cada 15 min). No modo casa não faz nada.
export function iniciarLicencaSaas(aoAtualizar?: () => void): void {
  if (licencaSaas.modoCasa() || timer) return;
  const rodar = () => licencaSaas.atualizar().then(l => {
    if (!l.pode_gravar) console.warn('⚠️  [licença] CRM só para consulta:', l.aviso);
    aoAtualizar?.();
  }).catch(() => {});
  rodar();
  timer = setInterval(rodar, 15 * 60e3);
  timer.unref?.();
  console.log('🔑 Licença da Satelis ligada (consulta a cada 15 min)');
}
