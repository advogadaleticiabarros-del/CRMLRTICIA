/**
 * Licença do CRM vendido como assinatura (SaaS da Satelis, 22/12/2026).
 *
 * Cada escritório assinante roda a sua cópia do CRM com SAAS_LICENCA_URL e SAAS_LICENCA_CHAVE
 * no .env. A cópia consulta a Satelis Central, que diz se ela está liberada (pode gravar),
 * qual o plano, os limites (usuários, chamadas de IA por mês, WhatsApp) e o aviso a mostrar.
 *
 * Sem essas variáveis é o "modo casa": tudo liberado e sem limite. É o caso do CRM da
 * Dra. Letícia, que não passa pela licença.
 *
 * Se a Central sair do ar, a cópia segue com a última licença por até 7 dias; depois fica só
 * para consulta. Um CRM recém-ligado que nunca falou com a Central também tem 7 dias.
 */

export type Limites = { usuarios: number; ia_chamadas_mes: number; whatsapp_numeros: number };

export type Licenca = {
  modo: 'casa' | 'saas';
  situacao: string;
  pode_gravar: boolean;
  aviso: string | null;
  plano: { codigo: string; nome: string } | null;
  limites: Limites | null;
  recursos: string[] | null;
  sem_contato_desde?: string | null;
};

export type DepsLicenca = {
  env: Record<string, string | undefined>;
  agora: () => number;
  enviar: (url: string, op: { method: string; headers: Record<string, string>; body: string }) => Promise<{ status: number; dados: any }>;
  contarUsoIaMes: () => Promise<number>;
  contarUsuarios: () => Promise<number>;
  versao: string;
};

export const TOLERANCIA_SEM_CONTATO_MS = 7 * 24 * 3600e3;

const CASA: Licenca = { modo: 'casa', situacao: 'casa', pode_gravar: true, aviso: null, plano: null, limites: null, recursos: null };

// Rotas que continuam gravando mesmo em só leitura: entrar/sair, eventos que chegam de fora
// (WhatsApp, Asaas, formulário do site), as pontes do tribunal e do Obsidian e a própria licença.
const ROTAS_LIVRES = ['/api/auth', '/api/public', '/api/mni-ponte', '/api/obsidian-ponte', '/api/licenca'];
export const rotaGravaSemLicenca = (caminho: string) => ROTAS_LIVRES.some(r => caminho === r || caminho.startsWith(r + '/'));

export function criarLicencaSaas(deps: DepsLicenca) {
  // Lidas na hora (não na criação): o .env pode ser carregado depois deste módulo.
  const url = () => (deps.env.SAAS_LICENCA_URL || '').replace(/\/+$/, '');
  const chave = () => deps.env.SAAS_LICENCA_CHAVE || '';
  const ehCasa = () => !url() || !chave();
  const inicio = deps.agora();
  let ultima: Licenca | null = null;
  let ultimoContato = 0;

  function atual(): Licenca {
    if (ehCasa()) return CASA;
    const t = deps.agora();
    if (ultima) {
      if (t - ultimoContato <= TOLERANCIA_SEM_CONTATO_MS) return ultima;
      return { ...ultima, pode_gravar: false, sem_contato_desde: new Date(ultimoContato).toISOString(),
        aviso: 'O CRM está sem contato com a Satelis há mais de 7 dias e ficou só para consulta. Fale com a Satelis.' };
    }
    if (t - inicio <= TOLERANCIA_SEM_CONTATO_MS) {
      return { modo: 'saas', situacao: 'verificando', pode_gravar: true, aviso: null, plano: null, limites: null, recursos: null };
    }
    return { modo: 'saas', situacao: 'sem_contato', pode_gravar: false, plano: null, limites: null, recursos: null,
      aviso: 'O CRM não conseguiu confirmar a assinatura com a Satelis e ficou só para consulta. Fale com a Satelis.' };
  }

  async function atualizar(): Promise<Licenca> {
    if (ehCasa()) return CASA;
    try {
      const corpo = { ia_chamadas_mes: await deps.contarUsoIaMes().catch(() => null), usuarios: await deps.contarUsuarios().catch(() => null), versao: deps.versao };
      const r = await deps.enviar(url() + '/api/licenca', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Licenca': chave(), 'X-Satelis': '1' },
        body: JSON.stringify(corpo),
      });
      if (r.status === 200 && r.dados && typeof r.dados.pode_gravar === 'boolean') {
        const d = r.dados;
        ultima = { modo: 'saas', situacao: String(d.situacao), pode_gravar: d.pode_gravar, aviso: d.aviso || null,
          plano: d.plano || null, limites: d.limites || null, recursos: Array.isArray(d.recursos) ? d.recursos : null };
        ultimoContato = deps.agora();
      } else if (r.status === 401) {
        ultima = { modo: 'saas', situacao: 'chave_invalida', pode_gravar: false, plano: null, limites: null, recursos: null,
          aviso: 'A chave de licença deste CRM não foi aceita pela Satelis. O CRM está só para consulta.' };
        ultimoContato = deps.agora();
      }
    } catch { /* Central fora do ar: segue com a última licença (ver atual()) */ }
    return atual();
  }

  // Mensagem de bloqueio quando o uso do mês chegou ao limite do plano; null = pode chamar a IA.
  function cotaIa(usoMes: number): string | null {
    const lim = atual().limites?.ia_chamadas_mes;
    if (ehCasa() || lim == null) return null;
    if (usoMes >= lim) return `O escritório usou o limite de ${lim} chamadas de IA deste mês. A IA volta no dia 1º, ou fale com a Satelis para aumentar o limite.`;
    return null;
  }

  return { atual, atualizar, cotaIa, modoCasa: ehCasa };
}

export type LicencaSaas = ReturnType<typeof criarLicencaSaas>;
