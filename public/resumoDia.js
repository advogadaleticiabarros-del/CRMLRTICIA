// ── Resumo do dia (10/12/2026, pedido da Jessica) ──────────────────────────
// Janela que abre na PRIMEIRA entrada do dia (por pessoa, neste aparelho) com
// as demandas mais importantes e, quando ganhamos uma decisão, os parabéns com
// o caso, composto como a folha da sentença, com carimbo PROCEDENTE.
//  • Dados: GET /api/hoje/resumo (regras em src/services/resumoDoDia.ts), uma
//    chamada só, sem IA. Vitórias vistas: POST /api/hoje/resumo/vistas.
//  • Reabrir: botão "Resumo do dia" no topo (mantém as vitórias do dia).
// Usa os globais de app.js: api, esc, USER. Não mexe no app.js: se liga
// sozinho quando a tela do CRM aparece (#app-view sem .hidden).
(function () {
  'use strict';

  const EQUIPE = ['admin', 'advogado', 'estagiario', 'staff', 'comercial'];
  const ESCRITORIO = { tratamento: 'Dra. Letícia', carimboTopo: 'LETÍCIA BARROS', carimboBase: '★  ADVOCACIA  ★' };
  const hojeISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const chave = () => `resumo_dia_${(typeof USER !== 'undefined' && USER?.id) || 0}`;
  const dataBR = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');

  let aberto = false, focoAntes = null, nSelo = 0;

  function lerDia() {
    try { const d = JSON.parse(localStorage.getItem(chave()) || 'null'); return d && d.dia === hojeISO() ? d : null; } catch { return null; }
  }
  function gravarDia(vitorias) {
    try { localStorage.setItem(chave(), JSON.stringify({ dia: hojeISO(), vitorias })); } catch { /* sem armazenamento */ }
  }

  // Carimbo de borracha: aros duplos, texto em arco, faixa central, balança e tinta falhada.
  function selo(parcial, data) {
    const id = 'rd-tinta' + (++nSelo);
    const faixa = parcial
      ? `<text x="100" y="101" text-anchor="middle" font-size="20" font-weight="700" textLength="140" lengthAdjust="spacingAndGlyphs">PROCEDENTE</text>
         <text x="100" y="115.5" text-anchor="middle" font-size="10" font-weight="600" letter-spacing="5">EM PARTE</text>`
      : `<text x="100" y="108.5" text-anchor="middle" font-size="22" font-weight="700" textLength="150" lengthAdjust="spacingAndGlyphs">PROCEDENTE</text>`;
    return `<svg viewBox="0 0 200 200" aria-hidden="true" focusable="false">
      <defs>
        <filter id="${id}" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="${7 + nSelo}" result="n"/>
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -3.2 0 0 0 2.45" result="m"/>
          <feComposite in="SourceGraphic" in2="m" operator="in"/>
        </filter>
        <path id="${id}a" d="M 34,100 A 66,66 0 0 1 166,100"/>
        <path id="${id}b" d="M 20,100 A 80,80 0 0 0 180,100"/>
      </defs>
      <g filter="url(#${id})" fill="none" stroke="currentColor">
        <circle cx="100" cy="100" r="95" stroke-width="5"/>
        <circle cx="100" cy="100" r="87.5" stroke-width="1.4"/>
        <path d="M 45.6,80 A 58,58 0 0 1 154.4,80 M 45.6,120 A 58,58 0 0 0 154.4,120" stroke-width="1.6"/>
        <rect x="10" y="78" width="180" height="44" rx="2" stroke-width="3"/>
        <rect x="15" y="82.5" width="170" height="35" rx="1" stroke-width="1"/>
        <g stroke="none">
          <text font-size="12.5" font-weight="700" letter-spacing="3.2"><textPath href="#${id}a" startOffset="50%" text-anchor="middle">${ESCRITORIO.carimboTopo}</textPath></text>
          <text font-size="11.5" font-weight="600" letter-spacing="3"><textPath href="#${id}b" startOffset="50%" text-anchor="middle">${ESCRITORIO.carimboBase}</textPath></text>
          ${faixa}
          <text x="100" y="142" text-anchor="middle" font-size="10.5" font-weight="600" letter-spacing="1">${esc(data)}</text>
        </g>
        <g stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M100 50 V70 M93 70 H107 M84 54 H116 M100 50 v4"/>
          <path d="M84 54 L79 64 H89 Z M116 54 L111 64 H121 Z" fill="currentColor" fill-opacity=".18"/>
        </g>
      </g>
    </svg>`;
  }

  function frase(v) {
    const caso = v.cliente && v.contra ? `no caso <b>${esc(v.cliente)} × ${esc(v.contra)}</b>`
      : v.cliente ? `no caso de <b>${esc(v.cliente)}</b>` : 'neste processo';
    return `${esc(v.peca)} ${caso} saiu a nosso favor${v.parcial ? ' no que segue' : ''}.`;
  }

  function folha(v, i, total) {
    const data = v.publicadaEm ? dataBR(v.publicadaEm).replace(/\//g, ' · ') : '';
    return `<div class="rd-folha">
      <div class="rd-carimbo">${selo(v.parcial, data)}</div>
      <div class="rd-juizo">Poder Judiciário${v.orgao ? `<br>${esc(v.orgao)}` : ''}</div>
      <h2 class="rd-parabens" id="rd-titulo">Parabéns, ${esc(ESCRITORIO.tratamento)}.</h2>
      <p class="rd-frase">${frase(v)}<span class="rd-proc">Proc. ${esc(v.processo)}${v.publicadaEm ? ` · lida em ${dataBR(v.publicadaEm)}` : ''}</span></p>
      <ol class="rd-dispositivo" aria-label="O que ganhamos">${v.ganhamos.map((g) => `<li>${esc(g)}</li>`).join('')}</ol>
      ${v.valores.length ? `<dl class="rd-valores">${v.valores.map(([k, x]) => `<div><dt>${esc(k)}</dt><span class="rd-pontos" aria-hidden="true"></span><dd>${esc(x)}</dd></div>`).join('')}</dl>` : ''}
      <div class="rd-folha-pe"><a class="rd-link" href="${esc(v.href)}" data-rd-fechar>Ler a decisão no processo</a>
        ${total > 1 ? `<div class="rd-nav"><button type="button" data-rd-vit="${i - 1}" ${i === 0 ? 'disabled' : ''} aria-label="Decisão anterior">←</button>
          <span>${i + 1} de ${total} decisões</span>
          <button type="button" data-rd-vit="${i + 1}" ${i === total - 1 ? 'disabled' : ''} aria-label="Próxima decisão">→</button></div>` : ''}</div>
    </div>`;
  }

  function pauta(linhas, urgente) {
    return `<ul class="rd-pauta">${linhas.map((l) => `<li class="${urgente ? 'rd-urgente' : ''}">
      <span class="rd-quando">${esc(l.quando)}</span>
      <div class="rd-oque"><strong>${esc(l.titulo)}</strong>${l.detalhe ? `<small>${esc(l.detalhe)}</small>` : ''}</div>
      <a class="rd-ir" href="${esc(l.acao.href)}" data-rd-fechar>${esc(l.acao.label)}</a></li>`).join('')}</ul>`;
  }

  function montar(r, iVit) {
    const vits = r.vitorias || [];
    const nome = ((typeof USER !== 'undefined' && USER?.name) || '').split(' ')[0];
    const h = new Date().getHours();
    const saud = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
    const dataTxt = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    const temDemanda = r.urgente.length + r.proximos.length > 0;
    return `
      ${vits.length ? folha(vits[iVit], iVit, vits.length) : ''}
      <div class="rd-dia">
        ${vits.length ? '' : `<h2 class="rd-ola" id="rd-titulo">${saud}${nome ? `, ${esc(nome)}` : ''}.</h2>`}
        <div class="rd-dia-topo"><h3>${temDemanda ? 'O que pede atenção hoje' : 'Nada urgente hoje'}</h3><span>${dataTxt}</span></div>
        ${r.urgente.length ? `<div class="rd-bloco"><h4>Não pode passar de hoje</h4>${pauta(r.urgente, true)}</div>` : ''}
        ${r.proximos.length ? `<div class="rd-bloco"><h4>Nos próximos dias</h4>${pauta(r.proximos, false)}</div>` : ''}
        ${!temDemanda ? '<p class="rd-vazio">Nenhum prazo, audiência ou pendência importante agora.</p>' : ''}
        <a class="rd-link rd-tudo" href="#hoje" data-rd-fechar>${r.restantes > 0 ? `Ver mais ${r.restantes} ${r.restantes === 1 ? 'pendência' : 'pendências'} na tela Hoje` : 'Abrir a tela Hoje'}</a>
      </div>
      <div class="rd-rodape"><p>Esta janela abre na primeira entrada do dia. Para rever, use o botão de resumo no topo.</p>
        <button type="button" class="rd-comecar" data-rd-fechar>Começar o dia</button></div>`;
  }

  function marcarVista(v) {
    if (!v || v._vista) return;
    v._vista = true;
    api('/api/hoje/resumo/vistas', { method: 'POST', body: JSON.stringify({ ids: [v.id] }) }).catch(() => {});
  }

  function fechar() {
    const raiz = document.getElementById('rd-raiz');
    if (raiz) raiz.remove();
    document.removeEventListener('keydown', teclas, true);
    aberto = false;
    try { focoAntes?.focus?.(); } catch { /* ok */ }
  }

  function teclas(e) {
    if (!aberto) return;
    if (e.key === 'Escape') { e.preventDefault(); fechar(); return; }
    if (e.key !== 'Tab') return;
    const jan = document.querySelector('#rd-raiz .rd-janela');
    const foc = jan ? [...jan.querySelectorAll('a[href], button:not([disabled])')] : [];
    if (!foc.length) return;
    const [pri, ult] = [foc[0], foc[foc.length - 1]];
    if (e.shiftKey && document.activeElement === pri) { e.preventDefault(); ult.focus(); }
    else if (!e.shiftKey && document.activeElement === ult) { e.preventDefault(); pri.focus(); }
  }

  function mostrar(r) {
    if (aberto) fechar();
    aberto = true;
    focoAntes = document.activeElement;
    let iVit = 0;
    const raiz = document.createElement('div');
    raiz.id = 'rd-raiz';
    raiz.className = 'rd-veu';
    raiz.innerHTML = '<section class="rd-janela" role="dialog" aria-modal="true" aria-labelledby="rd-titulo" tabindex="-1"></section>';
    const jan = raiz.firstElementChild;
    const pintar = () => { jan.innerHTML = montar(r, iVit); if (r.vitorias?.length) marcarVista(r.vitorias[iVit]); };
    pintar();
    raiz.addEventListener('click', (e) => {
      if (e.target === raiz) { fechar(); return; }
      const nav = e.target.closest('[data-rd-vit]');
      if (nav) { iVit = Number(nav.dataset.rdVit); pintar(); jan.querySelector(`[data-rd-vit]:not([disabled])`)?.focus(); return; }
      if (e.target.closest('[data-rd-fechar]')) fechar();
    });
    document.body.appendChild(raiz);
    document.addEventListener('keydown', teclas, true);
    (jan.querySelector('.rd-comecar') || jan).focus({ preventScroll: true });
  }

  /** Abre o resumo. `auto` = primeira entrada do dia (não abre se não houver nada). */
  async function abrirResumoDoDia(auto) {
    const dia = lerDia();
    let r;
    try { r = await api('/api/hoje/resumo'); } catch (e) { if (!auto && typeof toast === 'function') toast(e.message || 'Não foi possível abrir o resumo', 'error'); return; }
    // Vitórias do dia continuam disponíveis ao reabrir (no servidor já constam como vistas).
    const jaVistas = (dia?.vitorias || []).filter((v) => !(r.vitorias || []).some((n) => n.id === v.id));
    const vitorias = [...(r.vitorias || []), ...jaVistas.map((v) => ({ ...v, _vista: true }))];
    gravarDia(vitorias.map(({ _vista, ...v }) => v));
    const resumo = { ...r, vitorias };
    if (auto && !(resumo.urgente.length + resumo.proximos.length + vitorias.length)) return;
    mostrar(resumo);
  }

  function botaoTopo() {
    const barra = document.querySelector('.topbar-actions');
    if (!barra || document.getElementById('rd-btn')) return;
    const b = document.createElement('button');
    b.id = 'rd-btn';
    b.type = 'button';
    b.className = 'bell-icon';
    b.title = 'Resumo do dia';
    b.setAttribute('aria-label', 'Resumo do dia');
    b.innerHTML = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 12h6M10 16h4"/></svg>';
    b.onclick = () => abrirResumoDoDia(false);
    barra.insertBefore(b, document.getElementById('bell-btn'));
  }

  let entrouHoje = false;
  function aoEntrar() {
    const app = document.getElementById('app-view');
    if (!app || app.classList.contains('hidden')) { entrouHoje = false; return; }
    if (typeof USER === 'undefined' || !USER || !EQUIPE.includes(USER.role)) return;
    botaoTopo();
    if (entrouHoje) return;
    entrouHoje = true;
    if (lerDia()) return; // já abriu hoje neste aparelho
    setTimeout(() => abrirResumoDoDia(true), 900); // deixa a tela inicial desenhar primeiro
  }

  window.abrirResumoDoDia = () => abrirResumoDoDia(false);
  const app = document.getElementById('app-view');
  if (app) new MutationObserver(aoEntrar).observe(app, { attributes: true, attributeFilter: ['class'] });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', aoEntrar); else aoEntrar();
})();
