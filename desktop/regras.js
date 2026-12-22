/**
 * Regras do programa "CRM Jurídico" para Windows, sem depender do Electron
 * (testadas em tests/programaDesktop.test.mjs).
 */

export const CRM_PADRAO = 'https://crm.advogadaleticiabarros.com.br';

/** A janela só navega dentro do CRM; o resto abre no navegador normal. */
export function dentroDoCrm(url, crm = CRM_PADRAO) {
  try {
    const u = new URL(url);
    const base = new URL(crm);
    return u.protocol === 'https:' && u.host === base.host;
  } catch {
    return false;
  }
}

/** Só links web comuns vão para o navegador (nunca file:, javascript:, programas). */
export function podeAbrirFora(url) {
  try {
    return ['https:', 'http:', 'mailto:', 'tel:'].includes(new URL(url).protocol);
  } catch {
    return false;
  }
}

/** Permissões que a página do CRM pode pedir ao Windows. */
export const PERMISSOES_LIBERADAS = new Set(['notifications', 'clipboard-sanitized-write', 'clipboard-read', 'fullscreen']);

/**
 * Pedido de permissão da página (setPermissionRequestHandler). Além da lista acima,
 * o microfone é liberado para o assistente de voz (09/12/2026), mas só áudio e só
 * vindo do CRM. Câmera, localização e arquivos continuam negados.
 */
export function permitir(permissao, detalhes, crm = CRM_PADRAO) {
  const origem = detalhes?.requestingUrl;
  if (!origem || !dentroDoCrm(origem, crm)) return false;
  if (permissao === 'media') {
    const tipos = Array.isArray(detalhes.mediaTypes) ? detalhes.mediaTypes : [];
    return tipos.length > 0 && tipos.every((t) => t === 'audio');
  }
  return PERMISSOES_LIBERADAS.has(permissao);
}

/** Conferência síncrona de permissão (setPermissionCheckHandler), com a mesma regra. */
export function conferirPermissao(permissao, origem, detalhes, crm = CRM_PADRAO) {
  if (!origem || !dentroDoCrm(origem, crm)) return false;
  if (permissao === 'media') return detalhes?.mediaType === 'audio';
  return PERMISSOES_LIBERADAS.has(permissao);
}

export function textoDaPonte(estado) {
  return ({
    conectada: 'Ponte do TJES: conectada',
    sem_contato: 'Ponte do TJES: sem internet ou CRM fora do ar',
    recusada: 'Ponte do TJES: chave recusada pelo CRM',
    desligada: 'Ponte do TJES: desligada neste computador',
  })[estado] || 'Ponte do TJES: iniciando…';
}

/**
 * Quando avisar no Windows que a ponte do TJES caiu (10/12/2026).
 * Antes avisava na primeira falha: cada deploy do CRM e cada piscada do Wi-Fi
 * (30 s a 2 min) virava "a ponte perdeu a conexão", várias vezes por dia, sem
 * nenhuma consulta ao TJES perdida. Agora só avisa se ficar `toleranciaMs` sem
 * contato, uma vez por queda, e avisa de novo quando volta.
 * `avaliar(estado)` é chamado a cada mudança e periodicamente; devolve
 * 'caiu', 'voltou' ou null.
 */
export function criarAvisoDaPonte({ toleranciaMs = 5 * 60_000, agora = () => Date.now() } = {}) {
  let caiuEm = null;
  let avisou = false;
  return {
    avaliar(estado) {
      if (estado === 'sem_contato') {
        if (caiuEm == null) caiuEm = agora();
        if (!avisou && agora() - caiuEm >= toleranciaMs) { avisou = true; return 'caiu'; }
        return null;
      }
      caiuEm = null;
      if (estado === 'conectada' && avisou) { avisou = false; return 'voltou'; }
      if (estado === 'desligada') avisou = false;
      return null;
    },
  };
}

/** Configurações do programa, com valores padrão seguros. */
export function lerPreferencias(texto) {
  const padrao = { iniciarComWindows: true, ponteAtiva: true, obsidianAtiva: true };
  try {
    const p = JSON.parse(texto || '{}');
    const sim = (k) => (typeof p[k] === 'boolean' ? p[k] : padrao[k]);
    return { iniciarComWindows: sim('iniciarComWindows'), ponteAtiva: sim('ponteAtiva'), obsidianAtiva: sim('obsidianAtiva') };
  } catch {
    return padrao;
  }
}

/** Ponte do Obsidian dentro do programa (29/12/2026): texto do menu do ícone. */
export function textoDoObsidian(estado, quando) {
  const hora = quando ? ` (${new Date(quando).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })})` : '';
  return ({
    ok: `Obsidian: em dia${hora}`,
    erro: 'Obsidian: falhou, tenta de novo em 1 min',
    esperando: 'Obsidian: a tarefa antiga do Windows está cuidando',
    desligada: 'Obsidian: desligado neste computador',
  })[estado] || 'Obsidian: iniciando…';
}

/** Ligar o Claude ao CRM pelo conector (login, sem instalar nada). */
export function enderecoDoConector(crm) {
  return `${String(crm).replace(/\/+$/, '')}/mcp`;
}

export function passosDoClaude(crm) {
  return [
    'O endereço do conector foi copiado. No Claude:',
    '1. Configurações → Conectores → Adicionar conector personalizado.',
    `2. Nome: CRM Jurídico. URL: ${enderecoDoConector(crm)} (é só colar).`,
    '3. Clique em Conectar, entre no CRM com o seu e-mail e senha e clique em Autorizar.',
    '4. No plano Pro individual: Configurações → Privacidade → desligue o uso das conversas para treinar modelos.',
    '',
    'Para mandar PDF, Word e print direto do computador, use também a extensão com chave (Configurações → Claude, no CRM).',
  ].join('\n');
}

/** Onde procurar o Claude Desktop no Windows (pacote da loja ou instalador comum). */
export const CLAUDE_DESKTOP = {
  idDaLoja: 'Claude_pzs8sxrjxfjjc!Claude',
  executaveis: [['AnthropicClaude', 'claude.exe'], ['Programs', 'Claude', 'Claude.exe']],
  download: 'https://claude.ai/download',
};

/**
 * Atualização automática do programa (11/12/2026). O programa baixa a versão
 * nova sozinho, do próprio servidor do CRM; isto decide quando reiniciar para
 * aplicá-la sem atrapalhar quem está usando: só com a janela escondida (no
 * relógio) e de madrugada (2h às 5h) ou quando a atualização já espera há mais
 * de 24 h (notebook que fica desligado à noite). Com a janela aberta, nunca:
 * aí ela entra ao sair ou pelo item "Reiniciar e atualizar" do ícone.
 */
export function podeAplicarAtualizacao({ janelaVisivel, agora = new Date(), baixadaEm }) {
  if (janelaVisivel) return false;
  const h = agora.getHours();
  if (h >= 2 && h < 5) return true;
  return baixadaEm != null && agora.getTime() - baixadaEm >= 24 * 60 * 60_000;
}

/** Endereço de onde o programa baixa as atualizações (o mesmo servidor do CRM). */
export function enderecoDasAtualizacoes(crm) {
  return `${String(crm).replace(/\/+$/, '')}/programa-windows/`;
}
