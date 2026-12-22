// Motor único dos gráficos do CRM (22/12/2026, pedido da Jessica: "mais bonito, mais
// fluido, com mais movimentos, responsivo para todos os tipos de telas").
//
// Quem usa só chama graficoMeses(linhas, opcoes) e põe o texto na tela; o resto
// (tamanho real da caixa, eixo, movimento, dica, toque, teclado) fica aqui dentro.
// <crm-barras> dá o movimento de crescer às barras em HTML com a classe .gr-cresce.
// Sem JavaScript de animação tudo já aparece completo: o movimento é só a entrada.

/** Degraus redondos para o eixo: { min, max, passos } cobrindo todos os valores e o zero. */
function graficoEscala(valores, alvo = 4) {
  const v = valores.map(Number).filter(Number.isFinite);
  let min = Math.min(0, ...v), max = Math.max(0, ...v);
  if (min === max) max = 1;
  const bruto = (max - min) / alvo, base = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * base).find((p) => p >= bruto) || bruto;
  min = Math.floor(min / passo) * passo; max = Math.ceil(max / passo) * passo;
  const passos = [];
  for (let i = 0; i <= Math.round((max - min) / passo); i++) passos.push(Number((min + i * passo).toFixed(6)));
  return { min, max, passos };
}

/** Número curto para o eixo: 12500 → "12,5 mil". */
function graficoCurto(n) {
  const a = Math.abs(n), f = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  return a >= 1e6 ? `${f(n / 1e6)} mi` : a >= 1000 ? `${f(n / 1000)} mil` : f(n);
}

/** Curva suave que nunca passa do valor real (cúbica monótona). pontos: [[x, y]]. */
function graficoCurva(p) {
  if (p.length < 2) return p.length ? `M${p[0][0]},${p[0][1]}` : '';
  const n = p.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  let s = `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = (p[i + 1][0] - p[i][0]) / 3;
    s += `C${(p[i][0] + h).toFixed(1)},${(p[i][1] + m[i] * h).toFixed(1)} ${(p[i + 1][0] - h).toFixed(1)},${(p[i + 1][1] - m[i + 1] * h).toFixed(1)} ${p[i + 1][0].toFixed(1)},${p[i + 1][1].toFixed(1)}`;
  }
  return s;
}

/**
 * Gráfico por mês ou por dia.
 * linhas: [{ label, v: [valor de cada série], extra?: texto a mais na dica, cheio?: ponto cheio }]
 * opcoes: { series: [{ nome, cor, tipo: 'barra' | 'linha' | 'area' }], dinheiro, titulo, empilhado, metas: [{ nome, valor, cor }] }
 */
function graficoMeses(linhas, opcoes = {}) {
  const lista = linhas || [];
  if (!lista.some((l) => l.v.some((n) => Number(n)))) return '<div class="empty" style="padding:16px">Sem dados no período</div>';
  const series = opcoes.series || [{ nome: 'Total', cor: 'var(--gold)' }];
  const texto = (n) => (opcoes.dinheiro ? money(n) : Number(n || 0).toLocaleString('pt-BR'));
  const legenda = series.length > 1 ? `<div class="chart-legend">${series.map((s) => `<span class="lg"><span class="sw${s.tipo === 'linha' ? ' sw-linha' : ''}" style="background:${s.cor}"></span>${esc(s.nome)}</span>`).join('')}</div>` : '';
  const tabela = `<table class="gr-leitor"><caption>${esc(opcoes.titulo || 'Valores do gráfico')}</caption><tr><th>Período</th>${series.map((s) => `<th>${esc(s.nome)}</th>`).join('')}</tr>${lista.map((l) => `<tr><td>${esc(l.label)}</td>${series.map((_, i) => `<td>${texto(l.v[i])}</td>`).join('')}</tr>`).join('')}</table>`;
  return `${legenda}<crm-grafico dados="${esc(JSON.stringify({ linhas: lista, series, empilhado: !!opcoes.empilhado, dinheiro: !!opcoes.dinheiro, metas: opcoes.metas || [] }))}">${tabela}</crm-grafico>`;
}

/**
 * Barra única dividida em partes (temperatura, decisões, dias parados).
 * partes: [{ n, cor, rotulo, attrs? }]. Com attrs a parte é clicável; sem attrs, só mostra a dica.
 * opcoes: { titulo, mini: barra fina de tabela, sem porcentagem escrita }
 */
function barraPartes(partes, opcoes = {}) {
  const tot = partes.reduce((s, p) => s + (Number(p.n) || 0), 0), titulo = opcoes.titulo || '';
  const pct = (n) => `${((n / tot) * 100).toLocaleString('pt-BR', { maximumFractionDigits: n / tot < 0.1 ? 1 : 0 })}%`;
  return `<span class="gr-partes gr-cresce${opcoes.mini ? ' gr-mini' : ''}" role="group" aria-label="${esc(titulo || 'Divisão')}">${tot ? partes.filter((p) => p.n).map((p) => {
    const dica = `${titulo ? `${titulo} · ` : ''}${p.rotulo}: ${p.n} de ${tot} (${pct(p.n)})`, tag = p.attrs ? 'button type="button"' : 'span role="img"';
    return `<${tag} class="gr-parte" ${p.attrs || ''} style="flex-grow:${p.n};background:${p.cor}" data-dica="${esc(dica)}" aria-label="${esc(dica)}">${!opcoes.mini && p.n / tot >= 0.14 ? `<b>${Math.round((p.n / tot) * 100)}%</b>` : ''}</${p.attrs ? 'button' : 'span'}>`;
  }).join('') : ''}</span>`;
}

if (typeof window !== 'undefined' && window.customElements && !customElements.get('crm-grafico')) {
  /** Chama fn quando o elemento entra na tela; nunca deixa de chamar (garantia de 3 s). */
  const aoAparecer = (alvo, fn) => {
    let feito = false;
    const ir = () => { if (feito) return; feito = true; obs?.disconnect(); clearTimeout(t); fn(); };
    const obs = window.IntersectionObserver ? new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) ir(); }, { threshold: 0.12 }) : null;
    const t = setTimeout(ir, obs ? 3000 : 0);
    obs?.observe(alvo);
  };
  const doisQuadros = (fn) => requestAnimationFrame(() => requestAnimationFrame(fn));

  class CrmBarras extends HTMLElement {
    connectedCallback() {
      if (this.pronto) return;
      this.pronto = true;
      this.classList.add('aguarda');
      this.querySelectorAll('.gr-cresce').forEach((b, i) => b.style.setProperty('--i', Math.min(i, 12)));
      aoAparecer(this, () => doisQuadros(() => this.classList.remove('aguarda')));
    }
  }
  customElements.define('crm-barras', CrmBarras);

  class CrmGrafico extends HTMLElement {
    connectedCallback() {
      if (this.d) return;
      try { this.d = JSON.parse(this.getAttribute('dados')); } catch { return; }
      this.palco = document.createElement('div'); this.palco.className = 'gr-palco'; this.palco.tabIndex = 0;
      this.palco.setAttribute('role', 'group');
      this.palco.setAttribute('aria-label', 'Gráfico. Use as setas para ver cada período.');
      this.dica = document.createElement('div'); this.dica.className = 'gr-dica'; this.dica.setAttribute('role', 'status');
      this.append(this.palco, this.dica);
      this.classList.add('aguarda');
      this.obs = new ResizeObserver(() => this.desenhar()); this.obs.observe(this);
      this.desenhar();
      aoAparecer(this, () => doisQuadros(() => this.classList.remove('aguarda')));
      const p = this.palco;
      const porX = (e) => { const r = p.getBoundingClientRect(); this.marcar(Math.floor((e.clientX - r.left - this.g.l) / this.g.passo)); };
      p.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') porX(e); });
      p.addEventListener('pointerdown', porX);
      p.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.marcar(null); });
      p.addEventListener('blur', () => this.marcar(null));
      p.addEventListener('keydown', (e) => {
        const passo = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (e.key === 'Escape') this.marcar(null);
        if (passo) { e.preventDefault(); this.marcar(this.sel == null ? (passo > 0 ? 0 : this.d.linhas.length - 1) : this.sel + passo); }
      });
    }

    disconnectedCallback() { this.obs?.disconnect(); }

    texto(n) { return this.d.dinheiro ? money(n) : Number(n || 0).toLocaleString('pt-BR'); }

    desenhar() {
      const W = Math.floor(this.clientWidth);
      if (!W || W === this.larg) return;
      this.larg = W;
      const { linhas, series, metas, empilhado } = this.d, n = linhas.length;
      const H = Math.round(Math.max(180, Math.min(280, W * 0.38)));
      const e = graficoEscala([...linhas.flatMap((l) => (empilhado ? [l.v.reduce((t, v) => t + (Number(v) || 0), 0)] : l.v)), ...metas.map((m) => m.valor)], W < 420 ? 3 : 4);
      const barras = series.map((s, i) => i).filter((i) => (series[i].tipo || 'barra') === 'barra');
      const uma = series.length === 1 && barras.length === 1;
      const l = Math.max(...e.passos.map((p) => graficoCurto(p).length)) * 6.4 + 12, t = uma || metas.length ? 22 : 10, b = 26, r = 6;
      const passo = (W - l - r) / n, y = (v) => t + (H - t - b) * (1 - (v - e.min) / (e.max - e.min)), cx = (i) => l + passo * (i + 0.5);
      this.g = { l, passo, W };
      const lb = Math.max(2, Math.min(uma ? 44 : 22, (passo * 0.68) / (empilhado ? 1 : Math.max(1, barras.length)) - 2)) * (empilhado && passo > 40 ? 1.5 : 1);
      const pula = Math.max(1, Math.ceil(46 / passo));
      let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><rect class="gr-faixa" x="0" y="${t - 6}" width="${passo.toFixed(1)}" height="${H - t - b + 6}" rx="4"/>`;
      for (const p of e.passos) s += `<line class="gr-fio${p === 0 ? ' gr-zero' : ''}" x1="${l}" x2="${W - r}" y1="${y(p)}" y2="${y(p)}"/><text class="gr-eixo" x="${l - 8}" y="${y(p) + 4}" text-anchor="end">${graficoCurto(p)}</text>`;
      linhas.forEach((li, i) => {
        s += `<g class="gr-col" data-i="${i}">`;
        let base = 0;
        barras.forEach((k, q) => {
          const v = Number(li.v[k]) || 0, de = empilhado ? base : 0;
          if (empilhado) base += v;
          const topo = Math.min(y(de + v), y(de)), alt = Math.max(0, Math.abs(y(de + v) - y(de)) - (empilhado ? 1.5 : 0));
          const x = empilhado ? cx(i) - lb / 2 : cx(i) - (barras.length * (lb + 2) - 2) / 2 + q * (lb + 2);
          if (alt > 0.4) s += `<rect class="gr-barra${v < 0 ? ' gr-neg' : ''}" style="fill:${series[k].cor};--i:${Math.min(i, 14)}" x="${x.toFixed(1)}" y="${topo.toFixed(1)}" width="${lb.toFixed(1)}" height="${alt.toFixed(1)}" rx="${Math.min(3, lb / 3).toFixed(1)}"/>`;
          if (uma && passo >= 30) s += `<text class="gr-num" style="--i:${Math.min(i, 14)}" x="${cx(i).toFixed(1)}" y="${(topo - 6).toFixed(1)}" text-anchor="middle">${graficoCurto(v)}</text>`;
        });
        s += '</g>';
        if ((n - 1 - i) % pula === 0) s += `<text class="gr-eixo" x="${cx(i).toFixed(1)}" y="${H - 7}" text-anchor="middle">${esc(li.label)}</text>`;
      });
      for (const m of metas) s += `<line class="gr-meta" style="stroke:${m.cor}" x1="${l}" x2="${W - r}" y1="${y(m.valor)}" y2="${y(m.valor)}"/><text class="gr-meta-txt" style="fill:${m.cor}" x="${W - r}" y="${y(m.valor) - 6}" text-anchor="end">${esc(W < 520 ? m.nome : m.detalhe || m.nome)}</text>`;
      series.forEach((se, k) => {
        if ((se.tipo || 'barra') === 'barra') return;
        const c = graficoCurva(linhas.map((li, i) => [cx(i), y(Number(li.v[k]) || 0)]));
        if (se.tipo === 'area') s += `<path class="gr-area" style="fill:${se.cor}" d="${c}L${cx(n - 1)},${y(0)}L${cx(0)},${y(0)}Z"/>`;
        s += `<path class="gr-linha" style="stroke:${se.cor}" pathLength="1" d="${c}"/>`;
        linhas.forEach((li, i) => { s += `<circle class="gr-ponto" data-i="${i}" style="stroke:${se.cor};--i:${Math.min(i, 14)}${li.cheio ? `;fill:${se.cor}` : ''}" cx="${cx(i).toFixed(1)}" cy="${y(Number(li.v[k]) || 0).toFixed(1)}" r="${passo < 16 ? 0 : li.cheio ? 4.5 : 3.2}"/>`; });
      });
      this.palco.innerHTML = `${s}</svg>`;
      this.marcar(null);
    }

    marcar(i) {
      const { linhas, series } = this.d, li = i == null || i < 0 || i >= linhas.length ? null : linhas[i];
      this.sel = li ? i : null;
      this.classList.toggle('marcado', !!li);
      this.palco.querySelectorAll('[data-i]').forEach((g) => g.classList.toggle('on', !!li && Number(g.dataset.i) === i));
      if (!li) return;
      const { l, passo, W } = this.g;
      this.palco.querySelector('.gr-faixa').style.transform = `translateX(${l + passo * i}px)`;
      this.dica.innerHTML = `<strong>${esc(li.label)}</strong>${series.map((s, k) => `<span><i style="background:${s.cor}"></i>${esc(s.nome)}<b>${this.texto(li.v[k])}</b></span>`).join('')}${li.extra ? `<small>${esc(li.extra)}</small>` : ''}`;
      const w = this.dica.offsetWidth, meio = l + passo * (i + 0.5);
      const x = meio + passo / 2 + 10 + w <= W ? meio + passo / 2 + 10 : Math.max(0, meio - passo / 2 - 10 - w);
      this.dica.style.transform = `translate(${Math.min(x, Math.max(0, W - w))}px, ${this.palco.offsetTop + 8}px)`;
    }
  }
  customElements.define('crm-grafico', CrmGrafico);

  // Dica das barras em HTML: <... data-dica="texto">. Mouse, toque e teclado.
  let dica = null;
  const mostrar = (alvo, x, y) => {
    if (!dica) { dica = document.createElement('div'); dica.className = 'gr-dica-solta'; dica.setAttribute('role', 'tooltip'); document.body.append(dica); }
    dica.textContent = alvo.dataset.dica;
    const w = dica.offsetWidth, h = dica.offsetHeight;
    dica.style.transform = `translate(${Math.max(8, Math.min(innerWidth - w - 8, x - w / 2))}px, ${y - h - 12 < 8 ? y + 18 : y - h - 12}px)`;
    dica.classList.add('on');
  };
  const esconder = () => dica?.classList.remove('on');
  const comDica = (e) => (e.target.closest ? e.target.closest('[data-dica]') : null);
  document.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; const a = comDica(e); if (a) mostrar(a, e.clientX, e.clientY); else esconder(); }, { passive: true });
  document.addEventListener('pointerdown', (e) => { const a = comDica(e); if (a) mostrar(a, e.clientX, e.clientY); else esconder(); }, { passive: true });
  document.addEventListener('focusin', (e) => { const a = comDica(e); if (a && a.matches(':focus-visible')) { const r = a.getBoundingClientRect(); mostrar(a, r.left + r.width / 2, r.top); } });
  document.addEventListener('focusout', esconder);
  document.addEventListener('scroll', esconder, { passive: true, capture: true });
}
