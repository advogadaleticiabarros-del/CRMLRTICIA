import { db } from '../config/database';
import { licencaSaas, contarUsoIaMes } from './licencaSaasMysql';

/**
 * Contadores do escritório virtual: uso de IA por provedor por dia e ações
 * dos agentes. As duas funções são "dispare e esqueça": nunca lançam nem
 * atrasam quem chamou (registro é só para a tela de métricas).
 */

const hojeSP = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

export function registrarUsoIa(provedor: 'openai' | 'openai_smart' | 'groq' | 'gemini' | 'laya'): void {
  if (provedor !== 'laya') contarNaCota();
  db.query(
    'INSERT INTO ia_uso_diario (dia, provedor, chamadas) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE chamadas = chamadas + 1',
    [hojeSP(), provedor]
  ).catch(() => { /* tabela pode não existir antes da migration 156 */ });
}

export function registrarAcaoAgente(agente: string, texto: string): void {
  db.query('INSERT INTO agente_acoes (agente, texto) VALUES (?, ?)', [agente, String(texto).slice(0, 300)])
    .catch(() => { /* idem */ });
}

// ---------- Cota de IA do plano (CRM vendido como assinatura, 22/12/2026) ----------
// No modo casa (CRM da Dra. Letícia) nada disto limita: chaveIa devolve a chave do .env.
// Na cópia de um assinante, o uso do mês fica em memória (somado a cada chamada e relido do
// banco a cada 5 min) e, ao chegar no limite do plano, a chave some até o mês virar.
const mesSP = () => hojeSP().slice(0, 7);
let usoDoMes = 0;
let mesDoUso = mesSP();

function contarNaCota(): void {
  if (mesSP() !== mesDoUso) { mesDoUso = mesSP(); usoDoMes = 0; }
  usoDoMes++;
}

export async function recarregarUsoIaDoMes(): Promise<number> {
  const n = await contarUsoIaMes().catch(() => usoDoMes);
  mesDoUso = mesSP(); usoDoMes = n;
  return n;
}

export function usoIaDoMes(): number {
  if (mesSP() !== mesDoUso) { mesDoUso = mesSP(); usoDoMes = 0; }
  return usoDoMes;
}

// Motivo para não chamar a IA agora (limite do plano atingido); null = pode chamar.
export function motivoIaBloqueada(): string | null {
  return licencaSaas.cotaIa(usoIaDoMes());
}

// Chave de um provedor de IA (OPENAI_API_KEY, GEMINI_API_KEY, GROQ_API_KEY), ou nada se a cota acabou.
export function chaveIa(nome: 'OPENAI_API_KEY' | 'GEMINI_API_KEY' | 'GROQ_API_KEY'): string | undefined {
  if (motivoIaBloqueada()) return undefined;
  return process.env[nome];
}
