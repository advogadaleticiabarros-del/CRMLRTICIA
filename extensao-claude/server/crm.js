/**
 * Conversa com o CRM usando a chave da pessoa (Authorization: Bearer crm_...).
 * Desde a versão 0.2 (30/11/2026) a chave vale na API inteira: caminhos que
 * começam com /api/ vão como estão; os curtos ("/semana") vão para /api/claude.
 * Erros viram mensagens em português que o Claude repassa ao advogado.
 */
export function criarCrm({ url, chave, fetch: f = globalThis.fetch, timeoutMs = 60_000, ferramenta = null }) {
  const base = String(url || '').trim().replace(/\/+$/, '');
  const k = String(chave || '').trim();

  async function chamar(caminho, { metodo = 'GET', consulta, corpo, confirmado = false } = {}) {
    if (!base) throw new Error('O endereço do CRM não foi configurado na extensão.');
    if (!k.startsWith('crm_')) throw new Error('A chave do CRM não foi configurada na extensão. Gere uma no CRM em Configurações → Claude e cole nas configurações da extensão.');
    const c = String(caminho || '');
    const destino = c.startsWith('/api/') ? c : `/api/claude${c}`;
    const qs = consulta && Object.keys(consulta).length
      ? '?' + new URLSearchParams(Object.entries(consulta).filter(([, v]) => v != null && String(v).trim() !== '').map(([a, v]) => [a, String(v)])).toString()
      : '';
    const headers = { Authorization: `Bearer ${k}`, 'Content-Type': 'application/json', 'User-Agent': 'extensao-claude-crm' };
    if (confirmado) headers['X-Claude-Confirmado'] = 'sim';
    if (ferramenta) headers['X-Claude-Ferramenta'] = ferramenta;
    let r;
    try {
      r = await f(`${base}${destino}${qs === '?' ? '' : qs}`, {
        method: metodo,
        headers,
        body: corpo != null && metodo !== 'GET' ? JSON.stringify(corpo) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new Error('Não consegui falar com o CRM agora (sem internet ou o CRM fora do ar). Tente de novo em instantes.');
    }
    let dados = null;
    try { dados = await r.json(); } catch { /* resposta sem JSON */ }
    if (!r.ok) {
      const msg = (dados && dados.error) || `O CRM recusou o pedido (HTTP ${r.status}).`;
      if (r.status === 428) throw new Error(`PRECISA DE CONFIRMAÇÃO: ${msg}`);
      throw new Error(msg);
    }
    return dados;
  }

  /** Arquivo (ex.: o kit .zip): devolve os bytes e o nome que o CRM deu. */
  async function baixar(caminho) {
    if (!base || !k.startsWith('crm_')) return chamar(caminho); // mesma mensagem de configuração
    let r;
    try {
      r = await f(`${base}${caminho}`, { headers: { Authorization: `Bearer ${k}`, 'User-Agent': 'extensao-claude-crm' }, signal: AbortSignal.timeout(timeoutMs * 2) });
    } catch {
      throw new Error('Não consegui baixar o arquivo do CRM agora. Tente de novo em instantes.');
    }
    if (!r.ok) {
      let msg = `O CRM recusou o pedido (HTTP ${r.status}).`;
      try { msg = (await r.json()).error || msg; } catch { /* sem JSON */ }
      throw new Error(msg);
    }
    const disp = String(r.headers.get('content-disposition') || '');
    const m = /filename\*=UTF-8''([^;]+)/i.exec(disp) || /filename="([^"]+)"/i.exec(disp);
    let nome = 'arquivo';
    try { nome = m ? decodeURIComponent(m[1]) : nome; } catch { nome = m[1]; }
    return { nome, dados: Buffer.from(await r.arrayBuffer()) };
  }

  return {
    /** O mesmo CRM, marcando cada pedido com a ferramenta que o fez (painel de desempenho do Claude). */
    comFerramenta: (nome) => criarCrm({ url, chave, fetch: f, timeoutMs, ferramenta: nome }),
    baixar,
    get: (caminho, consulta) => chamar(caminho, { consulta }),
    post: (caminho, corpo) => chamar(caminho, { metodo: 'POST', corpo }),
    /** Qualquer rota da API, com as permissões da pessoa e a trava do CRM. */
    api: (metodo, caminho, opcoes = {}) => chamar(caminho, { ...opcoes, metodo: String(metodo || 'GET').toUpperCase() }),
  };
}
