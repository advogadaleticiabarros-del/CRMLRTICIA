// ─────────────────────────────────────────────────────────────
// CRM Jurídico — Frontend SPA (vanilla JS)
// ─────────────────────────────────────────────────────────────
const API = '';
let TOKEN = localStorage.getItem('crm_token') || null;
let USER = JSON.parse(localStorage.getItem('crm_user') || 'null');

// ── HTTP helper ──
async function api(path, opts = {}) {
  // Armazenamento do navegador pode falhar (disco do computador cheio, modo
  // privado): a sessão desta aba vive em TOKEN, o salvo é só uma cópia.
  const lerSalvo = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const gravarSalvo = (k, v) => { try { localStorage.setItem(k, v); } catch { /* segue com a sessão em memória */ } };
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  const tinhaToken = !!TOKEN; // 401 só é "sessão expirou" se havia sessão pra expirar
  const tokenUsado = TOKEN;
  if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;
  // Publicação reinicia o CRM por alguns segundos (17/12/2026): o nginx devolve 502
  // em HTML ou a conexão cai. Leitura (GET) espera e tenta de novo até 3 vezes;
  // ação (POST/PUT/DELETE) nunca é repetida sozinha, para não salvar duas vezes.
  const metodo = (opts.method || 'GET').toUpperCase();
  const tentativa = opts._tentativa || 0;
  const podeRepetir = metodo === 'GET' && tentativa < 3;
  const repetir = async () => {
    const ms = typeof API_ESPERA_REINICIO_MS === 'number' ? API_ESPERA_REINICIO_MS : 2500;
    await new Promise((r) => setTimeout(r, ms * (tentativa + 1)));
    return api(path, { ...opts, _tentativa: tentativa + 1 });
  };
  let res;
  try {
    res = await fetch(API + path, { ...opts, headers });
  } catch (e) {
    if (e && e.name === 'AbortError') throw e;
    if (podeRepetir) return repetir();
    throw new Error(metodo === 'GET' ? 'Sem conexão com o CRM agora. Confira a internet e tente de novo.'
      : 'Sem conexão com o CRM agora; este pedido pode não ter chegado. Confira e tente de novo.');
  }
  if (res.status === 401 && tinhaToken && !opts._sessaoNova) {
    // Entrou de novo nesta aba enquanto a chamada esperava: tenta com o token novo.
    if (TOKEN && TOKEN !== tokenUsado) return api(path, { ...opts, _sessaoNova: true });
    // Outra aba já entrou com uma sessão mais nova (29/11/2026): uma aba antiga
    // aberta no computador recebia 401 no sino e o logout dela apagava a sessão
    // nova do navegador. Agora ela adota a sessão nova e tenta de novo, uma vez.
    const salvo = lerSalvo('crm_token');
    if (salvo && salvo !== tokenUsado) {
      TOKEN = salvo;
      try { USER = JSON.parse(lerSalvo('crm_user') || 'null') || USER; } catch { /* mantém */ }
      return api(path, { ...opts, _sessaoNova: true });
    }
  }
  // Renovação deslizante da sessão: o servidor manda um token novo perto de expirar
  const renewed = res.headers.get('X-Renew-Token');
  if (renewed) { TOKEN = renewed; gravarSalvo('crm_token', renewed); }
  // Sem token (ex.: tela de login) um 401 é credencial errada, não sessão
  // expirada — deixa a mensagem real do servidor (ex.: "E-mail ou senha
  // inválidos") passar em vez de mascarar tudo como "Sessão expirada".
  if (res.status === 401 && tinhaToken) {
    // "Fica piscando o login" (09/12/2026): um 401 numa chamada de fundo (sino,
    // alertas) fazia logout logo depois de entrar, e a tela virava loop. Antes
    // de sair, confere no servidor se a sessão desta aba caiu mesmo.
    const atual = TOKEN;
    let viva = false;
    if (atual && !path.startsWith('/api/auth/me')) {
      try {
        const r = await fetch(API + '/api/auth/me', { headers: { Authorization: `Bearer ${atual}` } });
        viva = r.status !== 401;
      } catch { viva = true; } // sem internet não é sessão vencida
    }
    if (viva) {
      const err = new Error('Não foi possível carregar esta parte agora. Tente de novo.');
      err.status = 401;
      throw err;
    }
    // Só apaga a sessão salva se ela for a mesma que expirou (não a de outra aba).
    const salvo = lerSalvo('crm_token');
    if (!salvo || salvo === tokenUsado || salvo === atual) logout();
    else { TOKEN = salvo; location.reload(); }
    throw new Error('Sessão expirada');
  }
  // Lê como texto e só então converte: a página de erro do nginx é HTML, não JSON.
  let data = null;
  let naoEJson = false;
  if (res.status !== 204) {
    const texto = await res.text();
    try { data = texto ? JSON.parse(texto) : null; } catch { naoEJson = true; }
  }
  const reiniciando = [502, 503, 504].includes(res.status) && !(data && data.error);
  if (reiniciando) {
    if (podeRepetir) return repetir();
    const err = new Error(metodo === 'GET' ? 'O CRM está sendo atualizado. Tente de novo em alguns segundos.'
      : 'O CRM estava sendo atualizado e este pedido pode não ter terminado. Confira e tente de novo em alguns segundos.');
    err.status = res.status;
    throw err;
  }
  if (naoEJson) {
    const err = new Error('O servidor respondeu de um jeito inesperado. Tente de novo; se continuar, avise o suporte.');
    err.status = res.status;
    if (res.status >= 500 && !path.startsWith('/api/erros')) enviarErroTela(`Resposta não-JSON (${res.status}) em ${metodo} ${path.split('?')[0]}`, null, path.split('?')[0]);
    throw err;
  }
  // Termos de Uso / Política de Privacidade ainda não aceitos (23/11/2026):
  // o servidor recusa tudo até o aceite; a tela abre o aceite por cima.
  if (res.status === 403 && data && data.code === 'TERMOS_PENDENTES') mostrarAceiteTermos();
  if (!res.ok) {
    if (res.status >= 500 && !path.startsWith('/api/erros')) {
      const rota = path.split('?')[0].replace(/\/\d+(?=\/|$)/g, '/:id');
      enviarErroTela(`Erro ${res.status} em ${(opts.method || 'GET').toUpperCase()} ${rota}: ${data?.error || ''}`, null, rota);
    }
    const err = new Error(data?.error || 'Erro na requisição');
    err.status = res.status;               // permite tratar 400/429 etc.
    if (data) Object.assign(err, data);    // ex.: err.pendencias (bloqueio de etapa)
    throw err;
  }
  return data;
}

// ── Aceite dos Termos de Uso e da Política de Privacidade (23/11/2026) ──
// Tela por cima de tudo, sem botão de fechar: ou aceita, ou sai. O aceite fica
// registrado no servidor (quem, versão, quando, IP) — prova para a LGPD.
let aceiteTermosAberto = false;
async function mostrarAceiteTermos() {
  if (aceiteTermosAberto) return;
  aceiteTermosAberto = true;
  let versao = '';
  try { versao = (await api('/api/auth/termos')).versao; } catch { /* segue; o servidor recusa versão errada */ }
  const fundo = document.createElement('div');
  fundo.setAttribute('role', 'dialog'); fundo.setAttribute('aria-modal', 'true'); fundo.setAttribute('aria-labelledby', 'termos-titulo');
  fundo.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(13,27,46,.72);display:flex;align-items:center;justify-content:center;padding:16px';
  fundo.innerHTML = `<div style="background:var(--surface,#fff);color:var(--text,#1c2433);max-width:520px;width:100%;border-radius:12px;padding:24px;box-shadow:0 10px 40px rgba(0,0,0,.3)">
    <h3 id="termos-titulo" style="margin:0 0 10px">Termos de Uso e Política de Privacidade</h3>
    <p style="margin:0 0 12px;line-height:1.5">Para continuar usando o sistema, leia e aceite os documentos abaixo. Eles explicam as regras de uso, como tratamos os dados pessoais (LGPD) e as suas responsabilidades com a senha e o sigilo.</p>
    <p style="margin:0 0 14px;line-height:1.8">${svgIcon('file')} <a href="/termos.html" target="_blank" rel="noopener">Termos de Uso</a><br>${svgIcon('shield')} <a href="/privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a></p>
    <label style="display:flex;gap:10px;align-items:flex-start;cursor:pointer;margin-bottom:14px;line-height:1.4">
      <input type="checkbox" id="termos-ok" style="width:auto;margin-top:3px"> <span>Li e aceito os Termos de Uso e a Política de Privacidade.</span>
    </label>
    <p id="termos-erro" class="error-msg" style="margin:0 0 10px"></p>
    <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap">
      <button type="button" id="termos-sair" class="btn-ghost">Sair</button>
      <button type="button" id="termos-aceitar" class="btn-primary" disabled>Aceitar e continuar</button>
    </div>
  </div>`;
  document.body.appendChild(fundo);
  const ok = fundo.querySelector('#termos-ok'), btn = fundo.querySelector('#termos-aceitar');
  ok.onchange = () => { btn.disabled = !ok.checked; };
  fundo.querySelector('#termos-sair').onclick = () => { fundo.remove(); aceiteTermosAberto = false; logout(); };
  btn.onclick = async () => {
    btn.disabled = true;
    try {
      await api('/api/auth/termos/aceitar', { method: 'POST', body: JSON.stringify({ versao, aceito: true }) });
      location.reload();
    } catch (err) { fundo.querySelector('#termos-erro').textContent = err.message; btn.disabled = false; }
  };
  setTimeout(() => ok.focus(), 30);
}

// ── Rastreador de erros da tela (16/10/2026) ──
// Manda ao servidor (Escritório virtual → Dr. Bento → Erros do sistema) o erro
// que a pessoa não vê: JavaScript quebrado, promessa sem tratamento, resposta 5xx.
// Só com login; o mesmo erro no máximo 1 vez por minuto; nunca quebra a tela.
const errosEnviados = new Map();
function enviarErroTela(mensagem, pilha, local) {
  try {
    if (!TOKEN || !mensagem) return;
    const chave = `${mensagem}|${local || ''}`;
    if ((errosEnviados.get(chave) || 0) > Date.now() - 60000) return;
    errosEnviados.set(chave, Date.now());
    fetch(API + '/api/erros', {
      method: 'POST', keepalive: true,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify({ mensagem: String(mensagem).slice(0, 500), pilha: pilha ? String(pilha).slice(0, 3000) : null, local, tela: location.hash || location.pathname, navegador: navigator.userAgent.slice(0, 200) }),
    }).catch(() => {});
  } catch { /* rastrear nunca pode quebrar a tela */ }
}
window.addEventListener('error', (e) => {
  if (!e.message) return;
  enviarErroTela(e.message, e.error && e.error.stack, e.filename ? `${e.filename}:${e.lineno}` : null);
});
window.addEventListener('unhandledrejection', (e) => {
  const r = e.reason;
  // Erro de validação (400, 404, 409, 429…) é mensagem para o usuário, não bug.
  if (r && r.status && r.status < 500) return;
  enviarErroTela((r && r.message) || String(r), r && r.stack, null);
});

// ── Utils ──
const $ = (sel) => document.querySelector(sel);
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const AREA_LABELS = { civel: 'Cível', trabalhista: 'Trabalhista', familia: 'Família', previdenciario: 'Previdenciário', consumidor: 'Consumidor', gestante: 'Gestante', outro: 'Outro' };
function areaChipsHtml(areas) {
  let arr = []; try { arr = Array.isArray(areas) ? areas : (areas ? JSON.parse(areas) : []); } catch {}
  return (arr || []).map((a) => `<span class="etiqueta">${esc(AREA_LABELS[a] || a)}</span>`).join('');
}
// Links de arquivos internos: o servidor entrega URLs ASSINADAS (?e=&s=, HMAC 24h) —
// nada de token de sessão na URL. Sem assinatura, o link volta como está.
const fileHref = (u) => (u || '');
// Link de WhatsApp a partir do telefone (adiciona DDI 55 do Brasil se faltar).
function waLink(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.length <= 11) d = '55' + d;
  return 'https://wa.me/' + d;
}
function waBtn(phone, label) {
  const l = waLink(phone); if (!l) return '';
  return `<a href="${l}" target="_blank" rel="noopener" title="Chamar no WhatsApp" style="display:inline-flex;align-items:center;gap:4px;background:#25D366;color:#fff;padding:2px 9px;border-radius:12px;text-decoration:none;font-size:12px;font-weight:700;margin-left:6px">${svgIcon('chat')}${label ? ' ' + label : ''}</a>`;
}
// Número do processo em destaque + botão de copiar (usa o handler global [data-copy]).
function procNumHtml(num) {
  if (!num) return `<span style="color:var(--text-muted)">sem número</span>`;
  return `<span style="font-weight:700;color:var(--gold);font-size:14px;letter-spacing:.3px">${esc(num)}</span><button type="button" class="btn-copy" data-copy="${esc(num)}" title="Copiar número do processo" style="margin-left:6px;background:none;border:1px solid var(--border);border-radius:6px;cursor:pointer;padding:3px 6px;line-height:0">${svgIcon('clipboard')}</button>`;
}
// Sinal antes do R$ e sempre 2 casas (21/12/2026): saía "R$ -337,00" e "R$ 4.716,667".
const money = (v) => { const n = Math.round(Number(v || 0) * 100) / 100; return (n < 0 ? '-R$\u00A0' : 'R$\u00A0') + Math.abs(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
// Interpreta valor em R$ digitado à mão no padrão brasileiro. "1.554" tem 3
// dígitos após o ponto — não é decimal de centavo (seria "1.55") — então é
// separador de milhar: 1554. "9555.50" (2 dígitos) já é decimal e fica como
// está. Evita o erro clássico do <input type="number">, que lê "." como
// separador decimal (1.554 virava 1,554 reais).
function parseMoneyBR(v) {
  let s = String(v ?? '').trim();
  if (!s) return 0;
  const neg = s.trim().startsWith('-');
  s = s.replace(/[^\d,.]/g, '');
  if (s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else {
    const dots = (s.match(/\./g) || []).length;
    if (dots > 1) s = s.replace(/\./g, '');
    else if (dots === 1 && s.split('.')[1].length !== 2) s = s.replace('.', '');
  }
  const n = parseFloat(s);
  return (neg ? -1 : 1) * (isNaN(n) ? 0 : n);
}
// Campo de dinheiro em texto (não usa type="number" — ver parseMoneyBR acima).
function moneyField(label, name, value) {
  return `<label>${label}<input type="text" inputmode="decimal" name="${name}" placeholder="0,00" value="${value !== undefined && value !== null && value !== '' ? value : ''}"></label>`;
}
const fmtDate = (d) => d ? new Date(d).toLocaleDateString('pt-BR') : '—';
// Nome em português do que o banco guarda em código (21/12/2026): sem isso a tela
// mostrava "previdenciario", "instrucao", "em_negociacao", "indicacao".
const ROTULOS = {
  ...AREA_LABELS, criminal: 'Criminal', infancia: 'Infância',
  inicial: 'Inicial', instrucao: 'Instrução', sentenca: 'Sentença', recurso: 'Recurso', execucao: 'Execução', encerrado: 'Encerrado',
  em_analise: 'Em análise', separacao_documentos: 'Separação de documentos', criacao_inicial: 'Criação da inicial', revisao_inicial: 'Revisão da inicial',
  aguardando_protocolo: 'Aguardando protocolo', protocolado: 'Protocolado', concluido: 'Concluído', concluida: 'Concluída', recusado: 'Recusado',
  em_negociacao: 'Em negociação', em_producao: 'Em produção', reuniao: 'Reunião', audiencia: 'Audiência',
  media: 'Média', critica: 'Crítica', atencao: 'Atenção', estagiario: 'Estagiário', responsavel: 'Responsável',
  indicacao: 'Indicação', whatsapp: 'WhatsApp', instagram: 'Instagram', google: 'Google', site: 'Site', telefone: 'Telefone', presencial: 'Presencial',
  djen: 'DJEN', djen_oab: 'DJEN', datajud: 'DataJud', tjes: 'TJES', email: 'E-mail',
};
const rotulo = (k) => { const c = String(k ?? '').trim(); if (!c) return '—'; const t = ROTULOS[c.toLowerCase()] || c.replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
const badge = (txt) => `<span class="badge ${txt}">${txt ? rotulo(txt) : ''}</span>`;
// Fica mais tempo na tela (era 3 s e sumia antes de dar para ler), e o erro mais ainda.
// Um aviso novo não é apagado pelo prazo do anterior (30/10/2026).
let toastTimer = null;
function toast(msg, type = 'success') {
  const t = $('#toast'); t.textContent = msg; t.className = `toast ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), type === 'error' ? 9000 : 5000);
}
function openModal(title, bodyEl, opts) {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = ''; $('#modal-body').appendChild(bodyEl);
  const card = document.querySelector('#modal .modal-card');
  if (card) { card.classList.toggle('wide', !!(opts && opts.wide)); card.classList.toggle('cheia', !!(opts && opts.cheia)); }
  $('#modal').classList.remove('hidden');
  // Acessibilidade: foca o primeiro campo ao abrir
  setTimeout(() => { const f = $('#modal-body').querySelector('input, select, textarea, button'); if (f) f.focus(); }, 30);
}
function closeModal() { $('#modal').classList.add('hidden'); }

// Substitui o prompt() do navegador, que o programa para Windows (Electron) não
// tem: "prompt() is not supported" (22/12/2026). Abre uma janela própria por
// cima de tudo (não usa o #modal, que pode já estar aberto por baixo) e devolve
// o texto digitado, ou null se a pessoa cancelar, apertar Esc ou clicar fora.
function pedirTexto(titulo, rotulo, valorInicial = '') {
  return new Promise((resolve) => {
    const fundo = document.createElement('div');
    fundo.className = 'modal';
    fundo.style.zIndex = '150';
    fundo.innerHTML = `<form class="modal-card" role="dialog" aria-modal="true" style="max-width:460px">
        <div class="modal-header"><h3></h3></div>
        <div style="padding:18px 26px 22px">
          <label style="display:block;white-space:pre-line;font-size:14px;margin-bottom:8px"></label>
          <input name="t" autocomplete="off" style="width:100%">
          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
            <button type="button" class="btn-ghost" data-cancelar>Cancelar</button>
            <button type="submit" class="btn-primary" style="width:auto;min-width:96px">OK</button></div></div></form>`;
    const form = fundo.querySelector('form');
    fundo.querySelector('h3').textContent = titulo;
    fundo.querySelector('label').textContent = rotulo;
    form.elements.t.value = valorInicial;
    const terminar = (v) => { document.removeEventListener('keydown', esc, true); fundo.remove(); resolve(v); };
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); terminar(null); } };
    form.onsubmit = (e) => { e.preventDefault(); terminar(form.elements.t.value); };
    form.querySelector('[data-cancelar]').onclick = () => terminar(null);
    fundo.onclick = (e) => { if (e.target === fundo) terminar(null); };
    document.addEventListener('keydown', esc, true);
    document.body.appendChild(fundo);
    setTimeout(() => form.elements.t.focus(), 30);
  });
}

// ── Gesto de arrastar pra fechar (padrão iOS, só no celular) ─────────────────
// Arrastar pela alça ou pelo cabeçalho do modal pra baixo fecha a "sheet" —
// mesmo gesto de qualquer modal nativo do iOS. Só ativa em toque (pointer:
// coarse) e só a partir do cabeçalho, pra nunca atrapalhar a rolagem do
// conteúdo do modal (o corpo não tem esse listener).
// ── Título grande que encolhe ao rolar ("Large Title", padrão iOS) ──────────
// A tela inteira rola no documento (não tem um container com scroll próprio),
// então um único listener no window já cobre toda tela do sistema.
function initLargeTitleCollapse() {
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      document.body.classList.toggle('is-scrolled', window.scrollY > 28);
      ticking = false;
    });
  }, { passive: true });
}

// ── Título compacto na barra do topo (padrão iOS: o Large Title, ao sair da
// tela, "migra" pro nav bar em vez de só sumir) ─────────────────────────────
// Módulo fechado: expõe só a inicialização; por dentro, observa o <h2> da
// tela ATUAL (troca a cada navegação, já que #page é reconstruído por rota)
// e alterna body.title-compact conforme ele sai/entra da área visível.
function initCompactTitleSync() {
  const compactEl = $('#topbar-compact-title');
  if (!compactEl) return;
  let tituloObserver = null;
  let h2Atual = null;

  const observarTitulo = (h2) => {
    if (h2 === h2Atual) return;
    if (tituloObserver) tituloObserver.disconnect();
    h2Atual = h2;
    document.body.classList.remove('title-compact');
    if (!h2) return;
    tituloObserver = new IntersectionObserver(([entry]) => {
      compactEl.textContent = [...h2.childNodes].filter((n) => !(n.classList && n.classList.contains('ajuda-btn'))).map((n) => n.textContent).join('').trim(); // sem o "?" da ajuda
      document.body.classList.toggle('title-compact', !entry.isIntersecting);
    }, { rootMargin: '-64px 0px 0px 0px', threshold: 0 }); // -64px = altura da topbar
    tituloObserver.observe(h2);
  };

  const page = $('#page');
  if (!page) return;
  new MutationObserver(() => observarTitulo(page.querySelector('.page-header h2')))
    .observe(page, { childList: true, subtree: true });
  observarTitulo(page.querySelector('.page-header h2'));
}

function initModalDragToClose() {
  if (!window.matchMedia('(pointer: coarse)').matches) return;
  const card = document.querySelector('#modal .modal-card');
  const pegador = document.querySelector('#modal .modal-header');
  if (!card || !pegador) return;
  let startY = 0, deltaY = 0, arrastando = false;
  pegador.addEventListener('touchstart', (e) => {
    startY = e.touches[0].clientY; deltaY = 0; arrastando = true;
    card.classList.add('dragging');
  }, { passive: true });
  pegador.addEventListener('touchmove', (e) => {
    if (!arrastando) return;
    deltaY = Math.max(0, e.touches[0].clientY - startY); // só deixa arrastar pra baixo
    card.style.transform = `translateY(${deltaY}px)`;
  }, { passive: true });
  const soltar = () => {
    if (!arrastando) return;
    arrastando = false;
    card.classList.remove('dragging');
    if (deltaY > 110) { closeModal(); }
    card.style.transform = '';
  };
  pegador.addEventListener('touchend', soltar);
  pegador.addEventListener('touchcancel', soltar);
}

// ── Diálogos próprios (substituem confirm/prompt do navegador) ───────────────
// Overlay independente do #modal: empilha por cima de modais abertos sem
// destruí-los. Retornam Promise — usar com await.
function uiDialog({ mensagem, input = null, valorInicial = '', okLabel = 'Confirmar', danger = false }) {
  return new Promise((resolve) => {
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(11,23,41,.45);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;backdrop-filter:blur(2px)';
    ov.innerHTML = `
      <div style="background:var(--surface,#fff);border-radius:14px;box-shadow:0 24px 60px rgba(0,0,0,.25);max-width:420px;width:100%;padding:22px 24px;animation:rise .18s ease">
        <div style="font-size:14.5px;color:var(--text,#222);white-space:pre-wrap;line-height:1.55">${mensagem}</div>
        ${input !== null ? `<input id="uid-input" style="width:100%;margin-top:14px;padding:10px 12px;border:1px solid var(--border,#ddd);border-radius:8px;font:inherit" placeholder="${esc(input)}" value="${esc(valorInicial)}" />` : ''}
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:18px">
          <button id="uid-cancel" class="btn-sm" style="padding:9px 16px">Cancelar</button>
          <button id="uid-ok" class="btn-sm ${danger ? '' : 'btn-gold'}" style="padding:9px 16px;${danger ? 'background:var(--red,#c0392b);border-color:var(--red,#c0392b);color:#fff' : ''}">${okLabel}</button>
        </div>
      </div>`;
    document.body.appendChild(ov);
    const inp = ov.querySelector('#uid-input');
    if (inp) { inp.focus(); inp.select(); }
    const fechar = (valor) => { ov.remove(); document.removeEventListener('keydown', onKey); resolve(valor); };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); fechar(input !== null ? null : false); }
      if (e.key === 'Enter' && inp) { e.preventDefault(); fechar(inp.value); }
    };
    document.addEventListener('keydown', onKey, true);
    ov.querySelector('#uid-cancel').onclick = () => fechar(input !== null ? null : false);
    ov.querySelector('#uid-ok').onclick = () => fechar(input !== null ? inp.value : true);
    ov.onclick = (e) => { if (e.target === ov) fechar(input !== null ? null : false); };
  });
}
// Mesmo contrato do confirm/prompt nativos, mas bonitos e com await.
function uiConfirm(mensagem) {
  const danger = /apagar|excluir|permanente|recusar|desconectar|cancelar/i.test(mensagem);
  return uiDialog({ mensagem: esc(mensagem), okLabel: danger ? 'Sim, continuar' : 'Confirmar', danger });
}
function uiPrompt(mensagem, valorInicial = '') {
  return uiDialog({ mensagem: esc(mensagem), input: '', valorInicial: valorInicial ?? '', okLabel: 'OK' });
}
// Esc fecha o modal aberto (ou a gaveta no mobile)
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!$('#quick-search').classList.contains('hidden')) closeQuickSearch();
    else if (!$('#modal').classList.contains('hidden')) closeModal();
    else if (document.body.classList.contains('nav-open')) document.body.classList.remove('nav-open');
    return;
  }
  // Atalho Cmd/Ctrl+K — mesma busca global do botão "Buscar" no celular.
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && $('#quick-search')) {
    e.preventDefault(); openQuickSearch();
  }
});

// ── Auth ──
// Guarda a sessão no navegador. Se o armazenamento falhar (disco cheio, modo
// privado), a pessoa continua logada nesta aba com a sessão em memória (09/12/2026).
function guardarSessao() {
  try {
    localStorage.setItem('crm_token', TOKEN);
    localStorage.setItem('crm_user', JSON.stringify(USER));
  } catch { /* segue logada só nesta aba */ }
}
let entrando = false;
async function login(e) {
  e.preventDefault();
  if (entrando) return; // Enter repetido ou duplo clique: um login por vez
  entrando = true;
  $('#login-error').textContent = '';
  try {
    const data = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: $('#login-email').value, password: $('#login-password').value }),
    });
    if (data.requires_2fa) { pedirCodigo2FA(data.tmp); return; }
    TOKEN = data.token; USER = data.user;
    guardarSessao();
    if (navForRole().includes('dashboard')) history.replaceState(null, '', '#dashboard');
    showApp();
  } catch (err) {
    $('#login-error').textContent = err.message;
  } finally { entrando = false; }
}

// 2ª etapa do login: código do aplicativo autenticador (2FA)
function pedirCodigo2FA(tmp) {
  const form = el(`<form class="form-grid" style="max-width:320px">
    <p style="font-size:13.5px;color:var(--text-muted)">Senha correta. Agora digite o código de 6 dígitos do seu aplicativo autenticador.</p>
    <input type="text" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000"
      style="font-size:24px;letter-spacing:8px;text-align:center" required autofocus />
    <div id="tfa-err" style="color:var(--red);font-size:13px"></div>
    <button type="submit" class="btn-primary">Entrar</button>
  </form>`);
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    try {
      const data = await api('/api/auth/login/2fa', { method: 'POST', body: JSON.stringify({ tmp, code: form.querySelector('[name=code]').value }) });
      TOKEN = data.token; USER = data.user;
      guardarSessao();
      closeModal(); showApp();
    } catch (err) { form.querySelector('#tfa-err').textContent = err.message; }
  };
  openModal('Verificação em duas etapas', form);
}
function logout() {
  TOKEN = null; USER = null;
  try { localStorage.removeItem('crm_token'); localStorage.removeItem('crm_user'); } catch { /* armazenamento indisponível */ }
  if (idleTimer) clearTimeout(idleTimer);
  if (bellTimer) clearInterval(bellTimer);
  closeModal();
  $('#modal-body').innerHTML = ''; // sessão encerrada: não deixa dados sensíveis do formulário no DOM
  $('#app-view').classList.add('hidden');
  $('#login-view').classList.remove('hidden');
  if (window.PublicKeyCredential && window.SimpleWebAuthnBrowser) prepararPasskey();
}
const AGENDA_TIPO_PT = { reuniao: 'Reuniões', audiencia: 'Audiências', prazo: 'Prazos', tarefa: 'Tarefas', compromisso: 'Outros compromissos', pessoal: 'Pessoal', recado: 'Recados', medicamento: 'Medicamentos' };
const NAV_LABELS = {
  hoje: 'Hoje', dashboard: 'Dashboard', clients: 'Clientes', leads: 'Possíveis clientes',
  propostas: 'Propostas', cases: 'Processos', prazos: 'Prazos e tarefas',
  agenda: 'Agenda', financeiro: 'Financeiro', controladoria: 'Rentabilidade e custos', correspondente: 'Correspondente',
  documentos: 'Documentos', ia: 'Assistente de IA', leis: 'Pesquisa de Leis', config: 'Configurações', repasses: 'Meus Repasses', dativo: 'Dativo',
  contratos: 'Contratos', intakes: 'Novo atendimento', newsletter: 'Newsletter',
  monitor: 'Andamentos nos tribunais', fases: 'Fases dos processos', producao: 'Peças em produção', parcerias: 'Parcerias', advogados: 'Advogados/OAB', whatsapp: 'WhatsApp',
  escritorio: 'Escritório virtual',
  portal: 'Meus Processos', portalFinanceiro: 'Valores a Pagar',
  ppcases: 'Meus Indicados', ppclients: 'Fichas dos Clientes', ppupdates: 'Atualizações', ppagenda: 'Audiências', ppfin: 'Financeiro',
};
// "whatsapp" fica de fora das listas abaixo — não é mais item de menu
// lateral (é o botão dedicado no topbar, ver #whatsapp-btn), mas continua
// controlando quem tem acesso: navForRole().includes('whatsapp') decide se
// o botão aparece, e a rota #whatsapp continua existindo normalmente.
const NAV_BY_ROLE = {
  admin:      ['dashboard','hoje','escritorio','intakes','leads','newsletter','clients','propostas','contratos','documentos','ia','leis','cases','producao','parcerias','monitor','fases','prazos','agenda','financeiro','whatsapp','controladoria','correspondente','dativo','advogados','config'],
  staff:      ['dashboard','hoje','escritorio','intakes','leads','newsletter','clients','propostas','contratos','documentos','ia','leis','cases','producao','parcerias','monitor','fases','prazos','agenda','financeiro','whatsapp','controladoria','correspondente','dativo'],
  advogado:   ['dashboard','hoje','escritorio','intakes','leads','newsletter','clients','propostas','contratos','documentos','ia','leis','cases','producao','parcerias','monitor','fases','prazos','agenda','financeiro','whatsapp','controladoria','correspondente','dativo'],
  estagiario: ['producao','cases','leis','prazos','agenda'],
  parceiro:   ['cases','repasses','prazos','agenda'],
  cliente:    ['portal','portalFinanceiro'],
  parceiro_portal: ['ppcases','ppclients','ppupdates','ppagenda','ppfin'],
  comercial:  ['dashboard','leads','clients','propostas','contratos','agenda'],
};
function navForRole() { return NAV_BY_ROLE[USER?.role] || NAV_BY_ROLE.advogado; }

// ── Aparência (temas) & barra lateral recolhível ──────────────────────────
const THEME_META = [
  { id: 'claro',    label: 'Clássico Claro', desc: 'Creme quente + dourado',  sb: '#fbf8f2', bg: '#f6f4ef', ink: '#221d16', dark: false },
  { id: 'espresso', label: 'Espresso',       desc: 'Barra café + dourado',    sb: '#241d16', bg: '#f6f4ef', ink: '#221d16', dark: false },
  { id: 'marinho',  label: 'Marinho',        desc: 'Barra navy profundo',     sb: '#1f3047', bg: '#f4f6f9', ink: '#1f2a3a', dark: false },
  { id: 'onix',     label: 'Ônix',           desc: 'Barra grafite sóbrio',    sb: '#1a1a1d', bg: '#f5f4f2', ink: '#20201f', dark: false },
  { id: 'marfim',   label: 'Marfim',         desc: 'Claro minimalista',       sb: '#ffffff', bg: '#faf8f3', ink: '#221d16', dark: false },
  { id: 'escuro',   label: 'Escuro',         desc: 'Modo escuro completo',    sb: '#161310', bg: '#14110d', ink: '#ece6da', dark: true },
];
const THEME_IDS = THEME_META.map((t) => t.id);
function applyTheme(id) {
  if (!THEME_IDS.includes(id)) id = 'claro';
  document.documentElement.setAttribute('data-theme', id);
  try { localStorage.setItem('crm_theme', id); } catch {}
  const meta = THEME_META.find((t) => t.id === id);
  const tc = document.querySelector('meta[name="theme-color"]');
  if (tc && meta) tc.setAttribute('content', meta.dark ? '#14110d' : meta.sb);
}
function currentTheme() { return localStorage.getItem('crm_theme') || 'claro'; }
function setSidebarCollapsed(on) {
  document.body.classList.toggle('sidebar-collapsed', !!on);
  try { localStorage.setItem('crm_sidebar', on ? '1' : '0'); } catch {}
}
function initAppearance() {
  applyTheme(currentTheme());
  setSidebarCollapsed(localStorage.getItem('crm_sidebar') === '1');
}

// Paginador reutilizável — botões « ‹ 1 … 4 5 6 … 20 › » (usa data-page)
function pagerHtml(current, pages) {
  if (!pages || pages <= 1) return '';
  const btn = (p, label, dis, act) =>
    `<button class="pg-btn${act ? ' act' : ''}"${dis ? ' disabled' : ` data-page="${p}"`}>${label || p}</button>`;
  let out = btn(current - 1, '‹', current <= 1);
  const win = [];
  const add = (p) => { if (p >= 1 && p <= pages && !win.includes(p)) win.push(p); };
  add(1); for (let p = current - 2; p <= current + 2; p++) add(p); add(pages);
  win.sort((a, b) => a - b);
  let prev = 0;
  for (const p of win) {
    if (p - prev > 1) out += `<span class="pg-gap">…</span>`;
    out += btn(p, null, false, p === current);
    prev = p;
  }
  out += btn(current + 1, '›', current >= pages);
  return `<div class="pager">${out}</div>`;
}

// ── Portal do cliente: etapas amigáveis do processo ───────────────────────
const PORTAL_STEPS = [
  { id: 'documentos', label: 'Documentos' },
  { id: 'elaboracao', label: 'Elaboração' },
  { id: 'protocolo', label: 'Protocolo' },
  { id: 'andamento', label: 'Em andamento' },
  { id: 'conclusao', label: 'Conclusão' },
];
function portalStepIndex(c) {
  const ps = c.production_stage;
  if (c.status === 'encerrado' || c.phase === 'encerrado' || ps === 'concluido') return 4;
  if (ps === 'separacao_documentos') return 0;
  if (ps === 'criacao_inicial' || ps === 'revisao_inicial') return 1;
  if (ps === 'aguardando_protocolo') return 2;
  if (ps === 'protocolado' || c.case_number) return 3;
  return 0;
}
function stepperHtml(c) {
  const cur = portalStepIndex(c);
  return `<div class="stepper">${PORTAL_STEPS.map((s, i) => `
    <div class="step ${i < cur ? 'done' : ''} ${i === cur ? 'now' : ''}">
      <div class="dot">${i < cur ? '✓' : i + 1}</div><div class="lb">${s.label}</div>
    </div>`).join('')}</div>`;
}

// ── Exportação CSV (Excel-friendly, com BOM) ──────────────────────────────
function csvEscape(v) {
  const s = v == null ? '' : String(v);
  return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function downloadCsv(filename, columns, rows) {
  const head = columns.map((c) => csvEscape(c.label)).join(';');
  const body = rows.map((r) => columns.map((c) => csvEscape(typeof c.get === 'function' ? c.get(r) : r[c.key])).join(';')).join('\n');
  const blob = new Blob(['﻿' + head + '\n' + body], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
// Busca todas as páginas de um endpoint paginado (limite 100/página)
async function fetchAllPages(path, params) {
  const all = []; let page = 1, pages = 1;
  do {
    const q = new URLSearchParams(params || {});
    q.set('limit', '100'); q.set('page', String(page));
    const r = await api(path + '?' + q);
    (r.data || []).forEach((x) => all.push(x));
    pages = r.pages || 1; page++;
  } while (page <= pages && page <= 200);
  return all;
}

// ── Mini-gráficos (SVG/CSS, paleta da marca, sem bibliotecas) ─────────────
const MESES_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
function monthShort(ym) {
  const m = String(ym || '').match(/^(\d{4})-(\d{2})/);
  return m ? `${MESES_PT[Number(m[2]) - 1]}/${m[1].slice(2)}` : String(ym || '');
}
function chartCard(title, inner) {
  return `<div class="card" style="padding:18px;margin-bottom:16px"><strong style="color:var(--navy)">${title}</strong><div style="margin-top:14px">${inner}</div></div>`;
}
// Sparkline — mini-tendência (linha) para dentro de um KPI
function sparkline(values, opts = {}) {
  const v = (values || []).map(Number).filter((n) => !isNaN(n));
  if (v.length < 2) return '';
  const w = 100, h = 26, pad = 2.5;
  const min = Math.min(...v), max = Math.max(...v), rng = (max - min) || 1;
  const pts = v.map((n, i) => {
    const x = pad + i * (w - 2 * pad) / (v.length - 1);
    const y = h - pad - (n - min) / rng * (h - 2 * pad);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const [lx, ly] = pts[pts.length - 1].split(',');
  const color = opts.color || 'var(--gold)';
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    <path class="spark-linha" pathLength="1" d="${graficoCurva(pts.map((p) => p.split(',').map(Number)))}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    <path d="M${lx},${ly}h.01" stroke="${color}" stroke-width="5.5" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
}
// Variação vs ~7 dias atrás. goodUp=true → subir é bom (verde); false → subir é ruim (vermelho).
function deltaBadge(values, goodUp = true) {
  const v = (values || []).map(Number).filter((n) => !isNaN(n));
  if (v.length < 2) return '';
  const cur = v[v.length - 1];
  const prev = v.length > 7 ? v[v.length - 8] : v[0]; // ~7 dias atrás, ou o ponto mais antigo
  if (cur === prev) return '';
  const up = cur > prev;
  const txt = prev === 0 ? 'novo' : `${(cur - prev) > 0 ? '+' : ''}${Math.round((cur - prev) / Math.abs(prev) * 100)}%`;
  if (txt === '+0%' || txt === '0%') return '';
  const cls = (up === goodUp) ? 'good' : 'bad';
  return `<span class="delta ${cls}" title="vs. ~7 dias atrás">${up ? '▲' : '▼'} ${txt}</span>`;
}
// Barras horizontais — comparar categorias (1 série, ordena desc, rótulos sempre)
function chartHBars(items, opts = {}) {
  const fmt = opts.fmt || ((v) => v);
  const todos = (items || []).map((i) => ({ label: String(i.label ?? '—'), value: Number(i.value) || 0 }));
  const list = (opts.ordem === 'original' ? todos : [...todos].sort((a, b) => b.value - a.value)).slice(0, opts.limit || 12);
  if (!list.length) return '<div class="empty" style="padding:16px">Sem dados no período</div>';
  const max = Math.max(1, ...list.map((i) => i.value)), total = todos.reduce((t, i) => t + i.value, 0);
  const color = opts.color || 'var(--gold)';
  return `<crm-barras class="hbars">${list.map((i) => `
    <div class="hbar-row" data-dica="${esc(`${i.label}: ${fmt(i.value)}${total > 0 && !opts.semTotal ? ` (${Math.round(i.value / total * 100)}% do total)` : ''}`)}">
      <span class="hbar-lab">${esc(i.label)}</span>
      <span class="hbar-track"><span class="hbar-fill gr-cresce" style="width:${i.value ? Math.max(1.5, i.value / max * 100).toFixed(1) : 0}%;background:${color}"></span></span>
      <span class="hbar-val">${fmt(i.value)}</span>
    </div>`).join('')}</crm-barras>`;
}
// Colunas agrupadas — 2 séries por período (ex.: receitas x despesas por mês)
function chartColumns(rows, opts = {}) {
  return graficoMeses((rows || []).map((r) => ({ label: String(r.label ?? ''), v: [Number(r.a) || 0, Number(r.b) || 0] })), {
    dinheiro: opts.fmt === money,
    series: [{ nome: opts.aLabel || 'A', cor: opts.aColor || 'var(--green)' }, { nome: opts.bLabel || 'B', cor: opts.bColor || 'var(--red)' }],
  });
}

// ── Sistema de ícones SVG (linha fina, herdam a cor — substituem os emojis) ──
const ICONS = {
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v9a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1v-9"/>',
  calendar: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 9h16M8 3v4M16 3v4"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 1.5"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19v-1a4 4 0 0 1 4-4h3a4 4 0 0 1 4 4v1"/><path d="M16.6 5.3a3.2 3.2 0 0 1 0 6M20.5 19v-1a4 4 0 0 0-3-3.9"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18"/><circle cx="16.5" cy="14.5" r="1.3"/>',
  file: '<path d="M6 3h7l5 5v11a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M13 3v5h5M8.5 13h7M8.5 16.5h5"/>',
  briefcase: '<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M8 8V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h3.6a1 1 0 0 1 .7.3L11 7h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  expand: '<path d="M8 4H5a1 1 0 0 0-1 1v3M16 4h3a1 1 0 0 1 1 1v3M8 20H5a1 1 0 0 1-1-1v-3M16 20h3a1 1 0 0 0 1-1v-3"/>',
  minimize: '<path d="M9 5v3a1 1 0 0 1-1 1H5M15 5v3a1 1 0 0 0 1 1h3M9 19v-3a1 1 0 0 0-1-1H5M15 19v-3a1 1 0 0 1 1-1h3"/>',
  bell: '<path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  alert: '<path d="M12 3 2.5 20h19z"/><path d="M12 10v4M12 17.5v.4"/>',
  chart: '<path d="M4 20V4M4 20h16"/><path d="M8 20v-6M12 20v-9M16 20v-4M20 20V8"/>',
  printer: '<path d="M7 8V4h10v4"/><rect x="4" y="8" width="16" height="8" rx="1.5"/><path d="M7 14h10v6H7z"/>',
  edit: '<path d="M4 20h4L18.5 9.5a2 2 0 0 0-3-3L5 17z"/><path d="M13.5 7l3 3"/>',
  check: '<path d="M4 12.5 9 17.5 20 6.5"/>',
  clipboard: '<rect x="6" y="4" width="12" height="16" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h4"/>',
  leads: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19v-1a4 4 0 0 1 4-4h3a4 4 0 0 1 4 4v1"/><path d="M18 8v6M15 11h6"/>',
  contract: '<path d="M6 3h7l5 5v11a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M13 3v5h5"/><path d="m8.5 15 2 2 4-4"/>',
  docs: '<rect x="4" y="4" width="11" height="13" rx="1.5"/><path d="M8 20h9a1 1 0 0 0 1-1V8"/>',
  ia: '<path d="M12 4l1.6 4.4L18 10l-4.4 1.6L12 16l-1.6-4.4L6 10z"/><path d="M18 15l.7 1.8L20.5 17l-1.8.7L18 19.5l-.7-1.8L15.5 17z"/>',
  kanban: '<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="11" rx="1"/><rect x="17" y="4" width="4" height="14" rx="1"/>',
  swap: '<path d="M4 7h13l-3.5-3.5M20 17H7l3.5 3.5"/>',
  activity: '<path d="M3 12h4l2.5 7 4-15L16 12h5"/>',
  branch: '<circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="12" r="2"/><path d="M6 8v8M8 6h4a4 4 0 0 1 4 4M8 18h4a4 4 0 0 0 4-4"/>',
  pie: '<path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M12 3a9 9 0 0 1 9 9"/>',
  // Thumbtack (fixar no topo) — não confundir com pino de mapa/localização,
  // que é outro conceito. Só usado hoje em "Fixar conversa" no WhatsApp.
  pin: '<path d="M14.5 3.5 20.5 9.5l-2 2-1-1-3.5 3.5.5 4-1.5 1.5-3.5-3.5-4.5 4.5-1-1 4.5-4.5-3.5-3.5 1.5-1.5 4 .5 3.5-3.5-1-1z"/>',
  archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8"/><path d="M10 13h4"/>',
  reply: '<path d="M9 17l-5-5 5-5"/><path d="M4 12h10a6 6 0 0 1 6 6v1"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01M15 9h.01"/>',
  scale: '<path d="M12 3v18M7 21h10M4 8h16M4 8l6-2 8 2"/><path d="M4 8l-2.5 5a3 3 0 0 0 6 0zM20 8l2.5 5a3 3 0 0 1-6 0z"/>',
  cap: '<path d="M2 9l10-4 10 4-10 4z"/><path d="M6 11v5c0 1 2.7 2.5 6 2.5s6-1.5 6-2.5v-5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  banknote: '<rect x="3" y="7" width="18" height="10" rx="2"/><circle cx="12" cy="12" r="2.3"/><path d="M6.5 10v4M17.5 10v4"/>',
  dot: '<circle cx="12" cy="12" r="3.5"/>',
  chat: '<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.5 0-2.9-.36-4.1-1L3 20l1.05-5.2A8.5 8.5 0 1 1 21 11.5z"/><path d="M8.5 10.5h7M8.5 13.5h4.5"/>',
};
// Ícones acrescentados no expurgo de emoji: emoji como ícone de interface é o
// delator nº 1 de "feito por IA" — e ainda muda de desenho a cada sistema
// operacional. O traço aqui é o mesmo do resto do conjunto (Lucide, 24×24).
Object.assign(ICONS, {
  shield:   '<path d="M12 3.5 5 6.2v5.1c0 4.3 2.9 8.2 7 9.2 4.1-1 7-4.9 7-9.2V6.2z"/><path d="M9.6 12.2l1.7 1.7 3.3-3.4"/>',
  key:      '<circle cx="8" cy="12" r="3.2"/><path d="M11.2 12H21M18 12v3M15 12v2"/>',
  mail:     '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="m3.6 6.8 8.4 6 8.4-6"/>',
  refresh:  '<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v4h-4"/>',
  download: '<path d="M12 4v10"/><path d="m8 10.5 4 4 4-4"/><path d="M4.5 17.5v1a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-1"/>',
  broom:    '<path d="M13.5 4.5 9 9"/><path d="M11 7.5 16.5 13"/><path d="M9 9.5 5.5 13a3 3 0 0 0-.6 3.3L6 19h8l1.1-2.7a3 3 0 0 0-.6-3.3z"/><path d="M8 19v-4M11 19v-4"/>',
  note:     '<path d="M6 3.5h9l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19V5A1.5 1.5 0 0 1 6.5 3.5z"/><path d="M15 3.5V8h4"/><path d="M8.5 12.5h7M8.5 16h4.5"/>',
  printer:  '<path d="M7 8V4h10v4"/><rect x="4" y="8" width="16" height="8" rx="1.5"/><path d="M7 14h10v5H7z"/>',
  building: '<rect x="5" y="3.5" width="14" height="17" rx="1.5"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h6v5.5H9z"/>',
});
// Ícones da tela de WhatsApp (mesma razão do expurgo acima — 📎🎙🔎🏷ℹ✨ eram
// os últimos emoji de interface sobrando no sistema).
Object.assign(ICONS, {
  mic:       '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><path d="M12 17.5V21"/>',
  paperclip: '<path d="M17.5 8.5 9.8 16.2a3.2 3.2 0 0 1-4.5-4.5l8-8a2.2 2.2 0 0 1 3.1 3.1l-7.6 7.6a1.1 1.1 0 0 1-1.6-1.6l6.9-6.9"/>',
  tag:       '<path d="M11.5 3H5.5a1.5 1.5 0 0 0-1.5 1.5v6L13.5 20l6.5-6.5z"/><circle cx="8.3" cy="7.3" r="1.3"/>',
  info:      '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.2"/><circle cx="12" cy="7.8" r=".25" fill="currentColor" stroke="none"/>',
  x:         '<path d="M6 6l12 12M18 6 6 18"/>',
  send:      '<path d="M4.5 12 20 4.5 15 20l-3.5-6.5z"/><path d="M11.5 13.5 20 4.5"/>',
  chevronUp:   '<path d="M6 15l6-6 6 6"/>',
  chevronDown: '<path d="M6 9l6 6 6-6"/>',
  chevronLeft:  '<path d="M15 6l-6 6 6 6"/>',
  chevronRight: '<path d="M9 6l6 6-6 6"/>',
  trash:       '<path d="M5 7h14M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M8 7l1 13h6l1-13"/>',
  camera:      '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/>',
  filter:      '<path d="M4 5h16M7 12h10M10 19h4"/>',
  book:        '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/><path d="M9 7h6"/>',
  more:        '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
});

// A API de "Hoje" manda um emoji por tipo de pendência; a tela mostra o ícone do CRM.
const HOJE_ICONES = { '⚖': 'scale', '🏛': 'building', '⏰': 'clock', '💬': 'chat', '📥': 'leads', '💸': 'wallet', '🤝': 'swap', '📋': 'clipboard', '📄': 'file', '✅': 'check', '👤': 'users', '🗂': 'folder' };
function svgIcon(name, extra) {
  const p = ICONS[name] || ICONS.dot;
  return `<svg class="ic${extra ? ' ' + extra : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}

// Ícone (nome no set SVG) por rota — usado na barra lateral e nas abas inferiores
const NAV_ICONS = {
  hoje: 'check', intakes: 'plus', dashboard: 'home', leads: 'leads', newsletter: 'mail', clients: 'users', propostas: 'file',
  contratos: 'contract', documentos: 'docs', ia: 'ia', cases: 'briefcase', producao: 'kanban',
  parcerias: 'swap', monitor: 'activity', fases: 'branch', prazos: 'clock', agenda: 'calendar',
  financeiro: 'wallet', controladoria: 'pie', correspondente: 'pin', dativo: 'scale',
  advogados: 'cap', config: 'gear', repasses: 'banknote', whatsapp: 'chat', escritorio: 'users', leis: 'book',
  portal: 'folder', portalFinanceiro: 'banknote',
  ppcases: 'briefcase', ppclients: 'users', ppupdates: 'activity', ppagenda: 'clock', ppfin: 'wallet',
};
const NAV_SHORT = {
  dashboard: 'Início', prazos: 'Prazos', cases: 'Processos', clients: 'Clientes',
  financeiro: 'Financeiro', propostas: 'Propostas', portal: 'Processos', portalFinanceiro: 'Pagar',
  ppcases: 'Indicados', ppclients: 'Fichas', ppupdates: 'Novidades', ppagenda: 'Audiências', ppfin: 'Financeiro',
};
// Ordem de preferência das abas inferiores (as 4 primeiras disponíveis para o papel)
// Ordem pedida pela Dra. Letícia (29/09/2026): Início, Prazos e Clientes
// sempre fixos; a 4ª vaga fica pra Processos (complementa a busca). Tudo o
// mais (WhatsApp, Financeiro, Dativo etc.) continua a 1 toque em "Mais" —
// ela confirmou que quer acesso a tudo, só não precisa disso na barra fixa.
const BOTTOM_PREFERRED = ['dashboard', 'hoje', 'prazos', 'clients', 'cases', 'agenda', 'dativo', 'propostas', 'financeiro', 'leads', 'portal', 'portalFinanceiro', 'ppcases', 'ppupdates', 'ppagenda', 'ppfin'];

function buildNav() {
  const items = navForRole();
  // WhatsApp NÃO entra na lista do menu lateral (nem no menu mobile "Mais")
  // — pedido explícito da usuária: o ícone dedicado no topbar (#whatsapp-btn,
  // ver mais abaixo) já leva pra tela normal do WhatsApp (menu/topo
  // visíveis), então repetir como item de menu também era redundante.
  // `items` (com 'whatsapp' dentro) continua sendo usado pra permissão —
  // navForRole().includes('whatsapp') decide se o botão do topbar aparece —
  // só a renderização do menu em si filtra.
  const link = (r) =>
    `<a href="#${r}" class="nav-item ${r === 'intakes' ? 'nav-highlight' : ''}" data-route="${r}" title="${NAV_LABELS[r]}">${svgIcon(NAV_ICONS[r], 'nav-ic')}<span>${NAV_LABELS[r]}</span></a>`;
  const visiveis = items.filter((r) => r !== 'whatsapp');
  // Menu enxuto (02/10/2026): 24 itens soltos viraram grupos com nome simples;
  // o que é raro fica em "Mais" (recolhido). Papéis com poucas telas
  // (cliente, parceiro, estagiário) continuam com a lista simples.
  const agrupado = visiveis.includes('hoje');
  if (!agrupado) { $('#nav').innerHTML = visiveis.map(link).join(''); buildBottomNav(visiveis); return; }
  // Lista única, sem títulos de seção (pedido 02/10/2026: "não quero essas
  // divisões no menu") — só a ordem por uso: o mais usado primeiro.
  const ORDEM = ['dashboard', 'hoje', 'intakes', 'leads', 'propostas', 'contratos', 'clients', 'cases', 'monitor',
    'producao', 'dativo', 'correspondente', 'parcerias', 'agenda', 'prazos', 'financeiro', 'repasses',
    'documentos', 'ia', 'newsletter', 'fases', 'controladoria', 'advogados', 'config'];
  const ordenados = [...ORDEM.filter((r) => visiveis.includes(r)), ...visiveis.filter((r) => !ORDEM.includes(r))];
  $('#nav').innerHTML = ordenados.map(link).join('');
  buildBottomNav(items.filter((r) => r !== 'whatsapp'));
}

function buildBottomNav(items) {
  const el = $('#bottom-nav');
  if (!el) return;
  // Padrão Apple: no máximo 5 abas. Quem tem busca de cliente/processo
  // (equipe do escritório) ganha 3 rotas fixas + Buscar + Mais; quem não
  // tem (portal do cliente/parceiro) mantém 4 rotas + Mais, como antes.
  const temBusca = items.includes('clients') || items.includes('cases');
  let primary = BOTTOM_PREFERRED.filter((r) => items.includes(r)).slice(0, temBusca ? 3 : 4);
  if (primary.length < (temBusca ? 3 : 4)) primary = items.slice(0, temBusca ? 3 : 4);
  const tabs = primary.map((r) =>
    `<a href="#${r}" class="bottom-item" data-route="${r}">
       <span class="bi-ic">${svgIcon(NAV_ICONS[r])}</span>
       <span class="bi-lb">${NAV_SHORT[r] || NAV_LABELS[r]}</span>
     </a>`).join('');
  const buscaTab = temBusca
    ? `<button class="bottom-item" id="bottom-search" type="button">
         <span class="bi-ic">${svgIcon('search')}</span><span class="bi-lb">Buscar</span>
       </button>` : '';
  el.innerHTML = tabs + buscaTab +
    `<button class="bottom-item bottom-more" id="bottom-more" type="button">
       <span class="bi-ic">${svgIcon('menu')}</span><span class="bi-lb">Mais</span>
     </button>`;
  $('#bottom-more').onclick = () => document.body.classList.toggle('nav-open');
  const searchBtn = $('#bottom-search');
  if (searchBtn) searchBtn.onclick = openQuickSearch;
}

// ── Busca global / "assistente de bolso" (29/09/2026) ────────────────────────
// De qualquer tela, um toque já mostra cliente OU processo, com a última
// movimentação em destaque — sem precisar navegar até a ficha.
// Achado real (29/09/2026): a busca parecia lenta e travada. Duas causas de
// UX, além da consulta em si (corrigida no backend, ver src/routes/busca.ts):
// (1) cada tecla apagava a lista e mostrava um spinner — a lista "piscava" a
// cada letra, dando sensação de trava; (2) se uma resposta antiga chegasse
// depois de uma mais nova (rede instável), sobrescrevia o resultado certo com
// um errado. AbortController cancela a busca anterior; a lista anterior só é
// substituída quando a resposta nova (da busca ATUAL) chega — nunca fica em
// branco/spinner por cima do que já tinha achado.
let qsDebounce = null;
let qsAbort = null;
function openQuickSearch() {
  const box = $('#quick-search');
  box.classList.remove('hidden');
  document.body.classList.add('qs-open');
  $('#qs-input').value = '';
  $('#qs-results').innerHTML = '<div class="qs-hint">Digite o nome, telefone ou número do processo…</div>';
  setTimeout(() => $('#qs-input').focus(), 50);
}
function closeQuickSearch() {
  $('#quick-search').classList.add('hidden');
  document.body.classList.remove('qs-open');
  if (qsAbort) { qsAbort.abort(); qsAbort = null; }
}
function initQuickSearch() {
  $('#qs-close').onclick = closeQuickSearch;
  $('#qs-input').oninput = (e) => {
    clearTimeout(qsDebounce);
    const q = e.target.value.trim();
    if (q.length < 2) {
      if (qsAbort) { qsAbort.abort(); qsAbort = null; }
      $('#qs-results').innerHTML = '<div class="qs-hint">Digite pelo menos 2 letras…</div>';
      return;
    }
    qsDebounce = setTimeout(() => runQuickSearch(q), 200);
  };
}
async function runQuickSearch(q) {
  if (qsAbort) qsAbort.abort();
  const ctrl = new AbortController();
  qsAbort = ctrl;
  try {
    const headers = TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {};
    const res = await fetch('/api/busca?q=' + encodeURIComponent(q), { headers, signal: ctrl.signal });
    const data = await res.json();
    if (ctrl.signal.aborted) return; // uma busca mais nova já começou — descarta esta resposta
    if (!res.ok) throw new Error(data?.error || 'Falha na busca');
    renderQuickSearchResults(data);
  } catch (err) {
    if (err.name === 'AbortError') return;
    $('#qs-results').innerHTML = `<div class="qs-hint">${esc(err.message)}</div>`;
  }
}
function renderQuickSearchResults(r) {
  const box = $('#qs-results');
  if (!r.clients.length && !r.cases.length) { box.innerHTML = '<div class="qs-hint">Nada encontrado</div>'; return; }
  const chevron = '<span class="qs-row-chevron">›</span>';
  const clientesHtml = r.clients.length ? `
    <div class="qs-group-label">Clientes · toque para abrir a ficha completa</div>
    ${r.clients.map((c) => `
      <button class="qs-row" data-qs-client="${c.id}">
        <span class="qs-row-main">
          <span class="qs-row-title">${esc(c.name)}${c.status === 'inativo' ? ' <small class="qs-row-tag">inativo</small>' : ''}</span>
          <span class="qs-row-sub">${[c.phone, c.cpf_cnpj].filter(Boolean).map(esc).join(' · ') || 'sem telefone/CPF cadastrado'}</span>
        </span>${chevron}
      </button>`).join('')}` : '';
  const casosHtml = r.cases.length ? `
    <div class="qs-group-label">Processos · toque para abrir o detalhe</div>
    ${r.cases.map((c) => `
      <button class="qs-row" data-qs-case="${c.id}">
        <span class="qs-row-main">
          <span class="qs-row-title">${esc(c.title)}${c.case_number ? ` <small class="qs-row-num">${esc(c.case_number)}</small>` : ''}</span>
          <span class="qs-row-sub">${esc(c.client_name)}</span>
          ${c.ultima_movimentacao ? `<span class="qs-row-mov">${svgIcon('pin')} ${esc(String(c.ultima_movimentacao).slice(0, 140))}${c.ultima_movimentacao_data ? ` <small>· ${fmtDate(c.ultima_movimentacao_data)}</small>` : ''}</span>` : '<span class="qs-row-mov qs-row-mov-vazio">Sem movimentação registrada</span>'}
        </span>${chevron}
      </button>`).join('')}` : '';
  box.innerHTML = clientesHtml + casosHtml;
  box.querySelectorAll('[data-qs-client]').forEach((b) => b.onclick = () => {
    closeQuickSearch();
    fichaCliente(b.dataset.qsClient).catch(() => toast('Não foi possível abrir a ficha do cliente', 'error'));
  });
  box.querySelectorAll('[data-qs-case]').forEach((b) => b.onclick = () => {
    closeQuickSearch();
    caseDetail(b.dataset.qsCase).catch(() => toast('Não foi possível abrir o processo', 'error'));
  });
}

function initials(name) {
  const parts = (name || '').trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || 'U';
}
const ROLE_PT = { admin: 'Administrador', advogado: 'Advogado(a)', estagiario: 'Estagiário(a)', parceiro: 'Parceiro(a)', cliente: 'Cliente', staff: 'Equipe', parceiro_portal: 'Parceiro', comercial: 'Comercial' };

let bellTimer = null;
let quickSearchInited = false;
// Volta para "Autorizar o Claude" só com login que o servidor aceita (11/12/2026). Com login
// vencido guardado, a tela de autorizar e o CRM se devolviam sem mostrar o login, em laço.
async function voltarParaClaudeSeLoginValer(destino) {
  let valido = true; // sem rede: a tela de autorizar mostra o erro, sem laço
  try {
    const r = await fetch(API + '/api/auth/me', { headers: { Authorization: `Bearer ${TOKEN}` } });
    valido = r.ok;
  } catch { /* sem rede */ }
  if (valido) {
    try { localStorage.removeItem('claude_voltar'); } catch { /* sem armazenamento */ }
    location.href = destino;
    return;
  }
  logout(); // mostra o login e mantém claude_voltar: depois de entrar, volta para autorizar
}
function showApp() {
  // Veio do painel da TV (/tv) ou de "Liberar a TV" (/tv/liberar) para entrar: volta
  // direto para lá (19/11/2026). Só caminhos /tv, nunca outro site.
  try {
    const volta = localStorage.getItem('tv_voltar');
    if (volta) {
      localStorage.removeItem('tv_voltar');
      const destino = volta === '1' ? '/tv' : volta;
      if (/^\/tv(\/liberar(\?codigo=\d{6})?)?$/.test(destino)) { location.href = destino; return; }
    }
    // Veio da tela "Autorizar o Claude" (conector por login, 30/11/2026): volta para ela.
    const voltaClaude = localStorage.getItem('claude_voltar');
    if (voltaClaude) {
      if (/^\/claude\/autorizar\?[^#]*$/.test(voltaClaude)) { voltarParaClaudeSeLoginValer(voltaClaude); return; }
      localStorage.removeItem('claude_voltar');
    }
  } catch { /* sem armazenamento */ }
  $('#login-view').classList.add('hidden');
  $('#app-view').classList.remove('hidden');
  if (typeof window.acompanharTarefas === 'function') window.acompanharTarefas(); // painel de tarefas (30/10/2026)
  if (!quickSearchInited) { initQuickSearch(); initModalDragToClose(); initLargeTitleCollapse(); initCompactTitleSync(); quickSearchInited = true; }
  const novoBtn = $('#novo-btn'); if (novoBtn) novoBtn.classList.toggle('hidden', !navForRole().includes('hoje'));
  $('#user-name').innerHTML = `${esc(USER?.name || '')}<small style="display:block;color:var(--gold-soft);font-size:11px">${ROLE_PT[USER?.role] || ''}</small>`;
  const av = $('#user-avatar'); if (av) av.textContent = initials(USER?.name);
  const greet = $('#topbar-greeting');
  if (greet) {
    const h = new Date().getHours();
    const saud = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
    greet.innerHTML = `${saud}, <strong>${(USER?.name || '').split(' ')[0]}</strong> <span class="topbar-date">· ${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</span>`;
    // Portal do parceiro: a identidade exibida é SEMPRE o nome do parceiro (ex.: INFINITY LAW)
    if (USER?.role === 'parceiro_portal') {
      api('/api/partner-portal/me').then((me) => {
        if (!me?.name) return;
        greet.innerHTML = `${saud}, <strong>${esc(me.name)}</strong> <span class="topbar-date">· ${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</span>`;
        $('#user-name').innerHTML = `${esc(me.name)}<small style="display:block;color:var(--gold-soft);font-size:11px">${ROLE_PT[USER?.role] || 'Parceiro'}</small>`;
        const av2 = $('#user-avatar'); if (av2) av2.textContent = initials(me.name);
      }).catch(() => {});
    }
  }
  buildNav();
  // rota padrão do papel
  const allowed = navForRole();
  const current = location.hash.replace('#', '').split('?')[0]; // "#financeiro?tab=x" é a tela financeiro
  if (!allowed.includes(current)) location.hash = '#' + allowed[0];
  else router();
  refreshBell();
  if (bellTimer) clearInterval(bellTimer);
  bellTimer = setInterval(refreshBell, 60000); // atualiza o sino a cada 60s
  setTimeout(autoDiscoverDaily, 3500); // busca diária de processos/prazos (1x/dia, em 2º plano)
  setTimeout(autoBuscaAcoesNovasDiaria, 20000); // ações novas envolvendo clientes, pelo nome no DJEN (1x/dia)
  const dbn = $('#discover-btn'); if (dbn) dbn.style.display = ['admin', 'advogado', 'staff'].includes(USER?.role) ? '' : 'none';
  resetIdle(); // arma o logout por inatividade
  if ('serviceWorker' in navigator) {
    // updateViaCache:'none' impede o navegador de aplicar cache HTTP normal
    // ao PRÓPRIO arquivo sw.js — sem isso, ele podia levar até 24h pra notar
    // que o service worker mudou, mesmo fechando/reabrindo o navegador (foi
    // o que fez um deploy de CSS não aparecer pra usuários que já tinham
    // visitado o CRM antes). .update() força a checagem agora, na hora.
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {}); // PWA
    if ('Notification' in window && Notification.permission === 'granted') subscribePush();
  }
  setTimeout(maybeWelcome, 900); // boas-vindas no 1º acesso
}

// ── Tour de primeiro acesso (uma vez por aparelho) ────────────────────────
function maybeWelcome() {
  if (localStorage.getItem('crm_welcomed') === '1') return;
  if (USER?.role === 'cliente') { localStorage.setItem('crm_welcomed', '1'); return; }
  const first = (USER?.name || '').split(' ')[0] || '';
  const tip = (icon, t, d) => `<div style="display:flex;gap:12px;align-items:flex-start;padding:11px 0;border-bottom:1px solid var(--border-soft)">
      <span style="color:var(--gold);flex:0 0 auto;margin-top:1px">${svgIcon(icon)}</span>
      <div><strong style="color:var(--navy-deep);font-size:14px">${t}</strong><div style="font-size:13px;color:var(--text-soft);margin-top:1px">${d}</div></div></div>`;
  const wrap = el(`<div>
    <p style="font-size:14.5px;color:var(--text-soft);margin:0 0 12px">Que bom ter você aqui, ${esc(first)}! Um resumo rápido do que dá para fazer:</p>
    ${tip('plus', 'Novo Atendimento', 'O botão dourado no topo do menu inicia um atendimento e vira lead, proposta e processo.')}
    ${tip('home', 'Dashboards', 'Visão gerencial: financeiro, comercial, prazos e agenda — agora com gráficos.')}
    ${tip('gear', 'Aparência', 'Em Configurações você escolhe entre 6 temas (inclui modo escuro) e recolhe a barra lateral.')}
    ${tip('docs', 'Listas e exportação', 'Clientes, Processos e Propostas paginam de 20 em 20 e exportam em CSV.')}
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px">
      <button class="btn-primary" id="wl-ok" style="width:auto">Começar</button>
    </div>
  </div>`);
  wrap.querySelector('#wl-ok').onclick = () => { localStorage.setItem('crm_welcomed', '1'); closeModal(); };
  openModal('Bem-vinda ao seu CRM', wrap);
}

// ── Aviso "Adicionar à Tela de Início" (iOS Safari) ────────────────────────
// Face ID (WebAuthn/Passkey) e notificações push só funcionam no Safari do
// iPhone depois que o site foi instalado na Tela de Início — no Safari
// "normal" (aba de navegador), mesmo com tudo certo no servidor, essas duas
// coisas simplesmente não funcionam. iOS não expõe o evento padrão
// `beforeinstallprompt` (isso é coisa de Chrome/Android), então a detecção
// aqui é: iPhone/iPad + Safari + `navigator.standalone === false` (só existe
// no Safari iOS; já instalado, vira `true`).
const IOS_INSTALL_DISMISS_KEY = 'crm_ios_install_dismissed_at';
const IOS_INSTALL_REMIND_MS = 7 * 24 * 60 * 60 * 1000; // reaparece depois de 1 semana
function isIosSafariNotInstalled() {
  const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPad em modo desktop
  if (!isIos) return false;
  if (typeof navigator.standalone === 'undefined') return false; // só existe no Safari iOS
  return navigator.standalone === false;
}
function maybeShowIosInstallBanner() {
  const el = $('#ios-install-banner');
  if (!el || !isIosSafariNotInstalled()) return;
  const last = Number(localStorage.getItem(IOS_INSTALL_DISMISS_KEY) || 0);
  if (last && Date.now() - last < IOS_INSTALL_REMIND_MS) return;
  el.classList.remove('hidden');
  $('#ios-install-close').onclick = () => {
    localStorage.setItem(IOS_INSTALL_DISMISS_KEY, String(Date.now()));
    el.classList.add('hidden');
  };
}

async function refreshBell() {
  try {
    const { count } = await api('/api/notifications/count');
    const badge = $('#bell-count');
    if (count > 0) { badge.textContent = count; badge.classList.remove('hidden'); }
    else badge.classList.add('hidden');
    await maybeNotify(); // roda sempre — o som especial não depende de permissão de notificação do SO
  } catch {}
}

// Som especial (sintetizado, sem depender de arquivo de áudio) pra eventos
// que merecem destaque — hoje só contrato assinado (channel='som' na
// notificação). Contexto criado uma vez e "destravado" no 1º clique da
// usuária na página, porque navegadores bloqueiam áudio sem gesto do usuário.
let audioCtx = null;
function unlockAudio() {
  if (audioCtx) return;
  try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch {}
}
document.addEventListener('click', unlockAudio, { once: true });
function playSomEspecial() {
  unlockAudio();
  if (!audioCtx) return;
  try {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    [660, 880, 1100].forEach((freq, i) => { // Mi5 · Lá5 · Dó#6 — "tcharam" curto e celebratório
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = audioCtx.currentTime + i * 0.11;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.25, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(start); osc.stop(start + 0.4);
    });
  } catch {}
}

// Alertas do navegador (tipo app): dispara notificação do SO para cada nova
// pendência não lida. Na 1ª sincronização apenas registra (não alerta histórico).
const notifiedIds = new Set(JSON.parse(localStorage.getItem('crm_notified') || '[]'));
let notifSeeded = localStorage.getItem('crm_notified') != null;
function persistNotified() { localStorage.setItem('crm_notified', JSON.stringify([...notifiedIds].slice(-300))); }
async function maybeNotify() {
  const items = await api('/api/notifications').catch(() => []);
  if (!notifSeeded) { items.forEach((n) => notifiedIds.add(n.id)); persistNotified(); notifSeeded = true; return; }
  const novos = items.filter((n) => !notifiedIds.has(n.id)).slice(0, 5);
  for (const n of novos) {
    notifiedIds.add(n.id);
    if (n.channel === 'som') playSomEspecial();
    if ('Notification' in window && Notification.permission === 'granted') {
      const opts = { body: n.message || '', icon: '/logo.png', badge: '/logo.png', tag: 'crm-' + n.id };
      try {
        const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
        if (reg && reg.showNotification) await reg.showNotification(n.title || 'CRM', opts);
        else new Notification(n.title || 'CRM', opts);
      } catch {}
    }
  }
  if (novos.length) persistNotified();
}

// Pede permissão de alertas (acionado por botão — navegadores exigem gesto do usuário)
// e inscreve o dispositivo no Web Push (alerta com o app fechado).
async function ativarAlertas() {
  if (!('Notification' in window)) { toast('Este navegador não suporta alertas', 'error'); return; }
  const p = await Notification.requestPermission();
  if (p !== 'granted') { toast('Permissão de alertas negada', 'error'); return; }
  await subscribePush();
  toast('Alertas ativados neste aparelho'); refreshBell();
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

// Inscreve o dispositivo no Web Push (precisa de service worker + VAPID no servidor).
async function subscribePush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  try {
    const { key } = await api('/api/push/vapid-public').catch(() => ({ key: '' }));
    if (!key) return; // VAPID ainda não configurado no servidor
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) });
    }
    await api('/api/push/subscribe', { method: 'POST', body: JSON.stringify({ subscription: sub }) });
  } catch { /* silencioso: o alerta em primeiro plano continua valendo */ }
}

// Logout automático por inatividade (1 hora sem ação).
let idleTimer = null;
const IDLE_MS = 60 * 60 * 1000;
function resetIdle() {
  if (!TOKEN) return;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { toast('Sessão encerrada por inatividade', 'error'); logout(); }, IDLE_MS);
}
['click', 'keydown', 'mousemove', 'scroll', 'touchstart'].forEach((ev) =>
  window.addEventListener(ev, resetIdle, { passive: true }));

// Descoberta por OAB (DJEN) no navegador (IP BR) — reusada pelo botão e pela auto-busca diária.
async function oabDiscover(lawyerId, oabNum, oabUf, onPage) {
  const itens = 100, maxPages = 20;
  let pubs = [];
  for (let p = 1; p <= maxPages; p++) {
    if (onPage) onPage(p);
    const url = `https://comunicaapi.pje.jus.br/api/v1/comunicacao?pagina=${p}&itensPorPagina=${itens}&numeroOab=${encodeURIComponent(oabNum)}&ufOab=${encodeURIComponent(oabUf || 'ES')}`;
    let data;
    try { const r = await fetch(url, { headers: { Accept: 'application/json' } }); if (!r.ok) break; data = await r.json(); }
    catch { break; }
    const items = (data.items || []).map((it) => ({
      id: it.id, numero_processo: it.numero_processo, numeroprocessocommascara: it.numeroprocessocommascara,
      siglaTribunal: it.siglaTribunal, nomeOrgao: it.nomeOrgao, nomeClasse: it.nomeClasse,
      data_disponibilizacao: it.data_disponibilizacao, tipoComunicacao: it.tipoComunicacao,
      texto: (it.texto || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 20000), link: it.link,
      parties: (it.destinatarios || []).map((d) => ({ nome: d.nome, polo: d.polo })),
      adv_count: (it.destinatarioadvogados || []).length,
    }));
    pubs = pubs.concat(items);
    if (items.length < itens) break;
  }
  if (!pubs.length) return { found: 0, novos: 0, clientesNovos: 0, publicacoes: 0, oab: `${oabNum}/${oabUf}`, vazio: true };
  return api('/api/processes/ingest-djen', { method: 'POST', body: JSON.stringify({ lawyer_id: Number(lawyerId), publications: pubs }) });
}

// Auto-busca diária (1x/dia, em segundo plano): atualiza processos, movimentações e prazos.
async function autoDiscoverDaily() {
  try {
    const today = new Date().toISOString().slice(0, 10);
    if (localStorage.getItem('autoDiscover') === today) return;
    if (!['admin', 'advogado', 'staff'].includes(USER?.role)) return;
    const lawyers = await api('/api/lawyers').catch(() => []);
    let novos = 0, clientes = 0;
    for (const l of lawyers) {
      if (!l.oab_number || !l.monitoring_enabled) continue;
      try { const r = await oabDiscover(l.id, l.oab_number, l.oab_uf); novos += (r.novos || 0); clientes += (r.clientesNovos || 0); } catch {}
    }
    localStorage.setItem('autoDiscover', today);
    if (novos > 0 || clientes > 0) { toast(`Atualização diária: ${novos} ${plural(novos, 'processo(s) novo(s)', { semNumero: true })} e ${clientes} ${plural(clientes, 'cliente(s)', { semNumero: true })}. Confira Prazos e Monitoramento.`); refreshBell(); }
  } catch {}
}

// Descoberta por OAB sob demanda (botão do cabeçalho) — roda para todos os advogados.
async function discoverNow() {
  if (!['admin', 'advogado', 'staff'].includes(USER?.role)) { toast('Sem permissão para descobrir processos', 'error'); return; }
  const btn = $('#discover-btn'); if (!btn || btn.disabled) return;
  const orig = btn.textContent; btn.disabled = true; btn.textContent = 'Buscando…';
  try {
    const lawyers = await api('/api/lawyers').catch(() => []);
    const ativos = lawyers.filter((l) => l.oab_number && l.monitoring_enabled);
    if (!ativos.length) { toast('Nenhum advogado com OAB e monitoramento ativo. Cadastre em Advogados/OAB.', 'error'); return; }
    let novos = 0, clientes = 0;
    for (const l of ativos) {
      try { const r = await oabDiscover(l.id, l.oab_number, l.oab_uf, (p) => { btn.textContent = `Buscando… (pág. ${p})`; }); novos += (r.novos || 0); clientes += (r.clientesNovos || 0); } catch {}
    }
    toast(`Descoberta concluída: ${novos} ${plural(novos, 'processo(s) novo(s)', { semNumero: true })} e ${clientes} ${plural(clientes, 'cliente(s)', { semNumero: true })}. Veja em Monitoramento e Prazos.`);
    refreshBell();
  } catch (e) { toast(e.message || 'Falha na descoberta', 'error'); }
  finally { btn.disabled = false; btn.textContent = orig; }
}

async function openNotifications() {
  const wrap = el(`<div>
    <div style="display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap">
      <button class="btn-sm" id="notif-check">Verificar agora</button>
      <button class="btn-sm" id="notif-readall">Marcar todas como lidas</button>
      <button class="btn-sm" id="notif-bell">${svgIcon('bell')}Ativar alertas no aparelho</button>
      <button class="btn-sm" id="notif-settings">Configurações</button>
    </div>
    <div id="notif-list"><div class="spinner"></div></div>
  </div>`);
  wrap.querySelector('#notif-bell').onclick = ativarAlertas;
  const loadList = async () => {
    const items = await api('/api/notifications');
    wrap.querySelector('#notif-list').innerHTML = items.length
      ? items.map((n) => `<div class="notif-item">
          <strong>${esc(n.title)}</strong>
          <p>${esc(n.message)}</p>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px">
            <small>${n.client_name ? esc(n.client_name) + ' · ' : ''}${fmtDate(n.scheduled_at)}</small>
            <button class="btn-sm" data-read="${n.id}">Marcar lida</button>
          </div></div>`).join('')
      : '<div class="empty">Nenhuma notificação</div>';
    wrap.querySelectorAll('[data-read]').forEach((b) => b.onclick = async () => {
      await api(`/api/notifications/${b.dataset.read}/read`, { method: 'PATCH' }); loadList(); refreshBell();
    });
  };
  wrap.querySelector('#notif-check').onclick = async () => {
    wrap.querySelector('#notif-check').textContent = 'Verificando…';
    try { await api('/api/notifications/check', { method: 'POST' }); toast('Alertas atualizados'); } catch (e) { toast(e.message, 'error'); }
    wrap.querySelector('#notif-check').textContent = 'Verificar agora';
    loadList(); refreshBell();
  };
  wrap.querySelector('#notif-readall').onclick = async () => {
    await api('/api/notifications/read-all', { method: 'PATCH' }); loadList(); refreshBell(); toast('Todas marcadas como lidas');
  };
  wrap.querySelector('#notif-settings').onclick = () => notificationSettings();
  openModal('Notificações', wrap);
  await loadList();
}

async function notificationSettings() {
  const [s, tg, wa] = await Promise.all([
    api('/api/notifications/settings'),
    api('/api/notifications/telegram'),
    api('/api/notifications/whatsapp'),
  ]);
  const form = el(`<div class="form-grid">
    <label style="flex-direction:row;align-items:center;gap:8px">
      <input type="checkbox" id="set-sound" ${s?.sound_enabled ? 'checked' : ''} style="width:auto"> Alertas sonoros ativados
    </label>
    ${field('Antecedência do lembrete (minutos)', 'reminder_minutes_before', { type: 'number', value: s?.reminder_minutes_before ?? 15 })}
    <button class="btn-primary" id="save-set">Salvar preferências</button>

    <hr style="border:none;border-top:1px solid var(--border);margin:6px 0">
    <strong style="color:var(--navy)">Alertas via Telegram</strong>
    <small style="color:var(--text-muted)">Receba prazos, reuniões e cobranças no seu Telegram.</small>
    ${field('Bot Token', 'tg_token', { value: tg?.bot_token || '' })}
    ${field('Chat ID', 'tg_chat', { value: tg?.chat_id || '' })}
    <label style="flex-direction:row;align-items:center;gap:8px">
      <input type="checkbox" id="tg-enabled" ${tg?.enabled ? 'checked' : ''} style="width:auto"> Telegram ativado
    </label>
    <div style="display:flex;gap:8px">
      <button class="btn-primary" id="save-tg" style="flex:1">Salvar Telegram</button>
      <button class="btn-sm" id="test-tg">Enviar teste</button>
    </div>

    <hr style="border:none;border-top:1px solid var(--border);margin:6px 0">
    <strong style="color:var(--navy)">Alertas via WhatsApp <span class="badge novo">preparado</span></strong>
    <small style="color:var(--text-muted)">Estrutura pronta para a WhatsApp Cloud API (Meta). Preencha quando tiver as credenciais do WhatsApp Business.</small>
    ${field('Access Token (Meta)', 'wa_token', { value: '' })}
    ${field('Phone Number ID', 'wa_phone_id', { value: wa?.phone_number_id || '' })}
    ${field('Telefone destino (com DDI, ex: 5511...)', 'wa_to', { value: wa?.recipient_phone || '' })}
    <label style="flex-direction:row;align-items:center;gap:8px">
      <input type="checkbox" id="wa-enabled" ${wa?.enabled ? 'checked' : ''} style="width:auto"> WhatsApp ativado
    </label>
    <button class="btn-sm" id="save-wa">Salvar WhatsApp</button>
  </div>`);

  form.querySelector('#save-set').onclick = async () => {
    const body = {
      sound_enabled: form.querySelector('#set-sound').checked,
      reminder_minutes_before: Number(form.querySelector('[name=reminder_minutes_before]').value) || 15,
    };
    try { await api('/api/notifications/settings', { method: 'PUT', body: JSON.stringify(body) }); toast('Preferências salvas'); } catch (e) { toast(e.message, 'error'); }
  };
  const saveTg = async () => {
    const body = {
      bot_token: form.querySelector('[name=tg_token]').value,
      chat_id: form.querySelector('[name=tg_chat]').value,
      enabled: form.querySelector('#tg-enabled').checked,
    };
    await api('/api/notifications/telegram', { method: 'PUT', body: JSON.stringify(body) });
  };
  form.querySelector('#save-tg').onclick = async () => {
    try { await saveTg(); toast('Telegram salvo'); } catch (e) { toast(e.message, 'error'); }
  };
  form.querySelector('#test-tg').onclick = async () => {
    try { await saveTg(); await api('/api/notifications/telegram/test', { method: 'POST' }); toast('Mensagem de teste enviada!'); }
    catch (e) { toast(e.message, 'error'); }
  };
  form.querySelector('#save-wa').onclick = async () => {
    const body = {
      access_token: form.querySelector('[name=wa_token]').value || undefined,
      phone_number_id: form.querySelector('[name=wa_phone_id]').value,
      recipient_phone: form.querySelector('[name=wa_to]').value,
      enabled: form.querySelector('#wa-enabled').checked,
    };
    try { await api('/api/notifications/whatsapp', { method: 'PUT', body: JSON.stringify(body) }); toast('WhatsApp salvo'); }
    catch (e) { toast(e.message, 'error'); }
  };
  openModal('Configurações de notificação', form);
}

// ── Router ──
let routeToken = 0;
// Lê um parâmetro do hash atual (ex.: "#financeiro?tab=inadimplencia" →
// hashParam('tab') === 'inadimplencia') — usado por telas com sub-abas que
// precisam abrir direto num relatório específico, em vez de sempre cair
// na aba padrão (ex.: clicar em "Inadimplência" no Cockpit).
// ── "?" em cada tela (02/10/2026): para que serve, em português simples ────
const AJUDA_TELAS = {
  escritorio: 'A equipe de agentes do escritório trabalhando ao vivo: quem está digitando está trabalhando agora; clique num agente para ver o que ele fez. "Métricas da IA" mostra o trabalho de cada agente, as suas intervenções e quanto da IA saiu sem custo.',
  hoje: 'Tudo que precisa de você hoje, do mais urgente para o mais tranquilo. Clique no botão de cada item para resolver; quando a lista esvazia, o dia está em dia.',
  intakes: 'Comece aqui quando alguém novo procurar o escritório: registra o primeiro atendimento e já cria o possível cliente.',
  leads: 'Pessoas que procuraram o escritório e ainda não são clientes. Arraste o cartão de coluna conforme a conversa avança (primeiro contato, proposta, contrato…).',
  propostas: 'Propostas de honorários enviadas. O cliente abre pelo link, lê e dá o aceite sozinho — você vê aqui quem abriu e quem aceitou.',
  contratos: 'Contratos de honorários. Quando o cliente assina, o sistema cria o processo e lança os honorários no financeiro sozinho.',
  clients: 'Cadastro de todos os clientes. Abra a ficha para ver processos, documentos, pagamentos e histórico de um cliente num lugar só.',
  cases: 'Seus processos e casos, com fase, etapa e valor da causa. Clique num processo para ver tudo dele.',
  monitor: 'O sistema consulta os tribunais sozinho e traz as movimentações dos processos. Aqui você vê o que chegou e corrige processos duplicados ou com cliente errado.',
  producao: 'Peças sendo feitas, por etapa: separação de documentos, criação, revisão, protocolo. Arraste o cartão quando a etapa terminar.',
  fases: 'Os processos organizados pela fase no tribunal (inicial, instrução, sentença, recurso, execução).',
  dativo: 'Nomeações como advogada dativa: aceite, audiências, documentos e honorários a receber do Estado.',
  correspondente: 'Audiências que você faz como correspondente para outros escritórios, com valores a receber.',
  parcerias: 'Casos que chegam de escritórios parceiros e o que é repassado a eles.',
  agenda: 'Seus compromissos: audiências, reuniões, pessoais e lembretes. Sincroniza com o Google Agenda.',
  prazos: 'Prazos processuais e tarefas. Os prazos que o sistema encontra nas intimações aparecem no topo para você confirmar — use "Resolver em lote" para fazer vários de uma vez.',
  financeiro: 'Tudo que entra e sai: honorários, parcelas, acordos, repasses e contas a pagar. Comece pela Visão geral.',
  repasses: 'Valores que você tem a receber das parcerias.',
  controladoria: 'Quanto cada cliente e cada área dá de resultado, e os custos do escritório.',
  documentos: 'Todos os documentos do escritório: modelos, peças geradas e arquivos recebidos dos clientes.',
  leis: 'Pesquise em leis, súmulas, OJs e temas pelo assunto ou pela citação (ex.: art 482 clt). Em Conferir citações, cole a peça para checar cada citação no texto oficial; em Fundamentos, descreva o caso para separar os artigos que se aplicam.',
  ia: 'Assistente de IA para gerar petições, pareceres e resumos a partir dos dados do cliente e do processo. Sempre revise antes de usar.',
  dashboard: 'Sua tela inicial: dinheiro a receber e a pagar, prazos críticos, intimações e movimentações a conferir, e a agenda do dia — clique em "Abrir" em cada bloco para resolver. As abas mostram os números por área.',
  newsletter: 'E-mails para a lista de contatos que aceitaram receber novidades.',
  advogados: 'Advogados e números de OAB que o sistema usa para encontrar processos nos tribunais.',
  config: 'Ajustes do escritório: dados, integrações (WhatsApp, Google), usuários, Face ID e automações.',
  whatsapp: 'Central de atendimento do WhatsApp: conversas, quadro por etapas e ficha do contato com as ações (proposta, documentos, tarefas).',
};
function adicionarAjuda(page, route) {
  const texto = AJUDA_TELAS[route];
  const titulo = page.querySelector('.page-header h2');
  if (!texto || !titulo || titulo.querySelector('.ajuda-btn')) return;
  const b = el(`<button type="button" class="ajuda-btn" aria-label="Para que serve esta tela?" title="Para que serve esta tela?">?</button>`);
  b.onclick = () => openModal('Para que serve esta tela', el(`<p style="font-size:15px;line-height:1.6;margin:0">${esc(texto)}</p>`));
  titulo.appendChild(b);
}

function hashParam(nome) {
  const q = location.hash.split('?')[1];
  return q ? new URLSearchParams(q).get(nome) : null;
}

function router() {
  const token = ++routeToken;
  document.body.classList.remove('nav-open'); // fecha a gaveta ao navegar (mobile)
  const allowed = navForRole();
  // "?" depois da rota carrega parâmetro pra tela abrir já numa sub-aba
  // específica (ex.: "#financeiro?tab=inadimplencia") — a rota em si nunca
  // inclui o "?", só o texto antes dele entra no lookup de ROUTES.
  let route = (location.hash.replace('#', '').split('?')[0] || allowed[0]);
  if (!allowed.includes(route)) route = allowed[0]; // respeita o papel
  document.querySelectorAll('.nav-item').forEach((a) =>
    a.classList.toggle('active', a.dataset.route === route));
  document.querySelectorAll('.bottom-item[data-route]').forEach((a) =>
    a.classList.toggle('active', a.dataset.route === route));
  const page = $('#page');
  if (!page) return;
  // Transição sutil da página a cada navegação (respeita prefers-reduced-motion)
  page.classList.remove('page-in'); void page.offsetWidth; page.classList.add('page-in');
  page.innerHTML = '<div class="spinner"></div>';
  const fn = ROUTES[route] || ROUTES[allowed[0]];
  // Só escreve o erro se ainda estivermos na mesma rota (evita atropelar a tela nova)
  fn(page).then(() => {
    if (token !== routeToken) return;
    adicionarAjuda(page, route);
    // Endereço direto de um processo (botão "Abrir o processo" do relatório de
    // intimações, 10/12/2026): "#monitor?processo=123" abre o detalhe por cima da tela.
    const procLink = Number(hashParam('processo'));
    if (procLink > 0) processDetail(procLink, () => {}).catch((e) => toast(e.message || 'Processo não encontrado', 'error'));
  })
    .catch((err) => { if (token === routeToken) page.innerHTML = `<div class="empty">${esc(err.message)}</div>`; });
}

// ── Configurações → Financeiro: chave da conta Asaas (boleto/cartão) ──
async function asaasConfigSection(container) {
  const status = await api('/api/financial/asaas-config').catch(() => ({ configured: false, environment: 'sandbox' }));
  const box = el(`<div class="card" style="padding:20px;margin-bottom:20px">
    <h3 style="color:var(--navy);margin-bottom:6px">${svgIcon('banknote', 'ic-title')} Boleto e cartão (Asaas)</h3>
    <p class="sub" style="margin-bottom:12px">${status.configured ? svgIcon('check') + ' Configurado — ambiente: ' + (status.environment === 'production' ? 'Produção' : 'Sandbox (teste)') : 'Não configurado — cole a chave de API do Asaas para liberar boleto e cartão nas propostas.'}</p>
    <form id="asaas-form" class="form-grid">
      ${field('Chave de API (Asaas)', 'api_key', { type: 'password', value: '' })}
      ${field('Ambiente', 'environment', { value: status.environment, options: [{ v: 'sandbox', t: 'Sandbox (teste, sem dinheiro real)' }, { v: 'production', t: 'Produção' }] })}
      ${field('Token do webhook (defina o mesmo no painel do Asaas)', 'webhook_token', { type: 'password', value: '' })}
      <button type="submit" class="btn-primary">Salvar</button>
    </form>
  </div>`);
  box.querySelector('#asaas-form').onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    try {
      await api('/api/financial/asaas-config', { method: 'PUT', body: JSON.stringify(body) });
      toast('Configuração do Asaas salva');
    } catch (err) { toast(err.message, 'error'); }
  };
  container.appendChild(box);
}

// Badge de tempo do cronômetro de primeira resposta do lead. Enquanto
// aguardando (first_response_at null): tempo desde created_at, cor por
// faixa (verde ≤1h, âmbar 1h-4h, vermelho >4h). Depois de respondido:
// tempo que levou até a resposta, cor neutra — vira registro histórico,
// não mais um alerta. Sem setInterval: recalcula a cada load() do board.
function leadResponseBadge(createdAt, firstResponseAt) {
  const fmt = (ms) => {
    const min = Math.floor(ms / 60000);
    if (min < 60) return `${Math.max(min, 0)}min`;
    const h = Math.floor(min / 60);
    if (h < 24) return `${h}h`;
    return plural(Math.floor(h / 24), 'dia(s)');
  };
  if (firstResponseAt) {
    const ms = new Date(firstResponseAt) - new Date(createdAt);
    return `<span class="badge-tempo badge-tempo-neutro" title="Tempo até a 1ª resposta">Respondido em ${fmt(ms)}</span>`;
  }
  const ms = Date.now() - new Date(createdAt);
  const horas = ms / 3600000;
  const cor = horas <= 1 ? 'verde' : horas <= 4 ? 'ambar' : 'vermelho';
  return `<span class="badge-tempo badge-tempo-${cor}" title="Aguardando a 1ª resposta">Sem resposta há ${fmt(ms)}</span>`;
}

// Badge de urgência comercial sugerida pela IA (sub-projeto "Qualificação
// automática do lead pela IA"). Silêncio é o padrão: sem badge se baixa/
// nulo — só chama atenção quando é alto ou médio, igual o resto do
// sistema evita alarme constante.
function leadUrgencyBadge(aiUrgency) {
  if (aiUrgency === 'alta') return '<span class="badge-urgencia badge-urgencia-alta" title="Urgência sugerida pela IA">Urgente</span>';
  if (aiUrgency === 'media') return '<span class="badge-urgencia badge-urgencia-media" title="Urgência sugerida pela IA">Atenção</span>';
  return '';
}

// Sinaliza no card de "Documentação Pendente" que o CPF já foi preenchido
// (manualmente ou lido automaticamente do que o lead mandou no WhatsApp — ver
// fichaServico.ts, a ficha automática) — já dá pra gerar a proposta sem
// precisar perguntar os dados de novo.
function leadDadosProntoBadge(status, cpfCnpj) {
  if (status !== 'documentacao_pendente' || !cpfCnpj) return '';
  return '<span class="badge-tempo badge-tempo-verde" title="CPF já preenchido — dados prontos pra gerar a proposta">✓ Dados prontos</span>';
}

// ── Pages ──
const ROUTES = {
  async dashboard(page) {
    // Papel comercial só cuida de leads/propostas — nada de financeiro/processual.
    const isComercial = USER?.role === 'comercial';
    const allTabs = [
      ['cockpit', 'Cockpit'], ['comercial', 'Comercial'], ['monitoramento', 'Processos'],
      ['processual', 'Processual'], ['agenda', 'Agenda'], ['financeiro', 'Financeiro'],
      ['producao', 'Produção'], ['resultados', 'Resultados'], ['metas', 'Metas (OKR)'], ['produtividade', 'Produtividade'], ['parceria', 'Parceria (protocolados)'],
    ];
    const visibleTabs = isComercial ? allTabs.filter(([id]) => ['comercial', 'agenda', 'produtividade'].includes(id)) : allTabs;
    const startTab = isComercial ? 'comercial' : 'cockpit';
    page.innerHTML = `
      <div class="page-header"><div><h2>Dashboards</h2><p class="sub">Visão gerencial do escritório</p></div></div>
      <div id="dash-busca"></div>
      <div class="tabs" id="dash-tabs">
        ${visibleTabs.map(([id, label]) => `<button class="tab${id === startTab ? ' active' : ''}" data-tab="${id}">${label}</button>`).join('')}
      </div>
      <div id="dash-content"></div>`;
    const tabs = { cockpit: dashCockpit, comercial: dashComercial, monitoramento: dashMonitoramento, processual: dashProcessual, agenda: dashAgenda, financeiro: dashFinanceiro, producao: dashProducao, resultados: dashResultados, metas: (c) => dashOkr(c), produtividade: (c) => dashProdutividade(c), parceria: dashParceriaMensal };
    const show = async (name) => {
      document.querySelectorAll('#dash-tabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
      const c = await abrirAba($('#dash-content'), tabs[name]);
    };
    document.querySelectorAll('#dash-tabs .tab').forEach((t) => t.onclick = () => show(t.dataset.tab));
    // Pesquisar cliente e ver tudo dele (visaoCliente.js) — fora do papel comercial, que não vê financeiro.
    if (!isComercial && typeof montarBuscaCliente === 'function') montarBuscaCliente($('#dash-busca'));
    await show(startTab);
  },

  async clients(page) {
    page.innerHTML = `
      <div class="page-header"><div><h2>Clientes</h2><p class="sub">Cadastro de clientes</p></div>
        <button class="btn-gold" id="new-client">+ Novo cliente</button></div>
      <div class="tabs" id="cli-abas" style="margin-bottom:12px">
        <button class="tab active" data-tab="todos">Todos</button>
        <button class="tab" data-tab="incompletas">Fichas incompletas <span id="cli-inc-n" class="sub"></span></button>
      </div>
      <div id="cli-incompletas" hidden></div>
      <div id="cli-todos">
      <div class="toolbar">
        <input id="cli-search" placeholder="Buscar por nome, CPF/CNPJ ou e-mail…" />
        <select id="cli-status"><option value="">Todos status</option><option value="ativo">Ativo</option><option value="inativo">Inativo</option><option value="prospecto">Prospecto</option></select>
        <input type="date" id="cli-from" title="Cadastrados de" /><input type="date" id="cli-to" title="até" />
        <span class="spacer"></span>
        <button class="btn-ghost" id="cli-export">${svgIcon('docs')}Exportar CSV</button>
      </div>
      <div class="card"><div id="cli-table"></div></div>
      </div>`;
    // Aba "Fichas incompletas" (21/12/2026): o que falta e quem completa (tribunal ou cliente).
    const carregarIncompletas = async () => {
      const box = $('#cli-incompletas');
      box.innerHTML = '<div class="card"><div class="empty">Carregando…</div></div>';
      const r = await api('/api/clients/fichas-incompletas').catch(() => null);
      if (!r) { box.innerHTML = '<div class="card"><div class="empty">Não foi possível carregar agora.</div></div>'; return; }
      $('#cli-inc-n').textContent = `· ${r.incompletas.length}`;
      const chips = (l, cor) => l.map((x) => `<span style="display:inline-block;font-size:11.5px;padding:1px 8px;border-radius:10px;margin:2px 4px 2px 0;background:${cor[0]};color:${cor[1]}">${esc(x)}</span>`).join('');
      box.innerHTML = `
        <p class="sub" style="font-size:13px;margin:0 0 10px">${r.incompletas.length} de ${r.total_ativos} clientes ativos com dado faltando.
          <span style="background:#eef2f8;color:var(--navy);padding:1px 8px;border-radius:10px;font-size:11.5px">o tribunal completa</span> chega sozinho na próxima consulta;
          <span style="background:var(--border-soft);color:var(--text-soft);padding:1px 8px;border-radius:10px;font-size:11.5px">pedir</span> só o cliente ou a equipe sabe.
          ${r.processos_sem_cliente ? `<br><strong>${r.processos_sem_cliente}</strong> ${plural(r.processos_sem_cliente, 'processo(s) ativo(s)', { semNumero: true })} sem cliente ligado.` : ''}</p>
        ${r.incompletas.length ? `<div class="card"><div class="table-scroll"><table><thead><tr><th>Cliente</th><th>Processos ativos</th><th>Falta</th><th></th></tr></thead><tbody>
          ${r.incompletas.map((c) => `<tr>
            <td><strong>${esc(c.nome)}</strong> ${c.dativo ? '<span class="etiqueta escura">Dativo</span>' : ''}</td>
            <td>${c.processos_ativos || '—'}</td>
            <td>${chips(c.tribunalCompleta, ['#eef2f8', 'var(--navy)'])}${chips(c.pedirAoCliente, ['var(--border-soft)', 'var(--text-soft)'])}</td>
            <td style="white-space:nowrap"><button class="btn-sm" data-inc-edit="${c.id}">Completar</button></td></tr>`).join('')}
        </tbody></table></div></div>` : '<div class="card"><div class="empty">Todas as fichas ativas estão completas.</div></div>'}`;
      box.querySelectorAll('[data-inc-edit]').forEach((b) => b.onclick = () => clientForm(b.dataset.incEdit, carregarIncompletas));
    };
    $('#cli-abas').querySelectorAll('[data-tab]').forEach((t) => t.onclick = () => {
      $('#cli-abas').querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === t));
      const inc = t.dataset.tab === 'incompletas';
      $('#cli-incompletas').hidden = !inc; $('#cli-todos').hidden = inc;
      if (inc) carregarIncompletas();
    });
    api('/api/clients/fichas-incompletas').then((r) => { if (r) $('#cli-inc-n').textContent = `· ${r.incompletas.length}`; }).catch(() => {});
    let cliPage = 1;
    const load = async () => {
      const q = new URLSearchParams();
      q.set('limit', '20');
      q.set('page', String(cliPage));
      if ($('#cli-search').value) q.set('search', $('#cli-search').value);
      if ($('#cli-status').value) q.set('status', $('#cli-status').value);
      if ($('#cli-from').value) q.set('from', $('#cli-from').value);
      if ($('#cli-to').value) q.set('to', $('#cli-to').value);
      const r = await api('/api/clients?' + q);
      const pages = r.pages || 1;
      $('#cli-table').innerHTML = r.data.length ? `
        <table><thead><tr><th>Nome</th><th>Tipo</th><th>Contato</th><th>Status</th><th></th></tr></thead>
        <tbody>${r.data.map((c) => `<tr>
          <td><div class="cel-titulo"><strong>${esc(nomePessoa(c.name))}</strong><span class="etiquetas">${c.is_dative ? '<span class="etiqueta escura">Dativo</span>' : ''}${Number(c.movs_recentes) ? `<span class="etiqueta alerta" title="Movimentação recente no processo">${svgIcon('bell', 'ic-xs')}Movimentação</span>` : ''}${areaChipsHtml(c.areas)}</span></div>${c.cpf_cnpj ? `<small class="cel-sub">${esc(docFormatado(c.cpf_cnpj))}</small>` : ''}</td>
          <td>${c.tipo === 'PJ' ? 'Empresa' : 'Pessoa'}</td><td><span class="cel-contato">${c.phone ? esc(telefoneFormatado(c.phone)) + waBtn(c.phone) : esc(c.email || '—')}</span></td><td>${badge(c.status)}</td>
          <td style="white-space:nowrap"><button class="btn-sm" data-ficha="${c.id}">${svgIcon('clipboard')}Ficha</button> <button class="btn-sm" data-edit="${c.id}">Editar</button></td></tr>`).join('')}</tbody></table>
        <div class="list-foot"><span>${r.total} ${plural(r.total, 'cliente(s)', { semNumero: true })} · página ${r.page} de ${pages}</span>${pagerHtml(r.page, pages)}</div>`
        : '<div class="empty">Nenhum cliente encontrado</div>';
      document.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => clientForm(b.dataset.edit, load));
      document.querySelectorAll('[data-ficha]').forEach((b) => b.onclick = () => fichaCliente(b.dataset.ficha, load));
      document.querySelectorAll('#cli-table [data-page]').forEach((b) => b.onclick = () => {
        cliPage = Number(b.dataset.page); load(); $('#page').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    };
    const reload = () => { cliPage = 1; load(); };
    $('#new-client').onclick = () => clientForm(null, load);
    $('#cli-search').oninput = debounce(reload, 350);
    $('#cli-status').onchange = reload;
    $('#cli-from').onchange = reload; $('#cli-to').onchange = reload;
    $('#cli-export').onclick = async () => {
      const params = {};
      if ($('#cli-search').value) params.search = $('#cli-search').value;
      if ($('#cli-status').value) params.status = $('#cli-status').value;
      if ($('#cli-from').value) params.from = $('#cli-from').value;
      if ($('#cli-to').value) params.to = $('#cli-to').value;
      toast('Gerando CSV…');
      const rows = await fetchAllPages('/api/clients', params);
      downloadCsv('clientes.csv', [
        { label: 'Nome', key: 'name' }, { label: 'Tipo', key: 'tipo' }, { label: 'CPF/CNPJ', key: 'cpf_cnpj' },
        { label: 'E-mail', key: 'email' }, { label: 'Telefone', key: 'phone' }, { label: 'Status', key: 'status' },
      ], rows);
      toast(`${rows.length} ${plural(rows.length, 'cliente(s) exportado(s)', { semNumero: true })}`);
    };
    await load();
  },

  async leads(page) {
    page.innerHTML = `
      <div class="page-header"><div><h2>Leads</h2><p class="sub">Funil comercial</p></div>
        <button class="btn-gold" id="new-lead">+ Novo lead</button></div>
      <div class="kanban-wrap">
        <button type="button" class="kanban-nav kanban-nav-esq" title="Etapa anterior">${svgIcon('chevronLeft')}</button>
        <div id="board" class="kanban"></div>
        <button type="button" class="kanban-nav kanban-nav-dir" title="Próxima etapa">${svgIcon('chevronRight')}</button>
      </div>`;
    wireKanbanNav('board');
    const cols = { triagem: 'Novo Lead', atendimento_inicial: 'Primeiro Contato', reuniao: 'Atendimento Realizado', documentacao_pendente: 'Documentação Pendente', proposta: 'Proposta Enviada', proposta_em_analise: 'Negociação', proposta_recusada: 'Proposta Recusada', contrato_assinado: 'Contrato Assinado', perdida: 'Perdido' };
    const load = async () => {
      const b = await api('/api/leads/board');
      $('#board').innerHTML = Object.entries(cols).map(([k, label]) => `
        <div class="kanban-col" data-stage="${k}"><h4>${label}<span class="count">${(b[k] || []).length}</span></h4>
        ${(b[k] || []).map((l) => `<div class="kanban-card" draggable="true" data-lead="${l.id}" data-stage="${k}">
          <strong>${esc(l.name)}</strong><small>${[l.legal_area, l.source].filter(Boolean).map(rotulo).join(' · ')}</small>
          ${leadResponseBadge(l.created_at, l.first_response_at)}${leadUrgencyBadge(l.ai_urgency)}${leadDadosProntoBadge(l.status, l.cpf_cnpj)}</div>`).join('')}</div>`).join('');

      const moveLead = async (leadId, stage, from) => {
        if (!leadId || !stage || stage === from) return;
        // A coluna "Perdido" exige motivo da perda (o backend recusa sem
        // isso) — pergunta antes de mover, em vez de deixar o card cair na
        // coluna e o card voltar sozinho com um erro genérico.
        if (stage === 'perdida') { pedirMotivoPerda(leadId, load); return; }
        try { await api(`/api/leads/${leadId}/status`, { method: 'PATCH', body: JSON.stringify({ status: stage }) }); toast('Etapa do lead atualizada'); load(); }
        catch (e) { toast(e.message, 'error'); load(); }
      };
      $('#board').querySelectorAll('.kanban-card').forEach((c) => {
        c.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', JSON.stringify({ id: c.dataset.lead, from: c.dataset.stage })); c.style.opacity = '0.45'; });
        c.addEventListener('dragend', () => { c.style.opacity = ''; });
        c.onclick = () => leadDetail(c.dataset.lead, load);
      });
      $('#board').querySelectorAll('.kanban-col').forEach((col) => {
        col.addEventListener('dragover', (e) => { e.preventDefault(); col.style.outline = '2px dashed var(--gold)'; });
        col.addEventListener('dragleave', () => { col.style.outline = ''; });
        col.addEventListener('drop', (e) => {
          e.preventDefault(); col.style.outline = '';
          let d = {}; try { d = JSON.parse(e.dataTransfer.getData('text/plain')); } catch {}
          moveLead(d.id, col.dataset.stage, d.from);
        });
      });
    };
    $('#new-lead').onclick = () => leadForm(load);
    await load();
    // Chegando via link direto pra uma etapa específica (ex.: "#leads?stage=
    // proposta_em_analise", KPI "Propostas em análise" do Cockpit) — rola até
    // a coluna certa e pisca uma vez, em vez de deixar a pessoa procurar
    // manualmente entre as 9 colunas do funil.
    const etapaAlvo = hashParam('stage');
    if (etapaAlvo && cols[etapaAlvo]) {
      const colEl = $('#board').querySelector(`.kanban-col[data-stage="${etapaAlvo}"]`);
      if (colEl) {
        colEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        colEl.classList.add('kanban-col-highlight');
        setTimeout(() => colEl.classList.remove('kanban-col-highlight'), 3600);
      }
    }
  },

  async newsletter(page) {
    page.innerHTML = `
      <div class="page-header"><div><h2>Jornal da Semana</h2><p class="sub">Assinantes da newsletter do blog</p></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn-ghost" id="nl-export">${svgIcon('docs')}Exportar CSV</button>
          <button class="btn-gold" id="nl-copiar">${svgIcon('paperclip')}Copiar todos os WhatsApp</button>
        </div></div>
      <div class="toolbar"><input id="nl-busca" placeholder="Buscar por nome, e-mail ou telefone…" style="max-width:320px"></div>
      <div id="nl-count" style="font-size:12px;color:var(--text-muted);margin-bottom:6px"></div>
      <div class="card"><div id="nl-table"></div></div>`;
    let rows = [];
    const load = async () => {
      const r = await api('/api/leads?status=newsletter&limit=500').catch(() => ({ data: [] }));
      rows = r.data || [];
      render();
    };
    const render = () => {
      const q = ($('#nl-busca').value || '').toLowerCase().trim();
      const vis = q ? rows.filter((l) => [l.name, l.email, l.phone].some((v) => String(v || '').toLowerCase().includes(q))) : rows;
      $('#nl-count').textContent = `${vis.length} ${plural(vis.length, 'assinante(s)', { semNumero: true })}`;
      $('#nl-table').innerHTML = vis.length ? `
        <table><thead><tr><th>Nome</th><th>E-mail</th><th>WhatsApp</th><th>Assinou em</th><th></th></tr></thead>
        <tbody>${vis.map((l) => `<tr>
          <td>${esc(l.name)}</td><td>${esc(l.email || '—')}</td>
          <td>${l.phone ? esc(telefoneFormatado(l.phone)) : '—'}</td><td>${fmtDateTime(l.created_at)}</td>
          <td><button class="btn-icon btn-icon-sm" data-nl-apagar="${l.id}" title="Excluir">${svgIcon('trash', 'ic-xs')}</button></td></tr>`).join('')}</tbody></table>`
        : '<div class="empty">Nenhum assinante ainda.</div>';
      $('#nl-table').querySelectorAll('[data-nl-apagar]').forEach((b) => b.onclick = async () => {
        const l = rows.find((r2) => String(r2.id) === b.dataset.nlApagar);
        if (!(await uiConfirm(`Excluir "${l?.name}" da lista do Jornal da Semana?`))) return;
        try { await api('/api/leads/' + b.dataset.nlApagar, { method: 'DELETE' }); toast('Assinante removido'); await load(); }
        catch (e) { toast(e.message, 'error'); }
      });
    };
    $('#nl-busca').oninput = render;
    $('#nl-export').onclick = () => downloadCsv(`jornal-da-semana-${new Date().toISOString().slice(0, 10)}.csv`, [
      { label: 'Nome', get: (l) => l.name || '' },
      { label: 'E-mail', get: (l) => l.email || '' },
      { label: 'WhatsApp', get: (l) => l.phone || '' },
      { label: 'Assinou em', get: (l) => fmtDateTime(l.created_at) },
    ], rows);
    $('#nl-copiar').onclick = async () => {
      const nums = rows.map((l) => l.phone).filter(Boolean);
      if (!nums.length) { toast('Nenhum WhatsApp cadastrado ainda', 'error'); return; }
      try { await navigator.clipboard.writeText(nums.join('\n')); toast(`${nums.length} ${plural(nums.length, 'número(s) copiado(s)', { semNumero: true })}`); }
      catch { toast('Não consegui copiar — copie manualmente', 'error'); }
    };
    await load();
  },

  async propostas(page) {
    page.innerHTML = `
      <div class="page-header"><div><h2>Propostas</h2><p class="sub">Honorários e parcelas</p></div>
        <button class="btn-gold" id="new-prop">+ Nova proposta</button></div>
      <div class="toolbar">
        <select id="prop-status"><option value="">Todos status</option>
          <option value="rascunho">Rascunho</option><option value="enviada">Enviada</option>
          <option value="em_negociacao">Em negociação</option><option value="aceita">Aceita</option>
          <option value="recusada">Recusada</option><option value="expirada">Expirada</option></select>
        <span class="spacer"></span>
        <button class="btn-ghost" id="prop-export">${svgIcon('docs')}Exportar CSV</button>
      </div>
      <div class="card"><div id="prop-table"></div></div>`;
    let propPage = 1;
    const load = async () => {
      const q = new URLSearchParams();
      q.set('limit', '20'); q.set('page', String(propPage));
      if ($('#prop-status').value) q.set('status', $('#prop-status').value);
      const r = await api('/api/propostas?' + q);
      const pages = r.pages || 1;
      $('#prop-table').innerHTML = r.data.length ? `
        <table><thead><tr><th>Título</th><th>Cliente</th><th>Valor</th><th>Status</th><th>Validade</th><th></th></tr></thead>
        <tbody>${r.data.map((p) => `<tr>
          <td><strong>${esc(p.title)}</strong></td><td>${esc(p.client_name || '—')}</td>
          <td>${money(p.valor)}</td><td>${badge(p.status)}</td><td>${fmtDate(p.validade)}</td>
          <td style="white-space:nowrap"><button class="btn-sm" data-edit-prop="${p.id}">${svgIcon('edit')} Editar</button> <button class="btn-sm" data-prop="${p.id}">Abrir</button>${p.status !== 'aceita' ? ` <button class="btn-sm" data-del-prop="${p.id}" data-titulo="${esc(p.title)}" title="Excluir proposta criada errada" aria-label="Excluir proposta" style="color:var(--red,#c0392b)">${svgIcon('trash')}</button>` : ''}</td></tr>`).join('')}</tbody></table>
        <div class="list-foot"><span>${r.total} ${plural(r.total, 'proposta(s)', { semNumero: true })} · página ${r.page} de ${pages}</span>${pagerHtml(r.page, pages)}</div>`
        : '<div class="empty">Nenhuma proposta ainda</div>';
      document.querySelectorAll('[data-edit-prop]').forEach((b) => b.onclick = async () => {
        const prop = await api('/api/propostas/' + b.dataset.editProp);
        propostaForm(load, null, prop);
      });
      document.querySelectorAll('[data-prop]').forEach((b) => b.onclick = () => propostaDetail(b.dataset.prop, load));
      document.querySelectorAll('[data-del-prop]').forEach((b) => b.onclick = async () => {
        if (!confirm(`Excluir a proposta "${b.dataset.titulo}"?\n\nEla some da lista e o link enviado ao cliente deixa de funcionar. Não dá para desfazer.`)) return;
        try { await api('/api/propostas/' + b.dataset.delProp, { method: 'DELETE' }); toast('Proposta excluída'); load(); }
        catch (e) { toast(e.message, 'error'); }
      });
      document.querySelectorAll('#prop-table [data-page]').forEach((b) => b.onclick = () => {
        propPage = Number(b.dataset.page); load(); $('#page').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    };
    $('#new-prop').onclick = () => propostaForm(load);
    $('#prop-status').onchange = () => { propPage = 1; load(); };
    $('#prop-export').onclick = async () => {
      const params = {};
      if ($('#prop-status').value) params.status = $('#prop-status').value;
      toast('Gerando CSV…');
      const rows = await fetchAllPages('/api/propostas', params);
      downloadCsv('propostas.csv', [
        { label: 'Título', key: 'title' }, { label: 'Cliente', key: 'client_name' },
        { label: 'Valor', get: (r) => r.valor }, { label: 'Status', key: 'status' },
        { label: 'Validade', get: (r) => r.validade ? fmtDate(r.validade) : '' },
      ], rows);
      toast(`${rows.length} ${plural(rows.length, 'proposta(s) exportada(s)', { semNumero: true })}`);
    };
    await load();
  },

  async cases(page) {
    page.innerHTML = `
      <div class="page-header"><div><h2>Processos</h2><p class="sub">Casos e movimentações</p></div>
        <button class="btn-gold" id="new-case">+ Novo processo</button></div>
      <div class="toolbar">
        <input id="case-search" placeholder="Buscar por título ou número…" />
        <select id="case-status"><option value="">Todos status</option><option value="ativo">Ativo</option><option value="suspenso">Suspenso</option><option value="encerrado">Encerrado</option></select>
        <input type="date" id="case-from" title="Criados de" /><input type="date" id="case-to" title="até" />
        <span class="spacer"></span>
        <button class="btn-ghost" id="case-export">${svgIcon('docs')}Exportar CSV</button>
      </div>
      <div id="case-kpis" class="kpi-grid"></div>
      <p class="sub" style="margin:-14px 0 14px">Valor em causas abertas é o que está em disputa nos processos — não é receita nem previsão de honorários.</p>
      <div class="card"><div id="case-table"></div></div>`;
    let casePage = 1;
    const load = async () => {
      const q = new URLSearchParams();
      q.set('limit', '20'); q.set('page', String(casePage));
      if ($('#case-search').value) q.set('search', $('#case-search').value);
      if ($('#case-status').value) q.set('status', $('#case-status').value);
      if ($('#case-from').value) q.set('from', $('#case-from').value);
      if ($('#case-to').value) q.set('to', $('#case-to').value);
      const r = await api('/api/cases?' + q);
      const pages = r.pages || 1;
      $('#case-kpis').innerHTML =
        kpi('Processos (filtro atual)', r.total) +
        kpi('Valor em causas abertas', money(r.valor_causa_total), 'money');
      $('#case-table').innerHTML = r.data.length ? `
        <table><thead><tr><th>Processo</th><th>Cliente</th><th>Área</th><th>Fase</th><th>Valor da causa</th><th>Status</th><th></th></tr></thead>
        <tbody>${r.data.map((c) => `<tr>
          <td><strong>${esc(c.title)}</strong><br><small style="color:var(--text-muted)">${esc(c.case_number || 'Sem número')}</small></td>
          <td>${esc(c.client_name || '—')}</td><td>${rotulo(c.legal_area)}</td><td>${badge(c.phase)}</td>
          <td>${Number(c.valor_causa) ? money(c.valor_causa) : '<small style="color:var(--text-muted)">—</small>'}</td>
          <td>${badge(c.status)}</td>
          <td><button class="btn-sm" data-case="${c.id}">Abrir</button></td></tr>`).join('')}</tbody></table>
        <div class="list-foot"><span>${r.total} ${plural(r.total, 'processo(s)', { semNumero: true })} · página ${r.page} de ${pages}</span>${pagerHtml(r.page, pages)}</div>`
        : '<div class="empty">Nenhum processo ainda</div>';
      document.querySelectorAll('[data-case]').forEach((b) => b.onclick = () => caseDetail(b.dataset.case, load));
      document.querySelectorAll('#case-table [data-page]').forEach((b) => b.onclick = () => {
        casePage = Number(b.dataset.page); load(); $('#page').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    };
    const reload = () => { casePage = 1; load(); };
    $('#new-case').onclick = () => caseForm(load);
    $('#case-search').oninput = debounce(reload, 350);
    $('#case-status').onchange = reload;
    $('#case-from').onchange = reload; $('#case-to').onchange = reload;
    $('#case-export').onclick = async () => {
      const params = {};
      if ($('#case-search').value) params.search = $('#case-search').value;
      if ($('#case-status').value) params.status = $('#case-status').value;
      if ($('#case-from').value) params.from = $('#case-from').value;
      if ($('#case-to').value) params.to = $('#case-to').value;
      toast('Gerando CSV…');
      const rows = await fetchAllPages('/api/cases', params);
      downloadCsv('processos.csv', [
        { label: 'Título', key: 'title' }, { label: 'Número', key: 'case_number' }, { label: 'Cliente', key: 'client_name' },
        { label: 'Área', key: 'legal_area' }, { label: 'Fase', key: 'phase' }, { label: 'Valor da causa', key: 'valor_causa' }, { label: 'Status', key: 'status' },
      ], rows);
      toast(`${rows.length} ${plural(rows.length, 'processo(s) exportado(s)', { semNumero: true })}`);
    };
    await load();
  },

  async prazos(page) {
    page.innerHTML = `
      <div class="page-header"><div><h2>Prazos & Tarefas</h2><p class="sub">Contagem regressiva e prioridades</p></div>
        <div style="display:flex;gap:8px"><button class="btn-sm" id="prazos-export">Exportar CSV</button>
        <button class="btn-gold" id="new-deadline">+ Prazo</button>
        <button class="btn-gold" id="new-task">+ Tarefa</button></div></div>
      <div id="dd-card"></div>
      <div class="card" style="margin-bottom:20px"><div style="padding:14px 18px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Prazos processuais</strong></div><div id="dl-table"></div></div>
      <div class="card"><div style="padding:14px 18px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">${svgIcon('check', 'ic-t')}Tarefas</strong></div><div id="task-table"></div></div>`;
    $('#prazos-export').onclick = () => exportTableCSV(page, 'prazos-tarefas');

    const countdown = (days, label) => {
      if (label === 'vencido') return `<span class="badge vencido">vencido</span>`;
      const txt = days === 0 ? 'hoje' : days === 1 ? '1 dia' : `${days} dias`;
      return `<span class="badge ${label}">${txt}</span>`;
    };

    const loadDeadlines = async () => {
      const r = await api('/api/deadlines?status=pendente');
      $('#dl-table').innerHTML = r.data.length ? `
        <table><thead><tr><th>Prazo</th><th>Processo</th><th>Vencimento</th><th>Restam</th><th></th></tr></thead>
        <tbody>${r.data.map((d) => { const mv = d.movement_text || ''; return `<tr>
          <td><strong>${esc(d.description)}</strong>${mv ? `<br><small style="color:var(--text-muted);font-size:0.85em">${esc(mv.slice(0, 90))}${mv.length > 90 ? '…' : ''}</small>` : ''}</td>
          <td>${esc(d.client_name || d.case_number || '—')}</td>
          <td>${fmtDate(d.deadline_date)}</td><td>${countdown(d.days_remaining, d.status_label)}</td>
          <td nowrap>${mv ? `<button class="btn-sm" data-full-dl="${d.id}">Íntegra</button> ` : ''}<button class="btn-sm" data-done-dl="${d.id}">Cumprir</button></td></tr>`; }).join('')}</tbody></table>`
        : '<div class="empty">Nenhum prazo pendente</div>';
      document.querySelectorAll('[data-done-dl]').forEach((b) => b.onclick = async () => {
        try { await api(`/api/deadlines/${b.dataset.doneDl}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'cumprido' }) });
          toast('Prazo cumprido'); loadDeadlines(); } catch (e) { toast(e.message, 'error'); }
      });
      document.querySelectorAll('[data-full-dl]').forEach((b) => b.onclick = () => {
        const d = r.data.find((x) => x.id == b.dataset.fullDl);
        if (d) showMovementFull({ movement_full: d.movement_text, process_number: d.case_number });
      });
    };

    const loadTasks = async () => {
      const r = await api('/api/tasks');
      $('#task-table').innerHTML = r.data.length ? `
        <table><thead><tr><th>Tarefa</th><th>Prioridade</th><th>Vencimento</th><th>Restam</th><th>Status</th><th></th></tr></thead>
        <tbody>${r.data.map((t) => `<tr>
          <td><strong>${esc(t.title)}</strong></td><td>${badge(t.priority)}</td>
          <td>${fmtDate(t.due_date)}</td><td>${t.due_date ? countdown(t.days_remaining, t.status_label) : '—'}</td>
          <td>${t.status === 'aguardando_terceiro' ? `<span class="badge aguardando_terceiro">Aguardando ${esc(t.waiting_on || 'terceiro')}</span>` : badge(t.status)}</td>
          <td style="white-space:nowrap">${t.status !== 'concluida' ? `<button class="btn-sm" data-done-task="${t.id}">Concluir</button>` : ''}
            ${!['concluida', 'aguardando_terceiro'].includes(t.status) ? `<button class="btn-sm" data-wait-task="${t.id}">Aguardando terceiro</button>` : ''}
            ${t.status === 'aguardando_terceiro' ? `<button class="btn-sm" data-resume-task="${t.id}">Retomar</button>` : ''}</td></tr>`).join('')}</tbody></table>`
        : '<div class="empty">Nenhuma tarefa</div>';
      const setTaskStatus = async (id, body, msg) => {
        try { await api(`/api/tasks/${id}/status`, { method: 'PATCH', body: JSON.stringify(body) }); toast(msg); loadTasks(); }
        catch (e) { toast(e.message, 'error'); }
      };
      document.querySelectorAll('[data-wait-task]').forEach((b) => b.onclick = () => {
        const f = el(`<form class="form-grid">${field('Aguardando quem? (cliente, perito, cartório...)', 'waiting_on')}<button type="submit" class="btn-primary">Salvar</button></form>`);
        f.onsubmit = (e) => { e.preventDefault(); closeModal(); setTaskStatus(b.dataset.waitTask, { status: 'aguardando_terceiro', waiting_on: f.waiting_on.value }, 'Tarefa marcada como aguardando terceiro'); };
        openModal('Aguardando terceiro', f);
      });
      document.querySelectorAll('[data-resume-task]').forEach((b) => b.onclick = () => setTaskStatus(b.dataset.resumeTask, { status: 'pendente' }, 'Tarefa retomada'));
      document.querySelectorAll('[data-done-task]').forEach((b) => b.onclick = async () => {
        try { await api(`/api/tasks/${b.dataset.doneTask}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'concluida' }) });
          toast('Tarefa concluída'); loadTasks(); } catch (e) { toast(e.message, 'error'); }
      });
    };

    const loadDetected = async () => {
      const rows = await api('/api/prazos-detectados').catch(() => []);
      $('#dd-card').innerHTML = rows.length ? `
        <div class="card" style="margin-bottom:20px;border:1px solid var(--gold)">
          <div style="padding:14px 18px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center">
            <div><strong style="color:var(--gold)">${svgIcon('alert')} Prazos detectados no monitoramento (${rows.length})</strong>
            <p class="sub" style="margin:2px 0 0">Movimentações que podem iniciar prazo — confirme a data (o sistema não chuta).</p></div>
            ${rows.length > 3 ? `<button class="btn-gold btn-sm" id="dd-mutirao">Resolver em lote (mutirão)</button>` : ''}</div>
          <div class="dd-list">${rows.map((d) => { const full = d.movement_full || d.movement_text || ''; return `
            <div class="dd-item">
              <div class="dd-item-head">
                <strong class="dd-item-who">${d.client_name ? esc(d.client_name) : '<span style=\"color:var(--text-muted);font-weight:500\">a vincular</span>'}</strong>
                <span class="dd-item-meta">movimentação ${fmtDate(d.movement_date || d.start_date)}${d.process_number ? ` · processo ${esc(d.process_number)}` : ''}</span>
              </div>
              <p class="dd-item-text">${esc(full.slice(0, 110))}${full.length > 110 ? '…' : ''}</p>
              ${full.length > 110 ? `<button class="btn-sm" data-full-dd="${d.id}">${svgIcon('file')}Ver na íntegra</button>` : ''}
              ${d.ai_summary ? `<div class="dd-item-ai"><strong>${svgIcon('cap')} Estagiário IA:</strong><br>${esc(d.ai_summary.slice(0, 400))}${d.ai_summary.length > 400 ? '…' : ''}</div>` : ''}
              ${ddPrazoHtml(d)}
              <div class="dd-item-actions">
                <div class="dd-item-actions-ai">
                  ${d.ai_draft_id
                    ? `<button class="btn-sm" data-draft-dd="${d.ai_draft_id}">${svgIcon('edit')}Ver minuta</button><button class="btn-sm" data-gen-dd="${d.id}">${svgIcon('ia')} Refazer com IA</button>`
                    : `<button class="btn-gold btn-sm" data-gen-dd="${d.id}">${svgIcon('ia')} Gerar minuta (IA)</button>`}
                </div>
                <div class="dd-item-actions-main">
                  <button class="btn-gold btn-sm" data-conf-dd="${d.id}">Confirmar</button>
                  <button class="btn-sm" data-disc-dd="${d.id}">Descartar</button>
                </div>
              </div>
            </div>`; }).join('')}</div>
        </div>` : '';
      document.querySelectorAll('[data-conf-dd]').forEach((b) => b.onclick = () => {
        const d = rows.find((x) => x.id == b.dataset.confDd);
        confirmDeadlineForm(d, () => { loadDetected(); loadDeadlines(); });
      });
      document.querySelectorAll('[data-disc-dd]').forEach((b) => b.onclick = async () => {
        try { await api(`/api/prazos-detectados/${b.dataset.discDd}/descartar`, { method: 'POST', body: '{}' }); toast('Descartado'); loadDetected(); } catch (e) { toast(e.message, 'error'); }
      });
      document.querySelectorAll('[data-full-dd]').forEach((b) => b.onclick = () => {
        showMovementFull(rows.find((x) => x.id == b.dataset.fullDd));
      });
      document.querySelectorAll('[data-gen-dd]').forEach((b) => b.onclick = async () => {
        const orig = b.innerHTML; b.disabled = true; b.textContent = 'Gerando com IA...';
        try {
          const r = await api(`/api/prazos-detectados/${b.dataset.genDd}/minuta`, { method: 'POST', body: '{}' });
          toast('Minuta gerada pela IA');
          loadDetected();
          if (r.ai_draft_id) {
            const g = await api(`/api/ai/${r.ai_draft_id}`);
            openModal('Minuta da IA — revisar antes de protocolar', el(`<div>
              <div style="font-size:12px;color:var(--text-muted);margin-bottom:6px">${esc(g.title || '')}</div>
              <div style="font-size:13px;line-height:1.5;white-space:pre-wrap;word-break:break-word;max-height:60vh;overflow:auto;border:1px solid var(--border);border-radius:var(--radius);padding:12px;background:var(--surface)">${esc(g.result || '(vazio)')}</div>
            </div>`));
          }
        } catch (e) { toast(e.message, 'error'); b.disabled = false; b.innerHTML = orig; }
      });
      document.querySelectorAll('[data-draft-dd]').forEach((b) => b.onclick = async () => {
        try {
          const g = await api(`/api/ai/${b.dataset.draftDd}`);
          openModal('Minuta da IA — revisar antes de protocolar', el(`<div>
            <div style="font-size:12px;color:var(--text-muted);margin-bottom:6px">${esc(g.title || '')}</div>
            <div style="font-size:13px;line-height:1.5;white-space:pre-wrap;word-break:break-word;max-height:60vh;overflow:auto;border:1px solid var(--border);border-radius:var(--radius);padding:12px;background:var(--surface)">${esc(g.result || '(vazio)')}</div>
          </div>`));
        } catch (e) { toast(e.message, 'error'); }
      });
    };
    $('#new-deadline').onclick = () => deadlineForm(loadDeadlines);
    $('#new-task').onclick = () => taskForm(loadTasks);
    await loadDeadlines(); await loadTasks(); await loadDetected();
  },

  async agenda(page) {
    let cursor = new Date(); cursor.setDate(1);
    const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
    const DOW = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];

    page.innerHTML = `
      <div class="page-header"><div><h2>Agenda</h2><p class="sub">Eventos, prazos e tarefas</p></div>
        <div style="display:flex;gap:8px;align-items:center"><span id="google-area"></span>
        <button class="btn-gold" id="new-event">+ Evento / Reunião</button></div></div>
      <div class="cal-header">
        <button class="cal-nav" id="cal-prev">‹</button>
        <h3 id="cal-title"></h3>
        <button class="cal-nav" id="cal-next">›</button>
        <button class="btn-sm" id="cal-today">Hoje</button>
      </div>
      <div class="cal-grid" id="cal-dows">${DOW.map((d) => `<div class="cal-dow">${d}</div>`).join('')}</div>
      <div class="cal-grid" id="cal-body"></div>`;

    const render = async () => {
      const y = cursor.getFullYear(), m = cursor.getMonth();
      $('#cal-title').textContent = `${MESES[m]} ${y}`;
      const first = new Date(y, m, 1), last = new Date(y, m + 1, 0);
      const startGrid = new Date(first); startGrid.setDate(1 - first.getDay());
      const feed = await api(`/api/calendar/feed?start=${first.toISOString()}&end=${new Date(y, m + 1, 0, 23, 59).toISOString()}`);
      const byDay = {};
      feed.forEach((it) => { const k = new Date(it.datetime).toDateString(); (byDay[k] ??= []).push(it); });

      const today = new Date().toDateString();
      let html = '';
      for (let i = 0; i < 42; i++) {
        const d = new Date(startGrid); d.setDate(startGrid.getDate() + i);
        const other = d.getMonth() !== m ? 'other' : '';
        const isToday = d.toDateString() === today ? 'today' : '';
        const items = byDay[d.toDateString()] || [];
        const chips = items.slice(0, 4).map((it) => {
          const cls = (it.status_label === 'vencido' || it.status_label === 'urgente') ? it.status_label : it.type;
          const hora = ['reuniao','audiencia','compromisso'].includes(it.type) ? new Date(it.datetime).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}) + ' ' : '';
          const safe = (it.title || '').replace(/"/g, '&quot;');
          return `<div class="cal-chip ${cls}" data-id="${it.id}" data-type="${it.type}" title="${safe}">${hora}${esc(it.title)}</div>`;
        }).join('');
        const more = items.length > 4 ? `<div class="cal-chip" style="color:var(--text-muted)">+${items.length - 4}</div>` : '';
        const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        html += `<div class="cal-day ${other} ${isToday}" data-date="${ds}" title="Clique para lançar um compromisso"><span class="num">${d.getDate()}</span>${chips}${more}</div>`;
      }
      const calBody = $('#cal-body');
      if (!calBody) return; // trocou de tela durante o carregamento do feed
      calBody.innerHTML = html;
      calBody.querySelectorAll('.cal-day').forEach((cell) => {
        cell.onclick = (ev) => {
          const chip = ev.target.closest('.cal-chip');
          if (chip && chip.dataset.id) {
            const it = feed.find((x) => String(x.id) === chip.dataset.id && x.type === chip.dataset.type);
            if (it) eventDetail(it, render);
            return;
          }
          if (chip) return; // chip "+N" (mais), ignora
          eventForm(render, cell.dataset.date);
        };
      });
    };

    const renderGoogle = async () => {
      let st = { connected: false };
      try { st = await api('/api/calendar/google/status'); } catch {}
      const area = $('#google-area');
      if (!area) return; // trocou de tela durante o carregamento
      const reconectar = async () => {
        try { const { url } = await api('/api/calendar/google/auth-url'); window.location.href = url; }
        catch (e) { toast(e.message, 'error'); }
      };
      if (st.connected && st.saudavel === false) {
        area.innerHTML = `<small style="color:var(--red);font-weight:600">${svgIcon('alert')} A conexão com o Google expirou — a agenda não está sincronizando</small>
          <button class="btn-gold btn-sm" id="g-reconnect">Reconectar Google</button>`;
        $('#g-reconnect').onclick = reconectar;
      } else if (st.connected) {
        area.innerHTML = `<small style="color:var(--green)">${st.google_email || 'Google conectado'}</small>
          <button class="btn-sm" id="g-sync">Sincronizar</button>
          <button class="btn-sm" id="g-reconnect" title="Use se a agenda parar de atualizar">Reconectar</button>`;
        $('#g-reconnect').onclick = reconectar;
        $('#g-sync').onclick = async () => {
          try { const r = await api('/api/calendar/google/sync', { method: 'POST' });
            toast(`Sincronizado (${r.fromGoogle?.created || 0} novos)`); render(); } catch (e) { toast(e.message, 'error'); }
        };
      } else {
        area.innerHTML = `<button class="btn-sm" id="g-connect">Conectar Google Agenda</button>`;
        $('#g-connect').onclick = async () => {
          try { const { url } = await api('/api/calendar/google/auth-url'); window.location.href = url; }
          catch (e) { toast(e.message === 'Integração Google não configurada no servidor' ? 'Google ainda não configurado no servidor' : e.message, 'error'); }
        };
      }
    };

    $('#cal-prev').onclick = () => { cursor.setMonth(cursor.getMonth() - 1); render(); };
    $('#cal-next').onclick = () => { cursor.setMonth(cursor.getMonth() + 1); render(); };
    $('#cal-today').onclick = () => { cursor = new Date(); cursor.setDate(1); render(); };
    $('#new-event').onclick = () => eventForm(render);
    await render();
    await renderGoogle();
  },

  async financeiro(page) {
    page.innerHTML = `
      <div class="page-header"><div><h2>Financeiro</h2><p class="sub">Todas as frentes num só lugar: clientes, parcerias, dativas e correspondente</p></div><div id="fin-action" class="tab-action-slot"></div></div>
      <div class="tabs" id="fin-tabs">
        <button class="tab active" data-tab="geral">Visão geral</button>
        <button class="tab" data-tab="receitas">A Receber</button>
        <button class="tab" data-tab="pagar">Contas a Pagar</button>
        <button class="tab" data-tab="repasses">Repasses</button>
        <button class="tab" data-tab="acordos">Acordos</button>
        <button class="tab" data-tab="inadimplencia">Inadimplência</button>
        <button class="tab" data-tab="fluxo">Fluxo de Caixa</button>
        <button class="tab" data-tab="impostos">Impostos (reforma)</button>
        <button class="tab" data-tab="extrato">Extrato Consolidado</button>
        <button class="tab" data-tab="fatura">Fatura do Cartão</button>
        <button class="tab" data-tab="auditoria">Auditoria</button>
      </div>
      <div id="fin-content"></div>`;
    const tabs = { geral: finVisaoGeral, acordos: finAcordos, receitas: finReceitas, pagar: finContasPagar, repasses: finRepasses, inadimplencia: finInadimplencia, fluxo: finFluxoCaixa, impostos: (el) => window.finImpostos(el), extrato: finExtratoConsolidado, fatura: finFaturaCartao, auditoria: finAuditoria };
    const show = async (name) => {
      document.querySelectorAll('#fin-tabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
      const c = await abrirAba($('#fin-content'), tabs[name]);
      if (c.isConnected) moveTabAction(c, $('#fin-action'));
    };
    document.querySelectorAll('#fin-tabs .tab').forEach((t) => t.onclick = () => show(t.dataset.tab));
    // Abre direto na sub-aba pedida via "#financeiro?tab=inadimplencia" (ex.:
    // vindo do KPI "Inadimplência" do Cockpit) — sem isso, todo atalho de
    // fora sempre caía na Visão geral, sem filtro nenhum aplicado.
    const tabPedida = hashParam('tab');
    await show(tabs[tabPedida] ? tabPedida : 'geral');
  },

  async config(page) {
    page.innerHTML = `
      <div class="page-header"><div><h2>Configurações</h2><p class="sub">Usuários e conta</p></div>
        <button class="btn-gold" id="new-user">+ Novo usuário</button></div>
      <div class="card" style="margin-bottom:20px"><div id="users-table"></div></div>

      <div class="card" style="padding:20px;margin-bottom:20px">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
          <div><h3 style="color:var(--navy);margin-bottom:2px">${svgIcon('chat','ic-title')}Conexão do WhatsApp</h3>
            <p class="sub" style="margin:0">Escaneie o QR code pra conectar a instância — sem ela, a fila de envio usa o link wa.me (1 clique manual) em vez de mandar sozinha</p></div>
        </div>
        <div id="wa-conexao-status" style="margin-top:14px"><div class="spinner"></div></div>
      </div>

      <div class="card" style="padding:20px;margin-bottom:20px">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
          <div><h3 style="color:var(--navy);margin-bottom:2px">${svgIcon('shield','ic-title')}Proteção de dados (LGPD)</h3>
            <p class="sub" style="margin:0">Tokens do Google e backups cifrados · dados sem finalidade são expurgados</p></div>
          <button class="btn-sm" id="sec-reload">Atualizar</button>
        </div>
        <div id="sec-status" style="margin-top:14px"><div class="spinner"></div></div>
      </div>

      <div class="card" style="padding:20px;margin-bottom:20px">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
          <div><h3 style="color:var(--navy);margin-bottom:2px">${svgIcon('shield','ic-title')}Log de acesso a dados pessoais (LGPD)</h3>
            <p class="sub" style="margin:0">Quem abriu a ficha de qual cliente/processo, e quando — grava sozinho a cada acesso</p></div>
          <button class="btn-sm" id="acl-reload">Atualizar</button>
        </div>
        <div id="acl-status" style="margin-top:14px"><div class="spinner"></div></div>
      </div>

      <div class="card" style="padding:20px;margin-bottom:20px">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
          <div><h3 style="color:var(--navy);margin-bottom:2px">${svgIcon('clock','ic-title')}Saúde das rotinas automáticas</h3>
            <p class="sub" style="margin:0">Prazos, backup, financeiro e sincronizações — descubra a falha antes de sentir o sintoma</p></div>
          <button class="btn-sm" id="job-reload">Atualizar</button>
        </div>
        <div id="job-health" style="margin-top:14px"><div class="spinner"></div></div>
      </div>

      <div class="card" style="padding:20px;margin-bottom:20px">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
          <div><h3 style="color:var(--navy);margin-bottom:2px">${svgIcon('file','ic-title')}Biblioteca de modelos de peça (IA)</h3>
            <p class="sub" style="margin:0">Atualiza sozinha pela ponte do Obsidian (computador do escritório). O botão fica para importar à mão, se precisar.</p></div>
          <button class="btn-gold btn-sm" id="pm-importar">Importar do Obsidian…</button>
        </div>
        <div id="pm-resumo" style="margin-top:14px"><div class="spinner"></div></div>
        <input type="file" id="pm-folder-picker" webkitdirectory multiple hidden>
        <div id="pm-progresso" style="margin-top:12px"></div>
      </div>

      <div class="card" style="padding:20px;margin-bottom:20px">
        <h3 style="color:var(--navy);margin-bottom:12px">Minha conta</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button class="btn-sm" id="change-pwd">Trocar minha senha</button>
          <button class="btn-sm" id="tfa-btn">…</button>
          <span id="tfa-status" style="font-size:12.5px;color:var(--text-muted)"></span>
        </div>
      </div>

      <div class="card" style="padding:20px;margin-bottom:20px" id="passkey-card">
        <h3 style="color:var(--navy);margin-bottom:2px">Entrar com Face ID</h3>
        <p class="sub" style="margin:0 0 12px">Cadastre este aparelho para entrar sem digitar e-mail e senha. <strong>O aparelho fica ligado à conta em que você está agora</strong> (${esc(USER?.name || '')} — ${esc(USER?.email || '')}): entre com a SUA conta antes de cadastrar. Funciona no Safari e no CRM instalado na Tela de Início.</p>
        <div id="passkey-unsupported" class="empty hidden">Este navegador não suporta login por Face ID/biometria (ou o CRM ainda não foi instalado na Tela de Início).</div>
        <div id="passkey-body">
          <button class="btn-sm" id="passkey-register-btn">+ Cadastrar este aparelho</button>
          <div id="passkey-list" style="margin-top:12px"></div>
        </div>
      </div>

      <div class="card" style="padding:20px;margin-bottom:20px">
        <h3 style="color:var(--navy);margin-bottom:6px">Aparência</h3>
        <p class="sub" style="margin-bottom:14px">Escolha o visual do sistema. A preferência fica salva neste aparelho.</p>
        <div class="theme-grid" id="theme-grid"></div>
        <label class="agree" style="display:flex;align-items:center;gap:9px;margin-top:16px;font-size:13.5px;cursor:pointer">
          <input type="checkbox" id="sb-collapse-opt" /> Iniciar com a barra lateral recolhida (mais espaço)
        </label>
      </div>
      <div class="card" style="padding:20px;margin-bottom:20px">
        <h3 style="color:var(--navy);margin-bottom:6px">Escritório — Pix e contato</h3>
        <p class="sub" style="margin-bottom:12px">Usados no portal do cliente (pagar com Pix e falar com o escritório).</p>
        <div class="form-row"><label>Chave Pix<input id="os-pix-key" placeholder="e-mail, CPF/CNPJ, telefone ou aleatória" /></label>
        <label>Nome do beneficiário<input id="os-pix-nome" placeholder="ex.: Leticia Barros Advocacia" /></label></div>
        <div class="form-row" style="margin-top:10px"><label>Cidade<input id="os-pix-cidade" placeholder="ex.: Vitória" /></label>
        <label>WhatsApp do escritório<input id="os-whats" placeholder="ex.: 5527999998888 (só números, com DDI)" /></label></div>
        <p class="sub" style="margin-top:10px">Multa, juros e correção de parcela vencida seguem a cláusula de atraso do contrato de cada cliente.</p>
        <div class="form-row" style="margin-top:10px"><label>Meta de faturamento mensal (R$)<input id="os-meta" type="number" step="100" placeholder="ex.: 20000" /></label>
        <label>Link de avaliação no Google<input id="os-review" placeholder="https://g.page/r/..." /></label></div>
        <div class="form-row" style="margin-top:10px"><label>WhatsApp que recebe o resumo matinal (às 08h)<input id="os-briefing-whats" placeholder="ex.: 5527999998888 — separe por vírgula para mais de um número" /></label></div>
        <p class="sub" style="margin-top:6px;font-size:12px">Com o link preenchido, ao concluir um caso o cliente recebe (na fila do WhatsApp) o agradecimento com o convite para avaliar o escritório.</p>
        <p class="sub" style="margin-top:6px;font-size:12px">Multa/juros atualizam o valor das parcelas vencidas no portal e no Pix. A meta aparece na Visão Geral do Financeiro e no resumo matinal, com aumento automático de 10% a cada mês em que for batida.</p>
        <p class="sub" style="margin-top:2px;font-size:12px">O WhatsApp pessoal recebe, todo dia às 08h, o mesmo resumo do e-mail (agenda, clima, meta, pulso do escritório) organizado por seções — separado do WhatsApp do escritório usado no portal do cliente.</p>
        <button class="btn-gold btn-sm" id="os-save" style="margin-top:12px">Salvar</button>
      </div>
      <div class="card" style="padding:20px;margin-bottom:20px">
        <h3 style="color:var(--navy);margin-bottom:2px">${svgIcon('scale')} Ligação com os tribunais</h3>
        <p class="sub" style="margin:0 0 12px">O CRM consulta direto no sistema do tribunal, com o seu login, as <strong>intimações pendentes</strong> e as <strong>movimentações</strong> dos processos (4x por dia). Só lê: <strong>nunca abre a intimação</strong>, então não dá ciência nem começa prazo. O login é testado uma vez antes de salvar e fica guardado criptografado. Se o tribunal recusar a senha, o CRM para de tentar e avisa (alguns sistemas bloqueiam a senha depois de erros).</p>
        <div id="mni-panel"><div class="spinner"></div></div>
      </div>
      <div class="card" style="padding:20px;margin-bottom:20px">
        <h3 style="color:var(--navy);margin-bottom:2px">Claude</h3>
        <p class="sub" style="margin:0 0 12px">Liga o Claude ao CRM: o Claude reconhece o caso pelo número do processo ou pelo nome do cliente, traz os prazos e as movimentações e <strong>registra no CRM o que você produz</strong> (protocolo, prazo cumprido, tarefas, peças e documentos). Ele age em seu nome, com as suas permissões. Excluir, mexer no financeiro e enviar mensagem a cliente só acontecem depois do seu "sim" na conversa.</p>
        <div id="claude-panel"><div class="spinner"></div></div>
      </div>
      <div class="card" style="padding:20px;margin-bottom:20px">
        <h3 style="color:var(--navy);margin-bottom:2px">${svgIcon('mail')} Monitoramento processual por e-mail (plano B)</h3>
        <p class="sub" style="margin:0 0 12px">Além do monitoramento normal (DJEN, de hora em hora), o CRM pode conferir 2x por dia se alguma movimentação chegou por e-mail de tribunal/PJe — útil quando o DJEN não pega. <strong>Experimental:</strong> os critérios de "isso parece e-mail de tribunal" são uma heurística e vão precisar de ajuste com o tempo. Conecte a conta de e-mail que RECEBE notificação de tribunal (a sua ou uma dedicada — a escolha é sua).</p>
        <div id="court-email-panel"><div class="spinner"></div></div>
      </div>
      <div class="card" style="padding:20px;margin-bottom:20px">
        <h3 style="color:var(--navy);margin-bottom:6px">Automações</h3>
        <p class="sub" style="margin-bottom:12px">Regras que rodam sozinhas. Ligue ou desligue conforme o fluxo do escritório.</p>
        <div id="automation-list"><div class="spinner"></div></div>
      </div>
      <div class="card" style="padding:20px">
        <h3 style="color:var(--navy);margin-bottom:6px">Backup do sistema</h3>
        <p class="sub" style="margin-bottom:12px">Cópia diária do banco enviada ao MEGA automaticamente às 02h.</p>
        <button class="btn-gold btn-sm" id="run-backup">Fazer backup agora</button>
        <div id="backup-list" style="margin-top:14px"></div>
      </div>`;

    // ── Seletor de aparência (6 temas) ──
    const renderThemes = () => {
      const cur = currentTheme();
      $('#theme-grid').innerHTML = THEME_META.map((t) => `
        <button type="button" class="theme-card ${t.id === cur ? 'sel' : ''}" data-theme="${t.id}">
          <span class="theme-prev" style="background:${t.bg}">
            <span class="theme-sb" style="background:${t.sb}"></span>
            <span class="theme-dot"></span>
          </span>
          <span class="theme-name">${t.label}</span>
          <span class="theme-desc">${t.desc}</span>
        </button>`).join('');
      document.querySelectorAll('#theme-grid .theme-card').forEach((b) => b.onclick = () => {
        applyTheme(b.dataset.theme); renderThemes(); toast('Aparência aplicada');
      });
    };
    renderThemes();
    const sbOpt = $('#sb-collapse-opt');
    sbOpt.checked = localStorage.getItem('crm_sidebar') === '1';
    sbOpt.onchange = () => setSidebarCollapsed(sbOpt.checked);

    // ── Escritório (Pix e contato do portal do cliente) ──
    (async () => {
      try {
        const os = await api('/api/office-settings');
        $('#os-pix-key').value = os.pix_key || ''; $('#os-pix-nome').value = os.pix_nome || '';
        $('#os-pix-cidade').value = os.pix_cidade || ''; $('#os-whats').value = os.whatsapp || '';
        $('#os-meta').value = os.meta_faturamento_mes || '';
        $('#os-review').value = os.google_review_url || '';
        $('#os-briefing-whats').value = os.briefing_whatsapp || '';
      } catch {}
    })();
    $('#os-save').onclick = async () => {
      try {
        await api('/api/office-settings', { method: 'PATCH', body: JSON.stringify({
          pix_key: $('#os-pix-key').value, pix_nome: $('#os-pix-nome').value,
          pix_cidade: $('#os-pix-cidade').value, whatsapp: $('#os-whats').value,
          meta_faturamento_mes: $('#os-meta').value, google_review_url: $('#os-review').value,
          briefing_whatsapp: $('#os-briefing-whats').value }) });
        // A meta do mês tem uma 2ª fonte (monthly_goals, com aumento de 10%
        // automático ao bater o mês) que só sincroniza com office_settings
        // quando passa por aqui — sem isto, editar a meta nesta tela não
        // atualizava o número que a Visão Geral do Financeiro e o briefing
        // matinal realmente usam (achado da pesquisa de 22/09/2026).
        const metaVal = Number($('#os-meta').value);
        if (metaVal > 0) await api('/api/goals/current', { method: 'PUT', body: JSON.stringify({ target: metaVal }) }).catch(() => {});
        toast('Configurações do escritório salvas');
      } catch (e) { toast(e.message, 'error'); }
    };

    const loadAutomations = async () => {
      try {
        const rules = await api('/api/automation/rules');
        $('#automation-list').innerHTML = rules.map((r) => `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:14px;padding:12px 0;border-bottom:1px solid var(--border-soft)">
            <div><strong>${esc(r.name)}</strong> ${r.enabled ? '<span class="badge ativo">ligada</span>' : '<span class="badge inativo">desligada</span>'}
              <br><small style="color:var(--text-muted)">${esc(r.description || '')}</small></div>
            <button class="btn-sm" data-rule="${r.key}" data-on="${r.enabled ? 1 : 0}" style="flex-shrink:0">${r.enabled ? 'Desligar' : 'Ligar'}</button>
          </div>`).join('');
        document.querySelectorAll('[data-rule]').forEach((b) => b.onclick = async () => {
          const turnOn = b.dataset.on !== '1';
          try {
            await api(`/api/automation/rules/${b.dataset.rule}`, { method: 'PATCH', body: JSON.stringify({ enabled: turnOn }) });
            toast(turnOn ? 'Automação ligada' : 'Automação desligada');
            loadAutomations();
          } catch (e) { toast(e.message, 'error'); }
        });
      } catch (e) { $('#automation-list').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
    };
    const loadBackups = async () => {
      try {
        const r = await api('/api/backup');
        $('#backup-list').innerHTML = r.total ? `
          <table><thead><tr><th>Arquivo</th><th>Tamanho</th></tr></thead>
          <tbody>${r.backups.map((b) => `<tr><td>${esc(b.name)}</td><td>${b.sizeKB} KB</td></tr>`).join('')}</tbody></table>`
          : '<div class="empty">Nenhum backup ainda. Clique em "Fazer backup agora" ou aguarde as 02h.</div>';
      } catch (e) { $('#backup-list').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
    };
    const load = async () => {
      const users = await api('/api/users');
      $('#users-table').innerHTML = `
        <table><thead><tr><th>Nome</th><th>E-mail</th><th>Papel</th><th>Detalhe</th><th>Status</th><th></th></tr></thead>
        <tbody>${users.map((u) => `<tr>
          <td><strong>${esc(u.name)}</strong></td><td>${u.email}</td><td>${badge(u.role)}</td>
          <td>${u.role === 'parceiro' ? (u.commission_percent || '?') + '% repasse' : u.role === 'cliente' ? (u.client_name || '—') : '—'}</td>
          <td>${u.active ? '<span class="badge ativo">ativo</span>' : '<span class="badge inativo">inativo</span>'}</td>
          <td style="white-space:nowrap">
            <button class="btn-sm" data-reset="${u.id}" data-name="${esc(u.name)}">Gerar nova senha</button>
            ${u.role !== 'admin' ? `<button class="btn-sm" data-toggle="${u.id}" data-active="${u.active}">${u.active ? 'Desativar' : 'Ativar'}</button>` : ''}
          </td>
        </tr>`).join('')}</tbody></table>`;
      document.querySelectorAll('[data-toggle]').forEach((b) => b.onclick = async () => {
        await api('/api/users/' + b.dataset.toggle, { method: 'PUT', body: JSON.stringify({ active: b.dataset.active !== '1' }) });
        toast('Usuário atualizado'); load();
      });
      document.querySelectorAll('[data-reset]').forEach((b) => b.onclick = async () => {
        if (!await uiConfirm(`Gerar uma nova senha para ${b.dataset.name}? A senha atual deixará de funcionar.`)) return;
        try {
          const r = await api('/api/users/' + b.dataset.reset + '/reset-password', { method: 'POST', body: '{}' });
          openModal('Nova senha gerada', el(`<div>
            <p class="sub">Repasse esta senha temporária para <strong>${esc(b.dataset.name)}</strong>. Recomende a troca no primeiro acesso.</p>
            <div style="font-size:22px;font-weight:700;letter-spacing:1px;text-align:center;padding:14px;border:1px dashed var(--border);border-radius:var(--radius);background:var(--surface);margin-top:8px">${esc(r.password || '')}</div>
          </div>`));
        } catch (e) { toast(e.message, 'error'); }
      });
    };
    $('#new-user').onclick = () => userForm(load);
    $('#change-pwd').onclick = () => changePasswordForm();

    // ── 2FA (verificação em duas etapas) ──
    const tfaRefresh = async () => {
      const st = await api('/api/me/2fa').catch(() => ({ enabled: false }));
      $('#tfa-btn').textContent = st.enabled ? 'Desativar verificação em 2 etapas' : 'Ativar verificação em 2 etapas';
      $('#tfa-status').innerHTML = st.enabled
        ? '<span style="color:var(--green);font-weight:600">✓ 2FA ativo</span> — o login pede o código do aplicativo'
        : 'Proteja seu login com o Google Authenticator (ou similar)';
      $('#tfa-btn').onclick = st.enabled ? tfaDisable : tfaSetup;
    };
    const tfaSetup = async () => {
      try {
        const s = await api('/api/me/2fa/setup', { method: 'POST', body: '{}' });
        const form = el(`<form class="form-grid" style="max-width:360px">
          <p style="font-size:13px;color:var(--text-muted)">1. Abra o <strong>Google Authenticator</strong> (ou Authy/Microsoft Authenticator) e escaneie o QR abaixo.<br>2. Digite o código de 6 dígitos para confirmar.</p>
          <div style="text-align:center"><img src="${s.qr}" alt="QR do 2FA" style="border:1px solid var(--border);border-radius:8px" /></div>
          <p style="font-size:11.5px;color:var(--text-muted);text-align:center">Sem câmera? Cadastre manualmente a chave:<br><code style="user-select:all">${s.secret}</code></p>
          <input type="text" name="code" inputmode="numeric" maxlength="6" placeholder="000000" style="font-size:22px;letter-spacing:7px;text-align:center" required />
          <button type="submit" class="btn-primary">Confirmar e ativar</button>
        </form>`);
        form.onsubmit = async (ev) => {
          ev.preventDefault();
          try {
            await api('/api/me/2fa/enable', { method: 'POST', body: JSON.stringify({ code: form.querySelector('[name=code]').value }) });
            closeModal(); toast('2FA ativado — o próximo login pedirá o código'); tfaRefresh();
          } catch (e2) { toast(e2.message, 'error'); }
        };
        openModal('Ativar verificação em 2 etapas', form);
      } catch (e2) { toast(e2.message, 'error'); }
    };
    const tfaDisable = () => {
      const form = el(`<form class="form-grid" style="max-width:320px">
        <p style="font-size:13px;color:var(--text-muted)">Para desativar, confirme com um código atual do aplicativo autenticador.</p>
        <input type="text" name="code" inputmode="numeric" maxlength="6" placeholder="000000" style="font-size:22px;letter-spacing:7px;text-align:center" required />
        <button type="submit" class="btn-primary" style="background:var(--red,#c0392b);border-color:var(--red,#c0392b)">Desativar 2FA</button>
      </form>`);
      form.onsubmit = async (ev) => {
        ev.preventDefault();
        try {
          await api('/api/me/2fa/disable', { method: 'POST', body: JSON.stringify({ code: form.querySelector('[name=code]').value }) });
          closeModal(); toast('2FA desativado'); tfaRefresh();
        } catch (e2) { toast(e2.message, 'error'); }
      };
      openModal('Desativar verificação em 2 etapas', form);
    };
    tfaRefresh();

    // ── Passkey (Face ID no iPhone) — gerenciar aparelhos cadastrados ──
    const pkRefresh = async () => {
      const box = $('#passkey-list'); if (!box) return;
      try {
        const list = await api('/api/auth/passkey');
        box.innerHTML = list.length ? list.map((p) => `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border-soft)">
            <div><strong>${esc(p.device_name || 'Aparelho sem nome')}</strong><br>
              <small style="color:var(--text-muted)">cadastrado em ${fmtDate(p.created_at)}${p.last_used_at ? ' · último uso em ' + fmtDate(p.last_used_at) : ' · nunca usado'}</small></div>
            <button class="btn-sm" data-pk-del="${p.id}">Remover</button>
          </div>`).join('') : '<div class="empty">Nenhum aparelho cadastrado ainda.</div>';
        document.querySelectorAll('[data-pk-del]').forEach((b) => b.onclick = async () => {
          if (!await uiConfirm('Remover este aparelho? Ele deixará de entrar com Face ID — o e-mail/senha continua funcionando normalmente.')) return;
          try { await api('/api/auth/passkey/' + b.dataset.pkDel, { method: 'DELETE' }); toast('Aparelho removido'); pkRefresh(); }
          catch (e) { toast(e.message, 'error'); }
        });
      } catch (e) { box.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
    };
    const pkRegister = async () => {
      try {
        const { options, regToken } = await api('/api/auth/passkey/register/options', { method: 'POST', body: '{}' });
        const response = await window.SimpleWebAuthnBrowser.startRegistration({ optionsJSON: options });
        const deviceName = await uiPrompt('Dê um nome para este aparelho (ex.: iPhone da Letícia):', navigator.platform || '');
        if (deviceName === null) return; // cancelou o nome — não cadastra sem confirmar
        await api('/api/auth/passkey/register/verify', { method: 'POST', body: JSON.stringify({ regToken, response, deviceName }) });
        toast('Aparelho cadastrado! Já pode entrar com Face ID na tela de login.');
        pkRefresh();
      } catch (e) {
        if (e && e.name === 'NotAllowedError') return; // cancelou o Face ID no próprio aparelho
        toast(e.message || 'Não foi possível cadastrar este aparelho', 'error');
      }
    };
    if (webauthnSupported()) {
      $('#passkey-register-btn').onclick = pkRegister;
      pkRefresh();
    } else {
      $('#passkey-body').classList.add('hidden');
      $('#passkey-unsupported').classList.remove('hidden');
    }

    // ── Conexão do WhatsApp — movida de dentro do módulo WhatsApp (era uma
    // aba própria "Conexão") pra cá: pedido explícito de deixar a barra do
    // WhatsApp só com Contatos + Conversas (uso do dia a dia), e conexão é
    // configuração de conta, não atendimento. ──
    let waConexaoTimer = null;
    const renderWaConexao = (s) => {
      const box = $('#wa-conexao-status'); if (!box) return;
      box.innerHTML = `
        ${s.connected ? `
          <div style="display:flex;align-items:center;gap:10px"><span class="badge pago">conectado</span><strong style="color:var(--navy-deep)">${esc(s.me || '')}</strong></div>
          <p class="sub" style="margin-top:10px">A fila é enviada automaticamente com pausa de segurança (1 mensagem a cada 1–2 min, máx. 30/dia). Hoje: <strong>${s.sentToday || 0}/30</strong>.</p>
          <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
            <button class="btn-sm" id="wac-auto">${s.autoSend ? 'Pausar envio automático' : 'Ligar envio automático'}</button>
            <button class="btn-ghost btn-sm" id="wac-off" style="color:var(--red)">Desconectar (apaga a sessão)</button>
          </div>`
        : s.qr ? `
          <strong style="color:var(--navy-deep)">Escaneie para conectar</strong>
          <p class="sub" style="margin:8px 0 14px">No celular: WhatsApp → Configurações → <strong>Aparelhos conectados</strong> → Conectar aparelho. Vale para qualquer número (principal ou chip dedicado).</p>
          <div style="text-align:center"><img src="${s.qr}" alt="QR Code" style="width:220px;max-width:100%;border:1px solid var(--border);border-radius:8px"></div>
          <p class="sub" style="margin-top:10px;text-align:center">O código renova sozinho — aguarde nesta tela após escanear.</p>`
        : `
          <strong style="color:var(--navy-deep)">Instância desconectada</strong>
          <p class="sub" style="margin:8px 0 14px">Conecte seu WhatsApp por QR code para: enviar a fila automaticamente, receber e responder conversas aqui no CRM. <strong>Atenção:</strong> conexão não-oficial (protocolo do WhatsApp Web) — use com moderação; um chip dedicado é o mais seguro.</p>
          <button class="btn-gold" id="wac-on">${s.connecting ? 'Gerando QR…' : 'Conectar (gerar QR code)'}</button>
          ${s.lastError ? `<p class="sub" style="color:var(--red);margin-top:8px">${esc(s.lastError)}</p>` : ''}`}`;
      const on = box.querySelector('#wac-on');
      if (on) on.onclick = async () => { on.disabled = true; on.textContent = 'Gerando QR…'; await api('/api/whatsapp-instance/connect', { method: 'POST', body: '{}' }).catch(() => {}); };
      const off = box.querySelector('#wac-off');
      if (off) off.onclick = async () => {
        if (!(await uiConfirm('Desconectar a instância? Será preciso escanear o QR de novo.'))) return;
        await api('/api/whatsapp-instance/disconnect', { method: 'POST', body: '{}' }).catch(() => {});
      };
      const auto = box.querySelector('#wac-auto');
      if (auto) auto.onclick = async () => { await api('/api/whatsapp-instance/auto', { method: 'POST', body: JSON.stringify({ on: !s.autoSend }) }).catch(() => {}); };
    };
    const loadWaConexao = async () => {
      const s = await api('/api/whatsapp-instance/status').catch(() => ({ connected: false }));
      renderWaConexao(s);
      let lastShape = s.connected ? 'connected' : s.qr ? 'qr' : 'off';
      if (waConexaoTimer) clearInterval(waConexaoTimer);
      // Para sozinho quando ela sai de Configurações — sem isso, o polling
      // ficaria rodando pra sempre em segundo plano (o container some do
      // DOM ao navegar, mas o setInterval não sabe disso sozinho).
      waConexaoTimer = setInterval(async () => {
        if (!document.body.contains($('#wa-conexao-status'))) { clearInterval(waConexaoTimer); waConexaoTimer = null; return; }
        const s2 = await api('/api/whatsapp-instance/status').catch(() => null);
        if (!s2) return;
        const shape = s2.connected ? 'connected' : s2.qr ? 'qr' : 'off';
        if (shape === 'qr' && lastShape === 'qr') {
          const img = $('#wa-conexao-status img[alt="QR Code"]');
          if (img && s2.qr && img.src !== s2.qr) img.src = s2.qr;
        } else {
          renderWaConexao(s2);
        }
        lastShape = shape;
      }, 3000);
    };
    loadWaConexao();

    // ── Proteção de dados (LGPD): prova verificável, sem precisar de DevTools ──
    const loadSeguranca = async () => {
      const box = $('#sec-status'); if (!box) return;
      try {
        const s = await api('/api/security/status');
        const pill = (ok, txt) => `<span style="display:inline-block;font-size:11.5px;font-weight:600;padding:3px 10px;border-radius:12px;background:${ok ? 'var(--green,#1e8e5a)' : 'var(--red,#c0392b)'};color:#fff">${txt}</span>`;
        const linha = (rot, val, ok) => `<div class="mini-row" style="padding:7px 0"><span>${rot}</span>${pill(ok, val)}</div>`;
        box.innerHTML = `
          <div style="margin-bottom:10px">${s.protegido
            ? pill(true, '✓ PROTEGIDO')
            : pill(false, svgIcon('alert') + ' AÇÃO NECESSÁRIA')}</div>
          ${linha('Chave de cifragem', s.chave.origem, s.chave.configurada)}
          ${linha('Tokens do Google/WhatsApp em texto puro', `${s.tokens_oauth.em_claro} em claro · ${s.tokens_oauth.cifrados} cifrados`, s.tokens_oauth.ok)}
          ${linha('Backup enviado ao MEGA', s.backup.sera_cifrado ? 'cifrado' : 'EM CLARO', s.backup.sera_cifrado)}
          ${(s.alertas || []).map((a) => `<div style="margin-top:10px;font-size:12.5px;background:var(--amber-bg);padding:8px 10px;border-radius:4px">${esc(a)}</div>`).join('')}
          <div style="margin-top:12px;display:flex;gap:6px;flex-wrap:wrap">
            <button class="btn-sm" id="lgpd-preview">${svgIcon('broom')} Ver o que o expurgo apagaria</button>
          </div>
          <div id="lgpd-box" style="margin-top:10px"></div>`;

        $('#lgpd-preview').onclick = async () => {
          const b = $('#lgpd-box'); b.innerHTML = '<div class="spinner"></div>';
          try {
            const r = await api('/api/retention/preview'); // SIMULA — não apaga nada
            b.innerHTML = `
              <div class="sub" style="font-size:12px;margin-bottom:6px">Simulação — <strong>nada foi apagado</strong>. Nunca toca em processo, procuração, contrato, documento ou financeiro.</div>
              <table class="tbl" style="width:100%"><thead><tr><th>O quê</th><th>Ação</th><th style="text-align:right">Linhas</th></tr></thead>
              <tbody>${r.itens.map((i) => `<tr title="${esc(i.porque)}">
                <td>${esc(i.tabela)}<br><small style="color:var(--text-muted)">${esc(i.criterio)}</small></td>
                <td>${i.acao === 'anonimizado' ? svgIcon('shield') + ' anonimiza' : svgIcon('trash') + ' apaga'}</td>
                <td style="text-align:right"><strong>${i.linhas}</strong></td></tr>`).join('')}</tbody></table>
              <div class="sub" style="font-size:12px;margin-top:6px">Total: <strong>${r.total}</strong> ${plural(r.total, 'linha(s)', { semNumero: true })}. Roda sozinho todo dia 1º, às 4h.</div>`;
          } catch (e) { b.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
        };
      } catch (e) {
        box.innerHTML = `<div class="empty">${esc(e.message || 'Erro ao ler o estado de segurança')}</div>`;
      }
    };
    $('#sec-reload').onclick = loadSeguranca;
    loadSeguranca();

    // ── Log de acesso LGPD: quem abriu a ficha de qual cliente/processo ──────
    // A tabela já era gravada desde a migration 059, mas não existia tela
    // nenhuma pra consultar (achado da pesquisa de 22/09/2026) — só dava pra
    // ver rodando SQL direto no banco.
    const ACL_ACAO_PT = { ficha_cliente: 'Abriu ficha de cliente', ficha_processo: 'Abriu ficha de processo' };
    const loadAcessos = async () => {
      const box = $('#acl-status'); if (!box) return;
      try {
        const stats = await api('/api/access-logs/stats');
        const porUsuario = (stats.por_usuario || []).map((u) => `<div class="mini-row" style="padding:5px 0"><span>${esc(u.user_name || '—')}</span><strong>${u.qtd}</strong></div>`).join('');
        box.innerHTML = `
          <div class="kpi-grid" style="margin-bottom:12px">
            ${kpi('Registros no total', stats.total_registros || 0)}${kpi('Acessos hoje', stats.acessos_hoje || 0)}
          </div>
          ${porUsuario ? `<div style="margin-bottom:12px"><strong style="font-size:12.5px;color:var(--navy)">Por pessoa</strong>${porUsuario}</div>` : ''}
          <div class="toolbar" style="margin-bottom:0">
            <input id="acl-busca-cliente" placeholder="Filtrar por nome do cliente…" style="max-width:260px">
            <button class="btn-sm" id="acl-buscar">Filtrar</button>
          </div>
          <div id="acl-table" style="margin-top:10px"></div>`;

        const loadTable = async (clienteNome) => {
          const params = { limit: '30' };
          if (clienteNome) params.client_name = clienteNome;
          const r = await api('/api/access-logs?' + new URLSearchParams(params));
          const rows = r.data || [];
          $('#acl-table').innerHTML = rows.length ? `
            <table><thead><tr><th>Data/hora</th><th>Quem acessou</th><th>O quê</th><th>IP</th></tr></thead>
            <tbody>${rows.map((a) => `<tr>
              <td><small>${fmtDateTime(a.created_at)}</small></td>
              <td>${esc(a.user_name || '—')}</td>
              <td>${badge(ACL_ACAO_PT[a.action] || a.action)} ${a.client_name ? esc(a.client_name) : (a.case_title ? esc(a.case_title) : '')}</td>
              <td><small style="color:var(--text-muted)">${esc(a.ip || '—')}</small></td></tr>`).join('')}</tbody></table>
            <div style="padding:10px 4px;color:var(--text-muted);font-size:12.5px">${r.total} ${plural(r.total, 'registro(s)', { semNumero: true })}${r.total > rows.length ? ' · mostrando os ' + rows.length + ' mais recentes' : ''}</div>`
            : '<div class="empty">Nenhum acesso registrado ainda.</div>';
        };
        $('#acl-buscar').onclick = () => loadTable($('#acl-busca-cliente').value);
        $('#acl-busca-cliente').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); loadTable($('#acl-busca-cliente').value); } };
        await loadTable('');
      } catch (e) {
        box.innerHTML = `<div class="empty">${esc(e.message || 'Erro ao carregar o log de acesso')}</div>`;
      }
    };
    $('#acl-reload').onclick = loadAcessos;
    loadAcessos();

    // ── Biblioteca de modelos de peça — reimportar do Obsidian ───────────────
    const loadResumoPecas = async () => {
      const box = $('#pm-resumo'); if (!box) return;
      try {
        const [r, ponte] = await Promise.all([api('/api/peca-modelos/resumo'), api('/api/cerebro/ponte').catch(() => null)]);
        const porArea = (r.por_area || []).map((a) => `${a.area || 'sem área'} (${a.n})`).join(' · ');
        box.innerHTML = `<div class="kpi-grid" style="margin-bottom:6px">
            ${kpi('Modelos na biblioteca', r.total || 0)}${kpi('Última atualização', r.ultima_atualizacao ? fmtDate(r.ultima_atualizacao) : '—')}
          </div>
          ${porArea ? `<small style="color:var(--text-muted)">${esc(porArea)}</small>` : ''}
          ${ponte ? `<div id="pm-ponte" style="margin-top:8px;font-size:13px">${textoPonteObsidian(ponte)}</div>` : ''}`;
      } catch (e) { box.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
    };
    loadResumoPecas();
    $('#pm-importar').onclick = () => $('#pm-folder-picker').click();
    $('#pm-folder-picker').onchange = async (e) => {
      const files = Array.from(e.target.files || []);
      const btn = $('#pm-importar');
      const log = $('#pm-progresso');
      if (!files.length) return;
      btn.disabled = true; btn.textContent = 'Importando…';
      log.innerHTML = '<div class="sub" style="margin-bottom:6px">Lendo a pasta selecionada — cada ficha é enviada e processada uma de cada vez (extrai o texto do .docx e calcula o índice de significado pra IA achar o modelo certo depois).</div><div id="pm-log"></div>';
      const linhas = [];
      const pintar = () => { $('#pm-log').innerHTML = linhas.join(''); $('#pm-log').scrollTop = $('#pm-log').scrollHeight; };
      try {
        const resultado = await importarFichasObsidian(files, (p) => {
          const icone = p.status === 'ok' ? '✔' : p.status === 'ok-sem-docx' ? svgIcon('alert') : p.status === 'falha' ? '✗' : '…';
          const cor = p.status === 'falha' ? 'var(--red)' : p.status === 'ok-sem-docx' ? 'var(--amber,#a67626)' : 'var(--text-muted)';
          linhas[p.atual - 1] = `<div style="font-size:12px;color:${cor}">${icone} (${p.atual}/${p.total}) ${esc(p.titulo)}${p.erro ? ' — ' + esc(p.erro) : ''}</div>`;
          pintar();
        });
        toast(`Importação concluída: ${resultado.ok} de ${resultado.total} fichas${resultado.falhas ? `, ${resultado.falhas} ${plural(resultado.falhas, 'falha(s)', { semNumero: true })}` : ''}`);
        await loadResumoPecas();
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        btn.disabled = false; btn.textContent = 'Importar do Obsidian…';
        $('#pm-folder-picker').value = '';
      }
    };

    // ── Saúde das rotinas automáticas ────────────────────────────────────────
    const loadJobs = async () => {
      const box = $('#job-health'); if (!box) return;
      try {
        const j = await api('/api/job-health');
        if (!j.total) { box.innerHTML = '<div class="empty">Nenhuma rotina executou ainda. Após o próximo ciclo, o histórico aparece aqui.</div>'; return; }
        box.innerHTML = `
          <div style="margin-bottom:10px;font-size:13px">${j.saudavel
            ? '<span style="color:var(--green,#1e8e5a);font-weight:600">✓ Todas as rotinas rodaram sem erro</span>'
            : `<span style="color:var(--red,#c0392b);font-weight:600">${svgIcon('alert')} ${j.com_erro} ${plural(j.com_erro, 'rotina(s)', { semNumero: true })} com erro</span>`}</div>
          <table class="tbl" style="width:100%"><thead><tr><th>Rotina</th><th>Última</th><th>Estado</th><th style="text-align:right">Falhas 24h</th></tr></thead>
          <tbody>${j.rotinas.map((r) => `<tr>
            <td>${esc(r.job)}${r.status === 'erro' && r.message ? `<br><small style="color:var(--red,#c0392b)">${esc(String(r.message).slice(0, 90))}</small>` : ''}</td>
            <td><small>${fmtDate(r.ran_at)}</small></td>
            <td>${r.status === 'ok' ? '<span style="color:var(--green,#1e8e5a)">✓ ok</span>' : '<span style="color:var(--red,#c0392b)">✗ erro</span>'}</td>
            <td style="text-align:right">${Number(r.falhas_24h) ? `<strong style="color:var(--red,#c0392b)">${r.falhas_24h}</strong>` : '0'}</td></tr>`).join('')}</tbody></table>`;
      } catch (e) {
        box.innerHTML = `<div class="empty">${esc(e.message || 'Erro ao ler a saúde das rotinas')}</div>`;
      }
    };
    $('#job-reload').onclick = loadJobs;
    loadJobs();
    $('#run-backup').onclick = async () => {
      const btn = $('#run-backup'); btn.disabled = true; btn.textContent = 'Fazendo backup…';
      try {
        const r = await api('/api/backup/run', { method: 'POST', body: '{}' });
        if (r.ok) { toast(`Backup enviado: ${r.file} (${r.sizeKB} KB)`); loadBackups(); }
        else toast(r.message || 'Backup não realizado', 'error');
      } catch (e) { toast(e.message, 'error'); }
      finally { btn.disabled = false; btn.textContent = 'Fazer backup agora'; }
    };
    await load();
    await loadAutomations();
    await loadBackups();
    await loadMniPanel();
    await loadClaudePanel();
    await loadCourtEmailPanel();
    await asaasConfigSection(page);
  },

  async repasses(page) {
    const r = await api('/api/me/repasses');
    page.innerHTML = `
      <div class="page-header"><div><h2>Meus Repasses</h2><p class="sub">Repasse por processo</p></div></div>
      <div class="kpi-grid">
        ${kpi('Repasse previsto', money(r.total_previsto), 'money')}
        ${kpi('Repasse realizado', money(r.total_realizado), 'money')}
      </div>
      <div class="card"><div>${r.processos.length ? `
        <div class="table-scroll"><table><thead><tr><th>Processo</th><th>Cliente</th><th>%</th><th>Recebido</th><th>Repasse realizado</th><th>Repasse previsto</th></tr></thead>
        <tbody>${r.processos.map((p) => `<tr>
          <td><strong>${esc(p.title)}</strong></td><td>${esc(p.client_name || '—')}</td><td>${p.commission_percent}%</td>
          <td>${money(p.recebido_caso)}</td><td>${money(p.repasse_realizado)}</td><td>${money(p.repasse_previsto)}</td></tr>`).join('')}</tbody></table></div>`
        : '<div class="empty">Você ainda não tem processos com repasse definido</div>'}</div></div>`;
  },

  async portal(page) {
    const [me, cases, contact] = await Promise.all([
      api('/api/portal/me'), api('/api/portal/cases'), api('/api/portal/contact').catch(() => ({ whatsapp: '' })),
    ]);
    const wa = (contact.whatsapp || '').replace(/\D/g, '');
    page.innerHTML = `
      <div class="page-header"><div><h2>Olá, ${esc((me.name || '').split(' ')[0])}</h2><p class="sub">Acompanhe seus processos e pagamentos</p></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn-sm" id="portal-agendar">Agendar reunião</button>
          ${wa ? `<a class="btn-gold" href="https://wa.me/${wa}" target="_blank" rel="noopener" style="text-decoration:none">Falar com o escritório</a>` : ''}</div></div>
      <div class="kpi-grid">
        ${kpi('Processos ativos', me.resumo.processos_ativos)}
        ${kpi('Valores a pagar', money(me.resumo.a_pagar), 'money')}
        ${kpi('Em atraso', money(me.resumo.vencido), 'money')}
      </div>
      <div id="portal-assinar"></div>
      <div id="portal-checklist"></div>
      <div class="card" style="margin-top:16px"><div style="padding:14px 18px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Minhas parcelas</strong></div><div id="portal-parc"><div class="spinner"></div></div></div>
      <div id="portal-cases"></div>
      <div class="card" style="margin-top:16px"><div style="padding:14px 18px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Meus documentos</strong></div><div id="portal-docs"><div class="spinner"></div></div></div>
      <div class="card" style="margin-top:16px"><div style="padding:14px 18px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Atualizações</strong></div><div id="portal-tl"><div class="spinner"></div></div></div>
      <div class="card" style="margin-top:16px"><div style="padding:14px 18px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Mensagens com o escritório</strong></div>
        <div id="portal-msgs" style="padding:12px 18px;max-height:320px;overflow:auto"><div class="spinner"></div></div>
        <form id="portal-msg-form" style="display:flex;gap:8px;padding:0 18px 16px">
          <textarea name="body" rows="2" maxlength="2000" placeholder="Escreva sua mensagem…" style="flex:1" aria-label="Mensagem para o escritório"></textarea>
          <button class="btn-gold" type="submit" style="width:auto;align-self:flex-end">Enviar</button>
        </form></div>
      <div class="card" style="margin-top:16px"><div style="padding:14px 18px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Meus dados de contato</strong></div>
        <form id="portal-dados-form" style="padding:14px 18px;display:grid;gap:10px;max-width:480px">
          <label>E-mail<input type="email" name="email" value="${esc(me.email || '')}"></label>
          <label>Telefone<input type="text" name="phone" value="${esc(me.phone || '')}"></label>
          <label>Endereço<input type="text" name="address" value="${esc(me.address || '')}"></label>
          <button class="btn-gold" type="submit" style="width:auto;justify-self:start">Salvar</button>
        </form>
      </div>`;
    $('#portal-dados-form').onsubmit = async (ev) => {
      ev.preventDefault();
      const btn = ev.target.querySelector('button[type=submit]'); btn.disabled = true;
      const fd = new FormData(ev.target);
      try {
        await api('/api/portal/me', { method: 'PUT', body: JSON.stringify({
          email: fd.get('email') || null, phone: fd.get('phone') || null, address: fd.get('address') || null,
        }) });
        toast('Dados atualizados!');
      } catch (e) { toast(e.message, 'error'); }
      finally { btn.disabled = false; }
    };
    $('#portal-cases').innerHTML = cases.length ? cases.map((c) => `
      <div class="card" style="padding:18px;margin-bottom:14px">
        <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:baseline">
          <strong style="font-size:15.5px;color:var(--navy-deep)">${esc(c.title)}</strong>
          <small style="color:var(--text-muted)">${c.case_number ? 'Processo ' + esc(c.case_number) : 'Em preparação'}</small>
        </div>
        ${stepperHtml(c)}
        ${c.client_message ? `<div class="client-msg">${esc(c.client_message)}</div>` : ''}
        <div style="margin-top:12px"><button class="btn-sm" data-pcase="${c.id}">Ver detalhes</button></div>
      </div>`).join('') : '<div class="empty">Nenhum processo no momento</div>';
    document.querySelectorAll('[data-pcase]').forEach((b) => b.onclick = () => portalCaseDetail(b.dataset.pcase));
    portalHub();
    api('/api/portal/financial').then((parcelas) => {
      if (!parcelas.length) { $('#portal-parc').innerHTML = '<div class="empty" style="padding:16px">Nenhuma parcela registrada</div>'; return; }
      const statusBadge = (i) => i.status === 'pago' ? '<span class="badge pago">paga</span>'
        : i.status === 'em_processamento' ? '<span class="badge" style="background:var(--amber-bg);color:var(--amber)">em processamento</span>'
        : i.status === 'cancelado' ? '<span class="badge cancelado">cancelada</span>'
        : Number(i.vencida) ? '<span class="badge vencido">vencida</span>' : '<span class="badge" style="background:#e8f5e9;color:#2e7d32">pendente</span>';
      $('#portal-parc').innerHTML = `<div style="padding:8px 12px">` + parcelas.map((i) => `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 6px;border-bottom:1px solid var(--border)">
          <div><strong style="font-size:14px">${i.numero ? i.numero + 'ª parcela' : 'Parcela'}${i.proposta ? ` <small style="color:var(--text-muted);font-weight:400">· ${esc(i.proposta)}</small>` : ''}</strong>
            <div style="font-size:12px;color:var(--text-muted)">vence ${fmtDate(i.due_date)}</div></div>
          <div style="display:flex;align-items:center;gap:8px"><strong style="font-size:15px;color:var(--navy-deep)">${money(i.valor)}</strong>${statusBadge(i)}</div>
        </div>`).join('') + `</div>`;
    }).catch(() => { $('#portal-parc').innerHTML = '<div class="empty" style="padding:16px">—</div>'; });
    api('/api/portal/documents').then((docs) => {
      $('#portal-docs').innerHTML = docs.length ? docs.map((d) => `
        <div class="mini-row"><span>${esc(d.name)}${d.case_title ? `<br><small style="color:var(--text-muted)">${esc(d.case_title)}</small>` : ''}</span>
        <a class="btn-sm" href="${esc(d.file_url)}" target="_blank" rel="noopener" style="text-decoration:none">Baixar</a></div>`).join('')
        : '<div class="empty" style="padding:16px">Nenhum documento liberado ainda</div>';
    }).catch(() => { $('#portal-docs').innerHTML = '<div class="empty" style="padding:16px">—</div>'; });
    api('/api/portal/timeline').then((tl) => {
      $('#portal-tl').innerHTML = tl.length ? tl.map((e) => `<div class="notif-item"><strong>${esc(e.description)}</strong><div style="margin-top:4px"><small>${e.case_number ? 'Proc. ' + esc(e.case_number) + ' · ' : ''}${fmtDate(e.created_at)}</small></div></div>`).join('') : '<div class="empty">Sem atualizações ainda</div>';
    }).catch(() => { $('#portal-tl').innerHTML = '<div class="empty">—</div>'; });
  },

  async portalFinanceiro(page) {
    const load = async () => {
      const items = await api('/api/portal/financial');
      const totalPagar = items.filter((i) => ['pendente', 'vencido', 'em_processamento'].includes(i.status)).reduce((s, i) => s + Number(i.valor), 0);
      page.innerHTML = `
        <div class="page-header"><div><h2>Valores a Pagar</h2><p class="sub">Suas parcelas — pague com Pix e avise com um clique</p></div></div>
        <div class="kpi-grid">${kpi('Total a pagar', money(totalPagar), 'money')}</div>
        <div id="pf-list"></div>`;
      $('#pf-list').innerHTML = items.length ? items.map((i) => `
        <div class="card" style="padding:16px;margin-bottom:12px">
          <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center">
            <div><strong>${i.numero ? i.numero + 'ª parcela' : 'Parcela'}</strong>${i.proposta ? ` <small style="color:var(--text-muted)">· ${esc(i.proposta)}</small>` : ''}
              <div style="font-size:13px;color:var(--text-muted)">vence ${fmtDate(i.due_date)} ${Number(i.vencida) ? '<span class="badge vencido">vencida</span>' : ''}</div></div>
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
              ${i.valor_atualizado && Number(i.valor_atualizado) > Number(i.valor)
                ? `<span style="text-align:right"><small style="color:var(--text-muted);text-decoration:line-through">${money(i.valor)}</small><br><strong style="font-size:17px;color:var(--red)">${money(i.valor_atualizado)}</strong><br><small style="color:var(--text-muted)">com multa e juros</small></span>`
                : `<strong style="font-size:17px;color:var(--navy-deep)">${money(i.valor)}</strong>`}
              ${i.status === 'pago' ? '<span class="badge pago">paga</span>'
                : i.status === 'em_processamento' ? '<span class="badge" style="background:var(--amber-bg);color:var(--amber)">em processamento</span>'
                : i.status === 'cancelado' ? '<span class="badge cancelado">cancelada</span>'
                : `<button class="btn-gold btn-sm" data-pix="${i.id}">Pagar com Pix</button>`}
            </div>
          </div>
          ${i.status === 'em_processamento' ? '<div style="font-size:12px;color:var(--text-muted);margin-top:8px">Você avisou que pagou — o escritório vai conferir e confirmar. Obrigado!</div>' : ''}
          <div id="pix-${i.id}"></div>
        </div>`).join('') : '<div class="empty">Nenhuma parcela registrada</div>';
      $('#pf-list').querySelectorAll('[data-pix]').forEach((b) => b.onclick = async () => {
        const id = b.dataset.pix; const box = $(`#pix-${id}`);
        if (box.innerHTML) { box.innerHTML = ''; return; }
        box.innerHTML = '<div class="spinner"></div>';
        try {
          const r = await api('/api/portal/pix/' + id);
          box.innerHTML = `<div class="pix-box">
            <div style="font-size:13.5px"><strong>Como pagar:</strong> abra o aplicativo do seu banco, escolha <strong>Pix</strong> e aponte a câmera para o código abaixo — ou copie e cole o código.</div>
            <img src="${r.qr}" alt="QR Code Pix">
            ${r.beneficiario ? `<div style="text-align:center;font-size:12.5px;color:var(--text-muted)">Beneficiário: <strong>${esc(r.beneficiario)}</strong> · ${money(r.valor)}</div>` : ''}
            ${r.atualizada ? `<div style="text-align:center;font-size:12px;color:var(--red);margin-top:4px">Valor atualizado com multa e juros (${r.dias_atraso} dia${r.dias_atraso > 1 ? 's' : ''} de atraso) — original ${money(r.valor_original)}</div>` : ''}
            <div class="pix-copy"><input readonly value="${esc(r.payload)}" id="pixv-${id}"><button class="btn-sm" type="button" data-copy-pix="${id}">Copiar</button></div>
            <div style="text-align:center;margin-top:14px">
              <button class="btn-primary" type="button" data-paguei="${id}" style="width:auto">Já paguei ✓</button>
              <div style="font-size:12px;color:var(--text-muted);margin-top:6px">Depois de pagar, clique acima — o escritório vai conferir e confirmar.</div>
            </div></div>`;
          box.querySelector('[data-copy-pix]').onclick = () => {
            const inp = $(`#pixv-${id}`); inp.select();
            try { navigator.clipboard.writeText(inp.value); toast('Código Pix copiado'); } catch { document.execCommand('copy'); toast('Código copiado'); }
          };
          box.querySelector('[data-paguei]').onclick = async (ev) => {
            ev.target.disabled = true; ev.target.textContent = 'Enviando…';
            try { await api(`/api/portal/installments/${id}/pagar`, { method: 'POST', body: '{}' }); toast('Aviso enviado! O escritório vai confirmar o pagamento.'); load(); }
            catch (e) { toast(e.message, 'error'); ev.target.disabled = false; ev.target.textContent = 'Já paguei ✓'; }
          };
        } catch (e) { box.innerHTML = ''; toast(e.message, 'error'); }
      });
    };
    await load();
  },

  // Telas do portal do parceiro → public/portal-parceiro.js (Object.assign em ROUTES)

  async contratos(page) {
    page.innerHTML = `
      <div class="page-header"><div><h2>Contratos</h2><p class="sub">Produção por área jurídica</p></div>
        <button class="btn-gold" id="new-contract">+ Novo contrato</button></div>
      <div class="toolbar">
        <select id="ct-status"><option value="">Todos status</option>
          <option value="rascunho">Rascunho</option><option value="em_producao">Em produção</option>
          <option value="finalizado">Finalizado</option><option value="assinado">Assinado</option></select>
      </div>
      <div class="card"><div id="ct-table"></div></div>`;
    const load = async () => {
      const q = $('#ct-status').value ? '?status=' + $('#ct-status').value : '';
      const rows = await api('/api/contracts' + q);
      $('#ct-table').innerHTML = rows.length ? `
        <table><thead><tr><th>Contrato</th><th>Cliente</th><th>Área</th><th>Valor</th><th>Status</th><th></th></tr></thead>
        <tbody>${rows.map((ct) => `<tr>
          <td><strong>${esc(ct.title)}</strong></td><td>${esc(ct.client_name || '—')}</td><td>${badge(ct.area)}</td>
          <td>${ct.value ? money(ct.value) : '—'}</td><td>${badge(ct.status)}</td>
          <td><button class="btn-sm" data-ct="${ct.id}">Abrir / Editar</button></td></tr>`).join('')}</tbody></table>`
        : '<div class="empty">Nenhum contrato. Feche um lead ou crie um novo.</div>';
      document.querySelectorAll('[data-ct]').forEach((b) => b.onclick = () => contractEditor(b.dataset.ct, load));
    };
    $('#new-contract').onclick = () => contractForm(load);
    $('#ct-status').onchange = load;
    await load();
  },

  async dativo(page) {
    page.innerHTML = `
      <div class="page-header"><div><h2>Advocacia Dativa</h2><p class="sub">Nomeações do Estado — separado dos honorários</p></div></div>
      ${datLinksBar()}
      <div class="tabs" id="dat-tabs">
        <button class="tab active" data-tab="projecao">Projeção</button>
        <button class="tab" data-tab="demandas">Demandas</button>
        <button class="tab" data-tab="audiencias">Audiências</button>
        <button class="tab" data-tab="recebimentos">Recebimentos</button>
      </div>
      <div id="dat-content"></div>`;
    const tabs = { projecao: datProjecao, demandas: datDemandas, audiencias: datAudiencias, recebimentos: datRecebimentos };
    const show = async (name) => {
      document.querySelectorAll('#dat-tabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
      const c = await abrirAba($('#dat-content'), tabs[name]);
    };
    document.querySelectorAll('#dat-tabs .tab').forEach((t) => t.onclick = () => show(t.dataset.tab));
    await show('projecao');
  },

  async fases(page) {
    const PH = [['inicial', 'Inicial'], ['instrucao', 'Instrução'], ['sentenca', 'Sentença'], ['recurso', 'Recurso'], ['execucao', 'Execução'], ['encerrado', 'Encerrado']];
    const PHLABEL = Object.fromEntries(PH);
    page.innerHTML = `
      <div class="page-header"><div><h2>Fases dos processos</h2><p class="sub">Quadro por fase processual · a IA sugere a fase pelas movimentações</p></div>
        <button class="btn-gold btn-sm" id="apply-all-sug" style="display:none"></button></div>
      <div id="fases-kpis" class="kpi-grid"></div>
      <div class="kanban-wrap">
        <button type="button" class="kanban-nav kanban-nav-esq" title="Etapa anterior">${svgIcon('chevronLeft')}</button>
        <div id="fases-board" class="kanban-fases"></div>
        <button type="button" class="kanban-nav kanban-nav-dir" title="Próxima etapa">${svgIcon('chevronRight')}</button>
      </div>`;
    wireKanbanNav('fases-board');
    const load = async () => {
      const rows = await api('/api/processes');
      const total = rows.length;
      const ativos = rows.filter((r) => r.status === 'ativo').length;
      const comMov = rows.filter((r) => r.last_movement_at && (Date.now() - new Date(r.last_movement_at).getTime()) / 86400000 <= 30).length;
      const encerrados = rows.filter((r) => r.phase === 'encerrado').length;
      $('#fases-kpis').innerHTML = kpi('Processos', total) + kpi('Ativos', ativos) + kpi('Com mov. (30d)', comMov) + kpi('Encerrados', encerrados);
      const by = {}; PH.forEach(([k]) => by[k] = []);
      rows.forEach((r) => { (by[r.phase] ? by[r.phase] : by.inicial).push(r); });
      const esc2 = (s) => String(s || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
      $('#fases-board').innerHTML = PH.map(([k, label]) => `
        <div class="kf-col">
          <div class="kf-head">${label} <span class="kf-count">${by[k].length}</span></div>
          <div class="kf-cards">${by[k].map((r) => `
            <div class="kf-card" data-proc="${r.id}">
              <strong>${esc(r.process_number)}</strong>
              <small>${esc2(r.client_name) || '— sem cliente'} · ${r.court || ''}</small>
              <small style="color:var(--text-muted)">últ. mov.: ${r.last_movement_at ? fmtDate(r.last_movement_at) : '—'}</small>
              ${(r.suggested_phase && r.suggested_phase !== r.phase) ? `<div class="kf-sug">Sugestão: <strong>${PHLABEL[r.suggested_phase]}</strong><button class="kf-apply" data-id="${r.id}" data-phase="${r.suggested_phase}">Aplicar ✓</button></div>` : ''}
              <select class="kf-move" data-id="${r.id}">${PH.map(([pk, pl]) => `<option value="${pk}" ${pk === r.phase ? 'selected' : ''}>${pl}</option>`).join('')}</select>
            </div>`).join('') || '<div class="kf-empty">—</div>'}</div>
        </div>`).join('');
      $('#fases-board').querySelectorAll('.kf-move, .kf-apply').forEach((el2) => el2.onclick = (e) => e.stopPropagation());
      $('#fases-board').querySelectorAll('.kf-move').forEach((sel) => sel.onchange = async () => {
        try { await api(`/api/processes/${sel.dataset.id}/phase`, { method: 'PATCH', body: JSON.stringify({ phase: sel.value }) }); toast('Fase atualizada'); load(); }
        catch (e) { toast(e.message, 'error'); }
      });
      $('#fases-board').querySelectorAll('.kf-apply').forEach((b) => b.onclick = async (e) => {
        e.stopPropagation();
        try { await api(`/api/processes/${b.dataset.id}/phase`, { method: 'PATCH', body: JSON.stringify({ phase: b.dataset.phase }) }); toast('Fase aplicada'); load(); }
        catch (err) { toast(err.message, 'error'); }
      });
      $('#fases-board').querySelectorAll('.kf-card').forEach((card) => card.onclick = (e) => { if (e.target.closest('.kf-move') || e.target.closest('.kf-apply')) return; processDetail(card.dataset.proc, load); });
      // Aplicar todas as sugestões
      const sugeridos = rows.filter((r) => r.suggested_phase && r.suggested_phase !== r.phase);
      const allBtn = $('#apply-all-sug');
      if (sugeridos.length) {
        allBtn.style.display = ''; allBtn.textContent = `Aplicar ${sugeridos.length} ${plural(sugeridos.length, 'sugestão(ões)', { semNumero: true })}`;
        allBtn.onclick = async () => {
          if (!await uiConfirm(`Aplicar a fase sugerida em ${sugeridos.length} ${plural(sugeridos.length, 'processo(s)', { semNumero: true })}?`)) return;
          allBtn.disabled = true; allBtn.textContent = 'Aplicando…';
          for (const r of sugeridos) { try { await api(`/api/processes/${r.id}/phase`, { method: 'PATCH', body: JSON.stringify({ phase: r.suggested_phase }) }); } catch {} }
          toast('Sugestões aplicadas'); allBtn.disabled = false; load();
        };
      } else { allBtn.style.display = 'none'; }
    };
    await load();
  },

  async producao(page) {
    const STAGES = [['em_analise', 'Em análise'], ['separacao_documentos', 'Separação de docs'], ['criacao_inicial', 'Criação inicial'], ['revisao_inicial', 'Revisão inicial'], ['aguardando_protocolo', 'Aguardando protocolo'], ['protocolado', 'Protocolado'], ['concluido', 'Concluído'], ['recusado', 'Recusado']];
    const MOVABLE = STAGES.filter(([k]) => k !== 'recusado');
    const SLAMAX = 10;
    let filtroAtivo = '';
    let buscaTexto = '';
    let semProcIds = new Set();

    page.innerHTML = `
      <div class="page-header"><div><h2>Produção</h2><p class="sub">Peças em andamento, etapa por etapa. Prazo de ${SLAMAX} dias por peça; clique num cartão para abrir.</p></div></div>
      <div id="prod-wrap" style="border:1px solid var(--border);border-radius:14px;overflow:hidden;box-shadow:var(--shadow-sm)">
        <div class="prod-cmd-bar">
          <div class="prod-search">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
            <input type="text" id="prod-busca" placeholder="Buscar cliente ou processo...">
          </div>
          <div class="prod-filter-group">
            <div class="prod-chip red" data-filtro="atrasados"><span class="dot"></span> Atrasados <span id="chip-atrasados">0</span></div>
            <div class="prod-chip amber" data-filtro="pendencias"><span class="dot"></span> Pendências <span id="chip-pendencias">0</span></div>
            <div class="prod-chip orange" data-filtro="sem-proc"><span class="dot"></span> Sem procuração <span id="chip-sem-proc">0</span></div>
          </div>
          <div class="prod-cmd-right">
            <select class="prod-filter-btn" id="prod-filtro-parceria"><option value="">Todas as parcerias</option></select>
            <select class="prod-filter-btn" id="prod-filtro-resp"><option value="">Todos os responsáveis</option></select>
            <div class="prod-filter-btn" id="prod-toggle-arquivo" style="cursor:pointer">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3h7l2 2h9v14H3z"/></svg>
              Arquivo
            </div>
          </div>
        </div>
        <div class="prod-metrics" id="prod-metrics"></div>
        <div id="prod-juncao" hidden></div>
        <div class="kanban-wrap">
          <button type="button" class="kanban-nav kanban-nav-esq" title="Etapa anterior">${svgIcon('chevronLeft')}</button>
          <div id="prod-board" class="kanban-fases"></div>
          <button type="button" class="kanban-nav kanban-nav-dir" title="Próxima etapa">${svgIcon('chevronRight')}</button>
        </div>
      </div>`;
    const ajustarAlturaQuadro = wireKanbanNav('prod-board', { alturaTela: true });

    api('/api/cases/sem-procuracao').then((sp) => {
      semProcIds = new Set(sp.map((x) => x.id));
      const el2 = document.getElementById('chip-sem-proc');
      if (el2) el2.textContent = sp.length;
    }).catch(() => {});

    const esc2 = (s) => String(s || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

    const slaCls = (r) => {
      if (['protocolado', 'concluido'].includes(r.production_stage)) return 'done';
      const d = Number(r.sla_days) || 0;
      return d > SLAMAX ? 'danger' : (d >= 7 ? 'warn' : 'ok');
    };

    const slaBadge = (r) => {
      if (['protocolado', 'concluido'].includes(r.production_stage)) return `<span class="prod-sla ok">Concluído</span>`;
      const d = Number(r.sla_days) || 0;
      const cls = slaCls(r);
      // "Atrasado há 4 dias" / "Dia 6 de 10" — sem abreviação.
      return d > SLAMAX
        ? `<span class="prod-sla ${cls}">Atrasado · ${plural(d, 'dia(s)')}</span>`
        : `<span class="prod-sla ${cls}">Dia ${d} de ${SLAMAX}</span>`;
    };

    const indicatorsHtml = (r) => {
      let h = '';
      if (Number(r.pendencias)) h += `<span class="prod-pend-tag" title="Prazo pausado enquanto houver pendência">${plural(r.pendencias, 'pendência(s)')}</span>`;
      if (r.partner_name) h += `<span class="prod-partner-tag" title="Parceria">${esc2(nomeParceria(r.partner_name))}</span>`;
      if (Number(r.pedidos_unidos)) h += `<span class="prod-unidos-tag" title="Processo único: este card leva mais ${r.pedidos_unidos} ${plural(r.pedidos_unidos, 'pedido(s)', { semNumero: true })} do mesmo banco e da mesma tese">+${r.pedidos_unidos} ${Number(r.pedidos_unidos) === 1 ? 'pedido' : 'pedidos'}</span>`;
      return h ? `<div class="prod-indicators">${h}</div>` : '';
    };

    // Processo único: pedidos do mesmo cliente, mesmo banco e mesma tese (a Dra. confirma).
    const juncaoBox = document.getElementById('prod-juncao');
    const mostrarJuncao = (sugs) => {
      if (!juncaoBox) return;
      if (!sugs.length) { juncaoBox.hidden = true; juncaoBox.innerHTML = ''; return; }
      const cards = sugs.reduce((n, g) => n + g.casos.length, 0);
      juncaoBox.hidden = false;
      juncaoBox.innerHTML = `<div class="prod-juncao"><span><b>${sugs.length} ${sugs.length === 1 ? 'processo único possível' : 'processos únicos possíveis'}</b> · ${cards} cards do mesmo cliente, mesmo banco e mesma tese podem virar uma peça só.</span><button type="button" class="btn-sm" id="prod-juncao-ver">Ver e juntar</button></div>`;
      juncaoBox.querySelector('#prod-juncao-ver').onclick = () => {
        const form = el(`<form class="form-grid juncao-form">
          <p class="sub">Mesmo cliente + mesmo banco + mesma família de tese viram um processo: uma peça, um prazo, um protocolo. Cartão consignado (RMC/RCC), empréstimo consignado (inclui refinanciamento e portabilidade), empréstimo pessoal e cartão comum nunca se juntam entre si. Desmarque o que deve ficar separado.</p>
          ${sugs.map((g, gi) => `<fieldset class="juncao-grupo"><legend>${esc2(g.cliente || 'Cliente')} · ${esc2(g.nomeFamilia)} · ${esc2(g.reu)}</legend>
            ${g.casos.map((c) => `<label class="juncao-item"><input type="checkbox" name="g${gi}" value="${c.id}" checked> #${c.id} — ${esc2(c.titulo || 'sem título')}${c.id === g.principal ? ' <small>(fica como o card do processo)</small>' : ''}</label>`).join('')}
            <button type="button" class="btn-primary btn-sm" data-grupo="${gi}">Juntar em um processo</button></fieldset>`).join('')}
        </form>`);
        form.querySelectorAll('[data-grupo]').forEach((b) => b.onclick = async () => {
          const gi = Number(b.dataset.grupo);
          const casos = [...form.querySelectorAll(`input[name="g${gi}"]:checked`)].map((i) => Number(i.value));
          if (casos.length < 2) { toast('Marque ao menos dois pedidos', 'error'); return; }
          b.disabled = true;
          try {
            await api('/api/mesa/juntar', { method: 'POST', body: JSON.stringify({ casos, principal: casos.includes(sugs[gi].principal) ? sugs[gi].principal : undefined }) });
            toast('Pedidos unidos em um processo. A peça vai ser uma só.');
            b.closest('fieldset').remove();
            load();
            if (!form.querySelector('fieldset')) closeModal();
          } catch (e) { toast(e.message, 'error'); b.disabled = false; }
        });
        openModal('Processo único', form, { wide: true });
      };
    };

    // Média de dias na etapa, por extenso ("21 dias"); sem cartão com prazo, vazio.
    const mediaDias = (cards) => {
      const vals = cards.map((r) => Number(r.sla_days) || 0).filter((d) => d > 0);
      if (!vals.length) return null;
      return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
    };
    const nomeParceria = (n) => (String(n) === String(n).toUpperCase() ? nomePessoa(String(n).toLowerCase()) : String(n));

    const mk = (cls, val) => `<span class="${cls}">${val}</span>`;

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.prod-menu-btn')) {
        document.querySelectorAll('.prod-ctx-menu.open').forEach((m) => m.classList.remove('open'));
      }
    });

    const load = async () => {
      const [rows, dash] = await Promise.all([
        api('/api/cases/production-board').catch(() => []),
        api('/api/dashboards/producao').catch(() => ({ kpis: {} })),
      ]);
      api('/api/mesa/sugestoes-juncao').then(mostrarJuncao).catch(() => mostrarJuncao([]));
      const k = dash.kpis || {};
      const ativos = rows.filter((r) => !['protocolado', 'concluido', 'recusado'].includes(r.production_stage));
      const atrasados = ativos.filter((r) => Number(r.sla_days) > SLAMAX).length;
      const pend = rows.reduce((a, r) => a + Number(r.pendencias || 0), 0);

      const elAtr = document.getElementById('chip-atrasados');
      const elPend = document.getElementById('chip-pendencias');
      if (elAtr) elAtr.textContent = atrasados;
      if (elPend) elPend.textContent = pend;

      const avgAll = mediaDias(ativos);
      const mEl = document.getElementById('prod-metrics');
      if (mEl) mEl.innerHTML = `
        <div class="prod-metric">${mk('prod-metric-val', ativos.length) + mk('prod-metric-label', 'em produção')}</div>
        <div class="prod-metric">${mk('prod-metric-val', avgAll == null ? '—' : plural(avgAll, 'dia(s)')) + mk('prod-metric-label', 'tempo médio por peça')}</div>
        <div class="prod-metric">${mk('prod-metric-val', k.protocolados_mes || 0) + mk('prod-metric-label', 'protocolados no mês')}</div>
        <div class="prod-metric">${mk('prod-metric-val', k.concluidos || 0) + mk('prod-metric-label', 'concluídos')}</div>`;

      const parcerias = new Map(); const resps = new Map();
      rows.forEach((r) => {
        if (r.partner_name) parcerias.set(r.partner_id, r.partner_name);
        if (r.assignee_name) resps.set(r.assignee_name, r.assignee_name);
      });
      const selP = document.getElementById('prod-filtro-parceria');
      const selR = document.getElementById('prod-filtro-resp');
      if (selP && selP.options.length <= 1) {
        parcerias.forEach((name, id) => { const o = document.createElement('option'); o.value = id; o.textContent = name; selP.appendChild(o); });
      }
      if (selR && selR.options.length <= 1) {
        resps.forEach((name) => { const o = document.createElement('option'); o.value = name; o.textContent = name; selR.appendChild(o); });
      }

      ajustarAlturaQuadro();

      const filtroP = selP?.value || '';
      const filtroR = selR?.value || '';
      const busca = buscaTexto.toLowerCase().trim();
      const filteredRows = rows.filter((r) => {
        if (filtroAtivo === 'atrasados' && (Number(r.sla_days) || 0) <= SLAMAX) return false;
        if (filtroAtivo === 'pendencias' && !Number(r.pendencias)) return false;
        if (filtroAtivo === 'sem-proc' && !semProcIds.has(r.id)) return false;
        if (filtroP && String(r.partner_id) !== filtroP) return false;
        if (filtroR && r.assignee_name !== filtroR) return false;
        if (busca && !(r.client_name || '').toLowerCase().includes(busca) && !(r.title || '').toLowerCase().includes(busca) && !(r.case_number || '').toLowerCase().includes(busca)) return false;
        return true;
      });

      const by = {}; STAGES.forEach(([sk]) => by[sk] = []);
      filteredRows.forEach((r) => { (by[r.production_stage] || (by[r.production_stage] = [])).push(r); });

      $('#prod-board').innerHTML = STAGES.map(([sk, label]) => `
        <div class="kf-col" data-stage="${sk}">
          <div class="kf-head"><span class="kf-titulo">${label}</span><div class="prod-col-meta">${mediaDias(by[sk]) == null ? '' : `<span class="prod-col-avg" title="Tempo médio nesta etapa">média ${plural(mediaDias(by[sk]), 'dia(s)')}</span>`}<span class="kf-count">${by[sk].length}</span></div></div>
          <div class="kf-cards" data-stage="${sk}">${by[sk].map((r) => r.lote ? `
            <div class="kf-card kf-card-lote sla-${slaCls(r)}" draggable="true" data-cliente="${r.client_id}" data-stage="${r.production_stage}" data-mover='${JSON.stringify(r.lote.mover || {})}' title="Card do cliente: uma peça por banco, protocolo uma a uma">
              <div class="prod-card-top">${slaBadge(r)}<span class="prod-lote-tag">${plural(r.lote.casos.length, 'ação(ões)')}${r.lote.protocoladas ? ` · ${plural(r.lote.protocoladas, 'protocolada(s)')}` : ''}</span></div>
              <strong>${esc2(nomePessoa(r.client_name)) || 'Sem cliente'}</strong>
              ${indicatorsHtml(r)}
              <small class="prod-lote-bancos">${esc2(r.lote.titulos.map((t) => (String(t).split(/\s+[—–-]\s+|\s+[x×]\s+|\s+contra\s+/i).pop() || '').trim()).filter(Boolean).join(' · '))}</small>
            </div>` : sk === 'recusado' ? `
            <div class="kf-card kf-card-locked" data-case="${r.id}" data-stage="${r.production_stage}">
              <span class="prod-sla danger">Recusado${r.rejected_at ? ' em ' + fmtDate(r.rejected_at) : ''}</span>
              <strong>${esc2(nomePessoa(r.client_name)) || 'Sem cliente'}</strong>
              <small>${esc2(r.title) || r.case_number || 'Sem número'}${r.legal_area ? ' · ' + rotulo(r.legal_area) : ''}</small>
              <div style="display:flex;gap:4px;align-items:center;margin-top:6px">
                <button class="kf-revert btn-sm" data-id="${r.id}" style="flex:1">Reverter recusa</button>
              </div>
            </div>` : `
            <div class="kf-card sla-${slaCls(r)}" draggable="true" data-case="${r.id}" data-stage="${r.production_stage}">
              <div class="prod-card-top">${slaBadge(r)}</div>
              <strong>${esc2(nomePessoa(r.client_name)) || 'Sem cliente'}</strong>
              ${indicatorsHtml(r)}
              <small>${esc2(r.title) || r.case_number || 'Sem número'}${r.legal_area ? ' · ' + rotulo(r.legal_area) : ''}</small>
              <div class="prod-hover">
                <span class="prod-resp">${r.assignee_name ? 'Responsável: ' + esc2(r.assignee_name) : 'Sem responsável'}</span>
                <span class="prod-menu-btn" data-id="${r.id}" data-title="${esc2(r.title || '')}" data-obs="${esc2(r.production_obs || '')}" data-stage="${r.production_stage}">⋮</span>
              </div>
            </div>`).join('') || '<div class="kf-empty">Nenhuma peça nesta etapa</div>'}</div>
        </div>`).join('');

      const openRejectModal = (caseId) => {
        const form = el(`<form class="form-grid">
          <p style="font-size:13px;color:var(--text-muted)">O caso vai para a coluna <strong>Recusado</strong> e fica travado — só volta usando "Reverter recusa".</p>
          <label>Motivo da recusa *<textarea name="reason" rows="3" required placeholder="Por que este caso está sendo recusado?"></textarea></label>
          <label>Observações (opcional)<textarea name="notes" rows="3" placeholder="Detalhes adicionais…"></textarea></label>
          <button type="submit" class="btn-primary" style="background:var(--red,#c0392b);border-color:var(--red,#c0392b)">Recusar caso</button>
        </form>`);
        form.onsubmit = async (e) => {
          e.preventDefault();
          const reason = form.querySelector('[name=reason]').value.trim();
          const notes = form.querySelector('[name=notes]').value.trim();
          if (!reason) { toast('Informe o motivo da recusa', 'error'); return; }
          const btn2 = form.querySelector('button[type=submit]'); btn2.disabled = true; btn2.textContent = 'Recusando…';
          try {
            await api(`/api/cases/${caseId}/reject`, { method: 'POST', body: JSON.stringify({ reason, notes }) });
            closeModal(); toast('Caso recusado'); load();
          } catch (err) { toast(err.message, 'error'); btn2.disabled = false; btn2.textContent = 'Recusar caso'; }
        };
        openModal('Recusar caso', form);
      };

      const moveStage = async (caseId, stage, fromStage) => {
        if (!caseId || !stage || stage === fromStage) { load(); return; }
        if (stage === 'recusado') { openRejectModal(caseId); return; }
        try {
          const extra = {};
          if (stage === 'protocolado') {
            const num = await uiPrompt('Número do processo/protocolo para protocolar:');
            if (!num) { load(); return; }
            extra.case_number = num;
            const vc = await uiPrompt('Valor da causa (R$) — não definitivo, apenas registro do protocolado (deixe vazio para pular):');
            if (vc && vc.trim()) extra.valor_causa = vc.trim();
          }
          await api(`/api/cases/${caseId}/production-stage`, { method: 'PATCH', body: JSON.stringify({ stage, ...extra }) });
          if (stage === 'criacao_inicial') toast('Movido — a petição inicial está sendo gerada com IA em segundo plano, você será avisada no sino quando terminar');
          else if (stage === 'revisao_inicial') toast('Movido — a revisão com IA está rodando em segundo plano, você será avisada no sino quando terminar');
          else toast('Movido · registrado');
          load();
        } catch (e) {
          if (e.status === 400 && e.pendencias && Array.isArray(e.pendencias)) {
            toast(`Resolva as pendências abaixo antes de continuar:\n\n${e.pendencias.join('\n')}`, 'error');
            return;
          }
          toast(e.message, 'error');
          load();
        }
      };

      // Menu de contexto (⋮)
      $('#prod-board').querySelectorAll('.prod-menu-btn').forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          document.querySelectorAll('.prod-ctx-menu.open').forEach((m) => m.classList.remove('open'));
          const card = btn.closest('.kf-card');
          let menu = card.querySelector('.prod-ctx-menu');
          if (!menu) {
            menu = document.createElement('div');
            menu.className = 'prod-ctx-menu';
            menu.innerHTML = `
              <div class="prod-ctx-item" data-action="edit">${svgIcon('edit')} Editar demanda</div>
              <div class="prod-ctx-item" data-action="obs">${svgIcon('note')} Observação</div>
              <div class="prod-ctx-item" data-action="dup">⧉ Duplicar</div>
              <div class="prod-ctx-item" data-action="move">→ Mover para...</div>
              <div class="prod-ctx-sep"></div>
              <div class="prod-ctx-item danger" data-action="reject">⊘ Recusar</div>
              <div class="prod-ctx-sep"></div>
              <div class="prod-ctx-item danger" data-action="delete">✕ Apagar</div>`;
            btn.style.position = 'relative';
            btn.appendChild(menu);

            menu.querySelectorAll('.prod-ctx-item').forEach((item) => {
              item.onclick = async (ev) => {
                ev.stopPropagation();
                menu.classList.remove('open');
                const cId = btn.dataset.id;
                switch (item.dataset.action) {
                  case 'edit': {
                    const novo = await uiPrompt('Editar a demanda (título do caso):', btn.dataset.title || '');
                    if (novo === null) return;
                    if (!novo.trim()) { toast('O título não pode ficar vazio', 'error'); return; }
                    try { await api(`/api/cases/${cId}`, { method: 'PUT', body: JSON.stringify({ title: novo.trim() }) }); toast('Demanda atualizada'); load(); } catch (err) { toast(err.message || 'Erro ao editar', 'error'); }
                    break;
                  }
                  case 'obs': {
                    const nova = await uiPrompt('Observação do card (deixe vazio para remover):', btn.dataset.obs || '');
                    if (nova === null) return;
                    try { await api(`/api/cases/${cId}/production-meta`, { method: 'PATCH', body: JSON.stringify({ production_obs: nova }) }); toast(nova.trim() ? 'Observação salva' : 'Observação removida'); load(); } catch (err) { toast(err.message || 'Erro ao salvar', 'error'); }
                    break;
                  }
                  case 'dup': {
                    if (!await uiConfirm('Duplicar esta demanda? Uma cópia será criada na mesma etapa.')) return;
                    try { await api(`/api/cases/${cId}/duplicate`, { method: 'POST', body: '{}' }); toast('Demanda duplicada'); load(); } catch (err) { toast(err.message || 'Erro ao duplicar', 'error'); }
                    break;
                  }
                  case 'move': {
                    const destino = await uiPrompt(`Mover para qual etapa?`);
                    if (!destino) return;
                    const found = MOVABLE.find(([mk2, ml]) => ml.toLowerCase() === destino.toLowerCase() || mk2 === destino);
                    if (found) moveStage(cId, found[0], btn.dataset.stage);
                    else toast('Etapa não encontrada', 'error');
                    break;
                  }
                  case 'reject': openRejectModal(cId); break;
                  case 'delete': {
                    if (!await uiConfirm('Apagar esta demanda permanentemente?\nEsta ação não pode ser desfeita.')) return;
                    try { await api(`/api/cases/${cId}`, { method: 'DELETE' }); toast('Demanda apagada'); load(); } catch (err) { toast(err.message || 'Erro ao apagar', 'error'); }
                    break;
                  }
                }
              };
            });
          }
          menu.classList.toggle('open');
        };
      });

      // Reverter recusa
      $('#prod-board').querySelectorAll('.kf-revert').forEach((btn) => {
        btn.onclick = async (e) => {
          e.stopPropagation();
          if (!await uiConfirm('Reverter a recusa? O caso volta para a etapa em que estava antes.')) return;
          try {
            await api(`/api/cases/${btn.dataset.id}/reject/revert`, { method: 'POST', body: '{}' });
            toast('Recusa revertida'); load();
          } catch (err) { toast(err.message || 'Erro ao reverter a recusa', 'error'); }
        };
      });

      // Card do cliente (2+ ações antes do protocolo): o clique abre a tela do cliente; arrastar move
      // as ações dele (lista calculada no servidor, acoesParaMover). Protocolo é uma a uma, na tela do cliente.
      const moveLote = async (card, stage) => {
        let mover = {}; try { mover = JSON.parse(card.dataset.mover || '{}'); } catch {}
        const ids = mover[stage];
        if (!ids) { toast('Protocolar ou recusar é uma ação por vez: abra o card do cliente', 'error'); load(); return; }
        if (!ids.length) { load(); return; }
        if (stage === 'criacao_inicial' && !(await uiConfirm(`Mover ${ids.length} ${plural(ids.length, 'ação(ões)', { semNumero: true })} para Criação inicial? Cada uma gera a sua peça com IA.`))) { load(); return; }
        const falhas = [];
        for (const id of ids) {
          try { await api(`/api/cases/${id}/production-stage`, { method: 'PATCH', body: JSON.stringify({ stage }) }); }
          catch (e) { falhas.push(`#${id}: ${e.pendencias?.length ? e.pendencias.join('; ') : e.message}`); }
        }
        if (falhas.length) toast(`${ids.length - falhas.length} de ${ids.length} ${plural(ids.length, 'movida(s)', { semNumero: true })}. Não moveram:\n\n${falhas.join('\n')}`, 'error');
        else toast(`${ids.length} ${plural(ids.length, 'ação(ões) movida(s)', { semNumero: true })} · registrado`);
        load();
      };
      $('#prod-board').querySelectorAll('.kf-card-lote').forEach((card) => {
        card.onclick = () => mesaDoCliente(Number(card.dataset.cliente), load);
        card.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', JSON.stringify({ cliente: card.dataset.cliente, from: card.dataset.stage })); card.style.opacity = '0.45'; });
        card.addEventListener('dragend', () => { card.style.opacity = ''; });
      });

      // Drag & drop
      $('#prod-board').querySelectorAll('.kf-card[draggable]:not(.kf-card-lote)').forEach((card) => {
        card.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', JSON.stringify({ id: card.dataset.case, from: card.dataset.stage })); card.style.opacity = '0.45'; });
        card.addEventListener('dragend', () => { card.style.opacity = ''; });
        card.onclick = (e) => { if (e.target.closest('.prod-menu-btn') || e.target.closest('.prod-ctx-menu') || e.target.closest('.kf-revert')) return; mesaDoCaso(Number(card.dataset.case), load); };
      });
      $('#prod-board').querySelectorAll('.kf-cards').forEach((zone) => {
        zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.style.outline = '2px dashed var(--gold)'; });
        zone.addEventListener('dragleave', () => { zone.style.outline = ''; });
        zone.addEventListener('drop', (e) => {
          e.preventDefault(); zone.style.outline = '';
          let d2 = {}; try { d2 = JSON.parse(e.dataTransfer.getData('text/plain')); } catch {}
          if (d2.cliente) { const lote = $('#prod-board').querySelector(`.kf-card-lote[data-cliente="${d2.cliente}"]`); if (lote) moveLote(lote, zone.dataset.stage); return; }
          moveStage(d2.id, zone.dataset.stage, d2.from);
        });
      });
    };

    // Chips de filtro
    page.querySelectorAll('.prod-chip').forEach((chip) => {
      chip.onclick = () => {
        const f = chip.dataset.filtro;
        if (filtroAtivo === f) { filtroAtivo = ''; chip.classList.remove('active'); }
        else { page.querySelectorAll('.prod-chip').forEach((c) => c.classList.remove('active')); filtroAtivo = f; chip.classList.add('active'); }
        load();
      };
    });

    // Busca com debounce
    let buscaTimer;
    const buscaInput = document.getElementById('prod-busca');
    if (buscaInput) buscaInput.oninput = () => { clearTimeout(buscaTimer); buscaTimer = setTimeout(() => { buscaTexto = buscaInput.value; load(); }, 300); };

    // Filtros de parceria e responsável
    const selPInit = document.getElementById('prod-filtro-parceria');
    const selRInit = document.getElementById('prod-filtro-resp');
    if (selPInit) selPInit.onchange = () => load();
    if (selRInit) selRInit.onchange = () => load();

    // Toggle arquivo
    let mostraArquivo = false;
    const toggleArq = document.getElementById('prod-toggle-arquivo');
    if (toggleArq) toggleArq.onclick = () => {
      mostraArquivo = !mostraArquivo;
      toggleArq.style.background = mostraArquivo ? 'var(--gold-soft, #efe3c8)' : '';
      toggleArq.style.borderColor = mostraArquivo ? 'var(--gold, #c9a227)' : '';
      toast(mostraArquivo ? 'Mostrando arquivo (protocolados + concluídos)' : 'Arquivo oculto');
    };

    await load();
  },

  async parcerias(page) {
    const STAGE_PT = { em_analise: 'Em análise', separacao_documentos: 'Separação de docs', criacao_inicial: 'Criação inicial', revisao_inicial: 'Revisão inicial', aguardando_protocolo: 'Aguardando protocolo', protocolado: 'Protocolado', concluido: 'Concluído', recusado: 'Recusado' };
    const partners = await api('/api/partners').catch(() => []);
    page.innerHTML = `
      <div class="page-header"><div><h2>Parcerias</h2><p class="sub">Casos indicados por parceiros · registro próprio, entram na esteira de produção</p></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn-ghost" id="import-email">${svgIcon('mail')} Importar do e-mail</button><button class="btn-ghost" id="new-partner">+ Novo parceiro</button><button class="btn-gold" id="new-parc-case">+ Novo caso de parceria</button></div></div>
      <div id="parc-inbox"></div>
      <div id="parc-import-queue"></div>
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:12px"><label>Parceiro</label>
        <select id="parc-sel">${partners.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div>
      <div id="parc-terms"></div>
      <div id="parc-cases"><div class="spinner"></div></div>`;
    if (!partners.length) { $('#parc-cases').innerHTML = '<div class="empty">Nenhum parceiro cadastrado ainda.</div>'; }

    const sel = $('#parc-sel');
    const loadCases = async () => {
      const p = partners.find((x) => x.id == sel.value);
      if (!p) return;
      $('#parc-terms').innerHTML = `<div class="card" style="padding:12px 16px;margin-bottom:14px;font-size:13px">
        <strong>${esc(p.name)}</strong> · Êxito ${Number(p.success_fee_percent)}% sobre o ganho, dividido ${Number(p.partner_split_percent)}/${100 - Number(p.partner_split_percent)} ·
        Sucumbência ${Number(p.sucumbencia_split_percent)}/${100 - Number(p.sucumbencia_split_percent)} ·
        Entrada R$ ${Number(p.entry_value_single).toFixed(2)} (1 proc.) / R$ ${Number(p.entry_value_double).toFixed(2)} (2 proc.)${Number(p.entry_split) ? ' · dividida' : ' · 100% sua'}
        ${p.phone ? ` · WhatsApp ${esc(telefoneFormatado(p.phone))}` : ' · <span style="color:var(--gold-deep,#a67a34)">sem telefone cadastrado — conversa não é reconhecida automaticamente</span>'}
        <button class="btn-sm" type="button" id="parc-edit" style="margin-left:8px">Editar parceiro</button></div>`;
      $('#parc-edit').onclick = () => partnerForm(p.id, () => ROUTES.parcerias($('#page')));
      const allCases = await api(`/api/partners/${p.id}/cases`).catch(() => []);
      if (!allCases.length) { $('#parc-cases').innerHTML = '<div class="empty">Nenhum caso desta parceria ainda. Clique em "+ Novo caso de parceria".</div>'; return; }
      const areas = [...new Set(allCases.map((c) => c.legal_area).filter(Boolean))].sort();
      const lbl = (t, inner) => `<label style="display:flex;flex-direction:column;gap:2px;font-size:11px;color:var(--text-muted)">${t}${inner}</label>`;
      $('#parc-cases').innerHTML = `
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin-bottom:14px">
          ${lbl('Buscar', '<input id="pf-q" placeholder="cliente ou processo" style="min-width:170px">')}
          ${lbl('Tipo de caso', `<select id="pf-area"><option value="">Todos</option>${areas.map((a) => `<option value="${esc(a)}">${esc(a)}</option>`).join('')}</select>`)}
          ${lbl('Status', `<select id="pf-stage"><option value="">Todos</option>${Object.entries(STAGE_PT).map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>`)}
          ${lbl('De', '<input type="date" id="pf-from">')}
          ${lbl('Até', '<input type="date" id="pf-to">')}
          <button class="btn-ghost btn-sm" type="button" id="pf-clear">Limpar</button>
          <button class="btn-gold btn-sm" type="button" id="pf-export">Exportar relatório (CSV)</button>
        </div>
        <div id="pf-count" style="font-size:12px;color:var(--text-muted);margin-bottom:6px"></div>
        <div id="parc-rows"></div>`;
      let current = allCases;
      const filtered = () => {
        const q = ($('#pf-q').value || '').toLowerCase().trim();
        const area = $('#pf-area').value, stage = $('#pf-stage').value, from = $('#pf-from').value, to = $('#pf-to').value;
        return allCases.filter((c) => {
          if (q && !((c.client_name || '').toLowerCase().includes(q) || (c.title || '').toLowerCase().includes(q) || String(c.case_number || '').toLowerCase().includes(q))) return false;
          if (area && c.legal_area !== area) return false;
          if (stage && c.production_stage !== stage) return false;
          const d = String(c.created_at || '').slice(0, 10);
          if (from && d < from) return false;
          if (to && d > to) return false;
          return true;
        });
      };
      const render = () => {
        current = filtered();
        $('#pf-count').textContent = `${current.length} ${plural(current.length, 'caso(s)', { semNumero: true })}`;
        $('#parc-rows').innerHTML = current.length ? `
          <div class="table-scroll"><table><thead><tr><th>Cliente</th><th>Processo</th><th>Status</th><th>SLA</th><th>Receita</th><th>Repasse</th><th></th></tr></thead>
          <tbody>${current.map((c) => {
            const proto = ['protocolado', 'concluido'].includes(c.production_stage);
            const atras = !proto && Number(c.sla_days) > 10;
            return `<tr class="parc-main" data-open="${c.id}" style="cursor:pointer">
              <td><strong>${esc(c.client_name || '—')}</strong><br><span class="badge" style="background:var(--gold-soft,#efe3c8);color:var(--navy)">Parceria: ${esc(p.name)}</span></td>
              <td>${esc(c.title || '—')}${c.case_number ? `<br><small style="color:var(--text-muted)">nº ${esc(c.case_number)}</small>` : ''}<br><small style="color:var(--text-muted)">${esc(c.legal_area ? rotulo(c.legal_area) : '')}</small></td>
              <td>${c.fechamento_id
                ? `<span class="badge" style="background:#e3f0e6;color:var(--green)">Finalizado</span>${[!c.fech_recibo && 'recibo', !c.fech_video && 'vídeo'].filter(Boolean).map((x) => `<br><small style="color:var(--gold-deep,#a67a34)">falta ${x}</small>`).join('')}`
                : proto ? `<span class="badge protocolado" style="background:#e3f0e6;color:var(--green)">${STAGE_PT[c.production_stage]}</span>` : (STAGE_PT[c.production_stage] || '—')}</td>
              <td style="color:${atras ? 'var(--red)' : 'var(--text)'}">${proto ? 'Protocolado' : `Dia ${c.sla_days ?? 0} de 10`}${!proto && Number(c.pendencias) ? ' <span class="etiqueta" title="Prazo pausado enquanto houver pendência">Pausado</span>' : ''}</td>
              <td>${money(c.receita)}</td>
              <td>${money(c.repasse_parceiro)}</td>
              <td style="white-space:nowrap"><button class="btn-sm" data-result="${c.id}" data-name="${esc(c.client_name || '')}">Êxito / Sucumb.</button>
                <button class="btn-sm" data-fech="${c.id}" title="${c.fechamento_id ? `Repasse ${money(c.fech_repasse)} · cliente ${money(c.fech_cliente)} · parceria ${money(c.fech_parceira)} · nosso caixa ${money(c.fech_escritorio)}` : 'RPV sacado: registrar repasse, recibo e vídeo da cliente'}">${c.fechamento_id ? 'Fechamento' : 'Finalizar (RPV)'}</button></td></tr>
            <tr class="parc-drawer" id="drawer-${c.id}" style="display:none"><td colspan="7" style="background:var(--surface-2);padding:0"><div class="dr-body" style="padding:16px"></div></td></tr>`;
          }).join('')}</tbody></table></div>` : '<div class="empty">Nenhum caso com esses filtros.</div>';
        $('#parc-rows').querySelectorAll('[data-result]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); resultadoForm(b.dataset.result, b.dataset.name, loadCases); });
        $('#parc-rows').querySelectorAll('[data-fech]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); fechamentoRpvForm(b.dataset.fech, loadCases); });
        $('#parc-rows').querySelectorAll('.parc-main').forEach((tr) => tr.onclick = async (e) => {
          if (e.target.closest('[data-result], [data-fech]')) return;
          const id = tr.dataset.open, drawer = $(`#drawer-${id}`);
          const open = drawer.style.display === 'none';
          drawer.style.display = open ? 'table-row' : 'none';
          if (open && !drawer.dataset.loaded) {
            drawer.dataset.loaded = '1';
            try { const f = await api(`/api/cases/${id}/ficha`); drawer.querySelector('.dr-body').innerHTML = parcDrawerHtml(f, p.name, loadCases); bindParcDrawer(drawer, id, loadCases); }
            catch (err) { drawer.querySelector('.dr-body').innerHTML = `<div class="empty">${esc(err.message)}</div>`; }
          }
        });
      };
      render();
      ['pf-q', 'pf-area', 'pf-stage', 'pf-from', 'pf-to'].forEach((id) => { const e = $('#' + id); e.oninput = render; e.onchange = render; });
      $('#pf-clear').onclick = () => { ['pf-q', 'pf-area', 'pf-stage', 'pf-from', 'pf-to'].forEach((id) => $('#' + id).value = ''); render(); };
      $('#pf-export').onclick = () => downloadCsv(`parceria-${p.name}-${new Date().toISOString().slice(0, 10)}.csv`, [
        { label: 'Cliente', get: (c) => c.client_name || '' },
        { label: 'Processo', get: (c) => c.title || '' },
        { label: 'Número', get: (c) => c.case_number || '' },
        { label: 'Tipo', get: (c) => c.legal_area || '' },
        { label: 'Status', get: (c) => STAGE_PT[c.production_stage] || c.production_stage || '' },
        { label: 'SLA (dias)', get: (c) => c.sla_days ?? '' },
        { label: 'Receita', get: (c) => Number(c.receita || 0).toFixed(2) },
        { label: 'Repasse', get: (c) => Number(c.repasse_parceiro || 0).toFixed(2) },
        { label: 'Criado em', get: (c) => fmtDate(c.created_at) },
      ], current);
    };
    sel.onchange = loadCases;
    $('#new-partner').onclick = () => partnerForm(null, () => ROUTES.parcerias($('#page')));
    $('#new-parc-case').onclick = () => parceriaCaseForm(partners, sel.value, loadCases);
    const reloadAll = async () => { await loadInboxPanel(reloadAll); await loadImportQueue(partners, reloadAll); if (partners.length) await loadCases(); };
    $('#import-email').onclick = () => importEmailForm(partners, sel.value, reloadAll);
    await loadInboxPanel(reloadAll);
    await loadImportQueue(partners, reloadAll);
    if (partners.length) await loadCases();
  },

  // ── HOJE — página inicial: tudo que precisa de você, numa lista só ─────────
  async hoje(page) {
    const nome = (USER?.name || '').split(' ')[0];
    const dataTxt = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    page.innerHTML = `
      <div class="page-header"><div><h2>${new Date().getHours() < 12 ? 'Bom dia' : new Date().getHours() < 18 ? 'Boa tarde' : 'Boa noite'}${nome ? ', ' + esc(nome) : ''}</h2>
        <p class="sub">${dataTxt} · o que precisa de você hoje</p></div>
        <button class="btn-sm" id="hoje-atualizar">${svgIcon('refresh')}Atualizar</button></div>
      <div id="hoje-saude"></div>
      <div id="hoje-lista"><div class="spinner"></div></div>`;
    const carregar = async () => {
      const r = await api('/api/hoje');
      const falhas = r.saude.filter((x) => !x.ok);
      $('#hoje-saude').innerHTML = r.saude.length ? (falhas.length
        ? `<div class="hoje-saude hoje-saude-ruim">${falhas.map((f) => `<a class="hoje-saude-item" href="${f.href}"><span class="hoje-dot ruim"></span><span><strong>${esc(f.nome)} parou</strong><br><small>${esc(f.comoResolver)}</small></span></a>`).join('')}
            <div class="hoje-saude-ok-lista">${r.saude.filter((x) => x.ok).map((x) => `<span><span class="hoje-dot"></span>${esc(x.nome)}</span>`).join('')}</div></div>`
        : `<div class="hoje-saude"><span class="hoje-dot"></span>Tudo funcionando: ${r.saude.map((x) => esc(x.nome)).join(' · ')}</div>`) : '';
      $('#hoje-lista').innerHTML = r.itens.length ? `<div class="hoje-lista">${r.itens.map((i) => `
          <div class="hoje-item hoje-${i.nivel}">
            <span class="hoje-ic" aria-hidden="true">${svgIcon(HOJE_ICONES[String(i.icone).replace(/\uFE0F/g, '')] || 'dot')}</span>
            <div class="hoje-txt"><strong>${esc(i.titulo)}</strong>${i.detalhe ? `<small>${esc(i.detalhe)}</small>` : ''}</div>
            <a class="${i.nivel === 'critico' ? 'btn-gold' : 'btn-sm'} hoje-btn" href="${i.acao.href}">${esc(i.acao.label)}</a>
          </div>`).join('')}</div>
          <p class="sub" style="margin-top:10px">${r.itens.length} ${r.itens.length === 1 ? 'pendência' : 'pendências'}. Resolva de cima para baixo — a lista diminui conforme você avança.</p>`
        : `<div class="card hoje-vazio"><h3>Tudo em dia</h3><p class="sub">Nenhuma pendência agora. Aproveite para atender um cliente novo ou adiantar uma peça.</p></div>`;
    };
    $('#hoje-atualizar').onclick = () => carregar().catch((e) => toast(e.message, 'error'));
    await carregar();
  },

  // Módulo WhatsApp → public/whatsapp.js (Object.assign em ROUTES)

  // Central de andamentos (17/11/2026): caixa de entrada da equipe, intimações
  // pendentes no tribunal, ações novas de clientes e — sem mudar nada — a
  // tabela de processos monitorados de antes, na última aba.
  async monitor(page) {
    page.innerHTML = `
      <div class="page-header"><div><h2>Andamentos nos tribunais</h2><p class="sub">Tudo o que chega dos tribunais num lugar só: DJEN, PJe, eproc, DataJud e e-mail.</p></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn-sm" id="to-esteira">Trazer p/ a esteira</button>
          <button class="btn-gold" id="new-proc">+ Monitorar processo</button>
        </div></div>
      <div class="kpi-grid" id="and-kpis" style="margin-bottom:18px"></div>
      <div class="tabs" id="and-tabs" role="tablist">
        <button class="tab active" data-tab="caixa">Caixa de entrada</button>
        <button class="tab" data-tab="intimacoes">Intimações pendentes</button>
        <button class="tab" data-tab="acoes">Ações novas de clientes</button>
        <button class="tab" data-tab="termometro">Termômetro</button>
        <button class="tab" data-tab="contrarias">Partes contrárias</button>
        <button class="tab" data-tab="processos">Processos monitorados</button>
      </div>
      <div id="and-content" style="margin-top:14px"></div>`;

    const content = $('#and-content');
    let abaAtual = 'caixa';
    const resumo = async () => {
      const r = await api('/api/andamentos/resumo').catch(() => null);
      if (!r) return;
      const card = (aba, label, valor, sub, cor) => `<button type="button" class="kpi" data-ir="${aba}" style="text-align:left;cursor:pointer;font-family:inherit;width:100%">
        <div class="label">${label}</div><div class="value">${valor}</div>
        <div style="font-size:12px;margin-top:2px;color:${cor || 'var(--text-muted)'};font-weight:${cor ? 600 : 400}">${sub}</div></button>`;
      const prox = r.ciencia_mais_proxima ? String(r.ciencia_mais_proxima).slice(0, 10).split('-').reverse().join('/') : null;
      $('#and-kpis').innerHTML =
        card('caixa', 'Precisa de você', r.precisa_agir ?? '—', 'sentença, decisão, citação, audiência, intimação com prazo', r.precisa_agir ? 'var(--red)' : null) +
        card('caixa', 'Não lidas', r.nao_lidas, `${r.rotina_nao_tratada ?? 0} são rotina do cartório`) +
        card('intimacoes', 'Intimações pendentes', r.intimacoes_pendentes, prox ? `ciência automática mais próxima: ${prox}` : 'nenhuma no tribunal', prox ? 'var(--red)' : null) +
        card('acoes', 'Ações novas de clientes', r.acoes_novas, 'processo que ainda não está no CRM') +
        card('agenda', 'Audiências em 30 dias', r.audiencias_30d, 'na agenda');
      $('#and-kpis').querySelectorAll('[data-ir]').forEach((b) => b.onclick = () => {
        if (b.dataset.ir === 'agenda') { location.hash = '#agenda'; return; }
        mostrar(b.dataset.ir);
      });
      const rot = { caixa: `Caixa de entrada (${r.precisa_agir ?? r.nao_lidas} para decidir)`, intimacoes: `Intimações pendentes (${r.intimacoes_pendentes})`, acoes: `Ações novas de clientes (${r.acoes_novas})`, termometro: 'Termômetro', contrarias: 'Partes contrárias', processos: 'Processos monitorados' };
      document.querySelectorAll('#and-tabs .tab').forEach((t) => { t.textContent = rot[t.dataset.tab]; });
    };

    const mostrar = async (aba) => {
      abaAtual = aba;
      document.querySelectorAll('#and-tabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === aba));
      content.innerHTML = '<div class="spinner"></div>';
      try {
        if (aba === 'caixa') await andamentosCaixa(content, resumo);
        else if (aba === 'intimacoes') await andamentosIntimacoes(content);
        else if (aba === 'acoes') await andamentosAcoesNovas(content, resumo);
        else if (aba === 'termometro') await andamentosTermometro(content);
        else if (aba === 'contrarias') await andamentosPartesContrarias(content);
        else await andamentosProcessos(content);
      } catch (e) { content.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
    };
    document.querySelectorAll('#and-tabs .tab').forEach((t) => t.onclick = () => mostrar(t.dataset.tab));

    $('#new-proc').onclick = () => processForm(() => { if (abaAtual === 'processos') mostrar('processos'); });
    $('#to-esteira').onclick = async () => {
      if (!await uiConfirm('Trazer para a esteira (Processos) os processos monitorados que já têm cliente vinculado? Cria um caso em andamento para cada um, sem duplicar.')) return;
      const btn = $('#to-esteira'); btn.disabled = true; btn.textContent = 'Trazendo…';
      try {
        const r = await api('/api/processes/importar-esteira', { method: 'POST', body: '{}' });
        toast(`${r.criados} ${plural(r.criados, 'processo(s) adicionado(s)', { semNumero: true })} à esteira.${r.sem_cliente ? ` ${r.sem_cliente} sem cliente ficaram de fora.` : ''}`);
        if (r.criados > 0) setTimeout(() => { location.hash = '#cases'; }, 1500);
      } catch (e) { toast(e.message, 'error'); }
      finally { btn.disabled = false; btn.textContent = 'Trazer p/ a esteira'; }
    };
    resumo();
    await mostrar('caixa');
  },

  async advogados(page) {
    page.innerHTML = `
      <div class="page-header"><div><h2>Advogados / OAB</h2><p class="sub">Registro e descoberta automática de processos por OAB</p></div>
        <button class="btn-gold" id="new-law">+ Advogado</button></div>
      <div class="card"><div id="law-table"></div></div>
      <p class="sub" style="margin-top:10px">A descoberta busca as publicações da OAB no DJEN/CNJ (Diário de Justiça Eletrônico Nacional), cadastra os processos automaticamente e detecta possíveis prazos a partir das intimações.</p>`;

    // A busca roda no NAVEGADOR (IP brasileiro) porque o DJEN bloqueia o IP do
    // servidor; depois envia as publicações ao CRM para gravar.
    const discover = async (lawyerId, oabNum, oabUf, btn) => {
      const original = btn.textContent;
      btn.disabled = true; btn.textContent = 'Buscando…';
      toast('Buscando publicações da OAB no DJEN/CNJ…');
      try {
        const r = await oabDiscover(lawyerId, oabNum, oabUf, (p) => { btn.textContent = `Buscando… (pág. ${p})`; });
        if (r.vazio) { toast('Nenhuma publicação encontrada para esta OAB no DJEN.', 'error'); return; }
        toast(`OAB ${r.oab}: ${r.found} ${plural(r.found, 'processo(s)', { semNumero: true })}, ${r.novos} ${plural(r.novos, 'novo(s)', { semNumero: true })}; ${r.clientesNovos || 0} ${plural(r.clientesNovos || 0, 'cliente(s) cadastrado(s)', { semNumero: true })}.`);
        if ((r.novos > 0) || (r.clientesNovos > 0)) setTimeout(() => { location.hash = '#monitor'; }, 1800);
      } catch (e) { toast(e.message, 'error'); }
      finally { btn.disabled = false; btn.textContent = original; }
    };

    const load = async () => {
      const rows = await api('/api/lawyers');
      $('#law-table').innerHTML = `
        <div class="table-scroll"><table><thead><tr><th>Nome</th><th>OAB</th><th>Monitoramento</th><th>Última sync</th><th></th></tr></thead>
        <tbody>${rows.map((l) => `<tr>
          <td><strong>${esc(l.name)}</strong></td><td>${esc(l.oab_number || '—')}/${l.oab_uf || '—'}</td>
          <td>${l.monitoring_enabled ? '<span class="badge ativo">ativo</span>' : '<span class="badge inativo">inativo</span>'}</td>
          <td>${l.last_sync_at ? fmtDate(l.last_sync_at) : 'nunca'}</td>
          <td style="white-space:nowrap">
            ${l.oab_number ? `<button class="btn-gold btn-sm" data-discover="${l.id}" data-oab="${l.oab_number}" data-uf="${l.oab_uf || 'ES'}">Descobrir processos</button> ` : ''}
            <button class="btn-sm" data-law="${l.id}">Editar</button></td></tr>`).join('')}</tbody></table></div>`;
      document.querySelectorAll('[data-law]').forEach((b) => b.onclick = () => lawyerForm(b.dataset.law, load));
      document.querySelectorAll('[data-discover]').forEach((b) => b.onclick = () => discover(b.dataset.discover, b.dataset.oab, b.dataset.uf, b));
    };
    $('#new-law').onclick = () => lawyerForm(null, load);
    await load();
  },

  async intakes(page) {
    page.innerHTML = `
      <div class="page-header"><div><h2>Atendimentos</h2><p class="sub">Primeiro contato e triagem</p></div>
        <button class="btn-gold" id="new-intake">+ Novo atendimento</button></div>
      <div class="card"><div id="int-table"></div></div>`;
    let intPage = 1;
    const load = async () => {
      const q = new URLSearchParams();
      q.set('limit', '20'); q.set('page', String(intPage));
      const r = await api('/api/intakes?' + q);
      const pages = r.pages || 1;
      $('#int-table').innerHTML = r.data.length ? `
        <table><thead><tr><th>Contato</th><th>Área</th><th>Origem</th><th>Urgência</th><th>Status</th></tr></thead>
        <tbody>${r.data.map((i) => `<tr>
          <td><strong>${i.contact_name}</strong><br><small style="color:var(--text-muted)">${esc(telefoneFormatado(i.phone))}</small></td>
          <td>${rotulo(i.legal_area)}</td><td>${rotulo(i.source)}</td><td>${badge(i.urgency)}</td><td>${badge(i.status)}</td></tr>`).join('')}</tbody></table>
        <div class="list-foot"><span>${r.total} ${plural(r.total, 'atendimento(s)', { semNumero: true })} · página ${r.page} de ${pages}</span>${pagerHtml(r.page, pages)}</div>`
        : '<div class="empty">Nenhum atendimento ainda</div>';
      document.querySelectorAll('#int-table [data-page]').forEach((b) => b.onclick = () => {
        intPage = Number(b.dataset.page); load(); $('#page').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    };
    $('#new-intake').onclick = () => intakeForm(load);
    await load();
  },

  async controladoria(page) {
    page.innerHTML = `
      <div class="page-header"><div><h2>Controladoria</h2><p class="sub">Rentabilidade, centro de custo e provisionamento</p></div><div id="ctrl-action" class="tab-action-slot"></div></div>
      <div class="tabs" id="ctrl-tabs">
        <button class="tab active" data-tab="clientes">Rentabilidade · Clientes</button>
        <button class="tab" data-tab="processos">Rentabilidade · Processos</button>
        <button class="tab" data-tab="centro">Centro de Custo</button>
        <button class="tab" data-tab="provisao">Provisionamento</button>
        <button class="tab" data-tab="equipe">Produtividade · Equipe</button>
      </div>
      <div id="ctrl-content"></div>`;
    const tabs = { clientes: ctrlClientes, processos: ctrlProcessos, centro: ctrlCentroCusto, provisao: ctrlProvisao, equipe: ctrlEquipe };
    const show = async (name) => {
      document.querySelectorAll('#ctrl-tabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
      const c = await abrirAba($('#ctrl-content'), tabs[name]);
      if (c.isConnected) moveTabAction(c, $('#ctrl-action'));
    };
    document.querySelectorAll('#ctrl-tabs .tab').forEach((t) => t.onclick = () => show(t.dataset.tab));
    await show('clientes');
  },

  async correspondente(page) { await renderCorrespondente(page); },
  async documentos(page) { await renderDocumentos(page); },
  async ia(page) { await renderIA(page); },
};

const IA_TYPE_PT = { peticao_inicial: 'Petição Inicial', contestacao: 'Contestação', resumo_intimacao: 'Resumo de intimação', parecer: 'Parecer', email_cobranca: 'Cobrança' };

async function renderIA(page) {
  const cfg = await api('/api/ai/config').catch(() => ({ auto: false }));
  page.innerHTML = `
    <div class="page-header"><div><h2>IA Jurídica</h2><p class="sub">${cfg.auto ? 'Geração automática ativa' : 'Assistente — gera o prompt pronto para colar no ChatGPT/Claude'}</p></div>
      <button class="btn-gold" id="new-ia">+ Nova geração</button></div>
    ${cfg.auto ? '' : '<p class="sub" style="margin-bottom:14px">Sem custo de API: o sistema monta o texto pronto, você cola na IA que já assina (ChatGPT/Claude) e traz a resposta de volta. Para gerar automático, adicione uma chave grátis (Gemini/Groq) nas variáveis.</p>'}
    <div class="card" style="margin-bottom:14px;padding:16px 18px">
      <p class="sub" style="margin-bottom:8px">Teste da chave OpenAI (em avaliação, antes de créditos pagos)</p>
      <button class="btn-sm" id="btn-testar-openai">Testar OpenAI</button>
      <span id="resultado-testar-openai" style="margin-left:10px;font-size:13px"></span>
    </div>
    <div class="card"><div id="ia-table"></div></div>`;
  $('#btn-testar-openai').onclick = async () => {
    const out = $('#resultado-testar-openai');
    out.textContent = 'Testando…';
    out.style.color = 'var(--text-muted)';
    try {
      const r = await api('/api/ai/testar-openai', { method: 'POST', body: JSON.stringify({}) });
      out.textContent = `✓ Funcionando — resposta: "${r.text}"`;
      out.style.color = 'var(--green, #1e6b34)';
    } catch (e) {
      out.textContent = `✗ Erro: ${e.message}`;
      out.style.color = 'var(--danger, #b94a40)';
    }
  };
  const load = async () => {
    const rows = await api('/api/ai');
    $('#ia-table').innerHTML = rows.length ? `
      <table><thead><tr><th>Documento</th><th>Tipo</th><th>Cliente</th><th>Status</th><th></th></tr></thead>
      <tbody>${rows.map((g) => `<tr>
        <td><strong>${esc(g.title || '—')}</strong><br><small style="color:var(--text-muted)">${fmtDate(g.created_at)}</small></td>
        <td>${IA_TYPE_PT[g.type] || g.type}</td><td>${esc(g.client_name || '—')}</td>
        <td>${g.status === 'completed' ? '<span class="badge ativo">pronto</span>' : '<span class="badge pendente">aguardando</span>'}</td>
        <td><button class="btn-sm" data-ia="${g.id}">Abrir</button> <button class="btn-sm" data-del-ia="${g.id}">×</button></td></tr>`).join('')}</tbody></table>`
      : '<div class="empty">Nenhuma geração ainda</div>';
    document.querySelectorAll('[data-ia]').forEach((b) => b.onclick = () => iaViewer(b.dataset.ia, load));
    document.querySelectorAll('[data-del-ia]').forEach((b) => b.onclick = async () => {
      try { await api('/api/ai/' + b.dataset.delIa, { method: 'DELETE' }); toast('Removido'); load(); } catch (e) { toast(e.message, 'error'); }
    });
  };
  $('#new-ia').onclick = () => iaForm(load);
  await load();
}

async function iaForm(onSave, opts) {
  const o = opts || {};
  const [templates, clients] = await Promise.all([api('/api/ai/templates'), api('/api/clients?limit=2000')]);
  const typeOpts = templates.map((t) => ({ v: t.type, t: t.label }));
  const form = el(`<form class="form-grid">
    ${field('Tipo de documento', 'type', { options: typeOpts, value: o.type || '' })}
    ${field('Cliente (opcional)', 'client_id', { options: [{ v: '', t: '—' }].concat(clients.data.map((c) => ({ v: c.id, t: c.name }))), value: o.client_id || '' })}
    <div id="ia-fields"></div>
    <button type="submit" class="btn-primary">Gerar</button>
  </form>`);
  const typeSel = form.querySelector('[name=type]');
  const renderFields = () => {
    const tpl = templates.find((t) => t.type === typeSel.value);
    form.querySelector('#ia-fields').innerHTML = tpl.fields.map((f) =>
      field(f.label, 'f_' + f.name, f.type === 'textarea' ? { type: 'textarea', value: (o.prefill && o.prefill[f.name]) || '' } : { value: (o.prefill && o.prefill[f.name]) || '' })).join('');
  };
  typeSel.onchange = renderFields; renderFields();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(form));
    const inputs = {};
    for (const k in fd) if (k.startsWith('f_')) inputs[k.slice(2)] = fd[k];
    const body = { type: fd.type, inputs };
    if (fd.client_id) body.client_id = fd.client_id;
    try {
      const r = await api('/api/ai/generate', { method: 'POST', body: JSON.stringify(body) });
      closeModal(); if (onSave) onSave(); iaViewer(r.id, onSave);
    } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Nova geração de IA', form);
}

async function iaViewer(id, onSave) {
  const g = await api('/api/ai/' + id);
  const done = g.status === 'completed' && g.result;
  const wrap = el(`<div>
    ${!done ? `
      <div><strong style="color:var(--navy)">1. Copie este prompt e cole no ChatGPT ou Claude</strong></div>
      <textarea id="ia-prompt" readonly style="width:100%;min-height:160px;margin-top:6px;font-size:13px">${g.prompt}</textarea>
      <div style="display:flex;gap:8px;margin:8px 0">
        <button class="btn-gold" id="ia-copy">Copiar prompt</button>
        <a class="btn-sm" href="https://chat.openai.com" target="_blank">Abrir ChatGPT</a>
        <a class="btn-sm" href="https://claude.ai" target="_blank">Abrir Claude</a>
      </div>
      <div style="margin-top:10px"><strong style="color:var(--navy)">2. Cole aqui a resposta da IA</strong></div>
      <textarea id="ia-result" style="width:100%;min-height:200px;margin-top:6px" placeholder="Cole aqui o texto que a IA gerou…"></textarea>
      <button class="btn-primary" id="ia-save" style="width:auto;margin-top:8px">Salvar resposta</button>
    ` : `
      <div style="display:flex;justify-content:space-between;align-items:center">
        <strong style="color:var(--navy)">Resultado</strong>
        <span>${g.client_id ? '<button class="btn-sm" id="ia-doc">Salvar no GED</button> ' : ''}<button class="btn-sm" id="ia-copyr">Copiar</button></span>
      </div>
      <textarea id="ia-result" style="width:100%;min-height:320px;margin-top:8px;font-family:Georgia,serif;line-height:1.6">${g.result}</textarea>
      <button class="btn-sm" id="ia-update" style="margin-top:8px">Salvar alterações</button>
    `}
  </div>`);
  if (!done) {
    wrap.querySelector('#ia-copy').onclick = () => { navigator.clipboard.writeText(g.prompt); toast('Prompt copiado'); };
    wrap.querySelector('#ia-save').onclick = async () => {
      try { await api(`/api/ai/${id}/result`, { method: 'POST', body: JSON.stringify({ result: wrap.querySelector('#ia-result').value }) });
        closeModal(); toast('Salvo'); if (onSave) onSave(); } catch (e) { toast(e.message, 'error'); }
    };
  } else {
    wrap.querySelector('#ia-copyr').onclick = () => { navigator.clipboard.writeText(wrap.querySelector('#ia-result').value); toast('Copiado'); };
    wrap.querySelector('#ia-update').onclick = async () => {
      try { await api(`/api/ai/${id}/result`, { method: 'POST', body: JSON.stringify({ result: wrap.querySelector('#ia-result').value }) }); toast('Atualizado'); } catch (e) { toast(e.message, 'error'); }
    };
    const docBtn = wrap.querySelector('#ia-doc');
    if (docBtn) docBtn.onclick = async () => {
      try { await api(`/api/ai/${id}/save-document`, { method: 'POST', body: '{}' }); toast('Salvo no GED (Documentos)'); } catch (e) { toast(e.message, 'error'); }
    };
  }
  openModal(g.title || 'Geração de IA', wrap);
}

const FOLDER_PT = { contratos: 'Contratos', procuracoes: 'Procurações', documentos_pessoais: 'Documentos pessoais', processos: 'Processos', financeiro: 'Financeiro', audiencias: 'Audiências', nomeacao: 'Termo de nomeação', certidao_audiencia: 'Certidão de audiência', comprovante_atuacao: 'Comprovante de atuação', outros: 'Outros' };

async function renderDocumentos(page) {
  page.innerHTML = `
    <div class="page-header"><div><h2>Documentos</h2><p class="sub">GED por cliente, modelos e geração automática</p></div><div id="ged-action" class="tab-action-slot"></div></div>
    <div class="tabs" id="ged-tabs">
      <button class="tab active" data-tab="docs">Documentos</button>
      <button class="tab" data-tab="modelos">Modelos</button>
    </div>
    <div id="ged-content"></div>`;
  const tabs = { docs: gedDocumentos, modelos: gedModelos };
  const show = async (name) => {
    document.querySelectorAll('#ged-tabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
    const c = await abrirAba($('#ged-content'), tabs[name]);
    if (c.isConnected) moveTabAction(c, $('#ged-action'));
  };
  document.querySelectorAll('#ged-tabs .tab').forEach((t) => t.onclick = () => show(t.dataset.tab));
  await show('docs');
}

async function gedDocumentos(c) {
  const clients = await api('/api/clients?limit=2000');
  c.innerHTML = `
    <div class="toolbar">
      <select id="ged-client"><option value="">Selecione um cliente…</option>${clients.data.map((cl) => `<option value="${cl.id}">${esc(cl.name)}</option>`).join('')}</select>
      <span class="spacer"></span>
      <button class="btn-sm" id="ged-upload" disabled>Enviar arquivo assinado</button>
      <button class="btn-gold" id="ged-generate" disabled>Gerar documento</button>
    </div>
    <div id="ged-folders"></div>`;
  const sel = $('#ged-client');
  const load = async () => {
    const cid = sel.value;
    $('#ged-generate').disabled = !cid;
    $('#ged-upload').disabled = !cid;
    if (!cid) { $('#ged-folders').innerHTML = '<div class="empty">Selecione um cliente para ver as pastas</div>'; return; }
    const docs = await api('/api/documents?client_id=' + cid);
    const byFolder = {};
    for (const f of Object.keys(FOLDER_PT)) byFolder[f] = [];
    for (const d of docs) (byFolder[d.folder || 'outros'] ??= []).push(d);
    $('#ged-folders').innerHTML = Object.keys(FOLDER_PT).map((f) => `
      <div class="card" style="margin-bottom:14px">
        <div style="padding:12px 16px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">${FOLDER_PT[f]}</strong> <small style="color:var(--text-muted)">(${byFolder[f].length})</small></div>
        <div>${byFolder[f].length ? byFolder[f].map((d) => `<div class="mini-row">
          <span>${esc(d.name)}<br><small style="color:var(--text-muted)">${fmtDate(d.created_at)}</small></span>
          <span>${badge(d.status)} ${d.has_content == 1 ? `<button class="btn-sm" data-doc="${d.id}">Abrir</button>` : ''} ${!d.has_content && d.file_url ? `<a class="btn-sm" style="text-decoration:none" href="${esc(fileHref(d.file_url))}" target="_blank" rel="noopener">Abrir</a>` : ''} ${d.has_data == 1 ? `<button class="btn-sm" data-doc-download="${d.id}" data-doc-name="${esc(d.name)}">Baixar</button>` : ''} <button class="btn-sm" data-del-doc="${d.id}">×</button></span></div>`).join('') : '<div class="mini-row"><small>Vazia</small></div>'}</div>
      </div>`).join('');
    document.querySelectorAll('[data-doc]').forEach((b) => b.onclick = () => docViewer(b.dataset.doc, load));
    document.querySelectorAll('[data-doc-download]').forEach((b) => b.onclick = () => downloadDocFile(b.dataset.docDownload, b.dataset.docName));
    document.querySelectorAll('[data-del-doc]').forEach((b) => b.onclick = async () => {
      try { await api('/api/documents/' + b.dataset.delDoc, { method: 'DELETE' }); toast('Documento removido'); load(); } catch (e) { toast(e.message, 'error'); }
    });
  };
  sel.onchange = load;
  $('#ged-generate').onclick = () => gerarDocForm(sel.value, load);
  $('#ged-upload').onclick = () => uploadDocForm(sel.value, load);
  await load();
}

// Baixa um arquivo enviado (upload) — fetch autenticado + blob, porque o
// token fica em localStorage (não em cookie), um <a href> direto dá 401.
async function downloadDocFile(id, name) {
  try {
    const res = await fetch(`/api/documents/${id}/file`, { headers: { Authorization: `Bearer ${TOKEN}` } });
    if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.error || 'Erro ao baixar arquivo'); }
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name || 'documento';
    a.click();
    URL.revokeObjectURL(a.href);
  } catch (e) { toast(e.message, 'error'); }
}

// Envia um arquivo já assinado (PDF/foto/docx) — base64, sem multer no projeto.
async function uploadDocForm(clientId, onSave) {
  const form = el(`<form class="form-grid">
    ${field('Nome do documento *', 'name')}
    ${field('Pasta', 'folder', { value: 'contratos', options: Object.entries(FOLDER_PT).map(([v, t]) => ({ v, t })) })}
    ${field('Status', 'status', { value: 'assinado', options: [{v:'assinado',t:'Assinado'},{v:'recebido',t:'Recebido'},{v:'arquivado',t:'Arquivado'},{v:'pendente',t:'Pendente'}] })}
    <label>Arquivo *<input type="file" name="file" accept=".pdf,.doc,.docx,image/*" required></label>
    <button type="submit" class="btn-primary">Enviar</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const file = form.querySelector('[name=file]').files[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) { toast('Arquivo maior que 15MB', 'error'); return; }
    const btn = form.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Enviando…';
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const body = Object.fromEntries(new FormData(form));
        delete body.file;
        body.client_id = clientId;
        body.name = (body.name && body.name.trim()) || file.name;
        body.file_base64 = reader.result;
        body.mime = file.type;
        await api('/api/documents', { method: 'POST', body: JSON.stringify(body) });
        closeModal(); toast('Arquivo enviado'); onSave();
      } catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = 'Enviar'; }
    };
    reader.readAsDataURL(file);
  };
  openModal('Enviar arquivo assinado', form);
}

async function gedModelos(c) {
  c.innerHTML = `
    <button class="btn-gold tab-action" id="new-tpl">+ Novo modelo</button>
    <div class="card"><div id="tpl-list"></div></div>`;
  const load = async () => {
    const rows = await api('/api/documents/templates');
    $('#tpl-list').innerHTML = rows.length ? `
      <table><thead><tr><th>Modelo</th><th>Categoria</th><th>Peça (IA)</th><th></th></tr></thead>
      <tbody>${rows.map((t) => { const pt = (PIECE_TYPES.find((p) => p.v === t.piece_type) || {}).t; return `<tr><td><strong>${esc(t.name)}</strong></td><td>${FOLDER_PT[t.category] || t.category}</td>
        <td>${t.piece_type ? `<span class="badge ativo">${svgIcon('cap')} ${pt}</span>` : '<span style="color:var(--muted,#8a8175)">—</span>'}</td>
        <td><button class="btn-sm" data-tpl="${t.id}">Editar</button> <button class="btn-sm" data-del-tpl="${t.id}">×</button></td></tr>`; }).join('')}</tbody></table>`
      : '<div class="empty">Nenhum modelo</div>';
    document.querySelectorAll('[data-tpl]').forEach((b) => b.onclick = async () => {
      const t = (await api('/api/documents/templates')).find((x) => x.id == b.dataset.tpl); templateForm(t, load);
    });
    document.querySelectorAll('[data-del-tpl]').forEach((b) => b.onclick = async () => {
      try { await api('/api/documents/templates/' + b.dataset.delTpl, { method: 'DELETE' }); toast('Modelo removido'); load(); } catch (e) { toast(e.message, 'error'); }
    });
  };
  $('#new-tpl').onclick = () => templateForm(null, load);
  await load();
}

async function gerarDocForm(clientId, onSave) {
  const [templates, cs, client] = await Promise.all([
    api('/api/documents/templates'),
    api('/api/cases?limit=200&client_id=' + clientId).catch(() => ({ data: [] })),
    api('/api/clients/' + clientId).catch(() => null),
  ]);
  const caseList = cs.data || cs || [];
  const form = el(`<form class="form-grid">
    ${field('Modelo', 'template_id', { options: templates.map((t) => ({ v: t.id, t: t.name })) })}
    <div id="tpl-info"></div>
    ${field('Processo (opcional)', 'case_id', { options: [{ v: '', t: '—' }].concat(caseList.map((c) => ({ v: c.id, t: c.title || c.case_number }))) })}
    <div class="form-row">${field('Nº do processo (se diferente do caso)', 'numero_processo')}${field('Juízo/Vara (ex.: 3ª Vara do Trabalho de Vitória/ES)', 'juizo')}</div>
    <button type="submit" class="btn-primary">Gerar documento</button>
  </form>`);

  const APPLIES = { pf_comum: 'Pessoa Física · Justiça Comum', pj: 'Pessoa Jurídica', pf_trabalhista: 'Pessoa Física · Justiça do Trabalho' };
  const sel = form.querySelector('[name=template_id]');
  const caseSel = form.querySelector('[name=case_id]');
  const info = form.querySelector('#tpl-info');
  let userPicked = false;

  // Sugere o modelo certo conforme o caso do cliente (PJ → PJ; PF → Comum, ou
  // Trabalhista se o processo selecionado for trabalhista).
  const sugerir = () => {
    if (String(client?.tipo).toUpperCase() === 'PJ') return 'pj';
    const c = caseList.find((x) => x.id == caseSel?.value);
    if (c && c.legal_area === 'trabalhista') return 'pf_trabalhista';
    return 'pf_comum';
  };
  const aplicarSugestao = () => {
    if (userPicked) return;
    const alvo = sugerir();
    const t = templates.find((x) => x.applies_to === alvo);
    if (t) sel.value = t.id;
  };

  const renderInfo = () => {
    const t = templates.find((x) => x.id == sel.value);
    const sugerido = !userPicked && t && t.applies_to === sugerir();
    if (!t || (!t.instructions && !t.legal_basis && !t.applies_to)) { info.innerHTML = ''; return; }
    info.innerHTML = `<div style="font-size:12.5px;line-height:1.55;padding:10px 12px;border:1px solid var(--border);background:var(--surface);border-radius:var(--radius);margin:-4px 0 4px">
      ${sugerido ? '<div style="color:var(--gold);font-weight:600;margin-bottom:2px">★ Sugerido para este cliente</div>' : ''}
      ${t.applies_to ? `<div><strong>Caso:</strong> ${esc(APPLIES[t.applies_to] || t.applies_to)}</div>` : ''}
      ${t.legal_basis ? `<div><strong>Fundamentação:</strong> ${esc(t.legal_basis)}</div>` : ''}
      ${t.instructions ? `<div style="margin-top:4px;white-space:pre-wrap;color:var(--text-soft)">${esc(t.instructions)}</div>` : ''}
    </div>`;
  };

  if (sel) { sel.onchange = () => { userPicked = true; renderInfo(); }; }
  if (caseSel) caseSel.onchange = () => { aplicarSugestao(); renderInfo(); };
  aplicarSugestao(); renderInfo();

  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form)); body.client_id = clientId;
    if (!body.case_id) delete body.case_id;
    try { const doc = await api('/api/documents/generate', { method: 'POST', body: JSON.stringify(body) }); closeModal(); toast('Documento gerado'); onSave(); docViewer(doc.id, onSave); }
    catch (err) { toast(err.message, 'error'); }
  };
  openModal('Gerar documento', form);
}

// Camada de confiança (Fase 5): banner mostrando o que a IA marcou como
// pendente ("[a conferir]", "[colchete a preencher]" etc. — regra
// anti-invenção dos prompts de redação) antes da advogada ler o documento
// inteiro. pending_count/pending_examples vêm calculados pelo servidor
// (GET /api/documents/:id), direto do texto salvo.
function docConfiancaBannerHtml(doc) {
  if (!doc.content) return '';
  const n = doc.pending_count || 0;
  if (n === 0) {
    return `<div style="display:flex;align-items:center;gap:8px;padding:10px 14px;border-radius:8px;background:var(--green-soft,#e3efe4);color:var(--green,#2f7a4f);font-size:13px;margin-bottom:10px">${svgIcon('check', 'ic-xs')}<strong>Sem pendências marcadas</strong> — confira o conteúdo normalmente antes de protocolar.</div>`;
  }
  const exemplos = (doc.pending_examples || []).map((e) => `<li>${esc(e)}</li>`).join('');
  return `<div style="padding:10px 14px;border-radius:8px;background:var(--amber-soft,#f6ecd6);color:var(--amber,#9a6b12);font-size:13px;margin-bottom:10px">
    <div style="display:flex;align-items:center;gap:8px"><strong>${n} pendência${n > 1 ? 's' : ''} marcada${n > 1 ? 's' : ''} pela IA</strong> — precisa conferir antes de protocolar.</div>
    ${exemplos ? `<ul style="margin:6px 0 0;padding-left:20px">${exemplos}</ul>` : ''}
  </div>`;
}

async function docViewer(id, onSave) {
  const doc = await api('/api/documents/' + id);
  const wrap = el(`<div>
    ${docConfiancaBannerHtml(doc)}
    <textarea id="doc-content" style="width:100%;min-height:340px;font-family:Georgia,serif;line-height:1.6;white-space:pre-wrap">${doc.content || ''}</textarea>
    <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
      <button class="btn-primary" id="doc-save" style="width:auto">Salvar</button>
      <button class="btn-gold" id="doc-print">Imprimir / PDF</button>
      <button class="btn-sm" id="doc-sign">Enviar para assinatura</button>
      ${doc.status === 'assinado' ? '<button class="btn-gold" id="doc-print-signed">Baixar documento assinado</button>' : ''}
    </div>
    <div id="doc-sig" style="margin-top:14px"></div>
  </div>`);
  wrap.querySelector('#doc-save').onclick = async () => {
    try { await api('/api/documents/' + id, { method: 'PUT', body: JSON.stringify({ content: wrap.querySelector('#doc-content').value }) }); toast('Salvo'); if (onSave) onSave(); }
    catch (e) { toast(e.message, 'error'); }
  };
  const loadSigs = async () => {
    const sigs = await api(`/api/documents/${id}/signatures`).catch(() => []);
    wrap.querySelector('#doc-sig').innerHTML = sigs.length ? `
      <strong style="color:var(--navy);font-size:13px">Assinaturas</strong>
      ${sigs.map((s) => {
        const url = location.origin + '/assinar.html?token=' + s.token;
        const quem = [s.party_label, s.signer_name].filter(Boolean).join(' — ') || 'Signatário não identificado';
        return `<div class="mini-row">
          <span>${esc(quem)} ${s.status === 'assinado' ? `<br><small style="color:var(--green)">Assinado · cód. ${s.verification_code}</small>` : '<br><small style="color:var(--text-muted)">pendente</small>'}</span>
          <span>${s.status === 'assinado'
            ? `<a class="btn-sm" href="/verificar.html?codigo=${s.verification_code}" target="_blank">Termo</a>`
            : `<button class="btn-sm" data-copy="${url}">Copiar link</button> <a class="btn-sm" href="https://wa.me/?text=${encodeURIComponent((s.party_label ? s.party_label + ': ' : '') + 'assine seu documento: ' + url)}" target="_blank">WhatsApp</a>`}</span></div>`;
      }).join('')}` : '';
    wrap.querySelectorAll('[data-copy]').forEach((b) => b.onclick = () => { navigator.clipboard.writeText(b.dataset.copy); toast('Link copiado'); });
  };
  // Cada assinante tem seu próprio link, já identificado (nome/CPF travados
  // na tela de assinatura) — evita um único link genérico compartilhado entre
  // as partes, onde qualquer um podia digitar qualquer nome.
  wrap.querySelector('#doc-sign').onclick = () => {
    const form = el(`<form class="form-grid">
      ${field('Papel (ex.: Notificante, Advogada, Contratante)', 'party_label')}
      ${field('Nome completo do signatário *', 'signer_name')}
      ${field('CPF do signatário (opcional — se informado, fica travado no link)', 'signer_cpf')}
      <p class="sub">Deixando nome/CPF em branco, o link fica genérico (quem abrir preenche os próprios dados).</p>
      <label style="display:flex;gap:8px;align-items:flex-start;font-weight:400"><input type="checkbox" name="require_selfie" style="margin-top:3px"><span>Exigir selfie do signatário <small style="color:var(--text-muted)">(só registro/evidência, sem comparação facial — foto do rosto é dado sensível, peça só quando fizer sentido)</small></span></label>
      <button type="submit" class="btn-primary">Gerar link exclusivo</button>
    </form>`);
    form.onsubmit = async (e) => {
      e.preventDefault();
      const b = Object.fromEntries(new FormData(form));
      b.require_selfie = form.querySelector('[name=require_selfie]').checked;
      try {
        await api(`/api/documents/${id}/sign-request`, { method: 'POST', body: JSON.stringify(b) });
        closeModal(); toast('Link de assinatura criado'); loadSigs();
      } catch (err) { toast(err.message, 'error'); }
    };
    openModal('Novo link de assinatura', form);
  };
  loadSigs();
  // Mesmo papel timbrado + espaço de assinatura (4,5cm) usado no contrato,
  // procuração e declaração — antes esse "Imprimir/PDF" era um dump de texto
  // simples, sem timbre nem espaço reservado pra assinar.
  wrap.querySelector('#doc-print').onclick = () => {
    printDocs([{ title: doc.name, content: wrap.querySelector('#doc-content').value }]);
  };
  // Documento com todas as assinaturas concluídas — monta a assinatura de
  // verdade (a imagem que a pessoa desenhou) no lugar de cada nome no papel
  // timbrado, em vez de mostrar só o texto com espaço em branco.
  const printSignedBtn = wrap.querySelector('#doc-print-signed');
  if (printSignedBtn) printSignedBtn.onclick = async () => {
    // Abre a janela já no clique (síncrono) — no Safari do iPhone, window.open()
    // depois de um await de rede é bloqueado silenciosamente.
    const w = window.open('', '_blank');
    if (!w) { toast('Permita pop-ups para gerar o PDF', 'error'); return; }
    try {
      const sigs = await api(`/api/documents/${id}/signatures`);
      const sigMap = {};
      const assinados = sigs.filter((s) => s.status === 'assinado');
      for (const s of assinados) {
        if (s.signer_name && s.signature_image) {
          sigMap[s.signer_name.trim().toUpperCase()] = { image: s.signature_image, signedAt: s.signed_at, code: s.verification_code };
        }
      }
      printDocs([{ title: doc.name, content: wrap.querySelector('#doc-content').value, signatures: sigMap, authSigners: assinados }], w);
    } catch (e) { toast(e.message, 'error'); try { w.close(); } catch {} }
  };
  openModal(doc.name, wrap);
}

const PIECE_TYPES = [['','— Não é peça (documento comum) —'],['peticao_inicial','Petição inicial'],['contestacao','Contestação'],['replica','Réplica'],['recurso','Recurso'],['manifestacao','Manifestação'],['cumprimento_sentenca','Cumprimento de sentença'],['peticao_simples','Petição simples']].map(([v,t])=>({v,t}));

async function templateForm(tpl, onSave) {
  const cats = Object.entries(FOLDER_PT).map(([v, t]) => ({ v, t }));
  const form = el(`<form class="form-grid">
    ${field('Nome do modelo *', 'name', { value: tpl?.name || '' })}
    ${field('Categoria (pasta)', 'category', { value: tpl?.category || 'outros', options: cats })}
    ${field('Tipo de peça (para o Estagiário IA usar este modelo)', 'piece_type', { value: tpl?.piece_type || '', options: PIECE_TYPES })}
    <p style="margin:-4px 0 6px;font-size:12px;color:var(--muted,#8a8175)">Marque o tipo de peça para o Estagiário IA escolher automaticamente este modelo ao redigir a minuta desse tipo, preenchendo-o com os autos do processo.</p>
    <label>Conteúdo (use {{cliente_nome}}, {{cliente_cpf}}, {{cliente_endereco}}, {{processo_numero}}, {{advogada_nome}}, {{advogada_oab}}, {{data_extenso}})
      <textarea name="content" rows="12" style="font-family:Georgia,serif">${tpl?.content || ''}</textarea></label>
    <button type="submit" class="btn-primary">${tpl ? 'Salvar modelo' : 'Criar modelo'}</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    try {
      if (tpl) await api('/api/documents/templates/' + tpl.id, { method: 'PUT', body: JSON.stringify(body) });
      else await api('/api/documents/templates', { method: 'POST', body: JSON.stringify(body) });
      closeModal(); toast('Modelo salvo'); onSave();
    } catch (err) { toast(err.message, 'error'); }
  };
  openModal(tpl ? 'Editar modelo' : 'Novo modelo', form);
}

const margemBadge = (m) => `<span class="badge ${m >= 0 ? 'ativo' : 'vencido'}">${m}%</span>`;

async function ctrlClientes(c) {
  const rows = await api('/api/controladoria/rentabilidade/clientes');
  c.innerHTML = rows.length ? `
    <div class="card"><table><thead><tr><th>Cliente</th><th>Receita</th><th>Custo</th><th>Lucro</th><th>Margem</th></tr></thead>
    <tbody>${rows.map((r) => `<tr>
      <td><strong>${esc(r.client_name)}</strong></td><td style="color:var(--green)">${money(r.receita)}</td>
      <td style="color:var(--red)">${money(r.custo)}</td>
      <td><strong style="color:${r.lucro >= 0 ? 'var(--green)' : 'var(--red)'}">${money(r.lucro)}</strong></td>
      <td>${margemBadge(r.margem)}</td></tr>`).join('')}</tbody></table></div>`
    : '<div class="empty">Sem dados de rentabilidade ainda</div>';
}

async function ctrlProcessos(c) {
  const rows = await api('/api/controladoria/rentabilidade/processos');
  c.innerHTML = rows.length ? `
    <div class="card"><table><thead><tr><th>Processo</th><th>Receita</th><th>Custo</th><th>Lucro</th><th>Margem</th></tr></thead>
    <tbody>${rows.map((r) => `<tr>
      <td><strong>${r.case_title}</strong></td><td style="color:var(--green)">${money(r.receita)}</td>
      <td style="color:var(--red)">${money(r.custo)}</td>
      <td><strong style="color:${r.lucro >= 0 ? 'var(--green)' : 'var(--red)'}">${money(r.lucro)}</strong></td>
      <td>${margemBadge(r.margem)}</td></tr>`).join('')}</tbody></table></div>`
    : '<div class="empty">Sem dados de rentabilidade por processo ainda</div>';
}

async function ctrlCentroCusto(c) {
  const rows = await api('/api/controladoria/centro-custo');
  c.innerHTML = rows.length ? `
    <div class="card"><table><thead><tr><th>Centro de custo</th><th>Receita</th><th>Despesa</th><th>Saldo</th></tr></thead>
    <tbody>${rows.map((r) => `<tr>
      <td><strong>${r.centro}</strong></td><td style="color:var(--green)">${money(r.receita)}</td>
      <td style="color:var(--red)">${money(r.despesa)}</td>
      <td><strong style="color:${r.saldo >= 0 ? 'var(--green)' : 'var(--red)'}">${money(r.saldo)}</strong></td></tr>`).join('')}</tbody></table></div>`
    : '<div class="empty">Defina um "centro de custo" nos lançamentos para ver aqui</div>';
}

// Produtividade da equipe — o que cada pessoa fez no mês + gargalos da esteira
async function ctrlEquipe(c) {
  const mesAtual = new Date().toISOString().slice(0, 7);
  c.innerHTML = `
    <div style="display:flex;gap:10px;align-items:end;margin-bottom:14px;flex-wrap:wrap">
      <label style="font-size:13px">Mês<input type="month" id="eq-mes" value="${mesAtual}" /></label>
    </div>
    <div id="eq-out"><div class="spinner"></div></div>`;
  const load = async () => {
    const r = await api(`/api/controladoria/produtividade?month=${$('#eq-mes').value || mesAtual}`);
    const users = r.usuarios || [];
    const maxPts = users.length ? Math.max(...users.map((x) => x.pontos), 1) : 1;
    $('#eq-out').innerHTML = `
      ${users.length ? `<div class="card"><div style="padding:12px 16px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:6px"><strong style="color:var(--navy)">Ranking do mês — ${r.month}</strong><small style="color:var(--text-muted)">protocolo ${r.pontuacao?.protocolo || 25} pts · prazo cumprido ${r.pontuacao?.prazo_cumprido || 15} · movimento ${r.pontuacao?.movimento || 5} · nota ${r.pontuacao?.nota || 3} · atividade ${r.pontuacao?.evento || 1}</small></div>
        <div class="table-scroll"><table><thead><tr><th>#</th><th>Usuário</th><th>Pontos</th><th>Protocolos</th><th>Prazos cumpridos</th><th>Movimentos</th><th>Notas</th><th>Atividades</th></tr></thead>
        <tbody>${users.map((x, i) => `<tr>
          <td>${i + 1}º</td>
          <td><strong>${esc(x.usuario)}</strong>
            <div style="height:5px;background:var(--surface-2,#eee);border-radius:3px;margin-top:4px;max-width:160px"><div class="gr-cresce" style="height:100%;width:${Math.round((x.pontos / maxPts) * 100)}%;background:var(--gold);border-radius:3px"></div></div></td>
          <td><strong style="color:var(--navy-deep);font-size:15px">${x.pontos}</strong></td>
          <td>${x.protocolos ? `<strong style="color:var(--green)">${x.protocolos}</strong>` : 0}</td>
          <td>${x.prazos_cumpridos}</td><td>${x.movimentos_esteira}</td><td>${x.notas_producao}</td><td>${x.eventos_jornada}</td></tr>`).join('')}</tbody></table></div></div>`
      : '<div class="empty">Nenhuma atividade registrada neste mês</div>'}
      ${(r.gargalos || []).length ? `<div class="card" style="margin-top:14px"><div style="padding:12px 16px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Gargalos da esteira (agora)</strong></div>
        <table><thead><tr><th>Etapa</th><th>Casos parados</th><th>Mais antigo</th></tr></thead>
        <tbody>${r.gargalos.map((g) => `<tr>
          <td>${esc(rotulo(g.etapa))}</td><td>${g.casos}</td>
          <td style="color:${Number(g.mais_antigo_dias) > 10 ? 'var(--red)' : 'var(--text)'}">${g.mais_antigo_dias == null ? '—' : `${g.mais_antigo_dias} ${Number(g.mais_antigo_dias) === 1 ? 'dia' : 'dias'}`}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
  };
  $('#eq-mes').onchange = load;
  await load();
}

async function ctrlProvisao(c) {
  const [resumo, lista] = await Promise.all([
    api('/api/controladoria/provisoes/resumo'),
    api('/api/controladoria/provisoes'),
  ]);
  const cell = (t, l) => `${resumo.matriz[t][l].qtd} · ${money(resumo.matriz[t][l].total)}`;
  c.innerHTML = `
    <button class="btn-gold tab-action" id="new-prov">+ Nova provisão</button>
    <div class="kpi-grid">
      ${kpi('Ganho provisionado', money(resumo.ganho_total), 'money')}
      ${kpi('Perda provisionada', money(resumo.perda_total), 'money')}
    </div>
    <div class="card" style="margin-bottom:20px"><table><thead><tr><th>Cenário</th><th>Provável</th><th>Possível</th><th>Remoto</th></tr></thead>
      <tbody>
        <tr><td><strong style="color:var(--green)">Ganho</strong></td><td>${cell('ganho','provavel')}</td><td>${cell('ganho','possivel')}</td><td>${cell('ganho','remoto')}</td></tr>
        <tr><td><strong style="color:var(--red)">Perda</strong></td><td>${cell('perda','provavel')}</td><td>${cell('perda','possivel')}</td><td>${cell('perda','remoto')}</td></tr>
      </tbody></table></div>
    <div class="card"><div id="prov-list"></div></div>`;
  $('#prov-list').innerHTML = lista.length ? `
    <table><thead><tr><th>Processo</th><th>Cliente</th><th>Cenário</th><th>Probabilidade</th><th>Valor</th><th></th></tr></thead>
    <tbody>${lista.map((p) => `<tr>
      <td>${p.case_title || '—'}</td><td>${esc(p.client_name || '—')}</td>
      <td>${p.type === 'ganho' ? '<span class="badge ativo">ganho</span>' : '<span class="badge vencido">perda</span>'}</td>
      <td>${badge(p.likelihood)}</td><td>${money(p.value)}</td>
      <td><button class="btn-sm" data-del-prov="${p.id}">Excluir</button></td></tr>`).join('')}</tbody></table>`
    : '<div class="empty">Nenhuma provisão registrada</div>';
  document.querySelectorAll('[data-del-prov]').forEach((b) => b.onclick = async () => {
    try { await api('/api/controladoria/provisoes/' + b.dataset.delProv, { method: 'DELETE' }); toast('Provisão removida'); ctrlProvisao(c); } catch (e) { toast(e.message, 'error'); }
  });
  $('#new-prov').onclick = () => provisaoForm(() => ctrlProvisao(c));
}

async function provisaoForm(onSave) {
  const cs = await api('/api/cases?limit=200');
  const caseList = cs.data || cs;
  const form = el(`<form class="form-grid">
    ${field('Processo', 'case_id', { options: [{ v: '', t: '— (geral)' }].concat(caseList.map((c) => ({ v: c.id, t: c.title }))) })}
    ${field('Cenário', 'type', { options: [{ v: 'ganho', t: 'Ganho' }, { v: 'perda', t: 'Perda' }] })}
    ${field('Probabilidade', 'likelihood', { options: [{ v: 'provavel', t: 'Provável' }, { v: 'possivel', t: 'Possível' }, { v: 'remoto', t: 'Remoto' }] })}
    ${field('Valor *', 'value', { type: 'number' })}
    ${field('Descrição', 'description', { type: 'textarea' })}
    <button type="submit" class="btn-primary">Registrar provisão</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    if (!body.case_id) delete body.case_id;
    try { await api('/api/controladoria/provisoes', { method: 'POST', body: JSON.stringify(body) }); closeModal(); toast('Provisão registrada'); onSave(); }
    catch (err) { toast(err.message, 'error'); }
  };
  openModal('Nova provisão', form);
}

// ── Correspondente Jurídico (audiências para terceiros) ──────────────────────
async function renderCorrespondente(page) {
  page.innerHTML = `
    <div class="page-header"><div><h2>Correspondente Jurídico</h2><p class="sub">Audiências para outros escritórios — como advogado ou preposto</p></div></div>
    <div id="corr-kpis" class="kpi-grid"></div>
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
      <div class="tabs" id="corr-tabs">
        <button class="tab active" data-tab="historico">${svgIcon('chart')} Histórico</button>
        <button class="tab" data-tab="agenda">${svgIcon('calendar')} Audiências da Agenda</button>
      </div>
      <button class="btn-subtle" id="new-corr-btn" title="Lançar nova audiência">+ Audiência</button>
    </div>
    <div id="corr-content"></div>`;

  const loadKpis = async () => {
    const s = await api('/api/correspondente/summary');
    $('#corr-kpis').innerHTML =
      kpi('Agendadas', s.agendadas) + kpi('Realizadas', s.realizadas) +
      kpi('A receber', money(s.a_receber), 'money') + kpi('Recebido', money(s.recebido), 'money') +
      kpi('Previsto total', money(s.previsto), 'money');
  };

  // TAB: Histórico (tabela com filtros)
  const showHistorico = async () => {
    const c = $('#corr-content');
    const solicitantes = await api('/api/correspondente/solicitantes').catch(() => []);
    const pagadores = [...new Set(solicitantes.map((s) => s.payer_name).filter(Boolean))].sort();
    c.innerHTML = `
      <div class="form-section" style="margin-bottom:16px">
        <div style="display:flex;gap:16px;flex-wrap:wrap;align-items:end">
          <div><div class="section-header" style="margin-bottom:4px">${svgIcon('search', 'ic-inline')} Status</div>
            <select id="corr-filter" style="min-width:200px">
              <option value="">Todas</option>
              <option value="agendada">Agendadas</option>
              <option value="realizada">Realizadas</option>
              <option value="faturada">Faturadas</option>
              <option value="paga">Pagas</option>
              <option value="cancelada">Canceladas</option>
            </select></div>
          <div><div class="section-header" style="margin-bottom:4px">${svgIcon('users', 'ic-inline')} Pagador</div>
            <div id="corr-pagador-wrap"></div></div>
          <button class="btn-gold btn-sm" type="button" id="corr-guia">${svgIcon('banknote', 'ic-inline')} Guia de cobrança</button>
        </div>
      </div>
      <div class="card"><div id="corr-table"></div></div>`;
    $('#corr-pagador-wrap').appendChild(multiSelectDropdown('corr-pagador', pagadores, { placeholder: 'Todos os pagadores' }));

    let corrPeriodo = { de: '', ate: '' };
    tableTools(page.querySelector('.card:last-child'), {
      onPeriod: (de, ate) => { corrPeriodo = { de, ate }; loadHistorico(); },
      findTable: () => page.querySelector('#corr-table table'), filename: 'correspondente',
    });
    const rowHtml = (h, cancelada) => {
      const acoes = [];
      if (h.status === 'agendada') acoes.push(`<button class="btn-sm" data-st="${h.id}" data-to="realizada">Realizada</button>`);
      if (h.status === 'realizada') acoes.push(`<button class="btn-sm" data-st="${h.id}" data-to="faturada">Faturar</button>`);
      if (h.status === 'faturada') acoes.push(`<button class="btn-sm" data-st="${h.id}" data-to="paga">Receber</button>`);
      if (h.status === 'paga') acoes.push(`<button class="btn-sm" data-st="${h.id}" data-to="faturada" title="Desfazer recebimento">Desfazer</button>`);
      if (!['paga', 'cancelada'].includes(h.status)) acoes.push(`<button class="btn-sm" data-st="${h.id}" data-to="cancelada">Cancelar</button>`);
      acoes.push(`<button class="btn-sm" data-editar="${h.id}" title="Editar">${svgIcon('edit', 'ic-xs')}</button>`);
      acoes.push(`<button class="btn-sm" data-excluir="${h.id}" title="Excluir permanentemente" style="color:var(--red,#c0392b)">${svgIcon('trash', 'ic-xs')}</button>`);
      return `<tr data-ver="${h.id}" style="cursor:pointer">
        <td>${fmtDateTime(h.hearing_datetime)}<br><small style="color:var(--text-muted)">${h.comarca || ''}</small></td>
        <td>${h.role === 'preposto' ? 'Preposto' : 'Advogado'}</td>
        <td>${esc(h.process_number || '—')}<br><small style="color:var(--text-muted)">${h.requesting_office || ''}</small></td>
        <td>${h.payer_name}<br><small style="color:var(--text-muted)">${h.payer_type}${h.payer_document ? ' · ' + h.payer_document : ''}</small></td>
        <td>${money(h.value)}</td><td>${badge(h.status)}</td>
        <td style="white-space:nowrap" onclick="event.stopPropagation()">${acoes.join(' ')}</td></tr>`;
    };
    let rowsCache = [];
    const wireRowActions = () => {
      document.querySelectorAll('[data-st]').forEach((b) => b.onclick = async (e) => {
        e.stopPropagation();
        try { await api(`/api/correspondente/${b.dataset.st}/status`, { method: 'PATCH', body: JSON.stringify({ status: b.dataset.to }) }); toast('Status atualizado'); loadKpis(); loadHistorico(); }
        catch (err) { toast(err.message, 'error'); }
      });
      document.querySelectorAll('[data-editar]').forEach((b) => b.onclick = (e) => {
        e.stopPropagation();
        const h = rowsCache.find((r) => String(r.id) === b.dataset.editar);
        if (!h) return;
        correspondenteForm(() => { loadKpis(); loadHistorico(); }, {
          id: h.id, hearing_datetime: utcParaInputLocal(h.hearing_datetime),
          role: h.role, process_number: h.process_number, comarca: h.comarca, vara: h.vara, location: h.location,
          requesting_office: h.requesting_office, payer_name: h.payer_name, payer_type: h.payer_type, payer_document: h.payer_document,
          value: h.value, due_date: h.due_date ? String(h.due_date).slice(0, 10) : '', notes: h.notes,
        });
      });
      document.querySelectorAll('[data-excluir]').forEach((b) => b.onclick = async (e) => {
        e.stopPropagation();
        const h = rowsCache.find((r) => String(r.id) === b.dataset.excluir);
        const ok = await uiConfirm(`Excluir permanentemente a audiência de ${h?.payer_name || 'pagador'} em ${fmtDateTime(h?.hearing_datetime)}?\n\nEsta ação não pode ser desfeita.`);
        if (!ok) return;
        try { await api(`/api/correspondente/${b.dataset.excluir}`, { method: 'DELETE' }); toast('Audiência excluída'); loadKpis(); loadHistorico(); }
        catch (err) { toast(err.message, 'error'); }
      });
      document.querySelectorAll('[data-ver]').forEach((tr) => tr.onclick = () => {
        const h = rowsCache.find((r) => String(r.id) === tr.dataset.ver);
        if (h) correspondenteDetailModal(h);
      });
    };
    const loadHistorico = async () => {
      const filtro = $('#corr-filter').value;
      const pagadoresSel = Array.from($('#corr-pagador').selectedOptions).map((o) => o.value);
      const q = filtro ? '?status=' + filtro : '';
      let rows = await api('/api/correspondente' + q);
      rows = rows.filter((r) => {
        const d = r.hearing_datetime ? String(r.hearing_datetime).slice(0, 10) : '';
        if (corrPeriodo.de && (!d || d < corrPeriodo.de)) return false;
        if (corrPeriodo.ate && (!d || d > corrPeriodo.ate)) return false;
        if (pagadoresSel.length && !pagadoresSel.includes(r.payer_name)) return false;
        return true;
      });
      rowsCache = rows;
      const tableOf = (list) => `<table><thead><tr><th>Data/hora</th><th>Atuação</th><th>Processo</th><th>Pagador</th><th>Valor</th><th>Status</th><th></th></tr></thead>
        <tbody>${list.map((h) => rowHtml(h)).join('')}</tbody></table>`;

      if (filtro) {
        $('#corr-table').innerHTML = rows.length ? tableOf(rows) : '<div class="empty">Nenhuma audiência registrada</div>';
      } else {
        const ativas = rows.filter((r) => r.status !== 'cancelada');
        const canceladas = rows.filter((r) => r.status === 'cancelada');
        $('#corr-table').innerHTML = `
          ${ativas.length ? tableOf(ativas) : '<div class="empty">Nenhuma audiência registrada</div>'}
          ${canceladas.length ? `<details style="margin-top:14px">
            <summary style="cursor:pointer;color:var(--text-muted);padding:8px 0;font-size:13px">Canceladas (${canceladas.length}) — não entram nos totais</summary>
            <div style="margin-top:8px">${tableOf(canceladas)}</div>
          </details>` : ''}`;
      }
      wireRowActions();
    };
    $('#corr-filter').onchange = loadHistorico;
    $('#corr-pagador').onchange = loadHistorico;
    $('#corr-guia').onclick = () => {
      const pendentes = rowsCache.filter((r) => ['agendada', 'realizada', 'faturada'].includes(r.status));
      if (!pendentes.length) { toast('Nenhuma audiência pendente de recebimento nesse filtro', 'error'); return; }
      const total = pendentes.reduce((s, r) => s + Number(r.value || 0), 0);
      const pagadoresSel = Array.from($('#corr-pagador').selectedOptions).map((o) => o.value);
      const linhas = pendentes.map((r) => `<tr>
        <td>${fmtDateTime(r.hearing_datetime)}</td>
        <td>${esc(r.process_number || '—')}</td>
        <td>${esc(r.comarca || '—')}</td>
        <td style="font-size:13.5pt;font-weight:600">${esc(r.payer_name || '—')}</td>
        <td style="text-align:right">${money(r.value)}</td></tr>`).join('');
      const html = `
        <table style="width:100%;border-collapse:collapse;margin-top:8px">
          <thead><tr style="border-bottom:2px solid #c19a4e"><th style="text-align:left;padding:6px 4px">Data</th><th style="text-align:left;padding:6px 4px">Processo</th><th style="text-align:left;padding:6px 4px">Comarca</th><th style="text-align:left;padding:6px 4px">Pagador</th><th style="text-align:right;padding:6px 4px">Valor</th></tr></thead>
          <tbody>${linhas}</tbody>
          <tfoot><tr style="border-top:2px solid #c19a4e;font-weight:700"><td colspan="4" style="padding:8px 4px">Total pendente</td><td style="text-align:right;padding:8px 4px">${money(total)}</td></tr></tfoot>
        </table>
        <div style="margin-top:18px;padding:12px 16px;background:#f4f1ea;border-radius:8px">
          <strong style="color:#1f3047">Dados para pagamento (PIX)</strong>
          <div style="margin-top:4px">Chave PIX (CPF): <strong>13451070723</strong></div>
          <div>Banco: Nubank</div>
          <div>Titular: Leticia Elias Barros</div>
        </div>
        <p style="margin-top:14px;font-size:10.5pt;color:#6b6252">Favor efetuar o pagamento referente às audiências de correspondente acima. Qualquer dúvida, estamos à disposição.</p>
        <p style="margin-top:8px;font-size:10.5pt;color:#6b6252"><strong>Confira sempre o nome do titular antes de transferir.</strong> Não nos responsabilizamos por valores enviados por engano para contas de terceiros — utilize somente a chave PIX informada acima.</p>`;
      printBranded('Guia de Recebimento — Correspondente Jurídico', pagadoresSel.length ? `${pagadoresSel.length === 1 ? 'Pagador' : 'Pagadores'}: ${pagadoresSel.join(', ')}` : 'Todos os pagadores', html);
    };
    await loadHistorico();
  };

  // TAB: Audiências da Agenda (pendências)
  const showAgenda = async () => {
    const c = $('#corr-content');
    const pend = await api('/api/correspondente/agenda-pendencias').catch(() => []);
    c.innerHTML = pend.length ? `
      <div class="form-section" style="border:1px solid var(--gold)">
        <div class="section-header">${svgIcon('calendar', 'ic-inline')} Eventos do Google Calendar</div>
        <p class="sub" style="margin-bottom:12px">Clique em "É correspondente" para registrar como audiência, ou "É do cliente" para vincular à ficha.</p>
        ${pend.map((e) => `<div class="mini-row" style="background:var(--surface-2);padding:12px;border-radius:8px;margin-bottom:8px">
          <span><strong>${esc(e.title)}</strong><br><small style="color:var(--text-muted)">${fmtDateTime(e.start_datetime)} ${e.location ? '· ' + e.location : ''}</small></span>
          <span style="white-space:nowrap;display:flex;gap:6px">
            <button class="btn-sm" data-pend-corr="${e.id}" data-dt="${e.start_datetime}">✓ Correspondente</button>
            <button class="btn-sm" data-pend-cli="${e.id}">${svgIcon('users')} Cliente</button></span></div>`).join('')}
      </div>` : '<div class="empty">Nenhuma audiência da agenda para classificar</div>';

    document.querySelectorAll('[data-pend-corr]').forEach((b) => b.onclick = () => {
      const dt = new Date(b.dataset.dt); const local = new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      correspondenteForm(() => showAgenda(), { hearing_datetime: local, calendar_event_id: b.dataset.pendCorr });
    });
    document.querySelectorAll('[data-pend-cli]').forEach((b) => b.onclick = () => clientPicker(async (clientId) => {
      try { await api(`/api/correspondente/agenda-pendencias/${b.dataset.pendCli}/cliente`, { method: 'POST', body: JSON.stringify({ client_id: clientId }) }); toast('Audiência vinculada ao cliente'); await showAgenda(); }
      catch (e) { toast(e.message, 'error'); }
    }));
  };

  // Switch entre abas
  document.querySelectorAll('#corr-tabs .tab').forEach((tab) => {
    tab.onclick = async () => {
      document.querySelectorAll('#corr-tabs .tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      const tabName = tab.dataset.tab;
      if (tabName === 'historico') await showHistorico();
      else if (tabName === 'agenda') await showAgenda();
    };
  });

  $('#new-corr-btn').onclick = () => correspondenteForm(() => renderCorrespondente(page));

  await loadKpis();
  await showHistorico();
}

async function clientPicker(onPick) {
  const clients = await api('/api/clients?limit=2000');
  const form = el(`<form class="form-grid">
    ${field('Cliente', 'client_id', { options: clients.data.map((c) => ({ v: c.id, t: c.name })) })}
    <button type="submit" class="btn-primary">Vincular</button>
  </form>`);
  form.onsubmit = (e) => { e.preventDefault(); closeModal(); onPick(form.querySelector('[name=client_id]').value); };
  openModal('Vincular à ficha do cliente', form);
}

// Bloco com a movimentação/intimação na ÍNTEGRA (rolável, sem corte) + metadados.
function movementFullBlock(d) {
  const full = d.movement_full || d.movement_text || '(sem texto)';
  // movement_metadata pode vir como objeto (mysql2 JSON) ou string.
  let meta = d.movement_metadata;
  if (typeof meta === 'string') { try { meta = JSON.parse(meta); } catch { meta = null; } }
  meta = meta || {};

  const linha = [
    d.process_number ? `Processo ${esc(d.process_number)}` : '',
    d.movement_date ? `· ${fmtDate(d.movement_date)}` : '',
    d.movement_source ? `· ${esc(d.movement_source)}` : '',
  ].filter(Boolean).join(' ');

  // Partes (nome — polo), advogado intimado, tipo/órgão/classe e link do PJe.
  const parties = Array.isArray(meta.parties) ? meta.parties : [];
  const partesHtml = parties.length
    ? `<div><strong>Partes:</strong> ${parties.map((p) => `${esc(p.nome)}${p.polo ? ` <span style="color:var(--text-muted)">(${esc(p.polo)})</span>` : ''}`).join('; ')}</div>`
    : '';
  const campo = (rotulo, valor) => valor ? `<div><strong>${rotulo}:</strong> ${esc(valor)}</div>` : '';
  const linkHtml = meta.link
    ? `<div><a href="${esc(meta.link)}" target="_blank" rel="noopener" style="color:var(--gold)">Abrir no PJe/tribunal ↗</a></div>`
    : '';
  const fichaHtml = [
    campo('Tipo', meta.tipoComunicacao),
    campo('Órgão/Vara', meta.orgao),
    campo('Classe', meta.classe),
    partesHtml,
    linkHtml,
  ].filter(Boolean).join('');

  return `
    ${linha ? `<div style="font-size:12px;color:var(--text-muted);margin-bottom:6px">${linha}</div>` : ''}
    ${fichaHtml ? `<div style="font-size:12.5px;line-height:1.6;margin-bottom:8px;padding:8px 10px;border:1px solid var(--border);border-radius:var(--radius);background:var(--surface)">${fichaHtml}</div>` : ''}
    <div style="font-size:13px;color:var(--text);line-height:1.5;white-space:pre-wrap;word-break:break-word;max-height:42vh;overflow:auto;border:1px solid var(--border);border-radius:var(--radius);padding:12px;background:var(--surface)">${esc(full)}</div>`;
}

// Modal somente-leitura: ver a movimentação completa sem entrar no fluxo de confirmar.
function showMovementFull(d) {
  if (!d) return;
  openModal('Movimentação na íntegra', el(`<div>${movementFullBlock(d)}</div>`));
}

// Prazo detectado: data limite já calculada pela regra fixa (prazoIntimacao.ts),
// "protocolar até" (1 dia útil antes) e como a data foi contada.
function ddAnalise(d) {
  if (!d || !d.analise) return null;
  if (typeof d.analise === 'object') return d.analise;
  try { return JSON.parse(d.analise); } catch { return null; }
}
// Datas "AAAA-MM-DD" sem passar por Date: new Date('2026-12-01') no fuso de
// Brasília vira 30/11 — num prazo, isso é um dia a menos na tela.
const ddDataBr = (s) => s ? String(s).slice(0, 10).split('-').reverse().join('/') : '—';
function ddPrazoHtml(d) {
  const a = ddAnalise(d);
  if (!a) return `<div class="dd-item-suggest">Sugestão: <strong>${esc(d.suggested_type || '—')}</strong> · ${d.suggested_days || '?'} dias</div>`;
  if (a.categoria !== 'prazo') {
    return `<div class="dd-item-suggest"><strong style="color:var(--warning, #b54708)">Revisão humana</strong> · ${esc(a.ato)}<br><span class="sub">${esc(a.providencia)}</span><br><span class="sub">${esc(a.explicacao)}</span></div>`;
  }
  return `<div class="dd-item-suggest"><strong>${esc(a.ato)}</strong> · ${a.dias} dias ${a.diasUteis ? 'úteis' : 'corridos'}
    · data limite <strong>${ddDataBr(a.termoFinal)}</strong> · protocolar até <strong style="color:var(--danger, #b42318)">${ddDataBr(a.protocolarAte)}</strong>
    ${(a.alertas || []).map((t) => `<br><span class="sub">${svgIcon('alert')} ${esc(t)}</span>`).join('')}
    <br><span class="sub">${esc(a.explicacao)}</span></div>`;
}

async function confirmDeadlineForm(d, onSave) {
  const start = d.start_date ? new Date(d.start_date).toISOString().slice(0, 10) : '';
  const form = el(`<form class="form-grid">
    ${movementFullBlock(d)}
    ${field('Tipo de prazo', 'deadline_type', { value: d.suggested_type || '' })}
    ${ddPrazoHtml(d)}
    <div class="form-row">${field('Dias (úteis)', 'days', { type: 'number', value: d.suggested_days || 15 })}${field('Data da publicação', 'start_date', { type: 'date', value: start })}</div>
    <p class="sub">A contagem começa no dia útil seguinte à publicação, em dias úteis, com feriados e recesso. Se o processo tiver caso vinculado, entra automaticamente nos alertas (30/15/7/3/1 dia).</p>
    <button type="submit" class="btn-primary">Confirmar prazo</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const r = await api(`/api/prazos-detectados/${d.id}/confirmar`, { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      closeModal(); toast(`Prazo confirmado: ${fmtDate(r.due_date)}${r.linked_to_case ? ' (alertas ativos)' : ''}`); onSave();
    } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Confirmar prazo', form);
}

async function correspondenteFormHtml(prefill = {}) {
  const solicitantes = await api('/api/correspondente/solicitantes').catch(() => []);
  const solOpts = [{ v: '', t: '— Novo solicitante —' }].concat(
    solicitantes.map((s, i) => ({ v: String(i), t: `${s.payer_name}${s.requesting_office ? ' — ' + s.requesting_office : ''}${s.usos > 1 ? ` (${s.usos}x)` : ''}` }))
  );
  return `<form class="form-grid form-pro-max" id="corresp-form">
    <div class="form-section">
      <div class="section-header">${svgIcon('calendar', 'ic-inline')} Quando</div>
      <div class="form-row">${field('Data e hora *', 'hearing_datetime', { type: 'datetime-local', value: prefill.hearing_datetime || '' })}${field('Atuação', 'role', { options: [{ v: 'advogado', t: 'Advogado' }, { v: 'preposto', t: 'Preposto' }] })}</div>
    </div>

    <div class="form-section">
      <div class="section-header">${svgIcon('scale', 'ic-inline')} Processo</div>
      <div class="form-row">${field('Número do processo', 'process_number')}${field('Comarca', 'comarca')}</div>
      <div class="form-row">${field('Vara', 'vara')}${field('Fórum / link', 'location')}</div>
    </div>

    <div class="form-section">
      <div class="section-header">${svgIcon('users', 'ic-inline')} Quem pagou</div>
      ${solicitantes.length ? field('Repetir solicitante já usado', 'sol_pick', { options: solOpts }) : ''}
      ${field('Escritório/advogado contratante', 'requesting_office')}
      <div class="form-row">${field('Pagador (empresa ou pessoa) *', 'payer_name', { style: 'grid-column: 1 / -1;' })}${field('Tipo', 'payer_type', { options: [{ v: 'PJ', t: 'PJ' }, { v: 'PF', t: 'PF' }] })}</div>
      ${field('CNPJ/CPF', 'payer_document')}
    </div>

    <div class="form-section">
      <div class="section-header">${svgIcon('banknote', 'ic-inline')} Pagamento</div>
      <div class="form-row">${field('Valor da audiência *', 'value', { type: 'number' })}${field('Vencimento', 'due_date', { type: 'date' })}</div>
      ${field('Observações', 'notes', { type: 'textarea' })}
    </div>

    <button type="submit" class="btn-primary btn-large">✓ Registrar audiência</button>
  </form>`;
}

async function attachCorrespondenteFormHandlers(onSave, prefill = {}) {
  const form = $('#corresp-form');
  const solicitantes = await api('/api/correspondente/solicitantes').catch(() => []);
  const pick = form.querySelector('[name=sol_pick]');
  if (pick) pick.onchange = () => {
    const s = solicitantes[Number(pick.value)];
    if (!s) return;
    const set = (n, v) => { const inp = form.querySelector(`[name=${n}]`); if (inp) inp.value = v || ''; };
    set('requesting_office', s.requesting_office);
    set('payer_name', s.payer_name);
    set('payer_type', s.payer_type || 'PJ');
    set('payer_document', s.payer_document);
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    delete body.sol_pick;
    if (prefill.calendar_event_id) body.calendar_event_id = prefill.calendar_event_id;
    try { await api('/api/correspondente', { method: 'POST', body: JSON.stringify(body) });
      toast('Audiência registrada'); form.reset(); onSave(); }
    catch (err) { toast(err.message, 'error'); }
  };
}

async function correspondenteForm(onSave, prefill = {}) {
  const editing = !!prefill.id;
  const form = el(`<form class="form-grid">${await correspondenteFormHtml(prefill)}</form>`);
  if (editing) {
    const btn = form.querySelector('button[type=submit]');
    if (btn) btn.textContent = '✓ Salvar alterações';
    ['process_number', 'comarca', 'vara', 'location', 'requesting_office', 'payer_name', 'payer_type', 'payer_document', 'value', 'due_date', 'notes'].forEach((n) => {
      const inp = form.querySelector(`[name=${n}]`);
      if (inp && prefill[n] != null) inp.value = prefill[n];
    });
  }
  const solicitantes = await api('/api/correspondente/solicitantes').catch(() => []);
  const pick = form.querySelector('[name=sol_pick]');
  if (pick) pick.onchange = () => {
    const s = solicitantes[Number(pick.value)];
    if (!s) return;
    const set = (n, v) => { const inp = form.querySelector(`[name=${n}]`); if (inp) inp.value = v || ''; };
    set('requesting_office', s.requesting_office);
    set('payer_name', s.payer_name);
    set('payer_type', s.payer_type || 'PJ');
    set('payer_document', s.payer_document);
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    delete body.sol_pick;
    if (prefill.calendar_event_id) body.calendar_event_id = prefill.calendar_event_id;
    try {
      if (editing) {
        await api(`/api/correspondente/${prefill.id}`, { method: 'PUT', body: JSON.stringify(body) });
        closeModal(); toast('Audiência atualizada'); onSave();
      } else {
        await api('/api/correspondente', { method: 'POST', body: JSON.stringify(body) });
        closeModal(); toast('Audiência registrada e agendada'); onSave();
      }
    }
    catch (err) { toast(err.message, 'error'); }
  };
  openModal(editing ? 'Editar audiência de correspondente' : 'Nova audiência de correspondente', form);
}

function correspondenteDetailModal(h) {
  const linha = (label, valor) => valor ? `<div style="padding:8px 0;border-bottom:1px solid var(--border,#eee)"><small style="color:var(--text-muted);font-size:12px">${label}</small><div>${valor}</div></div>` : '';
  const body = el(`<div>
    ${linha('Data/hora da audiência', fmtDateTime(h.hearing_datetime))}
    ${linha('Atuação', h.role === 'preposto' ? 'Preposto' : 'Advogado')}
    ${linha('Status', badge(h.status))}
    ${linha('Processo', h.process_number)}
    ${linha('Comarca / Vara', [h.comarca, h.vara].filter(Boolean).join(' — '))}
    ${linha('Fórum / link', h.location)}
    ${linha('Escritório/advogado contratante', h.requesting_office)}
    ${linha('Pagador', `${h.payer_name || ''} (${h.payer_type || ''})${h.payer_document ? ' · ' + h.payer_document : ''}`)}
    ${linha('Valor', money(h.value))}
    ${linha('Vencimento', h.due_date ? fmtDate(h.due_date) : '')}
    ${linha('Pago em', h.paid_at ? fmtDate(h.paid_at) : '')}
    ${linha('Observações', h.notes ? esc(h.notes).replace(/\n/g, '<br>') : '')}
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
      <button class="btn-sm" id="corr-det-editar">${svgIcon('edit', 'ic-xs')} Editar</button>
    </div>
  </div>`);
  body.querySelector('#corr-det-editar').onclick = () => {
    closeModal();
    correspondenteForm(() => renderCorrespondente($('#page')), {
      id: h.id, hearing_datetime: h.hearing_datetime ? String(h.hearing_datetime).replace(' ', 'T').slice(0, 16) : '',
      role: h.role, process_number: h.process_number, comarca: h.comarca, vara: h.vara, location: h.location,
      requesting_office: h.requesting_office, payer_name: h.payer_name, payer_type: h.payer_type, payer_document: h.payer_document,
      value: h.value, due_date: h.due_date ? String(h.due_date).slice(0, 10) : '', notes: h.notes,
    });
  };
  openModal('Detalhes da audiência', body);
}

const INTAKE_AREAS = [['trabalhista', 'Trabalhista'], ['civel', 'Cível'], ['familia', 'Família'], ['previdenciario', 'Previdenciário'], ['consumidor', 'Consumidor'], ['gestante', 'Gestante'], ['outro', 'Outro']].map(([v, t]) => ({ v, t }));

// Painel de conexão do Gmail da parceria (Fase 2 — busca automática + Drive).
async function loadInboxPanel(onChange) {
  const box = $('#parc-inbox');
  if (!box) return;
  const st = await api('/api/email-intake/integration').catch(() => ({ connected: false }));
  if (!st.connected) {
    box.innerHTML = `<div class="card" style="margin-bottom:14px;padding:12px 14px;display:flex;justify-content:space-between;align-items:center;gap:10px">
      <div style="font-size:13px">${svgIcon('mail')} <strong>Busca automática por e-mail</strong> — conecte o Gmail que recebe os e-mails da Infinity para o CRM buscar sozinho e guardar os anexos no Drive.</div>
      <button class="btn-gold btn-sm" id="inbox-connect">Conectar Gmail da parceria</button></div>`;
    $('#inbox-connect').onclick = async () => {
      try { const { url } = await api('/api/email-intake/integration/auth-url'); window.location.href = url; }
      catch (e) { toast(e.message, 'error'); }
    };
    return;
  }
  const last = st.last_sync ? new Date(st.last_sync).toLocaleString('pt-BR') : 'nunca';
  box.innerHTML = `<div class="card" style="margin-bottom:14px;padding:12px 14px">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
${st.expirada ? `<div style="margin-top:8px;padding:8px 10px;border-radius:6px;background:var(--red-bg);color:var(--red);font-size:12.5px;font-weight:600;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">${svgIcon('alert')} A conexão com o Google expirou — nada está sendo buscado. <button class="btn-gold btn-sm" id="inbox-reconnect">Reconectar</button></div>` : ''}
      <div style="font-size:13px">${svgIcon('mail')} Gmail conectado: <strong>${esc(st.google_email || '—')}</strong> · remetente <code>${esc(st.sender_filter || '')}</code> · última busca: ${last} ${st.active ? '' : '<span style="color:var(--red)">(pausado)</span>'}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn-gold btn-sm" id="inbox-sync">${svgIcon('refresh')} Buscar agora</button><button class="btn-sm" id="inbox-sync-reset" title="Apaga o last_sync e rebusca desde o início do dia">${svgIcon('refresh')} Rebuscar desde hoje</button><button class="btn-sm" id="inbox-sync-old" title="Recupera e-mails antigos do parceiro (últimos 30 dias)">${svgIcon('download')} Buscar e-mails antigos (30 dias)</button><button class="btn-sm" id="inbox-perm">${svgIcon('key')} Atualizar permissões</button><button class="btn-sm" id="inbox-disc">Desconectar</button></div>
      <div style="display:flex;gap:6px;margin-top:8px;align-items:center;flex-wrap:wrap">
        <input id="inbox-diag-term" placeholder="não achou? digite o nome do cliente (ex.: Ilma)" style="flex:1;min-width:200px;font-size:13px">
        <button class="btn-sm" id="inbox-diag">${svgIcon('search')} Diagnosticar</button>
      </div>
      <div id="inbox-diag-out" style="margin-top:8px"></div>
    </div></div>`;
  const diagBtn = $('#inbox-diag');
  if (diagBtn) diagBtn.onclick = async () => {
    const term = $('#inbox-diag-term').value.trim();
    if (!term) return;
    const out = $('#inbox-diag-out'); out.innerHTML = '<div class="spinner"></div>';
    try {
      const d = await api('/api/email-intake/integration/diagnose', { method: 'POST', body: JSON.stringify({ term }) });
      const linhas = (d.encontrados || []).map((e) => `
        <div class="mini-row" style="padding:6px 0;align-items:center">
          <span><strong>${esc(e.de)}</strong><br><small style="color:var(--text-muted)">${esc(e.assunto)} · ${esc(e.data)}</small></span>
          <span style="display:flex;gap:6px;align-items:center">
            <span style="font-size:11px;font-weight:600;padding:2px 8px;border-radius:10px;background:${e.bate_filtro ? 'var(--green,#1e8e5a)' : 'var(--red,#c0392b)'};color:#fff">${e.bate_filtro ? 'bate o filtro' : 'NÃO bate'}</span>
            ${e.ja_importado
              ? '<span style="font-size:11px;color:var(--text-muted)">já na fila</span>'
              : `<button class="btn-sm btn-gold" data-import-msg="${e.id}">Importar</button>`}
          </span>
        </div>`).join('');
      out.innerHTML = `
        <div class="card" style="padding:12px 14px;font-size:13px">
          <div>Conta conectada: <code>${esc(d.conta_conectada)}</code> · filtro de remetente: <code>${esc(d.filtro_remetente || '(vazio)')}</code></div>
          ${d.encontrados.length ? linhas
            : '<div class="empty" style="margin-top:6px">Nenhum e-mail com esse termo na conta conectada. Talvez esteja em OUTRA conta do Gmail.</div>'}
          ${d.encontrados.length && !d.encontrados.some((e) => e.bate_filtro)
            ? '<div style="margin-top:8px;background:#fff4e5;border-left:3px solid var(--gold,#c9a227);padding:8px 10px;border-radius:4px">O e-mail existe, mas o remetente <strong>não bate</strong> com o filtro. Clique em <strong>Importar</strong> para trazê-lo mesmo assim — depois confirme na fila para criar o caso.</div>'
            : ''}
        </div>`;
      out.querySelectorAll('[data-import-msg]').forEach((b) => {
        b.onclick = async () => {
          b.disabled = true; b.textContent = 'Importando...';
          try {
            const r = await api('/api/email-intake/integration/import-message', { method: 'POST', body: JSON.stringify({ message_id: b.dataset.importMsg }) });
            toast(r.ja_importado ? 'Esse e-mail já estava na fila' : 'E-mail importado! Confira na fila abaixo e confirme.');
            onChange();
          } catch (e) { toast(e.message, 'error'); b.disabled = false; b.textContent = 'Importar'; }
        };
      });
    } catch (e) { out.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  };
  const permBtn = $('#inbox-perm');
  if (permBtn) permBtn.onclick = async () => {
    try { const { url } = await api('/api/email-intake/integration/auth-url'); window.location.href = url; }
    catch (e) { toast(e.message, 'error'); }
  };
  $('#inbox-sync').onclick = async () => {
    const b = $('#inbox-sync'); b.disabled = true; b.textContent = 'Buscando...';
    try { const r = await api('/api/email-intake/integration/sync', { method: 'POST', body: '{}' }); toast(`Busca concluída · ${r.imported} ${plural(r.imported, 'novo(s)', { semNumero: true })}`); onChange(); }
    catch (e) { toast(e.message, 'error'); b.disabled = false; b.textContent = 'Buscar agora'; }
  };
  $('#inbox-sync-reset').onclick = async () => {
    if (!await uiConfirm('Isso apaga o histórico de última busca e re-sincroniza desde o início de hoje.\nE-mails já importados serão ignorados automaticamente. Continuar?')) return;
    const b = $('#inbox-sync-reset'); b.disabled = true; b.textContent = 'Rebuscando...';
    try { const r = await api('/api/email-intake/integration/sync', { method: 'POST', body: JSON.stringify({ reset_sync: true }) }); toast(`Rebusca concluída · ${r.imported} ${plural(r.imported, 'novo(s)', { semNumero: true })}`); onChange(); }
    catch (e) { toast(e.message, 'error'); }
    finally { b.disabled = false; b.textContent = 'Rebuscar desde hoje'; }
  };
  const oldBtn = $('#inbox-sync-old');
  if (oldBtn) oldBtn.onclick = async () => {
    if (!await uiConfirm('Buscar e-mails do parceiro dos ÚLTIMOS 30 DIAS?\nÚtil para recuperar casos antigos que não entraram na fila (ex.: chegados no início do mês).\nOs já importados são ignorados. Continuar?')) return;
    oldBtn.disabled = true; oldBtn.textContent = 'Buscando 30 dias...';
    try {
      const r = await api('/api/email-intake/integration/sync', { method: 'POST', body: JSON.stringify({ since_days: 30 }) });
      toast(`Busca retroativa concluída · ${r.imported} ${plural(r.imported, 'novo(s)', { semNumero: true })} na fila`);
      onChange();
    } catch (e) { toast(e.message, 'error'); }
    finally { oldBtn.disabled = false; oldBtn.textContent = 'Buscar e-mails antigos (30 dias)'; }
  };
  $('#inbox-disc').onclick = async () => {
    if (!await uiConfirm('Desconectar o Gmail da parceria?')) return;
    try { await api('/api/email-intake/integration/disconnect', { method: 'POST', body: '{}' }); toast('Desconectado'); onChange(); }
    catch (e) { toast(e.message, 'error'); }
  };
}

// ── Central de andamentos (17/11/2026) ──────────────────────────────────────
const AND_TIPO_COR = {
  'Sentença': 'background:var(--red-bg);color:var(--red)', 'Acórdão': 'background:var(--red-bg);color:var(--red)',
  'Trânsito em julgado': 'background:var(--red-bg);color:var(--red)',
  'Decisão': 'background:var(--amber-bg);color:var(--amber)', 'Citação': 'background:var(--amber-bg);color:var(--amber)',
  'Audiência': 'background:var(--green-bg);color:var(--green)',
  'Intimação': 'background:#eef2f8;color:var(--navy)', 'Despacho': 'background:#eef2f8;color:var(--navy)',
};
const AND_QUEM = {
  advogada: { rotulo: 'Para decidir', cor: 'background:var(--red-bg,#fdecec);color:var(--red)' },
  equipe: { rotulo: 'Equipe', cor: 'background:var(--gold-soft,#efe3c8);color:var(--navy)' },
};
const AND_TIPOS = ['Sentença', 'Acórdão', 'Decisão', 'Despacho', 'Intimação', 'Citação', 'Audiência', 'Trânsito em julgado', 'Juntada', 'Andamento'];

async function andamentosCaixa(box, aoMudar) {
  // "Precisa de você" primeiro (23/12/2026): de ~1.800 andamentos por mês, só ~200 pedem
  // decisão da advogada; o resto é rotina do cartório ou tarefa da equipe (quemPrecisaAgir).
  const st = { situacao: 'precisa_agir', q: '', tipo: '' };
  box.innerHTML = `
    <div class="toolbar">
      <div id="and-sit" style="display:flex;gap:6px;flex-wrap:wrap" role="group" aria-label="Situação">
        ${[['precisa_agir', 'Precisa de você'], ['nao_lidas', 'Não lidas'], ['rotina', 'Rotina'], ['lidas', 'Lidas'], ['tratadas', 'Tratadas'], ['todas', 'Todas']].map(([v, t]) => `<button type="button" class="btn-sm" data-sit="${v}">${t}</button>`).join('')}
      </div>
      <input type="search" id="and-q" placeholder="Buscar cliente ou processo…" aria-label="Buscar cliente ou processo" style="flex:1 1 220px" />
      <select id="and-tipo" aria-label="Tipo"><option value="">Todos os tipos</option>${AND_TIPOS.map((t) => `<option>${t}</option>`).join('')}</select>
      <button type="button" class="btn-sm" id="and-ler-rotina" title="Marca como lidos só os andamentos de rotina do cartório (juntada, conclusos, certidão...)">Marcar a rotina como lida</button>
      <button type="button" class="btn-sm" id="and-ler-todas">Marcar todas como lidas</button>
    </div>
    <div class="card" id="and-lista"><div class="spinner"></div></div>
    <p class="sub" style="font-size:12px;margin-top:8px">Cada pessoa da equipe vê quem leu e quem tratou. "Criar prazo" abre o prazo com o processo e a data da publicação preenchidos. Andamento que só traz o nome (DataJud, PJe) gera alerta, não prazo automático.</p>`;

  const pintarFiltro = () => box.querySelectorAll('[data-sit]').forEach((b) => {
    const ativo = b.dataset.sit === st.situacao;
    b.style.background = ativo ? 'var(--navy)' : '';
    b.style.color = ativo ? '#fff' : '';
    b.style.borderColor = ativo ? 'var(--navy)' : '';
    b.setAttribute('aria-pressed', ativo ? 'true' : 'false');
  });

  const carregar = async () => {
    pintarFiltro();
    const lista = $('#and-lista');
    const qs = new URLSearchParams({ situacao: st.situacao });
    if (st.q) qs.set('q', st.q);
    if (st.tipo) qs.set('tipo', st.tipo);
    const rows = await api('/api/andamentos?' + qs.toString()).catch((e) => { toast(e.message, 'error'); return []; });
    if (!rows.length) {
      const vazio = { precisa_agir: 'Nada esperando decisão nos últimos 45 dias.', nao_lidas: 'Nada novo. Tudo lido.', rotina: 'Nenhuma rotina por ler.' };
      lista.innerHTML = `<div class="empty">${vazio[st.situacao] || 'Nenhum andamento com esse filtro.'}</div>`;
      return;
    }
    lista.innerHTML = rows.map((r, i) => {
      const naoLida = r.situacao === 'nao_lida';
      const data = r.movement_date || r.created_at;
      const texto = (r.ai_resumo || r.description || '').replace(/\s+/g, ' ').trim();
      const aud = r.audiencia_inicio ? new Date(String(r.audiencia_inicio).replace(' ', 'T')) : null;
      const audTxt = aud && !isNaN(aud) ? `${String(aud.getDate()).padStart(2, '0')}/${String(aud.getMonth() + 1).padStart(2, '0')} às ${String(aud.getHours()).padStart(2, '0')}h${String(aud.getMinutes()).padStart(2, '0')}` : '';
      return `<div data-mov="${r.id}" style="padding:14px 20px;${i < rows.length - 1 ? 'border-bottom:1px solid var(--border-soft);' : ''}${naoLida ? 'background:#fffdf8;' : ''}">
        <div style="display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap">
          <span aria-hidden="true" style="width:9px;height:9px;border-radius:50%;margin-top:6px;flex:none;border:1px solid ${naoLida ? 'var(--gold)' : 'var(--border)'};background:${naoLida ? 'var(--gold)' : 'transparent'}"></span>
          <div style="flex:1 1 420px;min-width:0;display:flex;flex-direction:column;gap:4px">
            <div style="display:flex;gap:8px;align-items:baseline;flex-wrap:wrap">
              <strong style="font-size:14.5px;color:var(--navy-deep);font-weight:${naoLida ? 700 : 600}">${esc(r.title || 'Movimentação')}</strong>
              <span class="badge" style="${AND_TIPO_COR[r.tipo] || 'background:var(--border-soft);color:var(--text-soft)'};text-transform:none">${esc(r.tipo)}</span>
              ${audTxt ? `<span class="badge" style="background:var(--green-bg);color:var(--green);text-transform:none">Na agenda: ${audTxt}</span>` : ''}
              ${AND_QUEM[r.quem_age] ? `<span class="badge" title="${esc(r.quem_age_motivo || '')}" style="${AND_QUEM[r.quem_age].cor};text-transform:none">${AND_QUEM[r.quem_age].rotulo}: ${esc(r.quem_age_motivo || '')}</span>` : ''}
            </div>
            ${texto && texto !== r.title ? `<div style="font-size:13px;color:var(--text-soft);line-height:1.45;max-height:3.9em;overflow:hidden">${esc(texto.slice(0, 400))}</div>` : ''}
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:12.5px;color:var(--text-muted)">
              <span style="font-weight:700;color:var(--gold);letter-spacing:.3px">${esc(r.process_number || 'Sem número')}</span>
              <span>·</span><span style="color:var(--text);font-weight:600">${esc(r.client_name || 'sem cliente')}</span>
              <span>·</span><span>${data ? fmtDate(data) : '—'}</span>
              <span style="padding:1px 8px;border-radius:6px;border:1px solid var(--border);font-size:11.5px;color:var(--text-soft)">${esc(r.fonte)}</span>
              ${r.situacao === 'tratada' ? `<span style="color:var(--green);font-weight:600">Tratada por ${esc(r.tratada_por_nome || '—')}, ${fmtDate(r.tratada_em)}</span>` : ''}
              ${r.situacao === 'lida' && r.lida_por_nome ? `<span>Lida por ${esc(r.lida_por_nome)}</span>` : ''}
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
            ${naoLida ? '<button type="button" class="btn-sm" data-acao="ler">Marcar como lida</button>' : ''}
            ${r.situacao !== 'tratada' ? '<button type="button" class="btn-sm" data-acao="prazo">Criar prazo</button><button type="button" class="btn-sm" data-acao="tratar" style="border-color:var(--gold);color:var(--gold);font-weight:600">Tratada</button>' : '<button type="button" class="btn-sm" data-acao="reabrir">Reabrir</button>'}
            <button type="button" class="btn-sm" data-acao="abrir">Abrir processo</button>
          </div>
        </div></div>`;
    }).join('');

    const porId = new Map(rows.map((r) => [String(r.id), r]));
    lista.querySelectorAll('[data-mov]').forEach((linha) => {
      const r = porId.get(linha.dataset.mov);
      linha.querySelectorAll('[data-acao]').forEach((b) => b.onclick = async () => {
        const acao = b.dataset.acao;
        try {
          if (acao === 'ler') await api('/api/andamentos/lidas', { method: 'POST', body: JSON.stringify({ ids: [r.id] }) });
          if (acao === 'tratar') await api(`/api/andamentos/${r.id}/tratada`, { method: 'POST', body: '{}' });
          if (acao === 'reabrir') await api(`/api/andamentos/${r.id}/tratada`, { method: 'POST', body: JSON.stringify({ desfazer: true }) });
          if (acao === 'abrir') { processDetail(r.process_id, carregar); return; }
          if (acao === 'prazo') {
            if (!r.case_id) { toast('Este processo ainda não está ligado a um caso. Ligue o caso no processo para criar o prazo.', 'error'); processDetail(r.process_id, carregar); return; }
            await deadlineForm(async () => {
              await api(`/api/andamentos/${r.id}/tratada`, { method: 'POST', body: '{}' }).catch(() => {});
              carregar(); if (aoMudar) aoMudar();
            }, { case_id: r.case_id, inicio: String(r.movement_date || r.created_at || '').slice(0, 10), description: `${r.tipo}: ${r.title || ''}`.slice(0, 200) });
            return;
          }
          await carregar(); if (aoMudar) aoMudar();
        } catch (e) { toast(e.message, 'error'); }
      });
    });
  };

  box.querySelectorAll('[data-sit]').forEach((b) => b.onclick = () => { st.situacao = b.dataset.sit; carregar(); });
  let t = null;
  $('#and-q').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { st.q = e.target.value.trim(); carregar(); }, 350); };
  $('#and-tipo').onchange = (e) => { st.tipo = e.target.value; carregar(); };
  $('#and-ler-rotina').onclick = async () => {
    if (!await uiConfirm('Marcar como lidos os andamentos de rotina (juntada, conclusos, certidão, remessa...) dos últimos 45 dias? O que pede decisão continua na lista.')) return;
    try {
      let total = 0;
      for (let volta = 0; volta < 10; volta++) {
        const rot = await api('/api/andamentos?situacao=rotina&limite=400');
        if (!rot.length) break;
        const r = await api('/api/andamentos/lidas', { method: 'POST', body: JSON.stringify({ ids: rot.map((x) => x.id) }) });
        total += r.marcadas || 0;
        if (!r.marcadas) break;
      }
      toast(`${total} ${plural(total, 'andamento(s) de rotina marcado(s) como lido(s)', { semNumero: true })}`);
      carregar(); if (aoMudar) aoMudar();
    } catch (e) { toast(e.message, 'error'); }
  };
  $('#and-ler-todas').onclick = async () => {
    if (!await uiConfirm('Marcar todas as movimentações não lidas como lidas?')) return;
    try { const r = await api('/api/andamentos/lidas', { method: 'POST', body: JSON.stringify({ todas: true }) }); toast(`${r.marcadas} ${plural(r.marcadas, 'marcada(s) como lida(s)', { semNumero: true })}`); carregar(); if (aoMudar) aoMudar(); }
    catch (e) { toast(e.message, 'error'); }
  };
  await carregar();
}

// Termômetro dos casos (18/11/2026): dias parados, fase e login do tribunal que falta.
async function andamentosTermometro(box) {
  const t = await api('/api/andamentos/termometro');
  const FAIXAS = {
    sem_movimento: ['Sem movimento registrado', 'var(--text-muted)', 'var(--border-soft)'],
    parado: ['Parado há mais de 100 dias', 'var(--red)', 'var(--red-bg)'],
    alerta: ['61 a 100 dias', '#9a5b00', '#fdf1dc'],
    atencao: ['31 a 60 dias', 'var(--navy)', '#eef2f8'],
    em_dia: ['Até 30 dias', '#1f6b3a', '#e6f4ea'],
  };
  const FASE = Object.fromEntries(PHASES.map((p) => [p.v, p.t]));
  const LOGIN = { ligado: ['Ligado', '#1f6b3a', '#e6f4ea'], falta_login: ['Falta o login', 'var(--red)', 'var(--red-bg)'], credenciamento: ['Precisa de credenciamento', '#9a5b00', '#fdf1dc'], sem_ligacao: ['Sem ligação direta', 'var(--text-soft)', 'var(--border-soft)'] };
  const pill = ([txt, cor, fundo]) => `<span class="badge" style="background:${fundo};color:${cor};text-transform:none">${esc(txt)}</span>`;
  const dataBr = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');
  const cor = t.temperatura >= 70 ? '#1f6b3a' : t.temperatura >= 45 ? '#9a5b00' : 'var(--red)';
  let filtro = { faixa: '', sistema: '', conferir: false, q: '', decisao: '', area: '' };
  const AREA_PT = { trabalhista: 'Trabalhista', familia: 'Família', civel: 'Cível', previdenciario: 'Previdenciário', consumidor: 'Consumidor', outro: 'Outro' };
  const pd = t.por_decisao || { quente: 0, morno: 0, frio: 0 };

  box.innerHTML = `
    <div class="card" style="padding:18px 20px;margin-bottom:14px">
      <div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap">
        <div style="min-width:150px"><div class="sub" style="font-size:12px">Temperatura da carteira</div>
          <div style="font-size:34px;font-weight:700;color:${cor}">${t.temperatura}%</div>
          <div class="sub" style="font-size:12px">dos ${t.total_ativos} processos ativos andaram nos últimos 60 dias</div></div>
        <div style="flex:1;min-width:240px">
          <crm-barras>${barraPartes(['em_dia', 'atencao', 'alerta', 'parado', 'sem_movimento'].map((f) => ({ n: t.por_faixa[f] || 0, cor: FAIXAS[f][1], rotulo: FAIXAS[f][0] })))}</crm-barras>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px" id="term-faixas">
            ${['parado', 'sem_movimento', 'alerta', 'atencao', 'em_dia'].map((f) => `<button type="button" class="btn-sm" data-faixa="${f}">${FAIXAS[f][0]} · <strong>${t.por_faixa[f]}</strong></button>`).join('')}
          </div>
        </div>
      </div>
      <div class="sub" style="font-size:12px;margin-top:10px">Fases dos ativos: ${Object.entries(t.por_fase).map(([f, n]) => `${esc(FASE[f] || f)} ${n}`).join(' · ')}
        · ${t.encerrados} encerrados/arquivados fora da conta · <strong>${t.fases_a_conferir}</strong> com fase a conferir.</div>
    </div>
    ${graficoGeralTermometro(t, FAIXAS, AREA_PT, FASE)}
    <div class="card" style="padding:16px 20px;margin-bottom:14px">
      <h4 style="margin:0 0 4px">Como estão as decisões</h4>
      <p class="sub" style="font-size:12px;margin:0 0 10px">Pela última decisão de mérito de cada processo ativo: quente = a nosso favor, frio = contra, morno = ainda sem decisão. "Conferir" quando depende de recurso ou do polo da cliente.${t.valor_em_causa ? ` Valor em causa nos ativos: <strong>${money(t.valor_em_causa)}</strong>.` : ''}</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap" id="term-decisoes">
        ${['quente', 'morno', 'frio'].map((k) => `<button type="button" class="btn-sm" data-decisao="${k}" style="background:${TEMP_PROC[k][1]};color:${TEMP_PROC[k][2]}">${TEMP_PROC[k][0]} · <strong>${pd[k] || 0}</strong></button>`).join('')}
      </div>
    </div>
    <div class="card" style="padding:16px 20px;margin-bottom:14px">
      <h4 style="margin:0 0 8px">Login nos tribunais</h4>
      <div class="table-scroll"><table><thead><tr><th>Sistema</th><th>Processos ativos</th><th>Parados/sem movimento</th><th>Situação</th><th>O que falta</th></tr></thead><tbody>
        ${t.logins.map((l) => `<tr><td>${esc(l.nome)}</td><td>${l.processos}</td><td>${l.parados}</td><td>${pill(LOGIN[l.situacao])}</td><td style="font-size:13px">${esc(l.motivo)}</td></tr>`).join('')}
      </tbody></table></div>
    </div>
    <div class="toolbar">
      <input type="search" id="term-q" placeholder="Cliente ou nº do processo" aria-label="Buscar cliente ou número" style="max-width:260px">
      <select id="term-sis" aria-label="Sistema"><option value="">Todos os sistemas</option>${t.logins.map((l) => `<option value="${esc(l.id)}">${esc(l.nome)}</option>`).join('')}</select>
      <select id="term-area" aria-label="Área"><option value="">Todas as áreas</option>${Object.entries(AREA_PT).map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select>
      <label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" id="term-conf"> Só fase a conferir</label>
      <span class="spacer"></span><span class="sub" id="term-cont" style="font-size:13px"></span>
    </div>
    <div class="card"><div class="table-scroll" id="term-tab"></div></div>
    <p class="sub" style="font-size:12px;margin-top:8px">Dias parados contam da última movimentação vinda de qualquer fonte (DJEN, DataJud, e-mail, tribunal). "Fase a conferir": o andamento sugere outra fase; o CRM não muda sozinho porque, por exemplo, "baixa definitiva" no juizado federal pode ser só a volta do recurso.</p>`;

  const desenhar = () => {
    const q = filtro.q.toLowerCase(); const qd = filtro.q.replace(/\D/g, '');
    const lista = t.processos.filter((p) => (!filtro.faixa || p.faixa === filtro.faixa) && (!filtro.sistema || p.sistema.id === filtro.sistema)
      && (!filtro.conferir || p.fase_a_conferir)
      && (!filtro.decisao || (p.temperatura_decisao_tipo || 'morno') === filtro.decisao)
      && (!filtro.area || p.judicial_area === filtro.area)
      && (!q || String(p.client_name || '').toLowerCase().includes(q) || (qd.length >= 4 && String(p.process_number || '').replace(/\D/g, '').includes(qd))));
    $('#term-cont').textContent = `${lista.length} de ${t.total_ativos}`;
    $('#term-tab').innerHTML = lista.length ? `<table><thead><tr><th>Dias parado</th><th>Decisões</th><th>Cliente</th><th>Processo</th><th>Fase</th><th>Última movimentação</th><th>Sistema</th></tr></thead><tbody>
      ${lista.map((p) => `<tr>
        <td>${pill([p.dias_parado == null ? 'sem movimento' : `${p.dias_parado} dias`, FAIXAS[p.faixa][1], FAIXAS[p.faixa][2]])}</td>
        <td>${(() => { const k = p.temperatura_decisao_tipo || 'morno'; return `<span class="badge" style="background:${TEMP_PROC[k][1]};color:${TEMP_PROC[k][2]};text-transform:none">${k}</span>${p.temperatura_confianca === 'media' ? '<br><small style="color:#9a5b00">conferir</small>' : ''}${p.temperatura_decisao ? `<br><small class="sub">${esc(String(p.temperatura_decisao).slice(0, 40))}</small>` : ''}`; })()}</td>
        <td>${esc(p.client_name || '—')}${Number(p.valor_causa) ? `<br><small class="sub">${money(p.valor_causa)}</small>` : ''}</td>
        <td><a href="#" data-term-proc="${Number(p.id)}">${esc(p.process_number || '—')}</a></td>
        <td>${esc(FASE[p.phase] || p.phase || '—')}${p.fase_a_conferir ? `<br><small style="color:#9a5b00">conferir: parece ${esc(FASE[p.suggested_phase] || p.suggested_phase)}</small>` : ''}</td>
        <td style="font-size:13px">${dataBr(p.ultimo_movimento_em)}${p.ultimo_titulo ? `<br><small class="sub">${esc(String(p.ultimo_titulo).slice(0, 80))}</small>` : ''}</td>
        <td style="font-size:13px">${esc(p.sistema.nome)}<br>${pill(LOGIN[p.sistema.situacao])}${p.judicial_area || p.instancia ? `<br><small class="sub">${[AREA_PT[p.judicial_area], INSTANCIA_PT[p.instancia]].filter(Boolean).map(esc).join(' · ')}</small>` : ''}</td></tr>`).join('')}
      </tbody></table>` : '<div class="empty">Nenhum processo com esse filtro.</div>';
    $('#term-tab').querySelectorAll('[data-term-proc]').forEach((l) => l.onclick = (e) => { e.preventDefault(); processDetail(l.dataset.termProc, () => {}); });
    box.querySelectorAll('[data-faixa]').forEach((b) => {
      const on = b.dataset.faixa === filtro.faixa;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.style.boxShadow = on ? 'inset 0 0 0 2px var(--navy)' : '';
    });
  };
  box.querySelectorAll('[data-faixa]').forEach((b) => b.onclick = () => { filtro.faixa = filtro.faixa === b.dataset.faixa ? '' : b.dataset.faixa; desenhar(); });
  $('#term-q').oninput = (e) => { filtro.q = e.target.value.trim(); desenhar(); };
  $('#term-sis').onchange = (e) => { filtro.sistema = e.target.value; desenhar(); };
  $('#term-conf').onchange = (e) => { filtro.conferir = e.target.checked; desenhar(); };
  $('#term-area').onchange = (e) => { filtro.area = e.target.value; desenhar(); };
  box.querySelectorAll('[data-decisao]').forEach((b) => b.onclick = () => {
    filtro.decisao = filtro.decisao === b.dataset.decisao ? '' : b.dataset.decisao;
    box.querySelectorAll('[data-decisao]').forEach((x) => { const on = x.dataset.decisao === filtro.decisao; x.setAttribute('aria-pressed', on ? 'true' : 'false'); x.style.boxShadow = on ? 'inset 0 0 0 2px var(--navy)' : ''; });
    desenhar();
  });
  // Gráfico geral: clicar numa parte aplica o mesmo filtro dos botões e leva até a tabela.
  ligarGraficoGeralTermometro(box, (d) => {
    if (d.gFaixa && filtro.faixa !== d.gFaixa) box.querySelector(`#term-faixas [data-faixa="${d.gFaixa}"]`).click();
    if (d.gDecisao && filtro.decisao !== d.gDecisao) box.querySelector(`#term-decisoes [data-decisao="${d.gDecisao}"]`).click();
    $('#term-tab').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  desenhar();
}

// Gráfico geral do Termômetro (12/12/2026; desempenho em 17/12/2026, pedidos da Jessica):
// linhas horizontais finas divididas em partes. Passar o mouse mostra quantidade e porcentagem.
// Decisões e Movimentação (só ativos) filtram a lista ao clicar; o desempenho (ativos + encerrados)
// mostra onde ganhamos mais e menos por área, tribunal, fase e instância.
function graficoGeralTermometro(t, FAIXAS, AREA_PT, FASE) {
  const DEC = [['quente', 'A nosso favor'], ['morno', 'Sem decisão'], ['frio', 'Contra nós']];
  const ORDEM_FAIXA = ['em_dia', 'atencao', 'alerta', 'parado', 'sem_movimento'];
  const DIM = { area: 'Área', tribunal: 'Tribunal', fase: 'Fase', instancia: 'Instância' };
  const pd = t.por_decisao || {};
  const de = t.desempenho || null;
  const nomeGrupo = (g) => (g.dimensao === 'area' ? AREA_PT[g.chave] || 'Não classificada'
    : g.dimensao === 'fase' ? FASE[g.chave] || 'Sem fase'
      : g.dimensao === 'instancia' ? INSTANCIA_PT[g.chave] || 'Não informada' : g.nome);
  const corTaxa = (v) => (v == null ? 'var(--text-muted)' : v >= 60 ? '#1f6b3a' : v >= 40 ? '#9a5b00' : 'var(--red)');
  const txtTaxa = (v) => (v == null ? '—' : `${v}%`);

  // partes: [{ n, cor, rotulo, attrs }]; extra = 4ª coluna (taxa de êxito)
  const linha = (titulo, partes, total, extra = '') => `<div class="tg-linha">
      <span class="tg-rot" title="${esc(titulo)}">${esc(titulo)}</span>
      ${barraPartes(partes, { titulo })}
      <span class="tg-num">${total ?? partes.reduce((s, p) => s + p.n, 0)}</span><span class="tg-tx">${extra}</span>
    </div>`;
  const partesDec = (g, attrs) => DEC.map(([k, r]) => ({ n: g[k] || 0, cor: TEMP_PROC[k][2], rotulo: r, attrs: attrs ? attrs(k) : '' }));
  const celTaxa = (g) => `<strong style="color:${corTaxa(g.taxa_exito)}" title="Taxa de êxito: a favor ÷ (a favor + contra)">${txtTaxa(g.taxa_exito)}</strong>`;

  const decisoes = linha('Decisões', partesDec(pd, (k) => `data-g-decisao="${k}"`), t.total_ativos);
  const movim = linha('Movimentação', ORDEM_FAIXA.map((f) => ({ n: t.por_faixa[f] || 0, cor: FAIXAS[f][1], rotulo: FAIXAS[f][0], attrs: `data-g-faixa="${f}"` })), t.total_ativos);
  const legDec = DEC.map(([k, r]) => `<span><i style="background:${TEMP_PROC[k][2]}"></i>${r}</span>`).join('');
  const legFaixa = ORDEM_FAIXA.map((f) => `<span><i style="background:${FAIXAS[f][1]}"></i>${esc(FAIXAS[f][0])}</span>`).join('');

  let dimSalva = 'area';
  try { dimSalva = localStorage.getItem('termometro.dim') || 'area'; } catch { /* sem armazenamento */ }
  if (!DIM[dimSalva]) dimSalva = 'area';

  const ranking = (titulo, lista, vazio) => `<div class="tg-rank">
      <div class="tg-rank-tit">${titulo}</div>
      ${lista.length ? lista.map((g) => `<div class="tg-rank-item" title="${esc(`${g.quente} a favor, ${g.frio} contra, ${g.morno} sem decisão`)}">
        <span class="tg-rank-dim">${DIM[g.dimensao]}</span>
        <span class="tg-rank-nome">${esc(nomeGrupo(g))}</span>
        <span class="tg-rank-tx" style="color:${corTaxa(g.taxa_exito)}">${txtTaxa(g.taxa_exito)}</span>
        <span class="tg-rank-n">${g.quente} de ${g.quente + g.frio}</span>
      </div>`).join('') : `<div class="sub" style="font-size:12px">${vazio}</div>`}
    </div>`;

  const desempenho = de ? `
      <div class="tg-sep">Onde ganhamos · ${de.geral.total} processos, com os encerrados · êxito geral
        <strong style="color:${corTaxa(de.geral.taxa_exito)}">${txtTaxa(de.geral.taxa_exito)}</strong>
        (${de.geral.quente} a favor de ${de.geral.quente + de.geral.frio} decididos)</div>
      <div class="tg-ranks">
        ${ranking('▲ Onde ganhamos mais', de.melhores, 'Ainda sem decisões suficientes.')}
        ${ranking('▼ Onde ganhamos menos', de.piores, 'Ainda sem decisões suficientes.')}
      </div>
      <div class="tg-sep tg-sep-dim">Desempenho por
        <span class="tg-seg" role="tablist" aria-label="Agrupar desempenho por">
          ${Object.entries(DIM).map(([d, n]) => `<button type="button" role="tab" data-tg-dim="${d}" aria-selected="${d === dimSalva}">${n}</button>`).join('')}
        </span>
        <span class="tg-tx-cab">Êxito</span></div>
      ${Object.keys(DIM).map((d) => `<div data-tg-painel="${d}" ${d === dimSalva ? '' : 'hidden'}>
        ${de[d].map((g) => linha(nomeGrupo(g), partesDec(g), g.total, celTaxa(g))).join('') || '<div class="sub" style="font-size:12px">Sem processos.</div>'}
      </div>`).join('')}
      <p class="sub" style="font-size:11px;margin:6px 0 0">Êxito = a favor ÷ (a favor + contra), pela última decisão de mérito de cada processo. Ranking só com grupos de pelo menos ${de.minimo_decisoes} decisões. Para conferir caso a caso: aba Partes contrárias ou a lista abaixo.</p>` : '';

  return `
    <style>
      .tg-card{padding:14px 20px;margin-bottom:14px}
      .tg-cab{display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap;margin-bottom:8px}
      .tg-linha{display:grid;grid-template-columns:minmax(80px,150px) minmax(0,1fr) 36px 44px;align-items:center;gap:10px;padding:4px 0}
      .tg-rot{font-size:13px;color:var(--text-soft);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .tg-num{font-size:12px;color:var(--text-muted);text-align:right;font-variant-numeric:tabular-nums}
      .tg-tx{font-size:12px;text-align:right;font-variant-numeric:tabular-nums}
      .tg-sep{border-top:1px solid var(--border-soft);margin:10px 0 6px;padding-top:8px;font-size:12px;color:var(--text-muted)}
      .tg-sep-dim{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
      .tg-tx-cab{margin-left:auto;font-size:12px}
      .tg-seg{display:inline-flex;background:var(--border-soft);border-radius:7px;padding:2px;gap:2px}
      .tg-seg button{border:0;background:none;font:inherit;font-size:12px;padding:3px 10px;border-radius:5px;cursor:pointer;color:var(--text-soft)}
      .tg-seg button[aria-selected="true"]{background:var(--surface,#fff);color:var(--navy);font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.08)}
      .tg-seg button:focus-visible{outline:2px solid var(--navy);outline-offset:1px}
      .tg-ranks{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:6px 24px}
      .tg-rank-tit{font-size:12px;font-weight:600;margin-bottom:2px;color:var(--text-soft)}
      .tg-rank-item{display:grid;grid-template-columns:64px 1fr 40px 52px;gap:8px;align-items:baseline;font-size:13px;padding:2px 0}
      .tg-rank-dim{font-size:12px;color:var(--text-muted)}
      .tg-rank-nome{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .tg-rank-tx{font-weight:700;text-align:right;font-variant-numeric:tabular-nums}
      .tg-rank-n{font-size:11px;color:var(--text-muted);text-align:right;white-space:nowrap}
      .tg-leg{display:flex;gap:4px 12px;flex-wrap:wrap;font-size:11px;color:var(--text-muted);margin-top:6px}
      .tg-leg i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:4px}
      @media (max-width:560px){.tg-linha{grid-template-columns:minmax(0,1fr) auto 40px;gap:3px 8px;padding:6px 0}.tg-linha .gr-partes{grid-column:1/-1;grid-row:2}}
    </style>
    <crm-barras class="card tg-card">
      <div class="tg-cab"><h4 style="margin:0">Visão geral</h4>
        <span class="sub" style="font-size:12px">${t.total_ativos} processos ativos · passe o mouse para ver a porcentagem</span></div>
      ${decisoes}${movim}
      <div class="tg-leg">${legDec}</div>
      <div class="tg-leg">${legFaixa}</div>
      ${desempenho}
    </crm-barras>`;
}

// Liga a troca de agrupamento e o clique de filtro no gráfico geral (a dica vem de graficos.js).
function ligarGraficoGeralTermometro(box, aoClicar) {
  const card = box.querySelector('.tg-card');
  if (!card) return;
  card.addEventListener('click', (e) => {
    const dim = e.target.closest('[data-tg-dim]');
    if (dim) {
      card.querySelectorAll('[data-tg-dim]').forEach((b) => b.setAttribute('aria-selected', b === dim ? 'true' : 'false'));
      card.querySelectorAll('[data-tg-painel]').forEach((p) => { p.hidden = p.dataset.tgPainel !== dim.dataset.tgDim; });
      card.classList.add('aguarda');
      requestAnimationFrame(() => requestAnimationFrame(() => card.classList.remove('aguarda')));
      try { localStorage.setItem('termometro.dim', dim.dataset.tgDim); } catch { /* sem armazenamento */ }
      return;
    }
    const el = e.target.closest('.gr-parte');
    if (el && (el.dataset.gFaixa || el.dataset.gDecisao)) aoClicar(el.dataset);
  });
}

// Partes contrárias (04/12/2026): contra quem temos mais processos e onde mais ganhamos.
async function andamentosPartesContrarias(box) {
  const r = await api('/api/andamentos/partes-contrarias');
  const AREA = { trabalhista: 'Trabalhista', familia: 'Família', civel: 'Cível', previdenciario: 'Previdenciário', consumidor: 'Consumidor', outro: 'Outro' };
  const dataBr = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');
  const pct = (v) => (v == null ? '—' : `${v}%`);
  const corTaxa = (v) => (v == null ? 'var(--text-muted)' : v >= 60 ? '#1f6b3a' : v >= 40 ? '#9a5b00' : 'var(--red)');
  const badgeT = (k, n) => `<span class="badge" style="background:${TEMP_PROC[k][1]};color:${TEMP_PROC[k][2]};text-transform:none">${n}</span>`;
  const barra = (d) => {
    return `<crm-barras style="min-width:90px">${barraPartes([['quente', 'A favor'], ['morno', 'Sem decisão'], ['frio', 'Contra']].map(([k, r]) => ({ n: d[k], cor: TEMP_PROC[k][2], rotulo: r })), { mini: true })}</crm-barras>`;
  };
  const top = (lista, chave, n = 5) => [...lista].filter((p) => chave(p) > 0).sort((a, b) => chave(b) - chave(a) || b.processos - a.processos).slice(0, n);
  const decididas = r.partes.filter((p) => p.decisoes.quente + p.decisoes.frio >= 2);
  const destaque = (titulo, sub, lista, valor) => `<div class="card" style="padding:14px 16px;flex:1;min-width:240px">
      <h4 style="margin:0 0 2px">${titulo}</h4><p class="sub" style="font-size:12px;margin:0 0 8px">${sub}</p>
      ${lista.length ? `<ol style="margin:0;padding-left:20px;font-size:13px;line-height:1.7">${lista.map((p) => `<li><a href="#" data-parte="${esc(p.grupo)}">${esc(p.grupo)}</a> · ${valor(p)}</li>`).join('')}</ol>` : '<div class="sub" style="font-size:13px">Ainda sem decisões suficientes.</div>'}</div>`;

  box.innerHTML = `
    <div class="kpi-grid" style="margin-bottom:14px">
      <div class="kpi"><div class="label">Partes contrárias</div><div class="value">${r.total_partes}</div><div style="font-size:12px;color:var(--text-muted)">grupos diferentes</div></div>
      <div class="kpi"><div class="label">Processos</div><div class="value">${r.total_processos - r.sem_parte_contraria}</div><div style="font-size:12px;color:var(--text-muted)">com parte contrária conhecida${r.sem_parte_contraria ? ` · ${r.sem_parte_contraria} sem` : ''}</div></div>
      <div class="kpi"><div class="label">Taxa de êxito</div><div class="value" style="color:${corTaxa(r.taxa_exito)}">${pct(r.taxa_exito)}</div><div style="font-size:12px;color:var(--text-muted)">das decisões de mérito</div></div>
      <div class="kpi"><div class="label">Decisões</div><div class="value" style="font-size:20px">${badgeT('quente', `${r.decisoes.quente} a favor`)} ${badgeT('frio', `${r.decisoes.frio} contra`)}</div><div style="font-size:12px;color:var(--text-muted)">${r.decisoes.morno} ainda sem decisão</div></div>
    </div>
    <div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:14px">
      ${destaque('Onde mais ganhamos', 'Mais decisões a nosso favor', top(r.partes, (p) => p.decisoes.quente), (p) => `<strong>${p.decisoes.quente}</strong> a favor (êxito ${pct(p.taxa_exito)})`)}
      ${destaque('Onde mais perdemos', 'Mais decisões contra nós', top(r.partes, (p) => p.decisoes.frio), (p) => `<strong>${p.decisoes.frio}</strong> contra (êxito ${pct(p.taxa_exito)})`)}
      ${destaque('Melhor taxa de êxito', 'Com pelo menos 2 decisões de mérito', top(decididas, (p) => (p.taxa_exito ?? 0) + 0.001), (p) => `<strong>${pct(p.taxa_exito)}</strong> (${p.decisoes.quente} de ${p.decisoes.quente + p.decisoes.frio})`)}
      ${destaque('Maior valor em causa', 'Soma do valor da causa', top(r.partes, (p) => p.valor_em_causa), (p) => `<strong>${money(p.valor_em_causa)}</strong>`)}
    </div>
    <div class="toolbar">
      <input type="search" id="pc-q" placeholder="Parte, cliente ou nº do processo" aria-label="Buscar parte, cliente ou número" style="max-width:280px">
      <select id="pc-area" aria-label="Área"><option value="">Todas as áreas</option>${Object.entries(AREA).map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select>
      <select id="pc-ord" aria-label="Ordenar por">
        <option value="processos">Mais processos</option><option value="quente">Mais ganhos</option><option value="frio">Mais perdidos</option>
        <option value="taxa">Maior taxa de êxito</option><option value="valor">Maior valor em causa</option><option value="ativos">Mais ativos</option>
      </select>
      <span class="spacer"></span><span class="sub" id="pc-cont" style="font-size:13px"></span>
    </div>
    <div class="card"><div class="table-scroll" id="pc-tab"></div></div>
    <p class="sub" style="font-size:12px;margin-top:8px">A favor, contra e sem decisão vêm da temperatura de cada processo (última decisão de mérito; ver Termômetro). Taxa de êxito = a favor ÷ (a favor + contra). Empresas do mesmo grupo (por exemplo, Banco BMG e BMG Consignado) contam juntas, e cada processo conta uma vez por grupo. Processos em segredo de justiça aparecem sem o nome da parte.</p>`;

  const filtro = { q: '', area: '', ord: 'processos', aberta: '' };
  const ORD = { processos: (p) => p.processos, quente: (p) => p.decisoes.quente, frio: (p) => p.decisoes.frio, taxa: (p) => p.taxa_exito ?? -1, valor: (p) => p.valor_em_causa, ativos: (p) => p.ativos };
  const detalhe = (p) => {
    const lista = (t, itens, rot = (x) => x) => itens.length ? `<div style="min-width:200px;flex:1"><div class="sub" style="font-size:12px;font-weight:600;margin-bottom:4px">${t}</div>${itens.map((i) => `<div style="font-size:13px">${esc(rot(i.nome))} · <strong>${i.n}</strong></div>`).join('')}</div>` : '';
    return `<div style="padding:12px 4px">
      ${p.nomes.length ? `<div style="font-size:13px;margin-bottom:10px"><span class="sub">Empresas/nomes no processo:</span> ${p.nomes.map(esc).join(' · ')}</div>` : ''}
      <div style="font-size:13px;margin-bottom:10px">Ativos: <strong>${p.ativos}</strong> · encerrados/arquivados: <strong>${p.encerrados}</strong> · parados há mais de 100 dias: <strong>${p.parados}</strong>
        · clientes: <strong>${p.clientes}</strong> · ajuizados de ${dataBr(p.primeiro_ajuizamento)} a ${dataBr(p.ultimo_ajuizamento)}
        · só ativos: ${badgeT('quente', p.decisoes_ativos.quente)} ${badgeT('morno', p.decisoes_ativos.morno)} ${badgeT('frio', p.decisoes_ativos.frio)}</div>
      <div style="display:flex;gap:16px;flex-wrap:wrap;margin-bottom:12px">
        ${lista('Por área', p.por_area, (n) => AREA[n] || n)}${lista('Por tipo de ação', p.por_classe)}${lista('Por juízo', p.por_orgao)}
      </div>
      <div class="table-scroll"><table><thead><tr><th>Processo</th><th>Cliente</th><th>Decisão</th><th>Tipo</th><th>Juízo</th><th>Ajuizado</th><th>Última movimentação</th><th>Valor</th></tr></thead><tbody>
        ${p.lista.map((x) => `<tr>
          <td><a href="#" data-pc-proc="${Number(x.id)}">${esc(x.process_number || '—')}</a>${x.status !== 'ativo' ? `<br><small class="sub">${esc(x.status)}</small>` : ''}</td>
          <td>${esc(x.client_name || '—')}</td>
          <td>${badgeT(x.temperatura, x.temperatura)}</td>
          <td style="font-size:13px">${esc(x.classe || '—')}</td>
          <td style="font-size:13px">${esc(x.orgao_julgador || '—')}</td>
          <td style="font-size:13px">${dataBr(x.distribution_date)}</td>
          <td style="font-size:13px">${dataBr(x.ultimo_movimento_em)}${x.dias_parado != null ? `<br><small class="sub">${x.dias_parado} dias</small>` : ''}</td>
          <td style="font-size:13px">${x.valor_causa ? money(x.valor_causa) : '—'}</td></tr>`).join('')}
      </tbody></table></div></div>`;
  };

  const desenhar = () => {
    const q = filtro.q.toLowerCase(); const qd = filtro.q.replace(/\D/g, '');
    const lista = r.partes.filter((p) => (!filtro.area || p.por_area.some((a) => a.nome === filtro.area))
      && (!q || p.grupo.toLowerCase().includes(q) || p.nomes.some((n) => n.toLowerCase().includes(q))
        || p.lista.some((x) => String(x.client_name || '').toLowerCase().includes(q) || (qd.length >= 4 && String(x.process_number || '').replace(/\D/g, '').includes(qd)))))
      .sort((a, b) => ORD[filtro.ord](b) - ORD[filtro.ord](a) || b.processos - a.processos);
    $('#pc-cont').textContent = `${lista.length} de ${r.total_partes} partes`;
    $('#pc-tab').innerHTML = lista.length ? `<table><thead><tr><th>Parte contrária</th><th>Processos</th><th>A favor</th><th>Sem decisão</th><th>Contra</th><th>Resultado</th><th>Êxito</th><th>Valor em causa</th><th>Clientes</th><th>Áreas</th></tr></thead><tbody>
      ${lista.map((p) => `<tr>
        <td><button type="button" class="btn-sm" data-pc-abrir="${esc(p.grupo)}" aria-expanded="${filtro.aberta === p.grupo}">${filtro.aberta === p.grupo ? '▾' : '▸'} ${esc(p.grupo)}</button></td>
        <td><strong>${p.processos}</strong><br><small class="sub">${p.ativos} ativos</small></td>
        <td>${badgeT('quente', p.decisoes.quente)}</td><td>${badgeT('morno', p.decisoes.morno)}</td><td>${badgeT('frio', p.decisoes.frio)}</td>
        <td>${barra(p.decisoes)}</td>
        <td style="font-weight:700;color:${corTaxa(p.taxa_exito)}">${pct(p.taxa_exito)}</td>
        <td style="font-size:13px">${p.valor_em_causa ? money(p.valor_em_causa) : '—'}</td>
        <td>${p.clientes}</td>
        <td style="font-size:12px">${p.por_area.map((a) => `${esc(AREA[a.nome] || a.nome)} ${a.n}`).join(' · ') || '—'}</td></tr>
        ${filtro.aberta === p.grupo ? `<tr><td colspan="10" style="background:var(--surface-2, #fafafa)">${detalhe(p)}</td></tr>` : ''}`).join('')}
      </tbody></table>` : '<div class="empty">Nenhuma parte com esse filtro.</div>';
    $('#pc-tab').querySelectorAll('[data-pc-abrir]').forEach((b) => b.onclick = () => { filtro.aberta = filtro.aberta === b.dataset.pcAbrir ? '' : b.dataset.pcAbrir; desenhar(); });
    $('#pc-tab').querySelectorAll('[data-pc-proc]').forEach((l) => l.onclick = (e) => { e.preventDefault(); processDetail(l.dataset.pcProc, () => {}); });
  };
  box.querySelectorAll('[data-parte]').forEach((a) => a.onclick = (e) => {
    e.preventDefault(); filtro.aberta = a.dataset.parte; filtro.q = ''; $('#pc-q').value = ''; desenhar();
    $('#pc-tab').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#pc-q').oninput = (e) => { filtro.q = e.target.value.trim(); desenhar(); };
  $('#pc-area').onchange = (e) => { filtro.area = e.target.value; desenhar(); };
  $('#pc-ord').onchange = (e) => { filtro.ord = e.target.value; desenhar(); };
  desenhar();
}

async function andamentosIntimacoes(box) {
  const avisos = await api('/api/andamentos/intimacoes').catch(() => []);
  const hoje = new Date().toISOString().slice(0, 10);
  const tipos = { INT: 'Intimação', CIT: 'Citação', NOT: 'Notificação', VIS: 'Vista', URG: 'Urgente' };
  box.innerHTML = avisos.length ? `<div class="card"><div class="table-scroll"><table><thead><tr><th>Ciência automática em</th><th>Processo</th><th>Cliente</th><th>Tipo</th><th>Órgão</th><th>Sistema</th></tr></thead><tbody>
    ${avisos.map((a) => {
      const d = a.ciencia_automatica_em ? String(a.ciencia_automatica_em).slice(0, 10) : null;
      const dias = d ? Math.round((new Date(d + 'T12:00:00') - new Date(hoje + 'T12:00:00')) / 86400000) : null;
      const quando = dias == null ? '' : ` <span style="font-weight:400;color:var(--text-muted)">(${dias < 0 ? 'já passou' : dias === 0 ? 'hoje' : `em ${dias} ${plural(dias, 'dia(s)', { semNumero: true })}`})</span>`;
      return `<tr>
        <td style="${dias != null && dias <= 2 ? 'color:var(--red);font-weight:700' : ''}">${d ? d.split('-').reverse().join('/') : '—'}${quando}</td>
        <td>${a.process_id ? `<a href="#" data-proc-int="${Number(a.process_id)}">${esc(a.numero_processo || '')}</a>` : esc(a.numero_processo || '—')}</td>
        <td>${esc(a.client_name || '—')}</td>
        <td>${esc(tipos[String(a.tipo_comunicacao || '').toUpperCase()] || a.tipo_comunicacao || '—')}</td>
        <td>${esc(a.orgao_julgador || '—')}</td><td>${esc(a.sistema_nome)}</td></tr>`;
    }).join('')}</tbody></table></div></div>`
    : '<div class="card"><div class="empty">Nenhuma intimação pendente nos sistemas ligados. Os logins ficam em Configurações → Ligação com os tribunais.</div></div>';
  box.insertAdjacentHTML('beforeend', '<p class="sub" style="font-size:12px;margin-top:8px">O CRM não abre a intimação, então não dá ciência. Some daqui quando alguém abrir no tribunal. Se ninguém abrir, a ciência vira automática na data indicada e o prazo começa a contar.</p>');
  box.querySelectorAll('[data-proc-int]').forEach((l) => l.onclick = (e) => { e.preventDefault(); processDetail(l.dataset.procInt, () => {}); });
}

// Filtros da aba "Ações novas de clientes": ficam entre recargas (confirmar/descartar redesenha a aba).
const filtroAcoes = { polo: '', q: '', tribunal: '', agrupar: 'cliente' };
const POLO_ACAO = {
  P: ['Contra o cliente (polo passivo)', 'var(--red-bg)', 'var(--red)'],
  A: ['Cliente no polo ativo', '#eef2f8', 'var(--navy)'],
  '-': ['Polo não informado', 'var(--border-soft)', 'var(--text-soft)'],
};
const poloAcao = (p) => { const k = String(p || '').toUpperCase(); return k === 'P' || k === 'A' ? k : '-'; };

// Processos que chegam pelos e-mails dos tribunais (Push do TRT17 etc.) e não
// estão no CRM — o Push só manda processo em que a Dra. atua (18/11/2026).
async function andamentosPushSemCadastro(alvo, aoMudar) {
  if (!alvo) return;
  const r = await api('/api/court-email-monitor/processos-sem-cadastro').catch(() => null);
  const lista = (r && r.processos) || [];
  if (!lista.length) { alvo.innerHTML = ''; return; }
  alvo.innerHTML = `<div class="card" style="padding:14px 20px;margin-bottom:12px">
    <div style="display:flex;gap:8px;align-items:baseline;flex-wrap:wrap"><strong style="color:var(--navy-deep)">Processos que chegam por e-mail do tribunal e não estão no CRM · ${lista.length}</strong>
      <span class="sub" style="font-size:12.5px">O aviso Push do PJe (TRT17) só manda processo em que a Dra. atua. Cadastre para os andamentos entrarem sozinhos.</span></div>
    ${lista.map((p, i) => `<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:8px 0;border-top:1px solid var(--border-soft)">
      <strong style="color:var(--gold);font-size:14px">${esc(p.process_number)}</strong>
      <span class="sub" style="font-size:12.5px">${esc(p.tribunal)} · ${p.emails} ${plural(p.emails, 'e-mail(s)', { semNumero: true })} · último em ${fmtDate(p.ultimo_em)}${p.via_push ? ' · Push' : ''}</span>
      ${p.sugestao ? `<span class="sub" style="font-size:12.5px">Dativo de <strong>${esc(p.sugestao.client_name)}</strong> · entra sozinho na próxima consulta ao tribunal</span>` : ''}
      <span class="spacer" style="flex:1"></span>
      <button type="button" class="btn-gold btn-sm" data-push-i="${i}">${p.sugestao ? 'Cadastrar agora' : 'Cadastrar processo'}</button>
    </div>`).join('')}
    <p class="sub" style="font-size:12px;margin:8px 0 0">Confira o cliente antes de salvar: quem aparece no e-mail pode ser a parte contrária.</p></div>`;
  alvo.querySelectorAll('[data-push-i]').forEach((b) => {
    const p = lista[Number(b.dataset.pushI)];
    b.onclick = () => processForm(() => { andamentosPushSemCadastro(alvo, aoMudar); if (aoMudar) aoMudar(); }, p.process_number, p.sugestao);
  });
}

async function andamentosAcoesNovas(box, aoMudar) {
  const [itens, info] = await Promise.all([
    api('/api/andamentos/acoes-novas').catch(() => []),
    api('/api/andamentos/acoes-novas/clientes').catch(() => ({ ultima_busca: null, clientes: [] })),
  ]);
  const ultima = info.ultima_busca ? new Date(info.ultima_busca).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'ainda não feita';
  box.innerHTML = `
    <div class="toolbar">
      <span class="sub" style="font-size:13px">Última busca: <strong>${ultima}</strong> · ${info.clientes.length} ${plural(info.clientes.length, 'cliente(s)', { semNumero: true })} ativos com nome pesquisável</span>
      <span class="spacer"></span>
      <button type="button" class="btn-gold btn-sm" id="acoes-buscar">Buscar agora</button>
    </div>
    ${itens.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px" id="acoes-polos">
      ${['P', 'A', '-'].map((k) => `<button type="button" class="btn-sm" data-polo="${k}">${POLO_ACAO[k][0]} · <strong>${itens.filter((a) => poloAcao(a.polo) === k).length}</strong></button>`).join('')}
    </div>
    <div class="toolbar">
      <input type="search" id="acoes-q" placeholder="Cliente ou nº do processo" aria-label="Buscar cliente ou número" style="min-width:230px;max-width:280px" value="${esc(filtroAcoes.q)}">
      <select id="acoes-trib" aria-label="Tribunal"><option value="">Todos os tribunais</option>${[...new Set(itens.map((a) => a.tribunal).filter(Boolean))].sort().map((t) => `<option value="${esc(t)}"${t === filtroAcoes.tribunal ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>
      <select id="acoes-agrupar" aria-label="Organizar"><option value="cliente">Agrupar por cliente</option><option value="data"${filtroAcoes.agrupar === 'data' ? ' selected' : ''}>Mais recentes primeiro</option></select>
      <span class="spacer"></span><span class="sub" id="acoes-cont" style="font-size:13px"></span>
    </div>` : ''}
    <div id="acoes-push"></div>
    <div id="acoes-lista">${itens.length ? '' : '<div class="card"><div class="empty">Nenhum processo novo com nome de cliente.</div></div>'}</div>
    <p class="sub" style="font-size:12px;margin-top:8px">Todo dia o CRM procura no DJEN (últimos 7 dias) o nome de cada cliente com caso ou processo ativo. Processo com o nome do cliente que ainda não está no CRM aparece aqui, dizendo se o cliente está no polo ativo ou no passivo. A busca roda pelo navegador de quem abre o CRM, porque o DJEN bloqueia o servidor. Pode ser homônimo: confira antes de cadastrar.</p>`;
  andamentosPushSemCadastro(box.querySelector('#acoes-push'), aoMudar);
  const badgePolo = (p) => { const [txt, bg, cor] = POLO_ACAO[poloAcao(p)]; return `<span class="badge" style="background:${bg};color:${cor};text-transform:none;white-space:nowrap">${txt}</span>`; };
  const campo = (rot, val) => (val ? `<div><span class="sub" style="font-size:11.5px;display:block">${rot}</span><span style="font-size:13px">${esc(val)}</span></div>` : '');
  const linha = (a, comNome) => `<div data-acao-id="${a.id}" style="padding:12px 0;border-top:1px solid var(--border-soft);display:flex;gap:16px;flex-wrap:wrap;align-items:flex-start">
      <div style="flex:1 1 420px;min-width:0;display:flex;flex-direction:column;gap:6px">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${badgePolo(a.polo)}
          <strong style="color:var(--gold);font-size:14px">${esc(a.numero_formatado)}</strong>
          ${comNome ? `<span style="font-size:13.5px;color:var(--navy-deep);font-weight:600">· ${esc(a.client_name)}</span>` : ''}
          <span class="sub" style="font-size:12.5px">${a.data_publicacao ? `· publicada em ${fmtDate(a.data_publicacao)}` : ''}${a.tipo_comunicacao ? ` · ${esc(a.tipo_comunicacao)}` : ''}</span></div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:4px 16px">${campo('Tribunal', a.tribunal)}${campo('Classe', a.classe)}${campo('Órgão', a.orgao)}</div>
        ${a.trecho ? `<details><summary style="cursor:pointer;font-size:12.5px;color:var(--navy)">Ler a publicação</summary><p style="font-size:13px;line-height:1.5;color:var(--text-soft);margin:6px 0 0;white-space:pre-line">${esc(a.trecho)}${a.trecho.length >= 600 ? '…' : ''}</p></details>` : ''}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn-gold btn-sm" data-r="confirmar">É o cliente: cadastrar processo</button>
        <button type="button" class="btn-sm" data-r="descartar">Não é (homônimo)</button>
      </div></div>`;
  const desenhar = () => {
    const q = filtroAcoes.q.toLowerCase(); const qd = filtroAcoes.q.replace(/\D/g, '');
    const lista = itens.filter((a) => (!filtroAcoes.polo || poloAcao(a.polo) === filtroAcoes.polo) && (!filtroAcoes.tribunal || a.tribunal === filtroAcoes.tribunal)
      && (!q || String(a.client_name || '').toLowerCase().includes(q) || (qd.length >= 4 && String(a.numero_processo || '').includes(qd))));
    $('#acoes-cont').textContent = `${lista.length} de ${itens.length}`;
    box.querySelectorAll('[data-polo]').forEach((b) => {
      const on = b.dataset.polo === filtroAcoes.polo;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.style.boxShadow = on ? 'inset 0 0 0 2px var(--navy)' : '';
    });
    if (!lista.length) { $('#acoes-lista').innerHTML = '<div class="card"><div class="empty">Nenhum item com esse filtro.</div></div>'; return; }
    // "Contra o cliente" vem antes; dentro disso, a publicação mais recente.
    const ordem = (a, b) => (poloAcao(a.polo) === 'P' ? 0 : 1) - (poloAcao(b.polo) === 'P' ? 0 : 1) || String(b.data_publicacao || '').localeCompare(String(a.data_publicacao || ''));
    if (filtroAcoes.agrupar === 'data') {
      $('#acoes-lista').innerHTML = `<div class="card" style="padding:4px 20px">${[...lista].sort((a, b) => String(b.data_publicacao || '').localeCompare(String(a.data_publicacao || ''))).map((a) => linha(a, true)).join('')}</div>`;
    } else {
      const grupos = new Map();
      for (const a of lista) { if (!grupos.has(a.client_id)) grupos.set(a.client_id, []); grupos.get(a.client_id).push(a); }
      $('#acoes-lista').innerHTML = [...grupos.values()].map((g) => g.sort(ordem))
        .sort((x, y) => ordem(x[0], y[0]) || String(x[0].client_name).localeCompare(String(y[0].client_name), 'pt-BR'))
        .map((g) => `<div class="card" style="padding:14px 20px 4px;margin-bottom:10px;overflow:visible">
          <div style="display:flex;gap:8px;align-items:baseline;flex-wrap:wrap;padding-bottom:10px">
            <strong style="font-size:15px;color:var(--navy-deep)">${esc(g[0].client_name)}</strong>
            <span class="sub" style="font-size:12.5px">${g.length} ${plural(g.length, 'processo(s)', { semNumero: true })} com este nome que não estão no CRM</span></div>
          ${g.map((a) => linha(a, false)).join('')}</div>`).join('');
    }
    $('#acoes-lista').querySelectorAll('[data-acao-id]').forEach((c) => c.querySelectorAll('[data-r]').forEach((b) => b.onclick = async () => {
      try {
        if (b.dataset.r === 'confirmar') {
          const r = await api(`/api/andamentos/acoes-novas/${c.dataset.acaoId}/confirmar`, { method: 'POST', body: '{}' });
          toast('Processo cadastrado e ligado ao cliente. Ele entra no monitoramento.');
          if (r.process_id) processDetail(r.process_id, () => {});
        } else {
          await api(`/api/andamentos/acoes-novas/${c.dataset.acaoId}/descartar`, { method: 'POST', body: '{}' });
          toast('Descartado. Esse processo não aparece de novo para este cliente.');
        }
        await andamentosAcoesNovas(box, aoMudar); if (aoMudar) aoMudar();
      } catch (e) { toast(e.message, 'error'); }
    }));
  };
  if (itens.length) {
    box.querySelectorAll('[data-polo]').forEach((b) => b.onclick = () => { filtroAcoes.polo = filtroAcoes.polo === b.dataset.polo ? '' : b.dataset.polo; desenhar(); });
    $('#acoes-q').oninput = (e) => { filtroAcoes.q = e.target.value.trim(); desenhar(); };
    $('#acoes-trib').onchange = (e) => { filtroAcoes.tribunal = e.target.value; desenhar(); };
    $('#acoes-agrupar').onchange = (e) => { filtroAcoes.agrupar = e.target.value; desenhar(); };
    desenhar();
  }
  $('#acoes-buscar').onclick = async () => {
    const b = $('#acoes-buscar'); b.disabled = true;
    const r = await buscarAcoesNovasNoDjen((feito, total) => { b.textContent = `Buscando… ${feito}/${total}`; });
    toast(r.bloqueado ? `O DJEN limitou a busca depois de ${r.feitos} ${plural(r.feitos, 'cliente(s)', { semNumero: true })}. Tente de novo mais tarde.` : `Busca concluída: ${r.novos} ${plural(r.novos, 'processo(s) novo(s)', { semNumero: true })} com nome de cliente.`, r.bloqueado ? 'error' : undefined);
    await andamentosAcoesNovas(box, aoMudar); if (aoMudar) aoMudar();
  };
}

// Busca no DJEN, pelo NAVEGADOR (o DJEN bloqueia o servidor), o nome de cada
// cliente ativo nos últimos 7 dias; manda ao CRM em lotes, que filtra e guarda.
let buscaAcoesEmAndamento = false;
async function buscarAcoesNovasNoDjen(onProgresso) {
  if (buscaAcoesEmAndamento) return { novos: 0, feitos: 0, bloqueado: false };
  buscaAcoesEmAndamento = true;
  try {
    const { clientes } = await api('/api/andamentos/acoes-novas/clientes');
    const desde = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
    let lote = [], novos = 0, feitos = 0, bloqueado = false;
    const enviar = async (finalizar) => {
      const r = await api('/api/andamentos/acoes-novas/busca', { method: 'POST', body: JSON.stringify({ resultados: lote, finalizar, bloqueado, clientes: feitos, achados: novos }) }).catch(() => ({ novos: 0 }));
      novos += r.novos || 0; lote = [];
    };
    for (const c of clientes) {
      const url = `https://comunicaapi.pje.jus.br/api/v1/comunicacao?pagina=1&itensPorPagina=100&nomeParte=${encodeURIComponent(c.nome)}&dataDisponibilizacaoInicio=${desde}`;
      try {
        const r = await fetch(url, { headers: { Accept: 'application/json' } });
        if (r.status === 429 || r.status === 403) { bloqueado = true; break; }
        if (r.ok) {
          const data = await r.json();
          const itens = (data.items || []).map((it) => ({
            numero_processo: it.numero_processo, siglaTribunal: it.siglaTribunal, nomeOrgao: it.nomeOrgao, nomeClasse: it.nomeClasse,
            tipoComunicacao: it.tipoComunicacao, data_disponibilizacao: it.data_disponibilizacao,
            texto: (it.texto || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600),
            destinatarios: (it.destinatarios || []).map((d) => ({ nome: d.nome, polo: d.polo })),
          }));
          if (itens.length) lote.push({ client_id: c.id, itens });
        }
      } catch { /* rede: segue para o próximo */ }
      feitos++;
      if (onProgresso) onProgresso(feitos, clientes.length);
      if (lote.length >= 20) await enviar(false);
      await new Promise((ok) => setTimeout(ok, 1200));
    }
    await enviar(true);
    return { novos, feitos, bloqueado };
  } finally { buscaAcoesEmAndamento = false; }
}

// Uma vez por dia, em segundo plano, quando a equipe abre o CRM.
async function autoBuscaAcoesNovasDiaria() {
  try {
    if (!['admin', 'advogado', 'staff'].includes(USER?.role)) return;
    const hoje = new Date().toISOString().slice(0, 10);
    if (localStorage.getItem('autoAcoesNovas') === hoje) return;
    const info = await api('/api/andamentos/acoes-novas/clientes').catch(() => null);
    if (!info) return;
    if (info.ultima_busca && new Date(info.ultima_busca).toISOString().slice(0, 10) === hoje) { localStorage.setItem('autoAcoesNovas', hoje); return; }
    localStorage.setItem('autoAcoesNovas', hoje);
    const r = await buscarAcoesNovasNoDjen();
    if (r.novos > 0) { toast(`${r.novos} ${plural(r.novos, 'possível(is) ação(ões) nova(s)', { semNumero: true })} envolvendo clientes. Veja em Andamentos nos tribunais.`); refreshBell(); }
  } catch {}
}

// Aba "Processos monitorados": a tabela de antes, sem mudança de uso.
async function andamentosProcessos(box) {
  box.innerHTML = `
    <div id="proc-revisar-clientes"></div>
    <div id="proc-duplicados"></div>
    <div class="toolbar">
      <select id="proc-filter"><option value="">Todos</option><option value="stale">Parados +30 dias</option></select>
    </div>
    <div class="card"><div id="proc-table"></div></div>`;
  revisarClientesProcessos();
  processosDuplicados();
  const load = async () => {
    const q = $('#proc-filter').value === 'stale' ? '?stale=30' : '';
    const rows = await api('/api/processes' + q);
    $('#proc-table').innerHTML = rows.length ? `
      <div class="table-scroll"><table><thead><tr><th>Processo</th><th>Cliente</th><th>Tribunal</th><th>Última movimentação</th><th>Data</th><th></th></tr></thead>
      <tbody>${rows.map((p) => { const mv = (p.last_movement_text || p.last_movement_title || '').replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch])); return `<tr>
        <td>${procNumHtml(p.process_number)}${p.dative_case_id ? ' <span class="etiqueta escura" title="Advocacia dativa (nomeação)">Dativo</span>' : ''}${p.partner_name ? ` <span class="etiqueta" title="Processo em parceria">Parceria ${esc(p.partner_name)}</span>` : ''}<br><small style="color:var(--text-muted)">${p.judicial_area || ''}</small></td>
        <td>${esc(p.client_name || '—')}</td><td>${p.court || '—'}</td>
        <td style="max-width:340px"><span style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${mv}">${mv || '—'}</span></td>
        <td style="white-space:nowrap">${p.last_movement_at ? fmtDate(p.last_movement_at) : '—'}</td>
        <td><button class="btn-sm" data-proc="${p.id}">Abrir</button></td></tr>`; }).join('')}</tbody></table></div>`
      : '<div class="empty">Nenhum processo monitorado</div>';
    document.querySelectorAll('[data-proc]').forEach((b) => b.onclick = () => processDetail(b.dataset.proc, load));
  };
  $('#proc-filter').onchange = load;
  await load();
}

// Ligação oficial com os tribunais (MNI). CPF e senha só vão para o servidor
// (que testa o login uma vez e guarda criptografado); nada disso volta para a tela.
// Chaves do Claude (extensão do Claude Desktop, 28/11/2026). A chave completa só aparece ao criar.
async function loadClaudePanel() {
  const box = $('#claude-panel');
  if (!box) return;
  const [chaves, conexoes] = await Promise.all([
    api('/api/claude-chaves').catch(() => []),
    api('/api/claude-chaves/conexoes').catch(() => []),
  ]);
  const dt = (v) => (v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'nunca');
  const enderecoMcp = `${location.origin}/mcp`;
  box.innerHTML = `
    <h4 style="margin:0 0 4px;color:var(--navy)">Conectar pelo login (recomendado)</h4>
    <p class="sub" style="margin:0 0 8px">No Claude (Desktop, navegador ou celular): Configurações → Conectores → Adicionar conector personalizado. Cole o endereço abaixo e entre com o seu login do CRM. Não precisa de chave nem de instalar nada.</p>
    <div style="display:flex;gap:8px;margin-bottom:10px"><input id="claude-mcp-url" readonly value="${esc(enderecoMcp)}" style="flex:1;font-family:monospace" aria-label="Endereço do conector" />
      <button class="btn-gold btn-sm" id="claude-mcp-copiar" type="button">Copiar</button></div>
    ${conexoes.length ? conexoes.map((c) => `
      <div style="display:flex;align-items:center;gap:10px;border:1px solid var(--border, #e3e3e3);border-radius:8px;padding:10px 12px;margin-bottom:8px">
        <div style="flex:1"><strong>${esc(c.nome)}</strong> <span class="sub">conectado pelo login</span>
          <div class="sub" style="font-size:12px">Desde ${dt(c.criada_em)} · último uso: ${dt(c.ultimo_uso)} · ${c.usos} ${plural(c.usos, 'pedido(s)', { semNumero: true })}</div></div>
        <button class="btn-ghost btn-sm claude-desconectar" data-id="${c.id}" type="button">Revogar</button>
      </div>`).join('') : '<p class="sub" style="margin:0 0 10px">Nenhum Claude conectado pelo login.</p>'}
    <h4 style="margin:16px 0 4px;color:var(--navy)">Chave da extensão (para enviar arquivos do computador)</h4>
    ${chaves.length ? chaves.map((c) => `
      <div style="display:flex;align-items:center;gap:10px;border:1px solid var(--border, #e3e3e3);border-radius:8px;padding:10px 12px;margin-bottom:8px">
        <div style="flex:1"><strong>${esc(c.nome)}</strong> <span class="sub" style="font-family:monospace">${esc(c.prefixo)}…</span>
          <div class="sub" style="font-size:12px">Criada em ${dt(c.criada_em)} · último uso: ${dt(c.ultimo_uso)} · ${c.usos} ${plural(c.usos, 'consulta(s)', { semNumero: true })}</div></div>
        <button class="btn-ghost btn-sm claude-revogar" data-id="${c.id}" type="button">Revogar</button>
      </div>`).join('') : '<p class="sub" style="margin:0 0 10px">Nenhuma chave ativa.</p>'}
    <div class="form-row" style="margin-top:6px;align-items:flex-end">
      <label>Nome da chave<input id="claude-nome" placeholder="ex.: Claude do notebook" maxlength="80" /></label>
      <button class="btn-gold btn-sm" id="claude-criar" type="button">Gerar chave</button>
    </div>
    <div id="claude-nova" style="display:none;margin-top:10px;border:1px solid var(--gold, #c9a227);border-radius:8px;padding:12px">
      <strong>Copie agora: a chave não aparece de novo.</strong>
      <div style="display:flex;gap:8px;margin-top:8px"><input id="claude-chave" readonly style="flex:1;font-family:monospace" aria-label="Chave gerada" />
      <button class="btn-gold btn-sm" id="claude-copiar" type="button">Copiar</button></div>
    </div>`;
  $('#claude-mcp-copiar').onclick = async () => { try { await navigator.clipboard.writeText(enderecoMcp); toast('Endereço copiado'); } catch { $('#claude-mcp-url').select(); } };
  box.querySelectorAll('.claude-desconectar').forEach((b) => b.onclick = async () => {
    if (!confirm('Revogar esta conexão? Aquele Claude deixa de acessar o CRM na hora.')) return;
    try { await api(`/api/claude-chaves/conexoes/${b.dataset.id}`, { method: 'DELETE' }); toast('Conexão revogada'); loadClaudePanel(); } catch (e) { toast(e.message, 'error'); }
  });
  box.querySelectorAll('.claude-revogar').forEach((b) => b.onclick = async () => {
    if (!confirm('Revogar esta chave? O Claude que usa ela deixa de acessar o CRM na hora.')) return;
    try { await api(`/api/claude-chaves/${b.dataset.id}`, { method: 'DELETE' }); toast('Chave revogada'); loadClaudePanel(); } catch (e) { toast(e.message, 'error'); }
  });
  $('#claude-criar').onclick = async () => {
    const nome = $('#claude-nome').value.trim();
    if (!nome) { toast('Dê um nome para a chave', 'error'); return; }
    try {
      const r = await api('/api/claude-chaves', { method: 'POST', body: JSON.stringify({ nome }) });
      await loadClaudePanel();
      $('#claude-nova').style.display = 'block';
      $('#claude-chave').value = r.chave;
      $('#claude-copiar').onclick = async () => { try { await navigator.clipboard.writeText(r.chave); toast('Chave copiada'); } catch { $('#claude-chave').select(); } };
    } catch (e) { toast(e.message, 'error'); }
  };
}

async function loadMniPanel() {
  const box = $('#mni-panel');
  if (!box) return;
  const [sistemas, avisos] = await Promise.all([
    api('/api/mni/sistemas').catch(() => []),
    api('/api/mni/avisos').catch(() => []),
  ]);
  const dt = (v) => (v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
  const dia = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '—');
  const hoje = new Date().toISOString().slice(0, 10);
  const tipos = { INT: 'Intimação', CIT: 'Citação', NOT: 'Notificação', VIS: 'Vista', URG: 'Urgente' };
  const situacao = (s) => {
    if (!s.cadastrado) return '<span class="sub">Sem login cadastrado</span>';
    if (!s.ativo) return `<span style="color:var(--red);font-weight:600">Parado: ${esc(s.ultimo_erro || 'login recusado')}</span>`;
    const erro = s.ultimo_erro ? ` · <span style="color:var(--red)">última tentativa falhou: ${esc(s.ultimo_erro)}</span>` : '';
    return `<span style="color:var(--green, #1f7a4d);font-weight:600">Ligado</span> · última consulta ok: ${dt(s.ultimo_ok_em)} · ${s.avisos_pendentes} ${plural(s.avisos_pendentes, 'intimação(ões) pendente(s)', { semNumero: true })}${erro}`;
  };
  // TJES e os sites do PJe-JT bloqueiam o servidor do CRM: a consulta sai pelo computador do escritório.
  const ponte = (s) => {
    if (!s.via_escritorio) return '';
    const estado = s.ponte_conectada
      ? '<span style="color:var(--green, #1f7a4d);font-weight:600">conectado</span>'
      : `<span style="color:var(--red);font-weight:600">desligado</span>${s.ponte_ultimo_contato ? ` (último contato ${dt(s.ponte_ultimo_contato)})` : ''} — ligue o computador do escritório para consultar este sistema`;
    return `<div class="sub" style="font-size:12px;margin-top:2px">Consulta pelo computador do escritório: ${estado}</div>`;
  };
  box.innerHTML = `
    ${sistemas.map((s) => `
      <div class="mni-sis" data-id="${esc(s.id)}" style="border:1px solid var(--border, #e3e3e3);border-radius:8px;padding:12px;margin-bottom:10px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <div><strong>${esc(s.nome)}</strong><div style="font-size:12.5px;margin-top:2px">${situacao(s)}</div>${ponte(s)}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button class="btn-sm mni-editar" type="button">${s.cadastrado ? 'Trocar login' : 'Cadastrar login'}</button>
            ${s.cadastrado ? '<button class="btn-sm mni-remover" type="button">Remover</button>' : ''}
          </div>
        </div>
        <form class="mni-form" style="display:none;margin-top:10px" autocomplete="off">
          <div class="form-row">
            <label>CPF<input name="cpf" inputmode="numeric" autocomplete="off" placeholder="só números" maxlength="14" required /></label>
            <label>Senha deste sistema<input name="senha" type="password" autocomplete="new-password" required /></label>
          </div>
          ${s.pelo_site ? `<label style="display:block;margin-top:8px">Chave do autenticador (2 fatores)<input name="chave" type="password" autocomplete="off" spellcheck="false" placeholder="texto longo que aparece junto do QR code" /></label>
          <p class="sub" style="font-size:12px;margin:4px 0">Não é o código de 6 dígitos: é a chave do QR code. Para obter, na conta do PJe (PDPJ) configure o autenticador de novo e, na tela do QR code, peça para ver a chave em texto. Leia o QR com o celular <strong>e</strong> cole a chave aqui: os dois geram o mesmo código. Fica guardada criptografada; com ela o CRM entra sozinho.</p>` : ''}
          ${s.pelo_site
            ? '<p class="sub" style="font-size:12px;margin:6px 0">Mesmo CPF, senha e chave do autenticador do PJe da Justiça do Trabalho (login da plataforma nacional, PDPJ): servem igual no TRT17, TRT9, TRT4 e TST. O robô entra no site como a Dra. e só lê: não abre intimação, não assina e não envia nada. Se o site pedir código no celular, ele para e avisa. Confira antes: o teste conta como uma tentativa de login.</p>'
            : '<p class="sub" style="font-size:12px;margin:6px 0">Cada sistema tem a sua senha (a do 1º grau pode não servir no 2º grau). Confira antes: o teste conta como uma tentativa de login.</p>'}
          <button class="btn-gold btn-sm" type="submit">Testar e salvar</button>
          <button class="btn-sm mni-cancelar" type="button">Cancelar</button>
        </form>
      </div>`).join('')}
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin:14px 0 6px">
      <h4 style="margin:0;color:var(--navy)">Intimações pendentes no tribunal (${avisos.length})</h4>
      ${sistemas.some((s) => s.ativo) ? `<button class="btn-gold btn-sm" id="mni-rodar" type="button">${svgIcon('refresh')} Consultar agora</button>` : ''}
    </div>
    ${avisos.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Ciência automática em</th><th>Processo</th><th>Cliente</th><th>Tipo</th><th>Órgão</th><th>Sistema</th></tr></thead><tbody>
      ${avisos.map((a) => {
        const d = a.ciencia_automatica_em ? String(a.ciencia_automatica_em).slice(0, 10) : null;
        const dias = d ? Math.round((new Date(d + 'T12:00:00') - new Date(hoje + 'T12:00:00')) / 86400000) : null;
        const cor = dias != null && dias <= 2 ? 'color:var(--red);font-weight:700' : '';
        const quando = dias == null ? '' : ` <span class="sub">(${dias < 0 ? 'já passou' : dias === 0 ? 'hoje' : `em ${dias} ${plural(dias, 'dia(s)', { semNumero: true })}`})</span>`;
        return `<tr>
          <td style="${cor}">${dia(d)}${quando}</td>
          <td>${a.process_id ? `<a href="#" class="mni-proc" data-proc="${Number(a.process_id)}">${esc(a.numero_processo || '')}</a>` : esc(a.numero_processo || '—')}</td>
          <td>${esc(a.client_name || '—')}</td>
          <td>${esc(tipos[String(a.tipo_comunicacao || '').toUpperCase()] || a.tipo_comunicacao || '—')}</td>
          <td>${esc(a.orgao_julgador || '—')}</td>
          <td>${esc(a.sistema_nome)}</td>
        </tr>`;
      }).join('')}
    </tbody></table></div>
    <p class="sub" style="font-size:12px;margin-top:6px">Some daqui quando a intimação for aberta no sistema do tribunal. Se ninguém abrir, a ciência vira automática na data indicada e o prazo começa a contar.</p>`
    : '<p class="sub" style="margin:0">Nenhuma intimação pendente nos sistemas ligados.</p>'}`;

  box.querySelectorAll('.mni-sis').forEach((el) => {
    const id = el.dataset.id;
    const form = el.querySelector('.mni-form');
    el.querySelector('.mni-editar').onclick = () => { form.style.display = ''; form.cpf.focus(); };
    el.querySelector('.mni-cancelar').onclick = () => { form.reset(); form.style.display = 'none'; };
    const rem = el.querySelector('.mni-remover');
    if (rem) rem.onclick = async () => {
      if (!await uiConfirm('Remover o login deste sistema? O CRM para de consultar este tribunal.')) return;
      try { await api(`/api/mni/sistemas/${id}`, { method: 'DELETE' }); toast('Login removido'); loadMniPanel(); }
      catch (e) { toast(e.message, 'error'); }
    };
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      const b = form.querySelector('button[type=submit]');
      b.disabled = true; b.textContent = 'Testando no tribunal...';
      try {
        const r = await api(`/api/mni/sistemas/${id}`, { method: 'PUT', body: JSON.stringify({ cpf: form.cpf.value, senha: form.senha.value, chave_autenticador: form.chave ? form.chave.value : undefined }) });
        form.reset();
        toast(r.mensagem || 'Login salvo');
        loadMniPanel();
      } catch (e) {
        form.senha.value = '';
        if (form.chave) form.chave.value = '';
        toast(e.message, 'error');
        b.disabled = false; b.textContent = 'Testar e salvar';
      }
    };
  });
  box.querySelectorAll('.mni-proc').forEach((l) => l.onclick = (ev) => { ev.preventDefault(); processDetail(l.dataset.proc, loadMniPanel); });
  const rodar = $('#mni-rodar');
  if (rodar) rodar.onclick = async () => {
    rodar.disabled = true; rodar.textContent = 'Consultando os tribunais...';
    try {
      const r = await api('/api/mni/rodar', { method: 'POST', body: '{}' });
      if (r.pulado) { toast('Já há uma consulta aos tribunais em andamento. Aguarde alguns minutos e confira de novo.'); loadMniPanel(); return; }
      toast(`Consulta concluída · ${r.avisos_pendentes} ${plural(r.avisos_pendentes, 'intimação(ões) pendente(s)', { semNumero: true })} · ${r.movimentacoes_novas} ${plural(r.movimentacoes_novas, 'movimentação(ões) nova(s)', { semNumero: true })}${r.falhas ? ' · atenção: ' + r.falhas : ''}`, r.falhas ? 'error' : undefined);
      loadMniPanel();
    } catch (e) { toast(e.message, 'error'); rodar.disabled = false; rodar.textContent = 'Consultar agora'; }
  };
}

// Painel de conexão do e-mail de monitoramento processual (item 7 — plano B
// do DJEN). Mesmo padrão visual/fluxo do painel do Gmail da parceria acima
// (loadInboxPanel), mas conta OAuth separada e dedicada — a escolha de QUAL
// e-mail conectar é da Dra. Letícia, não é assumida pelo sistema.
async function loadCourtEmailPanel() {
  const box = $('#court-email-panel');
  if (!box) return;
  const st = await api('/api/court-email-monitor').catch(() => ({ connected: false }));
  if (!st.connected) {
    box.innerHTML = `<button class="btn-gold btn-sm" id="ce-connect">Conectar e-mail de monitoramento judicial</button>`;
    $('#ce-connect').onclick = async () => {
      try { const { url } = await api('/api/court-email-monitor/auth-url'); window.location.href = url; }
      catch (e) { toast(e.message, 'error'); }
    };
    return;
  }
  const last = st.last_check_at ? new Date(st.last_check_at).toLocaleString('pt-BR') : 'ainda não rodou';
  box.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <div style="font-size:13px">Conectado: <strong>${esc(st.google_email || '—')}</strong> · última checagem: ${last}${typeof st.last_check_found === 'number' ? ` (${st.last_check_found} ${plural(st.last_check_found, 'nova(s)', { semNumero: true })} na última vez)` : ''} ${st.active ? '' : '<span style="color:var(--red)">(pausado)</span>'}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn-gold btn-sm" id="ce-scan">${svgIcon('refresh')} Verificar agora</button><button class="btn-sm" id="ce-disc">Desconectar</button></div>
    </div>
    ${st.expirada ? `<div style="margin-top:8px;padding:8px 10px;border-radius:6px;background:var(--red-bg);color:var(--red);font-size:12.5px;font-weight:600;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">${svgIcon('alert')} A conexão com o Google expirou — os e-mails do tribunal não estão sendo lidos. <button class="btn-gold btn-sm" id="ce-reconnect">Reconectar</button></div>` : ''}`;
  $('#ce-scan').onclick = async () => {
    const b = $('#ce-scan'); b.disabled = true; b.textContent = 'Verificando...';
    try {
      const r = await api('/api/court-email-monitor/scan-now', { method: 'POST', body: '{}' });
      toast(`Verificação concluída · ${r.novos} ${plural(r.novos, 'nova(s) movimentação(ões)', { semNumero: true })} · ${r.verificados} ${plural(r.verificados, 'e-mail(is) analisado(s)', { semNumero: true })}`);
      loadCourtEmailPanel();
    } catch (e) { toast(e.message, 'error'); }
    finally { b.disabled = false; b.textContent = 'Verificar agora'; }
  };
  $('#ce-disc').onclick = async () => {
    if (!await uiConfirm('Desconectar o e-mail de monitoramento judicial?')) return;
    try { await api('/api/court-email-monitor/disconnect', { method: 'POST', body: '{}' }); toast('Desconectado'); loadCourtEmailPanel(); }
    catch (e) { toast(e.message, 'error'); }
  };
}

// Fila de importações pendentes (revisão antes de criar cliente/casos).
async function loadImportQueue(partners, onChange) {
  const box = $('#parc-import-queue');
  if (!box) return;
  const rows = await api('/api/email-intake?status=pendente').catch(() => []);
  if (!rows.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="card" style="margin-bottom:14px;border-left:3px solid var(--gold,#b08d57)">
    <div style="padding:10px 14px;font-weight:600">Importados do e-mail — aguardando revisão (${rows.length})</div>
    <table><thead><tr><th>Cliente</th><th>Casos</th><th>Origem</th><th>Chegou em</th><th></th></tr></thead><tbody>
    ${rows.map((r) => {
      // Data em que o e-mail chegou no Gmail; sem ela (colado à mão), a data da importação.
      const quando = r.received_at || r.created_at;
      const dataHora = quando ? new Date(quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) : '—';
      const p = r.parsed || {};
      const casos = (p.casos || []).map((c) => `${INTAKE_AREAS.find((a) => a.v === c.area)?.t || c.area}${c.tipo ? ' · ' + esc(c.tipo) : ''}${c.banco ? ' (' + esc(c.banco) + ')' : ''}`).join('<br>');
      return `<tr>
        <td><strong>${esc(p.cliente?.nome || '—')}</strong>${p.cliente?.cpf ? '<br><small>' + esc(p.cliente.cpf) + '</small>' : ''}</td>
        <td style="font-size:12px">${casos || '<span style="color:var(--red)">não estruturado</span>'}</td>
        <td><small>${esc(r.from_email || r.source || '')}</small></td>
        <td style="white-space:nowrap;font-variant-numeric:tabular-nums"><small>${dataHora}${r.received_at ? '' : '<br><span style="color:var(--text-muted)">importado em</span>'}</small></td>
        <td style="white-space:nowrap"><button class="btn-sm btn-gold" data-review="${r.id}">Revisar</button> <button class="btn-sm" data-discard="${r.id}">×</button></td>
      </tr>`;
    }).join('')}</tbody></table></div>`;
  box.querySelectorAll('[data-review]').forEach((b) => b.onclick = async () => {
    const r = (await api('/api/email-intake?status=pendente')).find((x) => x.id == b.dataset.review);
    if (r) reviewImportForm(r, partners, onChange);
  });
  box.querySelectorAll('[data-discard]').forEach((b) => b.onclick = async () => {
    if (!await uiConfirm('Descartar esta importação?')) return;
    try { await api(`/api/email-intake/${b.dataset.discard}/discard`, { method: 'POST', body: '{}' }); toast('Descartado'); onChange(); }
    catch (e) { toast(e.message, 'error'); }
  });
}

// Colar o e-mail do parceiro → IA estrutura → cai na fila de revisão.
function importEmailForm(partners, defaultPartnerId, onSave) {
  const form = el(`<form class="form-grid">
    <p style="font-size:13px;color:var(--text-muted)">Cole o <strong>assunto e o corpo</strong> do e-mail do parceiro. A IA lê os dois e separa em casos por contraparte (banco/produto). Nada é criado ainda — vai para a fila de revisão.</p>
    ${field('Parceiro', 'partner_id', { value: defaultPartnerId, options: partners.map((p) => ({ v: p.id, t: p.name })) })}
    ${field('Assunto do e-mail', 'subject')}
    <p style="font-size:12px;color:var(--text-muted);margin:-6px 0 2px">Cole também o assunto — as contrapartes costumam vir nele (ex.: "Banco PAN (RCC) e Agibank (RMC) — Fulano").</p>
    ${field('E-mail do remetente (opcional)', 'from_email')}
    <label>Texto do e-mail *<textarea name="raw_text" rows="12" placeholder="Cole aqui o conteúdo do e-mail..." required></textarea></label>
    <button type="submit" class="btn-primary">Analisar com IA</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Analisando...';
    try {
      const body = Object.fromEntries(new FormData(form));
      const out = await api('/api/email-intake/parse', { method: 'POST', body: JSON.stringify(body) });
      closeModal();
      if (out.warning) toast(out.warning, 'error');
      else toast('E-mail analisado — revise na fila');
      onSave();
      if (out.parsed) { const r = (await api('/api/email-intake?status=pendente')).find((x) => x.id == out.id); if (r) reviewImportForm(r, partners, onSave); }
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = 'Analisar com IA'; }
  };
  openModal('Importar cliente do e-mail', form);
}

// Revisar/editar os dados extraídos e confirmar (cria cliente + casos + entrada).
function reviewImportForm(imp, partners, onSave) {
  const p = imp.parsed || { cliente: { nome: '' }, casos: [] };
  const cl = p.cliente || {};
  let casos = (p.casos && p.casos.length ? p.casos : [{ area: 'outro' }]).map((c) => ({ ...c }));
  const wrap = el('<div></div>');
  const render = () => {
    wrap.innerHTML = `<form class="form-grid" id="rev-form">
      <div class="form-row">${field('Nome do cliente *', 'nome', { value: cl.nome || '' })}${field('CPF', 'cpf', { value: cl.cpf || '' })}</div>
      <div class="form-row">${field('E-mail', 'email', { value: cl.email || '' })}${field('Telefone', 'telefone', { value: cl.telefone || '' })}</div>
      <div style="font-weight:600;margin-top:6px">Casos (${casos.length}) — cada um vira um processo na esteira</div>
      <div id="rev-casos"></div>
      <button type="button" class="btn-ghost btn-sm" id="add-caso">+ Adicionar caso</button>
      <button type="submit" class="btn-primary">✓ Confirmar e cadastrar</button>
    </form>`;
    const cbox = wrap.querySelector('#rev-casos');
    cbox.innerHTML = casos.map((c, i) => `<div class="card" style="padding:10px 12px;margin:6px 0">
      <div class="form-row">${field('Área', `area_${i}`, { value: c.area || 'outro', options: INTAKE_AREAS })}${field('Tipo (ex.: empréstimo pessoal)', `tipo_${i}`, { value: c.tipo || '' })}</div>
      <div class="form-row">${field('Banco/instituição', `banco_${i}`, { value: c.banco || '' })}${field('Descrição', `descricao_${i}`, { value: c.descricao || '' })}</div>
      ${casos.length > 1 ? `<button type="button" class="btn-sm" data-rm="${i}">Remover caso</button>` : ''}
    </div>`).join('');
    const collect = () => {
      const f = wrap.querySelector('#rev-form');
      const g = (n) => f.querySelector(`[name="${n}"]`)?.value?.trim() || '';
      return {
        cliente: { nome: g('nome'), cpf: g('cpf'), email: g('email'), telefone: g('telefone') },
        casos: casos.map((_, i) => ({ area: g(`area_${i}`) || 'outro', tipo: g(`tipo_${i}`), banco: g(`banco_${i}`), descricao: g(`descricao_${i}`) })),
      };
    };
    wrap.querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => { casos = collect().casos; casos.splice(Number(b.dataset.rm), 1); Object.assign(cl, collect().cliente); render(); });
    wrap.querySelector('#add-caso').onclick = () => { const cur = collect(); casos = cur.casos.concat([{ area: 'outro' }]); Object.assign(cl, cur.cliente); render(); };
    wrap.querySelector('#rev-form').onsubmit = async (e) => {
      e.preventDefault();
      const parsed = collect();
      if (!parsed.cliente.nome) { toast('Informe o nome do cliente', 'error'); return; }
      const btn = wrap.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Cadastrando...';
      try {
        const out = await api(`/api/email-intake/${imp.id}/confirm`, { method: 'POST', body: JSON.stringify({ parsed }) });
        closeModal(); toast(`Cliente cadastrado · ${out.caseIds.length} ${plural(out.caseIds.length, 'caso(s)', { semNumero: true })}${out.entrada ? ' · entrada R$ ' + Number(out.entrada).toFixed(2) : ''}`); onSave();
      } catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = '✓ Confirmar e cadastrar'; }
    };
  };
  render();
  openModal('Revisar importação', wrap);
}

function parceriaCaseForm(partners, defaultPartnerId, onSave) {
  const AREAS_OPT = [['trabalhista', 'Trabalhista'], ['civel', 'Cível'], ['familia', 'Família'], ['previdenciario', 'Previdenciário'], ['consumidor', 'Consumidor'], ['gestante', 'Gestante'], ['outro', 'Outro']].map(([v, t]) => ({ v, t }));
  const form = el(`<form class="form-grid">
    ${field('Parceiro', 'partner_id', { options: partners.map((p) => ({ v: p.id, t: p.name })) })}
    ${field('Cliente *', 'client_name')}
    <div class="form-row">${field('CPF', 'cpf')}${field('E-mail', 'email', { type: 'email' })}</div>
    <div class="form-row">${field('Telefone', 'phone')}${field('Área', 'legal_area', { options: AREAS_OPT })}</div>
    ${field('Processos (um por linha: título ou nº). Vazio = 1 processo.', 'processos_text', { type: 'textarea' })}
    ${field('Resumo do caso (vai para a produção)', 'case_summary', { type: 'textarea' })}
    <p class="sub">A entrada por protocolo é calculada pelo nº de processos e já é lançada no financeiro (100% do escritório).</p>
    <button type="submit" class="btn-primary">Registrar caso de parceria</button>
  </form>`);
  const psel = form.querySelector('[name=partner_id]'); if (psel && defaultPartnerId) psel.value = defaultPartnerId;
  form.onsubmit = async (e) => {
    e.preventDefault();
    const b = Object.fromEntries(new FormData(form));
    if (!b.client_name || !b.client_name.trim()) { toast('Informe o cliente', 'error'); return; }
    const procs = (b.processos_text || '').split('\n').map((s) => s.trim()).filter(Boolean).map((t) => ({ title: t }));
    const body = { client_name: b.client_name, cpf: b.cpf, email: b.email, phone: b.phone, legal_area: b.legal_area, case_summary: b.case_summary, processos: procs };
    try {
      const r = await api(`/api/partners/${b.partner_id}/cases`, { method: 'POST', body: JSON.stringify(body) });
      closeModal(); toast(`Registrado · ${r.case_ids.length} ${plural(r.case_ids.length, 'processo(s)', { semNumero: true })} na esteira · entrada ${money(r.entrada)}`); onSave && onSave();
    } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Novo caso de parceria', form);
}

function resultadoForm(caseId, clientName, onSave) {
  const form = el(`<form class="form-grid">
    <p class="sub">${esc(clientName || '')}</p>
    ${field('Tipo de resultado', 'kind', { options: [{ v: 'exito', t: 'Êxito (% sobre o ganho)' }, { v: 'sucumbencia', t: 'Sucumbência' }] })}
    ${field('Valor *', 'amount', { type: 'number' })}
    <p class="sub">No êxito, informe o <strong>valor ganho no processo</strong> (o sistema aplica o % do acordo). Na sucumbência, o <strong>valor recebido</strong>. A receita do escritório e o repasse ao parceiro (50/50) são lançados automaticamente.</p>
    <button type="submit" class="btn-primary">Registrar resultado</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const b = Object.fromEntries(new FormData(form));
    if (!Number(b.amount)) { toast('Informe o valor', 'error'); return; }
    try {
      const r = await api(`/api/partners/cases/${caseId}/resultado`, { method: 'POST', body: JSON.stringify({ kind: b.kind, amount: b.amount }) });
      closeModal(); toast(`Receita ${money(r.receita)} · repasse ao parceiro ${money(r.repasse)}`); onSave && onSave();
    } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Registrar resultado (êxito/sucumbência)', form);
}

// ── Fechamento do caso de parceria com RPV (13/11/2026) ──────────────────────
// A Dra. saca o RPV, repassa à parceira (parte da cliente + parte da parceria),
// a parceira paga a cliente e manda recibo + vídeo-depoimento. Aqui se registram
// os valores (o caso fica finalizado) e se anexam os dois comprovantes.
const brNum = (v) => (v === null || v === undefined || v === '') ? '' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Mesma conta de src/services/fechamentoRpvParceria.ts (calcularDivisaoRpv), em centavos.
function divisaoRpvTela(sacado, honPct, parcPct, cliente, parceira) {
  const c = (v) => Math.round(Number(v || 0) * 100);
  const s = c(sacado);
  const cli = cliente !== null ? c(cliente) : Math.round(s * (1 - honPct / 100));
  const hon = s - cli;
  const par = parceira !== null ? c(parceira) : Math.round(hon * parcPct / 100);
  return { sacado: s / 100, cliente: cli / 100, honorarios: hon / 100, parceira: par / 100, escritorio: (hon - par) / 100, repasse: (cli + par) / 100 };
}
function tipoDoArquivo(file, tipo) {
  if (file.type) return file.type;
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const mapa = { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', '3gp': 'video/3gpp', pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', heic: 'image/heic' };
  return mapa[ext] || (tipo === 'video' ? 'video/mp4' : 'application/octet-stream');
}
// Envia o arquivo cru (sem base64), com barra de progresso. Vai para a pasta do caso no Drive.
function enviarArquivoFechamento(caseId, tipo, file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/partners/cases/${caseId}/fechamento/arquivo?tipo=${tipo}&nome=${encodeURIComponent(file.name)}`);
    if (TOKEN) xhr.setRequestHeader('Authorization', `Bearer ${TOKEN}`);
    xhr.setRequestHeader('Content-Type', tipoDoArquivo(file, tipo));
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round(e.loaded * 100 / e.total)); };
    xhr.onload = () => {
      let d = null; try { d = JSON.parse(xhr.responseText); } catch { /* resposta sem JSON (ex.: 413 do servidor) */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(d);
      else reject(new Error(d?.error || (xhr.status === 413 ? 'Arquivo grande demais: cole o link do Drive' : `Falha no envio (${xhr.status})`)));
    };
    xhr.onerror = () => reject(new Error('A conexão caiu durante o envio'));
    xhr.send(file);
  });
}

async function fechamentoRpvForm(caseId, onSave) {
  let info;
  try { info = await api(`/api/partners/cases/${caseId}/fechamento`); } catch (err) { toast(err.message, 'error'); return; }
  const f = info.fechamento || {};
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const d10 = (v) => v ? String(v).slice(0, 10) : '';
  const linhaComprovante = (tipo, rotulo, nome, url, noCrm, docId) => {
    const atual = url
      ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(nome || 'abrir')}</a>`
      : (noCrm ? `<a href="#" data-doc-file="${docId}">${esc(nome || 'abrir')}</a>` : '');
    return `<fieldset class="card" style="padding:10px 12px;margin:0;border:1px solid var(--border)">
      <legend style="font-weight:600;font-size:13px;padding:0 4px">${rotulo}</legend>
      ${atual ? `<div style="font-size:13px;margin-bottom:6px">✓ Anexado: ${atual} <span style="color:var(--text-muted)">(enviar outro substitui)</span></div>`
        : `<div style="font-size:13px;margin-bottom:6px;color:var(--gold-deep,#a67a34)">Ainda não anexado</div>`}
      <div class="form-row">
        <label>Arquivo<input type="file" name="arq_${tipo}" accept="${tipo === 'video' ? 'video/*' : 'application/pdf,image/*'}"></label>
        <label>ou link (Drive)<input type="url" name="link_${tipo}" placeholder="https://drive.google.com/..."></label>
      </div>
      <div class="fech-prog" data-prog="${tipo}" style="display:none;font-size:12px;color:var(--text-muted)"><progress max="100" value="0" style="width:100%"></progress><span></span></div>
    </fieldset>`;
  };
  const form = el(`<form class="form-grid">
    <p class="sub">${esc(info.caso.client_name || '')}${info.caso.case_number ? ` · proc. ${esc(info.caso.case_number)}` : ''} · ${esc(info.caso.partner_name || '')}</p>
    <div class="form-row">${moneyField('Valor sacado do RPV *', 'valor_sacado', brNum(f.valor_sacado))}${field('Data do saque', 'data_saque', { type: 'date', value: d10(f.data_saque) || hoje })}</div>
    <div class="form-row">${field('Honorários (%)', 'honorarios_percentual', { type: 'number', step: '0.01', value: f.honorarios_percentual ?? info.acordo.honorarios_percentual })}${field('Fatia da parceria nos honorários (%)', 'parceira_percentual', { type: 'number', step: '0.01', value: f.parceira_percentual ?? info.acordo.parceira_percentual })}</div>
    <details id="fech-ajuste">
      <summary style="cursor:pointer;font-size:13px">Valores diferentes do cálculo? (o que a cliente e a parceria receberam de fato)</summary>
      <div class="form-row" style="margin-top:8px">${moneyField('Valor pago à cliente', 'valor_cliente', '')}${moneyField('Valor que ficou com a parceria', 'valor_parceira', '')}</div>
      <p class="sub" style="margin:0">Deixe em branco para usar os percentuais acima.</p>
    </details>
    <div id="fech-resumo" class="card" style="padding:12px 16px;background:var(--surface-2)"></div>
    <div class="form-row">${field('Data do repasse à parceira', 'data_repasse', { type: 'date', value: d10(f.data_repasse) || hoje })}${field('Data em que a cliente recebeu', 'data_pagamento_cliente', { type: 'date', value: d10(f.data_pagamento_cliente) })}</div>
    <div style="font-weight:600;margin-top:4px">Comprovantes da parceira</div>
    ${linhaComprovante('recibo', 'Recibo assinado pela cliente', f.recibo_nome, f.recibo_url, Number(f.recibo_no_crm), f.recibo_document_id)}
    ${linhaComprovante('video', 'Vídeo-depoimento do recebimento', f.video_nome, f.video_url, 0, f.video_document_id)}
    ${field('Observações', 'observacoes', { type: 'textarea', value: f.observacoes || '' })}
    <p class="sub">Ao salvar, o caso fica <strong>finalizado</strong>, a receita dos honorários entra como recebida e o repasse da parceria como repassado. Nada é enviado à cliente. O recibo e o vídeo vão para a pasta do caso no Drive.</p>
    <button type="submit" class="btn-primary">${f.id ? 'Salvar fechamento' : 'Finalizar caso'}</button>
  </form>`);
  // Valores ajustados: só preenche se diferem do cálculo (senão o campo fica em branco = automático)
  if (f.id) {
    const auto = divisaoRpvTela(f.valor_sacado, Number(f.honorarios_percentual), Number(f.parceira_percentual), null, null);
    if (Number(f.valor_cliente) !== auto.cliente) form.querySelector('[name=valor_cliente]').value = brNum(f.valor_cliente);
    const autoParc = divisaoRpvTela(f.valor_sacado, Number(f.honorarios_percentual), Number(f.parceira_percentual), Number(f.valor_cliente), null);
    if (Number(f.valor_parceira) !== autoParc.parceira) form.querySelector('[name=valor_parceira]').value = brNum(f.valor_parceira);
    form.querySelector('#fech-ajuste').open = !!(form.querySelector('[name=valor_cliente]').value || form.querySelector('[name=valor_parceira]').value);
  }
  const g = (n) => form.querySelector(`[name=${n}]`).value;
  const opcional = (n) => (g(n).trim() === '' ? null : parseMoneyBR(g(n)));
  const resumo = () => {
    const d = divisaoRpvTela(parseMoneyBR(g('valor_sacado')), Number(g('honorarios_percentual')) || 0, Number(g('parceira_percentual')) || 0, opcional('valor_cliente'), opcional('valor_parceira'));
    const linha = (t, v, extra = '', forte = false) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:3px 0;${forte ? 'font-weight:700;border-top:1px solid var(--border);margin-top:4px;padding-top:6px' : ''}"><span>${t}${extra ? ` <small style="color:var(--text-muted)">${extra}</small>` : ''}</span><span style="font-variant-numeric:tabular-nums">${money(v)}</span></div>`;
    const invalido = d.sacado <= 0 || d.cliente < 0 || d.cliente > d.sacado || d.parceira < 0 || d.parceira > Math.max(d.honorarios, 0);
    form.querySelector('#fech-resumo').innerHTML =linha('Valor sacado', d.sacado)
      + linha('Vai para a cliente', d.cliente)
      + linha('Fica com a parceria', d.parceira)
      + linha('Repasse à parceira', d.repasse, '(cliente + parceria)', true)
      + linha('Entra no nosso caixa', d.escritorio, `(honorários ${money(d.honorarios)} − parceria)`, true)
      + (invalido && d.sacado > 0 ? '<div style="color:var(--red);font-size:12px;margin-top:6px">Valores não fecham: confira o que foi pago à cliente e à parceria.</div>' : '');
  };
  form.querySelectorAll('input').forEach((i) => i.addEventListener('input', resumo));
  resumo();
  form.querySelectorAll('[data-doc-file]').forEach((a) => a.onclick = async (e) => {
    e.preventDefault();
    const r = await fetch(`/api/documents/${a.dataset.docFile}/file`, { headers: { Authorization: `Bearer ${TOKEN}` } });
    if (!r.ok) { toast('Não foi possível abrir o arquivo', 'error'); return; }
    window.open(URL.createObjectURL(await r.blob()), '_blank');
  });

  form.onsubmit = async (e) => {
    e.preventDefault();
    const sacado = parseMoneyBR(g('valor_sacado'));
    if (!(sacado > 0)) { toast('Informe o valor sacado do RPV', 'error'); return; }
    const btn = form.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Salvando…';
    try {
      const out = await api(`/api/partners/cases/${caseId}/fechamento`, { method: 'POST', body: JSON.stringify({
        valor_sacado: sacado, honorarios_percentual: g('honorarios_percentual'), parceira_percentual: g('parceira_percentual'),
        valor_cliente: opcional('valor_cliente'), valor_parceira: opcional('valor_parceira'),
        data_saque: g('data_saque'), data_repasse: g('data_repasse'), data_pagamento_cliente: g('data_pagamento_cliente') || null,
        observacoes: g('observacoes'),
      }) });
      const avisos = [];
      for (const tipo of ['recibo', 'video']) {
        const arq = form.querySelector(`[name=arq_${tipo}]`).files[0];
        const link = form.querySelector(`[name=link_${tipo}]`).value.trim();
        const rot = tipo === 'video' ? 'vídeo' : 'recibo';
        try {
          if (arq) {
            const box = form.querySelector(`[data-prog=${tipo}]`); box.style.display = 'block';
            btn.textContent = `Enviando o ${rot}…`;
            await enviarArquivoFechamento(caseId, tipo, arq, (p) => { box.querySelector('progress').value = p; box.querySelector('span').textContent = ` ${p}%`; });
          } else if (link) {
            await api(`/api/partners/cases/${caseId}/fechamento/link`, { method: 'POST', body: JSON.stringify({ tipo, url: link }) });
          }
        } catch (err) { avisos.push(`${rot}: ${err.message}`); }
      }
      closeModal();
      const d = out.divisao;
      if (avisos.length) toast(`Fechamento salvo, mas faltou anexar — ${avisos.join(' · ')}`, 'error');
      else toast(`Caso finalizado · repasse ${money(d.valorRepasse)} · nosso caixa ${money(d.valorEscritorio)}`);
      onSave && onSave();
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = f.id ? 'Salvar fechamento' : 'Finalizar caso'; }
  };
  openModal(f.id ? 'Fechamento do caso (RPV)' : 'Finalizar caso de parceria (RPV)', form, { wide: true });
}

// Cadastro/edição de parceiro (empresa que indica clientes)
async function partnerForm(id, onSave) {
  let p = { name: '', phone: '', success_fee_percent: 30, partner_split_percent: 50, sucumbencia_split_percent: 50, entry_value_single: 100, entry_value_double: 130, entry_split: 0, notes: '' };
  if (id) { const all = await api('/api/partners').catch(() => []); p = all.find((x) => x.id == id) || p; }
  const form = el(`<form class="form-grid">
    <div class="form-row">${field('Nome do parceiro *', 'name', { value: p.name })}${field('Telefone (WhatsApp)', 'phone', { value: p.phone || '', placeholder: '(27) 99999-9999' })}</div>
    <small style="color:var(--text-muted);margin-top:-8px">Cadastrando o telefone, o CRM reconhece sozinho quando esse parceiro mandar mensagem no WhatsApp e etiqueta a conversa como "Parceiro".</small>
    <div class="form-row">${field('Êxito (% sobre o ganho)', 'success_fee_percent', { type: 'number', value: p.success_fee_percent })}${field('Fatia do parceiro no êxito (%)', 'partner_split_percent', { type: 'number', value: p.partner_split_percent })}</div>
    <div class="form-row">${field('Divisão da sucumbência (%)', 'sucumbencia_split_percent', { type: 'number', value: p.sucumbencia_split_percent })}${field('Entrada — 1 processo (R$)', 'entry_value_single', { type: 'number', value: p.entry_value_single })}</div>
    <div class="form-row">${field('Entrada — 2 processos (R$)', 'entry_value_double', { type: 'number', value: p.entry_value_double })}${field('A entrada é dividida com o parceiro?', 'entry_split', { options: [{ v: '0', t: 'Não (100% do escritório)' }, { v: '1', t: 'Sim' }] })}</div>
    ${field('Observações', 'notes', { type: 'textarea', value: p.notes || '' })}
    <button type="submit" class="btn-primary">${id ? 'Salvar' : 'Cadastrar parceiro'}</button>
  </form>`);
  if (id) form.querySelector('[name=entry_split]').value = String(p.entry_split ? 1 : 0);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const b = Object.fromEntries(new FormData(form));
    if (!b.name.trim()) { toast('Informe o nome do parceiro', 'error'); return; }
    const body = {
      name: b.name.trim(), phone: b.phone ? b.phone.trim() : null,
      success_fee_percent: Number(b.success_fee_percent) || 0, partner_split_percent: Number(b.partner_split_percent) || 0,
      sucumbencia_split_percent: Number(b.sucumbencia_split_percent) || 0,
      entry_value_single: Number(b.entry_value_single) || 0, entry_value_double: Number(b.entry_value_double) || 0,
      entry_split: b.entry_split === '1' ? 1 : 0, notes: b.notes || null,
    };
    try {
      await api(id ? `/api/partners/${id}` : '/api/partners', { method: id ? 'PUT' : 'POST', body: JSON.stringify(body) });
      closeModal(); toast(id ? 'Parceiro atualizado' : 'Parceiro cadastrado'); onSave && onSave();
    } catch (err) { toast(err.message, 'error'); }
  };
  openModal(id ? 'Editar parceiro' : 'Novo parceiro', form);
}

// ── Ferramentas universais de tabela: exportar CSV + filtro por período ──────
// exportTableCSV: exporta QUALQUER tabela renderizada (o que está na tela).
// Colunas de ação (botões "Receber"/"Recibo"/"Editar" etc.) sempre têm
// cabeçalho vazio (<th></th>) nesta tela — acham-se pelo índice e ficam de
// fora de qualquer exportação (CSV/PDF). Sem isso, o texto do botão ("Recibo",
// "Dar baixa"...) vazava pro relatório como se fosse um dado real da linha.
function colunasComCabecalho(headerTr) {
  return [...headerTr.querySelectorAll('th,td')].map((td) => td.innerText.trim() !== '');
}

function exportTableCSV(tableEl, filename = 'exportacao') {
  if (!tableEl) { toast('Nada para exportar', 'error'); return; }
  // Aceita uma tabela OU um contêiner com várias (une com linha em branco)
  const tabelas = tableEl.tagName === 'TABLE' ? [tableEl] : [...tableEl.querySelectorAll('table')];
  if (!tabelas.length) { toast('Nada para exportar', 'error'); return; }
  const linhas = [];
  tabelas.forEach((tb, i) => {
    if (i > 0) linhas.push('');
    const trs = [...tb.querySelectorAll('tr')];
    const manter = trs.length ? colunasComCabecalho(trs[0]) : [];
    trs.forEach((tr) => {
      const cels = [...tr.querySelectorAll('th,td')].filter((_, idx) => manter[idx] !== false);
      linhas.push(cels.map((td) => {
        const t = td.innerText.replace(/\s+/g, ' ').trim();
        return `"${t.replace(/"/g, '""')}"`;
      }).join(';'));
    });
  });
  if (!linhas.length) { toast('Nada para exportar', 'error'); return; }
  // BOM para o Excel abrir acentos certos; ; como separador (padrão BR)
  const blob = new Blob(['﻿' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${filename}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast('CSV exportado');
}
// Extrai cabeçalho + linhas de uma <table> do DOM (mesma lógica de exportTableCSV,
// reaproveitada aqui pro PDF em papel timbrado).
function tableToRows(tableEl) {
  const tabelas = tableEl.tagName === 'TABLE' ? [tableEl] : [...tableEl.querySelectorAll('table')];
  if (!tabelas.length) return null;
  const cell = (td) => td.innerText.replace(/\s+/g, ' ').trim();
  let headers = null;
  let manter = null;
  const rows = [];
  // Várias tabelas (ex.: Contas a Pagar, uma por grupo/categoria) — usa o
  // cabeçalho da primeira e junta as linhas de todas, assumindo mesmas colunas.
  // Colunas de ação (cabeçalho vazio) ficam de fora.
  for (const tb of tabelas) {
    const trs = [...tb.querySelectorAll('tr')];
    if (!trs.length) continue;
    if (!headers) {
      manter = colunasComCabecalho(trs[0]);
      headers = [...trs[0].querySelectorAll('th,td')].filter((_, idx) => manter[idx] !== false).map(cell);
    }
    trs.slice(1).forEach((tr) => {
      const cels = [...tr.querySelectorAll('th,td')].filter((_, idx) => manter[idx] !== false);
      rows.push(cels.map(cell));
    });
  }
  if (!headers || !rows.length) return null;
  return { headers, rows };
}

// Barra fixa "← Voltar ao CRM" no topo de toda janela de relatório/PDF aberta
// via window.open() + document.write(). No navegador comum dá pra trocar de
// aba pra voltar, mas no app instalado como PWA no iPhone (modo standalone,
// sem barra de abas do Safari) a pessoa ficava presa na janela do relatório,
// só conseguindo sair fechando o app inteiro. window.close() funciona sem
// aviso do navegador porque a janela foi aberta por script (window.open()),
// não digitada pelo usuário. A barra some na impressão (@media print) — o
// PDF gerado não deve trazer o botão.
function voltarBarCss() {
  return `
    .voltar-bar { position: fixed; top: 0; left: 0; right: 0; z-index: 999; display: flex; gap: 10px; align-items: center; justify-content: center; background: #0d1b2e; padding: 10px 14px; box-shadow: 0 2px 10px rgba(0,0,0,.25); }
    .voltar-bar button { border: none; border-radius: 8px; padding: 12px 20px; font-size: 15px; font-weight: 600; cursor: pointer; line-height: 1.2; }
    .voltar-bar .vb-voltar { background: transparent; color: #fff; border: 1.5px solid #c19a4e; }
    .voltar-bar .vb-imprimir { background: #c19a4e; color: #fff; }
    .voltar-bar-spacer { height: 58px; }
    @media print { .voltar-bar, .voltar-bar-spacer { display: none !important; } }
  `;
}
function voltarBarHtml(imprimirLabel) {
  return `<div class="voltar-bar no-print">
      <button type="button" class="vb-voltar" onclick="window.close()">← Voltar ao CRM</button>
      <button type="button" class="vb-imprimir" onclick="window.print()">${imprimirLabel || 'Imprimir / Salvar PDF'}</button>
    </div><div class="voltar-bar-spacer"></div>`;
}

// PDF em papel timbrado (mesmo cabeçalho/rodapé do contrato) — tabela +
// total da coluna de valor (se houver), com o período selecionado no título.
function printTablePDF(title, tableEl, periodo) {
  const data = tableToRows(tableEl);
  if (!data || !data.rows.length) { toast('Nada para exportar', 'error'); return; }
  const { headers, rows } = data;
  const valorIdx = headers.findIndex((h) => /valor/i.test(h));
  let total = null;
  if (valorIdx >= 0) {
    total = rows.reduce((s, r) => s + parseMoneyBR(r[valorIdx] || ''), 0);
  }
  const w = window.open('', '_blank');
  if (!w) { toast('Permita pop-ups para gerar o PDF', 'error'); return; }
  const logo = location.origin + '/logo.png';
  const theadHtml = `<tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>`;
  const tbodyHtml = rows.map((r) => `<tr>${r.map((c, i) => `<td${i === valorIdx ? ' class="num"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('');
  const totalHtml = total !== null
    ? `<tr class="tot"><td colspan="${Math.max(1, valorIdx)}">Total</td><td class="num">${money(total)}</td>${valorIdx < headers.length - 1 ? `<td colspan="${headers.length - valorIdx - 1}"></td>` : ''}</tr>`
    : '';
  w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(title)}</title>
    <style>
      @page { margin: 1.5cm 1.8cm; }
      * { box-sizing: border-box; }
      body { font-family: 'Times New Roman', Georgia, serif; font-size: 10.5pt; line-height: 1.5; color: #1a1a1a; margin: 0; }
      @media screen { body { background: #f5f5f5; } .page { background: #fff; max-width: 24cm; margin: 16px auto; padding: 1.5cm 1.8cm; box-shadow: 0 2px 14px rgba(0,0,0,.15); } }
      table.page { width: 100%; border-collapse: collapse; }
      thead td, tfoot td, tbody td { padding: 0; border: 0; }
      .lh-header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #B8943F; padding-bottom: 6px; margin-bottom: 14px; }
      .lh-header .brand { display: flex; align-items: center; gap: 11px; }
      .lh-header img { height: 1.4cm; width: auto; }
      .lh-header .name { font-family: 'Cormorant Garamond', Georgia, serif; font-size: 22pt; font-weight: 700; color: #2b2b2b; letter-spacing: 1.5px; line-height: 1; }
      .lh-header .oab { font-size: 9.5pt; color: #555; white-space: nowrap; letter-spacing: .5px; }
      .lh-foot-spacer { height: 1.4cm; }
      .lh-footer-fixed { position: fixed; bottom: 0; left: 0; right: 0; white-space: nowrap; line-height: 1.3; background: #fff; border-top: 1px solid #B8943F; padding-top: 6px; text-align: center; font-size: 8.5pt; color: #555; }
      .lh-footer-fixed .sep { color: #B8943F; margin: 0 6px; }
      .doc-title { text-align: center; font-size: 14pt; font-weight: bold; text-transform: uppercase; letter-spacing: .5px; margin: 0 0 4px; }
      .doc-periodo { text-align: center; font-size: 10pt; color: #555; margin: 0 0 16px; }
      table.fin { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
      table.fin th { text-align: left; border-bottom: 1.5px solid #B8943F; padding: 5px 8px; font-size: 8.5pt; text-transform: uppercase; letter-spacing: .5px; color: #6b6252; }
      table.fin td { border-bottom: 1px solid #e5e0d5; padding: 5px 8px; text-align: left; }
      table.fin td.num, table.fin th.num { text-align: right; }
      table.fin tr.tot td { border-top: 2px solid #B8943F; border-bottom: 0; font-weight: bold; padding-top: 8px; }
      @media print { .no-print { display: none; } thead { display: table-header-group; } }
      ${voltarBarCss()}
    </style></head><body>
    ${voltarBarHtml()}
    <img class="watermark" style="position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);width:12cm;opacity:.035;z-index:-1" src="${location.origin}/logo-sem-fundo.png" onerror="this.onerror=null;this.src='${logo}'">
    <div class="lh-footer-fixed">(27) 99515-1402 | (44) 99101-1402<span class="sep">·</span>advogadaleticia.barros@gmail.com<span class="sep">·</span>@adv.leticiabarros2</div>
    <table class="page">
      <thead><tr><td>
        <div class="lh-header">
          <div class="brand"><img src="${logo}" onerror="this.style.display='none'">
            <div><div class="name">LETÍCIA BARROS</div></div></div>
          <div class="oab">OAB Nº 39.948 - ES</div>
        </div>
      </td></tr></thead>
      <tfoot><tr><td><div class="lh-foot-spacer"></div></td></tr></tfoot>
      <tbody><tr><td>
        <div class="doc-title">${esc(title)}</div>
        ${periodo ? `<div class="doc-periodo">${esc(periodo)}</div>` : ''}
        <table class="fin"><thead>${theadHtml}</thead><tbody>${tbodyHtml}${totalHtml}</tbody></table>
      </td></tr></tbody>
    </table>
    </body></html>`);
  w.document.close();
  setTimeout(() => w.focus(), 400);
}

// tableTools: barra padrão "De · Até · Limpar · Exportar CSV/PDF" para qualquer lista.
// getRows(de, ate) recarrega a lista com o período; findTable() acha a tabela p/ exportar.
function tableTools(container, { onPeriod, findTable, filename = 'exportacao', title }) {
  const bar = el(`<div style="display:flex;gap:8px;align-items:end;flex-wrap:wrap;padding:12px 14px;border-bottom:1px solid var(--border-soft)">
    <label style="font-size:12px;color:var(--text-muted)">De<input type="date" data-tt-de style="display:block" /></label>
    <label style="font-size:12px;color:var(--text-muted)">Até<input type="date" data-tt-ate style="display:block" /></label>
    <button type="button" class="btn-sm" data-tt-limpar>Limpar</button>
    <span style="flex:1"></span>
    <button type="button" class="btn-sm" data-tt-csv>Exportar CSV</button>
    <button type="button" class="btn-sm" data-tt-pdf>Exportar PDF</button>
  </div>`);
  const de = bar.querySelector('[data-tt-de]');
  const ate = bar.querySelector('[data-tt-ate]');
  if (onPeriod) { de.onchange = () => onPeriod(de.value, ate.value); ate.onchange = () => onPeriod(de.value, ate.value); }
  else { de.parentElement.style.display = 'none'; ate.parentElement.style.display = 'none'; bar.querySelector('[data-tt-limpar]').style.display = 'none'; }
  bar.querySelector('[data-tt-limpar]').onclick = () => { de.value = ''; ate.value = ''; onPeriod && onPeriod('', ''); };
  bar.querySelector('[data-tt-csv]').onclick = () => exportTableCSV(findTable ? findTable() : container.querySelector('table'), filename);
  bar.querySelector('[data-tt-pdf]').onclick = () => {
    const periodo = (de.value || ate.value) ? `Período: ${de.value ? fmtDate(de.value) : '—'} a ${ate.value ? fmtDate(ate.value) : '—'}` : '';
    printTablePDF(title || filename, findTable ? findTable() : container.querySelector('table'), periodo);
  };
  container.prepend(bar);
  return bar;
}

// Indicador: rótulo, número grande e, opcional, uma linha de apoio abaixo do número
// (fora dele: o número não quebra linha; a linha de apoio quebra e nunca é cortada).
// Abre uma aba numa área nova dentro do contêiner (22/12/2026). Trocar de aba rápido
// fazia a aba anterior, ao terminar de carregar, procurar elementos que já tinham
// sumido e mostrar "Cannot set properties of null" no lugar da aba nova.
async function abrirAba(conteiner, desenhar) {
  const area = document.createElement('div');
  area.className = 'aba-area';
  conteiner.replaceChildren(area);
  area.innerHTML = '<div class="spinner"></div>';
  try { await desenhar(area); } catch (e) {
    if (area.isConnected) area.innerHTML = `<div class="empty">Não foi possível abrir esta parte agora. Tente de novo em instantes.<br><small>${esc(e.message || '')}</small></div>`;
  }
  return area;
}

function kpi(label, value, cls = '', sub = '') {
  return `<div class="kpi"><div class="label">${label}</div><div class="value ${cls}">${value ?? 0}</div>${sub ? `<div class="kpi-sub">${sub}</div>` : ''}</div>`;
}

const fmtDateTime = (d) => d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
// Converte um datetime UTC (vindo da API) pro valor local (Brasília) que um
// <input type="datetime-local"> espera — sem isso, editar um horário já
// salvo mostrava a hora UTC (3h a mais) em vez da hora que foi digitada.
const utcParaInputLocal = (d) => {
  if (!d) return '';
  const dt = new Date(d);
  return new Date(dt.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 16);
};

/** Renderiza a linha do tempo unificada da jornada (lead → cliente → processo). */
function journeyHTML(events) {
  if (!events || !events.length) return '<div class="empty">Sem registros ainda</div>';
  return `<ol class="timeline">${events.map((e) => {
    const change = (e.old_value && e.new_value)
      ? `<small class="tl-change">${e.old_value} → ${e.new_value}</small>`
      : (e.new_value ? `<small class="tl-change">${e.new_value}</small>` : '');
    return `<li class="tl-item tl-${e.source || 'funil'}">
      <span class="tl-dot"></span>
      <div class="tl-body">
        <div class="tl-title">${esc(e.title)} ${change}</div>
        ${e.description ? `<div class="tl-desc">${esc(e.description)}</div>` : ''}
        <div class="tl-meta">${fmtDateTime(e.created_at)}${e.actor_name ? ' · ' + e.actor_name : ''}</div>
      </div></li>`;
  }).join('')}</ol>`;
}

/** Carrega a jornada num container, por lead ou cliente. */
async function loadJourney(container, params) {
  container.innerHTML = '<div class="spinner"></div>';
  try {
    const q = new URLSearchParams(params).toString();
    const r = await api('/api/journey?' + q);
    container.innerHTML = journeyHTML(r.events);
  } catch (e) { container.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
}

function miniList(title, rows) {
  // Aceita array (junta) ou string (usa direto) — evita "rows.join is not a function".
  const body = Array.isArray(rows) ? rows.join('') : (rows || '');
  return `<div class="dash-section"><h3>${title}</h3><div class="mini-list">${
    body ? body : '<div class="mini-row"><small>Sem registros</small></div>'
  }</div></div>`;
}

const LEAD_STATUS_PT = { triagem: 'Novo Lead', atendimento_inicial: 'Primeiro Contato', reuniao: 'Atendimento Realizado', documentacao_pendente: 'Documentação Pendente', proposta: 'Proposta Enviada', proposta_em_analise: 'Negociação', proposta_recusada: 'Proposta Recusada', contrato_assinado: 'Contrato Assinado', fechada: 'Convertido', convertido: 'Convertido', perdida: 'Perdido' };

const LEGAL_AREA_PT = { trabalhista: 'Trabalhista', gestante: 'Gestante/Maternidade', familia: 'Família', civel: 'Cível', previdenciario: 'Previdenciário', consumidor: 'Consumidor', outro: 'Outro' };
const CANAIS_MKT = ['Meta Ads', 'Google Ads', 'Instagram (orgânico)', 'Facebook (orgânico)', 'Google (orgânico)', 'WhatsApp', 'Indicação', 'Site (direto)', 'E-mail', 'Outro'];

// Cockpit — painel-mãe: dinheiro, prazos, intimações, alertas e agenda num só lugar.
async function dashCockpit(c) {
  const [d, series] = await Promise.all([
    api('/api/dashboards/cockpit'),
    api('/api/metrics/series?days=30').catch(() => ({})),
  ]);
  const go = (route) => `onclick="location.hash='#${route}'" style="cursor:pointer"`;
  const serie = (k) => ((series && series[k]) || []).map((p) => p.value);

  const f = d.financeiro || {};
  // KPI do sistema (robusto/responsivo) + mini-tendência (sparkline) dos últimos 30 dias
  const stat = (label, value, route, o = {}) => {
    const sp = serie(o.key);
    const spark = sp.length > 1 ? sparkline(sp, { color: o.sparkColor || 'var(--gold)' }) : '';
    const delta = deltaBadge(sp, o.goodUp !== false);
    return `<div class="kpi" ${go(route)} style="cursor:pointer">
       <div class="label">${label}</div>
       <div class="value${o.money ? ' money' : ''}"${o.color ? ` style="color:${o.color}"` : ''}>${o.money ? money(value) : (value ?? 0)}</div>
       ${delta}${spark}
     </div>`;
  };
  const kpis = `<div class="kpi-grid" style="margin-bottom:20px">
    ${stat('A receber até hoje', f.receber_hoje, 'financeiro?tab=receitas', { money: 1, key: 'receber_hoje', sparkColor: 'var(--green)' })}
    ${stat('A receber (7 dias)', f.receber_7d, 'financeiro?tab=receitas', { money: 1, key: 'receber_7d', sparkColor: 'var(--green)' })}
    ${stat('A pagar (7 dias)', f.pagar_7d, 'financeiro?tab=pagar', { money: 1, key: 'pagar_7d', goodUp: false })}
    ${stat('Inadimplência', f.vencido, 'financeiro?tab=inadimplencia', { money: 1, key: 'inadimplencia', color: Number(f.vencido) > 0 ? 'var(--red)' : '', sparkColor: 'var(--red)', goodUp: false })}
    ${stat('Tarefas pendentes', d.tarefas_pendentes ?? 0, 'prazos', { key: 'tarefas_pendentes', color: Number(d.tarefas_pendentes) > 0 ? 'var(--amber)' : '', sparkColor: 'var(--amber)', goodUp: false })}
    ${stat('Propostas em análise', d.propostas_paradas ?? 0, 'leads?stage=proposta_em_analise', { key: 'propostas_analise', goodUp: false })}
    ${stat('Total a protocolar', d.producao?.a_protocolar ?? 0, 'producao', { color: Number(d.producao?.a_protocolar) > 0 ? 'var(--amber)' : '', goodUp: false })}
    ${stat('Protocolados no mês', d.producao?.protocolados_mes ?? 0, 'producao', { color: 'var(--green)' })}
  </div>`;

  // Painel que se dimensiona pelo conteúdo (não estica p/ igualar) + corpo rolável
  const painel = (titulo, count, route, inner, vazio) =>
    `<div class="dash-panel">
      <div class="dash-panel-h">
        <strong>${titulo}${count != null ? ` <span class="muted">(${count})</span>` : ''}</strong>
        <button class="btn-sm" ${go(route)}>Abrir →</button>
      </div>
      <div class="dash-panel-b">${inner || `<div class="empty" style="padding:22px 16px">${vazio}</div>`}</div>
    </div>`;

  // itemKey (opcional): quando presente, adiciona um botão "Resolver" que
  // marca o item como tratado (POST /resolver) e some a linha da tela na
  // hora — sem esperar reload. stopPropagation evita que o clique no botão
  // também dispare a navegação (${go(route)}) da linha inteira.
  const row = (esquerda, direita, route, sub, itemKey) =>
    `<div class="mini-row" ${go(route)} style="padding:10px 16px;border-bottom:1px solid var(--border-soft);display:flex;align-items:center;justify-content:space-between;gap:10px">
      <span style="flex:1;min-width:0">${esquerda}${sub ? `<br><small style="color:var(--text-muted)">${sub}</small>` : ''}</span>
      <span style="white-space:nowrap;display:flex;align-items:center;gap:8px">${direita}${itemKey ? `<button type="button" class="btn-icon btn-icon-sm" data-resolver="${esc(itemKey)}" title="Marcar como resolvido" onclick="event.stopPropagation()">${svgIcon('check', 'ic-xs')}</button>` : ''}</span></div>`;

  // Prazos críticos (72h)
  const prazosHtml = (d.prazos || []).map((p) => {
    const venc = Number(p.vencido) === 1;
    const dias = venc ? 'Vencido' : (p.days_remaining <= 0 ? 'Hoje' : `em ${plural(p.days_remaining, 'dia(s)')}`);
    const cor = venc ? 'var(--red)' : (p.days_remaining <= 1 ? 'var(--amber)' : 'var(--text-muted)');
    return row(esc(p.description || 'Prazo'), `<strong style="color:${cor}">${dias}</strong>`, 'prazos',
      `${esc(p.client_name || '')}${p.case_number ? ' · ' + esc(p.case_number) : ''} · ${fmtDate(p.deadline_date)}`, p.item_key);
  }).join('');

  // Intimações a confirmar
  const intim = d.intimacoes || { count: 0, itens: [] };
  const intimHtml = (intim.itens || []).map((i) =>
    row(esc(i.client_name || 'A vincular'),
        `<span class="badge">${esc(i.suggested_type || '—')}</span>${Number(i.tem_minuta) === 1 ? ' ' + svgIcon('edit', 'ic-xs') : ''}`,
        'prazos',
        `${i.process_number ? 'proc. ' + esc(i.process_number) + ' · ' : ''}movimentação ${fmtDate(i.movement_date || i.start_date)}`, i.item_key)
  ).join('');

  // Alertas (verificar)
  const al = d.alertas || { count: 0, itens: [] };
  const alHtml = (al.itens || []).map((a) =>
    row(esc(a.title || a.detected_keyword || 'Movimentação'), `<span class="badge">verificar</span>`, 'monitor',
        a.process_number ? 'proc. ' + esc(a.process_number) : '', a.item_key)
  ).join('');

  // Agenda de hoje
  const agHtml = (d.agenda_hoje || []).map((e) =>
    row(esc(e.title || 'Evento'),
        `<strong>${new Date(e.start_datetime).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</strong>`,
        'agenda',
        `${esc(e.event_type || '')}${e.client_name ? ' · ' + esc(e.client_name) : ''}`, e.item_key)
  ).join('');

  c.innerHTML = `
    ${kpis}
    <div class="cockpit-panels">
      ${painel(`${svgIcon('clock', 'ic-t')}Prazos críticos (72h)`, (d.prazos || []).length, 'prazos', prazosHtml, 'Nenhum prazo crítico. ')}
      ${painel(`${svgIcon('file', 'ic-t')}Intimações a confirmar`, intim.count, 'prazos', intimHtml, 'Nada a confirmar.')}
      ${painel(`${svgIcon('alert', 'ic-t')}Movimentações a verificar`, al.count, 'monitor', alHtml, 'Sem alertas pendentes.')}
      ${painel(`${svgIcon('calendar', 'ic-t')}Agenda de hoje`, (d.agenda_hoje || []).length, 'agenda', agHtml, 'Nada agendado para hoje.')}
    </div>`;

  c.querySelectorAll('[data-resolver]').forEach((btn) => {
    btn.onclick = async (e) => {
      e.stopPropagation();
      const itemKey = btn.dataset.resolver;
      btn.disabled = true;
      try {
        await api('/api/dashboards/cockpit/resolver', { method: 'POST', body: JSON.stringify({ item_key: itemKey }) });
        btn.closest('.mini-row').remove();
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
      }
    };
  });
}

async function dashComercial(c) {
  const mesAtual = new Date().toISOString().slice(0, 7); // YYYY-MM
  const [d, gastoLancado, custoAquisicao] = await Promise.all([
    api('/api/dashboards/comercial'),
    api(`/api/dashboards/comercial/gasto-marketing?mes=${mesAtual}`).catch(() => []),
    api(`/api/dashboards/comercial/custo-aquisicao?mes=${mesAtual}`).catch(() => []),
  ]);
  const gastoPorCanal = Object.fromEntries((gastoLancado || []).map((g) => [g.canal, g.valor]));
  const funil = d.funil_conversao || { etapas: [], desfechos: { fechados: 0, perdidos: 0, newsletter: 0 } };
  const maxFunnel = Math.max(1, ...funil.etapas.map((e) => e.volume));
  const totalFunil = funil.etapas.reduce((t, e) => t + Number(e.volume || 0), 0);
  const funnelHTML = funil.etapas.map((e) => {
    // Parte do total que está em cada etapa. Antes dividia pela etapa anterior e dava "500%",
    // porque o funil é uma foto de onde cada lead está agora.
    const taxaHTML = `<small class="funnel-taxa">${totalFunil ? Math.round((e.volume / totalFunil) * 100) : 0}% do total</small>`;
    return `<div class="funnel-row"><span class="funnel-label">${LEAD_STATUS_PT[e.status]}</span>
      <div class="funnel-bar"><div class="funnel-fill gr-cresce" style="width:${Math.round((e.volume / maxFunnel) * 100)}%"></div></div>
      <strong class="funnel-num">${e.volume}</strong>${taxaHTML}</div>`;
  }).join('');
  const desfechosHTML = `<div class="funnel-desfechos" style="margin-top:10px;font-size:12px;color:var(--text-muted)">
    ${funil.desfechos.fechados} convertido${funil.desfechos.fechados === 1 ? '' : 's'} ·
    ${funil.desfechos.perdidos} perdido${funil.desfechos.perdidos === 1 ? '' : 's'} no período
    ${funil.desfechos.newsletter ? ` · ${funil.desfechos.newsletter} assinante${funil.desfechos.newsletter === 1 ? '' : 's'} de newsletter` : ''}
  </div>`;
  c.innerHTML = `
    <div class="kpi-grid">
      ${kpi('Leads hoje', d.leads_hoje)}${kpi('Total de leads', d.leads_total)}
      ${kpi('Taxa de conversão', d.taxa_conversao)}${kpi('Ticket médio', money(d.ticket_medio), 'money')}
      ${kpi('Receita prevista', money(d.receita_prevista), 'money')}${kpi('Receita fechada', money(d.receita_fechada), 'money')}
      ${kpi('Pipeline estimado', money(d.pipeline_estimado), 'money')}${kpi('Reuniões marcadas', d.reunioes_marcadas)}
    </div>
    <div class="card" style="margin-bottom:20px;padding:18px"><strong style="color:var(--navy)">Funil comercial</strong>
      <crm-barras class="funnel" style="margin-top:12px">${funnelHTML}</crm-barras>${desfechosHTML}</div>
    <div class="dash-2col">
      ${chartCard('Leads por origem', chartHBars((d.por_origem || []).map((r) => ({ label: rotulo(r.origem), value: r.total }))))}
      ${chartCard('Leads por área jurídica', chartHBars((d.por_area || []).map((r) => ({ label: rotulo(r.area), value: r.total }))))}
    </div>
    ${(d.motivos_perda || []).length ? chartCard('Motivos de perda', chartHBars((d.motivos_perda || []).map((r) => {
      const opt = LOSS_REASONS_PT.find((o) => o.v === r.motivo);
      return { label: opt ? opt.t : r.motivo, value: r.total };
    }))) : ''}
    ${miniList('Rentabilidade por área (receita paga)', (d.rentabilidade_area || []).map((r) =>
      `<div class="mini-row"><span>${LEGAL_AREA_PT[r.legal_area] || r.legal_area}<br><small>${r.total_casos} caso${r.total_casos === 1 ? '' : 's'}</small></span>
        <span>${money(r.receita_total)}<br><small>média ${money(r.receita_media_caso)}/caso</small></span></div>`
    ))}
    ${miniList('Campanhas de anúncio (leads que vieram de link de campanha)', (d.por_campanha || []).map((cp) =>
      `<div class="mini-row"><span>${esc(cp.campanha)}<br><small>${esc(cp.origem)}</small></span>
        <span>${cp.total} lead${cp.total == 1 ? '' : 's'}${Number(cp.convertidos) ? ` · <strong style="color:var(--green)">${cp.convertidos} convertido${cp.convertidos == 1 ? '' : 's'}</strong>` : ''}</span></div>`
    ))}
    <div class="card" style="margin-top:20px;padding:18px">
      <strong style="color:var(--navy)">Custo por cliente adquirido — ${mesAtual}</strong>
      <form id="gasto-mkt-form" class="form-grid" style="margin-top:12px">
        <div class="form-row">
          <label>Canal<select name="canal" id="gasto-mkt-canal">${CANAIS_MKT.map((ch) => `<option value="${ch}">${ch}</option>`).join('')}</select></label>
          <label>Gasto no mês (R$)<input type="number" name="valor" id="gasto-mkt-valor" step="0.01" min="0" placeholder="0,00" /></label>
        </div>
        <small id="gasto-mkt-ja-lancado" style="color:var(--text-muted)"></small>
        <button type="submit" class="btn-sm">Lançar gasto</button>
      </form>
      ${miniList('Resultado do mês', (custoAquisicao || []).map((r) =>
        `<div class="mini-row"><span>${esc(r.canal)}<br><small>${r.clientes} cliente${r.clientes === 1 ? '' : 's'} adquirido${r.clientes === 1 ? '' : 's'}</small></span>
          <span>${money(r.gasto)}<br><small>${r.custo_por_cliente == null ? 'sem cliente ainda' : `custo ${money(r.custo_por_cliente)}/cliente`}</small></span></div>`
      ))}
    </div>`;
  const gastoForm = c.querySelector('#gasto-mkt-form');
  if (gastoForm) {
    const canalSel = gastoForm.querySelector('#gasto-mkt-canal');
    const valorInput = gastoForm.querySelector('#gasto-mkt-valor');
    const jaLancadoEl = gastoForm.querySelector('#gasto-mkt-ja-lancado');
    // Pré-preenche com o valor já lançado pro canal selecionado, evitando que a
    // usuária lance de novo sem perceber que já tinha feito isso no mês.
    const syncGastoJaLancado = () => {
      const jaLancado = gastoPorCanal[canalSel.value];
      valorInput.value = jaLancado != null ? jaLancado : '';
      jaLancadoEl.textContent = jaLancado != null ? `Já lançado: ${money(jaLancado)}` : '';
    };
    canalSel.onchange = syncGastoJaLancado;
    syncGastoJaLancado();

    gastoForm.onsubmit = async (e) => {
      e.preventDefault();
      const canal = canalSel.value;
      const valor = valorInput.value;
      try {
        await api('/api/dashboards/comercial/gasto-marketing', {
          method: 'POST',
          body: JSON.stringify({ mes_referencia: `${mesAtual}-01`, canal, valor }),
        });
        toast('Gasto lançado');
        dashComercial(c);
      } catch (err) { toast(err.message, 'error'); }
    };
  }
}

async function dashMonitoramento(c) {
  const d = await api('/api/dashboards/monitoramento');
  const k = d.kpi || {};
  const meses = d.movimentacoes_por_mes || [];
  const mesLabel = (ym) => { const [y, m] = ym.split('-'); return ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(m) - 1] + '/' + y.slice(2); };
  const chart = meses.length ? `<div class="card" style="padding:14px 18px;margin-bottom:16px">
      <strong style="color:var(--navy)">Movimentações por mês</strong>
      <div style="margin-top:12px">${graficoMeses(meses.map((m) => ({ label: mesLabel(m.mes), v: [Number(m.total)] })), { titulo: 'Movimentações por mês', series: [{ nome: 'Movimentações', cor: 'var(--gold)' }] })}</div></div>` : '';
  c.innerHTML = `
    <div class="kpi-grid">
      ${kpi('Processos monitorados', k.total)}${kpi('Com movimentação (30d)', k.com_mov_30d)}
      ${kpi('Movimentações', k.movimentacoes)}${kpi('Tribunais', k.tribunais)}
      ${kpi('Clientes vinculados', k.clientes)}${kpi('Prazos a confirmar', k.prazos_pendentes)}
    </div>
    ${chart}
    <div class="dash-2col">
      ${chartCard('Tipos de caso', chartHBars((d.por_tipo || []).map((t) => ({ label: t.tipo, value: t.total }))))}
      ${chartCard('Processos por tribunal', chartHBars((d.por_tribunal || []).map((t) => ({ label: t.court, value: t.total })), { color: 'var(--navy)' }))}
    </div>
    ${miniList('Movimentações recentes', (d.recentes || []).map((m) => `<div class="mini-row"><span>${(m.title || '').slice(0, 64)}<br><small>${esc(m.client_name || m.process_number || '')}${m.court ? ' · ' + m.court : ''}</small></span><small>${fmtDate(m.movement_date)}</small></div>`))}
    ${miniList('Processos com atualização recente', (d.top_processos || []).map((p) => `<div class="mini-row"><span>${esc(p.process_number)}<br><small>${esc(p.client_name || '—')} · ${p.movs} mov.</small></span><small>${p.last_movement_at ? fmtDate(p.last_movement_at) : '—'}</small></div>`))}`;
}

async function dashProcessual(c) {
  const d = await api('/api/dashboards/processual');
  // "Prazos vencidos" e "Processos por fase" já eram calculados no backend
  // mas a tela nunca lia os dois (achado da auditoria do Dashboard,
  // 22/09/2026) — completado aqui em vez de descartar o cálculo.
  const vencidosHtml = (d.prazos_vencidos || []).map((p) =>
    `<div class="mini-row"><span>${esc(p.description)}<br><small>${esc(p.client_name || '')}${p.case_number ? ' · ' + esc(p.case_number) : ''}</small></span><strong style="color:var(--red)">${fmtDate(p.deadline_date)}</strong></div>`);
  c.innerHTML = `
    <div class="kpi-grid">
      ${kpi('Processos ativos', d.totais?.ativos)}${kpi('Suspensos', d.totais?.suspensos)}
      ${kpi('Encerrados', d.totais?.encerrados)}${kpi('Peças pendentes', d.pecas_pendentes)}
    </div>
    ${vencidosHtml.length ? miniList(svgIcon('alert') + ' Prazos vencidos', vencidosHtml) : ''}
    <div class="dash-2col">
      ${chartCard('Processos por área', chartHBars((d.processos_por_area || []).map((a) => ({ label: rotulo(a.legal_area), value: a.total }))))}
      ${chartCard('Processos por fase', chartHBars((d.processos_por_fase || []).map((f) => ({ label: f.phase ? rotulo(f.phase) : 'Sem fase', value: f.total })), { color: 'var(--navy)' }))}
    </div>
    ${miniList('Prazos próximos', (d.prazos_proximos || []).map((p) => `<div class="mini-row"><span>${esc(p.description)}<br><small>${esc(p.client_name || '')}</small></span><span>${badge(p.status_label || 'normal')}</span></div>`))}
    ${miniList('Audiências agendadas', (d.audiencias_agendadas || []).map((a) => `<div class="mini-row"><span>${esc(a.title)}<br><small>${esc(a.client_name || '')}</small></span><small>${fmtDate(a.start_datetime)}</small></div>`))}
    ${miniList('Movimentações recentes', (d.movimentacoes_recentes || []).map((m) => `<div class="mini-row"><span>${esc(m.description)}<br><small>${esc(m.case_number || '')}</small></span><small>${fmtDate(m.created_at)}</small></div>`))}`;
}

async function dashAgenda(c) {
  const d = await api('/api/dashboards/agenda');
  const cr = d.contagem_regressiva || {};
  // O KPI "Vencidos" já existia, mas sem lista nenhuma pra ver QUAIS —
  // d.prazos_vencidos era calculado e nunca lido (achado da auditoria do
  // Dashboard, 22/09/2026), mesmo problema já corrigido no painel Processual.
  const vencidosHtml = (d.prazos_vencidos || []).map((p) =>
    `<div class="mini-row"><span>${esc(p.description)}${p.case_number ? '<br><small>' + esc(p.case_number) + '</small>' : ''}</span><strong style="color:var(--red)">${fmtDate(p.deadline_date)}</strong></div>`);
  c.innerHTML = `
    <div class="kpi-grid">
      ${kpi('Vencidos', cr.vencidos)}${kpi('Urgentes', cr.urgentes)}
      ${kpi('Atenção', cr.atencao)}${kpi('Normais', cr.normais)}
    </div>
    ${vencidosHtml.length ? miniList(svgIcon('alert') + ' Prazos vencidos', vencidosHtml) : ''}
    ${miniList('Prazos de hoje', (d.prazos_hoje || []).map((p) => `<div class="mini-row"><span>${esc(p.description)}</span>${badge(p.status_label || 'urgente')}</div>`))}
    ${miniList('Compromissos do dia', (d.compromissos_dia || []).map((e) => `<div class="mini-row"><span>${esc(e.title)}<br><small>${esc(e.client_name || '')}</small></span><small>${fmtDate(e.start_datetime)}</small></div>`))}
    ${miniList('Tarefas por prioridade', (d.tarefas_por_prioridade || []).slice(0, 8).map((t) => `<div class="mini-row"><span>${esc(t.title)}</span>${badge(t.priority)}</div>`))}`;
}

async function dashFinanceiro(c) {
  const [s, d, i, series] = await Promise.all([
    api('/api/financial/summary'),
    api('/api/dashboards/financeiro'),
    api('/api/financial/inteligencia').catch(() => null),
    api('/api/metrics/series?days=30').catch(() => ({})),
  ]);
  const serieF = (k) => ((series && series[k]) || []).map((p) => p.value);
  const statF = (label, value, key, color, goodUp = true) => {
    const sp = serieF(key), spark = sp.length > 1 ? sparkline(sp, { color: color || 'var(--gold)' }) : '';
    const delta = deltaBadge(sp, goodUp);
    return `<div class="kpi"><div class="label">${label}</div><div class="value money">${money(value)}</div>${delta}${spark}</div>`;
  };

  const corSaldo = (v) => v < 0 ? 'var(--red)' : 'var(--green)';
  let inteligencia = '';
  if (i) {
    const proj = (i.projecao || []).map((p) => `
      <div class="card" style="padding:14px 16px;flex:1;min-width:200px">
        <div style="font-size:12px;color:var(--text-muted)">Próximos ${p.dias} dias</div>
        <div style="font-size:18px;font-weight:700;color:${corSaldo(p.saldo)};margin:4px 0">${money(p.saldo)}</div>
        <div style="font-size:12px;color:var(--text-muted)">entra ${money(p.entradas)} · sai ${money(p.saidas)}</div>
      </div>`).join('');
    const dre = i.dre || { mes: {}, ano: {} };
    const ina = i.inadimplencia || {};
    const dreRow = (rot, o) => `<div class="mini-row"><span>${rot}</span>
      <span>${money(o.receitas)} <small style="color:var(--red)">- ${money(o.despesas)}</small> =
      <strong style="color:${corSaldo(o.resultado)}">${money(o.resultado)}</strong></span></div>`;
    inteligencia = `
      <h3 style="color:var(--navy);margin:22px 0 10px">${svgIcon('chart', 'ic-t')}Inteligência financeira</h3>
      <p class="sub" style="margin:-6px 0 12px">Projeção de caixa (saldo previsto acumulado por janela)</p>
      <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:8px">${proj}</div>
      ${miniList('DRE — resultado realizado', dreRow('Mês atual', dre.mes) + dreRow('Ano', dre.ano))}
      ${miniList('Inadimplência por atraso (aging)', `
        <div class="mini-row"><span>Até 30 dias</span><strong>${money(ina.ate_30)}</strong></div>
        <div class="mini-row"><span>31 a 60 dias</span><strong>${money(ina.de_31_60)}</strong></div>
        <div class="mini-row"><span>Mais de 60 dias</span><strong style="color:var(--red)">${money(ina.mais_60)}</strong></div>
        <div class="mini-row"><span><strong>Total vencido</strong></span><strong style="color:var(--red)">${money(ina.total)}</strong></div>`)}`;
  }

  c.innerHTML = `
    <div class="kpi-grid">
      ${statF('Receita prevista', s.receita_prevista, 'receita_prevista', 'var(--green)', true)}${statF('Receita realizada', s.receita_realizada, 'receita_realizada', 'var(--green)', true)}
      ${statF('Despesa prevista', s.despesa_prevista, 'despesa_prevista', 'var(--red)', false)}${statF('Despesa paga', s.despesa_paga, 'despesa_paga', 'var(--red)', false)}
      ${statF('Saldo previsto', s.saldo_previsto, 'saldo_previsto', 'var(--gold)', true)}${statF('Saldo realizado', s.saldo_realizado, 'saldo_realizado', 'var(--gold)', true)}
      ${statF('Inadimplência', s.inadimplencia, 'inadimplencia', 'var(--red)', false)}
    </div>
    ${inteligencia}
    <div id="fin-graf"><div class="spinner"></div></div>`;
  graficosFinanceiro($('#fin-graf'));
}

// Gráficos do caixa (22/12/2026). Mesma regra do Fluxo de Caixa, só do escritório: o
// "Fluxo mensal" antigo lia uma tabela só e o "Resultado por área" também.
async function graficosFinanceiro(box) {
  const g = await api('/api/dashboards/financeiro/graficos').catch(() => null);
  if (!box?.isConnected) return;
  if (!g) { box.innerHTML = '<div class="empty">Não foi possível carregar os gráficos agora. Atualize a página em alguns segundos.</div>'; return; }
  const mes = (m) => monthShort(m.mes);
  const temOrigem = g.origem.some((o) => o.clientes || o.parceria || o.dativo || o.correspondente);
  box.innerHTML = `
    ${chartCard('Entrou, saiu e sobrou por mês', graficoMeses(g.fluxo.map((m) => ({ label: mes(m), v: [m.entrou, m.saiu, m.sobrou] })), {
      dinheiro: true, titulo: 'Entrou, saiu e sobrou por mês',
      series: [{ nome: 'Entrou', cor: 'var(--green)' }, { nome: 'Saiu', cor: 'var(--red)' }, { nome: 'Sobrou', cor: 'var(--navy)', tipo: 'linha' }],
    }))}
    <div class="dash-2col">
      ${chartCard('De onde vem o dinheiro', temOrigem ? graficoMeses(g.origem.map((o) => ({ label: mes(o), v: [o.clientes, o.parceria, o.dativo, o.correspondente] })), {
        dinheiro: true, titulo: 'Recebido por frente de trabalho', empilhado: true,
        series: [{ nome: 'Clientes', cor: 'var(--navy)' }, { nome: 'Parceria e acordos', cor: 'var(--gold)' }, { nome: 'Dativo', cor: 'var(--green)' }, { nome: 'Correspondente', cor: 'var(--text-muted)' }],
      }) : '<div class="empty">Nada recebido nos últimos seis meses.</div>')}
      ${chartCard('Para onde vai o dinheiro (6 meses)', chartHBars(g.destino.map((d) => ({ label: d.label, value: d.total })), { fmt: money, color: 'var(--red)' }))}
      ${chartCard('A receber por mês de vencimento', graficoMeses(g.a_receber.map((m) => ({ label: mes(m), v: [m.valor] })), {
        dinheiro: true, titulo: 'A receber por mês de vencimento', series: [{ nome: 'A receber', cor: 'var(--green)' }],
      }))}
      ${chartCard('Recebido por área jurídica', chartHBars((g.areas || []).map((a) => ({ label: rotulo(a.area), value: a.receita })), { fmt: money }))}
    </div>
    <p class="sub" style="font-size:12px">Só o escritório, sem gastos pessoais. O que já venceu e não foi pago fica em Inadimplência.</p>`;
}

async function dashProducao(c) {
  // Mede a ESTEIRA REAL (cases.production_stage). Antes lia a tabela legal_pieces,
  // onde nada é inserido — por isso mostrava zero mesmo com a esteira cheia.
  const d = await api('/api/dashboards/producao');
  const k = d.kpis || {};
  const etapas = d.por_etapa || [];
  const parados = d.parados || [];

  c.innerHTML = `
    <div class="kpi-grid">
      ${kpi('Em produção', k.em_producao)}
      ${kpi(`Atrasados (>${k.sla_dias}d)`, k.atrasados, k.atrasados ? 'red' : '')}
      ${kpi('Pendências abertas', k.pendencias, k.pendencias ? 'amber' : '')}
      ${kpi('Protocolados no mês', k.protocolados_mes)}
      ${kpi('Concluídos', k.concluidos)}
    </div>
    ${chartCard('Casos por etapa da esteira', chartHBars(etapas.map((e) => ({ label: e.etapa, value: e.total }))))}
    ${(d.dias_por_etapa || []).length ? chartCard('Média de dias em cada etapa (6 meses)', chartHBars(d.dias_por_etapa.map((e) => ({ label: `${e.etapa} (${e.casos} ${e.casos === 1 ? 'caso' : 'casos'})`, value: e.dias })), { fmt: (v) => `${v.toLocaleString('pt-BR')} ${v === 1 ? 'dia' : 'dias'}`, color: 'var(--navy)', semTotal: true })) : ''}
    ${chartCard('Produtividade — protocolados por responsável (90 dias)',
      (d.produtividade || []).length
        ? chartHBars(d.produtividade.map((r) => ({ label: r.responsavel, value: Number(r.protocolados) })))
        : '<div class="empty">Nenhum caso protocolado nos últimos 90 dias.</div>')}
    ${miniList(`Parados há mais tempo (é aqui que a produção trava)`, parados.length
      ? parados.map((p) => `<div class="mini-row" style="cursor:pointer" data-caso="${p.id}">
          <span><strong>${esc(p.client_name || 'sem cliente')}</strong> — ${esc(p.title || '')}
            <br><small style="color:var(--text-muted)">${esc(rotulo(p.production_stage || ''))}${Number(p.pendencias) ? ` · <span class="etiqueta">Pausado</span> · ${svgIcon('alert')} ${p.pendencias} ${plural(p.pendencias, 'pendência(s)', { semNumero: true })}` : ''}</small></span>
          <strong style="color:${Number(p.dias) > k.sla_dias ? 'var(--red)' : 'var(--text-muted)'}">${p.dias}d</strong>
        </div>`)
      : ['<div class="mini-row"><span>Nenhum caso parado na esteira.</span></div>'])}`;

  c.querySelectorAll('[data-caso]').forEach((el) => {
    el.onclick = () => caseDetail(el.dataset.caso, () => dashProducao(c));
  });
}

// ── Dashboard: relatório mensal da parceria (protocolados) ───────────────────
async function dashParceriaMensal(c) {
  const d = await api('/api/dashboards/parceria-mensal');
  const meses = d.meses || [];
  const rows = d.rows || [];
  if (!meses.length) { c.innerHTML = '<div class="empty">Nenhum caso de parceria protocolado ainda. Ao mover um card para “Protocolado”, ele passa a constar aqui.</div>'; return; }

  const mesLabel = (m) => {
    const [y, mm] = m.split('-');
    const nomes = ['', 'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
    return `${nomes[Number(mm)] || mm}/${y}`;
  };

  c.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px">
      <div style="display:flex;gap:8px;align-items:center"><label style="font-size:13px;color:var(--text-muted)">Mês (por data de protocolo)</label>
        <select id="pm-mes">${meses.map((m) => `<option value="${m.mes}">${mesLabel(m.mes)}</option>`).join('')}</select></div>
      <button class="btn-sm" id="pm-csv" type="button">${svgIcon('download')} Exportar CSV do mês</button>
    </div>
    <div id="pm-kpis" class="kpi-grid"></div>
    <div id="pm-tabela"></div>`;

  const render = (mes) => {
    const info = meses.find((m) => m.mes === mes) || { casos: 0, clientes: 0, valor_causa: 0, entrada: 0 };
    const lista = rows.filter((r) => r.mes === mes);
    $('#pm-kpis').innerHTML =
      kpi('Casos protocolados', info.casos) +
      kpi('Clientes', info.clientes) +
      kpi('Valor da causa (soma)', money(info.valor_causa), 'money') +
      kpi('Entrada lançada', money(info.entrada), 'money');
    $('#pm-tabela').innerHTML = `
      <table class="tbl" style="width:100%;margin-top:6px">
        <thead><tr><th>Data</th><th>Cliente</th><th>Caso</th><th>Área</th><th>Nº processo</th><th>Parceiro</th><th style="text-align:right">Valor da causa</th></tr></thead>
        <tbody>${lista.map((r) => `<tr>
          <td>${fmtDate(r.protocoled_at)}</td>
          <td><strong>${esc(r.client_name || '—')}</strong></td>
          <td>${esc(r.title || '—')}</td>
          <td>${esc(rotulo(r.legal_area))}</td>
          <td>${esc(r.case_number || '—')}</td>
          <td>${esc(r.partner_name || '—')}</td>
          <td style="text-align:right">${r.valor_causa ? money(r.valor_causa) : '—'}</td>
        </tr>`).join('') || '<tr><td colspan="7" style="text-align:center;color:var(--text-muted)">Nenhum caso neste mês</td></tr>'}</tbody>
      </table>`;
  };

  const csv = (mes) => {
    const lista = rows.filter((r) => r.mes === mes);
    const head = ['Data', 'Cliente', 'Caso', 'Área', 'Nº processo', 'Parceiro', 'Valor da causa'];
    const esc2 = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const linhas = lista.map((r) => [fmtDate(r.protocoled_at), r.client_name, r.title, r.legal_area, r.case_number, r.partner_name, r.valor_causa || ''].map(esc2).join(';'));
    const blob = new Blob(['﻿' + [head.map(esc2).join(';'), ...linhas].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `parceria-protocolados-${mes}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };

  const sel = $('#pm-mes');
  sel.onchange = () => render(sel.value);
  $('#pm-csv').onclick = () => csv(sel.value);
  render(meses[0].mes);
}

// ── Forms ──
// ── Financeiro avançado (abas) ───────────────────────────────────────────────
async function finVisaoGeral(c) {
  const s = await api('/api/financial/summary');
  const proj = await api('/api/dashboards/financeiro/projecao-mes');
  const [cx, origem, goal, prev] = await Promise.all([
    api('/api/financial/projecao').catch(() => null),
    api('/api/financial/receita-origem').catch(() => null),
    // GET /api/goals/current é a MESMA conta usada pelo briefing matinal
    // (getGoalProgress(), inclui o aumento automático de 10% ao bater o mês
    // anterior) — antes esta tela calculava meta/recebido do zero a partir
    // de office_settings + projeção de caixa, um número que podia divergir
    // do que chegava no briefing das 7h (achado da pesquisa de 22/09/2026).
    api('/api/goals/current').catch(() => null),
    api('/api/dashboards/financeiro/previsao-ponderada').catch(() => null),
  ]);
  const pct = (x) => `${Math.round((Number(x) || 0) * 100)}%`;
  const prevHtml = prev ? `
    <div class="card" style="padding:16px 18px;margin:14px 0">
      <strong style="color:var(--navy)">Previsão realista do mês</strong>
      <div class="kpi-grid" style="margin-top:10px">
        ${kpi('Deve entrar até o fim do mês', money(prev.previsaoMes), 'money')}
        ${kpi('Já recebido', money(prev.realizado), 'money')}
        ${kpi('Se todos pagarem', money(prev.otimista), 'money')}
        ${kpi('Novos contratos (ponderado)', money(prev.pipelinePonderado), 'money')}
      </div>
      <p class="sub" style="margin-top:8px">A receber no mês (${money(prev.aReceber)}) × ${pct(prev.taxaRecebimento)} — quanto do que venceu nos últimos 90 dias foi de fato pago.
        Propostas em aberto: ${prev.propostasAbertas} somando ${money(prev.pipelineBruto)}, ponderadas pela probabilidade do lead ou pela taxa de aceite dos últimos 6 meses (${pct(prev.taxaConversao)}); não entram na previsão do mês.</p>
    </div>` : '';
  const meta = Number(goal?.target) || 0;
  const recebidoMes = Number(goal?.current) || 0;
  const pctMeta = meta ? Math.min(100, Math.round((recebidoMes / meta) * 100)) : 0;
  const metaHtml = meta ? `
    <div class="card" style="padding:16px 18px;margin:14px 0">
      <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;align-items:baseline">
        <strong style="color:var(--navy)">Meta do mês</strong>
        <span style="font-size:13px">${money(recebidoMes)} de ${money(meta)} · <strong style="color:${pctMeta >= 100 ? 'var(--green)' : 'var(--navy-deep)'}">${pctMeta}%</strong>${goal?.contratos_fechados_mes ? ` · ${goal.contratos_fechados_mes} contrato${goal.contratos_fechados_mes > 1 ? 's' : ''} fechado${goal.contratos_fechados_mes > 1 ? 's' : ''} no mês` : ''}</span>
      </div>
      <div style="height:10px;background:var(--surface);border:1px solid var(--border);border-radius:6px;margin-top:10px;overflow:hidden">
        <div style="height:100%;width:${pctMeta}%;background:${pctMeta >= 100 ? 'var(--green)' : 'var(--gold)'};transition:width .4s"></div>
      </div>
    </div>` : '';
  const cxHtml = cx ? `
    <h3 style="color:var(--navy);margin:20px 0 8px">Fluxo projetado — próximos 90 dias</h3>
    <div class="kpi-grid">
      ${kpi('Saldo 0–30 dias', money(cx.d30.saldo), 'money')}
      ${kpi('Saldo 31–60 dias', money(cx.d60.saldo), 'money')}
      ${kpi('Saldo 61–90 dias', money(cx.d90.saldo), 'money')}
      ${kpi('Acumulado 90 dias', money(cx.acumulado.d90), 'money')}
    </div>
    <p class="sub" style="font-size:12px;margin-top:4px">Entradas previstas (parcelas + receitas) menos saídas previstas (despesas + repasses), por janela.</p>` : '';
  const origemHtml = origem && (origem.por_area.length || origem.por_parceiro.length) ? `
    <h3 style="color:var(--navy);margin:20px 0 8px">Receita recebida no mês — por origem</h3>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px">
      <div class="card" style="padding:14px 18px"><strong style="font-size:13px;color:var(--navy)">Por área</strong>
        ${origem.por_area.map((a) => `<div class="mini-row"><span>${esc(AREA_LABELS[a.area] || a.area)}</span><strong>${money(a.total)}</strong></div>`).join('') || '<div class="empty" style="padding:10px">Nada recebido ainda</div>'}</div>
      <div class="card" style="padding:14px 18px"><strong style="font-size:13px;color:var(--navy)">Por parceria (recebido · repassado)</strong>
        ${origem.por_parceiro.map((p) => `<div class="mini-row"><span>${esc(p.parceiro)}</span><span><strong>${money(p.recebido)}</strong> <small style="color:var(--text-muted)">· ${money(p.repassado)}</small></span></div>`).join('') || '<div class="empty" style="padding:10px">Sem parcerias no mês</div>'}</div>
    </div>` : '';
  const origemPanel = (s.por_origem && s.por_origem.length) ? `
    <h3 style="color:var(--navy);margin:20px 0 8px">Minhas frentes de trabalho — a receber · recebido</h3>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px">
      ${s.por_origem.map((o) => `
        <div class="card" style="padding:14px 18px">
          <div style="display:flex;justify-content:space-between;align-items:baseline;gap:6px">
            <strong style="font-size:13px;color:var(--navy)">${esc(o.label)}</strong>
            ${o.origem === 'parcerias' ? `<button class="btn-sm" id="print-parcerias-receber" title="Relatório do que está pronto para receber, em papel timbrado" style="flex:0 0 auto">${svgIcon('printer')}</button>` : ''}
          </div>
          <div class="mini-row" style="margin-top:8px"><span>A receber</span><strong>${money(o.previsto)}</strong></div>
          <div class="mini-row"><span>Recebido</span><strong style="color:var(--green)">${money(o.realizado)}</strong></div>
          ${Number(o.vencido) > 0 ? `<div class="mini-row"><span>Vencido</span><strong style="color:var(--red)">${money(o.vencido)}</strong></div>` : ''}
        </div>`).join('')}
      ${s.saidas ? `
        <div class="card" style="padding:14px 18px">
          <strong style="font-size:13px;color:var(--navy)">Saídas (despesas + repasses)</strong>
          <div class="mini-row" style="margin-top:8px"><span>A pagar</span><strong>${money(Number(s.saidas.despesas.previsto) + Number(s.saidas.repasses.previsto))}</strong></div>
          <div class="mini-row"><span>Pago</span><strong style="color:var(--red)">${money(Number(s.saidas.despesas.realizado) + Number(s.saidas.repasses.realizado))}</strong></div>
          <div class="mini-row"><span><small>· repasses a parceiros</small></span><small>${money(s.saidas.repasses.previsto)} · ${money(s.saidas.repasses.realizado)}</small></div>
        </div>` : ''}
    </div>` : '';
  // Painel de destaque — pedido explícito (04/09/2026): "bater o olho e
  // enxergar o resultado do mês, a previsão, o que vou receber em breve, a
  // longo prazo", sem precisar rolar por 5 blocos de KPI diferentes pra
  // achar o número certo. Os 4 valores já existiam (proj/cx, buscados
  // acima) — só nunca tinham um lugar de destaque, no topo, antes de tudo.
  const heroHtml = cx ? `
    <div class="card" style="padding:20px 22px;margin-bottom:18px;background:var(--navy-deep,var(--navy));color:#fff">
      <div style="font-size:12px;opacity:.75;margin-bottom:14px">Panorama financeiro · ${proj.mes}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:18px">
        <div><div style="font-size:11.5px;opacity:.75;margin-bottom:4px">Resultado do mês (já realizado)</div>
          <div style="font-size:26px;font-weight:700;color:${proj.saldo_realizado >= 0 ? '#7fd9a8' : '#f0968a'}">${money(proj.saldo_realizado)}</div></div>
        <div><div style="font-size:11.5px;opacity:.75;margin-bottom:4px">Previsão fechada do mês</div>
          <div style="font-size:26px;font-weight:700;color:${proj.saldo_previsto >= 0 ? '#7fd9a8' : '#f0968a'}">${money(proj.saldo_previsto)}</div></div>
        <div><div style="font-size:11.5px;opacity:.75;margin-bottom:4px">A receber nos próximos 30 dias</div>
          <div style="font-size:26px;font-weight:700;color:#e8c887">${money(cx.d30.entradas)}</div></div>
        <div><div style="font-size:11.5px;opacity:.75;margin-bottom:4px">Projeção acumulada (90 dias)</div>
          <div style="font-size:26px;font-weight:700;color:${cx.acumulado.d90 >= 0 ? '#7fd9a8' : '#f0968a'}">${money(cx.acumulado.d90)}</div></div>
        ${s.imposto_mes ? `<div><div style="font-size:11.5px;opacity:.75;margin-bottom:4px">Imposto a reservar no mês (CBS/IBS)</div>
          <div style="font-size:26px;font-weight:700;color:#e8c887">${money(s.imposto_mes.reservar)}</div>${s.imposto_mes.sem_nfse ? `<div style="font-size:11px;opacity:.8">${s.imposto_mes.sem_nfse} ${plural(s.imposto_mes.sem_nfse, 'recebimento(s)', { semNumero: true })} sem nota</div>` : ''}</div>` : ''}
      </div>
    </div>` : '';
  c.innerHTML = `
    ${heroHtml}
    <div style="display:flex;justify-content:flex-end;gap:8px;margin:8px 0;flex-wrap:wrap"><button class="btn-ghost" id="fin-executivo">Relatório executivo (mês)</button><button class="btn-ghost" id="fin-executivo-email">Enviar por e-mail</button><button class="btn-ghost" id="fin-dre">Relatório do contador (mês)</button><button class="btn-gold" id="new-fin">+ Lançamento</button></div>
    <h3 style="color:var(--navy);margin:16px 0 8px">Resumo Geral <small style="font-weight:400;color:var(--text-muted);font-size:12px">· consolida clientes, parcerias, dativas e correspondente</small></h3>
    <div class="kpi-grid">
      ${kpi('Receita prevista', money(s.receita_prevista), 'money')}
      ${kpi('Receita realizada', money(s.receita_realizada), 'money')}
      ${kpi('Despesa prevista', money(s.despesa_prevista), 'money')}
      ${kpi('Despesa paga', money(s.despesa_paga), 'money')}
      ${kpi('Saldo previsto', money(s.saldo_previsto), 'money')}
      ${kpi('Saldo realizado', money(s.saldo_realizado), 'money')}
      ${kpi('Inadimplência', money(s.inadimplencia), 'money')}
    </div>
    ${origemPanel}
    <h3 style="color:var(--navy);margin:20px 0 8px">${svgIcon('chart','ic-title')}Projeção do Mês (${proj.mes})</h3>
    <div class="kpi-grid">
      ${kpi('Entradas recebidas', money(proj.entrada_realizado), 'money', proj.entrada_realizado > 0 ? 'var(--green)' : '')}
      ${kpi('A receber', money(proj.entrada_previsto), 'money', proj.entrada_previsto > 0 ? 'var(--orange)' : '')}
      ${kpi('Saídas pagas', money(proj.saida_realizado), 'money', 'var(--red)')}
      ${kpi('A pagar', money(proj.saida_previsto), 'money', 'var(--orange)')}
      ${kpi('Saldo realizado', money(proj.saldo_realizado), 'money', proj.saldo_realizado > 0 ? 'var(--green)' : 'var(--red)')}
      ${kpi('Saldo previsto', money(proj.saldo_previsto), 'money', proj.saldo_previsto > 0 ? 'var(--green)' : 'var(--red)')}
    </div>
    ${metaHtml}
    ${prevHtml}
    ${cxHtml}
    ${origemHtml}
    <div class="card" id="fin-lancamentos-card" style="margin:20px 0"><div style="padding:14px 18px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Lançamentos</strong></div><div id="fin-table"></div></div>
    <div class="card"><div style="padding:14px 18px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Parcelas a receber</strong></div><div id="inst-table"></div></div>`;
  tableTools(c.querySelector('#fin-lancamentos-card'), { findTable: () => c.querySelector('#fin-table table'), filename: 'lancamentos', title: 'Lançamentos' });
  const loadFin = async () => {
    const r = await api('/api/financial');
    $('#fin-table').innerHTML = r.data.length ? `
      <table><thead><tr><th>Descrição</th><th>Tipo</th><th>Valor</th><th>Vencimento</th><th>Status</th><th></th></tr></thead>
      <tbody>${r.data.map((f) => `<tr>
        <td><strong>${esc(f.description)}</strong>${f.cost_center ? `<br><small style="color:var(--text-muted)">${f.cost_center}</small>` : ''}</td>
        <td>${f.tipo === 'receita' ? 'Receita' : 'Despesa'}</td>
        <td>${money(f.valor)}</td><td>${fmtDate(f.due_date)}</td><td>${badge(f.status)}</td>
        <td>${f.status === 'pendente' ? `<button class="btn-sm" data-pay-fin="${f.id}">Dar baixa</button>` : ''}</td></tr>`).join('')}</tbody></table>`
      : '<div class="empty">Nenhum lançamento</div>';
    document.querySelectorAll('[data-pay-fin]').forEach((b) => b.onclick = async () => {
      try { await api(`/api/financial/${b.dataset.payFin}/pay`, { method: 'PATCH' }); toast('Baixa registrada'); finVisaoGeral(c); } catch (e) { toast(e.message, 'error'); }
    });
  };
  const loadInst = async () => {
    const r = await api('/api/financial/installments?status=pendente');
    $('#inst-table').innerHTML = r.length ? `
      <table><thead><tr><th>Parcela</th><th>Cliente</th><th>Valor</th><th>Vencimento</th><th></th></tr></thead>
      <tbody>${r.map((i) => `<tr>
        <td>${i.numero}ª — <small style="color:var(--text-muted)">${i.proposta_title || ''}</small></td>
        <td>${esc(i.client_name || '—')}</td><td>${money(i.valor)}</td>
        <td>${fmtDate(i.due_date)} ${i.vencida ? '<span class="badge vencido">vencida</span>' : ''}</td>
        <td><button class="btn-sm" data-pay-inst="${i.id}">Receber</button></td></tr>`).join('')}</tbody></table>`
      : '<div class="empty">Nenhuma parcela pendente</div>';
    document.querySelectorAll('[data-pay-inst]').forEach((b) => b.onclick = async () => {
      try { await api(`/api/financial/installments/${b.dataset.payInst}/pay`, { method: 'PATCH' }); toast('Parcela recebida'); finVisaoGeral(c); } catch (e) { toast(e.message, 'error'); }
    });
  };
  $('#new-fin').onclick = () => financialForm(() => finVisaoGeral(c));

  // Relatório EXECUTIVO — o escritório inteiro num documento (imprimir → PDF)
  $('#fin-executivo').onclick = async () => {
    // Abre a janela já no clique, de forma síncrona (antes de qualquer await) —
    // no Safari do iPhone, window.open() depois de um await é bloqueado silenciosamente.
    const w = window.open('', '_blank');
    if (!w) { toast('Permita pop-ups para gerar o PDF', 'error'); return; }
    const mes = await uiPrompt('Mês do relatório (AAAA-MM):', new Date().toISOString().slice(0, 7));
    if (!mes) { try { w.close(); } catch {} return; }
    try {
      const d = await api('/api/dashboards/relatorio-mensal?month=' + encodeURIComponent(mes.trim()));
      const linha = (t, v, forte) => `<tr><td style="padding:6px 8px;border-bottom:1px solid #eee">${t}</td><td style="padding:6px 8px;text-align:right;border-bottom:1px solid #eee;${forte ? 'font-weight:700' : ''}">${typeof v === 'number' && String(t).indexOf('%') === -1 ? money(v) : v}</td></tr>`;
      const num = (t, v) => `<tr><td style="padding:6px 8px;border-bottom:1px solid #eee">${t}</td><td style="padding:6px 8px;text-align:right;border-bottom:1px solid #eee">${v}</td></tr>`;
      const calcDelta = (atual, anterior) => {
        if (!anterior) return null;
        const pct = Math.round(((atual - anterior) / Math.abs(anterior)) * 1000) / 10;
        return { pct, alta: pct >= 0 };
      };
      const deltaTag = (dl) => (!dl || dl.pct === null) ? '' : ` <strong style="color:${dl.alta ? '#1c7a3d' : '#c0392b'};font-size:12px">${dl.alta ? '▲' : '▼'} ${Math.abs(dl.pct)}%</strong>`;
      const prevM = d.mes_anterior;
      printBranded(`Relatório Executivo — ${d.month}`, 'Visão consolidada do escritório (regime de caixa)', `
        <div style="background:#eef1f6;border-radius:8px;padding:14px 18px;margin:6px 0 18px">
          <div style="font-size:12px;color:#c19a4e;font-weight:700;margin-bottom:6px">Resumo do mês</div>
          <p style="margin:0 0 10px;font-size:13.5px;line-height:1.6;color:#1f3047">${esc(d.narrativa.resumo)}</p>
          <ul style="margin:10px 0 0;padding:10px 0 0 18px;border-top:1px solid #d7dde6;color:#1f3047;font-size:12.5px;line-height:1.7">
            ${d.narrativa.destaques.map((t) => `<li>${esc(t)}</li>`).join('')}
          </ul>
        </div>
        <h3 style="margin:14px 0 4px">Receita recebida por frente</h3>
        <table style="width:100%;border-collapse:collapse">
          ${linha('Clientes & contratos', d.receitas.clientes)}
          ${linha('Parcerias (entrada/êxito/sucumbência)', d.receitas.parcerias)}
          ${linha('Dativo (Estado)', d.receitas.dativo)}
          ${linha('Correspondente jurídico', d.receitas.correspondente)}
          ${linha('Êxitos (RPV/precatório/alvará)', d.receitas.exitos)}
          ${linha('RECEITA TOTAL', d.receita_total, 1)}
        </table>
        ${prevM ? `<p style="margin:2px 0 0;font-size:11.5px;color:#999">vs. ${prevM.month}${deltaTag(calcDelta(d.receita_total, prevM.receita_total))}</p>` : ''}
        <h3 style="margin:16px 0 4px">Saídas pagas</h3>
        <p style="font-size:12px;color:#c19a4e;font-weight:700;margin:8px 0 2px">Empresa</p>
        <table style="width:100%;border-collapse:collapse">
          ${linha('Despesas', d.saidas.empresa.despesas)}
          ${linha('Repasses a parceiros', d.saidas.empresa.repasses)}
          ${linha('Subtotal empresa', d.saidas.empresa.total, 1)}
        </table>
        <p style="font-size:12px;color:#c19a4e;font-weight:700;margin:10px 0 2px">Pessoal</p>
        <table style="width:100%;border-collapse:collapse">
          ${linha('Despesas pessoais/família', d.saidas.pessoal.despesas, 1)}
        </table>
        <table style="width:100%;border-collapse:collapse;margin-top:4px;border-top:2px solid #ccc">
          ${linha('TOTAL GERAL DE SAÍDAS', d.saidas.total_geral, 1)}
        </table>
        <div style="margin-top:14px;padding:12px 14px;border:2px solid #0d1b2e;border-radius:8px;display:flex;justify-content:space-between;align-items:center;font-size:16px">
          <strong>RESULTADO DO MÊS</strong><span><strong style="color:${d.resultado >= 0 ? '#1c7a3d' : '#c0392b'}">${money(d.resultado)}</strong>${prevM ? deltaTag(calcDelta(d.resultado, prevM.resultado)) : ''}</span>
        </div>
        <p style="font-size:11px;color:#999;margin:4px 0 0">receita total − saídas da empresa (despesas pessoais não entram nessa conta)</p>
        <h3 style="margin:16px 0 4px">Processos protocolados no mês (${d.processos.total_protocolados})${prevM ? deltaTag(calcDelta(d.processos.total_protocolados, prevM.processos.total_protocolados)) : ''}</h3>
        <p style="font-size:12px;color:#777;margin:0 0 6px">${d.processos.proprios} ${plural(d.processos.proprios, 'próprio(s)', { semNumero: true })} · ${d.processos.parcerias} de parceria</p>
        ${d.processos.protocolados.length ? `<table style="width:100%;border-collapse:collapse">
          <thead><tr><th style="text-align:left;padding:6px 8px;border-bottom:2px solid #ccc">Nº do processo</th><th style="text-align:left;padding:6px 8px;border-bottom:2px solid #ccc">Cliente</th><th style="text-align:left;padding:6px 8px;border-bottom:2px solid #ccc">Área</th><th style="text-align:left;padding:6px 8px;border-bottom:2px solid #ccc">Tipo</th><th style="text-align:left;padding:6px 8px;border-bottom:2px solid #ccc">Data</th></tr></thead>
          <tbody>${d.processos.protocolados.map((p) => `<tr>
            <td style="padding:5px 8px;border-bottom:1px solid #eee">${esc(p.case_number || '—')}</td>
            <td style="padding:5px 8px;border-bottom:1px solid #eee">${esc(p.client_name)}</td>
            <td style="padding:5px 8px;border-bottom:1px solid #eee">${esc(AREAS.find((a) => a.v === p.legal_area)?.t || p.legal_area)}</td>
            <td style="padding:5px 8px;border-bottom:1px solid #eee">${p.tipo === 'parceria' ? 'Parceria' : 'Próprio'}</td>
            <td style="padding:5px 8px;border-bottom:1px solid #eee">${esc(p.data)}</td></tr>`).join('')}</tbody>
        </table>` : '<p style="font-size:13px;color:#777">Nenhum processo protocolado neste mês.</p>'}
        <h3 style="margin:16px 0 4px">Movimentação processual (DJEN)</h3>
        <table style="width:100%;border-collapse:collapse">
          ${num('Movimentações recebidas no mês', d.processos.movimentacoes_total)}
          ${num('Processos com movimentação', d.processos.processos_com_movimentacao)}
        </table>
        <h3 style="margin:16px 0 4px">Agenda do mês (${d.agenda.compromissos_total} compromisso${d.agenda.compromissos_total === 1 ? '' : 's'})</h3>
        <table style="width:100%;border-collapse:collapse">
          ${d.agenda.por_tipo.length ? d.agenda.por_tipo.map((t) => num(AGENDA_TIPO_PT[t.tipo] || t.tipo, t.total)).join('') : num('Nenhum compromisso registrado', '—')}
        </table>
        <h3 style="margin:16px 0 4px">Funil comercial${prevM ? deltaTag(calcDelta(d.funil.leads_novos, prevM.funil.leads_novos)) : ''}</h3>
        <table style="width:100%;border-collapse:collapse">
          ${num('Leads novos', d.funil.leads_novos)}
          ${num('Contratos fechados', d.funil.leads_fechados)}
          ${num('Conversão', d.funil.conversao_pct + '%')}
          ${num('Propostas criadas · aceitas', d.funil.propostas_criadas + ' · ' + d.funil.propostas_aceitas)}
        </table>
        <h3 style="margin:16px 0 4px">Produção</h3>
        <table style="width:100%;border-collapse:collapse">
          ${num('Processos protocolados no mês', d.producao.protocolados)}
          ${num('Casos que entraram na esteira', d.producao.entraram_esteira)}
          ${num('Casos recusados após análise', d.producao.recusados)}
        </table>
        <h3 style="margin:16px 0 4px">Situação em ${fmtDate(new Date())}</h3>
        <table style="width:100%;border-collapse:collapse">
          ${linha('Inadimplência acumulada', d.situacao_atual.inadimplencia)}
          ${num('Casos na esteira agora', d.situacao_atual.casos_na_esteira)}
        </table>
        <h3 style="margin:16px 0 4px">Dicas &amp; recomendações</h3>
        <div style="background:#f2ead3;border-radius:8px;padding:14px 18px">
          <ul style="margin:0;padding-left:18px;color:#4a3d1d;font-size:13px;line-height:1.7">
            ${d.narrativa.dicas.map((t) => `<li style="margin-bottom:6px">${esc(t)}</li>`).join('')}
          </ul>
        </div>
        <p style="color:#777;font-size:12px;margin-top:12px">Gerado automaticamente pelo CRM. Use "Imprimir → Salvar como PDF" para arquivar.</p>`, w);
    } catch (e) { toast(e.message, 'error'); try { w.close(); } catch {} }
  };

  // Reenvia o relatório executivo por e-mail sob demanda (o automático roda todo dia 1)
  $('#fin-executivo-email').onclick = async () => {
    const mes = await uiPrompt('Mês do relatório (AAAA-MM):', new Date().toISOString().slice(0, 7));
    if (!mes) return;
    try {
      $('#fin-executivo-email').disabled = true;
      const r = await api('/api/dashboards/relatorio-mensal/enviar', { method: 'POST', body: JSON.stringify({ month: mes.trim() }) });
      toast(`Relatório de ${r.month} enviado por e-mail`);
    } catch (e) { toast(e.message, 'error'); }
    finally { $('#fin-executivo-email').disabled = false; }
  };

  // Relatório do contador — DRE simplificada do mês (imprimir → salvar como PDF)
  $('#fin-dre').onclick = async () => {
    // Abre a janela já no clique, de forma síncrona (antes de qualquer await) —
    // no Safari do iPhone, window.open() depois de um await é bloqueado silenciosamente.
    const w = window.open('', '_blank');
    if (!w) { toast('Permita pop-ups para gerar o PDF', 'error'); return; }
    const mes = await uiPrompt('Mês do fechamento (AAAA-MM):', new Date().toISOString().slice(0, 7));
    if (!mes) { try { w.close(); } catch {} return; }
    try {
      const d = await api('/api/financial/dre?month=' + encodeURIComponent(mes.trim()));
      const linha = (t, v, forte) => `<tr><td style="padding:6px 8px;border-bottom:1px solid #eee">${t}</td><td style="padding:6px 8px;text-align:right;border-bottom:1px solid #eee;${forte ? 'font-weight:700' : ''}">${money(v)}</td></tr>`;
      printBranded(`Fechamento financeiro — ${d.month}`, 'Demonstrativo simplificado (regime de caixa)', `
        <h3 style="margin:14px 0 4px">Receitas recebidas</h3>
        <table style="width:100%;border-collapse:collapse">
          ${linha('Parcelas de contratos', d.receitas.parcelas_contratos)}
          ${linha('Entradas de parceria', d.receitas.entradas_parceria)}
          ${linha('Dativo (Estado)', d.receitas.dativo || 0)}
          ${linha('Correspondente jurídico', d.receitas.correspondente || 0)}
          ${linha('Demais receitas (êxito, sucumbência, avulsas)', d.receitas.demais_receitas)}
          ${linha('Total de receitas', d.receita_total, 1)}
        </table>
        <h3 style="margin:16px 0 4px">Despesas pagas</h3>
        <table style="width:100%;border-collapse:collapse">
          ${d.despesas.map((x) => linha(esc(x.categoria), x.total)).join('') || linha('—', 0)}
          ${linha('Total de despesas', d.despesa_total, 1)}
        </table>
        <h3 style="margin:16px 0 4px">Repasses a parceiros</h3>
        <table style="width:100%;border-collapse:collapse">${linha('Repasses pagos no mês', d.repasses_pagos, 1)}</table>
        ${Number(d.impostos_cbs_ibs) || Number(d.impostos_sucumbencia_a_parte) ? `<h3 style="margin:16px 0 4px">Impostos da reforma (CBS/IBS, estimativa)</h3>
        <table style="width:100%;border-collapse:collapse">${linha('A reservar no mês', d.impostos_cbs_ibs, 1)}${Number(d.impostos_sucumbencia_a_parte) ? linha('Sucumbência (à parte, até o contador decidir)', d.impostos_sucumbencia_a_parte) : ''}${linha('Resultado depois dos impostos', d.resultado_apos_impostos, 1)}</table>` : ''}
        <div style="margin-top:18px;padding:12px 14px;border:2px solid #0d1b2e;border-radius:8px;display:flex;justify-content:space-between;font-size:16px">
          <strong>RESULTADO DO MÊS (caixa)</strong><strong style="color:${d.resultado >= 0 ? '#1c7a3d' : '#c0392b'}">${money(d.resultado)}</strong>
        </div>
        <h3 style="margin:20px 0 4px">Pendências (foto de hoje)</h3>
        <table style="width:100%;border-collapse:collapse">
          ${linha('Total a receber', d.pendencias.a_receber)}
          ${linha('Total a pagar (despesas + repasses)', d.pendencias.a_pagar)}
        </table>
        ${Number(d.despesas_vencidas) ? `<p style="color:#c0392b;font-size:12px;margin-top:6px"><strong>Atenção:</strong> ${money(d.despesas_vencidas)} em despesas vencidas e ainda não pagas.</p>` : ''}
        <p style="color:#777;font-size:12px;margin-top:12px">Resultado do mês em regime de caixa (o que efetivamente entrou e saiu). Pendências são a posição de hoje, não do mês fechado. Use "Imprimir → Salvar como PDF" para enviar ao contador.</p>`, w);
    } catch (e) { toast(e.message, 'error'); try { w.close(); } catch {} }
  };
  const printParc = $('#print-parcerias-receber');
  if (printParc) printParc.onclick = async () => {
    // Abre a janela já no clique, de forma síncrona (antes de qualquer await) —
    // no Safari do iPhone, window.open() depois de um await é bloqueado silenciosamente.
    const w = window.open('', '_blank');
    if (!w) { toast('Permita pop-ups para gerar o PDF', 'error'); return; }
    try {
      const d = await api('/api/financial/parcerias/a-receber');
      const linhas = d.rows.map((r) => `<tr>
        <td style="padding:6px 8px;border-bottom:1px solid #eee">${esc(r.descricao || '—')}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #eee">${esc(r.parceiro || '—')}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #eee">${r.vencimento ? fmtDate(r.vencimento) : '—'}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right;${r.vencido ? 'color:#c0392b;font-weight:600' : ''}">${money(r.valor)}${r.vencido ? ' (vencido)' : ''}</td>
      </tr>`).join('') || `<tr><td colspan="4" style="padding:10px;text-align:center;color:#777">Nada pendente de parceria no momento</td></tr>`;
      printBranded('Relatório de Parcerias — a receber', `Posição em ${new Date().toLocaleDateString('pt-BR')}`, `
        <table style="width:100%;border-collapse:collapse;font-size:13px">
          <thead><tr>
            <th style="padding:6px 8px;text-align:left;border-bottom:2px solid #0d1b2e">Descrição</th>
            <th style="padding:6px 8px;text-align:left;border-bottom:2px solid #0d1b2e">Parceiro</th>
            <th style="padding:6px 8px;text-align:left;border-bottom:2px solid #0d1b2e">Vencimento</th>
            <th style="padding:6px 8px;text-align:right;border-bottom:2px solid #0d1b2e">Valor</th>
          </tr></thead>
          <tbody>${linhas}</tbody>
        </table>
        <div style="margin-top:18px;padding:12px 14px;border:2px solid #0d1b2e;border-radius:8px;display:flex;justify-content:space-between;font-size:16px">
          <strong>TOTAL A RECEBER</strong><strong>${money(d.total)}</strong>
        </div>
        <p style="color:#777;font-size:12px;margin-top:12px">Inclui valores vencidos ainda não recebidos. Use "Imprimir → Salvar como PDF".</p>`, w);
    } catch (e) { toast(e.message, 'error'); try { w.close(); } catch {} }
  };
  await loadFin(); await loadInst();
}

async function finAcordos(c) {
  c.innerHTML = `
    <button class="btn-gold tab-action" id="new-acordo">+ Novo acordo</button>
    <div id="acordo-detectados"></div>
    <div class="card"><div id="acordo-table"></div></div>`;
  tableTools(c.querySelector('.card'), { findTable: () => c.querySelector('#acordo-table table'), filename: 'acordos', title: 'Acordos' });
  const load = async () => {
    const r = await api('/api/acordos');
    $('#acordo-table').innerHTML = r.data.length ? `
      <table><thead><tr><th>Parte contrária</th><th>Cliente</th><th>Acordo</th><th>Honorários</th><th>Sucumbência</th><th>Status</th><th></th></tr></thead>
      <tbody>${r.data.map((a) => {
        const acoes = [`<button class="btn-sm" data-acd-edit="${a.id}">Editar</button>`];
        if (a.status === 'Proposto') acoes.push(`<button class="btn-sm" data-acd-sign="${a.id}">Assinar</button>`);
        if (['Aceito','Homologado','Em pagamento'].includes(a.status)) acoes.push(`<button class="btn-sm" data-acd-close="${a.id}">Encerrar</button>`);
        if (!['Quitado','Descumprido'].includes(a.status)) acoes.push(`<button class="btn-sm" data-acd-cancel="${a.id}">Cancelar</button>`);
        if (a.is_extrajudicial) acoes.push(`<button class="btn-sm" data-acd-termo="${a.id}">Gerar termo</button>`);
        if (a.payment_flow === 'via_escritorio') acoes.push(`<button class="btn-sm" data-acd-repasses="${a.id}">Repasses</button>`);
        if (a.is_extrajudicial) acoes.push(`<button class="btn-sm" data-acd-upload="${a.id}">${a.minuta_document_id ? 'Substituir minuta' : 'Enviar minuta'}</button>`);
        if (a.minuta_document_id) acoes.push(`<button class="btn-sm" data-acd-download="${a.id}">Baixar minuta</button>`);
        return `<tr>
          <td><strong>${a.opposing_party}</strong>${a.process_number ? `<br><small style="color:var(--text-muted)">${esc(a.process_number)}</small>` : ''}</td>
          <td>${esc(a.client_name || '—')}</td>
          <td>${money(a.total_agreement_value)}${Number(a.entrada_value) ? `<br><small style="color:var(--text-muted)">entrada ${money(a.entrada_value)} + ${a.installments_count}x</small>` : ''}</td>
          <td>${money(a.honorarium_value)} <small>(${a.honorarium_percentage}%)</small></td>
          <td>${Number(a.sucumbencia_value) ? money(a.sucumbencia_value) : '—'}</td>
          <td>${badge(a.status)}</td><td style="white-space:nowrap">${acoes.join(' ')}</td></tr>`;
      }).join('')}</tbody></table>`
      : '<div class="empty">Nenhum acordo cadastrado</div>';
    document.querySelectorAll('[data-acd-edit]').forEach((b) => b.onclick = async () => {
      try { acordoForm(load, await api(`/api/acordos/${b.dataset.acdEdit}`)); } catch (e) { toast(e.message, 'error'); }
    });
    const act = (sel, path, msg) => document.querySelectorAll(sel).forEach((b) => b.onclick = async () => {
      const id = b.dataset.acdSign || b.dataset.acdClose || b.dataset.acdCancel;
      try { await api(`/api/acordos/${id}/${path}`, { method: 'POST', body: '{}' }); toast(msg); load(); } catch (e) { toast(e.message, 'error'); }
    });
    act('[data-acd-sign]', 'assinar', 'Acordo assinado');
    act('[data-acd-close]', 'encerrar', 'Acordo encerrado');
    act('[data-acd-cancel]', 'cancelar', 'Acordo cancelado');
    document.querySelectorAll('[data-acd-termo]').forEach((b) => b.onclick = async () => {
      try { const doc = await api(`/api/acordos/${b.dataset.acdTermo}/gerar-termo`, { method: 'POST', body: '{}' }); toast('Termo gerado'); docViewer(doc.id, load); }
      catch (e) { toast(e.message, 'error'); }
    });
    document.querySelectorAll('[data-acd-repasses]').forEach((b) => b.onclick = () => acordoRepassesModal(b.dataset.acdRepasses));
    document.querySelectorAll('[data-acd-upload]').forEach((b) => b.onclick = () => acordoUploadMinuta(b.dataset.acdUpload, load));
    document.querySelectorAll('[data-acd-download]').forEach((b) => b.onclick = async () => {
      try {
        const res = await fetch(`/api/acordos/${b.dataset.acdDownload}/minuta`, { headers: { Authorization: `Bearer ${TOKEN}` } });
        if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.error || 'Erro ao baixar minuta'); }
        const blob = await res.blob();
        const cd = res.headers.get('Content-Disposition') || '';
        const m = cd.match(/filename="?([^"]+)"?/);
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = m ? decodeURIComponent(m[1]) : 'minuta';
        link.click();
        URL.revokeObjectURL(link.href);
      } catch (e) { toast(e.message, 'error'); }
    });
  };
  $('#new-acordo').onclick = () => acordoForm(load);
  const loadDetectados = async () => {
    const box = $('#acordo-detectados');
    const lista = await api('/api/acordos/detectados/pendentes').catch(() => []);
    box.innerHTML = `<div class="card" style="margin-bottom:16px;border:1px solid var(--gold)">
      <div style="padding:14px 18px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <div><strong style="color:var(--navy)">${svgIcon('swap')} Acordos a registrar ${lista.length ? `<span class="badge" style="background:var(--amber-bg);color:var(--amber)">${lista.length}</span>` : ''}</strong>
          <div class="sub">Acordos que apareceram nas movimentações dos processos e ainda não têm valores lançados.</div></div>
        <button class="btn-sm" id="acd-varrer">Procurar nos processos</button></div>
      ${lista.length ? lista.map((d) => `<div class="mini-row" style="align-items:flex-start;gap:10px">
          <span><strong>${esc(d.process_number)}</strong> · ${d.tipo === 'homologado' ? '<span class="badge pago">homologado</span>' : '<span class="badge">juntado</span>'}
            ${d.data_movimento ? `<small style="color:var(--text-muted)"> em ${fmtDate(d.data_movimento)}</small>` : ''}<br>
            <small>Cliente no CRM: ${d.client_name ? esc(d.client_name) : '<em>nenhum vinculado</em>'}</small><br>
            <small style="color:var(--text-muted)">${esc(String(d.trecho || '').slice(0, 160))}</small></span>
          <span style="white-space:nowrap;display:flex;gap:6px"><button class="btn-gold btn-sm" data-acd-reg="${d.id}">Registrar</button><button class="btn-sm" data-acd-desc="${d.id}">Não é acordo</button></span>
        </div>`).join('') : '<div class="empty" style="padding:14px">Nenhum acordo pendente de registro</div>'}
    </div>`;
    box.querySelector('#acd-varrer').onclick = async (e) => {
      e.target.disabled = true; e.target.textContent = 'Procurando…';
      try { const r = await api('/api/acordos/detectados/varrer', { method: 'POST', body: '{}' }); toast(r.encontrados ? `${r.encontrados} ${plural(r.encontrados, 'acordo(s) novo(s) encontrado(s)', { semNumero: true })}` : 'Nenhum acordo novo nas movimentações'); loadDetectados(); }
      catch (err) { toast(err.message, 'error'); e.target.disabled = false; }
    };
    box.querySelectorAll('[data-acd-desc]').forEach((b) => b.onclick = async () => {
      if (!await uiConfirm('Descartar? Este processo sai da lista de acordos a registrar.')) return;
      try { await api(`/api/acordos/detectados/${b.dataset.acdDesc}/descartar`, { method: 'POST', body: '{}' }); loadDetectados(); } catch (e) { toast(e.message, 'error'); }
    });
    box.querySelectorAll('[data-acd-reg]').forEach((b) => b.onclick = () => acordoRapido(lista.find((x) => String(x.id) === b.dataset.acdReg), () => { loadDetectados(); load(); }));
  };
  loadDetectados();
  await load();
}

// Cadastro RÁPIDO de acordo judicial (8 campos) a partir de um acordo detectado
// no processo — o formulário completo (extrajudicial, representante, etc.)
// continua em "+ Novo acordo" / "Editar". Lança honorários e repasses igual.
async function acordoRapido(d, onSave) {
  const clients = await api('/api/clients?limit=2000');
  const hoje = new Date().toLocaleDateString('en-CA');
  const form = el(`<form class="form-grid">
    <div style="background:var(--bg);border-radius:8px;padding:10px 12px;font-size:12.5px">
      Processo <strong>${esc(d.process_number)}</strong> — ${d.tipo === 'homologado' ? 'acordo homologado' : 'acordo juntado'}${d.data_movimento ? ` em ${fmtDate(d.data_movimento)}` : ''}<br>
      <span style="color:var(--text-muted)">${esc(String(d.trecho || '').slice(0, 300))}</span></div>
    ${field('Cliente (quem você representa) *', 'client_id', { value: d.client_id || '', options: [{ v: '', t: '— escolha —' }, ...[...clients.data].sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt-BR')).map((c) => ({ v: c.id, t: c.name }))] })}
    <p class="sub" style="margin-top:-6px">Confira: em alguns processos o CRM vinculou a empresa da parte contrária como cliente.</p>
    ${field('Parte contrária *', 'opposing_party')}
    <div class="form-row">${moneyField('Valor total do acordo (R$) *', 'total_agreement_value', d.valor_sugerido ? String(d.valor_sugerido).replace('.', ',') : '')}${moneyField('Entrada (R$)', 'entrada_value', '')}</div>
    <div class="form-row">${field('Nº de parcelas', 'installments_count', { type: 'number', value: 1 })}${field('1º vencimento *', 'first_due_date', { type: 'date', value: hoje })}</div>
    <div class="form-row">${field('Honorários (%)', 'honorarium_percentage', { type: 'number', value: 30 })}${moneyField('Sucumbência (R$)', 'sucumbencia_value', '')}</div>
    ${field('O dinheiro cai…', 'payment_flow', { value: 'direto_cliente', options: [{ v: 'direto_cliente', t: 'Direto na conta do cliente' }, { v: 'via_escritorio', t: 'Na conta do escritório (gera repasse ao cliente)' }] })}
    <button type="submit" class="btn-primary">Registrar acordo</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const b = Object.fromEntries(new FormData(form));
    if (!b.client_id) { toast('Escolha o cliente', 'error'); return; }
    if (!b.opposing_party.trim()) { toast('Informe a parte contrária', 'error'); return; }
    const total = parseMoneyBR(b.total_agreement_value);
    if (!total) { toast('Informe o valor total do acordo', 'error'); return; }
    const body = {
      ...b, total_agreement_value: total, entrada_value: parseMoneyBR(b.entrada_value) || 0,
      sucumbencia_value: parseMoneyBR(b.sucumbencia_value) || 0,
      process_number: d.process_number, case_id: d.case_id || null,
      status: d.tipo === 'homologado' ? 'Homologado' : 'Proposto', acordo_detectado_id: d.id,
    };
    const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      const r = await api('/api/acordos', { method: 'POST', body: JSON.stringify(body) });
      closeModal(); toast(`Acordo registrado${r.lancamentos_financeiros ? ` — ${r.lancamentos_financeiros} ${plural(r.lancamentos_financeiros, 'lançamento(s)', { semNumero: true })} no financeiro` : ''}`); onSave();
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
  };
  openModal('Registrar acordo', form);
}

// A RECEBER — unificado: lançamentos, parcelas (propostas e contratos),
// dativas e correspondente numa lista só, com baixa direto na linha.
async function finReceitas(c) {
  const FONTE_PT = { lancamento: 'Lançamento', parcela: 'Parcela (proposta)', contrato: 'Parcela (contrato)', dativo: 'Dativo', dativo_caso: 'Dativo (lista da Sefaz)', correspondente: 'Correspondente', exito: 'Êxito (RPV/alvará)' };
  c.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:8px">
      <div><h3 style="color:var(--navy);margin:0">${svgIcon('banknote','ic-title')}A Receber — todas as frentes</h3></div>
      <div style="display:flex;gap:8px"><button class="btn-ghost btn-sm" id="new-award">+ RPV / Alvará / Acordo</button><button class="btn-gold btn-sm" id="new-receita">+ Nova receita</button></div>
    </div>
    <div id="rec-confirmar"></div>
    <div class="kpi-grid" id="rec-kpis" style="margin-bottom:16px"></div>
    <div class="form-section" style="margin-bottom:16px">
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px">
        <label>Situação
          <select id="rec-f-status"><option value="aberto">A receber</option><option value="vencido">Vencidos</option><option value="recebido">Recebidos</option><option value="">Tudo</option></select>
        </label>
        <label>Origem
          <select id="rec-f-fonte"><option value="">Todas</option>${Object.entries(FONTE_PT).map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>
        </label>
        <label>Buscar
          <input type="text" id="rec-f-busca" placeholder="cliente ou descrição" />
        </label>
        <label>Mês
          <select id="rec-f-mes">${(() => {
            const nomes = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
            const h = new Date(); const ops = [];
            for (let i = 6; i >= -12; i--) {
              const d = new Date(h.getFullYear(), h.getMonth() + i, 1);
              const v = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
              const rot = i === 0 ? ' (este mês)' : i === -1 ? ' (mês passado)' : i === 1 ? ' (próximo mês)' : '';
              ops.push(`<option value="${v}">${nomes[d.getMonth()]} de ${d.getFullYear()}${rot}</option>`);
            }
            return `<option value="">Todo o período</option>${ops.join('')}<option value="personalizado">Período personalizado (De/Até)</option>`;
          })()}</select>
        </label>
        <label>De<input type="date" id="rec-f-de" /></label>
        <label>Até<input type="date" id="rec-f-ate" /></label>
      </div>
      <p class="sub" style="margin:8px 0 0">No período, o que já foi <strong>recebido</strong> conta pela data em que o dinheiro entrou; o que está <strong>a receber</strong>, pelo vencimento. O dativo só entra quando sai na lista da Sefaz: fica <strong>disponível para recebimento</strong>, sem data, e aparece em todo mês até a baixa. Os totais acima seguem o período, a origem e a busca. "Seu" já desconta a parte da parceira nos casos em parceria (ex.: Infinity Law, metade dos 30%).</p>
    </div>
    <div class="card"><div id="rec-lista"><div class="spinner"></div></div></div>`;
  tableTools(c.querySelector('.card:last-child'), { findTable: () => c.querySelector('#rec-lista table'), filename: 'a-receber', title: 'A Receber' });

  // Pagamentos que o CLIENTE declarou no portal — confirmar ou recusar aqui mesmo.
  const loadConfirmar = async () => {
    const rows = await api('/api/payments?status=em_processamento').catch(() => []);
    const box = $('#rec-confirmar');
    if (!rows.length) { box.innerHTML = ''; return; }
    box.innerHTML = `<div class="card" style="margin-bottom:14px;border-left:3px solid var(--gold,#b08d57)">
      <div style="padding:10px 14px;font-weight:600">Clientes informaram pagamento — confira e dê a baixa (${rows.length})</div>
      <table><thead><tr><th>Cliente</th><th>Parcela</th><th>Valor</th><th>Informado em</th><th></th></tr></thead>
      <tbody>${rows.map((p) => `<tr>
        <td><strong>${esc(p.client_name)}</strong></td>
        <td>${p.numero ? p.numero + 'ª' : '—'}${p.proposta ? ` <small style="color:var(--text-muted)">· ${esc(p.proposta)}</small>` : ''}</td>
        <td><strong>${money(p.amount)}</strong></td><td>${fmtDate(p.created_at)}</td>
        <td style="white-space:nowrap"><button class="btn-gold btn-sm" data-pay-ok="${p.id}">Confirmar</button> <button class="btn-sm" data-pay-no="${p.id}">Recusar</button></td></tr>`).join('')}</tbody></table></div>`;
    box.querySelectorAll('[data-pay-ok]').forEach((b) => b.onclick = async () => {
      try { await api(`/api/payments/${b.dataset.payOk}/confirmar`, { method: 'POST', body: '{}' }); toast('Baixa confirmada'); load(); } catch (e) { toast(e.message, 'error'); }
    });
    box.querySelectorAll('[data-pay-no]').forEach((b) => b.onclick = async () => {
      try { await api(`/api/payments/${b.dataset.payNo}/recusar`, { method: 'POST', body: '{}' }); toast('Pagamento recusado — voltou a pendente'); load(); } catch (e) { toast(e.message, 'error'); }
    });
  };

  let dados = { kpis: {}, rows: [] };
  const render = () => {
    // Filtros aplicados no servidor (GET /api/financial/a-receber), junto com os totais.
    const all = dados.rows;
    $('#rec-lista').innerHTML = all.length ? `
      <table><thead><tr><th>Origem</th><th>Descrição</th><th>Cliente</th><th>Processo</th><th>Valor</th><th>Vencimento</th><th>Status</th><th></th></tr></thead>
      <tbody>${all.map((x) => `<tr>
        <td><span style="font-size:11px;font-weight:700;color:var(--gold)">${FONTE_PT[x.fonte] || x.fonte}</span></td>
        <td><strong>${esc(x.descricao || '—')}</strong></td>
        <td>${esc(x.cliente || '—')}</td>
        <td style="white-space:nowrap;font-size:12.5px">${x.processo ? esc(x.processo) : '<small style="color:var(--text-muted)">—</small>'}</td>
        <td><strong>${money(Number(x.parceiro) > 0 ? x.seu : x.valor)}</strong>${Number(x.parceiro) > 0 ? `<br><small style="color:var(--text-muted);white-space:nowrap">só a sua parte · total ${money(x.valor)} (${esc(x.parceiroNome || 'parceira')} ${money(x.parceiro)})</small>` : ''}${x.fiscal && x.fiscal.cnpj ? `<br><small style="color:var(--text-muted);white-space:nowrap" title="${esc(x.fiscal.natureza)}">${esc(x.fiscal.cnpj)}${x.fiscal.incide === 'sim' ? ' · CBS/IBS ' + money(x.fiscal.imposto) : x.fiscal.incide === 'no_das' ? ' · no DAS' : x.fiscal.incide === 'controverso' ? ' · sucumbência à parte' : ''}${x.recebido && !x.fiscal.nfse && x.fiscal.incide !== 'nao' && x.fiscal.incide !== 'teste' ? ' · <span style="color:var(--red)">sem NFS-e</span>' : ''}</small>` : ''}</td>
        <td>${x.disponivel && !x.recebido ? `<small style="color:var(--text-muted)">sem data${x.na_lista_em ? ' · na lista desde ' + fmtDate(x.na_lista_em) : ''}</small>` : fmtDate(x.vencimento)}</td>
        <td>${x.recebido ? `<span class="badge pago">recebido${x.pago_em ? ' ' + fmtDate(x.pago_em) : ''}</span>` : x.disponivel ? '<span class="badge realizada" style="text-transform:none">disponível para recebimento</span>' : x.vencido ? '<span class="badge vencido">vencido</span>' : '<span class="badge">a receber</span>'}</td>
        <td style="white-space:nowrap">${x.recebido
          ? `<button class="btn-sm" data-recibo="${x.fonte}:${x.id}" title="Emitir recibo em PDF">Recibo</button>`
          : `<button class="btn-sm btn-gold" data-rec="${x.fonte}:${x.id}">Receber</button>`}</td></tr>`).join('')}</tbody></table>`
      : '<div class="empty">Nada com esses filtros</div>';
    $('#rec-lista').querySelectorAll('[data-rec]').forEach((b) => b.onclick = async () => {
      const [fonte2, id] = b.dataset.rec.split(':');
      b.disabled = true; b.textContent = '...';
      try {
        if (fonte2 === 'lancamento') await api(`/api/financial/${id}/pay`, { method: 'PATCH' });
        else if (fonte2 === 'parcela') await api(`/api/financial/installments/${id}/pay`, { method: 'PATCH' });
        else if (fonte2 === 'contrato') await api(`/api/parcelas/${id}/pagar`, { method: 'POST', body: '{}' });
        else if (fonte2 === 'dativo') await api(`/api/dative/payments/${id}/receive`, { method: 'PATCH' });
        else if (fonte2 === 'dativo_caso') {
          const v = await uiPrompt('Valor sacado no banco (deixe vazio para usar o arbitrado ou o estimado):');
          if (v === null) { b.disabled = false; b.textContent = 'Receber'; return; }
          await api(`/api/dative/cases/${id}/receber`, { method: 'PATCH', body: JSON.stringify(v && v.trim() ? { valor: v.trim().replace(',', '.') } : {}) });
        }
        else if (fonte2 === 'correspondente') await api(`/api/correspondente/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'paga' }) });
        else if (fonte2 === 'exito') await api(`/api/awards/${id}/receber`, { method: 'PATCH' });
        toast('Recebimento registrado'); load();
      } catch (e) { toast(e.message, 'error'); b.disabled = false; b.textContent = 'Receber'; }
    });
    // Recibo de honorários — janela de impressão com papel timbrado (salvar como PDF)
    $('#rec-lista').querySelectorAll('[data-recibo]').forEach((b) => b.onclick = () => {
      const [fonte2, id] = b.dataset.recibo.split(':');
      const x = dados.rows.find((r) => r.fonte === fonte2 && String(r.id) === id);
      if (!x) return;
      const extenso = money(x.valor);
      printBranded('RECIBO DE HONORÁRIOS', `Nº ${new Date().getFullYear()}-${fonte2}-${id}`, `
        <p style="font-size:15px;line-height:2;margin-top:18px">
          Recebi ${x.cliente && x.cliente !== '—' ? `de <strong>${esc(x.cliente)}</strong>` : ''} a importância de
          <strong>${extenso}</strong>, referente a <strong>${esc(x.descricao || 'honorários advocatícios')}</strong>${x.pago_em ? `, paga em <strong>${fmtDate(x.pago_em)}</strong>` : ''}.
        </p>
        <p style="font-size:14px;margin-top:10px">Para clareza, firmo o presente recibo, dando plena e total quitação do valor acima.</p>
        <p style="margin-top:48px;text-align:center">
          _______________________________________<br>
          <strong>Letícia Barros</strong><br>
          Advocacia &amp; Consultoria
        </p>
        <p style="color:#777;font-size:12px;margin-top:24px">Documento gerado pelo sistema em ${fmtDate(new Date())}. Use "Imprimir → Salvar como PDF" para enviar ao cliente.</p>`);
    });
  };

  // Formulário de RPV / precatório / alvará / acordo (êxito de caso próprio)
  const awardForm = async () => {
    const clients = await api('/api/clients?limit=2000').catch(() => ({ data: [] }));
    const form = el(`<form class="form-grid">
      <p style="font-size:13px;color:var(--text-muted)">Registre o que foi ganho e ainda vai cair na conta (RPV, precatório, alvará ou acordo). O valor do escritório entra no "A Receber" e no fluxo de caixa.</p>
      ${field('Tipo', 'kind', { options: [['rpv','RPV'],['precatorio','Precatório'],['alvara','Alvará judicial'],['acordo','Acordo'],['outro','Outro']].map(([v,t])=>({v,t})) })}
      ${field('Cliente', 'client_id', { options: [{ v: '', t: '— selecione —' }].concat(clients.data.map((cl) => ({ v: cl.id, t: cl.name }))) })}
      <label>Caso (opcional)<select name="case_id"><option value="">—</option></select></label>
      ${field('Descrição (ex.: RPV honorários — INSS)', 'descricao')}
      <div class="form-row">${field('Valor bruto (R$)', 'valor_bruto', { type: 'number', step: '0.01' })}${field('Valor do escritório (R$) *', 'valor_escritorio', { type: 'number', step: '0.01' })}</div>
      <div class="form-row">${field('Data de expedição', 'data_expedicao', { type: 'date' })}${field('Previsão de pagamento', 'previsao_pagamento', { type: 'date' })}</div>
      <label>Observações<textarea name="notes" rows="2"></textarea></label>
      <button type="submit" class="btn-primary">Registrar</button>
    </form>`);
    const caseSel = form.querySelector('[name=case_id]');
    form.querySelector('[name=client_id]').onchange = async (e) => {
      caseSel.innerHTML = '<option value="">—</option>';
      if (!e.target.value) return;
      const r = await api(`/api/cases?client_id=${e.target.value}&limit=50`).catch(() => ({ data: [] }));
      caseSel.innerHTML += r.data.map((cs) => `<option value="${cs.id}">${esc(cs.title || cs.case_number || 'caso ' + cs.id)}</option>`).join('');
    };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(form));
      const btn = form.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Registrando…';
      try {
        await api('/api/awards', { method: 'POST', body: JSON.stringify(body) });
        closeModal(); toast('Registrado — está no A Receber'); load();
      } catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = 'Registrar'; }
    };
    openModal('Registrar RPV / precatório / alvará / acordo', form);
  };

  let seq = 0;
  const load = async () => {
    const meu = ++seq;
    const q = new URLSearchParams();
    const mes = $('#rec-f-mes').value;
    for (const [k, id] of [['status', 'rec-f-status'], ['fonte', 'rec-f-fonte'], ['busca', 'rec-f-busca']]) { const v = $('#' + id).value.trim(); if (v) q.set(k, v); }
    if (mes && mes !== 'personalizado') q.set('mes', mes);
    else { if ($('#rec-f-de').value) q.set('de', $('#rec-f-de').value); if ($('#rec-f-ate').value) q.set('ate', $('#rec-f-ate').value); }
    const r = await api('/api/financial/a-receber?' + q).catch(() => ({ kpis: {}, rows: [] }));
    if (meu !== seq) return; // resposta de um filtro antigo — ignora
    dados = r;
    const k = dados.kpis || {};
    const per = (dados.filtro?.de || dados.filtro?.ate) ? ` · ${dados.filtro.de ? fmtDate(dados.filtro.de + 'T12:00') : '…'} a ${dados.filtro.ate ? fmtDate(dados.filtro.ate + 'T12:00') : '…'}` : '';
    // O que é SEU em destaque; a parte da parceira (ex.: Infinity Law) separada,
    // porque ela entra na sua conta mas não é sua (vai em Repasses).
    const sub = (total, parc) => (Number(parc) > 0 ? `Total ${money(total)} · parceira ${money(parc)}` : '');
    $('#rec-kpis').innerHTML =
      kpi('Programado (seu)' + per, money(k.seu_programado), 'money', sub(k.programado, k.programado - k.seu_programado)) +
      kpi('Já recebido (seu)' + per, money(k.seu_recebido), 'money', sub(k.recebido, k.parceiro_recebido)) +
      kpi('A receber (seu)' + per, money(k.seu_a_receber), 'money', sub(k.a_receber, k.parceiro_a_receber)) +
      kpi('Vencido (seu)' + per, money(k.seu_vencido), 'money', sub(k.vencido, k.vencido - k.seu_vencido)) +
      kpi('Da parceira (a repassar)' + per, money(k.parceiro_a_receber), 'money') +
      // Dativo na lista da Sefaz: acumulado, sem data, até a retirada no banco.
      (Number(k.disponivel) > 0 ? kpi('Disponível para recebimento (dativo)', money(k.disponivel), 'money') : '');
    render();
    loadConfirmar();
  };

  // Mês escolhido preenche De/Até; mexer em De/Até vira "período personalizado".
  $('#rec-f-mes').onchange = () => {
    const m = $('#rec-f-mes').value;
    if (m && m !== 'personalizado') {
      const [y, mm] = m.split('-').map(Number);
      $('#rec-f-de').value = `${m}-01`;
      $('#rec-f-ate').value = `${m}-${String(new Date(y, mm, 0).getDate()).padStart(2, '0')}`;
    } else if (!m) { $('#rec-f-de').value = ''; $('#rec-f-ate').value = ''; }
    load();
  };
  ['rec-f-de', 'rec-f-ate'].forEach((id) => { $('#' + id).onchange = () => { $('#rec-f-mes').value = ($('#rec-f-de').value || $('#rec-f-ate').value) ? 'personalizado' : ''; load(); }; });
  ['rec-f-status', 'rec-f-fonte'].forEach((id) => { $('#' + id).onchange = load; });
  let tBusca; $('#rec-f-busca').oninput = () => { clearTimeout(tBusca); tBusca = setTimeout(load, 300); };
  $('#new-receita').onclick = () => financialForm(load);
  $('#new-award').onclick = () => awardForm();
  await load();
}

async function finRepasses(c) {
  c.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:end;margin:8px 0;flex-wrap:wrap;gap:10px">
      <div><label style="display:block;font-size:11px;color:var(--text-muted);margin-bottom:2px">Parceiro</label>
        <select id="rep-f-parceiro" style="min-width:220px"><option value="">Todos</option></select></div>
      <div style="display:flex;gap:8px">
        <button class="btn-sm" id="rep-guia">${svgIcon('banknote', 'ic-inline')} Guia de repasse</button>
        <button class="btn-gold" id="new-repasse">+ Novo repasse</button>
      </div>
    </div>
    <div class="card"><div id="repasse-table"></div></div>`;
  tableTools(c.querySelector('.card'), { findTable: () => c.querySelector('#repasse-table table'), filename: 'repasses', title: 'Repasses a Parceiros' });
  let dados = [];
  const render = () => {
    const parc = $('#rep-f-parceiro').value;
    const rows = parc ? dados.filter((rp) => rp.parceiro === parc) : dados;
    $('#repasse-table').innerHTML = rows.length ? `
      <table><thead><tr><th>Parceiro</th><th>Processo</th><th>Tipo</th><th>Valor</th><th>Vencimento</th><th>Status</th><th></th></tr></thead>
      <tbody>${rows.map((rp) => {
        const acoes = [];
        if (rp.status === 'pendente' || rp.status === 'processando') acoes.push(`<button class="btn-sm" data-rep-pay="${rp.id}">Repassar</button>`);
        if (rp.status !== 'repassado' && rp.status !== 'cancelado') acoes.push(`<button class="btn-sm" data-rep-cancel="${rp.id}">Cancelar</button>`);
        return `<tr>
          <td><strong>${rp.parceiro}</strong></td><td>${rp.case_title || '—'}</td><td>${rp.tipo}</td>
          <td>${money(rp.valor)}</td><td>${rp.data_vencimento ? fmtDate(rp.data_vencimento) : 'sem data'}</td><td>${badge(rp.status)}</td>
          <td style="white-space:nowrap">${acoes.join(' ')}</td></tr>`;
      }).join('')}</tbody></table>`
      : '<div class="empty">Nenhum repasse cadastrado</div>';
    document.querySelectorAll('[data-rep-pay]').forEach((b) => b.onclick = async () => {
      const comp = await uiPrompt('Link do comprovante (Drive/banco) — o parceiro vê no portal. Deixe vazio para pular:');
      if (comp === null) return;
      try {
        await api(`/api/repasses/${b.dataset.repPay}/repassar`, { method: 'POST', body: JSON.stringify(comp && comp.trim() ? { comprovante_url: comp.trim() } : {}) });
        toast('Repasse efetuado'); load();
      } catch (e) { toast(e.message, 'error'); }
    });
    document.querySelectorAll('[data-rep-cancel]').forEach((b) => b.onclick = async () => {
      try { await api(`/api/repasses/${b.dataset.repCancel}/cancelar`, { method: 'POST', body: '{}' }); toast('Repasse cancelado'); load(); } catch (e) { toast(e.message, 'error'); }
    });
  };
  const load = async () => {
    const r = await api('/api/repasses');
    dados = r.data || [];
    const parceiros = [...new Set(dados.map((rp) => rp.parceiro).filter(Boolean))].sort();
    const sel = $('#rep-f-parceiro'); const atual = sel.value;
    sel.innerHTML = '<option value="">Todos</option>' + parceiros.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join('');
    sel.value = atual;
    render();
  };
  $('#rep-f-parceiro').onchange = render;
  $('#new-repasse').onclick = () => repasseForm(load);
  $('#rep-guia').onclick = () => {
    const parc = $('#rep-f-parceiro').value;
    if (!parc) { toast('Selecione um parceiro para gerar a guia', 'error'); return; }
    const pendentes = dados.filter((rp) => rp.parceiro === parc && ['pendente', 'processando'].includes(rp.status));
    if (!pendentes.length) { toast('Nenhum repasse pendente para esse parceiro', 'error'); return; }
    const total = pendentes.reduce((s, rp) => s + Number(rp.valor || 0), 0);
    const linhas = pendentes.map((rp) => `<tr>
      <td>${esc(rp.case_title || '—')}</td><td>${esc(rp.tipo)}</td><td>${rp.data_vencimento ? fmtDate(rp.data_vencimento) : 'sem data'}</td>
      <td style="text-align:right">${money(rp.valor)}</td></tr>`).join('');
    const html = `
      <table style="width:100%;border-collapse:collapse;margin-top:8px">
        <thead><tr style="border-bottom:2px solid #c19a4e"><th style="text-align:left;padding:6px 4px">Processo</th><th style="text-align:left;padding:6px 4px">Tipo</th><th style="text-align:left;padding:6px 4px">Vencimento</th><th style="text-align:right;padding:6px 4px">Valor</th></tr></thead>
        <tbody>${linhas}</tbody>
        <tfoot><tr style="border-top:2px solid #c19a4e;font-weight:700"><td colspan="3" style="padding:8px 4px">Total a repassar</td><td style="text-align:right;padding:8px 4px">${money(total)}</td></tr></tfoot>
      </table>`;
    printBranded('Guia de Repasse — Parceria', `Parceiro: ${parc}`, html);
  };
  await load();
}

async function finInadimplencia(c) {
  c.innerHTML = `
    <p class="sub" style="margin:0 0 10px">Fila de cobrança de <strong>parcelas de cliente</strong> em atraso, com escalonamento (alerta → cobrança jurídica → negociando). Atualiza sozinha todo dia às 6h50 — o botão abaixo força uma atualização na hora. Não inclui dativo, correspondente ou parcerias: esses valores contam no total de "Inadimplência" do Cockpit e do Financeiro, mas não têm uma fila de cobrança própria como esta.</p>
    <div style="display:flex;justify-content:flex-end;gap:8px;margin:8px 0"><button class="btn-ghost" id="renegociar-btn">Renegociar parcelas</button><button class="btn-gold" id="recalc-inad">Recalcular agora</button></div>
    <div class="card"><div id="inad-table"></div></div>`;
  tableTools(c.querySelector('.card'), { findTable: () => c.querySelector('#inad-table table'), filename: 'inadimplencia', title: 'Inadimplência' });

  // Renegociação: parcelas em aberto de um cliente viram um novo parcelamento
  $('#renegociar-btn').onclick = async () => {
    const clients = await api('/api/clients?limit=2000').catch(() => ({ data: [] }));
    const form = el(`<form class="form-grid">
      ${field('Cliente *', 'client_id', { options: [{ v: '', t: '— escolha —' }, ...clients.data.map((x) => ({ v: x.id, t: x.name }))] })}
      <div id="ren-parcelas"><small style="color:var(--text-muted)">Escolha o cliente para listar as parcelas em aberto.</small></div>
      <div class="form-row">${field('Nº de novas parcelas *', 'num_parcelas', { type: 'number', value: 3 })}${field('1ª parcela vence em *', 'primeira_data', { type: 'date' })}</div>
      ${field('Valor total do acordo (R$) — vazio mantém a soma original', 'valor_total', { type: 'number' })}
      <button type="submit" class="btn-primary">Fechar acordo</button>
    </form>`);
    const sel = form.querySelector('[name=client_id]');
    sel.onchange = async () => {
      const box = form.querySelector('#ren-parcelas');
      if (!sel.value) { box.innerHTML = ''; return; }
      box.innerHTML = '<div class="spinner"></div>';
      const insts = await api(`/api/financial/installments?client_id=${sel.value}`).catch(() => []);
      const abertas = (insts || []).filter((i) => ['pendente', 'vencido', 'em_processamento'].includes(i.status));
      box.innerHTML = abertas.length ? `<strong style="font-size:12px;color:var(--navy)">Parcelas em aberto (marque as que entram no acordo)</strong>
        ${abertas.map((i) => `<label style="display:flex;gap:8px;align-items:center;font-size:13px;margin-top:6px">
          <input type="checkbox" name="inst" value="${i.id}" checked style="width:auto">
          ${i.numero ? i.numero + 'ª' : 'Parcela'} · ${money(i.valor)} · venc. ${fmtDate(i.due_date)} ${badge(i.status)}</label>`).join('')}`
        : '<small style="color:var(--text-muted)">Este cliente não tem parcelas em aberto.</small>';
    };
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      const ids = [...form.querySelectorAll('[name=inst]:checked')].map((x) => Number(x.value));
      const b = Object.fromEntries(new FormData(form));
      if (!b.client_id || !ids.length) { toast('Escolha o cliente e ao menos uma parcela', 'error'); return; }
      if (!await uiConfirm(`Cancelar ${ids.length} ${plural(ids.length, 'parcela(s)', { semNumero: true })} e criar ${b.num_parcelas} ${plural(b.num_parcelas, 'nova(s)', { semNumero: true })}? O acordo fica registrado na timeline.`)) return;
      try {
        const r = await api('/api/financial/renegociar', { method: 'POST', body: JSON.stringify({
          client_id: b.client_id, installment_ids: ids, num_parcelas: b.num_parcelas,
          primeira_data: b.primeira_data, valor_total: b.valor_total || null }) });
        closeModal(); toast(`Acordo fechado: ${r.canceladas} ${plural(r.canceladas, 'parcela(s)', { semNumero: true })} → ${r.criadas}x (total ${money(r.total)})`); load();
      } catch (e) { toast(e.message, 'error'); }
    };
    openModal('Renegociar parcelas', form);
  };
  const load = async () => {
    const r = await api('/api/inadimplencias');
    $('#inad-table').innerHTML = r.data.length ? `
      <table><thead><tr><th>Cliente</th><th>Parcela</th><th>Dias atraso</th><th>Valor</th><th>Status</th><th>Cobranças</th><th></th></tr></thead>
      <tbody>${r.data.map((i) => `<tr>
        <td><strong>${esc(i.client_name || '—')}</strong></td>
        <td>${i.parcela_numero ? i.parcela_numero + 'ª' : '—'} <small style="color:var(--text-muted)">${i.receita_descricao || ''}</small></td>
        <td>${i.dias_atraso}</td><td>${money(i.valor)}</td><td>${badge(i.status)}</td>
        <td>${i.tentativas_cobranca}</td>
        <td>${i.status !== 'resolvido' ? `<button class="btn-sm" data-inad="${i.id}">Resolver</button>` : ''}</td></tr>`).join('')}</tbody></table>`
      : '<div class="empty">Nenhuma inadimplência registrada</div>';
    document.querySelectorAll('[data-inad]').forEach((b) => b.onclick = async () => {
      try { await api(`/api/inadimplencias/${b.dataset.inad}/resolver`, { method: 'POST', body: '{}' }); toast('Inadimplência resolvida'); load(); } catch (e) { toast(e.message, 'error'); }
    });
  };
  $('#recalc-inad').onclick = async () => {
    const btn = $('#recalc-inad'); btn.disabled = true; btn.textContent = 'Recalculando…';
    try { const r = await api('/api/inadimplencias/recalcular', { method: 'POST', body: '{}' }); toast(`${r.criadas} ${plural(r.criadas, 'nova(s)', { semNumero: true })}, ${r.atualizadas} ${plural(r.atualizadas, 'atualizada(s)', { semNumero: true })}.`); load(); }
    catch (e) { toast(e.message, 'error'); }
    finally { btn.disabled = false; btn.textContent = 'Recalcular agora'; }
  };
  await load();
}

const GRUPOS_DESPESA = [
  ['empresa', 'Empresa / Escritório'],
  ['pessoal', 'Pessoal'],
  ['cartao', 'Cartão de crédito'],
  ['moradia', 'Moradia'],
  ['impostos', 'Impostos & Tributos'],
  ['salarios', 'Salários & Folha'],
  ['fornecedores', 'Fornecedores'],
  ['software', 'Software & Assinaturas'],
  ['marketing', 'Marketing'],
  ['transporte', 'Transporte & Deslocamento'],
  ['extraordinaria', 'Despesas extraordinárias'],
  ['repasse_cliente', 'Repasse a cliente (acordo)'],
  ['outro_saida', 'Outras saídas'],
];
const GRUPO_PT = Object.fromEntries(GRUPOS_DESPESA);
// "repasse_parceiro" NÃO entra em GRUPOS_DESPESA de propósito: essa lista
// também alimenta o <select> de categoria do formulário "+ Conta a pagar"
// (contaPagarForm, campo 'category') — incluí-la lá deixaria a usuária
// criar um lançamento manual da mesma categoria, colidindo semanticamente
// com repasses de verdade (que vêm só da tabela `repasses`, somente-leitura
// aqui). O rótulo entra direto no dicionário de EXIBIÇÃO.
GRUPO_PT.repasse_parceiro = 'Repasses a parceiros';

async function finContasPagar(c) {
  const now = new Date();
  const curYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const todayStr = new Date().toISOString().split('T')[0];
  let scope = 'todas';
  let showPagas = false;
  c.innerHTML = `
    <div class="toolbar">
      <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--text-soft)">Mês
        <input type="month" id="cp-month" value="${curYM}"></label>
      <div class="seg-toggle" id="cp-scope" style="margin-top:0;max-width:340px">
        <label class="on"><input type="radio" name="scope" value="todas" checked>Todas</label>
        <label><input type="radio" name="scope" value="empresa">${svgIcon('building')} Empresa</label>
        <label><input type="radio" name="scope" value="pessoal">${svgIcon('users')} Pessoal</label>
      </div>
      <label style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer;white-space:nowrap">
        <input type="checkbox" id="cp-show-pagas"> Ver pagas</label>
      <span class="spacer"></span>
      <button class="btn-sm" id="cp-new-entrada" style="border-color:var(--green);color:var(--green)">+ Registrar entrada</button>
      <button class="btn-gold" id="cp-new">+ Conta a pagar</button>
    </div>
    <div id="cp-kpis" class="kpi-grid"></div>
    <div style="display:flex;justify-content:flex-end;gap:6px;margin-bottom:8px"><button class="btn-sm" id="cp-export">Exportar CSV</button><button class="btn-sm" id="cp-export-pdf">Exportar PDF</button></div>
    <div id="cp-groups"></div>
    <div id="cp-entradas-section" style="margin-top:20px;display:none">
      <div class="card">
        <div style="padding:12px 18px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center">
          <strong style="color:var(--navy)">Entradas do mês</strong>
          <span id="cp-entradas-total" style="font-weight:600;color:var(--green)"></span>
        </div>
        <div id="cp-entradas-list"></div>
      </div>
    </div>`;

  const load = async () => {
    const ym = $('#cp-month').value || curYM;
    const [y, m] = ym.split('-').map(Number);
    const from = `${ym}-01`;
    const to = `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
    const escFilter = scope !== 'todas' ? '&escopo=' + scope : '';
    const [rows, entradas] = await Promise.all([
      api(`/api/cashflow?type=saida&from=${from}&to=${to}${escFilter}`),
      api(`/api/cashflow?type=entrada&from=${from}&to=${to}${escFilter}`).catch(() => []),
    ]);

    const visible = showPagas ? rows : rows.filter((r) => r.status !== 'realizado');

    let total = 0, pago = 0, aberto = 0, vencido = 0;
    rows.forEach((r) => {
      const v = Number(r.amount) || 0; total += v;
      const due = (r.due_date || '').split('T')[0];
      if (r.status === 'realizado') pago += v;
      else { aberto += v; if (due && due < todayStr) vencido += v; }
    });
    const totalEntradas = entradas.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const saldo = totalEntradas - total;
    $('#cp-kpis').innerHTML =
      kpi('Saídas do mês', money(total), 'money') +
      kpi('Pago', money(pago), 'money') +
      kpi('Em aberto', money(aberto), 'money') +
      kpi('Vencido', money(vencido), 'money') +
      (totalEntradas > 0 ? kpi('Entradas', money(totalEntradas), 'money') + kpi('Saldo', money(saldo), 'money') : '');

    // Entradas section
    const entradasEl = $('#cp-entradas-section');
    if (entradas.length) {
      entradasEl.style.display = '';
      const ENTRADA_PT = Object.fromEntries([['honorario_inicial','Honorários iniciais'],['honorario_total','Honorários'],['exito','Êxito'],['acordo','Acordos'],['dativo','Dativo'],['correspondente','Correspondente'],['salario_conjuge','Salário cônjuge/familiar'],['contribuicao_familiar','Contribuição familiar'],['salario_proprio','Salário próprio'],['freelance','Freelance'],['aluguel_recebido','Aluguel recebido'],['investimento','Rendimento'],['outro_entrada','Outras entradas']]);
      $('#cp-entradas-total').textContent = money(totalEntradas);
      $('#cp-entradas-list').innerHTML = `<table><thead><tr><th>Descrição</th><th>Data</th><th>Valor</th><th>Status</th><th></th></tr></thead><tbody>` +
        entradas.map((r) => {
          const due = (r.due_date || '').split('T')[0];
          const st = r.status === 'realizado' ? '<span class="badge ativo">recebido</span>' : '<span class="badge">previsto</span>';
          const escChip = r.escopo === 'pessoal' ? '<span class="chip-escopo pessoal">' + svgIcon('users', 'ic-inline') + 'Pessoal</span>' : '<span class="chip-escopo empresa">' + svgIcon('building', 'ic-inline') + 'Empresa</span>';
          return `<tr><td>${esc(r.description)} ${escChip}<br><small style="color:var(--text-muted)">${ENTRADA_PT[r.category] || r.category}</small></td>
            <td>${due ? fmtDate(due) : '—'}</td><td>${money(r.amount)}</td><td>${st}</td>
            <td style="white-space:nowrap;text-align:right">
              ${r.status !== 'realizado' ? `<button class="btn-sm" data-pay-ent="${r.id}">Recebido</button>` : `<button class="btn-sm" data-reopen-ent="${r.id}">Reabrir</button>`}
              <button class="btn-sm" data-del-ent="${r.id}">Excluir</button></td></tr>`;
        }).join('') + `</tbody></table>`;
      $('#cp-entradas-list').querySelectorAll('[data-pay-ent]').forEach((b) => b.onclick = async () => {
        try { await api(`/api/cashflow/${b.dataset.payEnt}/pay`, { method: 'PATCH', body: '{}' }); toast('Marcado como recebido'); load(); } catch (e) { toast(e.message, 'error'); }
      });
      $('#cp-entradas-list').querySelectorAll('[data-reopen-ent]').forEach((b) => b.onclick = async () => {
        if (!await uiConfirm('Reabrir esta entrada?')) return;
        try { await api(`/api/cashflow/${b.dataset.reopenEnt}/reopen`, { method: 'PATCH', body: '{}' }); toast('Entrada reaberta'); load(); } catch (e) { toast(e.message, 'error'); }
      });
      $('#cp-entradas-list').querySelectorAll('[data-del-ent]').forEach((b) => b.onclick = async () => {
        if (!await uiConfirm('Excluir esta entrada?')) return;
        try { await api(`/api/cashflow/${b.dataset.delEnt}`, { method: 'DELETE' }); toast('Entrada excluída'); load(); } catch (e) { toast(e.message, 'error'); }
      });
    } else {
      entradasEl.style.display = 'none';
    }

    const byId = new Map(visible.map((r) => [String(r.id), r]));
    const groups = {};
    visible.forEach((r) => { (groups[r.category] ??= []).push(r); });
    const order = GRUPOS_DESPESA.map(([k]) => k);
    const keys = Object.keys(groups).sort((a, b) => (order.indexOf(a) + 99) % 100 - (order.indexOf(b) + 99) % 100);

    $('#cp-groups').innerHTML = visible.length ? keys.map((k) => {
      const items = groups[k].sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''));
      const sub = items.reduce((s, r) => s + (Number(r.amount) || 0), 0);
      return `<div class="card" style="margin-bottom:16px">
        <div style="padding:12px 18px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center">
          <strong style="color:var(--navy)">${GRUPO_PT[k] || k}</strong><strong>${money(sub)}</strong></div>
        <table><thead><tr><th>Descrição</th><th>Vencimento</th><th>Valor</th><th>Status</th><th></th></tr></thead>
        <tbody>${items.map((r) => {
          const ehRepasse = String(r.id).startsWith('repasse:');
          const due = (r.due_date || '').split('T')[0];
          const isVenc = r.status !== 'realizado' && due && due < todayStr;
          const st = r.status === 'realizado' ? '<span class="badge ativo">pago</span>'
            : isVenc ? '<span class="badge vencido">vencido</span>' : '<span class="badge">em aberto</span>';
          const rec = r.installment_total > 1 ? ` <small style="color:var(--text-muted)">(${r.installment_no}/${r.installment_total})</small>` : '';
          const escChip = r.escopo === 'pessoal' ? '<span class="chip-escopo pessoal">' + svgIcon('users', 'ic-inline') + 'Pessoal</span>' : '<span class="chip-escopo empresa">' + svgIcon('building', 'ic-inline') + 'Empresa</span>';
          const quem = [r.pagador, r.banco].filter(Boolean).join(' · ');
          // Repasse não é editável aqui: sua mudança de status vive na aba
          // Repasses (finRepasses) — duplicar Pagar/Editar/Excluir nesta
          // tela criaria dois caminhos de escrita para o mesmo dado.
          const acoes = ehRepasse
            ? `<button class="btn-sm" data-ver-repasse="1">Ver em Repasses</button>`
            : `${r.status !== 'realizado' ? `<button class="btn-sm" data-pay="${r.id}">Pagar</button>` : `<button class="btn-sm" data-reopen="${r.id}" title="Desfazer pagamento">Reabrir</button>`}
              <button class="btn-sm" data-edit="${r.id}">Editar</button>
              <button class="btn-sm" data-del="${r.id}" data-grp="${r.recurrence_group || ''}" data-tot="${r.installment_total || 1}">Excluir</button>`;
          return `<tr class="${r.escopo === 'pessoal' ? 'row-pessoal' : ''}">
            <td>${esc(r.description)}${rec} ${escChip}${quem ? `<br><small style="color:var(--text-muted)">${svgIcon('wallet')} ${esc(quem)}</small>` : ''}</td>
            <td>${due ? fmtDate(due) : '—'}</td>
            <td>${money(r.amount)}</td>
            <td>${st}</td>
            <td style="white-space:nowrap;text-align:right">${acoes}</td></tr>`;
        }).join('')}</tbody></table></div>`;
    }).join('') : `<div class="empty">${showPagas ? 'Nenhuma conta neste mês.' : 'Nenhuma conta a pagar em aberto neste mês.'} ${!showPagas && rows.some((r) => r.status === 'realizado') ? '<br><small>Há contas pagas — ative "Ver pagas" para exibi-las.</small>' : ''}</div>`;

    $('#cp-groups').querySelectorAll('[data-ver-repasse]').forEach((b) => b.onclick = () => {
      // Financeiro não navega por hash/URL: as abas trocam de conteúdo via
      // show(name) local em routes.financeiro, disparado pelo onclick de
      // cada <button class="tab" data-tab="..."> dentro de #fin-tabs.
      // Simulamos o clique do usuário na aba "Repasses" em vez de reimplementar
      // esse roteamento aqui.
      document.querySelector('#fin-tabs [data-tab="repasses"]')?.click();
    });
    $('#cp-groups').querySelectorAll('[data-pay]').forEach((b) => b.onclick = async () => {
      try { await api(`/api/cashflow/${b.dataset.pay}/pay`, { method: 'PATCH', body: '{}' }); toast('Marcado como pago'); load(); }
      catch (e) { toast(e.message, 'error'); }
    });
    $('#cp-groups').querySelectorAll('[data-reopen]').forEach((b) => b.onclick = async () => {
      if (!await uiConfirm('Desfazer o pagamento e reabrir esta conta?')) return;
      try { await api(`/api/cashflow/${b.dataset.reopen}/reopen`, { method: 'PATCH', body: '{}' }); toast('Conta reaberta'); load(); }
      catch (e) { toast(e.message, 'error'); }
    });
    $('#cp-groups').querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => {
      const rec = byId.get(b.dataset.edit);
      if (rec) contaPagarForm(load, $('#cp-month').value, rec.escopo, rec);
    });
    $('#cp-groups').querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
      const tot = Number(b.dataset.tot) || 1; const grp = b.dataset.grp;
      let url, msg;
      if (tot > 1 && grp && await uiConfirm(`Conta recorrente (${tot}x). OK = excluir a série inteira; Cancelar = excluir só esta parcela.`)) {
        url = `/api/cashflow/group/${grp}`; msg = 'Série excluída';
      } else {
        if (!await uiConfirm('Excluir esta conta?')) return;
        url = `/api/cashflow/${b.dataset.del}`; msg = 'Conta excluída';
      }
      try { await api(url, { method: 'DELETE' }); toast(msg); load(); } catch (e) { toast(e.message, 'error'); }
    });
  };
  $('#cp-month').onchange = load;
  $('#cp-show-pagas').onchange = (e) => { showPagas = e.target.checked; load(); };
  c.querySelectorAll('#cp-scope input').forEach((r) => r.onchange = () => {
    scope = r.value;
    c.querySelectorAll('#cp-scope label').forEach((l) => l.classList.toggle('on', l.querySelector('input').checked));
    load();
  });
  $('#cp-new').onclick = () => contaPagarForm(load, $('#cp-month').value, scope === 'pessoal' ? 'pessoal' : 'empresa');
  $('#cp-new-entrada').onclick = () => cashflowForm(load, 'entrada');
  $('#cp-export').onclick = () => exportTableCSV($('#cp-groups'), `contas-a-pagar-${$('#cp-month').value}`);
  $('#cp-export-pdf').onclick = () => printTablePDF('Contas a Pagar', $('#cp-groups'), `Mês: ${$('#cp-month').value}`);
  await load();
}

async function contaPagarForm(onSave, ym, escopoInicial, editing) {
  const now = new Date();
  const base = ym || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const opc = await api('/api/cashflow/opcoes').catch(() => ({ pagadores: [], bancos: [] }));
  const dl = (id, arr) => `<datalist id="${id}">${(arr || []).map((v) => `<option value="${esc(v)}">`).join('')}</datalist>`;
  const isPessoal = (editing ? editing.escopo : escopoInicial) === 'pessoal';
  const due = editing ? (editing.due_date || '').split('T')[0] : `${base}-10`;
  const form = el(`<form class="form-grid">
    <div><small style="color:var(--text-muted)">Tipo da conta</small>
      <div class="seg-toggle" id="cp-escopo">
        <label class="${isPessoal ? '' : 'on'}"><input type="radio" name="escopo" value="empresa" ${isPessoal ? '' : 'checked'}>${svgIcon('building')} Empresa</label>
        <label class="${isPessoal ? 'on' : ''}"><input type="radio" name="escopo" value="pessoal" ${isPessoal ? 'checked' : ''}>${svgIcon('users')} Pessoal</label>
      </div></div>
    <label>Grupo de despesa<select name="category">${GRUPOS_DESPESA.map(([v, t]) => `<option value="${v}"${editing && editing.category === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    ${field('Descrição *', 'description', { value: editing?.description })}
    <div class="form-row">${field('Valor (R$) *', 'amount', { type: 'number', value: editing?.amount })}${field('Vencimento *', 'due_date', { type: 'date', value: due })}</div>
    <div class="form-row">
      <label>Pagadora (quem paga)<input name="pagador" list="dl-pag" placeholder="ex.: Escritório, você…" autocomplete="off" value="${esc(editing?.pagador || '')}">${dl('dl-pag', opc.pagadores)}</label>
      <label>Banco / conta de saída<input name="banco" list="dl-ban" placeholder="ex.: Itaú, Nubank…" autocomplete="off" value="${esc(editing?.banco || '')}">${dl('dl-ban', opc.bancos)}</label>
    </div>
    ${editing ? '' : field('Recorrência', 'recurrence', { options: [{ v: 'unica', t: 'Única (1x)' }, { v: 'mensal', t: 'Mensal (repetir)' }] })}
    ${editing ? '' : `<div id="cp-occ" style="display:none">${field('Quantos meses', 'occurrences', { type: 'number', value: 12 })}</div>`}
    ${field('Observações', 'notes', { type: 'textarea', value: editing?.notes })}
    <button type="submit" class="btn-primary">${editing ? 'Salvar alterações' : 'Lançar conta'}</button>
  </form>`);
  form.querySelectorAll('#cp-escopo input').forEach((r) => r.onchange = () => form.querySelectorAll('#cp-escopo label').forEach((l) => l.classList.toggle('on', l.querySelector('input').checked)));
  if (!editing) form.querySelector('[name=recurrence]').onchange = (e) => { form.querySelector('#cp-occ').style.display = e.target.value === 'mensal' ? 'block' : 'none'; };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    try {
      if (editing) {
        await api(`/api/cashflow/${editing.id}`, { method: 'PUT', body: JSON.stringify(body) });
        closeModal(); toast('Conta atualizada'); onSave();
      } else {
        body.type = 'saida';
        const r = await api('/api/cashflow', { method: 'POST', body: JSON.stringify(body) });
        closeModal();
        if (r.created > 1) {
          // Cada parcela cai num mês diferente — avisa onde foram parar, senão
          // parece que "sumiu" quando na verdade caiu na aba do mês seguinte.
          const [y, m, d] = body.due_date.split('-').map(Number);
          const ultima = new Date(y, (m - 1) + (r.created - 1), d);
          const MES = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
          toast(`Conta lançada em ${r.created}x — de ${MES[m - 1]}/${y} até ${MES[ultima.getMonth()]}/${ultima.getFullYear()}. Troque o mês no topo da tela pra ver as próximas parcelas.`);
        } else {
          toast('Conta lançada');
        }
        onSave();
      }
    } catch (err) { toast(err.message, 'error'); }
  };
  openModal(editing ? 'Editar conta a pagar' : 'Nova conta a pagar', form);
}

async function finFluxoCaixa(c) {
  const mesLabel = (ym) => { const [y, m] = ym.split('-'); return ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'][Number(m) - 1] + '/' + y.slice(2); };
  const now = new Date();
  const fromDefault = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  c.innerHTML = `
    <div class="toolbar">
      <select id="cf-months"><option value="12">12 meses</option><option value="24" selected>24 meses</option><option value="6">6 meses</option><option value="36">36 meses</option></select>
      <select id="cf-escopo" aria-label="Qual caixa ver"><option value="empresa" selected>Só o escritório</option><option value="pessoal">Só pessoal / casa</option><option value="tudo">Tudo junto</option></select>
      <span class="spacer"></span>
      <button class="btn-gold" id="cf-new">+ Lançamento no fluxo</button>
    </div>
    <div id="cf-kpis" class="kpi-grid"></div>
    <div class="card" style="margin-bottom:20px">
      <div style="padding:14px 18px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <div><strong style="color:var(--navy)">Conciliação bancária</strong><small style="color:var(--text-muted);margin-left:8px">confira se o que está "recebido" bateu na conta</small></div>
        <label class="btn-sm" style="cursor:pointer">Importar extrato OFX<input type="file" id="ofx-file" accept=".ofx,.OFX,text/plain" style="display:none" /></label>
      </div>
      <div id="ofx-out" style="padding:12px 16px;font-size:13px;color:var(--text-muted)">Exporte o extrato em formato <strong>OFX</strong> no site/app do banco e importe aqui. Nada é alterado — é só conferência.</div>
    </div>
    <div class="card" style="margin-bottom:20px;overflow-x:auto"><div style="padding:14px 18px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Projeção mensal (previsto / realizado)</strong></div><div id="cf-graf" style="padding:14px 18px 4px"></div><div id="cf-table"></div></div>
    <div class="card"><div style="padding:14px 18px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Por categoria</strong></div><div id="cf-cats"></div></div>`;

  // Conciliação OFX — cruza créditos do extrato com o A Receber
  $('#ofx-file').onchange = async (ev) => {
    const f = ev.target.files[0];
    if (!f) return;
    $('#ofx-out').innerHTML = '<div class="spinner"></div>';
    try {
      const texto = await f.text();
      const r = await api('/api/financial/conciliar', { method: 'POST', body: JSON.stringify({ ofx: texto }) });
      const chip = (sit) => sit === 'conferido' ? '<span class="badge pago">conferido ✓</span>'
        : sit === 'sugestao' ? '<span class="badge" style="background:#fff3d6;color:#8a6d1a">falta dar baixa</span>'
        : '<span class="badge vencido">não identificado</span>';
      $('#ofx-out').innerHTML = `
        <div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:10px">
          <span>✓ Conferidos: <strong style="color:var(--green)">${r.resumo.conferidos}</strong></span>
          <span>${svgIcon('alert')} Falta dar baixa: <strong style="color:var(--amber,#b8860b)">${r.resumo.sugestoes}</strong></span>
          <span>? Não identificados: <strong style="color:var(--red)">${r.resumo.sem_correspondencia}</strong></span>
          <span style="color:var(--text-muted)"><small>${r.debitos_ignorados} ${plural(r.debitos_ignorados, 'débito(s) ignorado(s)', { semNumero: true })}</small></span>
        </div>
        ${r.creditos.length ? `<table><thead><tr><th>Data</th><th>Valor</th><th>Descrição no banco</th><th>Situação</th><th>Correspondência no CRM</th></tr></thead>
        <tbody>${r.creditos.map((t) => `<tr>
          <td>${fmtDate(t.data)}</td><td><strong>${money(t.valor)}</strong></td>
          <td><small>${esc(t.memo)}</small></td><td>${chip(t.situacao)}</td>
          <td><small>${t.item ? `${esc(t.item.descricao || '')} · ${esc(t.item.cliente || '')}${t.situacao === 'sugestao' ? ' — <strong>dê a baixa no A Receber</strong>' : ''}` : '—'}</small></td></tr>`).join('')}</tbody></table>` : '<div class="empty">Nenhum crédito no extrato</div>'}`;
    } catch (e) { $('#ofx-out').innerHTML = `<span style="color:var(--red)">${esc(e.message)}</span>`; }
    ev.target.value = '';
  };

  const load = async () => {
    const months = $('#cf-months').value;
    const escopo = $('#cf-escopo').value;
    const d = await api(`/api/cashflow/monthly?from=${fromDefault}&months=${months}&escopo=${escopo}`);
    const t = d.totais;
    $('#cf-kpis').innerHTML =
      kpi('Entradas previstas', money(t.entrada_previsto), 'money') +
      kpi('Entradas realizadas', money(t.entrada_realizado), 'money') +
      kpi('Saídas previstas', money(t.saida_previsto), 'money') +
      kpi('Saídas realizadas', money(t.saida_realizado), 'money') +
      kpi('Saldo previsto', money(t.saldo_previsto), 'money') +
      kpi('Saldo realizado', money(t.saldo_realizado), 'money');

    $('#cf-graf').innerHTML = graficoMeses(d.meses.map((m) => ({ label: mesLabel(m.mes), v: [m.entrada_previsto, m.saida_previsto, m.acumulado_previsto] })), {
      dinheiro: true, titulo: 'Entradas, saídas e saldo acumulado previstos',
      series: [{ nome: 'Entradas', cor: 'var(--green)' }, { nome: 'Saídas', cor: 'var(--red)' }, { nome: 'Saldo acumulado', cor: 'var(--navy)', tipo: 'linha' }],
    });
    $('#cf-table').innerHTML = `
      <table><thead><tr>
        <th>Mês</th><th>Entradas (prev)</th><th>Saídas (prev)</th><th>Saldo mês (prev)</th>
        <th>Realizado</th><th>Acumulado (prev)</th></tr></thead>
      <tbody>${d.meses.map((m) => `<tr>
        <td><strong>${mesLabel(m.mes)}</strong></td>
        <td style="color:var(--green)">${money(m.entrada_previsto)}</td>
        <td style="color:var(--red)">${money(m.saida_previsto)}</td>
        <td><strong style="color:${m.saldo_previsto >= 0 ? 'var(--green)' : 'var(--red)'}">${money(m.saldo_previsto)}</strong></td>
        <td>${money(m.saldo_realizado)}</td>
        <td style="color:${m.acumulado_previsto >= 0 ? 'var(--navy)' : 'var(--red)'}">${money(m.acumulado_previsto)}</td></tr>`).join('')}</tbody></table>`;

    $('#cf-cats').innerHTML = d.categorias.length ? `
      <table><thead><tr><th>Categoria</th><th>Tipo</th><th>Previsto</th><th>Realizado</th></tr></thead>
      <tbody>${d.categorias.map((cat) => `<tr>
        <td><strong>${cat.label}</strong></td>
        <td>${cat.type === 'entrada' ? '<span class="badge ativo">entrada</span>' : '<span class="badge vencido">saída</span>'}</td>
        <td>${money(cat.previsto)}</td><td>${money(cat.realizado)}</td></tr>`).join('')}</tbody></table>`
      : '<div class="empty">Sem dados no período</div>';
  };
  $('#cf-months').onchange = load;
  $('#cf-escopo').onchange = load;
  $('#cf-new').onclick = () => cashflowForm(load);
  await load();
}

// ── Extrato Consolidado — upload mensal do CSV do banco, categorização
// automática por regras aprendidas + fila de revisão para o que for novo/
// ambíguo (ver migrations/126_bank_statement_import.sql). Reaproveita os
// mesmos gráficos (chartHBars/chartColumns) e categorias do Fluxo de Caixa.
const EXT_CATS_ENTRADA = [
  ['honorario_inicial', 'Honorários iniciais'], ['honorario_total', 'Honorários (totais)'],
  ['exito', 'Êxito / decisão'], ['acordo', 'Acordos'], ['dativo', 'Dativo (Estado)'],
  ['correspondente', 'Correspondente jurídico'], ['salario_conjuge', 'Salário cônjuge / familiar'],
  ['contribuicao_familiar', 'Contribuição familiar'], ['salario_proprio', 'Salário próprio'],
  ['freelance', 'Freelance / bico'], ['aluguel_recebido', 'Aluguel recebido'],
  ['investimento', 'Rendimento / investimento'], ['outro_entrada', 'Outras entradas'],
];
async function finExtratoConsolidado(c) {
  const mesLabel = (ym) => { const [y, m] = ym.split('-'); return ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'][Number(m) - 1] + '/' + y.slice(2); };
  const now = new Date();
  const curMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const catOptions = (type, sel) => (type === 'entrada' ? EXT_CATS_ENTRADA : GRUPOS_DESPESA)
    .map(([v, t]) => `<option value="${v}"${v === sel ? ' selected' : ''}>${t}</option>`).join('');

  const allCatOptions = (sel) => `<option value="">Todas</option>`
    + `<optgroup label="Entradas">${EXT_CATS_ENTRADA.map(([v, t]) => `<option value="${v}"${v === sel ? ' selected' : ''}>${t}</option>`).join('')}</optgroup>`
    + `<optgroup label="Saídas">${GRUPOS_DESPESA.map(([v, t]) => `<option value="${v}"${v === sel ? ' selected' : ''}>${t}</option>`).join('')}</optgroup>`;

  c.innerHTML = `
    <div class="toolbar">
      <input type="month" id="ext-month" value="${curMonth}" />
      <select id="ext-tipo"><option value="">Entradas e saídas</option><option value="entrada">Só entradas</option><option value="saida">Só saídas</option></select>
      <select id="ext-cat">${allCatOptions()}</select>
      <select id="ext-escopo"><option value="">Todos</option><option value="empresa">Empresa</option><option value="pessoal">Pessoal</option></select>
      <input type="text" id="ext-cp" placeholder="Filtrar por pessoa/empresa…" style="max-width:220px" />
      <span class="spacer"></span>
      <label class="btn-gold" style="cursor:pointer">Importar extrato do mês<input type="file" id="ext-file" accept=".csv,text/csv" style="display:none" /></label>
    </div>
    <div id="ext-kpis" class="kpi-grid"></div>
    <div class="card" id="ext-reserva" style="margin-bottom:20px"></div>
    <div class="card" id="ext-pend-card" style="margin-bottom:20px;display:none">
      <div style="padding:14px 18px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Pendências de categorização</strong> <small style="color:var(--text-muted)">novo ou ambíguo — confirme a categoria certa</small></div>
      <div id="ext-pend"></div>
    </div>
    <div class="card" style="margin-bottom:20px;overflow-x:auto">
      <div style="padding:14px 18px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:8px">
        <strong style="color:var(--navy)">Extrato do mês</strong>
        <small id="ext-count" style="color:var(--text-muted)"></small>
      </div>
      <div id="ext-table"></div>
    </div>
    <div class="card" style="margin-bottom:20px;overflow-x:auto">
      <div style="padding:14px 18px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Total por pessoa/empresa</strong> <small style="color:var(--text-muted)">"quanto gastei com X" — sem misturar categorias diferentes</small></div>
      <div id="ext-contrapartes"></div>
    </div>
    <div class="card" style="margin-bottom:20px;overflow-x:auto"><div style="padding:14px 18px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Saída por categoria</strong></div><div id="ext-hbars" style="padding:14px 18px"></div></div>
    <div class="card"><div style="padding:14px 18px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Entradas x Saídas — últimos meses</strong></div><div id="ext-cols" style="padding:14px 18px"></div></div>`;

  const renderPendRow = (p) => {
    const hasCandidates = p.candidates && p.candidates.length > 0;
    const optsFor = (type) => catOptions(type, p.category);
    return `<div class="ext-pend-row" data-id="${p.id}" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:10px 18px;border-bottom:1px solid var(--border-soft)">
      <div style="min-width:90px"><small style="color:var(--text-muted)">${fmtDate(p.due_date)}</small></div>
      <div style="flex:1;min-width:180px"><strong>${esc(p.counterparty || p.description)}</strong><br><small style="color:var(--text-muted)">${esc(p.description)}</small></div>
      <div style="min-width:90px;text-align:right"><strong style="color:${p.type === 'entrada' ? 'var(--green)' : 'var(--red)'}">${money(p.amount)}</strong></div>
      <select class="ext-pend-cat">${optsFor(p.type)}</select>
      <select class="ext-pend-escopo"><option value="empresa"${p.escopo === 'empresa' ? ' selected' : ''}>Empresa</option><option value="pessoal"${p.escopo === 'pessoal' ? ' selected' : ''}>Pessoal</option></select>
      <label style="display:flex;align-items:center;gap:5px;font-size:12.5px;cursor:pointer"><input type="checkbox" class="ext-pend-rule" ${hasCandidates ? '' : 'checked'} />salvar como regra</label>
      <button class="btn-sm ext-pend-confirm">Confirmar</button>
    </div>`;
  };

  const confirmPend = async (row) => {
    const id = row.dataset.id;
    const category = row.querySelector('.ext-pend-cat').value;
    const escopo = row.querySelector('.ext-pend-escopo').value;
    const saveRule = row.querySelector('.ext-pend-rule').checked;
    const doPatch = async (force) => api(`/api/bank-statement/${id}/review`, {
      method: 'PATCH', body: JSON.stringify({ category, escopo, save_as_rule: saveRule, force_ambiguous: force }),
    });
    try {
      await doPatch(false);
      toast('Categoria confirmada');
      await load();
    } catch (e) {
      if (e.status === 409) {
        if (confirm('Já existe outra categoria cadastrada para esse nome — adicionar mais uma opção (fica ambíguo, sempre vai pedir revisão)?')) {
          await doPatch(true); toast('Regra adicionada'); await load();
        }
      } else { toast(e.message, 'error'); }
    }
  };

  const load = async () => {
    const month = $('#ext-month').value || curMonth;
    const tipo = $('#ext-tipo').value;
    const categoria = $('#ext-cat').value;
    const escopo = $('#ext-escopo').value;
    const counterparty = $('#ext-cp').value.trim();
    const qs = new URLSearchParams({
      month, ...(tipo ? { type: tipo } : {}), ...(categoria ? { category: categoria } : {}),
      ...(escopo ? { escopo } : {}), ...(counterparty ? { counterparty } : {}),
    });
    const [summary, pendentes, entries] = await Promise.all([
      api(`/api/bank-statement/summary?${qs}`),
      api(`/api/bank-statement/pendentes?month=${month}`),
      api(`/api/bank-statement/entries?${qs}`),
    ]);

    $('#ext-kpis').innerHTML =
      kpi('Entradas reais', money(summary.kpis.entradas_reais), 'money') +
      kpi('Saídas reais', money(summary.kpis.saidas_reais), 'money') +
      kpi('Saldo real', money(summary.kpis.saldo_real), 'money') +
      kpi('Reserva RDB (saldo do mês)', money(summary.kpis.reserva_rdb.saldo), 'money');

    const pendCard = $('#ext-pend-card');
    if (pendentes.length) {
      pendCard.style.display = '';
      $('#ext-pend').innerHTML = pendentes.map(renderPendRow).join('');
      document.querySelectorAll('.ext-pend-confirm').forEach((btn) => {
        btn.onclick = () => confirmPend(btn.closest('.ext-pend-row'));
      });
    } else {
      pendCard.style.display = 'none';
    }

    $('#ext-count').textContent = entries.length ? `${entries.length} ${plural(entries.length, 'lançamento(s)', { semNumero: true })}` : '';
    $('#ext-table').innerHTML = entries.length ? `
      <table><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Escopo</th><th style="text-align:right">Valor</th></tr></thead>
      <tbody>${entries.map((r) => `<tr${r.is_transferencia_interna ? ' style="opacity:.6"' : ''}>
        <td>${fmtDate(r.due_date)}</td>
        <td><strong>${esc(r.counterparty || r.description)}</strong>${r.counterparty ? `<br><small style="color:var(--text-muted)">${esc(r.description)}</small>` : ''}${r.review_status === 'pendente' ? ' <span class="badge vencido">pendente</span>' : ''}</td>
        <td>${esc(r.label)}${r.is_transferencia_interna ? ' <small style="color:var(--text-muted)">(reserva)</small>' : ''}</td>
        <td>${r.escopo === 'pessoal' ? 'Pessoal' : 'Empresa'}</td>
        <td style="text-align:right;color:${r.type === 'entrada' ? 'var(--green)' : 'var(--red)'}"><strong>${r.type === 'entrada' ? '+' : '−'}${money(r.amount)}</strong></td>
      </tr>`).join('')}</tbody></table>`
      : '<div class="empty">Nenhum lançamento nesse período/filtro</div>';

    $('#ext-contrapartes').innerHTML = summary.por_contraparte.length ? `
      <table><thead><tr><th>Pessoa/empresa</th><th>Lançamentos</th><th style="text-align:right">Total</th></tr></thead>
      <tbody>${summary.por_contraparte.map((c) => `<tr>
        <td><strong>${esc(c.counterparty)}</strong></td>
        <td>${c.n}${c.n > 1 ? '×' : ''}</td>
        <td style="text-align:right;color:${c.type === 'entrada' ? 'var(--green)' : 'var(--red)'}"><strong>${c.type === 'entrada' ? '+' : '−'}${money(c.total)}</strong></td>
      </tr>`).join('')}</tbody></table>`
      : '<div class="empty">Sem dados no período</div>';

    const saidaCatsRaw = summary.por_categoria.filter((c) => c.type === 'saida');
    const saidaCatsSorted = [...saidaCatsRaw].sort((a, b) => b.total - a.total).slice(0, 12);
    $('#ext-hbars').innerHTML = chartHBars(saidaCatsSorted.map((c) => ({ label: c.label, value: c.total })), { fmt: money, color: 'var(--red)' });
    document.querySelectorAll('#ext-hbars .hbar-row').forEach((row, i) => {
      row.style.cursor = 'pointer';
      row.dataset.dica += '. Clique para filtrar a lista acima';
      row.onclick = () => { $('#ext-cat').value = saidaCatsSorted[i].category; load(); };
    });

    $('#ext-cols').innerHTML = chartColumns(
      summary.por_mes.map((m) => ({ label: mesLabel(m.label), a: m.a, b: m.b })),
      { aLabel: 'Entradas', bLabel: 'Saídas', aColor: 'var(--green)', bColor: 'var(--red)', fmt: money }
    );
  };

  $('#ext-file').onchange = async (ev) => {
    const f = ev.target.files[0];
    if (!f) return;
    try {
      const csv_text = await f.text();
      const r = await api('/api/bank-statement/import', { method: 'POST', body: JSON.stringify({ csv_text, filename: f.name }) });
      toast(`${r.imported} importados, ${r.duplicates} já existiam, ${r.pending} para revisar`);
      if (r.ref_month) $('#ext-month').value = r.ref_month;
      await load();
    } catch (e) { toast(e.message, 'error'); }
    ev.target.value = '';
  };
  $('#ext-month').onchange = load;
  $('#ext-tipo').onchange = load;
  $('#ext-cat').onchange = load;
  $('#ext-escopo').onchange = load;
  $('#ext-cp').onchange = load;
  renderReserva($('#ext-reserva'));
  await load();
}

// ── Reserva (RDB): evolução do saldo com meta e supermeta (21/12/2026) ─────
// O saldo vem dos pontos informados (fim de 2025 e o do app hoje); entre eles,
// a curva soma aplicações e resgates do extrato e espalha o rendimento.
function graficoReserva(d) {
  const mesLbl = (ym) => MESES_PT[Number(ym.slice(5)) - 1] + '/' + ym.slice(2, 4);
  const nomes = { meta: 'Meta', supermeta: 'Supermeta' }, cores = { meta: 'var(--gold-deep)', supermeta: 'var(--green)' };
  return graficoMeses(d.meses.map((m) => ({
    label: mesLbl(m.mes), v: [m.saldo], cheio: !!m.informado,
    extra: `${m.informado ? 'Saldo informado. ' : ''}Aplicado ${money(m.aplicado)}, resgatado ${money(m.resgatado)}, rendeu ${money(m.rendimento)}`,
  })), {
    dinheiro: true, titulo: 'Evolução da reserva', series: [{ nome: 'Saldo', cor: 'var(--navy)', tipo: 'area' }],
    metas: (d.metas || []).map((m) => ({ nome: nomes[m.tipo], valor: m.valor, cor: cores[m.tipo], detalhe: `${nomes[m.tipo]}: ${money(m.valor)} até ${m.data.split('-').reverse().join('/')}` })),
  });
}

async function renderReserva(box) {
  let d;
  try { d = await api('/api/bank-statement/reserva'); } catch (e) { box.innerHTML = `<div style="padding:16px">${esc(e.message)}</div>`; return; }
  const admin = USER?.role === 'admin';
  const rend = d.meses.reduce((s, m) => s + m.rendimento, 0);
  const inicio = d.meses[0];
  const resumo = d.saldo_atual == null ? '' : `
    <div style="display:flex;flex-wrap:wrap;gap:24px;padding:14px 18px 0">
      <div><small style="color:var(--text-muted)">Saldo em ${d.data_saldo.split('-').reverse().join('/')}</small><div style="font-size:22px;font-weight:700;color:var(--navy)">${money(d.saldo_atual)}</div></div>
      <div><small style="color:var(--text-muted)">Cresceu desde ${inicio.mes.split('-').reverse().join('/')}</small><div style="font-size:18px;font-weight:600">${money(d.saldo_atual - inicio.saldo)}</div></div>
      <div><small style="color:var(--text-muted)">Dos quais rendimento</small><div style="font-size:18px;font-weight:600">${money(rend)}</div></div>
      ${(d.metas || []).map((m) => `<div><small style="color:var(--text-muted)">Falta para a ${m.tipo === 'meta' ? 'meta' : 'supermeta'}</small><div style="font-size:18px;font-weight:600">${money(m.falta)}</div></div>`).join('')}
    </div>`;
  const form = admin ? `
    <form id="res-form" style="display:flex;flex-wrap:wrap;gap:8px;align-items:end;padding:12px 18px;border-top:1px solid var(--border)">
      <label style="display:flex;flex-direction:column;font-size:12px">O que é
        <select name="tipo"><option value="saldo">Saldo de hoje (do app)</option><option value="meta">Meta</option><option value="supermeta">Supermeta</option></select></label>
      <label style="display:flex;flex-direction:column;font-size:12px">Data<input type="date" name="data" required value="${new Date().toISOString().slice(0, 10)}"></label>
      <label style="display:flex;flex-direction:column;font-size:12px">Valor (R$)<input type="number" name="valor" step="0.01" min="0" required style="max-width:140px"></label>
      <button class="btn-gold" type="submit">Gravar</button>
    </form>` : '';
  box.innerHTML = `
    <div style="padding:14px 18px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Reserva (RDB)</strong>
      <small style="color:var(--text-muted)"> evolução do saldo; os pontos cheios são saldos informados, os vazios são calculados pelo extrato</small></div>
    ${resumo}
    <div style="padding:8px 18px 12px">${d.meses.length ? graficoReserva(d) : '<p style="color:var(--text-muted)">Informe um saldo para começar o gráfico.</p>'}</div>
    ${form}`;
  const f = box.querySelector('#res-form');
  if (f) f.onsubmit = async (ev) => {
    ev.preventDefault();
    const fd = Object.fromEntries(new FormData(f));
    try { await api('/api/bank-statement/reserva', { method: 'POST', body: JSON.stringify(fd) }); toast('Reserva atualizada'); renderReserva(box); }
    catch (e) { toast(e.message, 'error'); }
  };
}

// ── Fatura do Cartão — detalhamento da fatura por comerciante/categoria.
// NÃO soma no saldo real (o valor da fatura já é uma saída no Extrato
// Consolidado, "Pagamento de fatura") — isso aqui é só "no que foi gasto".
const CARD_CATS = [
  ['mercado', 'Mercado'], ['farmacia', 'Farmácia'], ['alimentacao', 'Alimentação'],
  ['compras_online', 'Compras online'], ['vestuario', 'Vestuário'], ['combustivel', 'Combustível'],
  ['transporte', 'Transporte'], ['viagem', 'Viagem'], ['assinaturas', 'Assinaturas'],
  ['pet', 'Pet'], ['saude', 'Saúde'], ['casa', 'Casa e móveis'], ['lazer', 'Lazer'],
  ['ia_trabalho', 'IA para trabalho (escritório)'], ['outro', 'Outros'],
];
async function finFaturaCartao(c) {
  const now = new Date();
  const curMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const catOptions = (sel) => CARD_CATS.map(([v, t]) => `<option value="${v}"${v === sel ? ' selected' : ''}>${t}</option>`).join('');

  c.innerHTML = `
    <div class="toolbar">
      <input type="month" id="card-month" value="${curMonth}" />
      <span class="spacer"></span>
      <label class="btn-gold" style="cursor:pointer">Importar fatura do cartão<input type="file" id="card-file" accept=".csv,text/csv" style="display:none" /></label>
    </div>
    <div id="card-kpis" class="kpi-grid"></div>
    <div class="card" id="card-pend-card" style="margin-bottom:20px;display:none">
      <div style="padding:14px 18px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Pendências de categorização</strong> <small style="color:var(--text-muted)">comerciante novo — escolha a categoria</small></div>
      <div id="card-pend"></div>
    </div>
    <div class="card" style="margin-bottom:20px;overflow-x:auto">
      <div style="padding:14px 18px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Gasto por categoria</strong> <small style="color:var(--text-muted)">clique numa categoria pra ver só ela na lista abaixo</small></div>
      <div id="card-hbars" style="padding:14px 18px"></div>
    </div>
    <div class="card" style="overflow-x:auto">
      <div style="padding:14px 18px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <strong style="color:var(--navy)">Lançamentos da fatura</strong>
        <span style="display:flex;align-items:center;gap:8px">
          <span id="card-filter-chip" style="display:none"></span>
          <small id="card-count" style="color:var(--text-muted)"></small>
        </span>
      </div>
      <div id="card-table"></div>
    </div>`;

  const renderPendRow = (p) => `<div class="ext-pend-row" data-id="${p.id}" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:10px 18px;border-bottom:1px solid var(--border-soft)">
      <div style="min-width:90px"><small style="color:var(--text-muted)">${fmtDate(p.purchase_date)}</small></div>
      <div style="flex:1;min-width:180px"><strong>${esc(p.title)}</strong>${p.installment_no ? ` <small style="color:var(--text-muted)">(${p.installment_no}/${p.installment_total})</small>` : ''}</div>
      <div style="min-width:90px;text-align:right"><strong style="color:var(--red)">${money(p.amount)}</strong></div>
      <select class="card-pend-cat">${catOptions('outro')}</select>
      <label style="display:flex;align-items:center;gap:5px;font-size:12.5px;cursor:pointer"><input type="checkbox" class="card-pend-rule" checked />salvar como regra</label>
      <button class="btn-sm card-pend-confirm">Confirmar</button>
    </div>`;

  let categoryFilter = null; // { category, label } ou null
  let lastEntries = [];

  const renderTable = () => {
    const list = categoryFilter ? lastEntries.filter((r) => r.category === categoryFilter.category) : lastEntries;
    const chip = $('#card-filter-chip');
    if (categoryFilter) {
      chip.style.display = '';
      chip.innerHTML = `<span class="badge ativo" style="cursor:pointer" id="card-filter-clear">${esc(categoryFilter.label)} ✕</span>`;
      $('#card-filter-clear').onclick = () => { categoryFilter = null; renderTable(); };
    } else { chip.style.display = 'none'; chip.innerHTML = ''; }

    $('#card-count').textContent = list.length ? `${list.length} ${plural(list.length, 'lançamento(s)', { semNumero: true })}` : '';
    $('#card-table').innerHTML = list.length ? `
      <table><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th style="text-align:right">Valor</th></tr></thead>
      <tbody>${list.map((r) => `<tr>
        <td>${fmtDate(r.purchase_date)}</td>
        <td><strong>${esc(r.title)}</strong>${r.installment_no ? ` <small style="color:var(--text-muted)">(${r.installment_no}/${r.installment_total})</small>` : ''}${r.review_status === 'pendente' ? ' <span class="badge vencido">pendente</span>' : ''}</td>
        <td>${esc(r.label)}</td>
        <td style="text-align:right;color:${r.is_payment_or_refund ? 'var(--green)' : 'var(--red)'}"><strong>${r.is_payment_or_refund ? '−' : '+'}${money(r.amount)}</strong></td>
      </tr>`).join('')}</tbody></table>`
      : '<div class="empty">Nenhum lançamento nesse período/categoria</div>';
  };

  const load = async () => {
    const month = $('#card-month').value || curMonth;
    categoryFilter = null;
    const [summary, pendentes, entries] = await Promise.all([
      api(`/api/card-statement/summary?month=${month}`),
      api(`/api/card-statement/pendentes?month=${month}`),
      api(`/api/card-statement/entries?month=${month}`),
    ]);
    lastEntries = entries;

    $('#card-kpis').innerHTML =
      kpi('Total gasto na fatura', money(summary.total_gasto), 'money') +
      kpi('Pagamentos/estornos', money(summary.total_pago_estornado), 'money');

    const pendCard = $('#card-pend-card');
    if (pendentes.length) {
      pendCard.style.display = '';
      $('#card-pend').innerHTML = pendentes.map(renderPendRow).join('');
      document.querySelectorAll('.card-pend-confirm').forEach((btn) => {
        btn.onclick = async () => {
          const row = btn.closest('.ext-pend-row');
          const id = row.dataset.id;
          const category = row.querySelector('.card-pend-cat').value;
          const saveRule = row.querySelector('.card-pend-rule').checked;
          try {
            await api(`/api/card-statement/${id}/review`, { method: 'PATCH', body: JSON.stringify({ category, save_as_rule: saveRule }) });
            toast('Categoria confirmada'); await load();
          } catch (e) { toast(e.message, 'error'); }
        };
      });
    } else { pendCard.style.display = 'none'; }

    // Mesma ordenação (desc por valor) que chartHBars usa internamente —
    // precisamos saber qual categoria cada barra representa pra ligar o clique.
    const catsSorted = [...summary.por_categoria].sort((a, b) => b.total - a.total).slice(0, 12);
    $('#card-hbars').innerHTML = chartHBars(catsSorted.map((c) => ({ label: c.label, value: c.total })), { fmt: money, color: 'var(--red)' });
    document.querySelectorAll('#card-hbars .hbar-row').forEach((row, i) => {
      row.style.cursor = 'pointer';
      row.onclick = () => { categoryFilter = { category: catsSorted[i].category, label: catsSorted[i].label }; renderTable(); };
    });

    renderTable();
  };

  $('#card-file').onchange = async (ev) => {
    const f = ev.target.files[0];
    if (!f) return;
    try {
      const csv_text = await f.text();
      const r = await api('/api/card-statement/import', { method: 'POST', body: JSON.stringify({ csv_text, filename: f.name }) });
      toast(`${r.imported} importados, ${r.duplicates} já existiam, ${r.pending} para revisar`);
      if (r.bill_ref_month) $('#card-month').value = r.bill_ref_month;
      await load();
    } catch (e) { toast(e.message, 'error'); }
    ev.target.value = '';
  };
  $('#card-month').onchange = load;
  await load();
}

async function cashflowForm(onSave, preType) {
  const CATS = {
    entrada: [
      ['honorario_inicial','Honorários iniciais'],['honorario_total','Honorários (totais)'],
      ['exito','Êxito / decisão'],['acordo','Acordos'],
      ['dativo','Dativo (Estado)'],['correspondente','Correspondente jurídico'],
      ['salario_conjuge','Salário cônjuge / familiar'],['contribuicao_familiar','Contribuição familiar'],
      ['salario_proprio','Salário próprio'],['freelance','Freelance / bico'],
      ['aluguel_recebido','Aluguel recebido'],['investimento','Rendimento / investimento'],
      ['outro_entrada','Outras entradas'],
    ],
    saida: GRUPOS_DESPESA,
  };
  const initType = preType === 'entrada' ? 'entrada' : preType === 'saida' ? 'saida' : 'entrada';
  const catOptions = (type) => CATS[type].map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
  const form = el(`<form class="form-grid">
    ${field('Tipo', 'type', { options: [{ v: 'entrada', t: 'Entrada (receita)' }, { v: 'saida', t: 'Saída (despesa)' }], value: initType })}
    <label>Categoria<select name="category">${catOptions(initType)}</select></label>
    ${field('Descrição *', 'description')}
    <div class="form-row">
      ${field('Valor *', 'amount', { type: 'number' })}
      ${field('Data *', 'due_date', { type: 'date' })}
    </div>
    <div class="seg-toggle" id="cf-escopo-toggle" style="margin-top:0">
      <label class="on"><input type="radio" name="escopo" value="empresa" checked>${svgIcon('building')} Empresa</label>
      <label><input type="radio" name="escopo" value="pessoal">${svgIcon('users')} Pessoal</label>
    </div>
    ${field('Recorrência', 'recurrence', { options: [{ v: 'unica', t: 'Única (1x)' }, { v: 'mensal', t: 'Mensal (repetir)' }] })}
    <div id="cf-occ" style="display:none">${field('Quantos meses', 'occurrences', { type: 'number', value: 12 })}</div>
    ${field('Observações', 'notes', { type: 'textarea' })}
    <button type="submit" class="btn-primary">Lançar</button>
  </form>`);
  const typeSel = form.querySelector('[name=type]');
  const catSel = form.querySelector('[name=category]');
  typeSel.onchange = () => { catSel.innerHTML = catOptions(typeSel.value); };
  form.querySelectorAll('#cf-escopo-toggle input').forEach((r) => r.onchange = () => {
    form.querySelectorAll('#cf-escopo-toggle label').forEach((l) => l.classList.toggle('on', l.querySelector('input').checked));
  });
  form.querySelector('[name=recurrence]').onchange = (e) => { form.querySelector('#cf-occ').style.display = e.target.value === 'mensal' ? 'block' : 'none'; };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    try {
      const r = await api('/api/cashflow', { method: 'POST', body: JSON.stringify(body) });
      closeModal(); toast(`Lançado (${r.created}x)`); onSave();
    } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Novo lançamento', form);
}

// ── Formulários financeiros ──
async function acordoForm(onSave, existing = null) {
  const clients = await api('/api/clients?limit=2000');
  const e0 = existing || {};
  const form = el(`<form class="form-grid">
    ${field('Cliente *', 'client_id', { value: e0.client_id || '', options: clients.data.map((c) => ({ v: c.id, t: c.name })) })}
    <label>Processo (opcional)<select name="case_id"><option value="">—</option></select></label>
    ${field('Parte contrária *', 'opposing_party', { value: e0.opposing_party || '' })}
    ${field('Nº do processo', 'process_number', { value: e0.process_number || '' })}

    <div class="prop-sec">Extrajudicial (opcional)</div>
    <label><input type="checkbox" name="is_extrajudicial" ${e0.is_extrajudicial ? 'checked' : ''} /> Este é um acordo extrajudicial (sem processo por trás)</label>
    <div class="form-row">${field('CNPJ da empresa', 'opposing_cnpj', { value: e0.opposing_cnpj || '' })}${field('Endereço da empresa', 'opposing_address', { value: e0.opposing_address || '' })}</div>
    <div class="form-row">${field('Representante legal (nome)', 'opposing_legal_rep_name', { value: e0.opposing_legal_rep_name || '' })}${field('Representante legal (CPF)', 'opposing_legal_rep_cpf', { value: e0.opposing_legal_rep_cpf || '' })}</div>
    <div class="form-row">${field('Advogado da parte contrária', 'opposing_lawyer_name', { value: e0.opposing_lawyer_name || '' })}${field('OAB do advogado', 'opposing_lawyer_oab', { value: e0.opposing_lawyer_oab || '' })}</div>
    ${field('Objeto do acordo', 'agreement_object', { type: 'textarea', value: e0.agreement_object || '' })}
    <div class="form-row">
      ${field('Forma de pagamento', 'payment_method', { value: e0.payment_method || '', options: [{v:'',t:'—'},{v:'PIX',t:'PIX'},{v:'TED',t:'TED'},{v:'Boleto',t:'Boleto'},{v:'Cheque',t:'Cheque'},{v:'Dinheiro',t:'Dinheiro'},{v:'Outro',t:'Outro'}] })}
      ${field('Fluxo do dinheiro', 'payment_flow', { value: e0.payment_flow || 'direto_cliente', options: [{v:'direto_cliente',t:'Direto ao cliente'},{v:'via_escritorio',t:'Via escritório (com repasse)'}] })}
    </div>
    <div class="form-row">${field('Cláusula penal (%)', 'penalty_percentage', { type: 'number', value: e0.penalty_percentage ?? '' })}${field('Foro de eleição', 'jurisdiction_forum', { value: e0.jurisdiction_forum || '' })}</div>

    <div class="prop-sec">Valor do acordo — entrada + parcelamento</div>
    <p class="sub" style="margin-top:-6px">Digite os reais sem separador de milhar (ex.: 9555 ou 9555,00) para evitar confusão.</p>
    ${moneyField('Valor total do acordo (R$) *', 'total_agreement_value', e0.total_agreement_value)}
    <div class="form-row">${moneyField('Entrada (R$)', 'entrada_value', e0.entrada_value)}${field('Data da entrada', 'entrada_date', { type: 'date', value: datDateInputValue(e0.entrada_date) })}</div>
    <div class="form-row">${field('Nº de parcelas (restante)', 'installments_count', { type: 'number', value: e0.installments_count || 1 })}${field('1º vencimento das parcelas *', 'first_due_date', { type: 'date', value: datDateInputValue(e0.first_due_date) })}</div>
    <div id="acd-preview" class="parc-preview"></div>

    <div class="prop-sec">Seus honorários (o que entra no Financeiro)</div>
    <div class="form-row">${field('Honorários contratuais (%)', 'honorarium_percentage', { type: 'number', value: e0.honorarium_percentage ?? 30 })}${moneyField('Honorários contratuais (R$)', 'honorarium_value', e0.honorarium_value)}</div>
    <p class="sub" style="margin-top:-6px">Lançado proporcionalmente na entrada e em cada parcela, com a data de cada uma.</p>
    <div class="form-row">${moneyField('Honorários sucumbenciais (R$)', 'sucumbencia_value', e0.sucumbencia_value)}${field('Previsão de recebimento', 'sucumbencia_due_date', { type: 'date', value: datDateInputValue(e0.sucumbencia_due_date) })}</div>
    <p class="sub" style="margin-top:-6px">Pertencem exclusivamente à advogada (art. 23, Lei 8.906/94) — lançamento único no Financeiro.</p>

    ${field('Forma de recebimento', 'receiving_method', { value: e0.receiving_method || 'Acordo' })}
    ${field('Observações', 'notes', { type: 'textarea', value: e0.notes || '' })}
    <button type="submit" class="btn-primary">${existing ? 'Salvar alterações' : 'Criar acordo'}</button>
  </form>`);

  // Processo do cliente (opcional) — carrega ao trocar o cliente
  const caseSel = form.querySelector('[name=case_id]');
  const loadCases = async (clientId) => {
    caseSel.innerHTML = '<option value="">—</option>';
    if (!clientId) return;
    const r = await api(`/api/cases?client_id=${clientId}&limit=50`).catch(() => ({ data: [] }));
    caseSel.innerHTML += r.data.map((cs) => `<option value="${cs.id}" ${e0.case_id == cs.id ? 'selected' : ''}>${esc(cs.title || cs.case_number || 'caso ' + cs.id)}</option>`).join('');
  };
  form.querySelector('[name=client_id]').onchange = (ev) => loadCases(ev.target.value);
  if (e0.client_id) loadCases(e0.client_id);

  // Prévia ao vivo: entrada + parcelas (mesma lógica das propostas)
  const renderPreview = () => {
    const total = parseMoneyBR(form.querySelector('[name=total_agreement_value]').value);
    const entrada = parseMoneyBR(form.querySelector('[name=entrada_value]').value);
    const qtd = Math.max(1, parseInt(form.querySelector('[name=installments_count]').value) || 1);
    const restante = Math.max(0, total - entrada);
    const base = Math.floor((restante / qtd) * 100) / 100;
    const ultima = Math.round((restante - base * (qtd - 1)) * 100) / 100;
    const box = form.querySelector('#acd-preview');
    if (!total) { box.innerHTML = ''; return; }
    box.innerHTML = `
      <div class="parc-line"><span>Entrada</span><strong>${money(entrada)}</strong></div>
      <div class="parc-line"><span>Restante a parcelar</span><strong>${money(restante)}</strong></div>
      <div class="parc-line"><span>Parcelas</span><strong>${qtd}× de ${money(base)}${ultima !== base ? ` (última de ${money(ultima)})` : ''}</strong></div>
      <div class="parc-line total"><span>Total do acordo</span><strong>${money(total)}</strong></div>`;
  };
  ['total_agreement_value', 'entrada_value', 'installments_count'].forEach((n) => { form.querySelector(`[name=${n}]`).oninput = renderPreview; });
  renderPreview();

  // Honorário % ↔ R$ (recalcula o valor quando o % muda, se o R$ não foi digitado à mão)
  let honTouched = !!e0.honorarium_value;
  form.querySelector('[name=honorarium_value]').oninput = () => { honTouched = true; };
  form.querySelector('[name=honorarium_percentage]').oninput = () => {
    if (honTouched) return;
    const total = parseMoneyBR(form.querySelector('[name=total_agreement_value]').value);
    const pct = Number(form.querySelector('[name=honorarium_percentage]').value) || 0;
    form.querySelector('[name=honorarium_value]').value = total ? (Math.round(total * pct) / 100).toFixed(2).replace('.', ',') : '';
  };

  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    body.is_extrajudicial = form.querySelector('[name=is_extrajudicial]').checked;
    ['total_agreement_value', 'entrada_value', 'honorarium_value', 'sucumbencia_value'].forEach((n) => { body[n] = parseMoneyBR(body[n]); });
    if (!body.case_id) delete body.case_id;
    const btn = form.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Salvando…';
    try {
      const r = existing
        ? await api(`/api/acordos/${existing.id}`, { method: 'PUT', body: JSON.stringify(body) })
        : await api('/api/acordos', { method: 'POST', body: JSON.stringify(body) });
      closeModal();
      toast(`${existing ? 'Acordo atualizado' : 'Acordo criado'}${r.lancamentos_financeiros ? ` · ${r.lancamentos_financeiros} ${plural(r.lancamentos_financeiros, 'lançamento(s)', { semNumero: true })} no financeiro` : ''}`);
      onSave();
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = existing ? 'Salvar alterações' : 'Criar acordo'; }
  };
  openModal(existing ? 'Editar acordo' : 'Novo acordo', form);
}

async function acordoRepassesModal(agreementId) {
  const rows = await api(`/api/acordos/${agreementId}/repasses`);
  const wrap = el(`<div>
    ${rows.length ? `<div class="table-scroll"><table><thead><tr><th>Tranche</th><th>Bruto</th><th>Honorários</th><th>Líquido</th><th>Status</th><th></th></tr></thead>
    <tbody>${rows.map((r) => `<tr>
      <td>${r.tranche_label}</td>
      <td>${money(r.valor_bruto)}</td>
      <td>${money(r.valor_honorarios)}</td>
      <td>${money(r.valor_liquido)}</td>
      <td>${badge(r.status === 'repassado' ? 'Repassado' : 'Pendente')}</td>
      <td>${r.status === 'pendente' ? `<button class="btn-sm" data-payout-mark="${r.id}">Recebi e repassei</button>` : `<button class="btn-sm" data-prestacao="${r.id}">Prestação de contas</button>`}</td>
    </tr>`).join('')}</tbody></table></div>`
    : '<div class="empty">Nenhum repasse gerado para este acordo.</div>'}
  </div>`);
  wrap.querySelectorAll('[data-payout-mark]').forEach((b) => b.onclick = async () => {
    try {
      await api(`/api/acordos/repasses/${b.dataset.payoutMark}/marcar-repassado`, { method: 'PATCH', body: '{}' });
      toast('Repasse marcado');
      prestacaoContasModal(b.dataset.payoutMark, () => acordoRepassesModal(agreementId));
    } catch (e) { toast(e.message, 'error'); }
  });
  wrap.querySelectorAll('[data-prestacao]').forEach((b) => b.onclick = () => prestacaoContasModal(b.dataset.prestacao, () => acordoRepassesModal(agreementId)));
  openModal('Repasses ao cliente', wrap);
}

// Prestação de contas padrão da parcela (texto em src/services/prestacaoContas.ts):
// o texto fica pronto para copiar e um botão manda direto ao WhatsApp do cliente.
async function prestacaoContasModal(payoutId, voltar) {
  const carregar = (pix = '', banco = '') => api(`/api/acordos/repasses/${payoutId}/prestacao?pix=${encodeURIComponent(pix)}&banco=${encodeURIComponent(banco)}`);
  let d;
  try { d = await carregar(); } catch (e) { toast(e.message, 'error'); return; }
  const pixInicial = String(d.telefone || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  const box = el(`<div>
    <div class="form-row">${field('Pix usado no repasse', 'pix', { value: pixInicial })}${field('Banco', 'banco', { value: '' })}</div>
    <textarea id="pc-texto" rows="18" style="width:100%;font-family:inherit;font-size:13.5px;line-height:1.45"></textarea>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
      <button type="button" class="btn-ghost" id="pc-copiar">${svgIcon('clipboard')} Copiar texto</button>
      ${voltar ? '<button type="button" class="btn-ghost" id="pc-voltar">← Voltar aos repasses</button>' : ''}
    </div>
    <button type="button" class="btn-gold" id="pc-enviar" style="width:100%;margin-top:12px">${svgIcon('send')} Enviar prestação de contas para ${esc(d.cliente || 'o cliente')} no WhatsApp</button>
  </div>`);
  const area = box.querySelector('#pc-texto');
  const atualizar = async () => {
    try { area.value = (await carregar(box.querySelector('[name=pix]').value, box.querySelector('[name=banco]').value)).texto; } catch (e) { toast(e.message, 'error'); }
  };
  await atualizar();
  box.querySelector('[name=pix]').onchange = atualizar;
  box.querySelector('[name=banco]').onchange = atualizar;
  box.querySelector('#pc-copiar').onclick = async () => {
    try { await navigator.clipboard.writeText(area.value); toast('Texto copiado'); }
    catch { area.select(); document.execCommand('copy'); toast('Texto copiado'); }
  };
  if (voltar) box.querySelector('#pc-voltar').onclick = () => { closeModal(); voltar(); };
  const enviar = box.querySelector('#pc-enviar');
  enviar.onclick = async () => {
    enviar.disabled = true; enviar.textContent = 'Enviando…';
    try {
      await api(`/api/acordos/repasses/${payoutId}/prestacao/enviar`, { method: 'POST', body: JSON.stringify({ texto: area.value }) });
      toast('Prestação de contas enviada no WhatsApp');
      enviar.textContent = 'Enviada';
    } catch (e) { toast(e.message, 'error'); enviar.disabled = false; enviar.textContent = 'Tentar enviar de novo'; }
  };
  openModal('Prestação de contas', box, { wide: true });
}

// Envia a minuta própria (docx/pdf) como base64 — não há multer no projeto.
function acordoUploadMinuta(agreementId, onDone) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.doc,.docx,.pdf,image/*';
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) { toast('Arquivo maior que 15MB', 'error'); return; }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await api(`/api/acordos/${agreementId}/minuta`, {
          method: 'POST',
          body: JSON.stringify({ file_base64: reader.result, file_name: file.name, mime: file.type }),
        });
        toast('Minuta enviada');
        onDone && onDone();
      } catch (e) { toast(e.message, 'error'); }
    };
    reader.readAsDataURL(file);
  };
  input.click();
}

async function receitaForm(onSave) {
  const clients = await api('/api/clients?limit=2000');
  const form = el(`<form class="form-grid">
    ${field('Cliente *', 'client_id', { options: clients.data.map((c) => ({ v: c.id, t: c.name })) })}
    ${field('Descrição *', 'descricao')}
    ${field('Tipo', 'tipo', { options: [{v:'servico',t:'Serviço'},{v:'honorario',t:'Honorário'},{v:'reembolso',t:'Reembolso'}] })}
    ${field('Valor *', 'valor', { type: 'number' })}
    ${field('Vencimento *', 'data_vencimento', { type: 'date' })}
    <button type="submit" class="btn-primary">Criar receita</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    try { await api('/api/receitas', { method: 'POST', body: JSON.stringify(body) }); closeModal(); toast('Receita criada'); onSave(); }
    catch (err) { toast(err.message, 'error'); }
  };
  openModal('Nova receita', form);
}

async function repasseForm(onSave) {
  const cs = await api('/api/cases?limit=100');
  const caseList = cs.data || cs;
  const form = el(`<form class="form-grid">
    ${field('Processo *', 'case_id', { options: caseList.map((c) => ({ v: c.id, t: c.title })) })}
    ${field('Parceiro *', 'parceiro')}
    ${field('Tipo', 'tipo', { options: [{v:'indicacao',t:'Indicação'},{v:'audiencia',t:'Audiência'},{v:'correspondente',t:'Correspondente'},{v:'diligencia',t:'Diligência'}] })}
    ${field('Valor *', 'valor', { type: 'number' })}
    ${field('Percentual (%)', 'percentual', { type: 'number' })}
    ${field('Descrição *', 'descricao')}
    ${field('Vencimento (deixe em branco se ainda não tem data)', 'data_vencimento', { type: 'date' })}
    <button type="submit" class="btn-primary">Criar repasse</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    if (!body.percentual) delete body.percentual;
    try { await api('/api/repasses', { method: 'POST', body: JSON.stringify(body) }); closeModal(); toast('Repasse criado'); onSave(); }
    catch (err) { toast(err.message, 'error'); }
  };
  openModal('Novo repasse', form);
}

async function receitaDetail(id, onSave) {
  const r = await api('/api/receitas/' + id);
  const wrap = el(`<div>
    <div class="kpi-grid" style="margin-bottom:14px">
      ${kpi('Valor', money(r.valor), 'money')}
      ${kpi('Recebido', money(r.total_recebido), 'money')}
      ${kpi('Status', (r.status || '').replace(/_/g,' '))}
    </div>
    <div id="parc-list"></div>
    <div class="card" style="margin-top:14px;padding:14px">
      <strong style="color:var(--navy)">Gerar parcelas automaticamente</strong>
      <form id="gen-form" class="form-grid" style="margin-top:10px">
        ${field('Nº de parcelas *', 'total_parcelas', { type: 'number', value: 1 })}
        ${field('Início *', 'data_inicio', { type: 'date' })}
        ${field('Intervalo (dias)', 'dias_intervalo', { type: 'number', value: 30 })}
        <button type="submit" class="btn-primary">Gerar</button>
      </form>
    </div>
  </div>`);
  const renderParcelas = (parcelas) => {
    wrap.querySelector('#parc-list').innerHTML = parcelas && parcelas.length ? `
      <table><thead><tr><th>Nº</th><th>Valor</th><th>Vencimento</th><th>Status</th><th></th></tr></thead>
      <tbody>${parcelas.map((p) => `<tr>
        <td>${p.numero}/${p.total_parcelas}</td><td>${money(p.valor_final)}</td>
        <td>${fmtDate(p.data_vencimento)}</td><td>${badge(p.status)}</td>
        <td>${p.status !== 'pago' ? `<button class="btn-sm" data-pay-parc="${p.id}">Receber</button>` : ''}</td></tr>`).join('')}</tbody></table>`
      : '<div class="empty">Sem parcelas. Gere abaixo.</div>';
    wrap.querySelectorAll('[data-pay-parc]').forEach((b) => b.onclick = async () => {
      try { await api(`/api/parcelas/${b.dataset.payParc}/pagar`, { method: 'POST', body: '{}' }); toast('Parcela recebida'); reload(); } catch (e) { toast(e.message, 'error'); }
    });
  };
  const reload = async () => {
    const fresh = await api('/api/receitas/' + id);
    renderParcelas(fresh.parcelas);
    if (onSave) onSave();
  };
  renderParcelas(r.parcelas);
  wrap.querySelector('#gen-form').onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    body.receita_id = id;
    try { await api('/api/parcelas/gerar', { method: 'POST', body: JSON.stringify(body) }); toast('Parcelas geradas'); reload(); }
    catch (err) { toast(err.message, 'error'); }
  };
  openModal(`Receita — ${r.descricao}`, wrap);
}

// Setas fixas de navegação horizontal pro quadro Kanban (Produção, Fases) —
// mesmo mecanismo já usado no quadro de Contatos do WhatsApp (whatsapp.js).
// Rolar a roda do mouse EM CIMA de uma coluna move os cards daquela coluna
// (scroll vertical de .kf-cards), não desliza o quadro inteiro — sem uma
// forma fixa de navegar, colunas fora da tela (ex.: "Protocolado",
// "Concluído") ficam simplesmente inacessíveis quando há muitas etapas
// (bug real reportado 04/09/2026 — ver docs/manual/14-runbook.md). Chamar
// uma vez, logo depois de montar o HTML do quadro (o wrap com as setas não
// é recriado a cada load(), só o conteúdo interno do board).
//
// Desde 21/10/2026 (relato da Dra.: "preciso passar o card para a coluna ao
// lado sem precisar descer até o último card"), com { alturaTela: true }:
//  - o quadro ocupa a altura da tela e cada coluna rola por dentro, então a
//    barra lateral fica sempre visível (antes ficava embaixo da coluna mais
//    cheia);
//  - a roda do mouse sobre uma lista de cards que rola desce os cards (antes
//    toda roda virava deslize lateral e nada descia);
//  - arrastando um card até a borda do quadro, ele anda para o lado sozinho.
// Devolve ajustarAltura(), para chamar quando algo acima do quadro mudar.
function wireKanbanNav(boardId, opts = {}) {
  const board = document.getElementById(boardId);
  const wrap = board?.closest('.kanban-wrap');
  if (!board || !wrap) return () => {};
  board.addEventListener('wheel', (e) => {
    if (e.deltaY === 0 || e.shiftKey) return;
    const lista = e.target.closest('.kf-cards');
    if (lista && lista.scrollHeight > lista.clientHeight + 1) return; // a coluna rola por dentro
    if (board.scrollWidth <= board.clientWidth) return;
    e.preventDefault();
    board.scrollLeft += e.deltaY;
  }, { passive: false });
  // Arrastar um card perto da borda (ou em cima das setas) rola o quadro.
  wrap.addEventListener('dragover', (e) => {
    const r = board.getBoundingClientRect();
    const passo = e.clientX > r.right - 90 ? 22 : e.clientX < r.left + 90 ? -22 : 0;
    if (passo) board.scrollLeft += passo;
  });
  const larguraColuna = () => (board.querySelector('.kf-col, .kanban-col')?.offsetWidth || 240) + 12;
  const navEsq = wrap.querySelector('.kanban-nav-esq');
  const navDir = wrap.querySelector('.kanban-nav-dir');
  if (navEsq) navEsq.onclick = () => board.scrollBy({ left: -larguraColuna(), behavior: 'smooth' });
  if (navDir) navDir.onclick = () => board.scrollBy({ left: larguraColuna(), behavior: 'smooth' });
  // Seta só quando há coluna escondida daquele lado: no começo ela cobria o nome da 1ª.
  const setas = () => {
    if (navEsq) navEsq.hidden = board.scrollLeft < 4;
    if (navDir) navDir.hidden = board.scrollLeft + board.clientWidth > board.scrollWidth - 4;
  };
  board.addEventListener('scroll', setas, { passive: true });
  if (window.ResizeObserver) new ResizeObserver(setas).observe(board);
  setas();
  requestAnimationFrame(setas);
  if (!opts.alturaTela) return () => {};
  let observador = null;
  const ajustarAltura = () => {
    if (!wrap.isConnected) { window.removeEventListener('resize', ajustarAltura); observador?.disconnect(); return; }
    if (window.innerWidth <= 640) { wrap.classList.remove('altura-tela'); wrap.style.height = ''; return; }
    wrap.classList.add('altura-tela');
    const topoNaPagina = wrap.getBoundingClientRect().top + window.scrollY;
    // Mínimo de 280px (um card e meio): com 420px, notebook de 768px com o aviso
    // de procuração aberto empurrava a barra lateral para fora da tela (visto no CI).
    wrap.style.height = `${Math.max(280, window.innerHeight - topoNaPagina - 16)}px`;
  };
  window.addEventListener('resize', ajustarAltura);
  // Qualquer coisa acima do quadro que mude de tamanho depois (indicadores,
  // avisos, fontes que carregam tarde) empurra o quadro: recalcula sozinho.
  if (window.ResizeObserver) {
    observador = new ResizeObserver(() => ajustarAltura());
    for (const irmao of wrap.parentElement.children) { if (irmao === wrap) break; observador.observe(irmao); }
  }
  document.fonts?.ready?.then(ajustarAltura);
  ajustarAltura();
  return ajustarAltura;
}

// Telas com abas (Documentos, Controladoria, Financeiro...) às vezes têm um
// botão de ação que só faz sentido numa aba específica (ex.: "+ Novo
// modelo" só na aba Modelos). Antes, cada função de aba desenhava esse
// botão sozinho, numa faixa própria acima do próprio conteúdo — lido como
// "flutuante", sem ancoragem nenhuma (mesmo problema já corrigido uma vez
// no "+ Nova etapa" do WhatsApp, ver docs/manual/14-runbook.md). Em vez de
// mover cada botão um por um pra dentro do cabeçalho (o que exigiria mexer
// em toda função de aba de novo), este helper faz isso sozinho: a função de
// aba só precisa marcar seu botão com a classe "tab-action" (em vez de
// embrulhar numa faixa própria) — chamado depois de render(c) preencher o
// conteúdo, ele MOVE o botão pro slot do cabeçalho (svelto: encontra .tab-action
// dentro do conteúdo recém-renderizado e o transplanta; se a aba atual não
// tiver nenhum, esvazia o slot, escondendo a ação da aba anterior).
function moveTabAction(contentEl, slotEl) {
  if (!slotEl) return;
  const btn = contentEl.querySelector('.tab-action');
  slotEl.replaceChildren(...(btn ? [btn] : []));
}

// Todo campo de dinheiro deste projeto tem "R$" ou a palavra "Valor" no
// label (convenção real, conferida em todos os ~40 usos de field() com
// type:'number') — usado só pra decidir o `step` do input abaixo. Campos de
// contagem/percentual (parcelas, meses, %, dias) nunca batem nisso.
const LABEL_DINHEIRO_RE = /r\$|valor/i;
function field(label, name, opts = {}) {
  const { type = 'text', value = '', options, maxlength, step } = opts;
  if (options) return `<label>${label}<select name="${name}">${options.map((o) =>
    `<option value="${esc(o.v)}" ${o.v === value ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}</select></label>`;
  if (type === 'textarea') return `<label>${label}<textarea name="${name}" rows="3">${esc(value || '')}</textarea></label>`;
  // Sem step, <input type="number"> só aceita inteiro (step padrão do HTML é
  // 1) — em campo de dinheiro isso rejeita centavos (ex.: 595.19 vira erro
  // "os valores válidos mais próximos são 595 e 596"). Bug real reportado
  // pela usuária em 04/09/2026 — ver docs/manual/14-runbook.md.
  const stepFinal = step ?? (type === 'number' && LABEL_DINHEIRO_RE.test(label) ? '0.01' : undefined);
  return `<label>${label}<input type="${type}" name="${name}" value="${esc(value ?? '')}"${maxlength ? ` maxlength="${maxlength}"` : ''}${stepFinal ? ` step="${stepFinal}"` : ''} /></label>`;
}

// Multi-seleção com busca e checkbox, no lugar do <select multiple> nativo
// (que exige Ctrl/Cmd+clique — ninguém descobre isso sozinho e a lista fica
// ilegível com muita opção). Mantém um <select multiple id="${nativeId}">
// de verdade, escondido, sincronizado a cada clique — todo código que já lia
// `$('#id').selectedOptions` ou escutava `onchange` continua funcionando sem
// mudar nada além de trocar o HTML que constrói o campo.
function multiSelectDropdown(nativeId, items, opts = {}) {
  const { placeholder = 'Todos' } = opts;
  const box = el(`<div class="msel">
    <select id="${nativeId}" multiple hidden>
      ${items.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join('')}
    </select>
    <button type="button" class="msel-trigger"><span class="msel-label">${esc(placeholder)}</span>${svgIcon('chevronDown', 'ic-xs')}</button>
    <div class="msel-panel" hidden>
      <input type="text" class="msel-search" placeholder="Buscar…" autocomplete="off">
      <div class="msel-list">
        ${items.map((p) => `<label class="msel-item"><input type="checkbox" value="${esc(p)}"><span>${esc(p)}</span></label>`).join('')}
      </div>
      <div class="msel-empty" hidden>Nada encontrado</div>
    </div>
  </div>`);
  if (!items.length) { box.querySelector('.msel-trigger').disabled = true; }
  const nativeSel = box.querySelector('select');
  const label = box.querySelector('.msel-label');
  const panel = box.querySelector('.msel-panel');
  const list = box.querySelector('.msel-list');
  const checks = () => Array.from(list.querySelectorAll('input[type=checkbox]'));

  const syncLabel = () => {
    const sel = checks().filter((c) => c.checked).map((c) => c.value);
    label.textContent = !sel.length ? placeholder : sel.length === 1 ? sel[0] : `${sel.length} selecionados`;
    Array.from(nativeSel.options).forEach((o) => { o.selected = sel.includes(o.value); });
  };
  checks().forEach((c) => c.onchange = () => { syncLabel(); nativeSel.dispatchEvent(new Event('change')); });

  box.querySelector('.msel-trigger').onclick = (e) => {
    e.stopPropagation();
    panel.hidden = !panel.hidden;
    if (!panel.hidden) box.querySelector('.msel-search').focus();
  };
  // Fase de CAPTURA, não bubble: várias telas do sistema (ex.: botões de
  // ação em linha de tabela) chamam event.stopPropagation() nos próprios
  // cliques, o que impedia este listener de sequer ser notificado quando
  // ligado em bubble — o painel ficava "preso" aberto ao clicar em qualquer
  // lugar que parasse a propagação antes de chegar em document. Captura roda
  // ANTES da fase de bubble (de fora pra dentro), então nenhum
  // stopPropagation() de um descendente consegue blindar contra ela.
  // Também se auto-remove quando o widget sai do DOM (re-render da tela),
  // pra não acumular um listener morto a cada vez que a tela recarrega.
  const onDocClick = (e) => {
    if (!box.isConnected) { document.removeEventListener('click', onDocClick, true); return; }
    if (!box.contains(e.target)) panel.hidden = true;
  };
  document.addEventListener('click', onDocClick, true);
  box.querySelector('.msel-search').oninput = (e) => {
    const q = e.target.value.trim().toLowerCase();
    let algumVisivel = false;
    list.querySelectorAll('.msel-item').forEach((item) => {
      const bate = item.textContent.toLowerCase().includes(q);
      item.hidden = !bate;
      if (bate) algumVisivel = true;
    });
    box.querySelector('.msel-empty').hidden = algumVisivel;
  };
  return box;
}
const AREAS = [['outro','Outro'],['trabalhista','Trabalhista'],['gestante','Gestante/Maternidade'],['familia','Família'],['civel','Cível'],['previdenciario','Previdenciário'],['consumidor','Consumidor']].map(([v,t])=>({v,t}));
const MARITAL_PT = { solteiro: 'Solteiro(a)', casado: 'Casado(a)', divorciado: 'Divorciado(a)', viuvo: 'Viúvo(a)', uniao_estavel: 'União estável', outro: 'Estado civil: outro' };
const LOSS_REASONS_PT = [['preco','Achou o preço alto'],['sumiu','Parou de responder'],['foi_com_outro','Fechou com outro escritório'],['desistiu','Desistiu do processo'],['fora_area_atuacao','Fora da área de atuação'],['sem_perfil','Sem perfil pro caso'],['outro','Outro motivo']].map(([v,t])=>({v,t}));

// Modal curto só pro motivo da perda — usado ao mover um lead pra "Perdido"
// no quadro (arrastar ou pelo select de mover coluna), que exige motivo no
// backend (PATCH /api/leads/:id/status). O formulário completo (leadDetail)
// já tem esse campo; isso cobre o caminho rápido do quadro.
function pedirMotivoPerda(leadId, onSave) {
  const form = el(`<form class="form-grid">
    ${field('Motivo da perda', 'loss_reason', { value: 'outro', options: LOSS_REASONS_PT })}
    <button type="submit" class="btn-primary">Mover para Perdido</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const loss_reason = form.querySelector('[name=loss_reason]').value;
    try {
      await api(`/api/leads/${leadId}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'perdida', loss_reason }) });
      closeModal(); toast('Lead movido para Perdido'); onSave();
    } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Por que este lead foi perdido?', form);
}

// Checagem de CONFLITO DE INTERESSES: procura o nome/CPF digitado entre
// clientes, leads, casos (parte contrária citada) e dativas. Aviso, não trava.
function attachConflictCheck(form, { skip = false } = {}) {
  if (skip) return;
  const nameInput = form.querySelector('[name=name]');
  const cpfInput = form.querySelector('[name=cpf_cnpj]');
  if (!nameInput) return;
  const box = el('<div style="display:none;border:1px solid var(--amber,#b8860b);background:#fff7e6;border-radius:8px;padding:10px 12px;font-size:12.5px"></div>');
  nameInput.closest('label').insertAdjacentElement('afterend', box);
  let timer = null;
  const check = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const nome = nameInput.value.trim();
      const cpf = (cpfInput?.value || '').trim();
      if (nome.length < 4 && cpf.length < 11) { box.style.display = 'none'; return; }
      try {
        const r = await api(`/api/clients/conflito?nome=${encodeURIComponent(nome)}&cpf=${encodeURIComponent(cpf)}`);
        if (!r.achados.length) { box.style.display = 'none'; return; }
        box.style.display = '';
        box.innerHTML = `<strong style="color:var(--amber,#b8860b)">${svgIcon('alert')} Possível conflito de interesses — confira antes de aceitar:</strong>
          ${r.achados.slice(0, 6).map((a) => `<div style="margin-top:4px"><strong>${esc(a.nome)}</strong> <small style="color:var(--text-muted)">· ${esc(a.detalhe)}</small></div>`).join('')}`;
      } catch { box.style.display = 'none'; }
    }, 450);
  };
  nameInput.addEventListener('input', check);
  if (cpfInput) cpfInput.addEventListener('input', check);
}

async function clientForm(id, onSave) {
  let c = { name: '', tipo: 'PF', cpf_cnpj: '', email: '', phone: '', address: '', status: 'ativo', birth_date: '' };
  if (id) c = await api('/api/clients/' + id);
  const form = el(`<form class="form-grid">
    ${field('Nome *', 'name', { value: c.name })}
    <div class="form-row">
      ${field('Tipo', 'tipo', { value: c.tipo, options: [{v:'PF',t:'Pessoa Física'},{v:'PJ',t:'Pessoa Jurídica'}] })}
      ${field('CPF/CNPJ', 'cpf_cnpj', { value: c.cpf_cnpj })}
    </div>
    <div class="form-row">${field('E-mail', 'email', { value: c.email, type: 'email' })}${field('Telefone', 'phone', { value: c.phone })}</div>
    ${field('Data de nascimento', 'birth_date', { type: 'date', value: datDateInputValue(c.birth_date) })}
    ${id ? `<div class="form-row">${field('RG', 'rg', { value: c.rg || '' })}${field('Sexo', 'sexo', { value: c.sexo || '', options: [{v:'',t:'—'},{v:'F',t:'Feminino'},{v:'M',t:'Masculino'}] })}</div>
    <div class="form-row">${field('Nome da mãe', 'nome_mae', { value: c.nome_mae || '' })}${field('Nome do pai', 'nome_pai', { value: c.nome_pai || '' })}</div>
    <div class="form-row">${field('Naturalidade', 'naturalidade', { value: c.naturalidade || '' })}${field('Nacionalidade', 'nacionalidade', { value: c.nacionalidade || '' })}</div>` : ''}
    ${field('CEP', 'cep', { value: '' })}
    ${field('Endereço', 'address', { value: c.address })}
    ${field('Status', 'status', { value: c.status, options: [{v:'ativo',t:'Ativo'},{v:'inativo',t:'Inativo'},{v:'prospecto',t:'Prospecto'}] })}
    <label style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer">
      <input type="checkbox" name="lgpd_consent" ${c.lgpd_consent_at ? 'checked' : ''} style="width:auto">
      Cliente autorizou o tratamento dos dados pessoais (LGPD)${c.lgpd_consent_at ? ` <small style="color:var(--text-muted)">— registrado em ${fmtDate(c.lgpd_consent_at)}</small>` : ''}
    </label>
    ${id && ['admin', 'advogado', 'staff'].includes(USER?.role) ? `<div class="form-row" style="align-items:flex-end">
      ${field('Senha do Meu INSS', 'senha_inss', { value: '', type: 'password', placeholder: c.tem_senha_inss ? '•••••••• (guardada)' : 'não informada' })}
      <button type="button" class="btn-sm" id="ver-senha-inss" style="margin-bottom:12px">${c.tem_senha_inss ? 'Mostrar' : 'Digitar'}</button></div>
      <p class="sub" style="margin:-10px 0 0">Fica só no banco do CRM, separada do resto da ficha; só advogada e equipe veem, e cada visualização é registrada.</p>` : ''}
    ${field('Número do processo (opcional)', 'process_number', { value: '' })}
    <p class="sub" style="margin:-6px 0 0">Preenchendo aqui, o processo já entra vinculado a ${esc(c.name) || 'este cliente'} e no monitoramento automático — mesma coisa que cadastrar em Processos.</p>
    <button type="submit" class="btn-primary">${id ? 'Salvar' : 'Cadastrar'}</button>
  </form>`);
  // Ideia 6 da auditoria do módulo Clientes (23/09/2026): CEP autocompleta o
  // endereço via ViaCEP (API pública, gratuita, sem chave) — só número/
  // complemento continuam manuais, porque a ViaCEP não devolve isso. Dispara
  // só com os 8 dígitos completos, nunca a cada tecla; falha (CEP inexistente,
  // rede fora do ar) é silenciosa — a usuária sempre pode digitar à mão.
  form.querySelector('[name=cep]').oninput = async (e) => {
    const cep = e.target.value.replace(/\D/g, '');
    if (cep.length !== 8) return;
    try {
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`).then((res) => res.json());
      if (r.erro) return;
      const partes = [[r.logradouro, r.bairro].filter(Boolean).join(', '), [r.localidade, r.uf].filter(Boolean).join('/')].filter(Boolean);
      form.querySelector('[name=address]').value = partes.join(' - ');
    } catch { /* CEP inexistente ou rede fora do ar — segue com preenchimento manual */ }
  };
  // Ideia 7 da auditoria do módulo Clientes (23/09/2026): CNPJ autocompleta
  // razão social e endereço via BrasilAPI (pública, gratuita, sem chave) —
  // só quando Tipo = Pessoa Jurídica, com os 14 dígitos completos. Nunca
  // sobrescreve um nome já digitado pra não atropelar edição em andamento.
  form.querySelector('[name=cpf_cnpj]').oninput = async (e) => {
    const digits = e.target.value.replace(/\D/g, '');
    if (form.querySelector('[name=tipo]').value !== 'PJ' || digits.length !== 14) return;
    try {
      const r = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${digits}`).then((res) => res.json());
      if (r.message) return; // BrasilAPI devolve { message } em erro (CNPJ inválido/não encontrado)
      const nomeField = form.querySelector('[name=name]');
      if (!nomeField.value.trim()) nomeField.value = r.razao_social || r.nome_fantasia || '';
      const partes = [[r.logradouro, r.numero].filter(Boolean).join(', '), r.bairro, [r.municipio, r.uf].filter(Boolean).join('/')].filter(Boolean);
      form.querySelector('[name=address]').value = partes.join(' - ');
    } catch { /* CNPJ inexistente ou rede fora do ar — segue com preenchimento manual */ }
  };
  attachConflictCheck(form, { skip: !!id });
  const inpSenha = form.querySelector('[name=senha_inss]');
  let senhaCarregada = false;
  const btnSenha = form.querySelector('#ver-senha-inss');
  if (btnSenha) btnSenha.onclick = async () => {
    if (inpSenha.type === 'text') { inpSenha.type = 'password'; btnSenha.textContent = 'Mostrar'; return; }
    if (c.tem_senha_inss && !senhaCarregada) {
      try { inpSenha.value = (await api(`/api/clients/${id}/senha-inss`)).senha_inss || ''; senhaCarregada = true; } catch (err) { toast(err.message, 'error'); return; }
    }
    inpSenha.type = 'text'; btnSenha.textContent = 'Ocultar'; inpSenha.focus();
  };
  if (inpSenha) inpSenha.oninput = () => { senhaCarregada = true; };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const { process_number, cep, senha_inss, ...body } = Object.fromEntries(new FormData(form));
    // Senha só é gravada se foi aberta/editada (campo vazio sem abrir = não mexer).
    if (inpSenha && senhaCarregada) await api(`/api/clients/${id}/senha-inss`, { method: 'PUT', body: JSON.stringify({ senha_inss }) }).catch((err) => toast(err.message, 'error'));
    body.lgpd_consent = form.querySelector('[name=lgpd_consent]').checked; // checkbox some do FormData quando desmarcado
    try {
      const saved = id
        ? await api('/api/clients/' + id, { method: 'PUT', body: JSON.stringify(body) })
        : await api('/api/clients', { method: 'POST', body: JSON.stringify(body) });
      const clientId = id || saved?.id;
      if (process_number && process_number.trim() && clientId) {
        await api('/api/processes', { method: 'POST', body: JSON.stringify({ client_id: clientId, process_number: process_number.trim() }) })
          .catch((e2) => toast(`Cliente salvo, mas o processo não pôde ser adicionado: ${e2.message}`, 'error'));
      }
      closeModal(); toast(id ? 'Cliente atualizado' : 'Cliente cadastrado'); onSave();
    } catch (err) { toast(err.message, 'error'); }
  };
  openModal(id ? 'Editar cliente' : 'Novo cliente', form);
}

const ORIGENS = [['', '—'], ['google', 'Google'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['indicacao', 'Indicação'], ['site', 'Site'], ['whatsapp', 'WhatsApp'], ['parceiro', 'Parceiro']];
const ESTADO_CIVIL = [['', '—'], ['solteiro', 'Solteiro(a)'], ['casado', 'Casado(a)'], ['divorciado', 'Divorciado(a)'], ['viuvo', 'Viúvo(a)'], ['uniao_estavel', 'União estável']];

async function leadForm(onSave) {
  const form = el(`<form class="form-grid">
    <div><strong style="color:var(--navy)">Dados básicos</strong></div>
    ${field('Nome *', 'name')}
    <div class="form-row">${field('CPF/CNPJ', 'cpf_cnpj')}${field('Nascimento', 'birth_date', { type: 'date' })}</div>
    <div class="form-row">${field('Estado civil', 'marital_status', { options: ESTADO_CIVIL.map(([v, t]) => ({ v, t })) })}${field('Profissão', 'profession')}</div>
    <div><strong style="color:var(--navy)">Contato</strong></div>
    <div class="form-row">${field('Telefone/WhatsApp', 'phone')}${field('E-mail', 'email', { type: 'email' })}</div>
    <div><strong style="color:var(--navy)">Endereço</strong></div>
    <div class="form-row">${field('CEP', 'cep')}${field('Cidade', 'city')}</div>
    <div class="form-row">${field('Rua', 'street')}${field('Nº', 'number')}</div>
    <div class="form-row">${field('Bairro', 'neighborhood')}${field('UF', 'state', { maxlength: 2 })}</div>
    <div><strong style="color:var(--navy)">Caso & Comercial</strong></div>
    <div class="form-row">${field('Área', 'legal_area', { options: AREAS })}${field('Origem', 'source', { options: ORIGENS.map(([v, t]) => ({ v, t })) })}</div>
    ${field('Resumo do caso / dor principal', 'case_summary', { type: 'textarea' })}
    <div class="form-row">${field('Valor estimado da causa', 'estimated_value', { type: 'number' })}${field('Prob. fechamento (%)', 'close_probability', { type: 'number' })}</div>
    ${field('Próximo follow-up', 'next_followup', { type: 'date' })}
    <button type="submit" class="btn-primary">Cadastrar lead</button>
  </form>`);
  attachConflictCheck(form);
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/api/leads', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      closeModal(); toast('Lead cadastrado'); onSave();
    } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Novo lead', form);
}

async function leadDetail(id, onSave) {
  const l = await api('/api/leads/' + id);
  const stages = [['triagem','Novo Lead'],['atendimento_inicial','Primeiro Contato'],['reuniao','Atendimento Realizado'],['documentacao_pendente','Documentação Pendente'],['proposta','Proposta Enviada'],['proposta_em_analise','Negociação'],['proposta_recusada','Proposta Recusada'],['contrato_assinado','Contrato Assinado'],['perdida','Perdido']];
  const info = [
    l.cpf_cnpj ? 'CPF/CNPJ: ' + l.cpf_cnpj : '',
    l.city ? l.city + (l.state ? '/' + l.state : '') : '',
    l.estimated_value ? 'Causa: ' + money(l.estimated_value) : '',
    (l.close_probability !== null && l.close_probability !== undefined && l.close_probability !== '') ? 'Prob.: ' + l.close_probability + '%' : '',
    l.next_followup ? 'Follow-up: ' + fmtDate(l.next_followup) : '',
  ].filter(Boolean).join(' · ');
  const form = el(`<div class="form-grid">
    <div><strong style="font-size:18px">${esc(l.name)}</strong><br><small style="color:var(--text-muted)">${[l.source, l.legal_area].filter(Boolean).map(rotulo).join(' · ')}</small></div>
    <div>${l.phone ? esc(telefoneFormatado(l.phone)) + waBtn(l.phone, 'WhatsApp') : ''} ${l.email ? '· ' + esc(l.email) : ''}</div>
    ${l.phone ? `<button type="button" class="btn-gold btn-sm" id="wa-crm-lead" style="align-self:start">${svgIcon('chat')}Chamar no WhatsApp do CRM — lead novo</button>` : ''}
    ${info ? `<div style="font-size:13px;color:var(--text-soft)">${info}</div>` : ''}
    ${field('Resumo / contexto do caso', 'case_summary', { type: 'textarea', value: l.case_summary || '' })}
    <button class="btn-sm" id="save-summary" style="align-self:start">Salvar resumo/contexto</button>
    <div class="form-row">${field('Área', 'legal_area', { value: l.legal_area || 'outro', options: AREAS })}<button class="btn-sm" id="save-area" style="align-self:end">Salvar área</button></div>
    ${(l.ai_urgency || l.ai_value_range) ? `<div style="font-size:12.5px;background:var(--surface-2,#f4f1ea);border-radius:8px;padding:8px 12px;color:var(--text-soft)">
      <strong style="color:var(--navy)">Sugestão da IA:</strong>
      ${l.ai_urgency ? ` urgência ${l.ai_urgency === 'alta' ? 'alta' : l.ai_urgency === 'media' ? 'média' : 'baixa'}` : ''}${l.ai_urgency && l.ai_value_range ? ' · ' : ''}${l.ai_value_range ? `valor estimado ${l.ai_value_range}` : ''}
    </div>` : ''}
    <hr style="border:none;border-top:1px solid var(--border)">
    ${field('Mover no funil', 'status', { value: l.status, options: stages.map(([v,t])=>({v,t})) })}
    <div id="loss-wrap" style="display:none">${field('Motivo da perda', 'loss_reason', { value: l.loss_reason || 'outro', options: LOSS_REASONS_PT })}</div>
    <button class="btn-primary" id="move">Atualizar etapa</button>
    <hr style="border:none;border-top:1px solid var(--border)">
    <button class="btn-gold" id="gen-prop" style="width:100%">Gerar proposta</button>
    <button class="btn-gold" id="close" style="width:100%">Fechar negócio e gerar contrato</button>
    <button class="btn-sm" id="del-lead" style="width:100%;color:var(--red);border-color:var(--red)">Excluir lead</button>
    <hr style="border:none;border-top:1px solid var(--border)">
    <div><strong style="color:var(--navy)">Atualizações do caso</strong><p class="sub" style="margin:2px 0 6px">Acrescente informações quando precisar — não apaga o que já foi registrado.</p></div>
    <textarea id="ctx-note" rows="2" placeholder="Nova informação/atualização do caso…"></textarea>
    <button class="btn-primary btn-sm" id="add-ctx" style="align-self:start">Adicionar atualização</button>
    <hr style="border:none;border-top:1px solid var(--border)">
    <div><strong style="color:var(--navy)">Histórico da jornada</strong><p class="sub" style="margin:2px 0 8px">Tudo registrado — do primeiro contato ao fim do processo</p></div>
    <div id="lead-journey"><div class="spinner"></div></div>
  </div>`);
  loadJourney(form.querySelector('#lead-journey'), { lead_id: id });
  const waCrmBtn = form.querySelector('#wa-crm-lead');
  if (waCrmBtn) waCrmBtn.onclick = () => {
    let digits = String(l.phone).replace(/\D/g, '');
    if (digits.length <= 11) digits = '55' + digits; // sem DDI — assume Brasil
    const primeiroNome = (l.name || '').trim().split(' ')[0] || '';
    // Tira as tags de origem/rastreio ([LP-v3 ...] [Origem: ...] [Triagem: ...]
    // [Ciente: ...]) que o formulário do site grava junto — só interessam
    // internamente, não fazem sentido numa mensagem pro cliente.
    const resumo = (l.case_summary || '').replace(/\[[^\]]*\]/g, '').replace(/["“”]/g, '').replace(/\s+/g, ' ').trim();
    // *asterisco* é a sintaxe de negrito do WhatsApp (não é markdown **).
    const texto = `Olá${primeiroNome ? ', ' + primeiroNome : ''}! Recebemos seu contato${resumo ? ` — resumo: "${resumo.slice(0, 300)}"` : ''}. *Em instantes vamos iniciar o seu atendimento, já pode separar os documentos do seu caso.*`;
    // Fire-and-forget: marca a 1ª resposta do cronômetro sem esperar nem
    // bloquear a navegação — a ação principal do usuário é ir conversar
    // com o lead, a instrumentação nunca deve atrapalhar isso.
    api('/api/leads/' + id + '/mark-response', { method: 'POST', body: '{}' }).catch(() => {});
    sessionStorage.setItem('wa_abrir_pendente', JSON.stringify({ phone: digits, nome: l.name, texto }));
    closeModal();
    location.hash = '#whatsapp';
  };
  form.querySelector('#save-area').onclick = async () => {
    try { await api('/api/leads/' + id, { method: 'PUT', body: JSON.stringify({ legal_area: form.querySelector('[name=legal_area]').value }) });
      toast('Área salva'); } catch (e) { toast(e.message, 'error'); }
  };
  form.querySelector('#save-summary').onclick = async () => {
    try { await api('/api/leads/' + id, { method: 'PUT', body: JSON.stringify({ case_summary: form.querySelector('[name=case_summary]').value }) });
      toast('Resumo/contexto salvo'); } catch (e) { toast(e.message, 'error'); }
  };
  form.querySelector('#add-ctx').onclick = async () => {
    const ta = form.querySelector('#ctx-note'); const text = ta.value.trim();
    if (!text) { toast('Escreva a atualização', 'error'); return; }
    try {
      await api(`/api/leads/${id}/contexto`, { method: 'POST', body: JSON.stringify({ text }) });
      ta.value = ''; toast('Atualização adicionada'); loadJourney(form.querySelector('#lead-journey'), { lead_id: id });
    } catch (e) { toast(e.message, 'error'); }
  };
  const statusSel = form.querySelector('[name=status]');
  const syncLoss = () => { form.querySelector('#loss-wrap').style.display = statusSel.value === 'perdida' ? 'block' : 'none'; };
  statusSel.onchange = syncLoss; syncLoss();
  form.querySelector('#move').onclick = async () => {
    try {
      const status = statusSel.value;
      const body = { status };
      if (status === 'perdida') body.loss_reason = form.querySelector('[name=loss_reason]').value;
      await api(`/api/leads/${id}/status`, { method: 'PATCH', body: JSON.stringify(body) });
      closeModal(); toast('Etapa atualizada'); onSave();
    } catch (e) { toast(e.message, 'error'); }
  };
  form.querySelector('#gen-prop').onclick = () => { closeModal(); propostaForm(onSave, l); };
  form.querySelector('#del-lead').onclick = async () => {
    if (!await uiConfirm(`Excluir o lead "${l.name || ''}"? Esta ação não pode ser desfeita.`)) return;
    try { await api('/api/leads/' + id, { method: 'DELETE' }); closeModal(); toast('Lead excluído'); onSave(); }
    catch (e) { toast(e.message, 'error'); }
  };
  form.querySelector('#close').onclick = async () => {
    try {
      const ct = await api(`/api/contracts/from-lead/${id}`, { method: 'POST', body: JSON.stringify({}) });
      closeModal(); toast('Negócio fechado! Contrato gerado.'); onSave();
      location.hash = '#contratos';
      setTimeout(() => contractEditor(ct.id), 400);
    } catch (e) { toast(e.message, 'error'); }
  };
  openModal('Lead', form);
}

async function intakeForm(onSave) {
  const form = el(`<form class="form-grid">
    ${field('Nome do contato *', 'contact_name')}
    <div class="form-row">${field('Telefone', 'phone')}${field('E-mail', 'email', { type: 'email' })}</div>
    <div class="form-row">${field('Área', 'legal_area', { options: AREAS })}
      ${field('Origem', 'source', { options: [['outro','Outro'],['telefone','Telefone'],['whatsapp','WhatsApp'],['site','Site'],['indicacao','Indicação'],['instagram','Instagram'],['google','Google'],['presencial','Presencial']].map(([v,t])=>({v,t})) })}</div>
    ${field('Urgência', 'urgency', { options: [['media','Média'],['alta','Alta'],['baixa','Baixa']].map(([v,t])=>({v,t})) })}
    ${field('Relato do caso', 'report', { type: 'textarea' })}
    <button type="submit" class="btn-primary">Registrar atendimento</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/api/intakes', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      closeModal(); toast('Atendimento registrado'); onSave();
    } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Novo atendimento', form);
}

const TIPOS_CAUSA = [
  'Reclamação trabalhista','Verbas rescisórias','Horas extras','Adicional de insalubridade','Reconhecimento de vínculo','Acidente de trabalho','Assédio moral','Reversão de justa causa','Estabilidade gestante',
  'Aposentadoria por idade','Aposentadoria por tempo de contribuição','Aposentadoria por invalidez','Auxílio-doença','BPC/LOAS - Idoso','BPC/LOAS - Deficiente','Pensão por morte','Salário-maternidade','Revisão de benefício',
  'Divórcio consensual','Divórcio litigioso','Guarda de filhos','Pensão alimentícia','Investigação de paternidade','Inventário','Partilha de bens','Regulamentação de visitas','Reconhecimento de união estável',
  'Cobrança','Indenização por danos morais','Indenização por danos materiais','Despejo','Usucapião','Revisão contratual','Responsabilidade civil',
  'Cobrança indevida','Negativação indevida','Vício do produto','Vício do serviço','Cancelamento de contrato','Superendividamento',
];

const OBSERVACOES_PROPOSTA = `OBSERVAÇÕES E CONDIÇÕES (Estatuto da Advocacia — Lei 8.906/94 — e Código de Ética e Disciplina da OAB)

1. HONORÁRIOS: Os honorários ajustados remuneram exclusivamente a atuação descrita nesta proposta, não abrangendo recursos, incidentes ou demandas autônomas, que serão objeto de novo ajuste.

2. DESPESAS E CUSTAS: Custas judiciais, taxas, emolumentos, honorários periciais e demais despesas processuais correm por conta exclusiva do(a) CONTRATANTE, não estando incluídas nos honorários.

3. DESLOCAMENTO E DILIGÊNCIAS: Diligências e deslocamentos para fora da comarca/sede do escritório serão cobrados à parte, conforme tabela vigente.

4. COMPROMISSOS: O não comparecimento do(a) CONTRATANTE a audiências, perícias ou reuniões previamente agendadas, sem aviso prévio e sem justificativa por motivo de saúde devidamente comprovado, será considerado falta grave, podendo ensejar a rescisão do contrato.

5. ATRASO NO PAGAMENTO: O atraso no pagamento de qualquer parcela sujeitará o(a) CONTRATANTE a juros de mora de 1% (um por cento) ao mês e multa de 2% (dois por cento) sobre o valor em atraso.

6. SUSPENSÃO POR INADIMPLÊNCIA: A falta de pagamento por 2 (dois) meses consecutivos autoriza a suspensão imediata dos serviços advocatícios, sem prejuízo da cobrança dos valores devidos e da eventual rescisão contratual.

7. RESCISÃO: A rescisão observará o Estatuto da Advocacia e o Código de Ética da OAB, sendo devidos os honorários proporcionais aos serviços já prestados.

8. HONORÁRIOS SUCUMBENCIAIS: Os honorários de sucumbência, quando houver, pertencem exclusivamente ao(à) advogado(a) (art. 23 da Lei 8.906/94).`;

// Padrão específico pra Pensão Alimentícia — troca automática quando o tipo
// de causa é esse (ver listener em propostaForm). Cada cláusula fica num
// bloco só (sem linha em branco no meio) porque o visualizador público
// (proposta.html/clausesFromText) separa os cartões por linha em branco —
// com quebra no meio, os itens a/b/c da cláusula 1 viravam cartões soltos
// sem título.
const OBSERVACOES_PENSAO = `OBSERVAÇÕES E CONDIÇÕES (Estatuto da Advocacia — Lei 8.906/94 — e Código de Ética e Disciplina da OAB)

1. DESPESAS E CUSTAS: Custas judiciais, taxas, emolumentos, honorários periciais e demais despesas processuais necessárias ao andamento da demanda correrão por conta exclusiva do(a) CONTRATANTE, não estando incluídas nos honorários advocatícios, salvo se expressamente previsto em sentido contrário nesta proposta.

2. DESLOCAMENTOS E DILIGÊNCIAS: Diligências, deslocamentos e despesas necessárias para atuação fora da comarca ou da sede do escritório poderão ser cobrados separadamente, mediante prévia comunicação ao(à) CONTRATANTE, conforme os critérios e valores aplicáveis pelo escritório.

3. COMPROMISSOS E COMPARECIMENTOS: O não comparecimento do(a) CONTRATANTE a audiências, perícias, reuniões ou outros compromissos previamente agendados, sem comunicação prévia e sem justificativa válida, poderá ensejar a adoção das medidas contratuais cabíveis, inclusive a rescisão do contrato, observada a legislação aplicável e as normas da OAB.

4. ATRASO NO PAGAMENTO: O atraso no pagamento de qualquer parcela sujeitará o(a) CONTRATANTE à incidência de multa de 2% (dois por cento) sobre o valor em atraso, acrescida de juros de mora de 1% (um por cento) ao mês, calculados proporcionalmente ao período de atraso.

5. SUSPENSÃO POR INADIMPLÊNCIA: A inadimplência por 2 (dois) meses consecutivos poderá autorizar a suspensão dos serviços advocatícios, observadas as limitações legais e éticas aplicáveis à atuação profissional, sem prejuízo da cobrança dos valores devidos e das demais medidas cabíveis.

6. RESCISÃO CONTRATUAL: A rescisão contratual observará o Estatuto da Advocacia, o Código de Ética e Disciplina da OAB e as demais normas aplicáveis, sendo devidos os honorários proporcionais ao trabalho efetivamente realizado, sem prejuízo de outros valores eventualmente previstos contratualmente.

7. HONORÁRIOS DE SUCUMBÊNCIA: Os honorários de sucumbência eventualmente fixados judicialmente pertencem exclusivamente ao(à) advogado(a), nos termos do art. 23 da Lei nº 8.906/94, não se confundindo com os honorários contratuais estabelecidos nesta proposta.

8. CIÊNCIA E ACEITE: Ao aceitar esta proposta, o(a) CONTRATANTE declara ter lido e compreendido as condições relativas aos honorários, à forma de cálculo dos honorários de êxito, às despesas processuais e às demais condições aqui estabelecidas.`;

const HON_MODS = [
  { k: 'entrada', label: 'Entrada (R$)', kind: 'money' },
  { k: 'fixo', label: 'Honorário fixo (R$)', kind: 'money', extra: 'parcelas', extraLabel: 'parcelas' },
  { k: 'exito', label: 'Êxito (% sobre o proveito)', kind: 'pct' },
  { k: 'sucumbencia', label: 'Sucumbência (pertence ao advogado)', kind: 'flag' },
  { k: 'ad_exitum', label: 'Ad exitum / quota litis (% — só em caso de êxito)', kind: 'pct' },
  { k: 'consulta', label: 'Consulta (R$)', kind: 'money' },
  { k: 'mensal', label: 'Mensal / advocacia de partido (R$)', kind: 'money' },
  { k: 'diligencia', label: 'Diligência / atos isolados (R$)', kind: 'money', extra: 'diligencia_desc', extraLabel: 'descrição' },
  { k: 'arbitrado', label: 'Arbitrado judicialmente', kind: 'flag' },
];
const HON_PRESETS = [
  ['Fixo + Êxito', ['fixo', 'exito']],
  ['Fixo + Sucumbência', ['fixo', 'sucumbencia']],
  ['Fixo + Êxito + Sucumbência', ['fixo', 'exito', 'sucumbencia']],
  ['Só Êxito', ['ad_exitum']],
  ['Mensal + Extraordinários', ['mensal']],
  ['Consulta + Causa', ['consulta', 'fixo']],
];

async function propostaForm(onSave, lead = null, existing = null) {
  const sec = (t) => `<div class="prop-sec">${t}</div>`;
  const honRows = HON_MODS.map((m) => `
    <label class="hon-mod"><input type="checkbox" data-hon="${m.k}"> <span>${m.label}</span></label>
    <div class="hon-val" data-hon-val="${m.k}">
      ${m.kind !== 'flag' ? `<input type="number" step="0.01" data-hon-input="${m.k}" placeholder="${m.kind === 'pct' ? '%' : 'R$ 0,00'}">` : '<small style="color:var(--text-muted)">previsto no contrato</small>'}
      ${m.extra ? `<input type="text" data-hon-extra="${m.extra}" placeholder="${m.extraLabel}">` : ''}
    </div>`).join('');

  const form = el(`<form class="form-grid prop-form">
    ${sec('Cliente / Contato')}
    <div class="prop-base">
      <label>Já é cliente? Buscar na base <small style="color:var(--text-muted)">— nome, CPF, telefone ou nº do processo</small>
        <input type="search" id="prop-base-q" autocomplete="off" placeholder="Ex.: Maria, 123.456, 0001234…"></label>
      <div id="prop-base-res" class="prop-base-res" role="listbox" hidden></div>
      <div id="prop-base-dica" class="prop-base-dica" hidden></div>
      <div id="prop-base-card" class="prop-base-card" hidden></div>
      <input type="hidden" name="client_id" value="">
    </div>
    ${field('Nome completo *', 'contact_name', { value: existing?.contact_name || lead?.name || '' })}
    <div class="form-row">${field('CPF', 'cpf', { value: existing?.cpf || lead?.cpf_cnpj || '' })}${field('Telefone / WhatsApp', 'phone', { value: existing?.phone || lead?.phone || '' })}</div>
    ${field('E-mail', 'email', { type: 'email', value: existing?.email || lead?.email || '' })}
    ${lead && (lead.profession || lead.marital_status || lead.street) ? `<div style="font-size:12.5px;background:var(--surface-2,#f4f1ea);border-radius:8px;padding:8px 12px;color:var(--text-soft)">
      <strong style="color:var(--navy)">Dados recebidos do lead (pelo WhatsApp/ficha):</strong>
      ${[lead.marital_status ? MARITAL_PT[lead.marital_status] || lead.marital_status : '', lead.profession].filter(Boolean).map(esc).join(' · ')}
      ${(lead.street || lead.city) ? `<br>${esc([lead.street, lead.number, lead.neighborhood, lead.city, lead.state].filter(Boolean).join(', '))}${lead.cep ? ' · CEP ' + esc(lead.cep) : ''}` : ''}
    </div>` : ''}
    ${field('Em parceria com (opcional)', 'partner_lawyers', { value: existing?.partner_lawyers || '', placeholder: 'Ex.: Dra. Ana Paula Ribeiro, OAB/ES 12.345' })}

    ${sec('Causa')}
    <div class="form-row">${field('Área de atuação', 'legal_area', { value: existing?.legal_area || lead?.legal_area || 'outro', options: AREAS })}
      <label>Tipo de causa<input name="tipo_causa" value="${esc(existing?.tipo_causa || '')}" list="tipos-causa-dl" placeholder="Comece a digitar…" autocomplete="off"><datalist id="tipos-causa-dl">${TIPOS_CAUSA.map((t) => `<option value="${t}">`).join('')}</datalist></label></div>
    <label>Introdução do caso <small style="color:var(--text-muted)">— abre a proposta e vai para o contrato</small>
      <textarea name="description" rows="5">${esc(existing?.description || lead?.case_summary || '')}</textarea></label>
    <button type="button" class="btn-sm" id="gerar-intro" style="align-self:flex-start;margin-top:-6px">Gerar introdução a partir do resumo</button>

    ${sec('Dependentes')}
    <p class="sub" style="margin-top:-6px">Informe os dependentes (importante em BPC/LOAS e Família — guarda/pensão).</p>
    <div id="dep-list"></div>
    <button type="button" class="btn-sm" id="add-dep" style="align-self:flex-start">+ Dependente</button>

    ${sec('Honorários')}
    <label class="hon-mod" style="border:1px solid var(--gold);border-radius:10px;padding:10px 12px;background:rgba(193,154,78,.07)"><input type="checkbox" id="hon-apenas-exito"> <span><strong>${svgIcon('briefcase')} Apenas êxito</strong> — sem valor fixo nem entrada (ex.: 30% sobre o proveito)</span></label>
    <div id="hon-exito-only" style="display:none">
      ${field('Percentual de êxito (%) *', 'exito_only_pct', { type: 'number' })}
      <p class="sub" style="margin-top:-6px">A proposta e o contrato constarão como <strong>honorários exclusivamente de êxito</strong>, sem cobrança inicial.</p>
    </div>
    <div id="hon-fixo">
      ${field('Honorário total (R$)', 'valor_total', { type: 'number' })}
      <div class="form-row">${field('Entrada (R$)', 'entrada_valor', { type: 'number' })}${field('Data da entrada', 'entrada_data', { type: 'date' })}</div>
      <div class="form-row">${field('Qtd. de parcelas (restante)', 'parcelas_qtd', { type: 'number', value: 1 })}${field('1º vencimento das parcelas', 'parcelas_primeiro_venc', { type: 'date' })}</div>
      <div id="parc-preview" class="parc-preview"></div>
    </div>

    <label>Cálculos (contabilidade) <small style="color:var(--text-muted)">— percentual sobre o valor dos proventos; aparece discriminado na proposta e no contrato</small>
      <select name="taxa_calculos_pct">${['', 1, 2, 3, 4, 5].map((p) => `<option value="${p}">${p ? p + '% sobre o valor dos proventos' : 'Não cobrar'}</option>`).join('')}</select></label>

    ${sec('Outras modalidades (opcional)')}
    <div class="hon-presets">${HON_PRESETS.map((p, i) => `<button type="button" class="btn-sm" data-preset="${i}">${p[0]}</button>`).join('')}</div>
    <div class="hon-grid">${honRows}</div>

    ${sec('Meios de pagamento aceitos')}
    <p class="sub" style="margin-top:-6px">O que for marcado aparece na proposta e na cláusula de pagamento do contrato.</p>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:6px 14px">
      ${[['pix','Pix'],['cartao','Cartão de crédito'],['boleto','Boleto bancário'],['transferencia','Transferência (TED)'],['dinheiro','Dinheiro'],['desconto_exito','Desconto do êxito/RPV ao final'],['link_pagamento','Link de pagamento']]
        .map(([v, t]) => `<label style="display:flex;gap:8px;align-items:center;font-size:13.5px;cursor:pointer"><input type="checkbox" data-meio="${v}" style="width:auto"> ${t}</label>`).join('')}
    </div>
    <div id="meio-cartao-extra" style="display:none;max-width:220px">${field('Cartão em até (x)', 'cartao_parcelas', { type: 'number', value: 12 })}</div>

    <div id="asaas-gateway-section" style="display:none">
      ${sec('Cobrança automática (opcional)')}
      <p class="sub" style="margin-top:-6px">Além do Pix (grátis, como já funciona hoje), você pode gerar boleto ou cobrança de cartão automática via Asaas — o cliente escolhe uma forma abaixo.</p>
      ${field('Cobrar via', 'payment_gateway_method', { value: existing?.payment_gateway_method || 'pix', options: [
        { v: 'pix', t: 'Pix (grátis, manual — como hoje)' },
        { v: 'asaas_boleto', t: 'Boleto bancário' },
        { v: 'asaas_cartao_avista', t: 'Cartão de crédito (cobrança avulsa por parcela)' },
        { v: 'asaas_cartao_recorrente', t: 'Cartão de crédito (assinatura — cobra sozinho todo mês)' },
      ] })}
      <div id="asaas-consent-box" style="display:none">
        <label style="display:flex;gap:8px;align-items:flex-start;font-size:12.5px;cursor:pointer">
          <input type="checkbox" name="payment_consent" style="width:auto;margin-top:2px">
          <span>Autorizo o envio dos dados deste cliente (nome, CPF, e-mail) ao Asaas, processador de pagamento, para emissão de boleto/cobrança de cartão.</span>
        </label>
      </div>
    </div>

    ${sec('Validade & Observações')}
    ${field('Validade da proposta', 'validade', { type: 'date', value: existing?.validade || '' })}
    ${field('Observações e cláusulas (OAB)', 'observacoes', { type: 'textarea', value: existing?.observacoes || OBSERVACOES_PROPOSTA })}

    <button type="submit" class="btn-primary">${existing ? 'Salvar alterações' : 'Criar proposta'}</button>
  </form>`);

  // Cliente da base (26/11/2026): quem já tem processo conosco e quer entrar com
  // outra ação. Busca tolerante (nome, CPF, telefone, nº do processo); ao escolher,
  // preenche os contatos vazios, vincula a ficha e mostra os processos que já tem.
  const baseQ = form.querySelector('#prop-base-q');
  const baseRes = form.querySelector('#prop-base-res');
  const baseDica = form.querySelector('#prop-base-dica');
  const baseCard = form.querySelector('#prop-base-card');
  const clientIdInp = form.querySelector('[name=client_id]');
  const buscarBase = async (termo) => {
    try { return await api(`/api/clients/busca-360?q=${encodeURIComponent(termo)}`); } catch { return []; }
  };
  const linhaAchado = (c) => `${esc(c.name)} <small>${esc([c.cpf_cnpj, c.phone].filter(Boolean).join(' · '))}${c.motivo ? ` · achado por ${esc(c.motivo)}` : ''}</small>`;
  const desvincular = () => { clientIdInp.value = ''; baseCard.hidden = true; baseCard.innerHTML = ''; };
  const vincular = async (id, preencher = true) => {
    baseRes.hidden = true; baseDica.hidden = true;
    let r;
    try { r = await api(`/api/clients/${id}/resumo-proposta`); } catch (err) { toast(err.message, 'error'); return; }
    clientIdInp.value = String(r.id);
    if (preencher) {
      const por = (nome, v) => { const i = form.querySelector(`[name=${nome}]`); if (i && v && !i.value.trim()) i.value = v; };
      const nomeInp = form.querySelector('[name=contact_name]');
      if (r.name) nomeInp.value = r.name;
      por('cpf', r.cpf_cnpj); por('phone', r.phone); por('email', r.email);
    }
    const procs = r.processos || [];
    baseCard.innerHTML = `<div class="prop-base-topo"><strong>✓ Cliente da base: ${esc(r.name)}</strong>
        <button type="button" class="btn-sm" data-desvincular>Desvincular</button></div>
      ${procs.length
        ? `<small>Já tem ${procs.length} ${plural(procs.length, 'processo(s)', { semNumero: true })} conosco. Esta proposta é para uma ação nova, na mesma ficha:</small>
           <ul>${procs.slice(0, 6).map((p) => `<li>${esc(p.titulo)}${p.numero ? ` · <code>${esc(p.numero)}</code>` : ''}${p.situacao ? ` <span class="badge">${esc(p.situacao)}</span>` : ''}</li>`).join('')}</ul>
           ${procs.length > 6 ? `<small>e mais ${procs.length - 6}.</small>` : ''}`
        : '<small>Ficha cadastrada, ainda sem processo conosco.</small>'}`;
    baseCard.querySelector('[data-desvincular]').onclick = desvincular;
    baseCard.hidden = false;
  };
  let tBusca;
  baseQ.addEventListener('input', () => {
    clearTimeout(tBusca);
    const termo = baseQ.value.trim();
    if (termo.length < 2) { baseRes.hidden = true; return; }
    tBusca = setTimeout(async () => {
      const achados = await buscarBase(termo);
      if (baseQ.value.trim() !== termo) return;
      baseRes.innerHTML = achados.length
        ? achados.map((c) => `<button type="button" role="option" data-cli="${c.id}">${linhaAchado(c)}</button>`).join('')
        : '<div class="prop-base-vazio">Ninguém na base com esse dado. Preencha abaixo como cliente novo.</div>';
      baseRes.querySelectorAll('[data-cli]').forEach((b) => b.onclick = () => { baseQ.value = ''; vincular(b.dataset.cli); });
      baseRes.hidden = false;
    }, 300);
  });
  // Aviso automático: digitou nome ou CPF de quem já é cliente → oferece usar a ficha.
  let tDica;
  const conferirDica = () => {
    clearTimeout(tDica);
    if (clientIdInp.value) { baseDica.hidden = true; return; }
    const nome = form.querySelector('[name=contact_name]').value.trim();
    const cpf = form.querySelector('[name=cpf]').value.replace(/\D/g, '');
    const termo = cpf.length >= 11 ? cpf : nome;
    if (termo.length < 4) { baseDica.hidden = true; return; }
    tDica = setTimeout(async () => {
      const achados = (await buscarBase(termo)).slice(0, 3);
      if (clientIdInp.value || !achados.length) { baseDica.hidden = true; return; }
      baseDica.innerHTML = `<strong>Parece que já é cliente:</strong>${achados.map((c) =>
        `<div class="prop-base-dica-l"><span>${linhaAchado(c)}</span><button type="button" class="btn-sm btn-gold" data-cli="${c.id}">Usar esta ficha</button></div>`).join('')}`;
      baseDica.querySelectorAll('[data-cli]').forEach((b) => b.onclick = () => vincular(b.dataset.cli));
      baseDica.hidden = false;
    }, 500);
  };
  form.querySelector('[name=contact_name]').addEventListener('input', conferirDica);
  form.querySelector('[name=cpf]').addEventListener('input', conferirDica);
  // Proposta já vinculada (edição) ou lead que já virou cliente: mostra a ficha sem sobrescrever o que está no formulário.
  const clienteInicial = existing?.client_id || lead?.client_id;
  if (clienteInicial) vincular(clienteInicial, false);
  else if (lead && (lead.cpf_cnpj || lead.name)) conferirDica();

  // Troca o padrão de "Observações e cláusulas" pro modelo de Pensão
  // Alimentícia quando esse é o tipo de causa — só se o campo ainda estiver
  // com um dos textos padrão (não mexe se a usuária já personalizou).
  const tipoCausaInput = form.querySelector('[name=tipo_causa]');
  const obsTextarea = form.querySelector('[name=observacoes]');
  tipoCausaInput.addEventListener('input', () => {
    const atual = obsTextarea.value;
    const ehPadrao = atual === OBSERVACOES_PROPOSTA || atual === OBSERVACOES_PENSAO || !atual.trim();
    if (!ehPadrao) return;
    obsTextarea.value = /pens[aã]o/i.test(tipoCausaInput.value) ? OBSERVACOES_PENSAO : OBSERVACOES_PROPOSTA;
  });

  // Introdução do caso — rascunho profissional a partir do que já foi preenchido
  form.querySelector('#gerar-intro').onclick = () => {
    const nome = (form.querySelector('[name=contact_name]').value || '').trim().split(' ')[0];
    const tipo = (form.querySelector('[name=tipo_causa]').value || '').trim();
    const areaSel = form.querySelector('[name=legal_area]');
    const areaTxt = areaSel.options[areaSel.selectedIndex]?.text || '';
    const resumo = (lead?.case_summary || existing?.description || form.querySelector('[name=description]').value || '').trim();
    const partes = [
      `Prezado(a) ${nome || 'cliente'},`,
      `Após a análise do seu relato${tipo ? ` sobre ${tipo.toLowerCase()}` : ''}${areaTxt && areaTxt !== 'Outro' ? ` na área ${areaTxt.toLowerCase()}` : ''}, apresentamos a presente proposta de atuação.`,
      resumo ? `Em resumo: ${resumo}` : '',
      `Nosso trabalho compreende a análise completa da documentação, a elaboração das medidas cabíveis e o acompanhamento do caso até a sua conclusão, com você informado(a) em cada etapa.`,
    ].filter(Boolean);
    form.querySelector('[name=description]').value = partes.join('\n\n');
    toast('Introdução gerada — revise e ajuste como quiser');
  };

  // Cobrança via Asaas: só mostra se a integração estiver configurada, e só
  // exige consentimento quando a forma escolhida não é Pix.
  api('/api/financial/asaas-config').then((cfg) => {
    if (!cfg.configured) return;
    form.querySelector('#asaas-gateway-section').style.display = '';
    const sel = form.querySelector('[name=payment_gateway_method]');
    const consentBox = form.querySelector('#asaas-consent-box');
    const syncConsent = () => { consentBox.style.display = sel.value === 'pix' ? 'none' : ''; };
    sel.onchange = syncConsent;
    syncConsent();
  }).catch(() => {});

  // Meios de pagamento — cartão revela o nº de parcelas
  const syncMeios = () => {
    const cartao = form.querySelector('[data-meio="cartao"]');
    form.querySelector('#meio-cartao-extra').style.display = cartao.checked ? 'block' : 'none';
  };
  form.querySelectorAll('[data-meio]').forEach((cb) => cb.onchange = syncMeios);
  if (existing?.honorarios) {
    try {
      const h0 = typeof existing.honorarios === 'string' ? JSON.parse(existing.honorarios) : existing.honorarios;
      (h0.meios || []).forEach((m) => { const cb = form.querySelector(`[data-meio="${m}"]`); if (cb) cb.checked = true; });
      if (h0.taxa_calculos_pct) form.querySelector('[name=taxa_calculos_pct]').value = String(h0.taxa_calculos_pct);
      if (h0.meios_detalhe?.cartao_parcelas) form.querySelector('[name=cartao_parcelas]').value = h0.meios_detalhe.cartao_parcelas;
    } catch {}
  }
  syncMeios();

  // Dependentes (repeater)
  const depList = form.querySelector('#dep-list');
  const addDep = (nome = '', cpf = '') => {
    const row = el(`<div class="dep-row" style="display:flex;gap:8px;margin-bottom:6px">
      <input placeholder="Nome completo" value="${nome}" data-dep-nome style="flex:2">
      <input placeholder="CPF" value="${cpf}" data-dep-cpf style="flex:1">
      <button type="button" class="btn-sm" data-dep-x>×</button></div>`);
    row.querySelector('[data-dep-x]').onclick = () => row.remove();
    depList.appendChild(row);
  };
  // Pre-fill dependentes se existentes
  if (existing?.dependentes && Array.isArray(existing.dependentes)) {
    existing.dependentes.forEach((d) => addDep(d.nome || '', d.cpf || ''));
  }
  form.querySelector('#add-dep').onclick = () => addDep();

  // Parcelamento — cálculo e prévia ao vivo
  const calcParcelas = () => {
    const total = Number(form.querySelector('[name=valor_total]').value) || 0;
    const entrada = Number(form.querySelector('[name=entrada_valor]').value) || 0;
    const qtd = Math.max(1, parseInt(form.querySelector('[name=parcelas_qtd]').value) || 1);
    const venc = form.querySelector('[name=parcelas_primeiro_venc]').value;
    const restante = Math.max(0, total - entrada);
    const base = Math.floor((restante / qtd) * 100) / 100;
    const ultima = Math.round((restante - base * (qtd - 1)) * 100) / 100;
    const valorParcela = base;
    let datas = '';
    if (venc) {
      const d0 = new Date(venc + 'T00:00:00');
      const fmt = (dt) => dt.toLocaleDateString('pt-BR');
      const last = new Date(d0); last.setMonth(last.getMonth() + (qtd - 1));
      datas = qtd === 1 ? `vencimento em ${fmt(d0)}` : `1º em ${fmt(d0)} · último em ${fmt(last)} (mensais)`;
    }
    return { total, entrada, qtd, venc, restante, base, ultima, valorParcela, datas };
  };
  const renderPreview = () => {
    const p = calcParcelas();
    const box = form.querySelector('#parc-preview');
    if (!p.total) { box.innerHTML = ''; return; }
    const linhaUlt = p.qtd > 1 && p.ultima !== p.base ? ` (última de ${money(p.ultima)})` : '';
    box.innerHTML = `
      <div class="parc-line"><span>Entrada</span><strong>${money(p.entrada)}</strong></div>
      <div class="parc-line"><span>Restante a parcelar</span><strong>${money(p.restante)}</strong></div>
      <div class="parc-line"><span>Parcelas</span><strong>${p.qtd}× de ${money(p.base)}${linhaUlt}</strong></div>
      ${p.datas ? `<div class="parc-line"><span>Vencimentos</span><strong>${p.datas}</strong></div>` : ''}
      <div class="parc-line total"><span>Total</span><strong>${money(p.total)}</strong></div>`;
  };
  ['valor_total', 'entrada_valor', 'parcelas_qtd', 'parcelas_primeiro_venc'].forEach((n) => {
    const inp = form.querySelector(`[name=${n}]`); if (inp) inp.oninput = renderPreview;
  });
  renderPreview();

  // Honorários reveal + presets
  const syncHon = () => form.querySelectorAll('[data-hon]').forEach((cb) => {
    form.querySelector(`[data-hon-val="${cb.dataset.hon}"]`).classList.toggle('on', cb.checked);
  });
  form.querySelectorAll('[data-hon]').forEach((cb) => cb.onchange = syncHon);
  form.querySelectorAll('[data-preset]').forEach((b) => b.onclick = () => {
    const keys = HON_PRESETS[b.dataset.preset][1];
    form.querySelectorAll('[data-hon]').forEach((cb) => { cb.checked = keys.includes(cb.dataset.hon); });
    syncHon();
  });
  syncHon();

  // Modo "Apenas êxito": esconde o bloco de valor fixo/parcelas. Declarado ANTES
  // do pré-preenchimento — antes vinha depois, e abrir uma proposta "apenas
  // êxito" para editar travava ("Cannot access 'apenasEx' before initialization").
  const apenasEx = form.querySelector('#hon-apenas-exito');
  apenasEx.onchange = () => {
    form.querySelector('#hon-fixo').style.display = apenasEx.checked ? 'none' : '';
    form.querySelector('#hon-exito-only').style.display = apenasEx.checked ? 'block' : 'none';
  };

  // Pre-fill honorários se existentes
  if (existing?.honorarios) {
    const hon = typeof existing.honorarios === 'string' ? JSON.parse(existing.honorarios) : existing.honorarios;
    if (hon.apenas_exito && hon.values?.exito) {
      apenasEx.checked = true;
      form.querySelector('[name=exito_only_pct]').value = hon.values.exito;
      apenasEx.onchange();
    } else if (hon.parcelamento) {
      const p = hon.parcelamento;
      if (p.total) form.querySelector('[name=valor_total]').value = p.total;
      if (p.entrada) form.querySelector('[name=entrada_valor]').value = p.entrada;
      if (p.entrada_data) form.querySelector('[name=entrada_data]').value = p.entrada_data;
      if (p.parcelas) form.querySelector('[name=parcelas_qtd]').value = p.parcelas;
      if (p.primeiro_vencimento) form.querySelector('[name=parcelas_primeiro_venc]').value = p.primeiro_vencimento;
    }
    if (hon.modalidades && Array.isArray(hon.modalidades)) {
      hon.modalidades.forEach((mod) => {
        const cb = form.querySelector(`[data-hon="${mod}"]`);
        if (cb) {
          cb.checked = true;
          if (hon.values && hon.values[mod]) form.querySelector(`[data-hon-input="${mod}"]`).value = hon.values[mod];
        }
      });
    }
  }


  form.onsubmit = async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(form));
    if (fd.payment_gateway_method && fd.payment_gateway_method !== 'pix' && !fd.payment_consent) {
      toast('Marque o consentimento para usar boleto/cartão', 'error'); return;
    }
    const dependentes = [...depList.querySelectorAll('.dep-row')].map((r) => ({
      nome: r.querySelector('[data-dep-nome]').value.trim(), cpf: r.querySelector('[data-dep-cpf]').value.trim(),
    })).filter((d) => d.nome);
    const honorarios = { modalidades: [], values: {} };
    HON_MODS.forEach((m) => {
      const cb = form.querySelector(`[data-hon="${m.k}"]`);
      if (cb.checked) {
        honorarios.modalidades.push(m.k);
        const inp = form.querySelector(`[data-hon-input="${m.k}"]`);
        if (inp) honorarios.values[m.k] = inp.value;
        if (m.extra) honorarios.values[m.extra] = form.querySelector(`[data-hon-extra="${m.extra}"]`).value;
      }
    });
    // Meios de pagamento aceitos → proposta + cláusula do contrato
    honorarios.meios = [...form.querySelectorAll('[data-meio]:checked')].map((cb) => cb.dataset.meio);
    // Cálculos da contabilidade: 1 a 5% sobre os proventos (vazio = não cobra)
    if (Number(fd.taxa_calculos_pct) >= 1 && Number(fd.taxa_calculos_pct) <= 5) honorarios.taxa_calculos_pct = Number(fd.taxa_calculos_pct);
    if (honorarios.meios.includes('cartao')) {
      honorarios.meios_detalhe = { cartao_parcelas: Number(fd.cartao_parcelas) || 12 };
    }
    let valor;
    if (apenasEx.checked) {
      // Apenas êxito: sem valor fixo, sem entrada, sem parcelas.
      const pct = Number(fd.exito_only_pct) || 0;
      if (!pct) { toast('Informe o percentual de êxito', 'error'); return; }
      honorarios.modalidades = ['exito'];
      honorarios.values = { exito: pct };
      honorarios.parcelamento = { total: 0 };
      honorarios.apenas_exito = true;
      valor = 0;
    } else {
      const pc = calcParcelas();
      // Entrada e/ou parcelas preenchidas sem o "Honorário total" travam a conta
      // em zero (restante = total - entrada = 0 - entrada), gerando parcelas de
      // R$ 0,00 sem nenhum aviso — foi o que aconteceu na proposta do Huber.
      if (!pc.total && (pc.entrada > 0 || pc.qtd > 1)) {
        toast('Preencha o "Honorário total (R$)" — sem ele, a entrada/parcelas ficam com valor R$ 0,00', 'error');
        return;
      }
      honorarios.parcelamento = {
        total: pc.total, entrada: pc.entrada, entrada_data: fd.entrada_data || null,
        parcelas: pc.qtd, primeiro_vencimento: pc.venc || null,
        valor_parcela: pc.base, ultima_parcela: pc.ultima,
      };
      valor = pc.total || ((Number(honorarios.values.entrada) || 0) + (Number(honorarios.values.fixo) || 0));
    }
    const body = {
      contact_name: fd.contact_name, cpf: fd.cpf, phone: fd.phone, email: fd.email,
      partner_lawyers: String(fd.partner_lawyers || '').trim() || null,
      client_id: fd.client_id || (existing?.client_id ? null : undefined), lead_id: lead?.id,
      legal_area: fd.legal_area, tipo_causa: fd.tipo_causa, description: fd.description,
      validade: fd.validade || undefined, observacoes: fd.observacoes,
      dependentes, honorarios, valor,
      payment_gateway_method: fd.payment_gateway_method || undefined,
      payment_consent: fd.payment_consent ? true : undefined,
      title: `Proposta — ${fd.contact_name || fd.tipo_causa || 'cliente'}`,
    };
    if (body.client_id === undefined || (!existing && !body.client_id)) delete body.client_id;
    if (!existing && !body.client_id && !lead) {
      toast('Escolha o cliente na busca "Já é cliente?" acima. Cliente novo entra primeiro como lead.', 'error');
      baseQ.focus(); return;
    }
    try {
      if (existing) {
        await api(`/api/propostas/${existing.id}`, { method: 'PUT', body: JSON.stringify(body) });
        toast('Proposta atualizada');
      } else {
        await api('/api/propostas', { method: 'POST', body: JSON.stringify(body) });
        toast('Proposta criada');
      }
      closeModal(); onSave && onSave();
    } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Produção da Proposta', form);
}

async function propostaDetail(id, onSave) {
  const p = await api('/api/propostas/' + id);
  const parcelasHtml = (p.installments || []).length
    ? `<div style="margin-top:8px"><strong style="font-size:13px">Parcelas</strong>
       <div class="table-scroll"><table style="margin-top:6px"><tbody>${p.installments.map((i) =>
        `<tr><td>${i.numero}ª</td><td>${money(i.valor)}</td><td>${fmtDate(i.due_date)}</td><td>${badge(i.status)}</td><td>${i.invoice_url ? `<a href="${esc(i.invoice_url)}" target="_blank" rel="noopener" class="btn-sm">Link de pagamento</a>` : ''}</td></tr>`).join('')}</tbody></table></div></div>`
    : '';
  const isAceita = p.status === 'aceita';
  const form = el(`<div class="form-grid">
    <div><strong style="font-size:18px">${esc(p.title)}</strong><br>
      <small style="color:var(--text-muted)">${esc(p.client_name || '')} · ${money(p.valor)}</small></div>
    <div>Status atual: ${badge(p.status)}${p.aceito_em ? ' · <span class="badge ativo">aceita pelo cliente</span>' : ''}</div>
    <div class="prop-share">
      <strong style="font-size:13px">Link para enviar ao cliente</strong>
      <div class="form-row" style="margin-top:6px">
        <input id="prop-link" readonly value="" style="flex:1;font-size:12px">
        <button class="btn-sm" id="prop-copy" type="button">Copiar</button>
        <button class="btn-gold btn-sm" id="prop-wpp" type="button">WhatsApp</button>
        <button class="btn-sm" id="prop-email" type="button">E-mail</button>
        <button class="btn-sm" id="prop-pdf" type="button">Baixar PDF</button>
      </div>
    </div>
    ${parcelasHtml}
    ${isAceita ? '' : `
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn-sm" id="edit-prop">${svgIcon('edit')} Editar proposta</button>
        <button class="btn-sm" data-st="enviada">Marcar enviada</button>
        <button class="btn-sm" data-st="em_negociacao">Em negociação</button>
        <button class="btn-sm" data-st="recusada">Recusar</button>
        <button class="btn-sm" id="del-prop" style="color:var(--red,#c0392b);border-color:var(--red,#c0392b);margin-left:auto">${svgIcon('trash')} Excluir proposta</button>
      </div>
      <hr style="border:none;border-top:1px solid var(--border)">
      <strong style="font-size:13px">Aceitar e gerar parcelas</strong>
      <div class="form-row">
        ${field('Nº de parcelas', 'installments_count', { type: 'number', value: 1 })}
        ${field('1º vencimento', 'first_due_date', { type: 'date' })}
      </div>
      <button class="btn-primary" id="accept">Aceitar proposta</button>`}
  </div>`);

  // Link público para o cliente
  (async () => {
    try {
      const { token } = await api(`/api/propostas/${id}/share`, { method: 'POST', body: '{}' });
      const link = `${location.origin}/proposta.html?t=${token}`;
      const input = form.querySelector('#prop-link');
      input.value = link;
      form.querySelector('#prop-copy').onclick = async () => {
        try { await navigator.clipboard.writeText(link); toast('Link copiado'); }
        catch { input.select(); document.execCommand('copy'); toast('Link copiado'); }
      };
      form.querySelector('#prop-wpp').onclick = () => {
        const msg = `Olá${p.contact_name ? ', ' + p.contact_name.split(' ')[0] : ''}! Segue a sua proposta de honorários: ${link}`;
        const phone = (p.phone || '').replace(/\D/g, '');
        const wa = phone ? `https://wa.me/55${phone}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`;
        window.open(wa, '_blank');
      };
      form.querySelector('#prop-pdf').onclick = () => window.open(link + '&pdf=1', '_blank');
      form.querySelector('#prop-email').onclick = async () => {
        let to = (p.email || '').trim();
        if (!to) to = (await uiPrompt('E-mail do cliente para enviar a proposta:') || '').trim();
        if (!to) return;
        try { const r = await api(`/api/propostas/${id}/send-email`, { method: 'POST', body: JSON.stringify({ email: to }) });
          toast('Proposta enviada para ' + r.to); }
        catch (e) { toast(e.message === 'Envio de e-mail ainda não configurado no servidor (SMTP).' ? 'E-mail ainda não configurado (Configurações do servidor)' : e.message, 'error'); }
      };
    } catch { const inp = form.querySelector('#prop-link'); if (inp) inp.value = 'erro ao gerar link'; }
  })();

  form.querySelectorAll('[data-st]').forEach((b) => b.onclick = async () => {
    try { await api(`/api/propostas/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status: b.dataset.st }) });
      closeModal(); toast('Status atualizado'); onSave(); } catch (e) { toast(e.message, 'error'); }
  });
  const acceptBtn = form.querySelector('#accept');
  if (acceptBtn) acceptBtn.onclick = async () => {
    const count = form.querySelector('[name=installments_count]').value;
    const due = form.querySelector('[name=first_due_date]').value;
    try { await api(`/api/propostas/${id}/accept`, { method: 'POST', body: JSON.stringify({ installments_count: count, first_due_date: due }) });
      closeModal(); toast('Proposta aceita — parcelas geradas'); onSave(); } catch (e) { toast(e.message, 'error'); }
  };
  const editPropBtn = form.querySelector('#edit-prop');
  if (editPropBtn) editPropBtn.onclick = () => { closeModal(); propostaForm(onSave, null, p); };
  const delPropBtn = form.querySelector('#del-prop');
  if (delPropBtn) delPropBtn.onclick = async () => {
    if (!confirm(`Excluir a proposta "${p.title}"?\n\nEla some da lista e o link enviado ao cliente deixa de funcionar. Não dá para desfazer.`)) return;
    try { await api('/api/propostas/' + id, { method: 'DELETE' }); closeModal(); toast('Proposta excluída'); onSave && onSave(); }
    catch (e) { toast(e.message, 'error'); }
  };
  openModal('Proposta', form);
}

const PHASES = [['inicial','Inicial'],['instrucao','Instrução'],['sentenca','Sentença'],['recurso','Recurso'],['execucao','Execução'],['encerrado','Encerrado']].map(([v,t])=>({v,t}));

async function caseForm(onSave) {
  const clients = await api('/api/clients?limit=2000');
  const form = el(`<form class="form-grid">
    ${field('Cliente *', 'client_id', { options: clients.data.map((c) => ({ v: c.id, t: c.name })) })}
    ${field('Título *', 'title')}
    ${field('Número do processo', 'case_number')}
    <div class="form-row">${field('Área', 'legal_area', { options: AREAS })}${field('Fase', 'phase', { options: PHASES })}</div>
    ${moneyField('Valor da causa (R$)', 'valor_causa', '')}
    <p class="sub" style="margin-top:-6px">O que está em aberto na demanda — não é o que a advogada vai receber (isso são os honorários, à parte).</p>
    ${field('Descrição', 'description', { type: 'textarea' })}
    <button type="submit" class="btn-primary">Criar processo</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    body.valor_causa = parseMoneyBR(body.valor_causa);
    try {
      await api('/api/cases', { method: 'POST', body: JSON.stringify(body) });
      closeModal(); toast('Processo criado'); onSave();
    } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Novo processo', form);
}

const FICHA_STAGE = { em_analise: 'Em análise', separacao_documentos: 'Separação de documentos', criacao_inicial: 'Criação inicial', revisao_inicial: 'Revisão inicial', aguardando_protocolo: 'Aguardando protocolo', protocolado: 'Protocolado', concluido: 'Concluído', recusado: 'Recusado' };

function buildFichaHtml(f) {
  const c = f.case || {}, cl = f.client || {};
  let labels = []; try { labels = Array.isArray(c.production_labels) ? c.production_labels : (c.production_labels ? JSON.parse(c.production_labels) : []); } catch {}
  const KIND = { observacao: 'Observação', pendencia: 'Pendência', atualizacao: 'Atualização' };
  const row = (k, v) => v ? `<div><strong>${k}:</strong> ${esc(v)}</div>` : '';
  const sec = (t, body) => `<h3 style="margin:16px 0 6px;color:var(--navy);border-bottom:1px solid var(--border);padding-bottom:3px">${t}</h3>${body}`;
  const slaTxt = c.production_started_at && !['protocolado', 'concluido'].includes(c.production_stage) ? ` · SLA ${Math.max(0, Math.floor((Date.now() - new Date(c.production_started_at)) / 86400000))}/10d` : '';
  const notes = (f.notes || []).map((n) => `<div style="padding:4px 0;border-bottom:1px solid var(--border-soft)"><span style="font-size:10px;background:#eef2f8;padding:1px 6px;border-radius:8px">${KIND[n.kind] || n.kind}${n.resolved ? ' ✓' : ''}</span> ${esc(n.text)}<br><small style="color:var(--text-muted)">${esc(n.author_name || '')} · ${fmtDate(n.created_at)}</small></div>`).join('') || '<small style="color:var(--text-muted)">—</small>';
  const movs = (f.movements || []).map((m) => `<div style="padding:4px 0"><small style="color:var(--text-muted)">${fmtDate(m.movement_date || m.created_at)}</small> ${esc(m.description)}</div>`).join('') || '<small style="color:var(--text-muted)">—</small>';
  const praz = (f.deadlines || []).map((d) => `<div>${fmtDate(d.deadline_date)} — ${esc(d.description)} <span style="color:var(--text-muted)">(${esc(d.status)})</span></div>`).join('') || '<small style="color:var(--text-muted)">—</small>';
  const docs = (f.documents || []).map((d) => `<div>${esc(d.name)} <small style="color:var(--text-muted)">(${esc(d.folder || d.type || '')} · ${esc(d.status || '')})</small></div>`).join('') || '<small style="color:var(--text-muted)">—</small>';
  const parc = (f.installments || []).map((p) => `<div>${p.numero}ª — ${money(p.valor)} · venc. ${fmtDate(p.due_date)} · ${esc(p.status)}</div>`).join('');
  const rec = (f.receitas || []).map((r) => `<div>${esc(r.description)} — ${money(r.valor)} · ${esc(r.status)}</div>`).join('');
  const fin = (parc + rec) || '<small style="color:var(--text-muted)">—</small>';
  return `
    ${sec('Qualificação (cabeçalho da peça)', `<div style="white-space:pre-wrap;font-size:13px">${esc(f.header && f.header.qualificacao || '—')}</div>`)}
    ${sec('Cliente', row('Nome', cl.name) + row('CPF/CNPJ', cl.cpf_cnpj) + row('E-mail', cl.email) + (cl.phone ? `<div><strong>Telefone:</strong> ${esc(telefoneFormatado(cl.phone))} ${waBtn(cl.phone, 'WhatsApp')}</div>` : '') + row('Endereço', cl.address))}
    ${sec('Processo', row('Título', c.title) + (c.case_number ? `<div><strong>Número:</strong> ${procNumHtml(c.case_number)}</div>` : '') + row('Área', c.legal_area && rotulo(c.legal_area)) + row('Fase', c.phase && rotulo(c.phase)) + row('Etapa de produção', FICHA_STAGE[c.production_stage] || '—') + slaTxt + row('Responsável', c.assignee_name) + row('Parceiro', c.partner_name) + (labels.length ? `<div><strong>Etiquetas:</strong> ${labels.map(esc).join(', ')}</div>` : ''))}
    ${f.case_summary ? sec('Resumo do caso', `<div style="white-space:pre-wrap;font-size:13px">${esc(f.case_summary)}</div>`) : ''}
    ${sec('Histórico de produção', notes)}
    ${sec('Andamentos processuais', movs)}
    ${sec('Prazos', praz)}
    ${sec('Documentos', docs)}
    ${sec('Financeiro', fin)}`;
}

async function fichaCompleta(id) {
  const f = await api(`/api/cases/${id}/ficha`).catch(() => null);
  if (!f) { toast('Não foi possível carregar a ficha', 'error'); return; }
  const html = buildFichaHtml(f);
  const wrap = el(`<div>
    <div style="display:flex;gap:6px;margin-bottom:8px">
      <button class="btn-sm" id="ficha-print" type="button">${svgIcon('printer')}Imprimir / PDF</button>
      <button class="btn-sm" id="ficha-copy" type="button">Copiar</button>
    </div>
    <div id="ficha-body" style="max-height:65vh;overflow:auto">${html}</div>
  </div>`);
  wrap.querySelector('#ficha-print').onclick = () => printBranded(
    `Ficha do Processo — ${f.case && f.case.title || ''}`,
    `${f.client && f.client.name || ''} · ${f.case && f.case.case_number || 'Sem número'}`, html);
  wrap.querySelector('#ficha-copy').onclick = () => {
    try { navigator.clipboard.writeText(wrap.querySelector('#ficha-body').innerText); toast('Ficha copiada'); } catch { toast('Copie manualmente', 'error'); }
  };
  openModal('Ficha completa do processo', wrap);
}

function buildClientFichaHtml(f) {
  const c = f.client || {};
  const sec = (t, body) => `<h3 style="margin:16px 0 6px;color:var(--navy);border-bottom:1px solid var(--border);padding-bottom:3px">${t}</h3>${body}`;
  const row = (k, v) => v ? `<div><strong>${k}:</strong> ${esc(v)}</div>` : '';
  const fin = f.financeiro || {};
  const areaChip = (a) => a ? `<span style="font-size:11px;font-weight:700;background:var(--gold-soft,#efe3c8);color:var(--navy);padding:2px 9px;border-radius:10px;white-space:nowrap">${esc(AREA_LABELS[a] || a)}</span>` : '';
  const cases = (f.cases || []).map((x) => `<div style="padding:7px 0;border-bottom:1px solid var(--border-soft)">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
        <span>Nº do processo: ${procNumHtml(x.case_number)}</span>
        ${areaChip(x.legal_area)}
      </div>
      <div style="margin-top:2px"><strong>${esc(x.title || 'Processo')}</strong> <small style="color:var(--text-muted)">${x.production_stage ? (FICHA_STAGE[x.production_stage] || x.production_stage) + ' · ' : ''}${esc(x.status)}</small></div>
    </div>`).join('') || '<small style="color:var(--text-muted)">—</small>';
  const parc = (f.installments || []).filter((p) => p.status !== 'pago').map((p) => `<div>${p.numero}ª — ${money(p.valor)} · venc. ${fmtDate(p.due_date)} · ${esc(p.status)}</div>`).join('') || '<small style="color:var(--text-muted)">nenhuma em aberto</small>';
  const docs = (f.documents || []).map((d) => `<div>${esc(d.name)} <small style="color:var(--text-muted)">(${esc(d.folder || d.type || '')})</small></div>`).join('') || '<small style="color:var(--text-muted)">—</small>';
  const tl = (f.timeline || []).map((t) => `<div style="padding:3px 0"><small style="color:var(--text-muted)">${fmtDate(t.created_at)}</small> ${esc(t.description)}</div>`).join('') || '<small style="color:var(--text-muted)">—</small>';
  return `
    ${sec('Qualificação (cabeçalho da peça)', `<div style="white-space:pre-wrap;font-size:13px">${esc(f.header && f.header.qualificacao || '—')}</div>`)}
    ${sec('Cadastro', row('Nome', c.name) + row('Tipo', c.tipo) + row('CPF/CNPJ', c.cpf_cnpj) + row('E-mail', c.email) + (c.phone ? `<div><strong>Telefone:</strong> ${esc(telefoneFormatado(c.phone))} ${waBtn(c.phone, 'WhatsApp')}</div>` : '') + row('Endereço', c.address) + row('Status', c.status) + (areaChipsHtml(c.areas) ? `<div style="margin-top:3px"><strong>Áreas:</strong> ${areaChipsHtml(c.areas)}</div>` : '') + (c.notes ? `<div style="margin-top:3px"><strong>Obs.:</strong> ${esc(c.notes)}</div>` : ''))}
    ${f.case_summary ? sec('Resumo (do lead)', `<div style="white-space:pre-wrap;font-size:13px">${esc(f.case_summary)}</div>`) : ''}
    ${sec('Processos', cases)}
    ${sec('Financeiro', `<div>A receber: <strong>${money(fin.a_receber)}</strong> · Recebido: <strong>${money(fin.pago)}</strong></div><div style="margin-top:4px">${parc}</div>`)}
    ${sec('Documentos', docs)}
    ${sec('Linha do tempo', tl)}`;
}

// Ações da ficha do cliente (public/visaoCliente.js). reabrir() volta à ficha atualizada.
const acoesDaFicha = {
  editar: (c, reabrir, onSave) => { closeModal(); clientForm(c.id, () => { if (onSave) onSave(); reabrir(); }); },
  portal: (c) => { closeModal(); portalMensagensEquipe(c.id, c.name || 'Cliente'); },
  documento: (c, reabrir) => {
    const inp = el('<input type="file" accept="image/*,application/pdf">');
    inp.onchange = async () => {
      const arquivo = inp.files[0]; if (!arquivo) return;
      const base64 = await new Promise((ok, err) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = err; r.readAsDataURL(arquivo); });
      try {
        await api('/api/documents', { method: 'POST', body: JSON.stringify({ client_id: c.id, name: arquivo.name, folder: 'documentos_pessoais', file_base64: base64, mime: arquivo.type }) });
        toast('Documento enviado'); reabrir();
      } catch (e) { toast(e.message, 'error'); }
    };
    inp.click();
  },
  imprimir: async (c) => {
    try { const f = await api(`/api/clients/${c.id}/ficha`); printBranded(`Ficha do Cliente — ${c.name}`, `${c.tipo || ''}${c.cpf_cnpj ? ' · ' + c.cpf_cnpj : ''}`, buildClientFichaHtml(f)); }
    catch (e) { toast(e.message, 'error'); }
  },
  lgpd: async (c) => {
    try {
      const res = await fetch(`/api/clients/${c.id}/exportar-lgpd`, { headers: { Authorization: `Bearer ${TOKEN}` } });
      if (!res.ok) throw new Error('Não foi possível gerar o arquivo');
      const url = URL.createObjectURL(await res.blob()), a = el(`<a href="${url}" download="dados-${esc(c.name || 'cliente')}.json"></a>`);
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url); toast('Arquivo baixado');
    } catch (e) { toast(e.message, 'error'); }
  },
};

/** Ficha do cliente: abre a visão completa. O papel comercial, que não vê financeiro, usa a ficha simples. */
async function fichaCliente(id, onSave) {
  if (typeof visaoCliente === 'function' && USER?.role !== 'comercial') return visaoCliente(id, onSave);
  return fichaClienteSimples(id, onSave);
}
async function fichaClienteSimples(id, onSave) {
  const f = await api(`/api/clients/${id}/ficha`).catch(() => null);
  if (!f) { toast('Não foi possível carregar a ficha', 'error'); return; }
  const html = buildClientFichaHtml(f);
  const wrap = el(`<div>
    <div style="display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap">
      <button class="btn-gold btn-sm" id="fc-edit" type="button">${svgIcon('edit')}Editar cadastro</button>
      <button class="btn-sm" id="fc-print" type="button">${svgIcon('printer')}Imprimir / PDF</button>
      <button class="btn-sm" id="fc-copy" type="button">Copiar</button>
      <button class="btn-sm" id="fc-export-lgpd" type="button" title="Baixa um arquivo com tudo que o escritório guarda sobre este cliente — direito de portabilidade, LGPD art. 18">${svgIcon('download')}Baixar dados (LGPD)</button>
      <button class="btn-sm" id="fc-upload-doc" type="button">${svgIcon('paperclip')}Enviar documento</button>
      <input type="file" id="fc-upload-doc-input" style="display:none" accept="image/*,application/pdf">
      <button class="btn-sm" id="fc-portal-msgs" type="button">${svgIcon('chat')}Mensagens do portal</button>
    </div>
    <div id="fc-body" style="max-height:65vh;overflow:auto">${html}</div>
  </div>`);
  wrap.querySelector('#fc-edit').onclick = () => { closeModal(); clientForm(id, onSave); };
  wrap.querySelector('#fc-portal-msgs').onclick = () => { closeModal(); portalMensagensEquipe(id, f.client?.name || f.name || 'Cliente'); };
  // Ideia 9 da auditoria do módulo Clientes (23/09/2026): upload direto na
  // ficha, sem precisar ir até a tela genérica de Documentos — reaproveita o
  // mesmo POST /api/documents (base64) já usado lá, guarda em
  // "documentos_pessoais" (RG/CPF digitalizado etc.) e recarrega a ficha pra
  // mostrar o arquivo novo na lista.
  wrap.querySelector('#fc-upload-doc').onclick = () => wrap.querySelector('#fc-upload-doc-input').click();
  wrap.querySelector('#fc-upload-doc-input').onchange = async (e) => {
    const arquivo = e.target.files[0];
    if (!arquivo) return;
    const base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(arquivo);
    });
    try {
      await api('/api/documents', { method: 'POST', body: JSON.stringify({
        client_id: id, name: arquivo.name, folder: 'documentos_pessoais', file_base64: base64, mime: arquivo.type,
      }) });
      toast('Documento enviado');
      closeModal(); fichaCliente(id, onSave);
    } catch (err) { toast(err.message, 'error'); }
  };
  wrap.querySelector('#fc-print').onclick = () => printBranded(
    `Ficha do Cliente — ${f.client && f.client.name || ''}`,
    `${f.client && f.client.tipo || ''}${f.client && f.client.cpf_cnpj ? ' · ' + f.client.cpf_cnpj : ''}`, html);
  wrap.querySelector('#fc-copy').onclick = () => { try { navigator.clipboard.writeText(wrap.querySelector('#fc-body').innerText); toast('Ficha copiada'); } catch { toast('Copie manualmente', 'error'); } };
  wrap.querySelector('#fc-export-lgpd').onclick = async () => {
    try {
      const res = await fetch(`/api/clients/${id}/exportar-lgpd`, { headers: { Authorization: `Bearer ${TOKEN}` } });
      if (!res.ok) throw new Error('Não foi possível gerar o arquivo');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `dados-${(f.client?.name || 'cliente')}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
      toast('Arquivo baixado');
    } catch (e) { toast(e.message, 'error'); }
  };
  openModal('Ficha do cliente', wrap);
}

// Conteúdo da "gaveta" expansível de um caso de parceria (usa a ficha consolidada).
function parcDrawerHtml(f, partnerName) {
  const c = f.case || {};
  const STAGE_PT = { em_analise: 'Em análise', separacao_documentos: 'Separação de docs', criacao_inicial: 'Criação inicial', revisao_inicial: 'Revisão inicial', aguardando_protocolo: 'Aguardando protocolo', protocolado: 'Protocolado', concluido: 'Concluído', recusado: 'Recusado' };
  const insts = (f.installments || []).map((i) => `<div class="mini-row"><span>${i.numero ? i.numero + 'ª' : 'Parcela'} · venc. ${fmtDate(i.due_date)}</span><span><strong>${money(i.valor)}</strong> ${badge(i.status)}</span></div>`).join('');
  const recs = (f.receitas || []).map((r) => `<div class="mini-row"><span>${esc(r.description || r.tipo || '—')}</span><span><strong>${money(r.valor)}</strong> ${badge(r.status)}</span></div>`).join('');
  const fin = (insts + recs) || '<small style="color:var(--text-muted)">Sem lançamentos</small>';
  const movs = (f.movements || []).slice(0, 20).map((m) => `<div style="padding:7px 0;border-bottom:1px solid var(--border-soft)"><small style="color:var(--text-muted)">${fmtDate(m.movement_date || m.created_at)}</small><div style="font-size:13px">${esc(m.description)}</div></div>`).join('') || '<small style="color:var(--text-muted)">Sem movimentações</small>';
  const prazos = (f.deadlines || []).map((d) => `<div class="mini-row"><span>${esc(d.description || '')}</span><span>${fmtDate(d.deadline_date)} ${badge(d.status)}</span></div>`).join('') || '<small style="color:var(--text-muted)">Sem prazos</small>';
  return `
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
      <span class="badge" style="background:var(--gold-soft,#efe3c8);color:var(--navy)">Parceria com ${esc(partnerName)}</span>
      <span class="badge">${STAGE_PT[c.production_stage] || c.production_stage || '—'}</span>
      ${c.case_number ? `<span class="badge protocolado" style="background:#e3f0e6;color:var(--green)">nº ${esc(c.case_number)}</span>` : ''}
    </div>
    ${f.header && f.header.qualificacao ? `<div style="font-size:12.5px;background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:8px;margin-bottom:10px"><strong style="color:var(--navy)">Ficha do cliente:</strong> ${esc(f.header.qualificacao)}</div>` : ''}
    ${f.case_summary ? `<div class="client-msg" style="margin-bottom:10px">${esc(f.case_summary)}</div>` : ''}
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px">
      <div><strong style="font-size:12px;color:var(--navy)">Financeiro do processo</strong><div style="margin-top:6px">${fin}</div></div>
      <div><strong style="font-size:12px;color:var(--navy)">Prazos</strong><div style="margin-top:6px">${prazos}</div></div>
    </div>
    <div style="margin-top:12px"><strong style="font-size:12px;color:var(--navy)">Movimentações</strong><div style="max-height:220px;overflow:auto;margin-top:6px">${movs}</div></div>
    <div style="margin-top:12px"><button class="btn-gold btn-sm" type="button" data-openfull="${c.id}">Abrir ficha completa</button></div>`;
}
function bindParcDrawer(drawer, id, onSave) {
  const b = drawer.querySelector('[data-openfull]');
  if (b) b.onclick = () => caseDetail(id, onSave);
}

async function caseDetail(id, onSave) {
  const c = await api('/api/cases/' + id);
  const movs = (c.movements || []).map((m) =>
    `<div style="padding:10px 0;border-bottom:1px solid var(--border)">
      <small style="color:var(--text-muted)">${fmtDate(m.movement_date || m.created_at)}</small>
      <div>${esc(m.description)}</div></div>`).join('') || '<p class="empty">Sem movimentações</p>';
  const PROD_STAGES = [['em_analise','Em análise'],['separacao_documentos','Separação de documentos'],['criacao_inicial','Criação inicial'],['revisao_inicial','Revisão inicial'],['aguardando_protocolo','Aguardando protocolo'],['protocolado','Protocolado'],['concluido','Concluído']];
  let prodHtml = '';
  if (c.production_stage === 'recusado') {
    prodHtml = `<hr style="border:none;border-top:1px solid var(--border)">
      <div style="border:1px solid var(--red,#c0392b);background:#fdeceb;border-radius:var(--radius);padding:14px 16px">
        <strong style="color:var(--red,#c0392b)">Caso recusado${c.rejected_at ? ' · ' + fmtDate(c.rejected_at) : ''}</strong>
        <div style="margin-top:8px;font-size:13px"><strong>Motivo:</strong> ${esc(c.rejection_reason || '—')}</div>
        ${c.rejection_notes ? `<div style="margin-top:4px;font-size:13px"><strong>Obs.:</strong> ${esc(c.rejection_notes)}</div>` : ''}
        <button class="btn-sm" id="revert-rejection" style="margin-top:10px">Reverter recusa</button>
      </div>`;
  } else if (c.production_stage) {
    const idx = PROD_STAGES.findIndex(([v]) => v === c.production_stage);
    const steps = PROD_STAGES.map(([v,t],i) => {
      const state = i < idx ? 'done' : i === idx ? 'cur' : 'todo';
      return `<div class="prod-step ${state}"><span class="dot">${i < idx ? '✓' : i + 1}</span><span class="lbl">${t}</span></div>`;
    }).join('<span class="prod-step-sep">›</span>');
    const next = PROD_STAGES[idx+1];
    prodHtml = `<hr style="border:none;border-top:1px solid var(--border)">
      <div style="display:flex;justify-content:space-between;align-items:center"><strong style="font-size:13px;color:var(--navy-deep)">Esteira de produção</strong><small style="color:var(--text-muted)">Etapa ${idx + 1} de ${PROD_STAGES.length}</small></div>
      <div class="prod-stepper">${steps}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
        ${next ? `<button class="btn-gold btn-advance" id="adv-stage" data-next="${next[0]}">Avançar para “${next[1]}” →</button>` : '<div style="text-align:center;padding:10px;color:var(--green);font-weight:600;flex:1">✓ Esteira concluída</div>'}
        <button class="btn-sm" id="reject-case" style="color:var(--red,#c0392b);border-color:var(--red,#c0392b)">Recusar caso</button>
      </div>`;
  }
  const form = el(`<div class="form-grid">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
      <div style="min-width:0">
        <strong style="font-size:20px;color:var(--navy-deep);line-height:1.25;display:block">${esc(c.title)}</strong>
        <small style="color:var(--text-muted)">${esc(c.client_name || '')} · ${esc(c.case_number || 'Sem número')}</small>
        <div style="margin-top:9px;display:flex;gap:6px;flex-wrap:wrap;align-items:center">${badge(c.legal_area)} ${badge(c.phase)} ${badge(c.status)} ${c.production_stage ? badge(c.production_stage) : ''} ${c.partner_name ? `<span class="badge" style="background:var(--gold-soft,#efe3c8);color:var(--navy)">Parceria com ${esc(c.partner_name)}</span>` : ''}
          <span style="font-size:12.5px;color:var(--text-muted)">Valor da causa: <strong id="vc-display" style="color:var(--navy-deep)">${Number(c.valor_causa) ? money(c.valor_causa) : '—'}</strong> <button type="button" id="vc-edit" class="btn-sm" style="padding:1px 7px;font-size:11px">editar</button></span>
          <span style="font-size:12.5px;color:var(--text-muted)">Prescrição: <strong style="color:${c.prescricao_data ? 'var(--red)' : 'var(--navy-deep)'}">${c.prescricao_data ? fmtDate(c.prescricao_data) : '—'}</strong> <button type="button" id="presc-edit" class="btn-sm" style="padding:1px 7px;font-size:11px">${c.prescricao_data ? 'editar' : 'informar'}</button></span>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px;flex:0 0 auto">
        ${c.production_stage ? '<button class="btn-primary btn-sm" id="mesa-btn" type="button" style="white-space:nowrap">Abrir a mesa do caso</button>' : ''}
        <button class="btn-gold btn-sm" id="ficha-btn" type="button" style="white-space:nowrap">${svgIcon('clipboard')} Ficha completa</button>
      </div>
    </div>
    <div id="case-partes"></div>
    ${prodHtml}
    ${c.production_stage ? '<div id="case-checklist"></div><div id="prod-panel"><div class="spinner"></div></div>' : ''}
    <hr style="border:none;border-top:1px solid var(--border)">
    <div style="display:flex;gap:6px;flex-wrap:wrap">
      <select id="case-phase">${PHASES.map((p)=>`<option value="${p.v}" ${p.v===c.phase?'selected':''}>${p.t}</option>`).join('')}</select>
      <button class="btn-sm" id="upd-phase">Atualizar fase</button>
      <button class="btn-sm" id="gerar-peca" type="button">${svgIcon('ia', 'ic-xs')} Gerar peça</button>
      <button class="btn-sm" id="briefing-aud" type="button" title="Resumo para a audiência: fatos, pedidos, provas, perguntas, riscos e pendências">${svgIcon('ia', 'ic-xs')} Briefing da audiência</button>
    </div>
    <hr style="border:none;border-top:1px solid var(--border)">
    <strong style="font-size:13px">Equipe do processo</strong>
    <div id="collab-area"></div>
    <hr style="border:none;border-top:1px solid var(--border)">
    <strong style="font-size:13px">Movimentações</strong>
    <div style="max-height:200px;overflow-y:auto">${movs}</div>
    <textarea id="mov-desc" rows="2" placeholder="Nova movimentação processual…"></textarea>
    <button class="btn-primary" id="add-mov">Registrar movimentação</button>
  </div>`);

  // Equipe / colaboradores
  const loadCollabs = async () => {
    const collabs = await api(`/api/cases/${id}/collaborators`);
    const area = form.querySelector('#collab-area');
    const list = collabs.map((cc) => `<div class="mini-row" style="padding:6px 0">
      <span>${esc(cc.name)} <small>(${cc.user_role}${cc.commission_percent ? ' · ' + cc.commission_percent + '%' : ''})</small></span>
      ${USER.role === 'admin' ? `<button class="btn-sm" data-rmcol="${cc.user_id}">remover</button>` : ''}</div>`).join('') || '<small style="color:var(--text-muted)">Ninguém atribuído</small>';
    let assign = '';
    if (USER.role === 'admin') {
      const users = await api('/api/users');
      const assignable = users.filter((u) => ['estagiario','parceiro','advogado'].includes(u.role) && u.active);
      assign = `<div style="display:flex;gap:6px;margin-top:8px">
        <select id="collab-user">${assignable.map((u) => `<option value="${u.id}">${esc(u.name)} (${u.role})</option>`).join('')}</select>
        <button class="btn-sm" id="add-collab">Atribuir</button></div>`;
    }
    area.innerHTML = list + assign;
    area.querySelectorAll('[data-rmcol]').forEach((b) => b.onclick = async () => {
      await api(`/api/cases/${id}/collaborators/${b.dataset.rmcol}`, { method: 'DELETE' }); loadCollabs();
    });
    const addBtn = area.querySelector('#add-collab');
    if (addBtn) addBtn.onclick = async () => {
      const uid = area.querySelector('#collab-user').value;
      try { await api(`/api/cases/${id}/collaborators`, { method: 'POST', body: JSON.stringify({ user_id: uid }) });
        toast('Atribuído'); loadCollabs(); } catch (e) { toast(e.message, 'error'); }
    };
  };
  loadCollabs();

  // Gerar peça por tipo, com os dados do caso (usa modelos do escritório se houver)
  const pecaBtn = form.querySelector('#gerar-peca');
  if (pecaBtn) pecaBtn.onclick = async () => {
    const tpls = await api('/api/ai/templates').catch(() => []);
    if (!tpls.length) { toast('Nenhum tipo de peça disponível', 'error'); return; }
    const pf = el(`<form class="form-grid">
      ${field('Tipo de peça', 'type', { options: tpls.map((t) => ({ v: t.value || t.type, t: t.label })) })}
      <p class="sub">A IA usa os dados do caso, do cliente e — se existir — o SEU modelo desse tipo de peça. A minuta fica em IA Jurídica e pode ser salva nos Documentos.</p>
      <button type="submit" class="btn-primary">Gerar minuta</button>
    </form>`);
    pf.onsubmit = async (ev) => {
      ev.preventDefault();
      const tipo = pf.querySelector('[name=type]').value;
      const btn = pf.querySelector('button[type=submit]');
      btn.disabled = true; btn.textContent = 'Gerando…';
      try {
        const r = await api('/api/ai/generate', { method: 'POST', body: JSON.stringify({ type: tipo, client_id: c.client_id, case_id: id }) });
        closeModal();
        if (r.auto && r.result) toast('✓ Minuta gerada — confira em IA Jurídica');
        else toast('Prompt preparado em IA Jurídica (IA automática indisponível)', 'error');
        location.hash = '#ia';
      } catch (e) { toast(e.message, 'error'); btn.disabled = false; btn.textContent = 'Gerar minuta'; }
    };
    openModal('Gerar peça deste caso', pf);
  };

  // Checklist de documentos por tipo de ação (tudo verde = pode iniciar a petição)
  const ckBox = form.querySelector('#case-checklist');
  if (ckBox) {
    const renderChecklist = (ck) => {
      if (!ck || !ck.itens.length) return;
      const completo = ck.completos === ck.total;
      ckBox.innerHTML = `
        <div style="border:1px solid ${completo ? 'var(--green)' : 'var(--border)'};border-radius:var(--radius);padding:14px 16px;margin-top:6px">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
            <strong style="font-size:13px;color:var(--navy-deep)">Checklist — ${esc(ck.titulo)}</strong>
            <span class="badge" style="${completo ? 'background:#e3f0e6;color:var(--green)' : ''}">${ck.completos}/${ck.total} ${completo ? '· pronto para a petição ✓' : ''}</span>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:4px 16px;margin-top:10px">
            ${ck.itens.map((i, idx) => `<div style="font-size:12.5px;display:flex;gap:7px;align-items:baseline;cursor:pointer;user-select:none" class="ck-item" data-idx="${idx}" data-label="${esc(i.label)}" data-done="${i.done}" title="${i.doc ? 'Documento detectado: ' + i.doc : (i.manual ? 'Marcado manualmente' : 'Clique para marcar como recebido')}">
              <span style="color:${i.done ? 'var(--green)' : 'var(--text-muted)'};min-width:12px">${i.done ? (i.manual ? '☑' : '✓') : '□'}</span>
              <span style="${i.done ? (i.manual ? 'color:var(--navy)' : '') : 'color:var(--text-soft)'}">${esc(i.label)}</span></div>`).join('')}
          </div>
          <div style="margin-top:8px;font-size:11px;color:var(--text-muted)">Clique para marcar os documentos que já estão com você</div>
        </div>`;
      ckBox.querySelectorAll('.ck-item').forEach((el) => {
        el.onclick = async () => {
          const label = el.dataset.label;
          const done = el.dataset.done === 'true';
          if (el.dataset.doc) return; // detectado automaticamente — não altera
          try {
            await api(`/api/cases/${id}/checklist`, { method: 'PATCH', body: JSON.stringify({ label, checked: !done }) });
            const updated = await api(`/api/cases/${id}/checklist`);
            renderChecklist(updated);
          } catch {}
        };
      });
    };
    api(`/api/cases/${id}/checklist`).then(renderChecklist).catch(() => {});
  }

  const advBtn = form.querySelector('#adv-stage');
  if (advBtn) advBtn.onclick = async () => {
    const next = advBtn.dataset.next;
    const body = { stage: next };
    if (next === 'protocolado') {
      const num = await uiPrompt('Número do processo/protocolo (obrigatório para protocolar):');
      if (!num || !num.trim()) { toast('Número do processo é obrigatório', 'error'); return; }
      body.case_number = num.trim();
      const vc = await uiPrompt('Valor da causa (R$) — não definitivo, apenas registro do protocolado (deixe vazio para pular):');
      if (vc && vc.trim()) body.valor_causa = vc.trim();
    }
    try {
      const r = await api(`/api/cases/${id}/production-stage`, { method: 'PATCH', body: JSON.stringify(body) });
      closeModal(); toast('Etapa avançada'); onSave();
      if (r.credentials) showClientCredentials(r.credentials, r.case_number);
    } catch (e) { toast(e.message, 'error'); }
  };

  const rejectBtn = form.querySelector('#reject-case');
  if (rejectBtn) rejectBtn.onclick = () => {
    const rf = el(`<form class="form-grid">
      <p style="font-size:13px;color:var(--text-muted)">O caso vai para a coluna <strong>Recusado</strong> e fica travado — só volta usando "Reverter recusa".</p>
      <label>Motivo da recusa *<textarea name="reason" rows="3" required placeholder="Por que este caso está sendo recusado?"></textarea></label>
      <label>Observações (opcional)<textarea name="notes" rows="3" placeholder="Detalhes adicionais…"></textarea></label>
      <button type="submit" class="btn-primary" style="background:var(--red,#c0392b);border-color:var(--red,#c0392b)">Recusar caso</button>
    </form>`);
    rf.onsubmit = async (e) => {
      e.preventDefault();
      const reason = rf.querySelector('[name=reason]').value.trim();
      const notes = rf.querySelector('[name=notes]').value.trim();
      if (!reason) { toast('Informe o motivo da recusa', 'error'); return; }
      const btn = rf.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Recusando…';
      try {
        await api(`/api/cases/${id}/reject`, { method: 'POST', body: JSON.stringify({ reason, notes }) });
        closeModal(); toast('Caso recusado'); onSave();
      } catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = 'Recusar caso'; }
    };
    openModal('Recusar caso', rf);
  };

  const revertBtn = form.querySelector('#revert-rejection');
  if (revertBtn) revertBtn.onclick = async () => {
    if (!await uiConfirm('Reverter a recusa? O caso volta para a etapa em que estava antes.')) return;
    try {
      await api(`/api/cases/${id}/reject/revert`, { method: 'POST', body: '{}' });
      toast('Recusa revertida'); closeModal(); onSave();
    } catch (err) { toast(err.message || 'Erro ao reverter a recusa', 'error'); }
  };

  form.querySelector('#upd-phase').onclick = async () => {
    try { await api('/api/cases/' + id, { method: 'PUT', body: JSON.stringify({ phase: form.querySelector('#case-phase').value }) });
      closeModal(); toast('Fase atualizada'); onSave(); } catch (e) { toast(e.message, 'error'); }
  };
  renderPartesCaso(form.querySelector('#case-partes'), c);
  // Briefing da audiência (o mesmo que chega sozinho no WhatsApp na véspera)
  const bAud = form.querySelector('#briefing-aud');
  if (bAud) bAud.onclick = async () => {
    bAud.disabled = true; const t0 = bAud.innerHTML; bAud.textContent = 'Lendo o processo… (até 1 min)';
    try {
      const b = await api(`/api/cases/${c.id}/briefing-audiencia`, { method: 'POST', body: '{}' });
      const box = el(`<div class="form-grid">
        <p class="sub">${b.audiencia ? `Audiência: <strong>${fmtDateTime(b.audiencia)}</strong> · ` : ''}Fontes: ${esc((b.fontes || []).join(', '))}${(b.foraDoEnvio || []).length ? ` · <span style="color:var(--red)">não lidos: ${esc(b.foraDoEnvio.join(', '))}</span>` : ''}</p>
        <pre style="white-space:pre-wrap;font-family:inherit;font-size:13.5px;line-height:1.55;background:var(--surface-2,#f6f3ec);padding:14px;border-radius:10px;max-height:60vh;overflow:auto">${esc(b.texto)}</pre>
        <div style="display:flex;gap:8px"><button type="button" class="btn-gold" id="brief-wpp">Enviar no WhatsApp</button><button type="button" class="btn-sm" id="brief-copiar">Copiar</button></div></div>`);
      box.querySelector('#brief-copiar').onclick = () => { navigator.clipboard.writeText(b.texto).then(() => toast('Briefing copiado')); };
      box.querySelector('#brief-wpp').onclick = async (e) => {
        e.target.disabled = true;
        try { await api(`/api/cases/${c.id}/briefing-audiencia`, { method: 'POST', body: JSON.stringify({ enviar: true }) }); toast('Briefing enviado no WhatsApp'); }
        catch (err) { toast(err.message, 'error'); e.target.disabled = false; }
      };
      openModal('Briefing da audiência', box);
    } catch (e) { toast(e.message, 'error'); }
    bAud.disabled = false; bAud.innerHTML = t0;
  };
  form.querySelector('#vc-edit').onclick = async () => {
    const atual = Number(c.valor_causa) || '';
    const novo = await uiPrompt('Valor da causa (R$) — o que está em aberto na demanda, não é o que você vai receber:', atual ? String(atual).replace('.', ',') : '');
    if (novo === null) return;
    try {
      await api('/api/cases/' + id, { method: 'PUT', body: JSON.stringify({ valor_causa: parseMoneyBR(novo) }) });
      toast('Valor da causa atualizado'); closeModal(); onSave();
    } catch (e) { toast(e.message, 'error'); }
  };
  form.querySelector('#presc-edit').onclick = () => {
    const d = (v) => (v ? String(v).slice(0, 10) : '');
    const pf = el(`<form class="form-grid">
      <p class="sub">O sistema avisa no sino a 90, 60, 30, 15 e 7 dias da data-limite. A sugestão por área é só ponto de partida — confira sempre o caso concreto.</p>
      ${field('Data do fato gerador (ex.: fim do contrato, dano)', 'prescricao_fato_gerador', { type: 'date', value: d(c.prescricao_fato_gerador) })}
      <button type="button" class="btn-sm" id="presc-sugerir">Sugerir data-limite pela área</button>
      <p class="sub" id="presc-base">${esc(c.prescricao_base || '')}</p>
      ${field('Data-limite prescricional', 'prescricao_data', { type: 'date', value: d(c.prescricao_data) })}
      <input type="hidden" name="prescricao_base" value="${esc(c.prescricao_base || '')}">
      <p class="sub">Depois de ajuizar, apague a data-limite para parar os avisos.</p>
      <button type="submit" class="btn-primary">Salvar</button>
    </form>`);
    pf.querySelector('#presc-sugerir').onclick = async () => {
      const fato = pf.prescricao_fato_gerador.value;
      if (!fato) { toast('Informe a data do fato gerador', 'error'); return; }
      const s = await api(`/api/cases/prescricao/sugestao?area=${encodeURIComponent(c.legal_area || '')}&fato=${fato}`).catch(() => null);
      if (!s) { toast('Sem regra automática para esta área — informe a data manualmente', 'error'); return; }
      pf.prescricao_data.value = s.data; pf.prescricao_base.value = s.base;
      pf.querySelector('#presc-base').textContent = s.base;
    };
    pf.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('/api/cases/' + id, { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(pf))) });
        toast('Prescrição salva'); closeModal(); onSave();
      } catch (err) { toast(err.message, 'error'); }
    };
    openModal('Prescrição do caso', pf);
  };
  form.querySelector('#add-mov').onclick = async () => {
    const desc = form.querySelector('#mov-desc').value;
    if (!desc.trim()) { toast('Escreva a movimentação', 'error'); return; }
    try { await api(`/api/cases/${id}/movements`, { method: 'POST', body: JSON.stringify({ description: desc }) });
      caseDetail(id, onSave); toast('Movimentação registrada'); } catch (e) { toast(e.message, 'error'); }
  };
  form.querySelector('#ficha-btn').onclick = () => fichaCompleta(id);
  const mesaBtn = form.querySelector('#mesa-btn');
  if (mesaBtn) mesaBtn.onclick = () => { closeModal(); mesaDoCaso(Number(id), onSave); };

  // Painel de Produção — resumo, cabeçalho, etiquetas, responsável, pendências, log
  if (c.production_stage) {
    const panel = form.querySelector('#prod-panel');
    const KINDS = { observacao: 'Observação', pendencia: 'Pendência', atualizacao: 'Atualização' };
    const loadProd = async () => {
      const p = await api(`/api/cases/${id}/production`).catch(() => null);
      if (!p || !panel) { if (panel) panel.innerHTML = ''; return; }
      let labels = []; try { labels = Array.isArray(p.production_labels) ? p.production_labels : (p.production_labels ? JSON.parse(p.production_labels) : []); } catch {}
      const pend = (p.notes || []).filter((n) => n.kind === 'pendencia' && !n.resolved);
      const log = (p.notes || []).filter((n) => !(n.kind === 'pendencia' && !n.resolved));
      let assignOpts = '';
      if (USER.role === 'admin' || USER.role === 'advogado') {
        const users = await api('/api/users').catch(() => []);
        const able = users.filter((u) => ['estagiario', 'parceiro', 'advogado'].includes(u.role) && u.active);
        assignOpts = `<option value="">— responsável —</option>` + able.map((u) => `<option value="${u.id}" ${u.id == p.production_assignee ? 'selected' : ''}>${esc(u.name)}</option>`).join('');
      }
      // Histórico unificado: jornada (lead → produção) + observações da produção, em ordem.
      const histItems = [
        ...(p.journey || []).map((j) => ({ when: j.created_at, who: j.actor_name, tag: 'Jornada', text: (j.title ? j.title + (j.description ? ': ' + j.description : '') : j.description) || j.event_type })),
        ...log.map((n) => ({ when: n.created_at, who: n.author_name, tag: KINDS[n.kind] || n.kind, text: n.text })),
      ].sort((a, b) => new Date(b.when) - new Date(a.when));
      const histHtml = histItems.length ? histItems.map((h) => `<div style="padding:6px 0;border-bottom:1px solid var(--border-soft)"><span style="font-size:10px;background:#eef2f8;padding:1px 6px;border-radius:8px">${esc(h.tag)}</span> <span style="font-size:13px">${esc(h.text)}</span><br><small style="color:var(--text-muted)">${esc(h.who || '')} · ${fmtDate(h.when)}</small></div>`).join('') : '<small style="color:var(--text-muted)">Sem registros</small>';
      // Documentos vinculados a este caso (petições, minutas, anexos…).
      const docs = (await api('/api/documents?client_id=' + (c.client_id || '')).catch(() => [])).filter((d) => d.case_id == id);
      // Camada de confiança (Fase 5): pending_count vem calculado pelo servidor
      // (contagem de "[colchetes]" no conteúdo — regra anti-invenção dos
      // prompts de redação) — dá pra ver de longe, sem abrir, o que a IA
      // deixou pendente antes da advogada revisar.
      const pendBadge = (d) => {
        if (!d.has_content) return '';
        const n = Number(d.pending_count) || 0;
        return n > 0
          ? `<span class="badge" style="background:var(--amber-soft,#f6ecd6);color:var(--amber,#9a6b12);margin-left:6px">${n} a conferir</span>`
          : `<span class="badge" style="background:var(--green-soft,#e3efe4);color:var(--green,#2f7a4f);margin-left:6px">sem pendências</span>`;
      };
      const docsHtml = docs.length ? docs.map((d) => `<div style="padding:6px 0;border-bottom:1px solid var(--border-soft);display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap"><span style="font-size:13px">${esc(d.name)}${pendBadge(d)}<br><small style="color:var(--text-muted)">${esc(d.type || 'documento')} · ${esc(d.status || '')} · ${fmtDate(d.created_at)}</small></span><span style="display:flex;gap:4px;flex-wrap:wrap"><button class="btn-sm" type="button" data-vis="${d.id}" data-on="${Number(d.visible_to_client) ? 1 : 0}" title="Mostrar/ocultar no portal do cliente" ${Number(d.visible_to_client) ? 'style="border-color:var(--green);color:var(--green)"' : ''}>${Number(d.visible_to_client) ? 'Visível ao cliente ✓' : 'Liberar p/ cliente'}</button><button class="btn-gold btn-sm" type="button" data-doc="${d.id}">Abrir</button></span></div>`).join('') : '<small style="color:var(--text-muted)">Nenhum documento vinculado a este caso ainda.</small>';
      panel.innerHTML = `
        <hr style="border:none;border-top:1px solid var(--border)">
        <strong style="font-size:13px;color:var(--navy)">Produção — acompanhamento</strong>
        ${p.case_summary ? `<div style="margin-top:6px"><small style="color:var(--text-muted)">Resumo do caso (do lead)</small><div style="font-size:13px;white-space:pre-wrap;background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:8px;margin-top:2px">${esc(p.case_summary)}</div><button class="btn-sm" id="copy-summary" type="button" style="margin-top:4px">Copiar resumo</button></div>` : ''}
        ${p.header && p.header.qualificacao ? `<div style="margin-top:6px"><small style="color:var(--text-muted)">Cabeçalho da peça (qualificação pronta)</small>
          <div style="font-size:12.5px;white-space:pre-wrap;background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:8px;margin-top:2px">${esc(p.header.qualificacao)}</div>
          <button class="btn-sm" id="copy-header" type="button" style="margin-top:4px">Copiar cabeçalho</button></div>` : ''}
        ${assignOpts ? `<div style="margin-top:8px;display:flex;gap:6px;align-items:center"><small>Responsável:</small><select id="prod-assignee">${assignOpts}</select></div>` : ''}
        <div style="margin-top:8px"><small style="color:var(--text-muted)">Etiquetas</small>
          <div id="prod-labels" style="display:flex;flex-wrap:wrap;gap:4px;margin:4px 0">${labels.map((l, i) => `<span style="font-size:11px;background:var(--gold-soft,#efe3c8);color:var(--navy);padding:2px 8px;border-radius:10px">${esc(l)} <a href="#" data-rmlab="${i}" style="color:var(--red);text-decoration:none">×</a></span>`).join('') || '<small style="color:var(--text-muted)">nenhuma</small>'}</div>
          <div style="display:flex;gap:6px"><input id="prod-newlabel" placeholder="nova etiqueta" style="flex:1"><button class="btn-sm" type="button" id="prod-addlabel">+ etiqueta</button></div></div>
        <div style="margin-top:10px"><small style="color:var(--text-muted)">Pendências (falta algo?)</small>
          <div id="prod-pend">${pend.length ? pend.map((n) => `<div class="mini-row" style="padding:5px 0"><span>${svgIcon('alert')} ${esc(n.text)}<br><small style="color:var(--text-muted)">${esc(n.author_name || '')} · ${fmtDate(n.created_at)}</small></span><button class="btn-sm" type="button" data-resolve="${n.id}">Resolver</button></div>`).join('') : '<small style="color:var(--green)">Sem pendências</small>'}</div>
          <div style="display:flex;gap:6px;margin-top:4px"><input id="prod-newpend" placeholder="o que falta…" style="flex:1"><button class="btn-sm" type="button" id="prod-addpend">+ pendência</button></div></div>
        <div style="margin-top:10px"><small style="color:var(--text-muted)">${svgIcon('note', 'ic-inline')}Observação do card (aparece na face do card no quadro)</small>
          <div style="display:flex;gap:6px;margin-top:4px"><textarea id="prod-obs" placeholder="ex.: cliente pediu urgência · aguardar laudo Dr. X" style="flex:1;min-height:46px;resize:vertical">${esc(p.production_obs || '')}</textarea><button class="btn-sm" type="button" id="prod-obs-save" style="align-self:flex-start">Salvar</button></div></div>
        <div style="margin-top:10px"><small style="color:var(--text-muted)">Pasta do Drive com os documentos deste caso — a IA lê, organiza e monta o checklist</small>
          <div style="display:flex;gap:6px;margin-top:4px;flex-wrap:wrap"><input id="prod-drive" placeholder="cole o link da pasta do Google Drive" value="${esc(p.drive_folder_url || '')}" style="flex:1;min-width:180px"><button class="btn-sm" type="button" id="prod-drive-save">Salvar</button>${p.partner_id ? `<button class="btn-sm" type="button" id="prod-reprocess-drive" title="Baixar anexos do e-mail da parceria e criar pasta no Drive">${svgIcon('download')} Baixar do e-mail</button>` : ''}<button class="btn-gold btn-sm" type="button" id="prod-analyze">${svgIcon('ia')}Analisar documentos</button></div>
          <div id="prod-analysis" style="margin-top:8px"></div></div>
        <div style="margin-top:10px"><small style="color:var(--text-muted)">Recado ao cliente (aparece no portal, em linguagem simples)</small>
          <div style="display:flex;gap:6px;margin-top:4px"><input id="prod-climsg" placeholder="ex.: Seu processo foi protocolado; agora aguardamos a resposta do INSS" value="${esc(p.client_message || '')}" style="flex:1"><button class="btn-sm" type="button" id="prod-climsg-save">Salvar</button></div></div>
        <div style="margin-top:10px"><div style="display:flex;justify-content:space-between;align-items:center"><small style="color:var(--text-muted)">${svgIcon('file', 'ic-inline')}Documentos do caso (peças, minutas, anexos)</small><button class="btn-sm btn-gold" type="button" id="prod-gen-peticao">${svgIcon('refresh')} Gerar nova versão da petição (IA)</button></div>
          <div id="prod-docs">${docsHtml}</div></div>
        <div style="margin-top:10px"><small style="color:var(--text-muted)">Histórico e atualizações do caso (do lead à produção)</small>
          <div style="max-height:240px;overflow:auto">${histHtml}</div>
          <div style="display:flex;gap:6px;margin-top:6px"><input id="prod-note" placeholder="acrescentar atualização ao caso…" style="flex:1"><button class="btn-primary btn-sm" type="button" id="prod-addnote">Adicionar</button></div></div>`;

      const saveLabels = async (arr) => { try { await api(`/api/cases/${id}/production-meta`, { method: 'PATCH', body: JSON.stringify({ labels: arr }) }); loadProd(); } catch (e) { toast(e.message, 'error'); } };
      const cp = panel.querySelector('#copy-header');
      if (cp) cp.onclick = () => { try { navigator.clipboard.writeText(p.header.qualificacao); toast('Cabeçalho copiado'); } catch { toast('Copie manualmente', 'error'); } };
      const cs = panel.querySelector('#copy-summary');
      if (cs) cs.onclick = () => { try { navigator.clipboard.writeText(p.case_summary || ''); toast('Resumo copiado'); } catch { toast('Copie manualmente', 'error'); } };
      const asg = panel.querySelector('#prod-assignee');
      if (asg) asg.onchange = async () => { try { await api(`/api/cases/${id}/production-meta`, { method: 'PATCH', body: JSON.stringify({ assignee: asg.value || null }) }); toast('Responsável atualizado'); } catch (e) { toast(e.message, 'error'); } };
      panel.querySelector('#prod-addlabel').onclick = () => { const v = panel.querySelector('#prod-newlabel').value.trim(); if (v) saveLabels([...labels, v]); };
      panel.querySelectorAll('[data-rmlab]').forEach((a) => a.onclick = (e) => { e.preventDefault(); saveLabels(labels.filter((_, i) => i != a.dataset.rmlab)); });
      panel.querySelector('#prod-addpend').onclick = async () => { const v = panel.querySelector('#prod-newpend').value.trim(); if (!v) return; try { await api(`/api/cases/${id}/production-notes`, { method: 'POST', body: JSON.stringify({ kind: 'pendencia', text: v }) }); loadProd(); } catch (e) { toast(e.message, 'error'); } };
      panel.querySelectorAll('[data-resolve]').forEach((b) => b.onclick = async () => { try { await api(`/api/cases/production-notes/${b.dataset.resolve}/resolve`, { method: 'PATCH', body: '{}' }); loadProd(); } catch (e) { toast(e.message, 'error'); } });
      panel.querySelector('#prod-addnote').onclick = async () => { const v = panel.querySelector('#prod-note').value.trim(); if (!v) return; try { await api(`/api/cases/${id}/contexto`, { method: 'POST', body: JSON.stringify({ text: v }) }); toast('Atualização adicionada'); loadProd(); } catch (e) { toast(e.message, 'error'); } };
      const dsave = panel.querySelector('#prod-drive-save');
      if (dsave) dsave.onclick = async () => { try { await api(`/api/cases/${id}/production-meta`, { method: 'PATCH', body: JSON.stringify({ drive_folder_url: panel.querySelector('#prod-drive').value.trim() }) }); toast('Pasta do Drive salva — será lida ao gerar a petição'); } catch (e) { toast(e.message, 'error'); } };
      const obsSave = panel.querySelector('#prod-obs-save');
      if (obsSave) obsSave.onclick = async () => { try { await api(`/api/cases/${id}/production-meta`, { method: 'PATCH', body: JSON.stringify({ production_obs: panel.querySelector('#prod-obs').value }) }); toast('Observação salva — aparece na face do card'); } catch (e) { toast(e.message, 'error'); } };
      const cmsave = panel.querySelector('#prod-climsg-save');
      if (cmsave) cmsave.onclick = async () => { try { await api(`/api/cases/${id}/production-meta`, { method: 'PATCH', body: JSON.stringify({ client_message: panel.querySelector('#prod-climsg').value.trim() }) }); toast('Recado salvo — visível no portal do cliente'); } catch (e) { toast(e.message, 'error'); } };
      panel.querySelectorAll('[data-vis]').forEach((b) => b.onclick = async () => {
        const on = b.dataset.on !== '1';
        try { await api(`/api/documents/${b.dataset.vis}`, { method: 'PUT', body: JSON.stringify({ visible_to_client: on }) }); toast(on ? 'Documento liberado no portal do cliente' : 'Documento oculto do portal'); loadProd(); }
        catch (e) { toast(e.message, 'error'); }
      });
      const dreprocess = panel.querySelector('#prod-reprocess-drive');
      if (dreprocess) dreprocess.onclick = async () => {
        dreprocess.disabled = true; dreprocess.textContent = 'Baixando…';
        try {
          const r = await api(`/api/email-intake/reprocess-drive/${id}`, { method: 'POST', body: '{}' });
          const g = r.gmail;
          const falhas = g && g.cloudFalhos ? g.cloudFalhos.length : 0;
          if (r.anexos > 0) {
            toast(`Drive sincronizado · ${r.anexos} ${plural(r.anexos, 'arquivo(s) baixado(s)', { semNumero: true })}${falhas ? ` · ${falhas} ${plural(falhas, 'link(s)', { semNumero: true })} de nuvem falharam` : ''}`);
          } else if (g && g.erro) {
            toast(`Gmail: ${g.erro}`, 'error');
          } else if (g && g.emails === 0) {
            toast('Nenhum e-mail do parceiro menciona este cliente (verifique o nome cadastrado)', 'error');
          } else if (falhas > 0) {
            toast(`${falhas} ${plural(falhas, 'arquivo(s)', { semNumero: true })} estão como link de nuvem e não puderam ser baixados`, 'error');
          } else if (g && (g.encontrados > 0 || g.cloudLinks > 0) && g.pulados >= (g.encontrados + (g.cloudLinks || 0))) {
            toast(`Todos os arquivos já estão no Drive — nada novo a baixar`);
          } else {
            toast('E-mail localizado, mas sem arquivos identificados', 'error');
          }
          if (g) {
            console.log('[reprocess-drive] diag:', { anexos: r.anexos, encontrados: g.encontrados, pulados: g.pulados, cloudLinks: g.cloudLinks, cloudFalhos: g.cloudFalhos, assuntos: g.assuntos, query: g.query });
            if (g.arvore && g.arvore.length) console.log('[reprocess-drive] árvore MIME:\n' + g.arvore.join('\n'));
          }
          if (r.folderUrl) { panel.querySelector('#prod-drive').value = r.folderUrl; }
          loadProd();
        } catch (e) { toast(e.message || 'Erro ao sincronizar Drive', 'error'); }
        finally { dreprocess.disabled = false; dreprocess.textContent = 'Baixar do e-mail'; }
      };
      const danalyze = panel.querySelector('#prod-analyze');
      if (danalyze) danalyze.onclick = async () => {
        const url = panel.querySelector('#prod-drive').value.trim();
        if (!url) { toast('Cole o link da pasta do Drive primeiro', 'error'); return; }
        const out = panel.querySelector('#prod-analysis');
        const orig = danalyze.innerHTML; danalyze.disabled = true; danalyze.textContent = 'Analisando…';
        out.innerHTML = '<div class="spinner"></div>';
        try {
          await api(`/api/cases/${id}/production-meta`, { method: 'PATCH', body: JSON.stringify({ drive_folder_url: url }) });
          await api(`/api/cases/${id}/analisar-documentos`, { method: 'POST' });
          out.innerHTML = '';
          toast('Lendo a pasta. Acompanhe pela barra no canto da tela.');
          if (window.acompanharTarefas) window.acompanharTarefas();
        } catch (e) { out.innerHTML = ''; toast(e.message, 'error'); }
        danalyze.disabled = false; danalyze.innerHTML = orig;
      };
      const genBtn = panel.querySelector('#prod-gen-peticao');
      if (genBtn) {
        // Trava + andamento (30/10/2026): o botão fica travado e mostra a etapa até a versão chegar.
        const rotuloGen = genBtn.innerHTML;
        const acompanhar = async () => {
          if (!genBtn.isConnected) return;
          const s = await api(`/api/cases/${id}/peticao-inicial/status`).catch(() => ({ gerando: true, andamento: null }));
          if (!genBtn.isConnected) return;
          if (s.gerando) {
            genBtn.disabled = true;
            genBtn.textContent = s.andamento ? `Gerando… etapa ${s.andamento.passo} de ${s.andamento.total}: ${s.andamento.rotulo}` : 'Gerando…';
            setTimeout(acompanhar, 4000);
          } else { genBtn.disabled = false; genBtn.innerHTML = rotuloGen; }
        };
        acompanhar();
        genBtn.onclick = async () => {
          if (!await uiConfirm('Gerar uma nova versão da petição? A equipe lê tudo de novo e monta outra versão (leva alguns minutos e usa a IA). As versões atuais continuam guardadas.')) return;
          genBtn.disabled = true; genBtn.textContent = 'Gerando…';
          try { await api(`/api/cases/${id}/peticao-inicial`, { method: 'POST', body: '{}' }); toast('A equipe está montando a petição. Acompanhe pela barra no canto da tela.'); if (window.acompanharTarefas) window.acompanharTarefas(); }
          catch (e) { toast(e.message, 'error'); }
          setTimeout(acompanhar, 1500);
        };
      }
      panel.querySelectorAll('[data-doc]').forEach((b) => b.onclick = async () => {
        try {
          const g = await api('/api/documents/' + b.dataset.doc);
          const body = el(`<div>
            <div style="font-size:13px;line-height:1.6;white-space:pre-wrap;word-break:break-word;max-height:62vh;overflow:auto;border:1px solid var(--border);border-radius:8px;padding:12px;background:var(--surface)">${esc(g.content || g.file_url || '(sem conteúdo)')}</div>
            <div style="display:flex;gap:6px;margin-top:8px">${g.content ? '<button class="btn-sm" id="doc-copy2" type="button">Copiar</button><button class="btn-gold btn-sm" id="doc-print2" type="button">Imprimir / PDF</button>' : ''}</div>
          </div>`);
          openModal(g.name || 'Documento', body);
          const cpy = body.querySelector('#doc-copy2'); if (cpy) cpy.onclick = () => { try { navigator.clipboard.writeText(g.content || ''); toast('Copiado'); } catch { toast('Copie manualmente', 'error'); } };
          const prt = body.querySelector('#doc-print2'); if (prt) prt.onclick = () => { const w = window.open('', '_blank'); w.document.write(`<html><head><title>${esc(g.name || 'Documento')}</title><style>${voltarBarCss()}</style></head><body style="font-family:Georgia,serif;line-height:1.7;max-width:720px;margin:48px auto;padding:0 24px;white-space:pre-wrap;color:#231E1A">${voltarBarHtml()}${(g.content || '').replace(/</g, '&lt;')}</body></html>`); w.document.close(); w.focus(); setTimeout(() => w.print(), 300); };
        } catch (e) { toast(e.message, 'error'); }
      });
    };
    loadProd();
  }

  openModal('Processo', form, { wide: true });
}

const PRIORITIES = [['media','Média'],['alta','Alta'],['critica','Crítica'],['baixa','Baixa']].map(([v,t])=>({v,t}));

async function deadlineForm(onSave, preset = {}) {
  const cases = await api('/api/cases?limit=100');
  if (!cases.data.length) { toast('Cadastre um processo antes de criar um prazo', 'error'); return; }
  const form = el(`<form class="form-grid">
    ${field('Processo *', 'case_id', { options: cases.data.map((c) => ({ v: c.id, t: c.title })) })}
    ${field('Descrição do prazo *', 'description')}
    <div class="form-section" style="margin:2px 0">
      <div class="section-header">Calculadora de prazo (dias úteis — CPC)</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;align-items:end">
        <label>Publicação/intimação<input type="date" id="calc-inicio" /></label>
        <label>Dias<input type="number" id="calc-dias" value="15" min="1" max="365" /></label>
        <label style="display:flex;align-items:center;gap:6px;font-size:12.5px;padding-bottom:8px"><input type="checkbox" id="calc-uteis" checked style="width:auto" /> dias úteis</label>
        <label style="display:flex;align-items:center;gap:6px;font-size:12.5px;padding-bottom:8px" title="CPC art. 220 — desligue para prazos trabalhistas"><input type="checkbox" id="calc-susp" checked style="width:auto" /> suspende 20/12–20/01</label>
      </div>
      <div id="calc-out" style="font-size:13px;margin-top:8px;color:var(--text-muted)">Preencha a data da publicação para calcular o vencimento.</div>
    </div>
    <div class="form-row">${field('Vencimento *', 'deadline_date', { type: 'datetime-local' })}${field('Prioridade', 'priority', { options: PRIORITIES, value: 'alta' })}</div>
    <button type="submit" class="btn-primary">Criar prazo</button>
  </form>`);
  const calc = async () => {
    const inicio = form.querySelector('#calc-inicio').value;
    if (!inicio) return;
    const dias = form.querySelector('#calc-dias').value || 15;
    const uteis = form.querySelector('#calc-uteis').checked ? 1 : 0;
    const susp = form.querySelector('#calc-susp').checked ? 1 : 0;
    try {
      const r = await api(`/api/deadlines/calcular?inicio=${inicio}&dias=${dias}&uteis=${uteis}&suspensao=${susp}`);
      form.querySelector('[name=deadline_date]').value = `${r.vencimento}T23:59`;
      form.querySelector('#calc-out').innerHTML =
        `Vencimento: <strong style="color:var(--navy-deep)">${fmtDate(r.vencimento)}</strong>` +
        (r.dias_pulados ? ` <small>(${r.dias_pulados} ${plural(r.dias_pulados, 'dia(s) não útil(eis) pulado(s)', { semNumero: true })})</small>` : '') +
        `<br><small style="color:var(--amber,#b8860b)">${svgIcon('alert')} ${r.aviso}</small>`;
    } catch (e) { form.querySelector('#calc-out').textContent = e.message; }
  };
  ['#calc-inicio', '#calc-dias', '#calc-uteis', '#calc-susp'].forEach((s) => { form.querySelector(s).onchange = calc; });
  // Vindo da Central de andamentos: processo, descrição e data da publicação já preenchidos.
  if (preset.case_id) {
    const sel = form.querySelector('[name=case_id]');
    if (![...sel.options].some((o) => o.value === String(preset.case_id))) sel.insertAdjacentHTML('afterbegin', `<option value="${Number(preset.case_id)}">Caso nº ${Number(preset.case_id)}</option>`);
    sel.value = String(preset.case_id);
  }
  if (preset.description) form.querySelector('[name=description]').value = preset.description;
  if (preset.inicio) { form.querySelector('#calc-inicio').value = preset.inicio; calc(); }
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/api/deadlines', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      closeModal(); toast('Prazo criado'); onSave();
    } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Novo prazo', form);
}

async function taskForm(onSave) {
  const form = el(`<form class="form-grid">
    ${field('Título *', 'title')}
    <div class="form-row">${field('Vencimento', 'due_date', { type: 'datetime-local' })}${field('Prioridade', 'priority', { options: PRIORITIES })}</div>
    ${field('Descrição', 'description', { type: 'textarea' })}
    <button type="submit" class="btn-primary">Criar tarefa</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/api/tasks', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      closeModal(); toast('Tarefa criada'); onSave();
    } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Nova tarefa', form);
}

const EVT_STATUS_PT = { agendado: 'Agendado', realizado: 'Realizado', cancelado: 'Cancelado' };

async function eventDetail(item, onSave) {
  const isEvent = ['reuniao', 'audiencia', 'compromisso', 'pessoal', 'recado', 'medicamento'].includes(item.type);
  const labels = { reuniao: 'Reunião', audiencia: 'Audiência', compromisso: 'Compromisso', prazo: 'Prazo', tarefa: 'Tarefa', pessoal: 'Pessoal', recado: 'Recado', medicamento: 'Medicamento' };
  let full = item;
  if (isEvent) { try { full = await api(`/api/calendar/events/${item.id}`); } catch {} }
  const ini = new Date(full.start_datetime || item.datetime);
  const fim = full.end_datetime ? new Date(full.end_datetime) : null;
  const hh = (d) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const line = (lbl, val) => val ? `<div class="evt-line"><span>${lbl}</span><strong>${val}</strong></div>` : '';
  const status = full.status || 'agendado';

  const body = el(`<div class="evt-detail">
    <div class="evt-type ${item.type}">${labels[item.type] || item.type}</div>
    <h3 class="evt-title">${esc(full.title || item.title)}</h3>
    ${line('Data', ini.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }))}
    ${line('Horário', hh(ini) + (fim ? ` – ${hh(fim)}` : ''))}
    ${line('Cliente', full.client_name || item.client_name)}
    ${line('Local', full.location)}
    ${isEvent ? line('Status', EVT_STATUS_PT[status] || status) : ''}
    ${full.description ? `<div class="evt-desc">${esc(full.description)}</div>` : ''}
    ${full.video_link ? `<a class="btn-gold" href="${full.video_link}" target="_blank" rel="noopener" style="display:inline-block;margin-top:10px">Entrar na reunião</a>` : ''}
    ${isEvent ? `<div class="evt-actions" style="display:flex;gap:8px;flex-wrap:wrap">
        ${status !== 'realizado' ? `<button class="btn-sm" id="evt-st-realizado">Marcar como realizado</button>` : ''}
        ${status !== 'cancelado' ? `<button class="btn-sm" id="evt-st-cancelado">Cancelar compromisso</button>` : ''}
        ${status !== 'agendado' ? `<button class="btn-sm" id="evt-st-agendado">Reabrir (agendado)</button>` : ''}
        ${full.repeat_daily || full.series_id ? `<button class="btn-sm" id="evt-stop-series">Parar de repetir</button>` : ''}
        <button class="btn-sm" id="evt-del">Excluir evento</button>
      </div>` : '<p class="sub" style="margin-top:12px">Gerencie prazos e tarefas na tela Prazos &amp; Tarefas.</p>'}
  </div>`);

  if (isEvent) {
    const setStatus = async (novoStatus) => {
      try {
        await api(`/api/calendar/events/${item.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: novoStatus }) });
        closeModal(); toast(`Compromisso marcado como ${(EVT_STATUS_PT[novoStatus] || novoStatus).toLowerCase()}`); onSave && onSave();
      } catch (e) { toast(e.message, 'error'); }
    };
    body.querySelector('#evt-st-realizado')?.addEventListener('click', () => setStatus('realizado'));
    body.querySelector('#evt-st-cancelado')?.addEventListener('click', () => setStatus('cancelado'));
    body.querySelector('#evt-st-agendado')?.addEventListener('click', () => setStatus('agendado'));
    const stop = body.querySelector('#evt-stop-series');
    if (stop) stop.onclick = async () => {
      if (!await uiConfirm('Parar de repetir? As próximas ocorrências já criadas também são removidas.')) return;
      try { await api(`/api/calendar/events/${item.id}/stop-series`, { method: 'POST', body: '{}' }); closeModal(); toast('Repetição encerrada'); onSave && onSave(); }
      catch (e) { toast(e.message, 'error'); }
    };
    body.querySelector('#evt-del').onclick = async () => {
      if (!await uiConfirm('Excluir este evento? Ele também sai do Google Agenda.')) return;
      try { await api(`/api/calendar/events/${item.id}`, { method: 'DELETE' }); closeModal(); toast('Evento excluído'); onSave && onSave(); }
      catch (e) { toast(e.message, 'error'); }
    };
  }
  openModal('Detalhes', body);
}

async function eventForm(onSave, prefillDate) {
  const clients = await api('/api/clients?limit=2000');
  const startVal = prefillDate ? `${prefillDate}T09:00` : '';
  const endVal   = prefillDate ? `${prefillDate}T10:00` : '';
  const form = el(`<form class="form-grid">
    ${field('Título *', 'title')}
    ${field('Tipo', 'event_type', { options: [['compromisso','Compromisso'],['reuniao','Reunião'],['audiencia','Audiência'],['pessoal','Pessoal'],['recado','Recado'],['medicamento','Medicamento']].map(([v,t])=>({v,t})) })}
    ${field('Cliente', 'client_id', { options: [{ v: '', t: '— nenhum —' }, ...clients.data.map((c) => ({ v: c.id, t: c.name }))] })}
    <div class="form-row">${field('Início *', 'start_datetime', { type: 'datetime-local', value: startVal })}${field('Fim', 'end_datetime', { type: 'datetime-local', value: endVal })}</div>
    ${field('Local', 'location')}
    ${field('Descrição', 'description', { type: 'textarea' })}
    <div class="form-row" data-repeat-row hidden>
      <label style="display:flex;align-items:center;gap:8px"><input type="checkbox" name="repeat_daily" value="1"> Repetir todo dia</label>
      ${field('Até (opcional)', 'repeat_until', { type: 'date' })}
    </div>
    <p class="sub" data-repeat-hint hidden>Você recebe um aviso no WhatsApp na hora marcada.</p>
    <button type="submit" class="btn-primary">Criar evento</button>
  </form>`);
  const tipoSel = form.querySelector('[name=event_type]');
  const syncRepeat = () => {
    const pessoal = ['pessoal', 'recado', 'medicamento'].includes(tipoSel.value);
    form.querySelector('[data-repeat-row]').hidden = !pessoal;
    form.querySelector('[data-repeat-hint]').hidden = !pessoal;
    if (tipoSel.value === 'medicamento') form.querySelector('[name=repeat_daily]').checked = true;
  };
  tipoSel.addEventListener('change', syncRepeat);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    if (!body.repeat_daily) delete body.repeat_until;
    if (!body.end_datetime) body.end_datetime = body.start_datetime;
    if (!body.client_id) delete body.client_id;
    try {
      await api('/api/calendar/events', { method: 'POST', body: JSON.stringify(body) });
      closeModal(); toast('Evento criado'); onSave();
    } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Novo evento / reunião', form);
}

const AUDIT_ENTIDADE_PT = { Receita: 'Receita', Installment: 'Parcela', Parcela: 'Parcela', Expense: 'Despesa', Agreement: 'Acordo', Repasse: 'Repasse' };
const AUDIT_ACAO_PT = { create: 'Criação', created: 'Criação', update: 'Edição', updated: 'Edição', delete: 'Exclusão', deleted: 'Exclusão', pay: 'Baixa', paid: 'Baixa', cancel: 'Cancelamento', reschedule: 'Reagendamento', status_change: 'Mudança de status' };

// ── Financeiro → Pagamentos a confirmar (informados pelos clientes no portal) ─
async function finPagamentos(c) {
  const rows = await api('/api/payments?status=em_processamento');
  c.innerHTML = `
    <p class="sub" style="margin-bottom:14px">Pagamentos que os clientes marcaram como pagos no portal. Confira o extrato e dê a baixa (ou recuse).</p>
    ${rows.length ? `
    <div class="card"><table><thead><tr><th>Cliente</th><th>Parcela</th><th>Valor</th><th>Informado em</th><th>Obs.</th><th></th></tr></thead>
    <tbody>${rows.map((p) => `<tr>
      <td><strong>${esc(p.client_name)}</strong></td>
      <td>${p.numero ? p.numero + 'ª' : '—'}${p.proposta ? `<br><small style="color:var(--text-muted)">${esc(p.proposta)}</small>` : ''}<br><small style="color:var(--text-muted)">venc. ${fmtDate(p.due_date)}</small></td>
      <td><strong>${money(p.amount)}</strong></td><td>${fmtDate(p.created_at)}</td><td>${esc(p.note || '—')}</td>
      <td style="white-space:nowrap"><button class="btn-gold btn-sm" data-pay-ok="${p.id}">Confirmar baixa</button> <button class="btn-sm" data-pay-no="${p.id}">Recusar</button></td></tr>`).join('')}</tbody></table></div>`
    : '<div class="empty">Nenhum pagamento aguardando confirmação</div>'}`;
  c.querySelectorAll('[data-pay-ok]').forEach((b) => b.onclick = async () => {
    try { await api(`/api/payments/${b.dataset.payOk}/confirmar`, { method: 'POST', body: '{}' }); toast('Baixa confirmada — parcela paga'); finPagamentos(c); } catch (e) { toast(e.message, 'error'); }
  });
  c.querySelectorAll('[data-pay-no]').forEach((b) => b.onclick = async () => {
    try { await api(`/api/payments/${b.dataset.payNo}/recusar`, { method: 'POST', body: '{}' }); toast('Pagamento recusado — parcela voltou a pendente'); finPagamentos(c); } catch (e) { toast(e.message, 'error'); }
  });
}

async function finAuditoria(c) {
  c.innerHTML = `
    <div id="audit-kpis" class="kpi-grid"></div>
    <div class="toolbar">
      <select id="audit-ent"><option value="">Todas as entidades</option>
        <option value="Receita">Receitas</option><option value="Parcela">Parcelas</option>
        <option value="Expense">Despesas</option><option value="Agreement">Acordos</option><option value="Repasse">Repasses</option></select>
      <select id="audit-acao"><option value="">Todas as ações</option>
        <option value="create">Criação</option><option value="update">Edição</option>
        <option value="pay">Baixa</option><option value="cancel">Cancelamento</option><option value="status_change">Status</option></select>
    </div>
    <div class="card"><div id="audit-table"></div></div>`;

  const stats = await api('/api/auditoria-financeira/stats').catch(() => ({ total_registros: 0, por_acao: {} }));
  $('#audit-kpis').innerHTML =
    kpi('Total de registros', stats.total_registros || 0) +
    kpi('Criações', stats.por_acao?.create || stats.por_acao?.created || 0) +
    kpi('Edições', stats.por_acao?.update || stats.por_acao?.updated || 0) +
    kpi('Baixas', stats.por_acao?.pay || stats.por_acao?.paid || 0);

  const fmtChange = (oldV, newV, fmt) => {
    if (oldV == null && newV == null) return '—';
    if (oldV == null) return fmt(newV);
    if (newV == null || String(oldV) === String(newV)) return fmt(oldV);
    return `<span style="color:var(--text-muted)">${fmt(oldV)}</span> → <strong>${fmt(newV)}</strong>`;
  };

  const load = async () => {
    const q = new URLSearchParams();
    if ($('#audit-ent').value) q.set('entity_type', $('#audit-ent').value);
    if ($('#audit-acao').value) q.set('action', $('#audit-acao').value);
    const r = await api('/api/auditoria-financeira?' + q);
    $('#audit-table').innerHTML = (r.data && r.data.length) ? `
      <table><thead><tr><th>Data</th><th>Entidade</th><th>Ação</th><th>Responsável</th><th>Valor</th><th>Status</th><th>Motivo</th></tr></thead>
      <tbody>${r.data.map((a) => `<tr>
        <td><small>${fmtDate(a.created_at)}</small></td>
        <td>${AUDIT_ENTIDADE_PT[a.entity_type] || a.entity_type} <small style="color:var(--text-muted)">#${a.entity_id}</small></td>
        <td>${badge((AUDIT_ACAO_PT[a.action] || a.action))}</td>
        <td>${a.user_name || '—'}</td>
        <td>${fmtChange(a.old_value, a.new_value, money)}</td>
        <td>${fmtChange(a.old_status, a.new_status, (s) => s)}</td>
        <td><small>${a.reason || ''}</small></td></tr>`).join('')}</tbody></table>
      <div style="padding:12px 18px;color:var(--text-muted);font-size:13px">${r.total} ${plural(r.total, 'registro(s)', { semNumero: true })}</div>`
      : '<div class="empty">Nenhum registro de auditoria ainda. As alterações em receitas, parcelas, despesas, acordos e repasses aparecerão aqui.</div>';
  };
  $('#audit-ent').onchange = load;
  $('#audit-acao').onchange = load;
  await load();
}

async function financialForm(onSave) {
  const clients = await api('/api/clients?limit=2000');
  const form = el(`<form class="form-grid">
    ${field('Tipo *', 'tipo', { options: [['receita','Receita'],['despesa','Despesa']].map(([v,t])=>({v,t})) })}
    ${field('Descrição *', 'description')}
    <div class="form-row">${field('Valor (R$) *', 'valor', { type: 'number' })}${field('Vencimento', 'due_date', { type: 'date' })}</div>
    <div class="form-row">
      ${field('Centro de custo', 'cost_center')}
      ${field('Recorrência', 'recurrence_type', { options: [['','Nenhuma'],['mensal','Mensal'],['trimestral','Trimestral'],['semestral','Semestral'],['anual','Anual']].map(([v,t])=>({v,t})) })}
    </div>
    ${field('Cliente', 'client_id', { options: [{ v: '', t: '— nenhum —' }, ...clients.data.map((c) => ({ v: c.id, t: c.name }))] })}
    <button type="submit" class="btn-primary">Lançar</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    if (!body.client_id) delete body.client_id;
    if (!body.recurrence_type) delete body.recurrence_type;
    try {
      await api('/api/financial', { method: 'POST', body: JSON.stringify(body) });
      closeModal(); toast('Lançamento criado'); onSave();
    } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Novo lançamento', form);
}

async function userForm(onSave) {
  const [clients, partners] = await Promise.all([api('/api/clients?limit=2000'), api('/api/partners').catch(() => [])]);
  const form = el(`<form class="form-grid">
    ${field('Nome *', 'name')}
    ${field('E-mail *', 'email', { type: 'email' })}
    ${field('Senha provisória *', 'password', { type: 'password' })}
    ${field('Papel', 'role', { options: [['advogado','Advogado do escritório'],['estagiario','Estagiário'],['comercial','Comercial (leads, propostas e contratos)'],['parceiro','Advogado parceiro'],['parceiro_portal','Parceiro (portal de acompanhamento)'],['cliente','Cliente (portal)'],['admin','Administrador']].map(([v,t])=>({v,t})) })}
    <div id="f-commission" style="display:none">${field('Repasse do parceiro', 'commission_percent', { options: [{v:30,t:'30%'},{v:50,t:'50%'}] })}</div>
    <div id="f-client" style="display:none">${field('Cliente vinculado', 'client_id', { options: clients.data.map((c) => ({ v: c.id, t: c.name })) })}</div>
    <div id="f-partner" style="display:none">${field('Parceiro vinculado', 'partner_id', { options: partners.map((p) => ({ v: p.id, t: p.name })) })}</div>
    <button type="submit" class="btn-primary">Cadastrar usuário</button>
  </form>`);
  const roleSel = form.querySelector('[name=role]');
  const sync = () => {
    form.querySelector('#f-commission').style.display = roleSel.value === 'parceiro' ? 'block' : 'none';
    form.querySelector('#f-client').style.display = roleSel.value === 'cliente' ? 'block' : 'none';
    form.querySelector('#f-partner').style.display = roleSel.value === 'parceiro_portal' ? 'block' : 'none';
  };
  roleSel.onchange = sync; sync();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    if (body.role !== 'parceiro') delete body.commission_percent;
    if (body.role !== 'cliente') delete body.client_id;
    if (body.role !== 'parceiro_portal') delete body.partner_id;
    try {
      await api('/api/users', { method: 'POST', body: JSON.stringify(body) });
      closeModal(); toast('Usuário cadastrado'); onSave();
    } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Novo usuário', form);
}

function changePasswordForm() {
  const form = el(`<form class="form-grid">
    ${field('Senha atual', 'current_password', { type: 'password' })}
    ${field('Nova senha', 'new_password', { type: 'password' })}
    <p class="muted" style="grid-column:1/-1;margin:0;font-size:12px">Pelo menos 10 caracteres, misturando maiúsculas, minúsculas, números e símbolos (ou uma frase com 16+). Sem seu nome, e-mail ou senhas óbvias. Ao trocar, os outros aparelhos saem do sistema.</p>
    <button type="submit" class="btn-primary">Trocar senha</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const r = await api('/api/auth/password', { method: 'PATCH', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      // A troca encerra as outras sessões; este aparelho recebe um token novo.
      if (r && r.token) { TOKEN = r.token; guardarSessao(); }
      closeModal(); toast('Senha alterada. Os outros aparelhos foram desconectados.');
    } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Trocar minha senha', form);
}

// ── Portal como hub: assinar, checklist com envio, agendar e mensagens ─────
// Tudo acontece dentro do portal: assinatura e agendamento abrem numa janela
// sobreposta (iframe das páginas públicas já existentes), sem mandar o
// cliente para outro lugar.
function portalJanela(titulo, src) {
  openModal(titulo, el(`<div><iframe src="${esc(src)}" title="${esc(titulo)}" style="width:100%;height:70vh;border:0;border-radius:8px;background:#fff"></iframe></div>`));
}

function portalHub() {
  $('#portal-agendar').onclick = () => portalJanela('Agendar reunião', '/agendamento.html');

  api('/api/portal/assinaturas').then((docs) => {
    $('#portal-assinar').innerHTML = docs.length ? `<div class="card" style="margin-top:16px;border:1px solid var(--gold)">
      <div style="padding:14px 18px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Você tem ${docs.length} documento${docs.length > 1 ? 's' : ''} para assinar</strong></div>
      ${docs.map((d, i) => `<div class="mini-row"><span>${esc(d.name)}<br><small style="color:var(--text-muted)">enviado em ${fmtDate(d.created_at)}</small></span>
        <button class="btn-gold btn-sm" data-assinar="${i}">Assinar</button></div>`).join('')}</div>` : '';
    document.querySelectorAll('[data-assinar]').forEach((b) => b.onclick = () => portalJanela('Assinar documento', docs[b.dataset.assinar].path));
  }).catch(() => {});

  const carregarChecklist = () => api('/api/portal/checklist').then((lista) => {
    const comFalta = lista.filter((c) => c.completos < c.total);
    $('#portal-checklist').innerHTML = comFalta.length ? comFalta.map((c) => `<div class="card" style="margin-top:16px">
      <div style="padding:14px 18px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Documentos — ${esc(c.title)}</strong>
        <small style="color:var(--text-muted);margin-left:6px">${c.completos} de ${c.total} enviados</small></div>
      ${c.itens.map((i) => `<div class="mini-row"><span>${i.done ? svgIcon('check') : svgIcon('clock')} ${esc(i.label)}</span>
        ${i.done ? '<small style="color:var(--text-muted)">enviado</small>' : `<label class="btn-sm" style="cursor:pointer">Enviar<input type="file" accept="application/pdf,image/*" capture="environment" hidden data-up-case="${c.case_id}" data-up-item="${esc(i.label)}"></label>`}</div>`).join('')}
    </div>`).join('') : '';
    document.querySelectorAll('[data-up-case]').forEach((inp) => inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      if (f.size > 10 * 1024 * 1024) { toast('Arquivo maior que 10MB — tente uma foto com menos resolução.', 'error'); return; }
      const b64 = await new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = erro; r.readAsDataURL(f); });
      try {
        await api(`/api/portal/cases/${inp.dataset.upCase}/documentos`, { method: 'POST', body: JSON.stringify({ item: inp.dataset.upItem, file_base64: b64, mime: f.type, file_name: f.name }) });
        toast('Documento enviado! O escritório vai conferir.'); carregarChecklist();
      } catch (e) { toast(e.message, 'error'); }
    });
  }).catch(() => {});
  carregarChecklist();

  const carregarMsgs = () => api('/api/portal/mensagens').then((msgs) => {
    const box = $('#portal-msgs');
    box.innerHTML = msgs.length ? msgs.map((m) => `<div style="margin:6px 0;display:flex;${m.from_client ? 'justify-content:flex-end' : ''}">
      <div style="max-width:80%;padding:8px 12px;border-radius:10px;background:${m.from_client ? 'var(--amber-bg)' : 'var(--bg)'}">
        <div style="white-space:pre-wrap;font-size:13.5px">${esc(m.body)}</div>
        <small style="color:var(--text-muted)">${m.from_client ? 'Você' : 'Escritório'} · ${fmtDate(m.created_at)}</small></div></div>`).join('')
      : '<div class="empty" style="padding:8px">Nenhuma mensagem ainda. Escreva abaixo — fica tudo registrado aqui.</div>';
    box.scrollTop = box.scrollHeight;
  }).catch(() => { $('#portal-msgs').innerHTML = '<div class="empty">—</div>'; });
  carregarMsgs();
  $('#portal-msg-form').onsubmit = async (ev) => {
    ev.preventDefault();
    const ta = ev.target.body; const btn = ev.target.querySelector('button');
    if (!ta.value.trim()) return;
    btn.disabled = true;
    try { await api('/api/portal/mensagens', { method: 'POST', body: JSON.stringify({ body: ta.value }) }); ta.value = ''; carregarMsgs(); }
    catch (e) { toast(e.message, 'error'); }
    finally { btn.disabled = false; }
  };
}

async function portalCaseDetail(id) {
  const c = await api('/api/portal/cases/' + id);
  const movs = (c.movements || []).map((m) =>
    `<div style="padding:10px 0;border-bottom:1px solid var(--border-soft)">
      <small style="color:var(--text-muted)">${fmtDate(m.movement_date || m.created_at)}</small>
      <div style="font-size:13.5px">${esc(m.description)}</div></div>`).join('') || '<p class="empty">Sem movimentações registradas</p>';
  const docs = (c.documents || []).map((d) =>
    `<div class="mini-row"><span>${esc(d.name)}</span><a class="btn-sm" href="${esc(d.file_url)}" target="_blank" rel="noopener" style="text-decoration:none">Baixar</a></div>`).join('');
  const wrap = el(`<div>
    <div><strong style="font-size:18px;color:var(--navy-deep)">${esc(c.title)}</strong><br>
      <small style="color:var(--text-muted)">${c.case_number ? 'Processo ' + esc(c.case_number) : 'Em preparação'}</small></div>
    ${stepperHtml(c)}
    ${c.client_message ? `<div class="client-msg">${esc(c.client_message)}</div>` : ''}
    ${docs ? `<div style="margin-top:16px"><strong style="font-size:13px;color:var(--navy)">Documentos liberados</strong><div style="margin-top:6px">${docs}</div></div>` : ''}
    <div style="margin-top:16px"><button class="btn-sm" id="pcd-toggle" type="button">Ver detalhes técnicos (movimentações)</button>
      <div id="pcd-movs" style="display:none;max-height:300px;overflow-y:auto;margin-top:8px">${movs}</div></div>
  </div>`);
  wrap.querySelector('#pcd-toggle').onclick = (e) => {
    const box = wrap.querySelector('#pcd-movs');
    const open = box.style.display === 'none';
    box.style.display = open ? 'block' : 'none';
    e.target.textContent = open ? 'Ocultar detalhes técnicos' : 'Ver detalhes técnicos (movimentações)';
  };
  openModal('Meu processo', wrap);
}

// partnerCaseDetail → public/portal-parceiro.js

// ── Módulo Dativo ──
const DATIVE_AREAS = [['criminal','Criminal'],['familia','Família'],['civel','Cível'],['previdenciario','Previdenciário'],['trabalhista','Trabalhista'],['infancia','Infância'],['outro','Outro']].map(([v,t])=>({v,t}));
// Caminho do pagamento do dativo (13/11/2026): nomeação → atuação → certidão →
// e-Flow (protocolo) → e-Docs (deferido ou não) → lista da Sefaz → banco.
// Mesma ordem e rótulos de src/services/fluxoPagamentoDativo.ts (a regra de
// avanço fica lá; a ficha recebe o resumo pronto em d.fluxo).
const DATIVE_STATUS = [['nomeada','1 · Nomeação'],['em_andamento','2 · Atuação'],['concluida','3 · Atuação concluída — aguardando certidão'],['aguardando_liberacao_requerimento','4 · Certidão emitida — cadastrar no e-Flow'],['protocolada','5 · Protocolada — em análise no e-Docs'],['deferida','6 · Deferida — aguardando lista da Sefaz'],['indeferida','6 · Indeferida'],['a_receber','7 · Na lista da Sefaz — disponível para saque'],['paga','8 · Recebida']];
const DATIVE_STATUS_OPTS = DATIVE_STATUS.map(([v,t])=>({v,t}));
const DATIVE_STATUS_LABEL = Object.fromEntries([...DATIVE_STATUS, ['recusada','Recusada']]);
const datStatusBadge = (st) => `<span class="badge dat-st ${esc(st)}">${esc(DATIVE_STATUS_LABEL[st] || st)}</span>`;
const DATIVE_LINKS = [
  { nome: 'e-Flow', acao: 'Cadastrar a certidão', url: 'https://e-flow.es.gov.br/flow-definition/38c32372-13cd-8e0c-630e-b1eca22972a9' },
  { nome: 'e-Docs', acao: 'Acompanhar o protocolo', url: 'https://edocs.es.gov.br/' },
  { nome: 'Sefaz', acao: 'Ver a lista de pagamento', url: 'https://sefaz.es.gov.br/obrigacoes-de-pequeno-valor-opv-dativos' },
];
const datNomeDoLink = (url) => (DATIVE_LINKS.find((l) => l.url === url) || {}).nome || 'site';
function datLinksBar() {
  return `<nav id="dat-links" class="dat-links" aria-label="Sites do pagamento do dativo">
    ${DATIVE_LINKS.map((l, i) => `<a href="${l.url}" target="_blank" rel="noopener"><span class="dat-links-n">${i + 1}</span><span><strong>${esc(l.nome)}</strong><small>${l.acao}</small></span><span aria-hidden="true">↗</span></a>`).join('')}
  </nav>`;
}

const DATIVE_DOC_FOLDERS = [
  ['nomeacao', 'Termo de nomeação'],
  ['certidao_audiencia', 'Certidão de audiência'],
  ['comprovante_atuacao', 'Comprovante de atuação'],
  ['outros', 'Outros'],
].map(([v, t]) => ({ v, t }));

// Lê um File do navegador como data URL (base64) — Promise em volta do
// FileReader, mesmo padrão já usado em uploadDocForm (GED geral).
function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

// Situação da ponte do Obsidian (programa do computador do escritório que mantém
// o cofre e o CRM em dia sozinho; ver scripts/ponte-obsidian).
function textoPonteObsidian(p) {
  if (!p || p.estado === 'nunca') return 'Ponte do Obsidian: ainda não se conectou. Ela roda no computador do escritório.';
  const quando = p.minutos < 60 ? `há ${p.minutos} min` : p.minutos < 1440 ? `há ${Math.round(p.minutos / 60)} h` : `há ${Math.round(p.minutos / 1440)} ${plural(Math.round(p.minutos / 1440), 'dia(s)', { semNumero: true })}`;
  if (p.estado === 'conectada') return `Ponte do Obsidian conectada (último sinal ${quando})${p.erro ? ` · último ciclo com erro: ${esc(p.erro)}` : ''}.`;
  return `Ponte do Obsidian parada: último sinal ${quando}. Confira se o computador do escritório está ligado.`;
}

// ── Biblioteca de peças — reimportar direto do cofre Obsidian, sem terminal ──
// Mesma lógica de scripts/import-pecas-obsidian.mjs (frontmatter da ficha +
// docx vinculado), só que lendo os arquivos que o navegador dá acesso via
// seletor de pasta, em vez do sistema de arquivos do servidor (o servidor
// roda na VPS — nunca teria como ver o cofre no computador dela sozinho).

// Mesmo parser de frontmatter do script (chave: valor | chave: [a, b] | chave: "...").
function parseFichaFrontmatter(md) {
  const m = String(md || '').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const out = {};
  let ultima = null;
  for (const linha of m[1].split(/\r?\n/)) {
    // Lista em várias linhas ("teses:\n  - \"[[X]]\""): antes as teses chegavam vazias.
    const item = linha.match(/^\s+-\s*(.*)$/);
    if (item && ultima) {
      const v = item[1].trim().replace(/^["']|["']$/g, '').replace(/^\[\[|\]\]$/g, '');
      if (v) { if (!Array.isArray(out[ultima])) out[ultima] = []; out[ultima].push(v); }
      continue;
    }
    const kv = linha.match(/^([a-z_]+):\s*(.*)$/i);
    if (!kv) { ultima = null; continue; }
    ultima = kv[2].trim() ? null : kv[1].toLowerCase();
    let v = kv[2].trim();
    if (v.startsWith('[') && v.endsWith(']')) {
      v = v.slice(1, -1).split(',').map((x) => x.trim().replace(/^["'[]+|["'\]]+$/g, '')).filter(Boolean);
    } else {
      v = v.replace(/^["']|["']$/g, '');
    }
    out[kv[1].toLowerCase()] = v;
  }
  return out;
}

// A partir da FileList de um <input webkitdirectory>, acha toda ficha .md
// dentro de uma pasta "Fichas/" (direto na raiz ou dentro de subpastas de
// área, ex.: "Trabalhista/Fichas/") — mesma detecção de acharVaults() no
// script. Devolve cada ficha com o diretório do "cofre" (onde o .docx
// citado no frontmatter mora, irmão da própria pasta Fichas).
function encontrarFichasNaPasta(fileList) {
  const porCaminho = new Map();
  for (const f of fileList) porCaminho.set(f.webkitRelativePath, f);
  const fichas = [];
  for (const f of fileList) {
    const rel = f.webkitRelativePath || '';
    const idx = rel.indexOf('/Fichas/');
    if (idx === -1 || !rel.endsWith('.md')) continue;
    fichas.push({ file: f, vaultDir: rel.slice(0, idx), nomeArquivo: rel.slice(idx + '/Fichas/'.length) });
  }
  return { fichas, porCaminho };
}

// Processa e envia uma ficha por vez pro backend (POST /import-ficha) —
// sequencial de propósito: dá progresso visível item a item, e uma falha
// isolada (docx corrompido, ficha sem frontmatter) não derruba as outras.
async function importarFichasObsidian(fileList, onProgresso) {
  const { fichas, porCaminho } = encontrarFichasNaPasta(fileList);
  let ok = 0, semDocx = 0, falhas = 0;
  for (let i = 0; i < fichas.length; i++) {
    const f = fichas[i];
    const titulo = f.nomeArquivo.replace(/\.md$/, '');
    onProgresso({ atual: i + 1, total: fichas.length, titulo, status: 'processando' });
    try {
      const md = await f.file.text();
      const fm = parseFichaFrontmatter(md);
      const docxNome = String(fm.arquivo || '').replace(/[\[\]"]/g, '').trim();
      let docxBase64 = null;
      if (docxNome) {
        const docxFile = porCaminho.get(`${f.vaultDir}/${docxNome}`);
        if (docxFile) docxBase64 = await readFileAsDataUrl(docxFile);
        else semDocx++;
      } else semDocx++;
      await api('/api/peca-modelos/import-ficha', {
        method: 'POST',
        body: JSON.stringify({
          external_key: titulo, titulo, area: fm.area || null, assunto: fm.assunto || null,
          tipo: fm.tipo || null, rito: fm.rito || null, teses: fm.teses || null, fundamentos: fm.fundamentos || null,
          docx_base64: docxBase64,
        }),
      });
      ok++;
      onProgresso({ atual: i + 1, total: fichas.length, titulo, status: docxBase64 ? 'ok' : 'ok-sem-docx' });
    } catch (e) {
      falhas++;
      onProgresso({ atual: i + 1, total: fichas.length, titulo, status: 'falha', erro: e.message });
    }
  }
  return { total: fichas.length, ok, semDocx, falhas };
}

function loadImageEl(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

// Combina várias fotos (uma por página) em um único PDF, pra ela poder
// fotografar um documento de várias páginas e anexar/classificar uma vez só,
// em vez de uma classificação por foto. Redimensiona pro maior lado caber em
// 1600px e recomprime em JPEG — foto de celular sem isso (3-8MB cada) estoura
// o limite de 15MB do upload já com 3-4 páginas.
async function imagesToPdfDataUrl(files) {
  const { jsPDF } = window.jspdf;
  let doc = null;
  for (const file of files) {
    const img = await loadImageEl(file);
    const MAX = 1600;
    const scale = Math.min(1, MAX / Math.max(img.width, img.height));
    const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    const jpeg = canvas.toDataURL('image/jpeg', 0.82);
    const orientation = w >= h ? 'l' : 'p';
    if (!doc) doc = new jsPDF({ orientation, unit: 'px', format: [w, h] });
    else doc.addPage([w, h], orientation);
    doc.addImage(jpeg, 'JPEG', 0, 0, w, h);
  }
  return doc.output('datauristring');
}

// Envia documentos anexados a uma demanda dativa — pede a categoria (pasta)
// uma única vez e grava em documents com client_id (assistido) + dative_case_id
// vinculados. Aceita 1 File (anexo normal) ou um array de Files só de imagens
// (várias fotos do mesmo documento, combinadas em 1 PDF antes do envio).
async function dativeDocUploadForm(fileOrFiles, { clientId, dativeCaseId }, onSave) {
  const files = Array.isArray(fileOrFiles) ? fileOrFiles : [fileOrFiles];
  const multi = files.length > 1;
  for (const f of files) {
    if (f.size > 15 * 1024 * 1024) { toast(`"${f.name}" maior que 15MB`, 'error'); return; }
  }
  const defaultName = multi ? `Documento (${files.length} páginas)` : files[0].name;
  const previewRow = multi
    ? `<div style="display:flex;gap:6px;overflow-x:auto;margin-bottom:10px">${files.map((f) => `<img src="${URL.createObjectURL(f)}" style="width:56px;height:56px;object-fit:cover;border-radius:6px;border:1px solid var(--border);flex:none">`).join('')}</div>
       <small style="color:var(--text-muted)">${files.length} fotos serão combinadas em 1 documento (PDF)</small>`
    : '';

  // Prepara o arquivo final (combina fotos em PDF, se for o caso) já aqui,
  // antes do formulário abrir — precisa disso pronto tanto pra enviar quanto
  // pra já mandar pra IA sugerir a categoria enquanto a usuária confere o nome.
  let file_base64, mime;
  if (multi) { file_base64 = await imagesToPdfDataUrl(files); mime = 'application/pdf'; }
  else { file_base64 = await readFileAsDataUrl(files[0]); mime = files[0].type; }

  const form = el(`<form class="form-grid">
    ${previewRow}
    ${field('Nome do documento *', 'name', { value: defaultName })}
    ${field('Categoria', 'folder', { value: 'outros', options: DATIVE_DOC_FOLDERS })}
    <small id="ddoc-ia-hint" style="color:var(--text-muted);margin-top:-8px">Lendo o documento para sugerir a categoria…</small>
    <button type="submit" class="btn-primary">Enviar</button>
  </form>`);

  // Sugestão de categoria por IA — best-effort: não trava o envio se demorar
  // ou falhar (sem GEMINI_API_KEY, etc.), só atualiza o dropdown se/quando a
  // resposta chegar. A usuária sempre pode confirmar ou trocar antes de enviar.
  api('/api/dative/documentos/classificar', { method: 'POST', body: JSON.stringify({ file_base64, mime }) })
    .then((r) => {
      const hint = form.querySelector('#ddoc-ia-hint');
      if (r?.folder) {
        form.querySelector('[name=folder]').value = r.folder;
        if (hint) hint.textContent = 'Categoria sugerida pela IA — confira e troque se precisar.';
      } else if (hint) hint.remove();
    })
    .catch(() => form.querySelector('#ddoc-ia-hint')?.remove());

  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Enviando…';
    try {
      const g = (n) => form.querySelector(`[name=${n}]`)?.value;
      const nameTyped = g('name') && g('name').trim();
      const name = multi
        ? (nameTyped || defaultName) + (/\.pdf$/i.test(nameTyped || '') ? '' : '.pdf')
        : (nameTyped || files[0].name);
      await api('/api/documents', {
        method: 'POST',
        body: JSON.stringify({
          client_id: clientId, dative_case_id: dativeCaseId,
          name, folder: g('folder'), file_base64, mime,
        }),
      });
      closeModal(); toast(multi ? `Documento com ${files.length} páginas anexado` : 'Documento anexado'); onSave();
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = 'Enviar'; }
  };
  openModal(multi ? 'Anexar documento (várias fotos)' : 'Anexar documento', form);
}

// Monta a seção "Documentos" da tela de detalhe do dativo: lista os
// documentos já anexados (Abrir/Baixar/Excluir) e uma zona clicável +
// arrastar-e-soltar para anexar novos. onSave reabre a tela pra atualizar a lista.
async function dativeDocsSection(dativeCaseId, clientId, onSave) {
  const docs = await api('/api/documents?dative_case_id=' + dativeCaseId);
  const FOLDER_LABEL = Object.fromEntries(DATIVE_DOC_FOLDERS.map((f) => [f.v, f.t]));
  const list = docs.length ? docs.map((d) => `<div class="mini-row">
      <span>${esc(d.name)}<br><small style="color:var(--text-muted)">${FOLDER_LABEL[d.folder] || d.folder} · ${fmtDate(d.created_at)}</small></span>
      <span>${d.has_data == 1 ? `<button type="button" class="btn-sm" data-ddoc-download="${d.id}" data-ddoc-name="${esc(d.name)}">Baixar</button>` : ''} <button type="button" class="btn-sm" data-ddoc-del="${d.id}">×</button></span>
    </div>`).join('') : '<small style="color:var(--text-muted)">Nenhum documento anexado ainda</small>';

  const section = el(`<div>
    <strong style="font-size:13px">Documentos</strong>
    <div id="ddoc-list" style="margin:8px 0">${list}</div>
    <div id="ddoc-drop" style="border:2px dashed var(--border);border-radius:8px;padding:16px;text-align:center;cursor:pointer;color:var(--text-muted);font-size:13px">
      Clique ou arraste arquivos aqui para anexar<br>
      <small>Várias fotos selecionadas juntas viram 1 documento só</small>
      <input type="file" id="ddoc-input" accept=".pdf,.doc,.docx,image/*" multiple style="display:none">
    </div>
    <div style="text-align:center;margin-top:8px">
      <button type="button" class="btn-sm" id="ddoc-camera-btn">${svgIcon('camera', 'ic-xs')}Tirar foto</button>
      <input type="file" id="ddoc-camera-input" accept="image/*" capture="environment" style="display:none">
    </div>
    <div id="ddoc-camera-batch" style="display:none;margin-top:10px;padding:10px;border:1px solid var(--border);border-radius:8px;background:var(--surface-2,#faf8f3)">
      <div id="ddoc-camera-thumbs" style="display:flex;gap:6px;overflow-x:auto;margin-bottom:8px"></div>
      <small style="color:var(--text-muted);display:block;margin-bottom:8px">Continue fotografando as páginas deste documento — elas viram 1 PDF só quando você concluir.</small>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn-sm" id="ddoc-camera-add">${svgIcon('camera', 'ic-xs')}+ próxima página</button>
        <button type="button" class="btn-gold btn-sm" id="ddoc-camera-done">Concluir documento</button>
        <button type="button" class="btn-ghost btn-sm" id="ddoc-camera-cancel">Cancelar</button>
      </div>
    </div>
  </div>`);

  const refresh = async () => {
    const parent = section.parentElement;
    const fresh = await dativeDocsSection(dativeCaseId, clientId, onSave);
    if (parent) parent.replaceChild(fresh, section);
    return fresh;
  };

  section.querySelectorAll('[data-ddoc-download]').forEach((b) => b.onclick = () => downloadDocFile(b.dataset.ddocDownload, b.dataset.ddocName));
  section.querySelectorAll('[data-ddoc-del]').forEach((b) => b.onclick = async () => {
    try { await api('/api/documents/' + b.dataset.ddocDel, { method: 'DELETE' }); toast('Documento removido'); refresh(); }
    catch (e) { toast(e.message, 'error'); }
  });

  const drop = section.querySelector('#ddoc-drop');
  const input = section.querySelector('#ddoc-input');
  // Várias fotos selecionadas de uma vez viram 1 documento (PDF combinado,
  // 1 classificação); qualquer arquivo que não seja imagem (pdf/doc) vira
  // documento à parte, um modal por vez, sem se perder no meio da fila.
  const handleFiles = (fileList) => {
    const files = Array.from(fileList || []).filter(Boolean);
    if (!files.length) return;
    if (!clientId) { toast('Informe e salve o assistido antes de anexar documentos', 'error'); return; }
    const images = files.filter((f) => f.type.startsWith('image/'));
    const others = files.filter((f) => !f.type.startsWith('image/'));
    const units = [...(images.length > 1 ? [images] : images), ...others];
    const next = () => {
      if (!units.length) { refresh(); return; }
      dativeDocUploadForm(units.shift(), { clientId, dativeCaseId }, next);
    };
    next();
  };
  drop.onclick = () => input.click();
  input.onchange = () => handleFiles(input.files);
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.style.outline = '2px dashed var(--gold)'; });
  drop.addEventListener('dragleave', () => { drop.style.outline = ''; });
  drop.addEventListener('drop', (e) => {
    e.preventDefault(); drop.style.outline = '';
    handleFiles(e.dataTransfer.files);
  });

  // "Tirar foto" — abre a câmera direto (capture="environment"), sem passar
  // pelo seletor de arquivo genérico do celular. Cada foto tirada entra numa
  // pilha (não some depois de 1 clique): a usuária fotografa página por
  // página do MESMO documento físico e só classifica 1 vez no fim, em vez de
  // uma classificação por foto — era esse o trabalho manual reportado.
  let batch = [];
  const camBtn = section.querySelector('#ddoc-camera-btn');
  const camInput = section.querySelector('#ddoc-camera-input');
  const camBatchBox = section.querySelector('#ddoc-camera-batch');
  const camThumbs = section.querySelector('#ddoc-camera-thumbs');
  const renderBatch = () => {
    camBatchBox.style.display = batch.length ? 'block' : 'none';
    camThumbs.innerHTML = batch.map((f) => `<img src="${URL.createObjectURL(f)}" style="width:56px;height:56px;object-fit:cover;border-radius:6px;border:1px solid var(--border);flex:none">`).join('');
    section.querySelector('#ddoc-camera-done').textContent = `Concluir documento (${batch.length} página${batch.length === 1 ? '' : 's'})`;
  };
  const openCamera = () => {
    if (!clientId) { toast('Informe e salve o assistido antes de anexar documentos', 'error'); return; }
    camInput.click();
  };
  camBtn.onclick = openCamera;
  camInput.onchange = () => {
    if (camInput.files?.[0]) batch.push(camInput.files[0]);
    camInput.value = ''; // permite fotografar a MESMA cena de novo sem o navegador ignorar por "arquivo igual"
    renderBatch();
  };
  section.querySelector('#ddoc-camera-add').onclick = openCamera;
  section.querySelector('#ddoc-camera-cancel').onclick = () => { batch = []; renderBatch(); };
  section.querySelector('#ddoc-camera-done').onclick = () => {
    const fotos = batch; batch = []; renderBatch();
    dativeDocUploadForm(fotos.length > 1 ? fotos : fotos[0], { clientId, dativeCaseId }, refresh);
  };

  return section;
}

async function datProjecao(c) {
  const [s, ar90, fluxo, tempos] = await Promise.all([
    api('/api/dative/summary'),
    api('/api/dative/a-receber-90d').catch(() => ({ total_casos: 0, total_valor: 0, casos: [] })),
    api('/api/dative/fluxo-pagamento').catch(() => ({ etapas: [] })),
    api('/api/dative/tempos').catch(() => []),
  ]);
  const colunas = (fluxo.etapas || []).map((e) => `
    <div class="dat-quadro-col${e.status === 'indeferida' ? ' negado' : ''}" data-etapa-col="${e.status}">
      <div class="dat-quadro-cab"><strong>${esc(e.rotulo)}</strong><small>${e.quantidade} · ${money(e.valor)}</small>
        ${e.link ? `<a href="${e.link}" target="_blank" rel="noopener" class="dat-quadro-link">Abrir ${datNomeDoLink(e.link)} ↗</a>` : `<small>${esc(e.acao || '')}</small>`}</div>
      ${e.casos.map((k) => `<button type="button" class="dat-quadro-caso" draggable="true" data-fluxo-caso="${k.id}" data-arrasta-caso="${k.id}" data-etapa="${e.status}" title="Clique para abrir · arraste para outra coluna para mudar a etapa">
        <strong>${esc(k.assisted_name || k.process_number || 's/ nome')}</strong>
        <small>${esc(k.comarca || '')}${k.eflow_protocolo ? ' · Prot. ' + esc(k.eflow_protocolo) : ''}${k.dias_na_etapa != null ? ' · ' + plural(k.dias_na_etapa, 'dia(s)') : ''}</small>
      </button>`).join('') || '<small class="dat-quadro-vazio">Nenhuma</small>'}
    </div>`).join('');
  const arRows = (ar90.casos || []).map((d) => `
    <div class="mini-row" style="cursor:pointer" data-ar90="${d.id}">
      <span><strong>${esc(d.comarca)}</strong> ${d.assisted_name ? '— ' + esc(d.assisted_name) : ''}<br>
        <small style="color:var(--text-muted)">${d.process_number ? esc(d.process_number) : 's/ nº'}</small></span>
      <strong>${money(d.valor_receber)}</strong>
    </div>`).join('');
  c.innerHTML = `
    <div class="kpi-grid">
      ${kpi('Audiências realizadas', s.audiencias_realizadas)}
      ${kpi('Audiências futuras', s.audiencias_futuras)}
      ${kpi('Demandas ativas', s.demandas_ativas)}
      ${kpi('Realizado (a faturar)', money(s.realizado), 'money')}
      ${kpi('Agendado (futuro)', money(s.agendado), 'money')}
      ${kpi('Recebido do Estado', money(s.recebido), 'money')}
      ${kpi('A receber', money(s.a_receber), 'money')}
      ${kpi('Estimado total', money(s.estimado_total), 'money')}
    </div>
    <div class="dash-section">
      <h3>Caminho do pagamento <small style="color:var(--text-muted);font-weight:400">· da certidão até o saque · arraste o card para mudar a etapa</small></h3>
      <div class="dat-quadro">${colunas || '<small>Nenhuma demanda depois da atuação</small>'}</div>
    </div>
    ${tempos.length ? chartCard('Quanto demora o dativo, em média', chartHBars(tempos.map((t) => ({ label: `${t.passo} (${t.demandas})`, value: t.dias })), { fmt: (v) => `${v} ${v === 1 ? 'dia' : 'dias'}`, ordem: 'original', semTotal: true })) : ''}
    <div class="dash-section">
      <h3>Disponível para saque (na lista da Sefaz) <small style="color:var(--text-muted);font-weight:400">· ${ar90.total_casos} ${plural(ar90.total_casos, 'caso(s)', { semNumero: true })} · ${money(ar90.total_valor)}</small></h3>
      <div class="mini-list">${arRows ? arRows : '<div class="mini-row"><small>Nenhum caso na lista da Sefaz</small></div>'}</div>
    </div>
    ${miniList('Por comarca (demandas não pagas)', (s.por_comarca || []).map((x) => `<div class="mini-row"><span>${x.comarca} <small>(${x.demandas} dem.)</small></span><strong>${money(x.valor_realizado)}</strong></div>`))}
    ${miniList('Por mês (nomeação / a faturar)', (s.por_mes || []).map((m) => `<div class="mini-row"><span>${m.mes}</span><strong style="color:var(--green)">${money(m.realizado)}</strong></div>`))}`;
  c.querySelectorAll('[data-ar90]').forEach((b) => b.onclick = () => dativeCaseDetail(b.dataset.ar90, () => datProjecao(c)));
  c.querySelectorAll('[data-fluxo-caso]').forEach((b) => b.onclick = () => dativeCaseDetail(b.dataset.fluxoCaso, () => datProjecao(c)));
  datLigarArrastoDeEtapa(c, () => datProjecao(c));
}

// Arrastar o card do dativo para outra coluna muda a etapa (16/11/2026). Serve aos
// dois quadros (Caminho do pagamento e Kanban por fase): card com
// data-arrasta-caso + data-etapa, coluna com data-etapa-col. A regra fica na rota.
function datLigarArrastoDeEtapa(raiz, recarregar) {
  raiz.querySelectorAll('[data-arrasta-caso]').forEach((b) => {
    b.addEventListener('dragstart', (ev) => { ev.dataTransfer.setData('text/plain', JSON.stringify({ id: b.dataset.arrastaCaso, de: b.dataset.etapa })); b.classList.add('arrastando'); });
    b.addEventListener('dragend', () => b.classList.remove('arrastando'));
  });
  raiz.querySelectorAll('[data-etapa-col]').forEach((col) => {
    col.addEventListener('dragover', (ev) => { ev.preventDefault(); col.classList.add('alvo'); });
    col.addEventListener('dragleave', (ev) => { if (!col.contains(ev.relatedTarget)) col.classList.remove('alvo'); });
    col.addEventListener('drop', async (ev) => {
      ev.preventDefault(); col.classList.remove('alvo');
      let d = {}; try { d = JSON.parse(ev.dataTransfer.getData('text/plain')); } catch { /* arrasto de fora */ }
      const para = col.dataset.etapaCol;
      if (!d.id || d.de === para) return;
      try {
        await api(`/api/dative/cases/${d.id}/etapa`, { method: 'PATCH', body: JSON.stringify({ status: para }) });
        toast('Etapa alterada');
      } catch (e) { toast(e.message, 'error'); }
      recarregar();
    });
  });
}

async function datDemandas(c) {
  c.innerHTML = `<div class="toolbar">
      <button class="btn-gold" id="new-dcase">+ Nova demanda</button>
      <select id="dcase-status" title="Filtrar por etapa"><option value="">Todas as etapas</option>${DATIVE_STATUS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}<option value="recusada">Recusada</option></select>
      <input type="text" id="dcase-nome" placeholder="Buscar por assistido ou número do processo…" title="Nome do assistido ou número do processo, com ou sem pontuação" style="max-width:300px">
      <input type="text" id="dcase-comarca" placeholder="Filtrar por comarca…" style="max-width:200px">
      <input type="search" id="dcase-protocolo" placeholder="Buscar por protocolo…" title="Protocolo do e-Flow (ex.: 2026-C35XPH), inteiro ou só um pedaço" aria-label="Buscar por protocolo" autocomplete="off" spellcheck="false" style="max-width:200px">
      <div class="dcase-vistas" role="group" aria-label="Forma de ver as demandas">
        <button type="button" data-dcase-vista="lista" aria-pressed="false">Lista</button>
        <button type="button" data-dcase-vista="kanban" aria-pressed="false">Kanban por fase</button>
      </div>
    </div><div class="card"><div id="dcase-table"></div></div>`;
  // Lista (como sempre foi) ou kanban com uma coluna por fase. Mesmos filtros e
  // mesma consulta; a escolha fica lembrada neste navegador.
  let vista = 'lista';
  try { if (localStorage.getItem('dcase_vista') === 'kanban') vista = 'kanban'; } catch (_) { /* sem storage: fica a lista */ }
  const marcaVista = () => c.querySelectorAll('[data-dcase-vista]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.dcaseVista === vista)));
  c.querySelectorAll('[data-dcase-vista]').forEach((b) => b.onclick = () => {
    vista = b.dataset.dcaseVista;
    try { localStorage.setItem('dcase_vista', vista); } catch (_) { /* ignora */ }
    marcaVista(); load();
  });
  marcaVista();
  const renderKanban = (rows) => {
    const fases = [...DATIVE_STATUS, ['recusada', 'Recusada']];
    const conhecidas = new Set(fases.map(([v]) => v));
    const porFase = (v) => rows.filter((d) => d.status === v);
    const semFase = rows.filter((d) => !conhecidas.has(d.status));
    const colunas = fases
      // Recusada só aparece quando tem demanda (não recebe card arrastado: exige motivo);
      // as 8 fases do caminho e a Indeferida, sempre (recebem card arrastado).
      .filter(([v]) => v !== 'recusada' || porFase(v).length)
      .map(([v, t]) => [v, t, porFase(v)]);
    if (semFase.length) colunas.push(['', 'Sem fase', semFase]);
    return `<div class="dat-quadro dcase-kanban">${colunas.map(([v, t, lista]) => `
      <section class="dat-quadro-col${v === 'indeferida' || v === 'recusada' ? ' negado' : ''}" aria-label="${esc(t)}"${v && v !== 'paga' && v !== 'recusada' ? ` data-etapa-col="${v}"` : ''}>
        <div class="dat-quadro-cab"><strong>${esc(t)}</strong><small>${lista.length} · ${money(lista.reduce((s, d) => s + Number(d.estimated_value || 0), 0))}</small></div>
        ${lista.map((d) => `<button type="button" class="dat-quadro-caso" data-dcase="${d.id}"${d.status !== 'paga' && d.status !== 'recusada' ? ` draggable="true" data-arrasta-caso="${d.id}" data-etapa="${esc(d.status)}" title="Clique para abrir · arraste para outra coluna para mudar a fase"` : ''}>
          <strong>${esc(d.assisted_name || d.process_number || 's/ nome')}</strong>
          <small>${esc(d.comarca || '')}${d.assunto ? ' · ' + esc(d.assunto) : ''}</small>
          ${d.process_number && d.assisted_name ? `<small>${esc(d.process_number)}</small>` : ''}
          <small>${d.eflow_protocolo ? 'Prot. ' + esc(d.eflow_protocolo) + ' · ' : ''}${money(d.estimated_value)}</small>
        </button>`).join('') || '<small class="dat-quadro-vazio">Nenhuma</small>'}
      </section>`).join('')}</div>`;
  };
  let periodo = { de: '', ate: '' };
  let statusFiltro = '';
  let nomeFiltro = '';
  let comarcaFiltro = '';
  let protocoloFiltro = '';
  let debounceTimer = null;
  tableTools(c.querySelector('.card'), {
    onPeriod: (de, ate) => { periodo = { de, ate }; load(); },
    findTable: () => c.querySelector('#dcase-table table'), filename: 'dativo-demandas',
  });
  const filtraPeriodo = (rows, col) => rows.filter((r) => {
    const d = r[col] ? String(r[col]).slice(0, 10) : '';
    if (periodo.de && (!d || d < periodo.de)) return false;
    if (periodo.ate && (!d || d > periodo.ate)) return false;
    return true;
  });
  const load = async () => {
    const params = new URLSearchParams();
    if (statusFiltro) params.set('status', statusFiltro);
    if (nomeFiltro.trim()) params.set('busca', nomeFiltro.trim());
    if (comarcaFiltro.trim()) params.set('comarca', comarcaFiltro.trim());
    if (protocoloFiltro.trim()) params.set('protocolo', protocoloFiltro.trim());
    const qs = params.toString();
    const rows = filtraPeriodo(await api('/api/dative/cases' + (qs ? '?' + qs : '')), 'nomeacao_date');
    $('#dcase-table').innerHTML = vista === 'kanban' ? renderKanban(rows) : rows.length ? `
      <table><thead><tr><th>Comarca</th><th>Assistido</th><th>Assunto</th><th>Área</th><th>Nomeação</th><th>Estimado</th><th>Status</th><th></th></tr></thead>
      <tbody>${rows.map((d) => `<tr>
        <td><strong>${d.comarca}</strong>${d.origem === 'auto_djen' ? '<span class="badge" style="background:var(--gold-soft,#efe3c8);color:var(--navy);margin-left:6px;font-size:10px">Auto</span>' : ''}<br><small style="color:var(--text-muted)">${esc(d.process_number || '')}</small></td>
        <td>${d.assisted_name || '—'}</td>
        <td>${d.assunto ? `<span class="badge" style="background:var(--gold-soft,#efe3c8);color:var(--navy)">${esc(d.assunto)}</span>` : '<small style="color:var(--text-muted)">—</small>'}</td>
        <td><small style="color:var(--text-muted)">${esc(rotulo(d.area))}</small></td><td>${fmtDate(d.nomeacao_date)}</td>
        <td>${money(d.estimated_value)}</td><td>${datStatusBadge(d.status)}${d.eflow_protocolo ? `<br><small style="color:var(--text-muted)">Prot. ${esc(d.eflow_protocolo)}</small>` : ''}${d.status === 'recusada' && d.rejection_reason ? `<br><small style="color:var(--text-muted)" title="${esc(d.rejection_reason)}">${esc(d.rejection_reason.length > 40 ? d.rejection_reason.slice(0, 40) + '…' : d.rejection_reason)}</small>` : ''}</td>
        <td><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn-sm" data-dcase="${d.id}">Abrir</button><button class="btn-sm" data-edit-dcase="${d.id}">Editar</button></div></td></tr>`).join('')}</tbody></table>`
      : '<div class="empty">Nenhuma demanda dativa</div>';
    document.querySelectorAll('[data-dcase]').forEach((b) => b.onclick = () => dativeCaseDetail(b.dataset.dcase, load));
    document.querySelectorAll('[data-edit-dcase]').forEach((b) => b.onclick = async () => dativeCaseEditForm(load, await api('/api/dative/cases/' + b.dataset.editDcase)));
    if (vista === 'kanban') datLigarArrastoDeEtapa($('#dcase-table'), load);
  };
  $('#new-dcase').onclick = () => dativeCaseForm(load);
  $('#dcase-status').onchange = () => { statusFiltro = $('#dcase-status').value; load(); };
  const buscaComDebounce = () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      nomeFiltro = $('#dcase-nome').value; comarcaFiltro = $('#dcase-comarca').value; protocoloFiltro = $('#dcase-protocolo').value; load();
    }, 350);
  };
  $('#dcase-nome').oninput = buscaComDebounce;
  $('#dcase-comarca').oninput = buscaComDebounce;
  $('#dcase-protocolo').oninput = buscaComDebounce;
  await load();
}

async function datAudiencias(c) {
  c.innerHTML = `<div class="toolbar"><button class="btn-gold" id="new-dhear">+ Nova audiência</button></div><div class="card"><div id="dhear-table"></div></div>`;
  let periodo = { de: '', ate: '' };
  tableTools(c.querySelector('.card'), {
    onPeriod: (de, ate) => { periodo = { de, ate }; load(); },
    findTable: () => c.querySelector('#dhear-table table'), filename: 'dativo-audiencias',
  });
  const load = async () => {
    let rows = await api('/api/dative/hearings');
    rows = rows.filter((r) => {
      const d = r.hearing_date ? String(r.hearing_date).slice(0, 10) : '';
      if (periodo.de && (!d || d < periodo.de)) return false;
      if (periodo.ate && (!d || d > periodo.ate)) return false;
      return true;
    });
    $('#dhear-table').innerHTML = rows.length ? `
      <table><thead><tr><th>Data</th><th>Comarca</th><th>Tipo</th><th>Assistido</th><th>Valor ato</th><th>Status</th><th></th></tr></thead>
      <tbody>${rows.map((h) => `<tr>
        <td>${fmtDate(h.hearing_date)}</td><td>${h.comarca || '—'}</td><td>${h.type || '—'}</td>
        <td>${h.assisted_name || '—'}</td><td>${money(h.act_value)}</td><td>${badge(h.status)}</td>
        <td><div style="display:flex;gap:6px;flex-wrap:wrap">${h.status === 'agendada' ? `<button class="btn-sm" data-realiz="${h.id}">Marcar realizada</button>` : ''}<button class="btn-sm" data-edit-dhear="${h.id}">Editar</button></div></td></tr>`).join('')}</tbody></table>`
      : '<div class="empty">Nenhuma audiência</div>';
    document.querySelectorAll('[data-realiz]').forEach((b) => b.onclick = async () => {
      try { await api(`/api/dative/hearings/${b.dataset.realiz}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'realizada' }) });
        toast('Audiência realizada'); load(); } catch (e) { toast(e.message, 'error'); }
    });
    document.querySelectorAll('[data-edit-dhear]').forEach((b) => {
      const item = rows.find((h) => String(h.id) === String(b.dataset.editDhear));
      b.onclick = () => dativeHearingEditForm(load, item);
    });
  };
  $('#new-dhear').onclick = () => dativeHearingForm(load);
  await load();
}

async function datRecebimentos(c) {
  c.innerHTML = `<div class="toolbar"><button class="btn-gold" id="new-dpay">+ Registrar recebimento</button></div>
    <div class="card" id="dpay-sefaz" style="margin-bottom:16px"></div>
    <div class="card" id="dpay-card"><div id="dpay-table"></div></div>`;
  // 23/11/2026 (Dra.): a coluna "Na lista da Sefaz — disponível para saque" do
  // quadro de Demandas aparece aqui também, com a baixa direto na linha.
  const valorDaDemanda = (d) => Number(d.arbitrated_value ?? d.estimated_value) || 0;
  const loadSefaz = async () => {
    const lista = await api('/api/dative/cases?status=a_receber');
    const total = lista.reduce((s, d) => s + valorDaDemanda(d), 0);
    $('#dpay-sefaz').innerHTML = `
      <div style="padding:12px 16px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:6px">
        <strong style="color:var(--navy)">Na lista da Sefaz — disponível para saque</strong>
        <small style="color:var(--text-muted)">${lista.length} · ${money(total)} · Sacar no banco e dar baixa</small>
      </div>
      ${lista.length ? `<table><thead><tr><th>Assistido</th><th>Comarca</th><th>Protocolo</th><th>Valor</th><th></th></tr></thead>
      <tbody>${lista.map((d) => `<tr>
        <td><strong>${esc(d.assisted_name || d.process_number || 's/ nome')}</strong>${d.process_number && d.assisted_name ? `<br><small style="color:var(--text-muted)">${esc(d.process_number)}</small>` : ''}</td>
        <td>${esc(d.comarca || '—')}</td><td>${d.eflow_protocolo ? esc(d.eflow_protocolo) : '—'}</td><td>${money(valorDaDemanda(d))}</td>
        <td><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn-gold btn-sm" data-sefaz-baixa="${d.id}">Dar baixa</button><button class="btn-sm" data-sefaz-abrir="${d.id}">Abrir</button></div></td></tr>`).join('')}</tbody></table>`
      : '<div class="empty">Nenhuma demanda na lista da Sefaz agora</div>'}`;
    const recarregar = () => { loadSefaz(); load(); };
    $('#dpay-sefaz').querySelectorAll('[data-sefaz-baixa]').forEach((b) => {
      const d = lista.find((x) => String(x.id) === b.dataset.sefazBaixa);
      b.onclick = () => datDarBaixaModal(d, recarregar);
    });
    $('#dpay-sefaz').querySelectorAll('[data-sefaz-abrir]').forEach((b) => b.onclick = () => dativeCaseDetail(b.dataset.sefazAbrir, recarregar));
  };
  let periodo = { de: '', ate: '' };
  tableTools(c.querySelector('#dpay-card'), {
    onPeriod: (de, ate) => { periodo = { de, ate }; load(); },
    findTable: () => c.querySelector('#dpay-table table'), filename: 'dativo-recebimentos',
  });
  const load = async () => {
    let rows = await api('/api/dative/payments');
    rows = rows.filter((r) => {
      const d = String(r.received_date || r.expected_date || '').slice(0, 10);
      if (periodo.de && (!d || d < periodo.de)) return false;
      if (periodo.ate && (!d || d > periodo.ate)) return false;
      return true;
    });
    $('#dpay-table').innerHTML = rows.length ? `
      <table><thead><tr><th>Referência</th><th>Comarca</th><th>Valor</th><th>Previsto/Recebido</th><th>Status</th><th></th></tr></thead>
      <tbody>${rows.map((p) => `<tr>
        <td>${p.reference || '—'}</td><td>${p.comarca || '—'}</td><td>${money(p.value)}</td>
        <td>${fmtDate(p.received_date || p.expected_date)}</td><td>${badge(p.status)}</td>
        <td><div style="display:flex;gap:6px;flex-wrap:wrap">${p.status === 'previsto' ? `<button class="btn-sm" data-receive="${p.id}">Dar baixa</button>` : ''}<button class="btn-sm" data-edit-dpay="${p.id}">Editar</button></div></td></tr>`).join('')}</tbody></table>`
      : '<div class="empty">Nenhum recebimento</div>';
    document.querySelectorAll('[data-receive]').forEach((b) => b.onclick = async () => {
      try { await api(`/api/dative/payments/${b.dataset.receive}/receive`, { method: 'PATCH' }); toast('Recebimento confirmado'); load(); } catch (e) { toast(e.message, 'error'); }
    });
    document.querySelectorAll('[data-edit-dpay]').forEach((b) => {
      const item = rows.find((p) => String(p.id) === String(b.dataset.editDpay));
      b.onclick = () => dativePaymentEditForm(load, item);
    });
  };
  $('#new-dpay').onclick = () => dativePaymentForm(load);
  await Promise.all([loadSefaz(), load()]);
}

function datDateInputValue(value) {
  return value ? String(value).slice(0, 10) : '';
}
function datDateTimeInputValue(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 16);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
async function dativeCaseForm(onSave) {
  const clients = await api('/api/clients?limit=2000');
  const form = el(`<form class="form-grid">
    <strong style="color:var(--navy);font-size:13px">Cliente (assistido)</strong>
    <small style="color:var(--text-muted)">Será criada uma ficha na aba Clientes com a etiqueta Dativo.</small>
    ${field('Cliente já cadastrado', 'client_id', { options: [{ v: '', t: '— criar nova ficha —' }, ...clients.data.map((c) => ({ v: c.id, t: c.name }))] })}
    <div id="new-client-fields">
      ${field('Nome do assistido *', 'assisted_name')}
      <div class="form-row">${field('CPF', 'client_cpf')}${field('Telefone', 'client_phone')}</div>
      ${field('E-mail', 'client_email', { type: 'email' })}
    </div>
    <hr style="border:none;border-top:1px solid var(--border)">
    <strong style="color:var(--navy);font-size:13px">Dados da nomeação</strong>
    ${field('Comarca *', 'comarca')}
    <div class="form-row">${field('Nº do processo', 'process_number')}${field('Vara', 'vara')}</div>
    <div class="form-row">${field('Área', 'area', { options: DATIVE_AREAS })}${field('Data da nomeação *', 'nomeacao_date', { type: 'date' })}</div>
    ${field('Assunto (aparece como etiqueta)', 'assunto', { placeholder: 'ex.: tráfico de drogas, divórcio litigioso, furto' })}
    ${field('Valor estimado (R$)', 'estimated_value', { type: 'number' })}
    <button type="submit" class="btn-primary">Cadastrar demanda</button>
  </form>`);

  // Se escolher cliente existente, esconde os campos de novo cliente
  const clientSel = form.querySelector('[name=client_id]');
  const newFields = form.querySelector('#new-client-fields');
  clientSel.onchange = () => { newFields.style.display = clientSel.value ? 'none' : 'block'; };

  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    if (!body.client_id) delete body.client_id;
    try { await api('/api/dative/cases', { method: 'POST', body: JSON.stringify(body) });
      closeModal(); toast('Demanda cadastrada e ficha do cliente criada'); onSave(); } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Nova demanda dativa', form);
}

// Faixa com as 8 etapas do pagamento, a atual destacada e o próximo passo com o link.
function datFluxoHtml(d) {
  if (d.status === 'recusada' || !d.fluxo) return '';
  const fl = d.fluxo;
  const passos = DATIVE_STATUS.filter(([st]) => st !== 'indeferida');
  const itens = passos.map(([st, rot], i) => {
    const n = i + 1;
    const negado = d.status === 'indeferida' && st === 'deferida';
    const cls = negado ? 'negado atual' : n < fl.posicao ? 'feito' : n === fl.posicao ? 'atual' : '';
    const nome = negado ? 'Indeferida' : rot.replace(/^\d · /, '').split(' — ')[0];
    return `<li class="${cls}"${cls.includes('atual') ? ' aria-current="step"' : ''} title="${esc(rot)}"><span class="dat-fluxo-n">${n < fl.posicao && !negado ? '✓' : n}</span><span class="dat-fluxo-t">${esc(nome)}</span></li>`;
  }).join('');
  const prox = fl.proximo
    ? `<span><strong>Próximo passo:</strong> ${esc(fl.proximo.acao)}${fl.dias_na_etapa != null ? ` <small>· ${fl.dias_na_etapa} ${plural(fl.dias_na_etapa, 'dia(s)', { semNumero: true })} nesta etapa</small>` : ''}</span>`
    : '<span><strong>Pagamento recebido.</strong></span>';
  const botoes = [
    fl.proximo && fl.proximo.link ? `<a class="btn-sm" href="${fl.proximo.link}" target="_blank" rel="noopener">Abrir ${datNomeDoLink(fl.proximo.link)} ↗</a>` : '',
    // Link de consulta direta do protocolo (Jessica, 26/11/2026); só http/https.
    d.eflow_link && /^https?:\/\//i.test(d.eflow_link) ? `<a class="btn-sm" id="dat-abrir-consulta" href="${esc(d.eflow_link)}" target="_blank" rel="noopener noreferrer" title="${esc(d.eflow_link)}">Consultar protocolo ↗</a>` : '',
    d.eflow_protocolo && ['protocolada', 'deferida', 'indeferida'].includes(d.status) ? `<button type="button" class="btn-sm" id="dat-copiar-protocolo" title="Copia o código para colar na busca do e-Docs">Copiar protocolo ${esc(d.eflow_protocolo)}</button>` : '',
    d.status === 'a_receber' ? '<button type="button" class="btn-gold btn-sm" id="dat-baixa">Recebi no banco — dar baixa</button>' : '',
  ].filter(Boolean).join('');
  return `<section id="dat-fluxo" class="dat-fluxo" aria-label="Caminho do pagamento">
    <ol>${itens}</ol>
    <div class="dat-fluxo-prox">${prox}${botoes ? `<div class="dat-fluxo-acoes">${botoes}</div>` : ''}</div>
    ${d.status === 'indeferida' && d.decisao_pagamento_motivo ? `<small style="color:var(--red,#c0392b)">Motivo: ${esc(d.decisao_pagamento_motivo)}</small>` : ''}
  </section>`;
}

function datLigarFluxo(form, d, id, onSave) {
  const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  // Preencheu o passo e a data está vazia: a data vira hoje (dá para trocar).
  const dataJunto = (campo, data) => {
    const c = form.querySelector(`[name=${campo}]`); const dt = form.querySelector(`[name=${data}]`);
    if (c && dt) c.addEventListener('change', () => { if (c.value.trim() && !dt.value) dt.value = hoje(); });
  };
  dataJunto('eflow_protocolo', 'eflow_protocolo_date');
  dataJunto('decisao_pagamento', 'decisao_pagamento_date');
  // Colou o link de consulta (…/e/2026-509JVP) com o código vazio: o código vem do link.
  const link = form.querySelector('[name=eflow_link]'); const cod = form.querySelector('[name=eflow_protocolo]');
  if (link && cod) link.addEventListener('change', () => {
    const m = link.value.trim().match(/\/e\/([A-Za-z0-9-]{4,80})\/?$/);
    if (m && !cod.value.trim()) { cod.value = m[1]; cod.dispatchEvent(new Event('change')); }
  });
  const decisao = form.querySelector('[name=decisao_pagamento]');
  const motivo = form.querySelector('#dat-motivo-wrap');
  if (decisao && motivo) decisao.addEventListener('change', () => { motivo.hidden = decisao.value !== 'indeferido'; });
  const copiar = form.querySelector('#dat-copiar-protocolo');
  if (copiar) copiar.onclick = async () => {
    try { await navigator.clipboard.writeText(d.eflow_protocolo); toast('Protocolo copiado: cole na busca do e-Docs'); }
    catch { toast('Não deu para copiar: ' + d.eflow_protocolo, 'error'); }
  };
  const baixa = form.querySelector('#dat-baixa');
  if (baixa) baixa.onclick = () => datDarBaixaModal({ ...d, id }, onSave);
}

// "Recebi no banco": registra o recebimento (hoje) e a demanda vira Recebida.
// Usado na ficha da demanda e na lista da Sefaz da aba Recebimentos.
function datDarBaixaModal(d, onSave) {
  const sugerido = Number(d.arbitrated_value ?? d.estimated_value) || '';
  const bf = el(`<form class="form-grid">
    <p style="font-size:13px;color:var(--text-muted)">Registra o recebimento com a data de hoje e a demanda passa para <strong>Recebida</strong>.</p>
    ${field('Valor recebido (R$)', 'valor', { type: 'number', value: sugerido })}
    <button type="submit" class="btn-primary">Dar baixa</button>
  </form>`);
  bf.onsubmit = async (e) => {
    e.preventDefault();
    const valor = Number(bf.querySelector('[name=valor]').value);
    if (!(valor > 0)) { toast('Informe o valor recebido', 'error'); return; }
    try {
      await api(`/api/dative/cases/${d.id}/receber`, { method: 'PATCH', body: JSON.stringify({ valor }) });
      toast('Baixa registrada'); closeModal(); onSave();
    } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Recebi no banco', bf);
}

async function dativeCaseDetail(id, onSave) {
  const d = await api('/api/dative/cases/' + id);
  // Audiências: clicáveis para editar (o valor do ato pode vir a mais ou a menos).
  const hearings = (d.hearings || []).map((h) => `<div class="mini-row" data-hedit="${h.id}" style="padding:6px 0;cursor:pointer" title="Clique para editar"><span>${fmtDate(h.hearing_date)} · ${esc(h.type || '')} <small>${esc(h.comarca || '')}</small></span><span><strong>${money(h.act_value)}</strong> ${badge(h.status)} ${svgIcon('edit', 'ic-xs')}</span></div>`).join('') || '<small style="color:var(--text-muted)">Sem audiências</small>';
  const relatos = (d.relatos || []).map((r) => `<div class="mini-row" style="padding:6px 0;display:block"><small style="color:var(--text-muted)">${fmtDate(r.created_at)} · ${esc(r.user_name || '')}</small><div style="font-size:13px;margin-top:2px">${esc(r.text)}</div></div>`).join('') || '<small style="color:var(--text-muted)">Sem relatos ainda</small>';

  const dinput = d.nomeacao_date ? String(d.nomeacao_date).slice(0, 10) : '';
  const recusaHtml = d.status === 'recusada'
    ? `<div style="border:1px solid var(--red,#c0392b);background:#fdeceb;border-radius:var(--radius);padding:14px 16px">
        <strong style="color:var(--red,#c0392b)">Nomeação recusada${d.rejected_at ? ' · ' + fmtDate(d.rejected_at) : ''}</strong>
        <div style="margin-top:8px;font-size:13px"><strong>Motivo:</strong> ${esc(d.rejection_reason || '—')}</div>
        <button type="button" class="btn-sm" id="dat-revert-rejection" style="margin-top:10px">Reverter recusa</button>
      </div>`
    : '';
  const form = el(`<div class="form-grid">
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      ${d.case_id
        ? `<button type="button" class="btn-sm" id="dat-ver-esteira" style="border-color:var(--green);color:var(--green)">✓ Na esteira de produção — abrir</button>`
        : `<button type="button" class="btn-gold btn-sm" id="dat-mover-esteira">Mover para a esteira de produção</button>`}
      <button type="button" class="btn-sm" id="dat-add-relato">+ Incluir relato</button>
      <button type="button" class="btn-sm" id="dat-gerar-aceite">Gerar aceite de nomeação</button>
      ${d.process_number ? `<button type="button" class="btn-sm" id="dat-extrair-ia" title="Preenche juízo/Id da decisão/qualificação da parte a partir da movimentação já monitorada — só o que ainda estiver vazio">${svgIcon('ia')} Extrair da movimentação (IA)</button>` : ''}
      ${d.status !== 'recusada' ? `<button type="button" class="btn-sm" id="dat-recusar" style="color:var(--red,#c0392b);border-color:var(--red,#c0392b)">Recusar nomeação</button>` : ''}
    </div>
    ${recusaHtml}
    ${datFluxoHtml(d)}
    <strong style="color:var(--navy);font-size:13px">Dados da demanda — edite o que precisar</strong>
    ${field('Comarca *', 'comarca', { value: d.comarca || '' })}
    <div class="form-row">${field('Nº do processo', 'process_number', { value: d.process_number || '' })}${field('Vara', 'vara', { value: d.vara || '' })}</div>
    ${field('Assistido', 'assisted_name', { value: d.assisted_name || '' })}
    <div class="form-row">${field('Área', 'area', { value: d.area, options: DATIVE_AREAS })}${field('Data da nomeação *', 'nomeacao_date', { type: 'date', value: dinput })}</div>
    ${field('Assunto (etiqueta)', 'assunto', { value: d.assunto || '', placeholder: 'ex.: tráfico de drogas, divórcio litigioso, furto' })}
    <div class="form-row">${field('Valor estimado (R$)', 'estimated_value', { type: 'number', value: d.estimated_value ?? 0 })}${d.status === 'recusada' ? '' : field('Etapa', 'status', { value: d.status, options: DATIVE_STATUS_OPTS })}</div>
    ${field('Observações', 'notes', { value: d.notes || '', type: 'textarea' })}
    ${d.status === 'recusada' ? '' : `<hr style="border:none;border-top:1px solid var(--border)">
    <strong style="color:var(--navy);font-size:13px">Caminho do pagamento — registre cada passo</strong>
    <small style="color:var(--text-muted)">Ao preencher um passo e salvar, a etapa avança sozinha.</small>
    <div class="form-row">${field('Data do aceite', 'aceite_date', { type: 'date', value: datDateInputValue(d.aceite_date) })}${field('Data da certidão', 'certidao_date', { type: 'date', value: datDateInputValue(d.certidao_date) })}</div>
    <div class="form-row">${field('Protocolo do e-Flow (código)', 'eflow_protocolo', { value: d.eflow_protocolo || '', maxlength: 80 })}${field('Data do protocolo', 'eflow_protocolo_date', { type: 'date', value: datDateInputValue(d.eflow_protocolo_date) })}</div>
    ${field('Link de consulta (sai junto com o protocolo)', 'eflow_link', { type: 'url', value: d.eflow_link || '', maxlength: 500 })}
    <div class="form-row">${field('Decisão no e-Docs', 'decisao_pagamento', { value: d.decisao_pagamento || '', options: [{ v: '', t: '— aguardando —' }, { v: 'deferido', t: 'Deferido' }, { v: 'indeferido', t: 'Indeferido' }] })}${field('Data da decisão', 'decisao_pagamento_date', { type: 'date', value: datDateInputValue(d.decisao_pagamento_date) })}</div>
    <div id="dat-motivo-wrap"${d.decisao_pagamento === 'indeferido' ? '' : ' hidden'}>${field('Motivo do indeferimento', 'decisao_pagamento_motivo', { value: d.decisao_pagamento_motivo || '', maxlength: 500 })}</div>
    <div class="form-row">${field('Saiu na lista da Sefaz em', 'sefaz_lista_date', { type: 'date', value: datDateInputValue(d.sefaz_lista_date) })}${field('Lista (nº ou referência)', 'sefaz_lista_ref', { value: d.sefaz_lista_ref || '', maxlength: 120 })}</div>`}
    <button class="btn-primary" id="dat-save">Salvar alterações</button>
    <hr style="border:none;border-top:1px solid var(--border)">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
      <strong style="font-size:13px">Relatos (atualizações registradas)</strong>
      <button type="button" class="btn-sm" data-dat-add="relato">+ Incluir relato</button>
    </div>
    <div>${relatos}</div>
    <hr style="border:none;border-top:1px solid var(--border)">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
      <strong style="font-size:13px">Audiências (clique para editar o valor/data)</strong>
      <button type="button" class="btn-sm" data-dat-add="audiencia">+ Incluir audiência</button>
    </div>
    <div>${hearings}</div>
    <hr style="border:none;border-top:1px solid var(--border)">
    <div id="dat-docs-slot"></div>
  </div>`);

  form.querySelector('#dat-save').onclick = async () => {
    const g = (n) => form.querySelector(`[name=${n}]`)?.value;
    const body = {
      comarca: g('comarca'), process_number: g('process_number'), vara: g('vara'),
      assisted_name: g('assisted_name'), area: g('area'), nomeacao_date: g('nomeacao_date') || null,
      assunto: g('assunto'), estimated_value: g('estimated_value'), status: g('status'), notes: g('notes'),
    };
    for (const n of ['aceite_date', 'certidao_date', 'eflow_protocolo', 'eflow_link', 'eflow_protocolo_date', 'decisao_pagamento',
      'decisao_pagamento_date', 'decisao_pagamento_motivo', 'sefaz_lista_date', 'sefaz_lista_ref']) {
      if (form.querySelector(`[name=${n}]`)) body[n] = g(n);
    }
    try { await api('/api/dative/cases/' + id, { method: 'PUT', body: JSON.stringify(body) });
      closeModal(); toast('Demanda atualizada'); onSave(); } catch (e) { toast(e.message, 'error'); }
  };
  datLigarFluxo(form, d, id, onSave);
  form.querySelectorAll('[data-hedit]').forEach((row) => {
    row.onclick = () => {
      const h = (d.hearings || []).find((x) => String(x.id) === row.dataset.hedit);
      if (h) dativeHearingEditForm(() => dativeCaseDetail(id, onSave), h);
    };
  });
  const moverBtn = form.querySelector('#dat-mover-esteira');
  if (moverBtn) moverBtn.onclick = async () => {
    if (!await uiConfirm('Mover esta demanda para a esteira de produção? Isso cria um caso vinculado ao assistido, com o SLA de produção contando a partir de agora.')) return;
    try {
      await api(`/api/dative/cases/${id}/mover-esteira`, { method: 'POST', body: '{}' });
      toast('Movida para a esteira de produção'); closeModal(); dativeCaseDetail(id, onSave);
    } catch (e) { toast(e.message, 'error'); }
  };
  const verEsteiraBtn = form.querySelector('#dat-ver-esteira');
  if (verEsteiraBtn) verEsteiraBtn.onclick = () => { closeModal(); caseDetail(d.case_id, onSave); };
  const recusarBtn = form.querySelector('#dat-recusar');
  if (recusarBtn) recusarBtn.onclick = () => {
    const rf = el(`<form class="form-grid">
      <p style="font-size:13px;color:var(--text-muted)">A demanda vai para o status <strong>Recusada</strong> e fica travada — só volta usando "Reverter recusa".</p>
      <label>Motivo da recusa *<textarea name="reason" rows="3" required placeholder="Por que esta nomeação está sendo recusada?"></textarea></label>
      <button type="submit" class="btn-primary" style="background:var(--red,#c0392b);border-color:var(--red,#c0392b)">Recusar nomeação</button>
    </form>`);
    rf.onsubmit = async (e) => {
      e.preventDefault();
      const reason = rf.querySelector('[name=reason]').value.trim();
      if (!reason) { toast('Informe o motivo da recusa', 'error'); return; }
      const btn = rf.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Recusando…';
      try {
        await api(`/api/dative/cases/${id}/reject`, { method: 'POST', body: JSON.stringify({ reason }) });
        closeModal(); toast('Nomeação recusada'); onSave();
      } catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = 'Recusar nomeação'; }
    };
    openModal('Recusar nomeação dativa', rf);
  };
  const revertRecusaBtn = form.querySelector('#dat-revert-rejection');
  if (revertRecusaBtn) revertRecusaBtn.onclick = async () => {
    if (!await uiConfirm('Reverter a recusa? A demanda volta para o status em que estava antes.')) return;
    try {
      await api(`/api/dative/cases/${id}/reject/revert`, { method: 'POST', body: '{}' });
      toast('Recusa revertida'); closeModal(); onSave();
    } catch (err) { toast(err.message || 'Erro ao reverter a recusa', 'error'); }
  };
  const incluirRelato = async () => {
    const texto = await uiPrompt('Relato / atualização:');
    if (!texto || !texto.trim()) return;
    try {
      await api(`/api/dative/cases/${id}/relatos`, { method: 'POST', body: JSON.stringify({ text: texto.trim() }) });
      toast('Relato registrado'); closeModal(); dativeCaseDetail(id, onSave);
    } catch (e) { toast(e.message, 'error'); }
  };
  const addRelatoBtn = form.querySelector('#dat-add-relato');
  if (addRelatoBtn) addRelatoBtn.onclick = incluirRelato;
  form.querySelector('[data-dat-add=relato]').onclick = incluirRelato;
  form.querySelector('[data-dat-add=audiencia]').onclick = () =>
    dativeHearingForm(() => dativeCaseDetail(id, onSave), d);
  const extrairIaBtn = form.querySelector('#dat-extrair-ia');
  if (extrairIaBtn) extrairIaBtn.onclick = async () => {
    extrairIaBtn.disabled = true; extrairIaBtn.textContent = 'Extraindo…';
    try {
      const r = await api(`/api/dative/cases/${id}/extrair-ia`, { method: 'POST', body: '{}' });
      if (r.extraido) { toast('Dados extraídos e preenchidos'); closeModal(); dativeCaseDetail(id, onSave); }
      else { toast(r.message || 'Nada novo encontrado', 'error'); extrairIaBtn.disabled = false; extrairIaBtn.textContent = 'Extrair da movimentação (IA)'; }
    } catch (e) { toast(e.message, 'error'); extrairIaBtn.disabled = false; extrairIaBtn.textContent = 'Extrair da movimentação (IA)'; }
  };
  const gerarAceiteBtn = form.querySelector('#dat-gerar-aceite');
  if (gerarAceiteBtn) gerarAceiteBtn.onclick = async () => {
    if (!d.client_id) { toast('Informe e salve o assistido antes de gerar o aceite', 'error'); return; }
    // Quando a demanda foi detectada automaticamente (origem = auto_djen), d.juizo/
    // d.decisao_id/d.qualificacao_parte já vêm preenchidos pela extração por IA —
    // o campo só existe pra advogada conferir/corrigir, não pra digitar do zero.
    const juizoBase = d.juizo || [d.vara, d.comarca ? `de ${d.comarca}` : ''].filter(Boolean).join(' ');
    const juizoSugerido = d.juizo ? d.juizo.replace(/\s+/g, ' ').trim() : (juizoBase ? `DO ${juizoBase.toUpperCase()}` : '');
    const gform = el(`<form class="form-grid">
      ${field('Juízo (ex.: "DO 1º JUIZADO ESPECIAL CÍVEL DE CARIACICA/ES")', 'dativo_juizo', { value: juizoSugerido })}
      ${field('Id da decisão que fez a nomeação (número do Id do documento nos autos)', 'dativo_decisao_id', { value: d.decisao_id || '' })}
      ${field('Qualificação da parte assistida (ex.: requerente/recorrida, réu, autora)', 'dativo_parte', { value: d.qualificacao_parte || '' })}
      <button type="submit" class="btn-primary">Gerar documento</button>
    </form>`);
    gform.onsubmit = async (e) => {
      e.preventDefault();
      const b = Object.fromEntries(new FormData(gform));
      if (!b.dativo_decisao_id || !b.dativo_decisao_id.trim()) { toast('Informe o Id da decisão de nomeação', 'error'); return; }
      try {
        const templates = await api('/api/documents/templates');
        const tpl = templates.find((t) => t.name === 'Aceite de Nomeação Dativa');
        if (!tpl) { toast('Modelo "Aceite de Nomeação Dativa" não encontrado', 'error'); return; }
        const doc = await api('/api/documents/generate', {
          method: 'POST',
          body: JSON.stringify({
            template_id: tpl.id, client_id: d.client_id, numero_processo: d.process_number || '',
            extra: { dativo_juizo: b.dativo_juizo, dativo_decisao_id: b.dativo_decisao_id, dativo_parte: b.dativo_parte, dativo_comarca: d.comarca || '' },
          }),
        });
        closeModal(); toast('Aceite gerado'); docViewer(doc.id, () => dativeCaseDetail(id, onSave));
      } catch (err) { toast(err.message, 'error'); }
    };
    openModal('Gerar aceite de nomeação', gform);
  };
  const docsSection = await dativeDocsSection(id, d.client_id, () => dativeCaseDetail(id, onSave));
  form.querySelector('#dat-docs-slot').replaceWith(docsSection);
  openModal('Demanda dativa', form);
}

// `caso` (opcional): quando vem da ficha da demanda, a audiência já nasce ligada a ela.
async function dativeHearingForm(onSave, caso) {
  let demandaHtml;
  if (caso) {
    demandaHtml = `<input type="hidden" name="dative_case_id" value="${esc(String(caso.id))}">
      <small style="color:var(--text-muted)">Demanda: ${esc(caso.comarca || '')} — ${esc(caso.assisted_name || caso.process_number || String(caso.id))}</small>`;
  } else {
    const cases = await api('/api/dative/cases');
    if (!cases.length) { toast('Cadastre uma demanda antes', 'error'); return; }
    demandaHtml = field('Demanda *', 'dative_case_id', { options: cases.map((c) => ({ v: c.id, t: `${c.comarca} — ${c.assisted_name || c.process_number || c.id}` })) });
  }
  const form = el(`<form class="form-grid">
    ${demandaHtml}
    <div class="form-row">${field('Data/hora *', 'hearing_date', { type: 'datetime-local' })}${field('Tipo', 'type')}</div>
    <div class="form-row">${field('Comarca', 'comarca', { value: caso?.comarca || '' })}${field('Valor do ato (R$)', 'act_value', { type: 'number' })}</div>
    <button type="submit" class="btn-primary">Agendar audiência</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    try { await api('/api/dative/hearings', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      closeModal(); toast('Audiência registrada'); onSave(); } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Nova audiência', form);
}

async function dativePaymentForm(onSave) {
  const cases = await api('/api/dative/cases');
  const form = el(`<form class="form-grid">
    ${field('Referência (ex: lote março/2026)', 'reference')}
    ${field('Demanda (opcional)', 'dative_case_id', { options: [{ v: '', t: '— geral —' }, ...cases.map((c) => ({ v: c.id, t: c.comarca }))] })}
    <div class="form-row">${field('Valor (R$) *', 'value', { type: 'number' })}${field('Data prevista', 'expected_date', { type: 'date' })}</div>
    ${field('Data de recebimento (se já recebido)', 'received_date', { type: 'date' })}
    <button type="submit" class="btn-primary">Registrar</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    if (!body.dative_case_id) delete body.dative_case_id;
    try { await api('/api/dative/payments', { method: 'POST', body: JSON.stringify(body) });
      closeModal(); toast('Recebimento registrado'); onSave(); } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Registrar recebimento do Estado', form);
}

async function dativeCaseEditForm(onSave, d) {
  const form = el(`<form class="form-grid">
    <strong style="color:var(--navy);font-size:13px">Editar demanda dativa</strong>
    ${field('Nome do assistido *', 'assisted_name', { value: d?.assisted_name || '' })}
    ${field('Comarca *', 'comarca', { value: d?.comarca || '' })}
    <div class="form-row">${field('N&ordm; do processo', 'process_number', { value: d?.process_number || '' })}${field('Vara', 'vara', { value: d?.vara || '' })}</div>
    <div class="form-row">${field('&Aacute;rea', 'area', { value: d?.area || 'outro', options: DATIVE_AREAS })}${field('Data da nomea&ccedil;&atilde;o', 'nomeacao_date', { type: 'date', value: datDateInputValue(d?.nomeacao_date) })}</div>
    <div class="form-row">${field('Valor estimado (R$)', 'estimated_value', { type: 'number', value: d?.estimated_value ?? '' })}${d?.status === 'recusada'
      ? `<label>Status<select disabled><option>Recusada</option></select><small style="color:var(--text-muted)">Nomeação recusada — abra "Abrir" pra ver o motivo ou reverter</small></label>`
      : field('Etapa', 'status', { value: d?.status || 'nomeada', options: DATIVE_STATUS_OPTS })}</div>
    ${field('Observa&ccedil;&otilde;es', 'notes', { type: 'textarea', value: d?.notes || '' })}
    <button type="submit" class="btn-primary">Salvar altera&ccedil;&otilde;es</button>
    <button type="button" class="btn-sm" id="dcase-del" style="color:var(--red);border-color:var(--red)">Excluir demanda</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    try { await api('/api/dative/cases/' + d.id, { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      closeModal(); toast('Demanda atualizada'); onSave(); } catch (err) { toast(err.message, 'error'); }
  };
  form.querySelector('#dcase-del').onclick = async () => {
    if (!(await uiConfirm(`Excluir a demanda de "${d.assisted_name || d.comarca}"? Audiências dela também somem — não dá pra desfazer.`))) return;
    try { await api('/api/dative/cases/' + d.id, { method: 'DELETE' }); closeModal(); toast('Demanda excluída'); onSave(); }
    catch (err) { toast(err.message, 'error'); }
  };
  openModal('Editar demanda dativa', form);
}

// Edita uma audiência já lançada (demanda, data, tipo, comarca, valor, status, observações).
// Ordem dos parâmetros: (onSave, h). Até 16/10/2026 havia uma 2ª função com o
// mesmo nome e a ordem trocada; o navegador ficava só com esta, e a edição pela
// ficha da demanda gravava em "/hearings/undefined" (achado pelo lint).
async function dativeHearingEditForm(onSave, h) {
  if (!h) return;
  const cases = await api('/api/dative/cases');
  const form = el(`<form class="form-grid">
    ${field('Demanda *', 'dative_case_id', { value: h?.dative_case_id || '', options: cases.map((c) => ({ v: c.id, t: `${c.comarca} &mdash; ${c.assisted_name || c.process_number || c.id}` })) })}
    <div class="form-row">${field('Data/hora *', 'hearing_date', { type: 'datetime-local', value: datDateTimeInputValue(h?.hearing_date) })}${field('Tipo', 'type', { value: h?.type || '' })}</div>
    <div class="form-row">${field('Comarca', 'comarca', { value: h?.comarca || '' })}${field('Valor do ato (R$)', 'act_value', { type: 'number', value: h?.act_value ?? '' })}</div>
    ${field('Status', 'status', { value: h?.status || 'agendada', options: [['agendada','Agendada'],['realizada','Realizada'],['adiada','Adiada'],['cancelada','Cancelada']].map(([v,t])=>({v,t})) })}
    ${field('Observa&ccedil;&otilde;es', 'notes', { type: 'textarea', value: h?.notes || '' })}
    <button type="submit" class="btn-primary">Salvar altera&ccedil;&otilde;es</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    try { await api('/api/dative/hearings/' + h.id, { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      closeModal(); toast('Audi&ecirc;ncia atualizada'); onSave(); } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Editar audi&ecirc;ncia', form);
}

async function dativePaymentEditForm(onSave, p) {
  if (!p) return;
  const cases = await api('/api/dative/cases');
  const form = el(`<form class="form-grid">
    ${field('Refer&ecirc;ncia (ex: lote mar&ccedil;o/2026)', 'reference', { value: p?.reference || '' })}
    ${field('Demanda (opcional)', 'dative_case_id', { value: p?.dative_case_id || '', options: [{ v: '', t: '&mdash; geral &mdash;' }, ...cases.map((c) => ({ v: c.id, t: `${c.comarca}${c.assisted_name ? ' &mdash; ' + c.assisted_name : ''}` }))] })}
    <div class="form-row">${field('Valor (R$) *', 'value', { type: 'number', value: p?.value ?? '' })}${field('Data prevista', 'expected_date', { type: 'date', value: datDateInputValue(p?.expected_date) })}</div>
    <div class="form-row">${field('Data de recebimento', 'received_date', { type: 'date', value: datDateInputValue(p?.received_date) })}${field('Status', 'status', { value: p?.status || 'previsto', options: [['previsto','Previsto'],['recebido','Recebido']].map(([v,t])=>({v,t})) })}</div>
    ${field('Observa&ccedil;&otilde;es', 'notes', { type: 'textarea', value: p?.notes || '' })}
    <button type="submit" class="btn-primary">Salvar altera&ccedil;&otilde;es</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    if (!body.dative_case_id) body.dative_case_id = null;
    try { await api('/api/dative/payments/' + p.id, { method: 'PUT', body: JSON.stringify(body) });
      closeModal(); toast('Recebimento atualizado'); onSave(); } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Editar recebimento do Estado', form);
}
const CONTRACT_STATUS = [['rascunho','Rascunho'],['em_producao','Em produção'],['finalizado','Finalizado'],['assinado','Assinado']].map(([v,t])=>({v,t}));

async function contractForm(onSave) {
  const clients = await api('/api/clients?limit=2000');
  const form = el(`<form class="form-grid">
    ${field('Cliente', 'client_id', { options: [{ v: '', t: '— sem cliente —' }, ...clients.data.map((c) => ({ v: c.id, t: c.name }))] })}
    ${field('Título', 'title')}
    <div class="form-row">${field('Área', 'area', { options: AREAS })}${field('Valor (R$)', 'value', { type: 'number' })}</div>
    <small style="color:var(--text-muted)">O texto-base do contrato é gerado automaticamente pela área e fica editável.</small>
    <button type="submit" class="btn-primary">Criar contrato</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    if (!body.client_id) delete body.client_id;
    try { const ct = await api('/api/contracts', { method: 'POST', body: JSON.stringify(body) });
      closeModal(); onSave && onSave(); contractEditor(ct.id, onSave); } catch (err) { toast(err.message, 'error'); }
  };
  openModal('Novo contrato', form);
}

async function contractEditor(id, onSave) {
  const ct = await api('/api/contracts/' + id);
  const docs = { content: 'Contrato', procuracao_content: 'Procuração', declaracao_content: 'Declaração de Hipossuficiência' };
  // Mais de um contratante (ex.: o casal): procuração e declaração de cada um (19/10/2026).
  const lerJsonCt = (v, padrao) => { try { return (typeof v === 'string' ? JSON.parse(v || 'null') : v) || padrao; } catch { return padrao; } };
  const docsPartes = lerJsonCt(ct.documentos_partes, []);
  const primeiroNome = (n) => String(n || '').trim().split(/\s+/)[0] || 'contratante';
  let signAction = '';
  if (ct.status === 'assinado')
    signAction = `<div style="text-align:center;color:var(--green);font-weight:600">Contrato assinado · processo na esteira + honorários gerados</div>`;
  else
    signAction = `
      <label style="display:flex;gap:8px;align-items:flex-start;font-size:12.5px;margin-bottom:6px;font-weight:400"><input type="checkbox" id="ct-require-selfie" style="margin-top:3px"><span>Exigir selfie do cliente na assinatura <small style="color:var(--text-muted)">(só registro, sem comparação facial — foto do rosto é dado sensível)</small></span></label>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn-gold" id="send-sign" style="flex:1;min-width:200px">Gerar link de assinatura (cliente assina na tela)</button>
        <button class="btn-sm" id="mark-signed">Marcar assinado manual</button>
      </div>
      <div id="ct-sign-status"></div>`;

  const wrap = el(`<div class="form-grid">
    ${field('Título', 'title', { value: ct.title })}
    <div class="form-row">${field('Área', 'area', { value: ct.area, options: AREAS })}${field('Valor (R$)', 'value', { type: 'number', value: ct.value ?? '' })}</div>
    <div>Status: ${badge(ct.status)}</div>
    <div class="tabs" id="doc-tabs" style="flex-wrap:wrap">
      <button type="button" class="tab active" data-doc="content">Contrato</button>
      <button type="button" class="tab" data-doc="procuracao_content">Procuração${docsPartes.length ? ` — ${esc(primeiroNome(ct.client_name))}` : ''}</button>
      <button type="button" class="tab" data-doc="declaracao_content">Declaração${docsPartes.length ? ` — ${esc(primeiroNome(ct.client_name))}` : ''}</button>
      ${docsPartes.map((d, i) => `<button type="button" class="tab" data-doc="parte_proc_${i}">Procuração — ${esc(primeiroNome(d.nome))}</button><button type="button" class="tab" data-doc="parte_decl_${i}">Declaração — ${esc(primeiroNome(d.nome))}</button>`).join('')}
    </div>
    ${Object.keys(docs).map((k, i) => `<textarea data-field="${k}" rows="14" style="font-family:monospace;font-size:12.5px;display:${i===0?'block':'none'}">${ct[k] || ''}</textarea>`).join('')}
    ${docsPartes.map((d, i) => `<textarea data-field="parte_proc_${i}" rows="14" style="font-family:monospace;font-size:12.5px;display:none">${esc(d.procuracao || '')}</textarea><textarea data-field="parte_decl_${i}" rows="14" style="font-family:monospace;font-size:12.5px;display:none">${esc(d.declaracao || '')}</textarea>`).join('')}
    <div style="display:flex;gap:6px;flex-wrap:wrap">
      <button class="btn-gold btn-sm" id="print-all">Baixar tudo (Contrato + Procuração + Declaração)</button>
      <button class="btn-sm" data-print="content">Contrato PDF</button>
      <button class="btn-sm" data-print="procuracao_content">Procuração PDF</button>
      <button class="btn-sm" data-print="declaracao_content">Declaração PDF</button>
    </div>
    <div style="display:flex;gap:6px;flex-wrap:wrap">
      <button type="button" class="btn-gold btn-sm" id="toggle-complete">Completar informações faltantes</button>
      <button type="button" class="btn-sm" id="buscar-partes" title="Lê o que o cliente mandou no WhatsApp: se houver dados de mais de uma pessoa (ex.: o casal), os dois entram no contrato, cada um com procuração e declaração próprias. Nada é enviado.">${svgIcon('search')} Buscar contratantes na conversa</button>
      <button type="button" class="btn-sm" id="reprocess-ct">Regenerar com modelo atual</button>
    </div>
    <div id="complete-panel" class="complete-panel" style="display:none">
      <strong class="cp-grp">Dados da parte (cliente)</strong>
      ${field('Nome do cliente (corrigir se estiver errado)', 'c_nome')}
      <div class="form-row">${field('Nacionalidade', 'c_nac', { value: 'brasileiro(a)' })}${field('Profissão', 'c_prof')}</div>
      <div class="form-row">${field('CPF', 'c_cpf')}${field('E-mail', 'c_email', { type: 'email' })}</div>
      ${field('Endereço completo', 'c_end')}
      <strong class="cp-grp">Opções do contrato</strong>
      <label style="display:flex;gap:6px;align-items:center;font-size:13px;font-weight:400"><input type="checkbox" id="o_omitir_vazios" style="width:auto"> Deixar sem profissão e e-mail quando não informados (em vez de "[profissão]" e "[e-mail]")</label>
      <label style="display:flex;gap:6px;align-items:center;font-size:13px;font-weight:400"><input type="checkbox" id="o_sem_declaracao" style="width:auto"> Sem declaração de hipossuficiência (só contrato e procurações)</label>
      <label style="display:flex;gap:6px;align-items:center;font-size:13px;font-weight:400"><input type="checkbox" id="o_por_ato" style="width:auto"> Contratação por ato (contrato só deste ato + procuração, sem declaração)</label>
      <div id="o_ato_box" style="display:none">${field('Qual é o ato (ex.: audiência de instrução no processo nº ..., em 20/11/2026)', 'o_ato')}</div>
      <strong class="cp-grp">Outros contratantes (mesmo contrato, procuração e declaração próprias)</strong>
      <div id="co-lista" style="display:flex;flex-direction:column;gap:10px"></div>
      <button type="button" class="btn-sm" id="co-add" style="align-self:flex-start">+ Adicionar contratante</button>
      <strong class="cp-grp">Data e pagamento</strong>
      <div class="form-row">${field('Data', 'o_data')}${field('Forma de pagamento / parcelas', 'o_forma')}</div>
      <button type="button" class="btn-primary" id="apply-complete">Aplicar aos documentos</button>

      <label class="agree" id="menor-toggle" style="margin-top:6px">
        <input type="checkbox" id="menor-chk"> <span>Contrato de representação de <strong>MENOR</strong> (dependente)</span>
      </label>
      <div id="menor-fields" style="display:none;flex-direction:column;gap:10px">
        <strong class="cp-grp">Dados do menor representado</strong>
        ${field('Nome completo do menor', 'menor_nome')}
        <div class="form-row">${field('Data de nascimento', 'menor_nascimento', { type: 'date' })}${field('CPF do menor', 'menor_cpf')}</div>
        ${field('RG do responsável', 'responsavel_rg')}
        <div class="form-row">${field('Tipo de ação', 'tipo_acao')}${field('Parte contrária', 'parte_contraria')}</div>
        ${field('Foro (Comarca)', 'foro_cidade', { value: 'Vitória/ES' })}
        <button type="button" class="btn-gold" id="gerar-menor">Gerar contrato de representação de menor</button>
      </div>
    </div>
    <button class="btn-primary" id="save-ct">Salvar documentos</button>
    <hr style="border:none;border-top:1px solid var(--border)">
    <strong style="font-size:13px;color:var(--navy)">Assinatura via ZapSign</strong>
    <p class="sub" style="margin:2px 0 6px">Gere o link no ZapSign e cole abaixo — o sistema monta a mensagem para o cliente e marca o contrato como enviado para assinatura.</p>
    <label>Link do ZapSign<input id="zap-link" value="${ct.zapsign_link || ''}" placeholder="https://app.zapsign.com.br/..."></label>
    <div style="display:flex;gap:6px;flex-wrap:wrap">
      <button class="btn-gold btn-sm" id="zap-msg" type="button">Gerar mensagem ao cliente</button>
      <button class="btn-sm" id="zap-copy" type="button">Copiar</button>
      <button class="btn-sm" id="zap-wpp" type="button">${svgIcon('chat')} Enviar por WhatsApp</button>
    </div>
    <textarea id="zap-text" rows="8" placeholder="A mensagem orientando o cliente aparecerá aqui."></textarea>
    ${ct.status === 'assinado' ? '' : `<button class="btn-primary" id="zap-signed" type="button" style="background:var(--green)">${svgIcon('check')}Marcar como assinado (ZapSign)</button>`}
    ${signAction}
  </div>`);

  wrap.querySelectorAll('[data-print]').forEach((b) => b.onclick = () => {
    const docTitle = { content: 'Contrato', procuracao_content: 'Procuração', declaracao_content: 'Declaração de Hipossuficiência' }[b.dataset.print];
    printDoc(docTitle, wrap.querySelector(`[data-field=${b.dataset.print}]`).value);
  });
  // Documento vazio (ex.: contrato sem declaração de hipossuficiência) não entra no "Baixar tudo".
  wrap.querySelector('#print-all').onclick = () => printDocs([
    { title: 'Contrato', content: wrap.querySelector('[data-field=content]').value },
    { title: 'Procuração', content: wrap.querySelector('[data-field=procuracao_content]').value },
    { title: 'Declaração de Hipossuficiência', content: wrap.querySelector('[data-field=declaracao_content]').value },
    ...docsPartes.flatMap((d, i) => [
      { title: `Procuração — ${d.nome}`, content: wrap.querySelector(`[data-field=parte_proc_${i}]`).value },
      { title: `Declaração de Hipossuficiência — ${d.nome}`, content: wrap.querySelector(`[data-field=parte_decl_${i}]`).value },
    ]),
  ].filter((d) => String(d.content || '').trim()));

  wrap.querySelectorAll('#doc-tabs .tab').forEach((t) => t.onclick = () => {
    wrap.querySelectorAll('#doc-tabs .tab').forEach((x) => x.classList.toggle('active', x === t));
    wrap.querySelectorAll('[data-field]').forEach((ta) => ta.style.display = ta.dataset.field === t.dataset.doc ? 'block' : 'none');
  });

  const saveDocs = async (extra = {}) => {
    const body = {
      title: wrap.querySelector('[name=title]').value,
      area: wrap.querySelector('[name=area]').value,
      value: wrap.querySelector('[name=value]').value || null,
      content: wrap.querySelector('[data-field=content]').value,
      procuracao_content: wrap.querySelector('[data-field=procuracao_content]').value,
      declaracao_content: wrap.querySelector('[data-field=declaracao_content]').value,
      // Procuração e declaração de cada co-contratante, como estão na tela (editáveis).
      ...(docsPartes.length ? { documentos_partes: docsPartes.map((d, i) => ({
        nome: d.nome, cpf: d.cpf,
        procuracao: wrap.querySelector(`[data-field=parte_proc_${i}]`)?.value ?? d.procuracao,
        declaracao: wrap.querySelector(`[data-field=parte_decl_${i}]`)?.value ?? d.declaracao,
      })) } : {}),
      ...extra,
    };
    return api('/api/contracts/' + id, { method: 'PUT', body: JSON.stringify(body) });
  };

  // Completar informações faltantes (substitui os placeholders nos 3 documentos)
  wrap.querySelector('#toggle-complete').onclick = () => {
    const pnl = wrap.querySelector('#complete-panel');
    pnl.style.display = pnl.style.display === 'none' ? 'block' : 'none';
  };
  // Representação de menor: checkbox revela os campos do menor
  const menorChk = wrap.querySelector('#menor-chk');
  menorChk.onchange = () => { wrap.querySelector('#menor-fields').style.display = menorChk.checked ? 'flex' : 'none'; };
  wrap.querySelector('#gerar-menor').onclick = async () => {
    const g = (n) => wrap.querySelector(`[name=${n}]`)?.value || '';
    if (!g('menor_nome')) { toast('Informe o nome do menor', 'error'); return; }
    if (!await uiConfirm('Gerar o CONTRATO no modelo de representação de menor? O texto do contrato será substituído.')) return;
    try {
      await api(`/api/contracts/${id}/gerar-menor`, { method: 'POST', body: JSON.stringify({
        menor_nome: g('menor_nome'), menor_nascimento: g('menor_nascimento'), menor_cpf: g('menor_cpf'),
        responsavel_rg: g('responsavel_rg'), tipo_acao: g('tipo_acao'), parte_contraria: g('parte_contraria'), foro_cidade: g('foro_cidade'),
      }) });
      closeModal(); toast('Contrato de menor gerado'); onSave && onSave(); contractEditor(id, onSave);
    } catch (e) { toast(e.message, 'error'); }
  };
  try {
    const saved = JSON.parse(localStorage.getItem('escritorioInfo') || '{}');
    ['o_forma'].forEach((n) => {
      const inp = wrap.querySelector(`[name=${n}]`); if (inp && saved[n]) inp.value = saved[n];
    });
  } catch {}
  // Pré-preenche os dados da PARTE já cadastrados (lead + cliente) — sem retrabalho
  api(`/api/contracts/${id}/party`).then((pt) => {
    const set = (n, v) => { const inp = wrap.querySelector(`[name=${n}]`); if (inp && !inp.value && v) inp.value = v; };
    set('c_nome', pt.name); set('c_cpf', pt.cpf); set('c_prof', pt.profissao); set('c_end', pt.endereco); set('c_email', pt.email);
    set('o_forma', pt.forma_pagamento);
    set('responsavel_rg', pt.rg); set('tipo_acao', pt.tipo_causa);
    if (pt.dependentes && pt.dependentes.length) {
      set('menor_nome', pt.dependentes[0].nome); set('menor_cpf', pt.dependentes[0].cpf);
      menorChk.checked = true; wrap.querySelector('#menor-fields').style.display = 'flex';
    }
  }).catch(() => {});
  const dataEl = wrap.querySelector('[name=o_data]');
  if (dataEl && !dataEl.value) dataEl.value = new Date().toLocaleDateString('pt-BR');

  // Prefill com o complemento já salvo no contrato (persiste entre sessões).
  const ovMap = { c_nome: 'nome', c_nac: 'nacionalidade', c_prof: 'profissao', c_cpf: 'cpf', c_email: 'email', c_end: 'endereco', o_forma: 'forma_pagamento', o_ato: 'ato_descricao' };
  let savedOv = {};
  try { savedOv = ct.party_overrides ? (typeof ct.party_overrides === 'string' ? JSON.parse(ct.party_overrides) : ct.party_overrides) : {}; } catch {}
  Object.entries(ovMap).forEach(([fn, ok]) => { const inp = wrap.querySelector(`[name=${fn}]`); if (inp && savedOv[ok]) inp.value = savedOv[ok]; });
  // Contrato sem declaração de hipossuficiência: some com as abas e o botão da declaração.
  // Por ato (13/11/2026): marcado no contrato ou, sem marcação, o que a proposta diz.
  const porAtoCb = wrap.querySelector('#o_por_ato');
  const mostrarAto = () => { wrap.querySelector('#o_ato_box').style.display = porAtoCb.checked ? 'block' : 'none'; };
  porAtoCb.checked = savedOv.por_ato === true;
  mostrarAto();
  if (typeof savedOv.por_ato !== 'boolean') api(`/api/contracts/${id}/party`).then((pt) => {
    if (pt.por_ato_proposta) { porAtoCb.checked = true; mostrarAto(); esconderDeclaracao(); }
    const a = wrap.querySelector('[name=o_ato]'); if (a && !a.value && pt.ato_descricao) a.value = pt.ato_descricao;
  }).catch(() => {});
  function esconderDeclaracao() {
    wrap.querySelectorAll('[data-doc=declaracao_content], [data-doc^=parte_decl_], [data-print=declaracao_content]').forEach((x) => { x.style.display = 'none'; });
    wrap.querySelector('#print-all').textContent = 'Baixar tudo (Contrato + Procurações)';
  }
  if (savedOv.sem_declaracao || porAtoCb.checked) esconderDeclaracao();

  // Outros contratantes: ficam em party_overrides.co_contratantes. Entram em TODO
  // envio do complemento — o PATCH substitui o complemento inteiro, então sem isto
  // a primeira tecla digitada apagaria os co-contratantes.
  let coContratantes = Array.isArray(savedOv.co_contratantes) ? savedOv.co_contratantes.map((p) => ({ ...p })) : [];
  const CO_CAMPOS = [['nome', 'Nome completo'], ['cpf', 'CPF'], ['rg', 'RG'], ['estado_civil', 'Estado civil'], ['nacionalidade', 'Nacionalidade'], ['profissao', 'Profissão'], ['endereco', 'Endereço completo'], ['email', 'E-mail']];
  const renderCo = () => {
    const box = wrap.querySelector('#co-lista');
    box.innerHTML = coContratantes.length ? coContratantes.map((p, i) => `<div class="card" style="padding:10px" data-co="${i}">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b>Contratante ${i + 2}${p.origem === 'conversa' ? ' <small style="color:var(--text-muted);font-weight:400">(lido da conversa)</small>' : ''}</b>
          <button type="button" class="btn-ghost" data-co-del="${i}" style="color:var(--red)">Remover</button></div>
        ${p.cpf && p.cpf_valido === false ? '<p style="color:var(--red);font-size:12.5px;margin:0 0 6px">' + svgIcon('alert') + ' O CPF lido não confere no dígito verificador: confira.</p>' : ''}
        <div class="form-row" style="flex-wrap:wrap">${CO_CAMPOS.map(([k, rot]) => `<label style="flex:1;min-width:160px">${rot}<input data-co-campo="${k}" value="${esc(p[k] || '')}"></label>`).join('')}</div>
        <label style="display:flex;gap:6px;align-items:center;font-size:12.5px;font-weight:400"><input type="checkbox" data-co-campo="mesmo_endereco" ${p.mesmo_endereco ? 'checked' : ''} style="width:auto"> Mesmo endereço do titular</label>
      </div>`).join('') : '<small style="color:var(--text-muted)">Só o titular. Use "' + svgIcon('search') + ' Buscar contratantes na conversa" ou adicione à mão.</small>';
    box.querySelectorAll('[data-co]').forEach((card) => {
      const i = Number(card.dataset.co);
      card.querySelectorAll('[data-co-campo]').forEach((inp) => {
        const k = inp.dataset.coCampo;
        const atualizar = () => { coContratantes[i][k] = inp.type === 'checkbox' ? inp.checked : inp.value.trim(); };
        inp.addEventListener('input', () => { atualizar(); schedulePush(); });
        inp.addEventListener('change', () => { atualizar(); clearTimeout(pushTimer); pushComplement(true); });
      });
    });
    box.querySelectorAll('[data-co-del]').forEach((b) => b.onclick = async () => {
      if (!(await uiConfirm('Tirar este contratante do contrato? A procuração e a declaração dele também saem.'))) return;
      coContratantes.splice(Number(b.dataset.coDel), 1); renderCo(); clearTimeout(pushTimer); pushComplement(false);
    });
  };
  wrap.querySelector('#co-add').onclick = () => { coContratantes.push({ nome: '', mesmo_endereco: true }); renderCo(); };

  const collectOverrides = () => {
    const o = {};
    for (const [fn, ok] of Object.entries(ovMap)) { const v = (wrap.querySelector(`[name=${fn}]`)?.value || '').trim(); if (v) o[ok] = v; }
    o.co_contratantes = coContratantes.filter((p) => String(p.nome || '').trim());
    if (wrap.querySelector('#o_omitir_vazios')?.checked) o.omitir_vazios = true;
    if (wrap.querySelector('#o_sem_declaracao')?.checked) o.sem_declaracao = true;
    o.por_ato = !!wrap.querySelector('#o_por_ato')?.checked;
    return o;
  };
  // Opções salvas no contrato (ficam marcadas ao reabrir) — mudar uma regenera os documentos.
  [['#o_omitir_vazios', 'omitir_vazios'], ['#o_sem_declaracao', 'sem_declaracao']].forEach(([sel, k]) => {
    const cb = wrap.querySelector(sel); if (!cb) return;
    cb.checked = !!savedOv[k];
    cb.addEventListener('change', () => { clearTimeout(pushTimer); pushComplement(false).then(() => { if (k === 'sem_declaracao') { closeModal(); contractEditor(id, onSave); } }); });
  });
  porAtoCb.addEventListener('change', () => { mostrarAto(); clearTimeout(pushTimer); pushComplement(false).then(() => { closeModal(); contractEditor(id, onSave); }); });

  // Salva o complemento no servidor e regenera os 3 documentos (não se perde ao sair).
  let pushTimer = null;
  const pushComplement = async (silent) => {
    try {
      const r = await api(`/api/contracts/${id}/complement`, { method: 'PATCH', body: JSON.stringify({ overrides: collectOverrides() }) });
      ['content', 'procuracao_content', 'declaracao_content'].forEach((k) => {
        const ta = wrap.querySelector(`[data-field=${k}]`); if (ta && r[k] != null) ta.value = r[k];
      });
      const novosDocs = lerJsonCt(r.documentos_partes, []);
      novosDocs.forEach((d, i) => {
        const p = wrap.querySelector(`[data-field=parte_proc_${i}]`); if (p) p.value = d.procuracao || '';
        const q = wrap.querySelector(`[data-field=parte_decl_${i}]`); if (q) q.value = d.declaracao || '';
      });
      // Entrou ou saiu um contratante: reabre para mostrar as abas dele (só no clique, nunca no meio da digitação).
      // (sem saveDocs aqui: ele mandaria a lista ANTIGA de documentos por cima da nova)
      if (!silent && novosDocs.length !== docsPartes.length) { closeModal(); contractEditor(id, onSave); toast('Contratantes atualizados'); return; }
      if (!silent) toast('Informações salvas e documentos atualizados');
    } catch (e) { if (!silent) toast(e.message, 'error'); }
  };
  const schedulePush = () => { clearTimeout(pushTimer); pushTimer = setTimeout(() => pushComplement(true), 800); };

  // Auto-salva ao digitar (debounce) e ao sair do campo — mesmo sem clicar no botão.
  Object.keys(ovMap).forEach((fn) => {
    const inp = wrap.querySelector(`[name=${fn}]`);
    if (inp) { inp.addEventListener('input', schedulePush); inp.addEventListener('change', () => { clearTimeout(pushTimer); pushComplement(true); }); }
  });

  wrap.querySelector('#apply-complete').onclick = () => { clearTimeout(pushTimer); pushComplement(false); };
  renderCo();

  // Lê a conversa do WhatsApp e põe no contrato todas as pessoas que o cliente mandou (ex.: o casal).
  wrap.querySelector('#buscar-partes').onclick = async (ev) => {
    const b = ev.currentTarget; b.disabled = true; b.textContent = 'Lendo a conversa…';
    try {
      await saveDocs();
      const r = await api(`/api/contracts/${id}/buscar-partes`, { method: 'POST', body: '{}' });
      const nomes = (r.contratantes || []).map((c) => `${c.nome}${c.faltam && c.faltam.length ? ` (falta: ${c.faltam.join(', ').replace('profissao', 'profissão').replace('endereco', 'endereço')})` : ''}`);
      toast(r.contratantes && r.contratantes.length ? `Contratantes no contrato: ${nomes.join('; ')}` : 'A conversa não tem dados de outra pessoa.');
      closeModal(); contractEditor(id, onSave);
    } catch (e) { toast(e.message, 'error'); b.disabled = false; b.textContent = 'Buscar contratantes na conversa'; }
  };

  wrap.querySelector('#reprocess-ct').onclick = async () => {
    if (!await uiConfirm('Regenerar os 3 documentos com o modelo atual e os dados do cadastro? O texto atual será substituído.')) return;
    try { await api(`/api/contracts/${id}/reprocessar`, { method: 'POST', body: '{}' }); closeModal(); toast('Documentos regenerados'); onSave && onSave(); contractEditor(id, onSave); }
    catch (e) { toast(e.message, 'error'); }
  };

  wrap.querySelector('#save-ct').onclick = async () => {
    try { await saveDocs(); closeModal(); toast('Documentos salvos'); onSave && onSave(); } catch (e) { toast(e.message, 'error'); }
  };

  // Assinatura via ZapSign — cola o link e gera a orientação ao cliente
  const zapMsg = (link) => {
    const nome = (ct.client_name || '').split(' ')[0];
    return `Olá${nome ? ', ' + nome : ''}!\n\n`
      + `Segue o link para assinatura do seu *Contrato de Prestação de Serviços Advocatícios* (conforme a proposta aceita), da *Procuração* e da *Declaração de Hipossuficiência*:\n\n`
      + `${link}\n\n`
      + `Ao abrir o link, você verá uma prévia de todos esses documentos. Leia com atenção, vá até a última página e clique em *Continuar*. A partir daí, você poderá assinar na própria tela do celular.\n\n`
      + `Em caso de dúvidas, nosso escritório fica à sua disposição.\n— Advocacia Letícia Barros`;
  };
  wrap.querySelector('#zap-msg').onclick = async () => {
    const link = wrap.querySelector('#zap-link').value.trim();
    if (!/^https?:\/\//i.test(link)) { toast('Cole um link válido do ZapSign', 'error'); return; }
    wrap.querySelector('#zap-text').value = zapMsg(link);
    try { await saveDocs({ zapsign_link: link }); toast('Link salvo — contrato marcado como enviado para assinatura'); onSave && onSave(); }
    catch (e) { toast(e.message, 'error'); }
  };
  wrap.querySelector('#zap-copy').onclick = async () => {
    const t = wrap.querySelector('#zap-text').value || zapMsg(wrap.querySelector('#zap-link').value.trim());
    try { await navigator.clipboard.writeText(t); toast('Mensagem copiada'); }
    catch { const ta = wrap.querySelector('#zap-text'); ta.select(); document.execCommand('copy'); toast('Mensagem copiada'); }
  };
  wrap.querySelector('#zap-wpp').onclick = async (ev) => {
    const link = wrap.querySelector('#zap-link').value.trim();
    if (!/^https?:\/\//i.test(link)) { toast('Cole um link válido do ZapSign', 'error'); return; }
    if (!ct.client_phone) { toast('Cliente sem telefone cadastrado — copie a mensagem e envie manualmente', 'error'); return; }
    const text = wrap.querySelector('#zap-text').value.trim() || zapMsg(link);
    const btn = ev.currentTarget; btn.disabled = true;
    try {
      await api(`/api/whatsapp-instance/chats/${ct.client_phone.replace(/\D/g, '')}/send`, { method: 'POST', body: JSON.stringify({ text }) });
      await saveDocs({ zapsign_link: link });
      toast('Mensagem enviada pelo WhatsApp do escritório'); onSave && onSave();
    } catch (e) { toast(e.message, 'error'); }
    finally { btn.disabled = false; }
  };
  const zapSigned = wrap.querySelector('#zap-signed');
  if (zapSigned) zapSigned.onclick = async () => {
    if (!await uiConfirm('Confirmar que o cliente já assinou no ZapSign? Isso cria o processo na esteira e gera os honorários no financeiro.')) return;
    try {
      const link = wrap.querySelector('#zap-link').value.trim();
      const r = await saveDocs({ status: 'assinado', zapsign_link: link || undefined });
      closeModal(); toast('Contrato assinado! Processo criado + honorários gerados.'); onSave && onSave();
      if (r.created_case_id) { location.hash = '#cases'; }
    } catch (e) { toast(e.message, 'error'); }
  };
  const loadCtSigs = async () => {
    const box = wrap.querySelector('#ct-sign-status'); if (!box) return;
    const sigs = await api(`/api/contracts/${id}/signatures`).catch(() => []);
    box.innerHTML = sigs.length ? `<div style="margin-top:8px"><strong style="font-size:12px;color:var(--navy)">Assinaturas</strong>${sigs.map((s) => {
      const url = location.origin + '/assinar.html?token=' + s.token;
      return `<div class="mini-row"><span>${s.signer_name || 'Aguardando assinatura'} ${s.status === 'assinado' ? `<small style="color:var(--green)">· assinado (cód. ${s.verification_code})</small>` : ''}</span>
        <span>${s.status === 'assinado' ? `<a class="btn-sm" href="/verificar.html?codigo=${s.verification_code}" target="_blank">Termo</a>`
          : `<button class="btn-sm" data-copy="${url}">Copiar link</button> <a class="btn-sm" href="https://wa.me/?text=${encodeURIComponent('Assine seu contrato: ' + url)}" target="_blank">WhatsApp</a>`}</span></div>`;
    }).join('')}</div>` : '';
    box.querySelectorAll('[data-copy]').forEach((b) => b.onclick = () => { navigator.clipboard.writeText(b.dataset.copy); toast('Link copiado'); });
  };
  const sendBtn = wrap.querySelector('#send-sign');
  if (sendBtn) sendBtn.onclick = async () => {
    try {
      await saveDocs();
      const selfie = !!wrap.querySelector('#ct-require-selfie')?.checked;
      if (docsPartes.length) {
        // Vários contratantes: um link para CADA um, com nome e CPF travados. O
        // contrato só fica assinado quando todos assinarem (19/10/2026).
        const ov = lerJsonCt(ct.party_overrides, {});
        const titular = { signer_name: ov.nome || ct.client_name || null, signer_cpf: ov.cpf || null };
        for (const s of [titular, ...docsPartes.map((d) => ({ signer_name: d.nome, signer_cpf: d.cpf }))]) {
          await api(`/api/contracts/${id}/sign-request`, { method: 'POST', body: JSON.stringify({ require_selfie: selfie, signer_name: s.signer_name, signer_cpf: s.signer_cpf ? String(s.signer_cpf).replace(/\D/g, '') : null }) });
        }
        toast(`${docsPartes.length + 1} links criados, um para cada contratante. Envie cada link à pessoa certa.`);
      } else {
        await api(`/api/contracts/${id}/sign-request`, { method: 'POST', body: JSON.stringify({ require_selfie: selfie }) });
        toast('Link de assinatura criado — envie ao cliente');
      }
      loadCtSigs();
    } catch (e) { toast(e.message, 'error'); }
  };
  const signBtn = wrap.querySelector('#mark-signed');
  if (signBtn) signBtn.onclick = async () => {
    try { const r = await saveDocs({ status: 'assinado' }); closeModal();
      toast('Contrato assinado! Processo criado + honorários gerados.'); onSave && onSave();
      if (r.created_case_id) { location.hash = '#cases'; }
    } catch (e) { toast(e.message, 'error'); }
  };
  loadCtSigs();
  openModal('Produção de documentos', wrap);
}

// Mensagens do portal — lado do escritório (o cliente escreve pelo portal;
// a resposta aparece lá, registrada junto do processo, sem depender do WhatsApp).
async function portalMensagensEquipe(clientId, nome) {
  const wrap = el(`<div>
    <div id="pm-list" style="max-height:50vh;overflow:auto;padding:4px 2px"><div class="spinner"></div></div>
    <form id="pm-form" style="display:flex;gap:8px;margin-top:10px">
      <textarea name="body" rows="2" maxlength="2000" placeholder="Responder pelo portal…" style="flex:1" aria-label="Resposta pelo portal"></textarea>
      <button class="btn-gold" type="submit" style="width:auto;align-self:flex-end">Enviar</button>
    </form>
    <p class="sub" style="margin-top:6px">O cliente vê a resposta ao entrar no portal.</p></div>`);
  const carregar = async () => {
    const msgs = await api(`/api/clients/${clientId}/portal-messages`).catch(() => []);
    const box = wrap.querySelector('#pm-list');
    box.innerHTML = msgs.length ? msgs.map((m) => `<div style="margin:6px 0;display:flex;${m.from_client ? '' : 'justify-content:flex-end'}">
      <div style="max-width:80%;padding:8px 12px;border-radius:10px;background:${m.from_client ? 'var(--bg)' : 'var(--amber-bg)'}">
        <div style="white-space:pre-wrap;font-size:13.5px">${esc(m.body)}</div>
        <small style="color:var(--text-muted)">${m.from_client ? esc(nome) : esc(m.author_name || 'Escritório')} · ${fmtDate(m.created_at)}${!m.from_client && m.read_at ? ' · lida' : ''}</small></div></div>`).join('')
      : '<div class="empty">Nenhuma mensagem pelo portal ainda</div>';
    box.scrollTop = box.scrollHeight;
  };
  wrap.querySelector('#pm-form').onsubmit = async (ev) => {
    ev.preventDefault();
    const ta = ev.target.body; if (!ta.value.trim()) return;
    try { await api(`/api/clients/${clientId}/portal-messages`, { method: 'POST', body: JSON.stringify({ body: ta.value }) }); ta.value = ''; carregar(); }
    catch (e) { toast(e.message, 'error'); }
  };
  openModal(`Mensagens do portal — ${nome}`, wrap);
  carregar();
}

async function clientHistory(clientId) {
  const tl = await api(`/api/clients/${clientId}/timeline`);
  const items = tl.length ? tl.map((e) => `<div class="notif-item">
      <strong>${esc(e.description)}</strong>
      <div style="display:flex;justify-content:space-between;margin-top:4px">
        <small>${e.case_number ? 'Proc. ' + esc(e.case_number) + ' · ' : ''}${e.by_name || ''}</small>
        <small>${fmtDate(e.created_at)}</small>
      </div></div>`).join('') : '<div class="empty">Sem histórico ainda</div>';
  const wrap = el(`<div><div class="mini-list">${items}</div></div>`);
  openModal('Histórico do cliente', wrap);
}

function showClientCredentials(cred, processNumber) {
  const wrap = el(`<div class="form-grid">
    <div style="background:var(--green-bg);border-radius:10px;padding:14px">
      <strong style="color:var(--green)">Processo protocolado — nº ${processNumber}</strong>
    </div>
    <p style="font-size:14px;color:var(--text-soft)">Foi criado o acesso do cliente ao portal. <strong>Repasse estas credenciais ao cliente</strong> (WhatsApp/pessoalmente):</p>
    <div style="background:var(--surface-2);border:1px solid var(--border);border-radius:10px;padding:14px;font-family:monospace">
      <div>crm.advogadaleticiabarros.com.br</div>
      <div>Login: <strong>${cred.login}</strong></div>
      <div>Senha: <strong>${cred.password}</strong></div>
    </div>
    <small style="color:var(--text-muted)">O cliente verá o andamento do processo e o histórico no portal. Oriente-o a trocar a senha no primeiro acesso.</small>
    <button class="btn-primary" id="cred-ok">Entendi, copiei</button>
  </div>`);
  wrap.querySelector('#cred-ok').onclick = closeModal;
  openModal('Acesso do cliente gerado', wrap);
}

// sugestao (opcional): { client_id, judicial_area } — ex.: o assistido da demanda dativa com o mesmo número.
async function processForm(onSave, numeroInicial, sugestao) {
  const [clients, lawyers, tri] = await Promise.all([
    api('/api/clients?limit=2000'), api('/api/lawyers'), api('/api/processes/tribunais'),
  ]);
  const triOpts = Object.entries(tri.tribunais).map(([k, v]) => ({ v: k, t: `${v.sigla} — ${v.nome}` }));
  const form = el(`<form class="form-grid">
    ${field('Número do processo (CNJ) *', 'process_number')}
    ${field('Cliente', 'client_id', { options: [{ v:'', t:'— nenhum —' }, ...clients.data.map((c) => ({ v: c.id, t: c.name }))] })}
    ${field('Advogado responsável', 'lawyer_id', { options: lawyers.map((l) => ({ v: l.id, t: `${l.name} (OAB ${l.oab_number||'?'})` })) })}
    <div class="form-row">${field('Área', 'judicial_area', { options: AREAS })}${field('Tribunal', 'court_alias', { options: [{v:'',t:'— automático pela área —'}, ...triOpts] })}</div>
    ${field('Fonte', 'source', { options: [['datajud','DataJud (consulta automática)'],['manual','Manual']].map(([v,t])=>({v,t})) })}
    <button type="submit" class="btn-primary">Cadastrar e monitorar</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    if (!body.client_id) delete body.client_id;
    if (!body.court_alias) delete body.court_alias;
    try { await api('/api/processes', { method: 'POST', body: JSON.stringify(body) });
      closeModal(); toast('Processo cadastrado'); onSave(); } catch (err) { toast(err.message, 'error'); }
  };
  if (numeroInicial) {
    form.querySelector('[name=process_number]').value = numeroInicial;
    // Justiça do Trabalho (segmento 5 do número CNJ) → área trabalhista.
    if (String(numeroInicial).replace(/\D/g, '').charAt(13) === '5') form.querySelector('[name=judicial_area]').value = 'trabalhista';
  }
  if (sugestao) {
    if (sugestao.client_id) form.querySelector('[name=client_id]').value = String(sugestao.client_id);
    const area = form.querySelector('[name=judicial_area]');
    if (sugestao.judicial_area && [...area.options].some((o) => o.value === sugestao.judicial_area)) area.value = sugestao.judicial_area;
  }
  openModal('Monitorar processo', form);
}

async function movDetail(m, procId, onSave) {
  const full = `${m.title ? m.title + '\n\n' : ''}${m.description || ''}`.trim();
  const wrap = el(`<div class="form-grid">
    <button class="btn-sm" id="mov-back" style="align-self:flex-start">‹ Voltar ao processo</button>
    <small style="color:var(--text-muted)">${fmtDate(m.movement_date)} · ${m.source ? rotulo(m.source) : ''}</small>
    <div style="background:var(--surface-2);border:1px solid var(--border);border-radius:10px;padding:14px;white-space:pre-wrap;font-size:13.5px;line-height:1.65;max-height:52vh;overflow:auto">${(full || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</div>
    <div style="display:flex;gap:6px;flex-wrap:wrap">
      <button class="btn-sm" id="mov-copy">Copiar movimentação</button>
      <button class="btn-gold btn-sm" id="mov-resumo">Resumo para o cliente</button>
    </div>
    <div id="mov-resumo-box"></div>
  </div>`);
  wrap.querySelector('#mov-back').onclick = () => { closeModal(); processDetail(procId, onSave); };
  wrap.querySelector('#mov-copy').onclick = async () => { try { await navigator.clipboard.writeText(full); } catch {} toast('Movimentação copiada'); };
  wrap.querySelector('#mov-resumo').onclick = async () => {
    const box = wrap.querySelector('#mov-resumo-box');
    box.innerHTML = '<div class="spinner"></div>';
    try {
      const r = await api('/api/ai/generate', { method: 'POST', body: JSON.stringify({ type: 'resumo_cliente', inputs: { movimentacao: m.description || m.title || '' } }) });
      if (r.auto && r.result) {
        box.innerHTML = `<strong style="font-size:13px;color:var(--navy)">Resumo para o cliente (sem juridiquês)</strong>
          <textarea id="mr-text" rows="5" style="margin-top:6px">${r.result}</textarea>
          <div style="display:flex;gap:6px;margin-top:6px"><button class="btn-sm" id="mr-copy">Copiar</button><button class="btn-gold btn-sm" id="mr-wpp">WhatsApp</button></div>`;
        wrap.querySelector('#mr-copy').onclick = async () => { try { await navigator.clipboard.writeText(wrap.querySelector('#mr-text').value); } catch {} toast('Resumo copiado'); };
        wrap.querySelector('#mr-wpp').onclick = () => window.open('https://wa.me/?text=' + encodeURIComponent(wrap.querySelector('#mr-text').value), '_blank');
      } else {
        box.innerHTML = `<p class="sub">IA automática não configurada. Copie o texto abaixo e cole no ChatGPT/Claude para gerar o resumo:</p>
          <textarea id="mr-prompt" rows="6" style="margin-top:6px">${(r.prompt || '').replace(/</g, '&lt;')}</textarea>
          <button class="btn-sm" id="mr-pcopy" style="margin-top:6px">Copiar prompt</button>`;
        wrap.querySelector('#mr-pcopy').onclick = async () => { try { await navigator.clipboard.writeText(wrap.querySelector('#mr-prompt').value); } catch {} toast('Prompt copiado'); };
      }
    } catch (e) { box.innerHTML = `<p class="sub" style="color:var(--red)">${esc(e.message)}</p>`; }
  };
  openModal('Movimentação', wrap);
}

// Classificação, temperatura, valor da causa e partes (tribunal / DataJud).
const TEMP_PROC = { quente: ['Quente — a nosso favor', '#fde2dc', '#9b2c1c'], morno: ['Morno — sem decisão', '#fff3d6', '#8a5a00'], frio: ['Frio — contra nós', '#dcebfa', '#1d4f86'] };
const JUSTICA_PT = { estadual: 'Justiça Estadual', federal: 'Justiça Federal', trabalho: 'Justiça do Trabalho', eleitoral: 'Justiça Eleitoral', militar: 'Justiça Militar', superior: 'Tribunal Superior', outra: 'Outra' };
const INSTANCIA_PT = { juizado: 'Juizado (1º grau)', '1grau': '1º grau', turma_recursal: 'Turma Recursal', '2grau': '2º grau', superior: 'Tribunal Superior' };
function processoDadosTribunal(p) {
  const linhas = [];
  if (p.temperatura && TEMP_PROC[p.temperatura]) {
    const [txt, bg, fg] = TEMP_PROC[p.temperatura];
    linhas.push(`<div style="font-size:13px"><span style="background:${bg};color:${fg};border-radius:999px;padding:2px 10px;font-weight:600">${txt}</span>
      ${p.temperatura_decisao ? ` <small>${esc(p.temperatura_decisao)}${p.temperatura_decisao_em ? ' em ' + fmtDate(p.temperatura_decisao_em) : ''}${p.temperatura_confianca === 'media' ? ' · <span style="color:#9a5b00">conferir</span>' : ''}</small>` : ''}
      ${p.temperatura_motivo ? `<br><small style="color:var(--text-muted)">${esc(p.temperatura_motivo)}</small>` : ''}</div>`);
  }
  const classif = [JUSTICA_PT[p.justica], INSTANCIA_PT[p.instancia], p.classe, p.polo_cliente ? (p.polo_cliente === 'ativo' ? 'cliente é autora' : 'cliente é ré') : null].filter(Boolean).map(esc).join(' · ');
  if (classif) linhas.push(`<div style="font-size:12.5px">${classif}</div>`);
  if (p.orgao_julgador) linhas.push(`<div style="font-size:12.5px;color:var(--text-muted)">${esc(p.orgao_julgador)}</div>`);
  if (p.assuntos) linhas.push(`<div style="font-size:12.5px"><span style="color:var(--text-muted)">Assuntos:</span> ${esc(p.assuntos)}</div>`);
  if (Number(p.valor_causa)) linhas.push(`<div style="font-size:13px">Valor da causa: <strong>${money(p.valor_causa)}</strong></div>`);
  const POLO = { ativo: 'Polo ativo', passivo: 'Polo passivo', terceiro: 'Terceiros', outro: 'Outros' };
  const partes = Array.isArray(p.partes) ? p.partes : [];
  if (partes.length) {
    linhas.push(`<div style="font-size:12.5px;margin-top:4px"><strong>Partes</strong>${partes.map((x) => `<div style="padding:4px 0;border-top:1px solid var(--border-soft)">
      <span style="color:var(--text-muted)">${POLO[x.polo] || x.polo}:</span> <strong>${esc(x.nome)}</strong>${x.nossa_parte ? ' <span class="badge" style="background:#e3f1e5;color:#24683a">nosso cliente</span>' : ' <span class="badge">parte contrária</span>'}
      ${x.documento ? `<br><small>${x.tipo === 'juridica' ? 'CNPJ' : 'CPF'} ${esc(x.documento)}${x.rg ? ' · RG ' + esc(x.rg) : ''}${x.data_nascimento ? ' · nasc. ' + fmtDate(x.data_nascimento) : ''}</small>` : ''}
      ${x.endereco ? `<br><small style="color:var(--text-muted)">${esc(x.endereco)}</small>` : ''}</div>`).join('')}</div>`);
  } else {
    let resumo = [];
    try { resumo = typeof p.partes_json === 'string' ? JSON.parse(p.partes_json) : (p.partes_json || []); } catch { resumo = []; }
    if (resumo.length) linhas.push(`<div style="font-size:12.5px">${resumo.map((x) => `<span style="color:var(--text-muted)">${POLO[x.polo] || ''}:</span> ${esc(x.nome)}`).join('<br>')}</div>`);
  }
  if (!linhas.length) return '';
  return `<div style="background:var(--surface-2,#f6f4ef);border-radius:8px;padding:10px 12px;display:grid;gap:4px">
    ${linhas.join('')}
    <small style="color:var(--text-muted)">Dados do tribunal e do DataJud${p.classificado_em ? ', classificados em ' + fmtDate(p.classificado_em) : ''}</small>
  </div>`;
}

async function processDetail(id, onSave) {
  const p = await api('/api/processes/' + id);
  const clamp = (s) => { s = (s || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); return s.length > 150 ? s.slice(0, 150) + '…' : s; };
  const movs = (p.movements || []).map((m, i) => `<div class="mov-row" data-mi="${i}" style="padding:10px 8px;border-bottom:1px solid var(--border-soft);cursor:pointer;border-radius:8px">
    <small style="color:var(--text-muted)">${fmtDate(m.movement_date)} · ${rotulo(m.source)}</small>
    <div style="font-size:13px"><strong>${(m.title || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</strong> ${m.description ? '— ' + clamp(m.description) : ''}</div>
    <small style="color:var(--gold)">abrir na íntegra ›</small></div>`).join('') || '<p class="empty">Sem movimentações ainda</p>';
  const wrap = el(`<div class="form-grid">
    <div><strong style="font-size:17px">${esc(p.process_number)}</strong>${p.dative_case_id ? ' <span class="etiqueta escura" title="Advocacia dativa (nomeação)">Dativo</span>' : ''}${p.partner_name ? ` <span class="etiqueta" title="Processo em parceria">Parceria ${esc(p.partner_name)}</span>` : ''} <button type="button" class="btn-copy" data-copy="${esc(p.process_number)}" title="Copiar número" style="background:none;border:1px solid var(--border);border-radius:6px;cursor:pointer;padding:3px 6px;line-height:0">${svgIcon('clipboard')}</button><br>
      <small style="color:var(--text-muted)">${p.court || ''} · ${esc(p.client_name || '')}</small></div>
    <div>${badge(p.status)} ${p.judicial_area ? badge(p.judicial_area) : ''} · última sync ${p.last_sync_at ? fmtDate(p.last_sync_at) : 'nunca'}</div>
    ${processoDadosTribunal(p)}
    <button class="btn-primary" id="sync-now">Sincronizar agora</button>
    <hr style="border:none;border-top:1px solid var(--border)">
    <strong style="font-size:13px">Movimentações (${(p.movements||[]).length}) — clique para ver na íntegra</strong>
    <div style="max-height:340px;overflow-y:auto">${movs}</div>
  </div>`);
  wrap.querySelectorAll('.mov-row').forEach((row) => row.onclick = () => { const m = p.movements[Number(row.dataset.mi)]; closeModal(); movDetail(m, id, onSave); });
  wrap.querySelector('#sync-now').onclick = async () => {
    wrap.querySelector('#sync-now').textContent = 'Consultando…';
    try {
      const r = await api(`/api/processes/${id}/sync`, { method: 'POST' });
      const msg = r.status === 'nova_movimentacao' ? `${r.newMovements} ${plural(r.newMovements, 'nova(s) movimentação(ões)', { semNumero: true })}!`
        : r.status === 'sem_novidade' ? 'Sem novidades' : r.status === 'nao_encontrado' ? 'Processo não encontrado na fonte'
        : (r.message || 'Erro na consulta');
      toast(msg, r.status === 'erro' ? 'error' : 'success');
      closeModal(); processDetail(id, onSave);
    } catch (e) { toast(e.message, 'error'); wrap.querySelector('#sync-now').textContent = 'Sincronizar agora'; }
  };
  openModal('Processo monitorado', wrap);
}

async function lawyerForm(id, onSave) {
  let l = { name: 'Letícia Elias Barros', oab_number: '', oab_uf: 'ES', email: '', phone: '', monitoring_enabled: 1 };
  if (id) l = (await api('/api/lawyers')).find((x) => String(x.id) === String(id)) || l;
  const form = el(`<form class="form-grid">
    ${field('Nome *', 'name', { value: l.name })}
    <div class="form-row">${field('Número da OAB', 'oab_number', { value: l.oab_number })}${field('UF', 'oab_uf', { value: l.oab_uf })}</div>
    <div class="form-row">${field('E-mail', 'email', { value: l.email, type: 'email' })}${field('Telefone', 'phone', { value: l.phone })}</div>
    ${field('Endereço do escritório (usado nos contratos)', 'address', { value: l.address || '' })}
    <label style="flex-direction:row;align-items:center;gap:8px">
      <input type="checkbox" id="law-mon" ${l.monitoring_enabled ? 'checked' : ''} style="width:auto"> Monitoramento ativo
    </label>
    <button type="submit" class="btn-primary">Salvar</button>
  </form>`);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    body.monitoring_enabled = form.querySelector('#law-mon').checked;
    try { await api(id ? '/api/lawyers/' + id : '/api/lawyers', { method: id ? 'PUT' : 'POST', body: JSON.stringify(body) });
      closeModal(); toast('Advogado salvo'); onSave(); } catch (err) { toast(err.message, 'error'); }
  };
  openModal(id ? 'Editar advogado / OAB' : 'Novo advogado', form);
}

function formatDocHtml(text, signatures) {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  // Igual esc(), mas converte **negrito** em <strong> e _itálico_ em <em> —
  // pra textos digitados em markdown (ex.: notificações, termos de estrangeirismo)
  // renderizarem formatação de verdade em vez de mostrar os símbolos literais.
  // Padrão forense: negrito em título de peça/termo importante, itálico em
  // palavra estrangeira.
  const escBold = (s) => esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(?<![a-zà-ú0-9])_(.+?)_(?![a-zà-ú0-9])/gi, '<em>$1</em>');
  // Mapa opcional { "NOME EM CAIXA ALTA": { image, signedAt, code } } — quando
  // presente, a assinatura manuscrita de verdade entra no lugar do nome, em
  // vez do espaço/linha em branco (ver "Baixar documento assinado").
  const sigFor = (name) => signatures && signatures[String(name || '').trim().toUpperCase()];
  const fmtSignedAt = (iso) => { try { return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
  const partyHtml = (lines, comLinha) => {
    const sig = sigFor(lines[0]);
    if (sig) {
      return `<img class="sig-photo" src="${sig.image}" alt="assinatura">` +
        `<p class="sig-name"><strong>${esc(lines[0] || '')}</strong></p>` +
        lines.slice(1).map((l) => `<p class="sig-name">${esc(l)}</p>`).join('') +
        `<p class="sig-meta">Assinado eletronicamente em ${fmtSignedAt(sig.signedAt)} · cód. ${esc(sig.code || '')}</p>`;
    }
    return (comLinha ? '<div class="sig-line"></div>' : '') + lines.map((l) => `<p class="sig-name">${esc(l)}</p>`).join('');
  };
  const lines = String(text || '').split('\n');
  let html = ''; let inSig = false; let sigOpen = false; let titleDone = false; let sigBuf = []; let sigComLinha = true;
  // Até 2 assinaturas (ex.: contratante + contratada): local/data e as
  // assinaturas vão num grupo indivisível, sempre na mesma página. Com 3+ o
  // grupo poderia passar de uma página, então cada assinatura vai sozinha.
  const nSig = lines.filter((l) => /^_{5,}$/.test(l.trim()) || l.trim() === '<<ASSINATURA-SEM-LINHA>>').length;
  let grupoAberto = false;
  const abrirGrupo = () => {
    if (grupoAberto || nSig < 1 || nSig > 2) return;
    // puxa pra dentro do grupo a linha de local/data logo antes da 1ª assinatura
    const m = html.match(/<p class="body">([^<]*(\[DATA\]|\d{4})[^<]*)<\/p>((?:<div class="sp"><\/div>)*)$/);
    let data = m ? `<p class="body">${m[1]}</p>` : '';
    if (m) html = html.slice(0, html.length - m[0].length);
    // ...e o fecho ("E, por estarem justas e contratadas..."), pra assinatura nunca abrir página sozinha
    const fecho = m && html.match(/<p class="body">((?:E,? por estarem|Por estarem|Por ser a expressão)[^<]*)<\/p>((?:<div class="sp"><\/div>)*)$/i);
    if (fecho) { html = html.slice(0, html.length - fecho[0].length); data = `<p class="body">${fecho[1]}</p><div class="sp"></div>${data}`; }
    html += `<div class="sig-group">${data}`;
    grupoAberto = true;
  };
  const closeSig = () => { if (sigOpen) { html += partyHtml(sigBuf, sigComLinha) + '</div>'; sigOpen = false; sigBuf = []; } };
  // Rodapé de duas colunas SEM espaço de assinatura (ex.: notificante + advogada
  // lado a lado, quando o documento não precisa de assinatura física reservada).
  // Sintaxe no conteúdo: linha "<<LADO-A-LADO>>" abre, "<<COLUNA>>" troca de
  // coluna, e uma linha em branco fecha o bloco.
  let inCols = false; let colIdx = 0; let colBuf = [[], []];
  const closeCols = () => {
    if (!inCols) return;
    html += `<div class="cols-block"><div class="col">${partyHtml(colBuf[0], false)}</div>` +
      `<div class="col">${partyHtml(colBuf[1], false)}</div></div>`;
    inCols = false; colIdx = 0; colBuf = [[], []];
  };
  for (const raw of lines) {
    const t = raw.trim();
    if (t === '<<LADO-A-LADO>>') { closeSig(); closeCols(); inCols = true; colIdx = 0; colBuf = [[], []]; continue; }
    if (inCols) {
      if (t === '<<COLUNA>>') { colIdx = 1; continue; }
      if (!t) { closeCols(); continue; }
      colBuf[colIdx].push(t); continue;
    }
    // Linha de assinatura: abre um bloco que NÃO pode quebrar entre páginas.
    if (/^_{5,}$/.test(t)) {
      closeSig(); abrirGrupo();
      html += '<div class="sig-block"><div class="sig-spacer"></div>';
      sigOpen = true; inSig = true; sigBuf = []; sigComLinha = true; continue;
    }
    // Variante sem a linha "_____" visível (nome/OAB só centralizados) — usada
    // quando o documento não reserva espaço físico de assinatura, mas ainda
    // precisa do bloco especial pra "Enviar para assinatura" (eletrônica) funcionar.
    if (t === '<<ASSINATURA-SEM-LINHA>>') {
      closeSig(); abrirGrupo();
      html += '<div class="sig-block">';
      sigOpen = true; inSig = true; sigBuf = []; sigComLinha = false; continue;
    }
    // Dentro do bloco de assinatura: nomes/cargos (ignora linhas em branco).
    if (inSig) { if (t) sigBuf.push(t); continue; }
    if (!t) { html += '<div class="sp"></div>'; continue; }
    // Marcadores opcionais de alinhamento — só existem nos modelos que os
    // escrevem no próprio texto (ex.: Aceite de Nomeação Dativa), então não
    // mudam a renderização de nenhum documento que não os use.
    const mTituloCentro = t.match(/^<<TITULO-CENTRO>>([\s\S]*?)<<TITULO-CENTRO>>$/);
    if (mTituloCentro) { html += `<h1 class="doc-title">${esc(mTituloCentro[1])}</h1>`; titleDone = true; continue; }
    const mCentro = t.match(/^<<CENTRO>>([\s\S]*?)<<CENTRO>>$/);
    if (mCentro) { html += `<p class="centro">${escBold(mCentro[1])}</p>`; continue; }
    const mDireita = t.match(/^<<DIREITA>>([\s\S]*?)<<DIREITA>>$/);
    if (mDireita) { html += `<p class="direita">${escBold(mDireita[1])}</p>`; continue; }
    if (!titleDone && /^(CONTRATO|PROCURAÇÃO|DECLARAÇÃO|TERMO|HABILITAÇÃO|NOTIFICAÇÃO|ACEITAÇÃO)/i.test(t) && t === t.toUpperCase()) { html += `<h1 class="doc-title">${esc(t)}</h1>`; titleDone = true; continue; }
    if (/^CL[ÁA]USULA\b/i.test(t)) { html += `<p class="clause">${esc(t)}</p>`; continue; }
    const mp = t.match(/^(PAR[ÁA]GRAFO[^-]*-)\s*([\s\S]*)$/i);
    if (mp) { html += `<p class="para"><strong>${esc(mp[1])}</strong> ${escBold(mp[2])}</p>`; continue; }
    const ml = t.match(/^(CONTRATANTE|CONTRATADA|OUTORGANTE|OUTORGADO\(A\)|OUTORGADA|DECLARANTE|NOTIFICANTE|NOTIFICADA|PRIMEIRO ACORDANTE|SEGUNDO ACORDANTE):([\s\S]*)$/i);
    if (ml) { html += `<p class="party"><strong>${esc(ml[1])}:</strong>${escBold(ml[2])}</p>`; continue; }
    // Subtítulo de seção (ex.: "DA RESPONSABILIDADE DA EMPRESA") — linha curta,
    // toda maiúscula, que não caiu em nenhum padrão específico acima.
    if (titleDone && t === t.toUpperCase() && t.length <= 70 && /[A-ZÀ-Ú]/.test(t)) { html += `<p class="section-heading">${esc(t)}</p>`; continue; }
    // Citação longa/nota de rodapé: linha começando com "> " — fonte menor (10pt), recuada.
    if (/^>\s?/.test(t)) { html += `<p class="citacao">${escBold(t.replace(/^>\s?/, ''))}</p>`; continue; }
    html += `<p class="body">${escBold(t)}</p>`;
  }
  closeSig();
  closeCols();
  if (grupoAberto) html += '</div>';
  return html;
}

function docTableHtml(content, logo, signatures) {
  return `<table class="page">
      <thead><tr><td>
        <div class="lh-header">
          <div class="brand"><img src="${logo}" onerror="this.style.display='none'">
            <div><div class="name">LETÍCIA BARROS</div><div class="sub">Advocacia &amp; Consultoria</div></div></div>
          <div class="oab">OAB Nº 39.948 - ES</div>
        </div>
      </td></tr></thead>
      <tfoot><tr><td><div class="lh-foot-spacer"></div></td></tr></tfoot>
      <tbody><tr><td><div class="content">${formatDocHtml(content, signatures)}</div></td></tr></tbody>
    </table>`;
}

// Página de autenticação anexada ao final do documento assinado — mesmo
// papel timbrado, com os dados de auditoria de cada assinante (não é um
// relatório à parte: é uma página a mais dentro do mesmo PDF).
function authPageHtml(signers, logo) {
  if (!signers || !signers.length) return '';
  const fmt = (iso) => { try { return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return '—'; } };
  const fmtCpf = (cpf) => {
    const d = String(cpf || '').replace(/\D/g, '');
    return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : (cpf || '—');
  };
  const cards = signers.map((s) => {
    const geo = (s.geo_lat != null && s.geo_lng != null) ? `${s.geo_lat}, ${s.geo_lng} (±${s.geo_accuracy ?? '?'}m)` : 'não autorizada';
    return `<div class="auth-card">
      <div class="auth-card-h">
        <img class="auth-sig-thumb" src="${s.signature_image}" alt="assinatura">
        <div>
          <div class="auth-name">${esc(s.signer_name || '')}${s.party_label ? ` <span class="auth-role">— ${esc(s.party_label)}</span>` : ''}</div>
          <div class="auth-code">Código de verificação: <strong>${esc(s.verification_code || '')}</strong></div>
        </div>
      </div>
      <table class="auth-grid">
        <tr><td>CPF</td><td>${esc(fmtCpf(s.signer_cpf))}</td><td>Data/hora da assinatura</td><td>${fmt(s.signed_at)}</td></tr>
        <tr><td>E-mail</td><td>${esc(s.signer_email || '—')}</td><td>Telefone</td><td>${esc(s.signer_phone || '—')}</td></tr>
        <tr><td>IP de origem</td><td>${esc(s.signer_ip || '—')}</td><td>Geolocalização</td><td>${esc(geo)}</td></tr>
        <tr><td>Hash SHA-256</td><td colspan="3" class="auth-hash">${esc(s.doc_hash || '—')}</td></tr>
      </table>
    </div>`;
  }).join('');
  return `<div class="docwrap" style="page-break-before:always"><table class="page">
      <thead><tr><td>
        <div class="lh-header">
          <div class="brand"><img src="${logo}" onerror="this.style.display='none'">
            <div><div class="name">LETÍCIA BARROS</div><div class="sub">Advocacia &amp; Consultoria</div></div></div>
          <div class="oab">OAB Nº 39.948 - ES</div>
        </div>
      </td></tr></thead>
      <tfoot><tr><td><div class="lh-foot-spacer"></div></td></tr></tfoot>
      <tbody><tr><td><div class="content">
        <h1 class="doc-title">Autenticação Digital</h1>
        <p class="body" style="text-align:center;color:#6b6252;font-size:10.5pt;margin-top:-10px">Assinatura eletrônica avançada — Lei nº 14.063/2020 e MP 2.200-2/2001</p>
        ${cards}
      </div></td></tr></tbody>
    </table></div>`;
}

function dataExtensoHoje() {
  const meses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const d = new Date();
  return `${d.getDate()} de ${meses[d.getMonth()]} de ${d.getFullYear()}`;
}

// Impressão com papel timbrado da marca (fichas/relatórios) — elegante e consistente
// `w`, se informado, é uma janela já aberta (window.open síncrono, no clique,
// antes de qualquer await) — necessário no Safari do iPhone, que bloqueia
// window.open() quando chamado depois de uma busca de dados assíncrona.
function printBranded(docTitle, subtitle, innerHtml, w) {
  w = w || window.open('', '_blank');
  if (!w) { toast('Permita pop-ups para imprimir', 'error'); return; }
  const clean = String(innerHtml || '').replace(/var\(--[a-z0-9-]+\)/gi, '#33475b');
  const today = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
  w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(docTitle)}</title>
  <link href="https://fonts.googleapis.com/css2?family=EB+Garamond:wght@500;600&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
  <style>
    @page { margin: 1.6cm 1.8cm; }
    * { box-sizing: border-box; }
    body { font-family: 'Inter', Arial, sans-serif; font-size: 11.5pt; line-height: 1.55; color: #232323; margin: 0; max-width: 900px; }
    .lh { display: flex; align-items: center; gap: 14px; border-bottom: 2px solid #c19a4e; padding-bottom: 12px; }
    .lh img { width: 52px; height: 52px; object-fit: contain; }
    .lh .nm { font-family: 'EB Garamond', Georgia, serif; font-size: 20pt; color: #1f3047; line-height: 1; }
    .lh .sb { font-size: 8.5pt; letter-spacing: 2px; text-transform: uppercase; color: #c19a4e; font-weight: 600; margin-top: 3px; }
    h1 { font-family: 'EB Garamond', Georgia, serif; font-size: 16pt; color: #1f3047; margin: 16px 0 2px; }
    .sub { color: #6b6252; font-size: 10pt; margin-bottom: 8px; }
    h3 { font-family: 'EB Garamond', Georgia, serif; font-size: 13pt; color: #1f3047; border-bottom: 1px solid #ddd; margin: 16px 0 6px; padding-bottom: 3px; }
    div { margin: 2px 0; } small { color: #6b6252; }
    span[style*="background"] { background: #f2ead3 !important; color: #5a4a1e !important; }
    .ft { margin-top: 26px; border-top: 1px solid #ddd; padding-top: 8px; font-size: 8.5pt; color: #8a8271; display: flex; justify-content: space-between; }
    .no-print { text-align: center; margin: 18px 0; }
    @media print { .no-print, button { display: none !important; } h3, .lh { page-break-after: avoid; } }
    ${voltarBarCss()}
  </style></head>
  <body>
    ${voltarBarHtml()}
    <div class="lh"><img src="${location.origin}/logo.png" alt=""><div><div class="nm">Letícia Barros</div><div class="sb">Advocacia &amp; Consultoria</div></div></div>
    <h1>${esc(docTitle)}</h1>${subtitle ? `<div class="sub">${esc(subtitle)}</div>` : ''}
    ${clean}
    <div class="ft"><span>Documento gerado em ${today}</span><span>Advocacia Letícia Barros</span></div>
  </body></html>`);
  w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch {} }, 500);
}

function printDoc(title, content) { printDocs([{ title, content }]); }

// `w`, se informado, é uma janela já aberta sincronamente no clique (ver nota em printBranded).
function printDocs(docs, w) {
  w = w || window.open('', '_blank');
  if (!w) { toast('Permita pop-ups para gerar o PDF', 'error'); return; }
  const logo = location.origin + '/logo.png';
  const titulo = docs.length > 1 ? 'Documentos' : (docs[0] && docs[0].title) || 'Documento';
  const hoje = dataExtensoHoje(); // data da impressão/download
  const blocks = docs.map((d, i) => {
    const c = String(d.content || '').split('[DATA]').join(hoje).split('{{data_extenso}}').join(hoje);
    return `<div class="docwrap"${i > 0 ? ' style="page-break-before:always"' : ''}>${docTableHtml(c, logo, d.signatures)}</div>` +
      authPageHtml(d.authSigners, logo);
  }).join('');
  w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${titulo}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600;700&display=swap" rel="stylesheet">
    <style>
      /* Padrão ABNT/forense: A4, margens 3cm (sup./esq.) e 2cm (inf./dir.),
         fonte 12pt preta justificada, espaçamento 1,5 — usado em toda peça
         gerada pelo CRM (contrato, procuração, notificação, habilitação...). */
      @page { size: A4; margin: 3cm 2cm 2cm 3cm; }
      * { box-sizing: border-box; }
      body { font-family: 'Times New Roman', Georgia, serif; font-size: 12pt; line-height: 1.5; color: #000; margin: 0; }
      @media screen { body { background: #f5f5f5; } .page { background: #fff; max-width: 21cm; margin: 16px auto; padding: 3cm 2cm 2cm 3cm; box-shadow: 0 2px 14px rgba(0,0,0,.15); } }
      table.page { width: 100%; border-collapse: collapse; }
      thead td, tfoot td, tbody td { padding: 0; border: 0; }
      .lh-header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #B8943F; padding-bottom: 6px; margin-bottom: 18px; }
      .lh-header .brand { display: flex; align-items: center; gap: 11px; }
      .lh-header img { height: 1.4cm; width: auto; }
      .lh-header .name { font-family: 'Cormorant Garamond', serif; font-size: 22pt; font-weight: 700; color: #2b2b2b; letter-spacing: 1.5px; line-height: 1; }
      .lh-header .sub { font-size: 7.5pt; color: #B8943F; letter-spacing: 3px; text-transform: uppercase; margin-top: 3px; }
      .lh-header .oab { font-size: 9.5pt; color: #555; white-space: nowrap; letter-spacing: .5px; }
      .lh-spacer-top { height: 0.5cm; }
      /* Rodapé: position:fixed na impressão já é relativo à ÁREA da página (dentro
         das margens do @page) — por isso left/right 0 e bottom 0. Uma linha só
         (~0.6cm) e o espaço reservado no fim de cada página (tfoot) com folga, pra
         o texto quebrar de página antes de chegar no rodapé (07/10/2026). */
      .lh-foot-spacer { height: 1.4cm; }
      .lh-footer-fixed { position: fixed; bottom: 0; left: 0; right: 0; white-space: nowrap; line-height: 1.3; background: #fff; border-top: 1px solid #B8943F; padding-top: 6px; text-align: center; font-size: 8.5pt; color: #555; }
      .lh-footer-fixed .sep { color: #B8943F; margin: 0 6px; }
      .watermark { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 12cm; height: auto; opacity: 0.035; z-index: -1; }
      .content { font-size: 12pt; line-height: 1.5; color: #000; }
      .content .doc-title { text-align: center; font-size: 13.5pt; font-weight: bold; text-transform: uppercase; letter-spacing: .5px; margin: 0 0 20px; }
      .content .clause { font-weight: bold; margin: 16px 0 5px; }
      .content .section-heading { font-weight: bold; letter-spacing: .3px; margin: 18px 0 6px; }
      /* Título de cláusula nunca sozinho no pé da página. */
      .content .clause, .content .section-heading { break-after: avoid; page-break-after: avoid; }
      /* break-inside:avoid não é respeitado dentro da célula da tabela do papel
         timbrado (a assinatura saía partida entre páginas). inline-block é
         indivisível: se não couber, vai inteiro pra página seguinte. */
      .content .sig-block, .content .sig-group { display: inline-block; width: 100%; vertical-align: top; }
      .content .para { margin: 8px 0; text-align: justify; }
      .content .centro { margin: 8px 0; text-align: center; }
      .content .direita { margin: 8px 0; text-align: right; }
      .content .party { margin: 6px 0; text-align: justify; }
      .content .body { margin: 9px 0; text-align: justify; }
      /* Citação longa/nota — fonte menor (10pt), recuada, como manda o padrão forense */
      .content .citacao { font-size: 10pt; line-height: 1.4; margin: 10px 0 10px 2cm; text-align: justify; color: #000; }
      .content .sp { height: 5px; }
      /* Espaço acima da assinatura como altura fixa DENTRO do bloco (não margin-top):
         margem no topo de um elemento que cai no início de uma página impressa é
         descartada pelo motor de paginação — some exatamente quando o texto cresce
         o suficiente pra empurrar a assinatura pra página seguinte. Uma div com
         height nunca colapsa, então o espaço fica garantido em qualquer cenário. */
      .content .sig-block { break-inside: avoid; page-break-inside: avoid; text-align: center; }
      .content .sig-block .sig-spacer { height: 3cm; }
      .content .sig-line { width: 62%; margin: 0 auto 6px; border-bottom: 1px solid #333; }
      .content .sig-name { text-align: center; margin: 0; line-height: 1.5; }
      .content .sig-photo { display: block; max-width: 220px; max-height: 90px; margin: 0 auto 4px; }
      .content .sig-meta { text-align: center; margin: 3px 0 0; font-size: 8.5pt; color: #6b6252; }
      .content .cols-block { break-inside: avoid; page-break-inside: avoid; display: flex; justify-content: space-between; gap: 30px; margin-top: 28px; }
      .content .cols-block .col { flex: 1; text-align: center; }
      .content .cols-block .sig-name { line-height: 1.5; }
      /* Página de autenticação (auditoria da assinatura), anexada ao final do documento */
      .auth-card { border: 1px solid #ddd; border-radius: 8px; padding: 14px 16px; margin: 16px 0; break-inside: avoid; page-break-inside: avoid; }
      .auth-card-h { display: flex; align-items: center; gap: 14px; margin-bottom: 10px; }
      .auth-sig-thumb { max-width: 110px; max-height: 55px; border: 1px solid #eee; border-radius: 4px; background: #fff; }
      .auth-name { font-weight: bold; font-size: 12pt; }
      .auth-role { font-weight: normal; color: #B8943F; font-size: 10pt; text-transform: uppercase; letter-spacing: .3px; }
      .auth-code { font-size: 9.5pt; color: #555; margin-top: 2px; }
      .auth-grid { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
      .auth-grid td { padding: 5px 8px; border-top: 1px solid #eee; vertical-align: top; }
      .auth-grid tr td:nth-child(1), .auth-grid tr td:nth-child(3) { color: #9a8f7d; text-transform: uppercase; font-size: 8pt; letter-spacing: .3px; white-space: nowrap; width: 1%; }
      .auth-hash { font-family: monospace; font-size: 8.5pt; word-break: break-all; color: #555; }
      .docwrap + .docwrap { page-break-before: always; }
      @media print { .no-print { display: none; } .content .clause, .content .sig-line { page-break-inside: avoid; } }
      ${voltarBarCss()}
    </style></head><body>
    ${voltarBarHtml()}
    <img class="watermark" src="${location.origin}/logo-sem-fundo.png" onerror="this.onerror=null;this.src='${logo}'">
    <div class="lh-footer-fixed">(27) 99515-1402 | (44) 99101-1402<span class="sep">·</span>advogadaleticia.barros@gmail.com<span class="sep">·</span>@adv.leticiabarros2</div>
    ${blocks}
    </body></html>`);
  w.document.close();
  setTimeout(() => w.focus(), 400);
}

function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

// ── Init ──
// Copiar com um clique qualquer elemento com [data-copy] (ex.: número do processo)
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-copy]');
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  try { navigator.clipboard.writeText(b.dataset.copy); toast('Copiado: ' + b.dataset.copy); } catch { toast('Copie manualmente', 'error'); }
});
$('#login-form').onsubmit = login;

// ── Passkey (Face ID no iPhone) — login ─────────────────────────────────
// Método ADICIONAL: some sem quebrar nada se o navegador não suportar
// WebAuthn (ex.: Safari fora do modo instalado/PWA em versões antigas) —
// o formulário normal de e-mail/senha continua do lado, sempre visível.
function webauthnSupported() {
  return !!(window.PublicKeyCredential && window.SimpleWebAuthnBrowser);
}
// O iPhone só abre o Face ID se a chamada vier IMEDIATAMENTE do toque no
// botão. Antes buscávamos o desafio no servidor depois do toque — com a
// internet um pouco lenta, o Face ID "girava e voltava" pro login, sem
// mensagem (relato 02/10/2026). Agora o desafio já está pronto antes do
// toque (pedido ao abrir a tela e renovado a cada 4 min; vale 5 min).
let passkeyPronto = null;
async function prepararPasskey() {
  try {
    const r = await api('/api/auth/passkey/login/options', { method: 'POST', body: '{}' });
    passkeyPronto = { ...r, em: Date.now() };
  } catch { passkeyPronto = null; }
}
async function passkeyLogin() {
  const btn = $('#passkey-login-btn');
  const errBox = $('#login-error');
  if (errBox) errBox.textContent = '';
  if (btn) btn.disabled = true;
  try {
    // Usa o desafio já pronto (chamada imediata ao Face ID); só busca na hora se não houver.
    const pronto = passkeyPronto && Date.now() - passkeyPronto.em < 4 * 60 * 1000 ? passkeyPronto : null;
    passkeyPronto = null;
    const { options, loginToken } = pronto || await api('/api/auth/passkey/login/options', { method: 'POST', body: '{}' });
    const response = await window.SimpleWebAuthnBrowser.startAuthentication({ optionsJSON: options });
    const data = await api('/api/auth/passkey/login/verify', { method: 'POST', body: JSON.stringify({ loginToken, response }) });
    TOKEN = data.token; USER = data.user;
    guardarSessao();
    if (navForRole().includes('dashboard')) history.replaceState(null, '', '#dashboard');
    showApp();
    toast(`Entrou com Face ID como ${USER?.name || USER?.email || ''}`);
  } catch (err) {
    // Usuária cancelou o Face ID (ex.: apertou "Cancelar") — não é um erro
    // de verdade, não precisa assustar com mensagem vermelha.
    if (errBox) {
      errBox.textContent = err && err.name === 'NotAllowedError'
        ? 'O Face ID não confirmou. Toque em "Entrar com Face ID" de novo — ou use e-mail e senha.'
        : (err?.message || 'Não foi possível entrar com Face ID. Use e-mail e senha abaixo.');
    }
    prepararPasskey(); // deixa um desafio novo pronto para a próxima tentativa
  } finally { if (btn) btn.disabled = false; }
}
(function initPasskeyLoginButton() {
  const btn = $('#passkey-login-btn'); const hint = $('#passkey-login-hint');
  if (!btn || !webauthnSupported()) return;
  btn.classList.remove('hidden');
  if (hint) hint.classList.remove('hidden');
  btn.onclick = passkeyLogin;
  // Desafio pronto antes do toque, renovado enquanto a tela de login estiver aberta.
  const noLogin = () => !$('#login-view')?.classList.contains('hidden');
  if (noLogin()) prepararPasskey();
  setInterval(() => { if (noLogin() && document.visibilityState === 'visible') prepararPasskey(); }, 4 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && noLogin()) prepararPasskey(); });
})();

// Mostrar/ocultar a senha digitada (olho mágico)
const eyeBtn = $('#login-eye');
if (eyeBtn) eyeBtn.onclick = () => {
  const inp = $('#login-password');
  const mostrando = inp.type === 'text';
  inp.type = mostrando ? 'password' : 'text';
  $('#eye-open').style.display = mostrando ? '' : 'none';
  $('#eye-off').style.display = mostrando ? 'none' : '';
  inp.focus();
};

const forgotBtn = $('#forgot-link');
if (forgotBtn) forgotBtn.onclick = async () => {
  const email = ($('#login-email').value || '').trim() || await uiPrompt('Digite seu e-mail para recuperar a senha:');
  if (!email) return;
  try {
    const r = await api('/api/auth/forgot', { method: 'POST', body: JSON.stringify({ email }) });
    alert(r.message || 'Se o e-mail estiver cadastrado, você receberá um link de redefinição.');
  } catch (e) { alert('Não foi possível enviar o pedido agora. Tente novamente.'); }
};

// ── Redefinição de senha via link do e-mail (#redefinir=<token>) ────────────
(function resetViaLink() {
  const m = location.hash.match(/^#redefinir=([a-f0-9]{64})$/i);
  if (!m) return;
  const token = m[1];
  const card = document.querySelector('.login-card');
  if (!card) return;
  // Garante a tela de redefinição mesmo com sessão salva neste navegador
  TOKEN = null; USER = null;
  try { localStorage.removeItem('crm_token'); localStorage.removeItem('crm_user'); } catch { /* armazenamento indisponível */ }
  card.innerHTML = `
    <h2>Criar nova senha</h2>
    <p class="login-hint">Escolha a sua nova senha de acesso (mínimo de 10 caracteres, misturando maiúsculas, minúsculas, números e símbolos)</p>
    <form id="reset-form">
      <label>Nova senha
        <input type="password" id="reset-p1" required minlength="10" autocomplete="new-password" placeholder="••••••••" />
      </label>
      <label>Repita a nova senha
        <input type="password" id="reset-p2" required minlength="10" autocomplete="new-password" placeholder="••••••••" />
      </label>
      <label style="display:flex;gap:8px;align-items:center;font-size:13px;font-weight:400;cursor:pointer">
        <input type="checkbox" id="reset-show" style="width:auto"> Mostrar senha
      </label>
      <button type="submit" class="btn-primary">Salvar nova senha</button>
      <p id="reset-error" class="error-msg"></p>
    </form>`;
  $('#reset-show').onchange = (e) => {
    const t = e.target.checked ? 'text' : 'password';
    $('#reset-p1').type = t; $('#reset-p2').type = t;
  };
  $('#reset-form').onsubmit = async (e) => {
    e.preventDefault();
    const p1 = $('#reset-p1').value, p2 = $('#reset-p2').value;
    if (p1 !== p2) { $('#reset-error').textContent = 'As senhas não conferem.'; return; }
    try {
      const r = await api('/api/auth/reset', { method: 'POST', body: JSON.stringify({ token, password: p1 }) });
      alert(r.message || 'Senha redefinida! Entre com a nova senha.');
      location.hash = ''; location.reload();
    } catch (err) { $('#reset-error').textContent = err.message; }
  };
})();
$('#logout-btn').onclick = logout;
$('#bell-btn').onclick = openNotifications;
if ($('#discover-btn')) $('#discover-btn').onclick = discoverNow;
const navToggle = $('#nav-toggle');
if (navToggle) navToggle.onclick = () => document.body.classList.toggle('nav-open');
const navOverlay = $('#nav-overlay');
if (navOverlay) navOverlay.onclick = () => document.body.classList.remove('nav-open');
const sbCollapse = $('#sidebar-collapse');
if (sbCollapse) sbCollapse.onclick = () => setSidebarCollapsed(!document.body.classList.contains('sidebar-collapsed'));
initAppearance();
// Atalho no topbar (ícone só, ao lado do sino) pro WhatsApp — pedido
// explícito: sempre abre a tela cheia (sem menu/topo) numa ABA NOVA,
// deixando a aba atual exatamente onde a usuária estava (ex.: no
// Dashboard, continua no Dashboard). Mesmo destino que o botão "Tela
// cheia" de dentro da própria tela de WhatsApp (?foco=1#whatsapp).
const waTopbarBtn = $('#whatsapp-btn');
if (waTopbarBtn) {
  if (navForRole().includes('whatsapp')) {
    waTopbarBtn.onclick = () => { window.open(location.pathname + '?foco=1#whatsapp', '_blank', 'noopener'); };
  } else {
    waTopbarBtn.remove();
  }
}
const fsBtn = $('#fullscreen-btn');
if (fsBtn) {
  const fsSync = () => { const on = !!document.fullscreenElement; fsBtn.innerHTML = svgIcon(on ? 'minimize' : 'expand'); fsBtn.title = on ? 'Sair da tela cheia' : 'Tela cheia'; };
  fsBtn.onclick = () => {
    if (document.fullscreenElement) { document.exitFullscreen && document.exitFullscreen(); }
    else { const el = document.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el); }
  };
  document.addEventListener('fullscreenchange', fsSync);
  document.addEventListener('keydown', (e) => { if (e.key === 'F11') { e.preventDefault(); fsBtn.click(); } });
}
$('#modal-close').onclick = closeModal;
$('#modal').onclick = (e) => { if (e.target.id === 'modal') closeModal(); };
window.addEventListener('hashchange', () => {
  // Cada tela nova começa do topo, com o título grande — sem isso, trocar de
  // aba já rolado deixava a tela nova "encolhida" antes mesmo de renderizar.
  window.scrollTo(0, 0);
  document.body.classList.remove('is-scrolled');
  router();
});

// ── Tabelas viram cartões no mobile: rotula cada célula com o seu cabeçalho ──
function labelTableCells(table) {
  const ths = [...table.querySelectorAll('thead th')].map((th) => th.textContent.trim());
  if (!ths.length) return;
  table.querySelectorAll('tbody tr').forEach((tr) => {
    [...tr.children].forEach((td, i) => {
      if (i < ths.length && !td.hasAttribute('data-label')) td.setAttribute('data-label', ths[i]);
    });
    condensarAcoesDaLinha(tr);
  });
}

/**
 * Padrão iOS pra lista com muitas ações (Editar/Abrir/Excluir…): em vez de
 * "arrastar pra revelar" — que brigaria com o cartão do celular, onde a
 * coluna de ações já vira botões largos e sempre visíveis no rodapé (ver
 * CSS `td[data-label=""]`) —, 3 ou mais botões viram um único **"Ações ⋯"**
 * que abre uma folha (mesmo componente do modal, já no padrão iOS) listando
 * cada ação. Automático: qualquer tabela nova ganha isso sem precisar mexer
 * na tela que a criou. Os botões originais continuam no DOM (só escondidos),
 * pra não perder nenhum onclick já ligado por quem montou a tela.
 */
function condensarAcoesDaLinha(tr) {
  if (!window.matchMedia('(max-width: 880px)').matches) return; // só no celular — no computador cabe tudo normalmente
  if (tr.dataset.acoesCondensadas) return;
  const acoesTd = tr.querySelector('td[data-label=""]');
  if (!acoesTd) return;
  // Botões de ação às vezes vêm dentro de um <div> wrapper (flex/gap) dentro
  // do td — busca em qualquer profundidade, não só filho direto.
  const botoes = [...acoesTd.querySelectorAll('button, a')];
  if (botoes.length < 3) return; // pouca coisa: deixa visível, sem precisar condensar
  tr.dataset.acoesCondensadas = '1';

  const guardaChuva = document.createElement('div');
  guardaChuva.className = 'row-actions-original hidden';
  botoes.forEach((b) => guardaChuva.appendChild(b)); // move (não clona) — mantém o onclick de cada um

  const btnMais = document.createElement('button');
  btnMais.type = 'button'; btnMais.className = 'btn-sm row-actions-mais';
  btnMais.textContent = 'Ações ⋯';
  btnMais.onclick = () => {
    const wrap = document.createElement('div');
    wrap.className = 'row-actions-sheet';
    botoes.forEach((b) => {
      const item = document.createElement('button');
      item.type = 'button'; item.className = 'row-actions-sheet-item';
      item.innerHTML = b.innerHTML;
      item.disabled = b.disabled;
      item.onclick = () => { closeModal(); b.click(); };
      wrap.appendChild(item);
    });
    openModal('Ações', wrap);
  };
  acoesTd.appendChild(guardaChuva);
  acoesTd.appendChild(btnMais);
}
function enhanceTables(root) { (root || document).querySelectorAll('table').forEach(labelTableCells); }
if ('MutationObserver' in window) {
  let _raf;
  new MutationObserver(() => {
    cancelAnimationFrame(_raf);
    _raf = requestAnimationFrame(() => enhanceTables(document));
  }).observe(document.body, { childList: true, subtree: true });
}

// Retorno do OAuth Google
const gParam = new URLSearchParams(location.search).get('google');
if (gParam) {
  history.replaceState({}, '', location.pathname);
  setTimeout(() => {
    if (gParam === 'connected') { toast('Google Agenda conectado!'); location.hash = '#agenda'; }
    else toast('Falha ao conectar o Google', 'error');
  }, 500);
}

// Retorno do OAuth do e-mail de monitoramento judicial (item 7)
const ceParam = new URLSearchParams(location.search).get('court_email');
if (ceParam) {
  history.replaceState({}, '', location.pathname);
  setTimeout(() => {
    if (ceParam === 'connected') { toast('E-mail de monitoramento judicial conectado!'); location.hash = '#config'; }
    else toast('Falha ao conectar o e-mail de monitoramento', 'error');
  }, 500);
}

// Modo "tela cheia" — abre a mesma aplicação (mesmo login, via localStorage)
// numa aba separada, escondendo menu lateral e topo pra aproveitar o espaço
// todo. Usado hoje pelo botão "⛶ Tela cheia" da tela de WhatsApp, mas serve
// pra qualquer página (basta abrir "?foco=1#rota").
if (new URLSearchParams(location.search).get('foco') === '1') {
  document.body.classList.add('foco-total');
  const voltar = document.createElement('a');
  voltar.href = location.pathname; voltar.textContent = '← Voltar ao CRM';
  voltar.className = 'foco-voltar';
  document.body.appendChild(voltar);
}

// whatsapp.js e portal-parceiro.js são <script src> carregados DEPOIS deste
// arquivo — se a rota inicial (ex.: entrar direto em "#whatsapp", como o
// botão "Tela cheia" faz) rodar showApp()/router() antes deles terminarem,
// ROUTES.whatsapp ainda nem existe e cai na 1ª rota do menu por engano.
// "load" é o sinal mais forte que existe de que TUDO (scripts, imagens,
// DOM) já terminou — mais garantido que setTimeout(...,0), que em teoria
// deveria bastar mas na prática não resolveu.
function bootApp() {
  // Ao ABRIR o CRM, a primeira tela é o Dashboard (pedido 02/10/2026). Exceções,
  // em que a tela do endereço é respeitada: link explícito de tela cheia
  // ("?foco=1#whatsapp", aberto pelo balão do WhatsApp numa aba nova), link com
  // parâmetro ("#financeiro?tab=…") e recarregar a página (F5). Antes, forçar o
  // Dashboard sempre fazia o balão do WhatsApp abrir o Dashboard (07/10/2026).
  const linkDeTela = new URLSearchParams(location.search).get('foco') === '1' || location.hash.includes('?');
  const recarregou = performance.getEntriesByType?.('navigation')?.[0]?.type === 'reload';
  if (TOKEN && USER && navForRole().includes('dashboard') && !linkDeTela && !recarregou) history.replaceState(null, '', '#dashboard');
  if (TOKEN && USER) showApp(); else { $('#login-view').classList.remove('hidden'); if (typeof prepararPasskey === 'function' && window.PublicKeyCredential) prepararPasskey(); }
  setTimeout(maybeShowIosInstallBanner, 1500);
}
if (document.readyState === 'complete') bootApp();
else window.addEventListener('load', bootApp);

// ── Mutirão de prazos detectados ───────────────────────────────────────────
// Lista os "a confirmar" com o vencimento já calculado (CPC, feriados) em 3
// grupos: urgentes (até 5 dias), demais e vencidos. Confirma ou dá baixa em
// lote. Duplicados (mesmo processo + tipo) vêm desmarcados para baixa.
document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#dd-mutirao')) mutiraoPrazos(); });

async function mutiraoPrazos() {
  const itens = await api('/api/prazos-detectados/mutirao').catch((e) => { toast(e.message, 'error'); return null; });
  if (!itens) return;
  const G = { urgente: ['Vencem em até 5 dias — confirme já', true], normal: ['Demais prazos', true], vencido: ['Vencimento calculado já passou — provavelmente já tratados fora do CRM', false] };
  const sec = (g) => {
    const lista = itens.filter((i) => i.grupo === g);
    if (!lista.length) return '';
    return `<div style="margin:14px 0 6px;display:flex;justify-content:space-between;align-items:center;gap:8px">
        <strong style="color:var(--navy)">${G[g][0]} (${lista.length})</strong>
        <label style="font-size:12px"><input type="checkbox" data-mt-all="${g}" ${G[g][1] ? 'checked' : ''}> marcar todos</label></div>
      ${lista.map((i) => `<label class="mini-row" style="align-items:flex-start;gap:10px;cursor:pointer">
        <input type="checkbox" data-mt="${i.id}" data-grupo="${g}" ${G[g][1] && !i.duplicado_de ? 'checked' : ''} style="margin-top:3px">
        <span style="flex:1"><strong>${esc(i.suggested_type || 'Prazo')}</strong> · vence <strong>${fmtDate(i.vencimento)}</strong>
          ${i.duplicado_de ? '<span class="badge" style="background:var(--amber-bg);color:var(--amber)">duplicado</span>' : ''}<br>
          <small>${esc(i.client_name || 'sem cliente')}${i.process_number ? ' · ' + esc(i.process_number) : ''}</small><br>
          <small style="color:var(--text-muted)">${esc(String(i.trecho || '').slice(0, 140))}</small></span></label>`).join('')}`;
  };
  const wrap = el(`<div>
    <p class="sub">${itens.length} ${plural(itens.length, 'prazo(s)', { semNumero: true })} a confirmar. Marque e escolha a ação. Confirmar cria o prazo no processo (alertas 30/15/7/3/1) e na agenda; "Já tratados" só tira da lista.</p>
    <div style="max-height:58vh;overflow:auto;padding-right:4px">${sec('urgente')}${sec('normal')}${sec('vencido')}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
      <button class="btn-primary" id="mt-confirmar" style="width:auto">Confirmar marcados</button>
      <button class="btn-sm" id="mt-descartar">Marcar como já tratados</button>
    </div></div>`);
  wrap.querySelectorAll('[data-mt-all]').forEach((cb) => cb.onchange = () =>
    wrap.querySelectorAll(`[data-mt][data-grupo="${cb.dataset.mtAll}"]`).forEach((x) => { x.checked = cb.checked; }));
  const executar = async (acao, btn) => {
    const ids = [...wrap.querySelectorAll('[data-mt]:checked')].map((x) => Number(x.dataset.mt));
    if (!ids.length) { toast('Marque ao menos um prazo', 'error'); return; }
    if (acao === 'descartar' && !await uiConfirm(`Tirar ${ids.length} ${plural(ids.length, 'prazo(s)', { semNumero: true })} da lista como já tratados?`)) return;
    btn.disabled = true; btn.textContent = 'Processando…';
    try {
      const r = await api('/api/prazos-detectados/lote', { method: 'POST', body: JSON.stringify({ acao, ids }) });
      closeModal();
      toast(`${r.ok} ${plural(r.ok, 'prazo(s)', { semNumero: true })} ${plural(r.ok, acao === 'confirmar' ? 'confirmado(s)' : 'marcado(s) como tratado(s)', { semNumero: true })}${r.falhas.length ? ` · ${r.falhas.length} com falha` : ''}`);
      setTimeout(() => location.reload(), 700);
    } catch (e) { toast(e.message, 'error'); btn.disabled = false; }
  };
  wrap.querySelector('#mt-confirmar').onclick = (e) => executar('confirmar', e.target);
  wrap.querySelector('#mt-descartar').onclick = (e) => executar('descartar', e.target);
  openModal('Mutirão de prazos detectados', wrap);
}

// ── Conferir cliente dos processos ─────────────────────────────────────────
// A descoberta por OAB chegou a vincular a parte contrária (empresa ré, INSS)
// como cliente. Lista os suspeitos com a parte sugerida pelas intimações.
async function revisarClientesProcessos() {
  const box = $('#proc-revisar-clientes');
  if (!box) return;
  const lista = await api('/api/processes/revisar-clientes').catch(() => []);
  if (!lista.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="card" style="margin-bottom:16px;border:1px solid var(--gold)">
    <div style="padding:14px 18px;border-bottom:1px solid var(--border)">
      <strong style="color:var(--navy)">${svgIcon('alert')} Conferir cliente de ${lista.length} processo${lista.length > 1 ? 's' : ''}</strong>
      <div class="sub">O cliente vinculado parece ser a parte contrária (empresa ou ente público). Escolha quem você representa.</div></div>
    ${lista.map((r) => `<div class="mini-row" style="align-items:flex-start;gap:10px;flex-wrap:wrap">
      <span style="flex:1;min-width:220px"><strong>${esc(r.process_number)}</strong><br>
        <small>Hoje: <span style="color:var(--red)">${esc(r.cliente_atual)}</span></small><br>
        <small style="color:var(--text-muted)">Partes: ${r.partes.map((p) => `${esc(p.nome)}${p.polo ? ` (${p.polo === 'A' ? 'ativo' : p.polo === 'P' ? 'passivo' : esc(p.polo)})` : ''}`).join('; ') || 'sem partes nas intimações'}</small></span>
      <span style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
        ${[...new Set([r.sugestao, ...r.opcoes].filter(Boolean))].map((n) => `<button class="${n === r.sugestao ? 'btn-gold' : ''} btn-sm" data-rc-trocar="${r.id}" data-nome="${esc(n)}">Cliente é ${esc(n.split(' ').slice(0, 2).join(' '))}</button>`).join('')}
        <button class="btn-sm" data-rc-outro="${r.id}">Outro…</button>
        <button class="btn-sm" data-rc-ok="${r.id}">Está certo</button></span>
    </div>`).join('')}</div>`;
  const trocar = async (id, nome) => {
    try { await api(`/api/processes/${id}/trocar-cliente`, { method: 'POST', body: JSON.stringify({ nome }) }); toast(`Cliente corrigido: ${nome}`); revisarClientesProcessos(); }
    catch (e) { toast(e.message, 'error'); }
  };
  box.querySelectorAll('[data-rc-trocar]').forEach((b) => b.onclick = () => trocar(b.dataset.rcTrocar, b.dataset.nome));
  box.querySelectorAll('[data-rc-outro]').forEach((b) => b.onclick = async () => {
    const nome = await uiPrompt('Nome completo do cliente que você representa neste processo:');
    if (nome && nome.trim()) trocar(b.dataset.rcOutro, nome.trim());
  });
  box.querySelectorAll('[data-rc-ok]').forEach((b) => b.onclick = async () => {
    try { await api(`/api/processes/${b.dataset.rcOk}/cliente-conferido`, { method: 'POST', body: '{}' }); revisarClientesProcessos(); }
    catch (e) { toast(e.message, 'error'); }
  });
}

// ── Processos duplicados (mesmo número com e sem máscara) ──────────────────
// Grupo sem conflito: "Unir" direto. Com clientes/casos diferentes entre as
// cópias, a advogada escolhe qual fica — o sistema não decide.
async function processosDuplicados() {
  const box = $('#proc-duplicados');
  if (!box) return;
  const grupos = await api('/api/processes/duplicados').catch(() => []);
  if (!grupos.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="card" style="margin-bottom:16px;border:1px solid var(--gold)">
    <div style="padding:14px 18px;border-bottom:1px solid var(--border)">
      <strong style="color:var(--navy)">${svgIcon('alert')} ${grupos.length} processo${grupos.length > 1 ? 's' : ''} cadastrado${grupos.length > 1 ? 's' : ''} em duplicidade</strong>
      <div class="sub">O mesmo número entrou com e sem máscara. Unir junta movimentações, prazos e alertas num só cadastro (repetidas são removidas).</div></div>
    ${grupos.map((g, i) => `<div class="mini-row" style="align-items:flex-start;gap:10px;flex-wrap:wrap">
      <span style="flex:1;min-width:220px"><strong>${esc(g.process_number)}</strong> · ${g.copias.length} cópias
        <br><small style="color:var(--text-muted)">${g.copias.map((c) => `#${c.id}: ${esc(c.client_name || 'sem cliente')}${c.case_title ? ' / ' + esc(c.case_title) : ''} (${c.movimentacoes} mov.)`).join(' · ')}</small>
        ${g.conflito ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
          ${g.clientes_nomes.length ? `<select data-dup-cli="${i}" aria-label="Cliente que fica"><option value="">Cliente que fica…</option>${g.clientes_nomes.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select>` : ''}
          ${g.casos_nomes.length ? `<select data-dup-caso="${i}" aria-label="Caso que fica"><option value="">Caso que fica… (nenhum)</option>${g.casos_nomes.map((c) => `<option value="${c.id}">${esc(c.titulo)}</option>`).join('')}</select>` : ''}
        </div>` : ''}</span>
      <button class="btn-gold btn-sm" data-dup-unir="${i}">Unir</button>
    </div>`).join('')}</div>`;
  box.querySelectorAll('[data-dup-unir]').forEach((b) => b.onclick = async () => {
    const g = grupos[b.dataset.dupUnir];
    const cli = box.querySelector(`[data-dup-cli="${b.dataset.dupUnir}"]`)?.value || null;
    const caso = box.querySelector(`[data-dup-caso="${b.dataset.dupUnir}"]`)?.value || null;
    if (g.conflito && g.clientes_nomes.length > 1 && !cli) { toast('Escolha qual cliente fica', 'error'); return; }
    if (!await uiConfirm(`Unir as ${g.copias.length} cópias do processo ${g.process_number}?`)) return;
    b.disabled = true;
    try {
      await api(`/api/processes/duplicados/${String(g.process_number).replace(/\D/g, '')}/unir`, { method: 'POST', body: JSON.stringify({ client_id: cli, case_id: caso }) });
      toast('Processo unificado'); processosDuplicados();
    } catch (e) { toast(e.message, 'error'); b.disabled = false; }
  });
}

// Reconectar contas Google que expiraram (Gmail da parceria e do tribunal).
document.addEventListener('click', async (e) => {
  const alvo = e.target.closest && e.target.closest('#inbox-reconnect, #ce-reconnect');
  if (!alvo) return;
  const rota = alvo.id === 'inbox-reconnect' ? '/api/email-intake/integration/auth-url' : '/api/court-email-monitor/auth-url';
  try { const { url } = await api(rota); window.location.href = url; } catch (err) { toast(err.message, 'error'); }
});

// ── Botão "+ Registrar" único (02/10/2026) ─────────────────────────────────
// Uma porta de entrada para tudo: pergunta "o que você quer registrar?" e
// abre o formulário curto certo (reaproveita os formulários existentes).
function abrirRegistrar() {
  const recarregar = () => { try { router(); } catch {} };
  const OPCOES = [
    [svgIcon('wallet'), 'Recebi um pagamento', 'Dinheiro que já entrou (honorário, parcela, acordo)', () => recebimentoForm(recarregar)],
    [svgIcon('scale'), 'Prazo processual', 'Um prazo de processo com data-limite', () => deadlineForm(recarregar)],
    [svgIcon('calendar'), 'Compromisso', 'Audiência, reunião, pessoal, recado ou remédio', () => eventForm(recarregar)],
    [svgIcon('check'), 'Tarefa', 'Algo para fazer, com data', () => taskForm(recarregar)],
    [svgIcon('swap'), 'Acordo', 'Acordo judicial ou extrajudicial com valores', () => acordoForm(recarregar)],
    [svgIcon('users'), 'Cliente', 'Cadastro de um cliente novo', () => clientForm(null, recarregar)],
    [svgIcon('leads'), 'Possível cliente', 'Alguém que procurou o escritório (lead)', () => leadForm(recarregar)],
  ];
  const wrap = el(`<div class="registrar-grade">${OPCOES.map(([ic, t, d], i) => `
    <button type="button" class="registrar-op" data-op="${i}"><span class="registrar-ic">${ic}</span><span><strong>${t}</strong><small>${d}</small></span></button>`).join('')}</div>`);
  wrap.querySelectorAll('[data-op]').forEach((b) => b.onclick = () => { closeModal(); OPCOES[b.dataset.op][3](); });
  openModal('O que você quer registrar?', wrap);
}
(function initRegistrar() {
  const b = $('#novo-btn');
  if (!b) return;
  const mostrar = () => b.classList.toggle('hidden', !(typeof USER !== 'undefined' && USER && navForRole().includes('hoje')));
  b.onclick = abrirRegistrar;
  mostrar();
  window.addEventListener('hashchange', mostrar);
})();

// "Recebi um pagamento" — lança no financeiro algo que JÁ foi recebido.
async function recebimentoForm(onSave, pre = {}) {
  const clients = await api('/api/clients?limit=2000');
  const hoje = new Date().toLocaleDateString('en-CA');
  const lista = [...clients.data].sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt-BR'));
  const form = el(`<form class="form-grid">
    ${field('Quem pagou? *', 'client_id', { value: pre.client_id ? Number(pre.client_id) : '', options: [{ v: '', t: '— escolha o cliente —' }, ...lista.map((c) => ({ v: c.id, t: c.name }))] })}
    <div class="form-row">${moneyField('Valor recebido (R$) *', 'valor', pre.valor ? Number(pre.valor).toFixed(2).replace('.', ',') : '')}${field('Data do recebimento', 'data', { type: 'date', value: pre.data || hoje })}</div>
    ${pre.valor || pre.data ? '<p class="sub" style="margin-top:-6px">Valor e data lidos do comprovante pela IA — confira antes de registrar.</p>' : ''}
    ${field('Forma', 'forma', { value: 'PIX', options: ['PIX', 'Transferência', 'Boleto', 'Cartão', 'Dinheiro', 'Depósito judicial', 'Outro'].map((v) => ({ v, t: v })) })}
    ${field('Referente a', 'descricao', { value: pre.descricao || '', placeholder: 'ex.: 2ª parcela dos honorários' })}
    ${pre.comprovante_media_id ? '<p class="sub">' + svgIcon('paperclip') + ' O comprovante recebido no WhatsApp será guardado nos documentos do cliente.</p>' : field('Comprovante (opcional)', 'comprovante', { type: 'file' })}
    <button type="submit" class="btn-primary">Registrar recebimento</button>
  </form>`);
  const inpFile = form.querySelector('[name=comprovante]');
  if (inpFile) inpFile.setAttribute('accept', 'application/pdf,image/*');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const body = { client_id: fd.get('client_id'), valor: parseMoneyBR(fd.get('valor')), data: fd.get('data'), forma: fd.get('forma'), descricao: fd.get('descricao') };
    if (pre.comprovante_media_id) body.comprovante_media_id = pre.comprovante_media_id;
    const f = inpFile && inpFile.files[0];
    if (f) {
      if (f.size > 10 * 1024 * 1024) { toast('Comprovante maior que 10MB', 'error'); return; }
      body.comprovante_base64 = await new Promise((ok, err) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = err; r.readAsDataURL(f); });
      body.mime = f.type;
    }
    const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      await api('/api/receitas/recebimento', { method: 'POST', body: JSON.stringify(body) });
      closeModal(); toast(`Recebimento de ${money(body.valor)} registrado no financeiro`); onSave && onSave();
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
  };
  openModal('Recebi um pagamento', form);
}

// ── Partes do processo (02/10/2026) ─────────────────────────────────────────
// Parte contrária, testemunhas e perito ficam no caso — nunca viram cliente.
// O polo diz de que lado a cliente está (autora ou ré/defesa).
const PAPEIS_PARTE = { contraria: 'Parte contrária', perito: 'Perito', testemunha: 'Testemunha', outro: 'Outro interessado' };
function renderPartesCaso(box, c) {
  if (!box) return;
  const partes = c.partes || [];
  const linha = (p) => `<li style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid var(--border)">
    <span style="min-width:0"><small style="color:var(--text-muted)">${PAPEIS_PARTE[p.papel] || p.papel}</small><br><strong>${esc(p.nome)}</strong>${p.cpf_cnpj ? ` · ${esc(p.cpf_cnpj)}` : ''}
      ${p.endereco ? `<br><small>${esc(p.endereco)}</small>` : ''}${p.advogado ? `<br><small>Adv.: ${esc(p.advogado)}${p.advogado_oab ? ` (OAB ${esc(p.advogado_oab)})` : ''}</small>` : ''}</span>
    <button type="button" class="btn-sm" data-del-parte="${p.id}" title="Remover">✕</button></li>`;
  box.innerHTML = `<hr style="border:none;border-top:1px solid var(--border)">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
      <strong style="font-size:13px;color:var(--navy-deep)">Partes do processo</strong>
      <label style="font-size:12.5px;display:flex;gap:6px;align-items:center">A cliente é
        <select id="polo-cliente"><option value="ativo" ${c.polo_cliente !== 'passivo' ? 'selected' : ''}>autora (reclamante)</option><option value="passivo" ${c.polo_cliente === 'passivo' ? 'selected' : ''}>ré (defesa)</option></select></label>
    </div>
    ${partes.length ? `<ul style="list-style:none;margin:6px 0;padding:0">${partes.map(linha).join('')}</ul>` : '<p class="sub" style="margin:6px 0">Nenhuma parte contrária cadastrada.</p>'}
    <button type="button" class="btn-sm" id="add-parte">+ Adicionar parte</button>`;
  box.querySelector('#polo-cliente').onchange = async (e) => {
    try { await api('/api/cases/' + c.id, { method: 'PUT', body: JSON.stringify({ polo_cliente: e.target.value }) }); c.polo_cliente = e.target.value; toast('Polo da cliente atualizado'); }
    catch (err) { toast(err.message, 'error'); }
  };
  box.querySelectorAll('[data-del-parte]').forEach((b) => b.onclick = async () => {
    if (!confirm('Remover esta parte do processo?')) return;
    await api(`/api/cases/${c.id}/partes/${b.dataset.delParte}`, { method: 'DELETE' });
    c.partes = partes.filter((p) => String(p.id) !== b.dataset.delParte); renderPartesCaso(box, c);
  });
  box.querySelector('#add-parte').onclick = () => {
    const f = el(`<form class="form-grid" style="margin-top:8px;padding:10px;border:1px solid var(--border);border-radius:10px">
      <div class="form-row">${field('Papel', 'papel', { value: 'contraria', options: Object.entries(PAPEIS_PARTE).map(([v, t]) => ({ v, t })) })}${field('Nome *', 'nome')}</div>
      <div class="form-row">${field('CPF/CNPJ', 'cpf_cnpj')}${field('E-mail', 'email')}</div>
      ${field('Endereço', 'endereco')}
      <div class="form-row">${field('Advogado(a) da parte', 'advogado')}${field('OAB', 'advogado_oab', { placeholder: 'ES12345' })}</div>
      <button type="submit" class="btn-primary">Salvar parte</button></form>`);
    f.onsubmit = async (e) => {
      e.preventDefault();
      try {
        const nova = await api(`/api/cases/${c.id}/partes`, { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(f))) });
        c.partes = [...partes, nova]; renderPartesCaso(box, c); toast('Parte adicionada');
      } catch (err) { toast(err.message, 'error'); }
    };
    box.querySelector('#add-parte').replaceWith(f);
  };
}

// ── Dashboard › Resultados (07/10/2026) ────────────────────────────────────
// "Resultado por processo": taxa de sucesso, % obtido sobre o valor da causa,
// honorários por caso e provisão do que ainda deve entrar nos casos em
// andamento. A conta fica no servidor (services/resultadoProcessos.ts).
const RESULTADO_LABEL = { acordo: 'Acordo', procedente: 'Procedente', procedente_parcial: 'Procedente em parte', improcedente: 'Improcedente', renuncia: 'Renúncia', desistencia: 'Desistência', arquivado_sem_julgamento: 'Extinto sem julgamento' };
const RESULTADO_SUCESSO = ['acordo', 'procedente', 'procedente_parcial'];
async function dashResultados(c) {
  const { casos, resumo: r } = await api('/api/dashboards/resultados');
  const pct = (v) => (v == null ? '—' : `${String(v).replace('.', ',')}%`);
  const total = r.com_resultado || 1;
  const barras = Object.entries(r.por_resultado).sort((a, b) => b[1] - a[1]).map(([k, n]) => `
    <div style="display:grid;grid-template-columns:150px 1fr 34px;gap:8px;align-items:center;margin:4px 0">
      <span style="font-size:13px">${RESULTADO_LABEL[k] || k}</span>
      <span style="background:var(--surface-2,#f1ede4);border-radius:6px;height:12px;overflow:hidden"><span style="display:block;height:100%;width:${(n / total) * 100}%;background:${RESULTADO_SUCESSO.includes(k) ? 'var(--green,#2e7d4f)' : 'var(--text-muted,#888)'}"></span></span>
      <strong style="font-size:13px;text-align:right">${n}</strong>
    </div>`).join('');
  c.innerHTML = `
    <div class="kpi-grid">
      ${kpi('Taxa de sucesso', pct(r.taxa_sucesso))}
      ${kpi('Obtido sobre a causa (média)', pct(r.pct_obtido_medio))}
      ${kpi('Casos com resultado', `${r.sucessos} de ${r.com_resultado} ganhos`)}
      ${kpi('Honorários recebidos — seus', money(r.honorarios_recebidos), 'money')}
      ${kpi('Honorários a receber — seus', money(r.honorarios_a_receber), 'money')}
      ${kpi('Provisão — sua (em andamento)', money(r.provisao_total), 'money')}
    </div>
    <div class="cockpit-panels" style="margin-bottom:14px">
      <div class="card"><strong style="font-size:13px;color:var(--navy-deep)">Resultados</strong><div style="margin-top:8px">${barras || '<p class="sub">Nenhum resultado registrado.</p>'}</div></div>
      <div class="card" style="padding:16px 18px"><strong style="font-size:13px;color:var(--navy-deep)">Como a provisão é calculada</strong>
        <p class="sub" style="margin-top:8px;line-height:1.5">Para cada processo em andamento: <strong>valor da causa × taxa de sucesso (${pct(r.taxa_sucesso)}) × média obtida (${pct(r.pct_obtido_medio)}) × honorário do caso</strong> (30%, ou a sua parte na parceria). Ficam fora: dativos (o valor vem do arbitramento) e defesas (cliente ré).
        ${r.em_andamento_sem_valor ? `<br><strong>${r.em_andamento_sem_valor}</strong> ${plural(r.em_andamento_sem_valor, 'processo(s)', { semNumero: true })} em andamento sem valor da causa não entram na conta.` : ''}
        ${r.repasse_parceiro ? `<br>Repasses a parceiros lançados: <strong>${money(r.repasse_parceiro)}</strong>.` : ''}</p></div>
    </div>
    <div class="toolbar">
      <select id="res-filtro"><option value="todos">Todos os processos (${casos.length})</option><option value="resultado">Com resultado (${r.com_resultado})</option><option value="andamento">Em andamento (${r.em_andamento})</option></select>
      <input id="res-busca" placeholder="Buscar cliente ou processo…" />
      <span class="spacer"></span>
      <button class="btn-ghost" id="res-csv" type="button">${svgIcon('download')} Exportar CSV</button>
    </div>
    <div class="card" style="overflow-x:auto"><div id="res-tabela"></div></div>`;

  const situacao = (x) => x.resultado
    ? `<span class="badge" style="${RESULTADO_SUCESSO.includes(x.resultado) ? 'background:#e3f2e8;color:#1e6b3c' : 'background:#f3e3e3;color:#9b2c2c'}">${RESULTADO_LABEL[x.resultado] || x.resultado}</span>${x.resultado_em ? `<br><small style="color:var(--text-muted)">${fmtDate(x.resultado_em)}</small>` : ''}`
    : '<span class="badge">Em andamento</span>';
  const marcas = (x) => [x.dativo ? '<span class="etiqueta escura">Dativo</span>' : '', x.partner_name ? '<span class="etiqueta">Parceria</span>' : '', x.polo_cliente === 'passivo' ? '<span class="etiqueta">Defesa</span>' : ''].join(' ');
  const filtrar = () => {
    const f = $('#res-filtro').value; const q = $('#res-busca').value.trim().toLowerCase();
    return casos.filter((x) => (f === 'todos' || (f === 'resultado' ? !!x.resultado : !x.resultado))
      && (!q || `${x.client_name} ${x.case_number} ${x.title}`.toLowerCase().includes(q)));
  };
  const render = () => {
    const lista = filtrar();
    $('#res-tabela').innerHTML = `<table class="tbl" style="width:100%;min-width:980px">
      <thead><tr><th>Cliente / processo</th><th>Situação</th><th style="text-align:right">Valor da causa</th><th style="text-align:right">Obtido</th><th style="text-align:right">% da causa</th><th style="text-align:right">Honorários recebidos</th><th style="text-align:right">A receber</th><th style="text-align:right">Provisão</th></tr></thead>
      <tbody>${lista.map((x) => `<tr>
        <td><strong>${esc(x.client_name)}</strong> ${marcas(x)}<br><small style="color:var(--text-muted)">${esc(x.case_number)} · ${esc(x.title || '')}</small></td>
        <td>${situacao(x)}</td>
        <td style="text-align:right">${x.valor_causa ? money(x.valor_causa) : '—'}</td>
        <td style="text-align:right">${x.valor_obtido != null ? money(x.valor_obtido) : '—'}</td>
        <td style="text-align:right">${pct(x.pct_obtido)}</td>
        <td style="text-align:right">${x.honorarios_recebidos ? money(x.honorarios_recebidos) : '—'}</td>
        <td style="text-align:right">${x.honorarios_a_receber ? money(x.honorarios_a_receber) : '—'}</td>
        <td style="text-align:right">${x.provisao != null ? money(x.provisao) : '—'}</td>
      </tr>`).join('') || '<tr><td colspan="8" style="text-align:center;color:var(--text-muted)">Nenhum processo</td></tr>'}</tbody></table>`;
  };
  $('#res-filtro').onchange = render;
  $('#res-busca').oninput = render;
  $('#res-csv').onclick = () => {
    const head = ['Cliente', 'Processo', 'Caso', 'Situação', 'Data do resultado', 'Parceria', 'Dativo', 'Defesa', 'Valor da causa', 'Obtido', '% da causa', 'Honorários recebidos', 'A receber', 'Provisão'];
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const num = (v) => (v == null ? '' : String(v).replace('.', ','));
    const linhas = filtrar().map((x) => [x.client_name, x.case_number, x.title, x.resultado ? (RESULTADO_LABEL[x.resultado] || x.resultado) : 'Em andamento', x.resultado_em ? fmtDate(x.resultado_em) : '', x.partner_name || '', x.dativo ? 'sim' : '', x.polo_cliente === 'passivo' ? 'sim' : '', num(x.valor_causa), num(x.valor_obtido), num(x.pct_obtido), num(x.honorarios_recebidos), num(x.honorarios_a_receber), num(x.provisao)].map(q).join(';'));
    const blob = new Blob(['﻿' + [head.map(q).join(';'), ...linhas].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'resultado-por-processo.csv'; a.click(); URL.revokeObjectURL(a.href);
  };
  render();
}

// Aba tocada vem para o meio da faixa de abas (celular e tablet, onde a faixa desliza).
document.addEventListener('click', (e) => {
  const aba = e.target.closest && e.target.closest('.tabs .tab');
  if (aba && aba.parentElement.scrollWidth > aba.parentElement.clientWidth) {
    aba.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }
});
