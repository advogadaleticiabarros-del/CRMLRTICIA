// ── Escritório virtual + Métricas da IA ─────────────────────────────────────
// Usa os globais de app.js (api, el, esc, $, openModal, toast, USER) e registra
// a rota em ROUTES. Sala isométrica em SVG com os agentes em estilo minifigura:
// quem está trabalhando digita na mesa, quem está parado circula (café,
// biblioteca, pebolim, videogame), quem está desligado cochila e quem deu erro
// fica na mesa com alerta. A pessoa logada anda pelas setas ou clicando no
// chão e, perto de um agente, vê o trabalho dele ou o chama ao gabinete.
// Os nós SVG são criados uma vez e só reposicionados a cada quadro, para as
// animações de CSS (digitar, andar, piscar) não reiniciarem.
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const LARG = 62, ALT = 36, W = 22;
  // Profundidade do andar: cresce conforme as salas dos setores (planejarSala).
  let D = 13.5;
  const LIN_ESP = 1.55, CORREDOR = 0.9;
  const ESPINHA_X = 9.7, ALA_X = 15.4, CORREDOR_ALA_Y = 3.85;
  const VELOCIDADE = 1.5;
  const AMARELO = '#f6c90e', AMARELO_SOMBRA = '#d9ac00';
  const COR_STATUS = { trabalhando: '#22c55e', parado: '#eab308', desligado: '#94a3b8', erro: '#ef4444' };
  const ROTULO_STATUS = { trabalhando: 'Trabalhando agora', parado: 'Parado', desligado: 'Desligado', erro: 'Com erro' };
  const COR_TEXTO_STATUS = { trabalhando: '#16a34a', parado: '#ca8a04', desligado: '#64748b', erro: '#dc2626' };

  const iso = (x, y) => ({ x: (x - y) * LARG, y: (x + y) * ALT });
  const pts = (...p) => p.map((q) => `${q.x},${q.y}`).join(' ');
  const up = (p, k) => ({ x: p.x, y: p.y - k });
  const r1 = (n) => Math.round(n * 10) / 10;
  const ANG = r1(Math.atan2(ALT, LARG) * 180 / Math.PI);

  // ── Lugares ───────────────────────────────────────────────────────────────
  const VAGAS = [
    { id: 'cafe1', atividade: 'cafe', p: { x: 13.8, y: 3.2 } },
    { id: 'cafe2', atividade: 'cafe', p: { x: 14.6, y: 3.2 } },
    { id: 'livro1', atividade: 'biblioteca', p: { x: 11.1, y: 1.0 } },
    { id: 'livro2', atividade: 'biblioteca', p: { x: 12.7, y: 1.0 } },
    { id: 'pebolim1', atividade: 'pebolim', p: { x: 11.4, y: 4.6 } },
    { id: 'pebolim2', atividade: 'pebolim', p: { x: 11.4, y: 6.2 } },
    { id: 'game1', atividade: 'videogame', p: { x: 13.2, y: 6.5 } },
    { id: 'game2', atividade: 'videogame', p: { x: 14.0, y: 6.5 } },
    { id: 'cafe3', atividade: 'cafe', p: { x: 12.6, y: 8.9 } },
  ];
  // Mesas fora das salas: o Cérebro trabalha dentro da biblioteca.
  const MESAS_ESPECIAIS = { cerebro: { bx: 10.5, by: 2.3 } };
  /**
   * Salas dos setores (13/11/2026, pedido da Jessica: "separe os setores, com
   * corredores e espaços separados"). Duas colunas de salas com um corredor no
   * meio (x 4,5–5,3) e a espinha à direita (x ≈ 9,7); entre uma sala e outra da
   * mesma coluna há um corredor, e na frente de todas o corredor da frente.
   * Sala de setor grande: 2 mesas por fileira, porta na parede da direita.
   * Dois setores pequenos (até 2 agentes) seguidos dividem o espaço lado a lado,
   * 1 mesa por fileira; a sala da esquerda abre a porta para o corredor da frente.
   * As maiores entram primeiro, cada uma na coluna mais curta.
   */
  const COLUNAS = [{ x0: 0.3, x1: 4.5, corredorX: 4.9 }, { x0: 5.3, x1: 9.5, corredorX: ESPINHA_X }];
  const alturaDaSala = (fileiras) => 1.0 + (fileiras - 1) * LIN_ESP + 1.05;
  function planejarSala(agentes, setores) {
    const lista = (setores && setores.length ? setores : []).slice();
    const conhecidos = new Set(lista.map((x) => x.id));
    if (agentes.some((a) => !conhecidos.has(a.setor))) lista.push({ id: '_outros', nome: 'Outros', emoji: '👥', cor: '#64748b' });
    const grupos = lista
      .map((st) => ({ st, ags: agentes.filter((a) => !MESAS_ESPECIAIS[a.id] && (st.id === '_outros' ? !conhecidos.has(a.setor) : a.setor === st.id)) }))
      .filter((g) => g.ags.length);
    const celulas = [];
    for (let i = 0; i < grupos.length; i++) {
      const g = grupos[i], h = grupos[i + 1];
      if (g.ags.length <= 2 && h && h.ags.length <= 2) { celulas.push({ dupla: [g, h], fileiras: 2, i }); i++; }
      else celulas.push({ unica: g, fileiras: Math.ceil(g.ags.length / 2), i });
    }
    celulas.sort((a, b) => b.fileiras - a.fileiras || a.i - b.i);
    const fundo = [0.3, 0.3], vaos = [[], []], salas = [], mesas = {};
    for (const c of celulas) {
      const col = fundo[0] <= fundo[1] ? 0 : 1, C = COLUNAS[col];
      const y0 = fundo[col] > 0.3 ? fundo[col] + CORREDOR : 0.3;
      if (fundo[col] > 0.3) vaos[col].push(fundo[col] + CORREDOR / 2);
      const y1 = y0 + alturaDaSala(c.fileiras), meio = (C.x0 + C.x1) / 2;
      const partes = c.unica ? [{ g: c.unica, x0: C.x0, x1: C.x1, porFileira: 2, porta: 'direita' }]
        : [{ g: c.dupla[0], x0: C.x0, x1: meio, porFileira: 1, porta: 'frente' }, { g: c.dupla[1], x0: meio, x1: C.x1, porFileira: 1, porta: 'direita' }];
      for (const pt of partes) {
        const sala = { ...pt.g.st, x0: pt.x0, x1: pt.x1, y0, y1, coluna: col, porta: pt.porta, faixaX: pt.x1 - 0.28, portaY: y1 - 0.75 };
        pt.g.ags.forEach((a, k) => {
          const bx = pt.x0 + 0.35 + (k % pt.porFileira) * 2.1, by = y0 + 1.0 + Math.floor(k / pt.porFileira) * LIN_ESP;
          mesas[a.id] = { bx, by, sala, corrY: by - 0.75, assento: { x: bx + 0.62, y: by - 0.38 } };
        });
        salas.push(sala);
      }
      fundo[col] = y1;
    }
    const fundoMax = Math.max(...fundo);
    for (const a of agentes) {
      const esp = MESAS_ESPECIAIS[a.id];
      if (esp) mesas[a.id] = { bx: esp.bx, by: esp.by, sala: null, assento: { x: esp.bx + 0.62, y: esp.by - 0.38 } };
    }
    // Do corredor do meio até a espinha: pelos corredores da coluna da direita ou pelo da frente.
    const passagens = [...vaos[1], fundoMax + 0.6];
    return { mesas, zonas: salas, salas, passagens, profundidade: Math.max(13.5, fundoMax + 1.2) };
  }
  let SALAS = [], PASSAGENS = [];
  const salaEm = (p) => SALAS.find((x) => p.x > x.x0 && p.x < x.x1 && p.y > x.y0 && p.y < x.y1) || null;
  /** Caminho de dentro de uma sala até a espinha: fileira → faixa livre → porta → corredor. */
  function saidaDaSala(sala, p, fileiraY) {
    const r = [];
    const y = fileiraY != null ? fileiraY : p.y;
    if (fileiraY != null) r.push({ x: p.x, y });
    r.push({ x: sala.faixaX, y });
    if (sala.porta === 'direita') r.push({ x: sala.faixaX, y: sala.portaY }, { x: sala.x1 + 0.4, y: sala.portaY });
    else r.push({ x: sala.faixaX, y: sala.y1 + CORREDOR / 2 });
    const C = COLUNAS[sala.coluna], ult = r[r.length - 1];
    if (ult.x !== C.corredorX) r.push({ x: C.corredorX, y: ult.y });
    if (C.corredorX !== ESPINHA_X) {
      const c = PASSAGENS.reduce((m, v) => (Math.abs(v - ult.y) < Math.abs(m - ult.y) ? v : m), PASSAGENS[PASSAGENS.length - 1]);
      r.push({ x: C.corredorX, y: c }, { x: ESPINHA_X, y: c });
    }
    return r;
  }
  const MESA_REUNIAO = { x: 18.7, y: 1.7 };
  const LUGARES_REUNIAO = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    return { x: MESA_REUNIAO.x + Math.cos(a) * 1.8, y: MESA_REUNIAO.y + Math.sin(a) * 1.1 };
  });
  const MESA_DRA = { x: 18.2, y: 5.6, w: 1.8, d: 0.75 };
  const CADEIRA_DRA = { x: 19.1, y: 5.25 };
  const LUGARES_SALA = [{ x: 18.3, y: 7.2 }, { x: 19.3, y: 7.2 }, { x: 17.4, y: 7.0 }, { x: 20.2, y: 7.0 }, { x: 18.8, y: 8.0 }];

  /** Caminho até a espinha. `m` = mesa (quando sai ou vai para a própria mesa). */
  function saida(p, m) {
    if (p.x > ALA_X) return [{ x: 15.9, y: p.y }, { x: 15.9, y: CORREDOR_ALA_Y }, { x: ESPINHA_X, y: CORREDOR_ALA_Y }];
    const sala = (m && m.sala) || salaEm(p);
    if (sala) return saidaDaSala(sala, p, m && m.sala ? m.corrY : null);
    return [{ x: ESPINHA_X, y: p.y }];
  }
  const rota = (de, para, mDe, mPara) => [...saida(de, mDe), ...saida(para, mPara).reverse(), para];

  function andar(e, passo) {
    e.andando = e.caminho.length > 0;
    let resta = passo;
    while (resta > 0 && e.caminho.length) {
      const alvo = e.caminho[0], dx = alvo.x - e.pos.x, dy = alvo.y - e.pos.y, dist = Math.hypot(dx, dy);
      if (dist <= resta) { e.pos = { ...alvo }; e.caminho.shift(); resta -= dist; }
      else { e.pos = { x: e.pos.x + (dx / dist) * resta, y: e.pos.y + (dy / dist) * resta }; resta = 0; }
    }
  }

  // ── Temas festivos (13/11/2026, pedido da Jessica) ──────────────────────────
  // Entram sozinhos pela data de Brasília; o seletor "Tema" da barra escolhe à mão
  // (fica guardado só neste navegador). Cada tema decora as paredes (varal e
  // faixa), põe um enfeite no chão, chapéu nos agentes e, alguns, confete ou neve.
  const TEMAS = {
    natal: { id: 'natal', nome: 'Natal', emoji: '🎄', faixa: 'Feliz Natal! 🎄', fundoFaixa: '#b91c1c', corFaixa: '#fff', varal: 'luzes', enfeite: 'arvore', particulas: 'neve', chapeu: 'noel' },
    reveillon: { id: 'reveillon', nome: 'Réveillon', emoji: '🥂', faixa: 'Feliz Ano Novo! ✨', fundoFaixa: '#0f172a', corFaixa: '#e7c77d', varal: 'estrelas', enfeite: 'fogos', particulas: 'dourado', chapeu: 'festa' },
    carnaval: { id: 'carnaval', nome: 'Carnaval', emoji: '🎭', faixa: 'Bom Carnaval! 🎉', fundoFaixa: '#7c3aed', corFaixa: '#fde047', varal: 'serpentina', enfeite: 'mascaras', particulas: 'confete', chapeu: 'mascara' },
    mulher: { id: 'mulher', nome: 'Dia da Mulher', emoji: '🌷', faixa: '8 de março · Dia Internacional da Mulher 🌷', fundoFaixa: '#be185d', corFaixa: '#fff', varal: 'flores', enfeite: 'flores', particulas: 'petalas', chapeu: null },
    pascoa: { id: 'pascoa', nome: 'Páscoa', emoji: '🐰', faixa: 'Feliz Páscoa! 🐣', fundoFaixa: '#fbcfe8', corFaixa: '#831843', varal: 'pastel', enfeite: 'ovos', particulas: null, chapeu: 'coelho' },
    maes: { id: 'maes', nome: 'Dia das Mães', emoji: '💐', faixa: 'Feliz Dia das Mães! 💐', fundoFaixa: '#db2777', corFaixa: '#fff', varal: 'flores', enfeite: 'flores', particulas: 'petalas', chapeu: null },
    junina: { id: 'junina', nome: 'Festa Junina', emoji: '🌽', faixa: 'Arraiá do escritório! 🌽🔥', fundoFaixa: '#a16207', corFaixa: '#fff7ed', varal: 'bandeirinhas', enfeite: 'fogueira', particulas: null, chapeu: 'palha' },
    advogado: { id: 'advogado', nome: 'Dia do Advogado', emoji: '⚖️', faixa: '11 de agosto · Feliz Dia da Advocacia! ⚖️', fundoFaixa: '#1e293b', corFaixa: '#e7c77d', varal: 'baloes', enfeite: 'bolo', particulas: 'dourado', chapeu: 'festa' },
    independencia: { id: 'independencia', nome: 'Independência', emoji: '🇧🇷', faixa: '7 de Setembro · Independência do Brasil', fundoFaixa: '#15803d', corFaixa: '#fde047', varal: 'brasil', enfeite: 'bandeira', particulas: null, chapeu: null },
  };
  /** Domingo de Páscoa (algoritmo de Meeus/Butcher), em UTC à meia-noite. */
  function pascoa(ano) {
    const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(Date.UTC(ano, mes - 1, dia));
  }
  /** Tema da data (no horário de Brasília) ou null. A ordem resolve as sobreposições. */
  function temaDoDia(data) {
    const [ano, mes, dia] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' })
      .format(data).split('-').map(Number);
    const hoje = Date.UTC(ano, mes - 1, dia), DIA = 86400000;
    const md = mes * 100 + dia;
    const entre = (ini, fim) => md >= ini && md <= fim;
    const p = pascoa(ano).getTime(), perto = (de, ate) => hoje >= p + de * DIA && hoje <= p + ate * DIA;
    // Dia das Mães: 2º domingo de maio (vale de sexta a domingo).
    const primeiroMaio = new Date(Date.UTC(ano, 4, 1)).getUTCDay();
    const maes = Date.UTC(ano, 4, 1 + ((7 - primeiroMaio) % 7) + 7);
    if (entre(1227, 1231) || entre(101, 106)) return TEMAS.reveillon;
    if (entre(1201, 1226)) return TEMAS.natal;
    if (perto(-51, -46)) return TEMAS.carnaval;
    if (perto(-7, 1)) return TEMAS.pascoa;
    if (entre(306, 308)) return TEMAS.mulher;
    if (hoje >= maes - 2 * DIA && hoje <= maes) return TEMAS.maes;
    if (entre(601, 710)) return TEMAS.junina;
    if (entre(809, 811)) return TEMAS.advogado;
    if (entre(901, 907)) return TEMAS.independencia;
    return null;
  }
  if (typeof window !== 'undefined') window.EscritorioTemas = { TEMAS, temaDoDia, pascoa };
  // Para os testes: planta das salas e caminhos (tests/escritorioFrontend.test.mjs).
  if (typeof window !== 'undefined') window.EscritorioPlanta = { planejarSala, rota, usarPlano: (pl) => { SALAS = pl.salas; PASSAGENS = pl.passagens; }, ESPINHA_X };

  /** Tema escolhido no seletor: 'auto' (pela data), 'nenhum' ou o id de um tema. */
  const CHAVE_TEMA = 'escritorio-tema';
  const lerEscolhaTema = () => { try { return localStorage.getItem(CHAVE_TEMA) || 'auto'; } catch { return 'auto'; } };
  const gravarEscolhaTema = (v) => { try { localStorage.setItem(CHAVE_TEMA, v); } catch { /* sem armazenamento: vale só nesta visita */ } };
  const resolverTema = (escolha) => (escolha === 'nenhum' ? null : escolha === 'auto' ? temaDoDia(new Date()) : TEMAS[escolha] || null);
  let temaAtivo = null;

  // Varal no alto das duas paredes do fundo.
  function varalDoTema(t) {
    const H = 134, cores = {
      luzes: ['#ef4444', '#facc15', '#22c55e', '#3b82f6', '#f97316'], bandeirinhas: ['#ef4444', '#2563eb', '#facc15', '#16a34a', '#f97316', '#db2777'],
      pastel: ['#fbcfe8', '#bfdbfe', '#fde68a', '#bbf7d0', '#ddd6fe'], brasil: ['#16a34a', '#facc15'], serpentina: ['#ec4899', '#facc15', '#22d3ee', '#a3e635', '#a855f7'],
      baloes: ['#e7c77d', '#1e293b', '#b91c1c', '#e7c77d', '#0f172a'], estrelas: ['#e7c77d'], flores: ['#f472b6'],
    }[t.varal] || ['#e7c77d'];
    const trechos = [];
    const parede = (a, b, n) => Array.from({ length: n }, (_, k) => [a(k / n), a((k + 1) / n)]).forEach(([p, q]) => trechos.push([p, q]));
    parede((f) => up(iso(0.3 + f * (W - 0.6), 0), H), null, 14);
    parede((f) => up(iso(0, D - 0.3 - f * (D - 0.6)), H), null, 9);
    let k = 0, html = '';
    for (const [p, q] of trechos) {
      const meio = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 + 9 };
      const ponto = (f) => ({ x: (1 - f) ** 2 * p.x + 2 * (1 - f) * f * meio.x + f ** 2 * q.x, y: (1 - f) ** 2 * p.y + 2 * (1 - f) * f * meio.y + f ** 2 * q.y });
      html += `<path d="M ${r1(p.x)} ${r1(p.y)} Q ${r1(meio.x)} ${r1(meio.y)} ${r1(q.x)} ${r1(q.y)}" stroke="${t.varal === 'serpentina' ? cores[k % cores.length] : '#475569'}" stroke-width="${t.varal === 'serpentina' ? 2.5 : 1}" fill="none"/>`;
      for (const f of [0.2, 0.5, 0.8]) {
        const c = ponto(f), cor = cores[k++ % cores.length], x = r1(c.x), y = r1(c.y);
        if (t.varal === 'luzes') html += `<circle class="pisca" style="animation-delay:${(k % 5) * 0.3}s" cx="${x}" cy="${y + 3}" r="3.2" fill="${cor}"/>`;
        else if (['bandeirinhas', 'pastel', 'brasil'].includes(t.varal)) html += `<polygon points="${x - 5},${y} ${x + 5},${y} ${x},${y + 11}" fill="${cor}"/>`;
        else if (t.varal === 'serpentina') html += `<path d="M ${x} ${y} q 4 6 0 12 q -4 6 0 12" stroke="${cor}" stroke-width="2" fill="none"/>`;
        else if (t.varal === 'baloes') html += `<g><line x1="${x}" y1="${y}" x2="${x}" y2="${y + 8}" stroke="#94a3b8"/><ellipse cx="${x}" cy="${y + 15}" rx="5.5" ry="7" fill="${cor}"/></g>`;
        else if (t.varal === 'flores') html += `<text x="${x}" y="${y + 10}" font-size="10" text-anchor="middle">${['🌸', '🌷', '🌼'][k % 3]}</text>`;
        else html += `<text class="pisca" style="animation-delay:${(k % 4) * 0.4}s" x="${x}" y="${y + 9}" font-size="10" fill="${cor}" text-anchor="middle">✦</text>`;
      }
    }
    return html;
  }
  // Faixa na parede da esquerda (depois da janela).
  function faixaDoTema(t) {
    const y0 = 4.3, y1 = 10.6, a = up(iso(0, y0), 116), b = up(iso(0, y1), 116), c = up(iso(0, y1), 90), e = up(iso(0, y0), 90);
    const m = { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 + 4 };
    return `<polygon points="${pts(a, b, c, e)}" fill="${t.fundoFaixa}" stroke="#fff" stroke-width="2"/>
      <text x="${r1(m.x)}" y="${r1(m.y)}" font-size="13" font-weight="900" fill="${t.corFaixa}" text-anchor="middle" transform="rotate(${-ANG} ${r1(m.x)} ${r1(m.y - 4)})">${esc(t.faixa)}</text>`;
  }
  const LUGAR_ENFEITE = { x: 13.4, y: 11.2 };
  /** Enfeite do chão (árvore, fogueira, bandeira…) e o que vai nas paredes e mesas. */
  function enfeiteDoTema(t) {
    const b = iso(LUGAR_ENFEITE.x, LUGAR_ENFEITE.y), x = r1(b.x), y = r1(b.y);
    switch (t.enfeite) {
      case 'arvore': return `<ellipse cx="${x}" cy="${y}" rx="34" ry="12" fill="rgba(15,23,42,.18)"/>
        <rect x="${x - 5}" y="${y - 18}" width="10" height="18" fill="#78350f"/>
        ${[[0, 46, 38], [26, 38, 31], [50, 28, 23]].map(([dy, w, h]) => `<polygon points="${x - w},${y - 14 - dy} ${x + w},${y - 14 - dy} ${x},${y - 14 - dy - h - 18}" fill="${dy ? '#16a34a' : '#15803d'}"/>`).join('')}
        ${[[-24, -26], [18, -30], [-10, -50], [14, -60], [-4, -78], [24, -22], [-30, -20]].map(([dx, dy], k) => `<circle class="pisca" style="animation-delay:${k * 0.25}s" cx="${x + dx}" cy="${y + dy}" r="4" fill="${['#ef4444', '#facc15', '#3b82f6', '#f97316'][k % 4]}"/>`).join('')}
        <text x="${x}" y="${y - 108}" font-size="22" text-anchor="middle">⭐</text>
        ${caixa(LUGAR_ENFEITE.x + 0.6, LUGAR_ENFEITE.y + 0.1, 0.45, 0.45, 18, '#ef4444', '#b91c1c', '#991b1b')}${caixa(LUGAR_ENFEITE.x - 0.5, LUGAR_ENFEITE.y + 0.5, 0.4, 0.4, 14, '#3b82f6', '#1d4ed8', '#1e40af')}`;
      case 'fogueira': return `<ellipse cx="${x}" cy="${y}" rx="30" ry="10" fill="rgba(15,23,42,.18)"/>
        <path d="M ${x - 24} ${y - 2} L ${x + 22} ${y - 12} M ${x - 22} ${y - 12} L ${x + 24} ${y - 2}" stroke="#78350f" stroke-width="7" stroke-linecap="round"/>
        <g class="chama"><path d="M ${x - 16} ${y - 8} Q ${x - 20} ${y - 34} ${x} ${y - 58} Q ${x + 4} ${y - 38} ${x + 12} ${y - 44} Q ${x + 22} ${y - 24} ${x + 14} ${y - 8} Z" fill="#f97316"/>
        <path d="M ${x - 8} ${y - 8} Q ${x - 8} ${y - 26} ${x + 2} ${y - 38} Q ${x + 12} ${y - 22} ${x + 8} ${y - 8} Z" fill="#facc15"/></g>
        <text x="${x + 36}" y="${y - 4}" font-size="18">🌽</text><text x="${x - 52}" y="${y - 2}" font-size="16">🍿</text>`;
      case 'bandeira': return `<ellipse cx="${x}" cy="${y}" rx="14" ry="5" fill="rgba(15,23,42,.18)"/>
        <line x1="${x}" y1="${y}" x2="${x}" y2="${y - 120}" stroke="#94a3b8" stroke-width="3"/>
        <g class="tremula"><rect x="${x + 1}" y="${y - 120}" width="62" height="42" fill="#16a34a"/><polygon points="${x + 5},${y - 99} ${x + 32},${y - 116} ${x + 59},${y - 99} ${x + 32},${y - 82}" fill="#facc15"/><circle cx="${x + 32}" cy="${y - 99}" r="10" fill="#1d4ed8"/></g>`;
      case 'ovos': return [[-40, 4], [-12, 14], [22, 6], [46, 16], [6, -6], [-58, 18]].map(([dx, dy], k) => `<ellipse cx="${x + dx}" cy="${y + dy - 8}" rx="7" ry="9" fill="${['#f9a8d4', '#93c5fd', '#fde68a', '#86efac', '#c4b5fd', '#fdba74'][k]}" stroke="#fff" stroke-width="1.5"/>`).join('')
        + `<text x="${x}" y="${y - 22}" font-size="34" text-anchor="middle">🐰</text>`;
      case 'flores': return `${caixa(LUGAR_ENFEITE.x - 0.2, LUGAR_ENFEITE.y - 0.2, 0.4, 0.4, 24, '#f9a8d4', '#ec4899', '#db2777')}<text x="${x}" y="${y - 30}" font-size="34" text-anchor="middle">💐</text>`;
      case 'bolo': return `<text x="${x}" y="${y - 8}" font-size="38" text-anchor="middle">🎂</text><text x="${x + 40}" y="${y - 30}" font-size="22">🎈</text><text x="${x - 46}" y="${y - 22}" font-size="22">🎈</text>`;
      case 'mascaras': return `<text x="${x}" y="${y - 6}" font-size="38" text-anchor="middle">🎭</text><text x="${x + 42}" y="${y - 2}" font-size="20">🎉</text>`;
      case 'fogos': return `<text x="${x}" y="${y - 6}" font-size="36" text-anchor="middle">🍾</text><text x="${x + 38}" y="${y - 2}" font-size="22">🥂</text>`;
      default: return '';
    }
  }
  // Fogos de artifício na janela (Réveillon) e máscaras na parede (Carnaval).
  function paredeExtraDoTema(t) {
    if (t.enfeite === 'fogos') {
      const jA = iso(0, 1.2), jB = iso(0, 3.2), m = { x: (jA.x + jB.x) / 2, y: (jA.y + jB.y) / 2 - 84 };
      return [[-10, -10, '#facc15'], [16, 8, '#f472b6'], [-22, 16, '#38bdf8']].map(([dx, dy, cor], k) => `<g class="fogo" style="animation-delay:${k * 0.7}s;transform-origin:${r1(m.x + dx)}px ${r1(m.y + dy)}px">${Array.from({ length: 8 }, (_, i) => { const ang = i * Math.PI / 4; return `<line x1="${r1(m.x + dx)}" y1="${r1(m.y + dy)}" x2="${r1(m.x + dx + Math.cos(ang) * 12)}" y2="${r1(m.y + dy + Math.sin(ang) * 12)}" stroke="${cor}" stroke-width="2" stroke-linecap="round"/>`; }).join('')}</g>`).join('');
    }
    if (t.enfeite === 'mascaras') return [3.0, 8.5, 16.6].map((xx) => { const p = up(iso(xx, 0), 64); return `<text x="${r1(p.x)}" y="${r1(p.y)}" font-size="24" text-anchor="middle">🎭</text>`; }).join('');
    return '';
  }
  /** Confete, neve ou pétalas caindo sobre a sala (some com "reduzir movimento"). */
  function particulasDoTema(t, caixaVista) {
    if (!t.particulas) return '';
    const cores = { neve: ['#fff'], confete: ['#ec4899', '#facc15', '#22d3ee', '#a3e635', '#a855f7', '#f97316'], dourado: ['#e7c77d', '#facc15', '#fff7ed'], petalas: ['#f9a8d4', '#fbcfe8', '#f472b6'] }[t.particulas];
    let semente = 7;
    const rnd = () => { semente = (semente * 9301 + 49297) % 233280; return semente / 233280; };
    return Array.from({ length: 34 }, (_, k) => {
      const x = r1(caixaVista.x + rnd() * caixaVista.w), dur = r1(7 + rnd() * 7), atraso = r1(-rnd() * dur), cor = cores[k % cores.length];
      const forma = t.particulas === 'neve' ? `<circle r="${r1(2.6 + rnd() * 2.4)}" fill="${cor}" stroke="#93c5fd" stroke-width="1"/>`
        : t.particulas === 'petalas' ? `<ellipse rx="3.5" ry="2" fill="${cor}"/>` : `<rect x="-2.5" y="-1.5" width="5" height="3" fill="${cor}"/>`;
      return `<g transform="translate(${x} ${r1(caixaVista.y)})"><g class="cai" style="animation-duration:${dur}s;animation-delay:${atraso}s;--queda:${r1(caixaVista.h)}px">${forma}</g></g>`;
    }).join('');
  }
  /** Chapéu do tema por cima do cabelo (base = topo da cabeça conforme o penteado). */
  function chapeuDoTema(tipo, penteado, cor) {
    const b = penteado === 'blackpower' || penteado === 'blackLongo' ? -94 : penteado === 'coque' ? -86 : -79;
    switch (tipo) {
      case 'noel': return `<g><polygon points="-12,${b + 2} 12,${b + 2} 17,${b - 18}" fill="#dc2626"/><rect x="-13.5" y="${b - 1}" width="27" height="6" rx="3" fill="#fff"/><circle cx="17" cy="${b - 18}" r="3.8" fill="#fff"/></g>`;
      case 'festa': return `<g><polygon points="-8,${b + 2} 8,${b + 2} 0,${b - 20}" fill="#e7c77d" stroke="#b45309" stroke-width=".8"/><path d="M -5 ${b - 4} L 5 ${b - 8} M -3 ${b - 11} L 3 ${b - 13}" stroke="${cor}" stroke-width="2"/><circle cx="0" cy="${b - 21}" r="3" fill="${cor}"/></g>`;
      case 'palha': return `<g><ellipse cx="0" cy="${b + 2}" rx="20" ry="5" fill="#eab308" stroke="#a16207" stroke-width="1"/><rect x="-10" y="${b - 9}" width="20" height="11" rx="4" fill="#facc15" stroke="#a16207" stroke-width=".8"/><rect x="-10" y="${b - 2}" width="20" height="3" fill="#dc2626"/></g>`;
      case 'coelho': return `<g><rect x="-12" y="${b}" width="24" height="3" rx="1.5" fill="#f9a8d4"/>${[-6, 6].map((dx) => `<ellipse cx="${dx}" cy="${b - 11}" rx="4.2" ry="12" fill="#fff" stroke="#e5e7eb"/><ellipse cx="${dx}" cy="${b - 10}" rx="2" ry="8" fill="#fbcfe8"/>`).join('')}</g>`;
      case 'mascara': return `<g><path d="M -13 -64 Q -6 -68 0 -62.5 Q 6 -68 13 -64 Q 13 -56 6 -56.5 Q 2 -57 0 -59.5 Q -2 -57 -6 -56.5 Q -13 -56 -13 -64 Z" fill="${cor}" stroke="#fde047" stroke-width="1.2"/><ellipse cx="-5" cy="-61" rx="2.4" ry="1.8" fill="#111"/><ellipse cx="5" cy="-61" rx="2.4" ry="1.8" fill="#111"/><path d="M 12 -64 Q 20 -76 16 -84" stroke="#ec4899" stroke-width="2.5" fill="none"/></g>`;
      case 'coroa': return `<g><path d="M -9 ${b + 1} L -9 ${b - 8} L -4.5 ${b - 3} L 0 ${b - 11} L 4.5 ${b - 3} L 9 ${b - 8} L 9 ${b + 1} Z" fill="#e7c77d" stroke="#b45309" stroke-width=".8"/><circle cx="0" cy="${b - 3}" r="1.6" fill="#dc2626"/></g>`;
      default: return '';
    }
  }

  // ── Peças ─────────────────────────────────────────────────────────────────
  function caixa(x, y, w, d, h, topo, esq, dir, z = 0) {
    const a = iso(x, y), b = iso(x + w, y), c = iso(x + w, y + d), e = iso(x, y + d);
    return `<g><polygon points="${pts(up(e, z), up(c, z), up(c, z + h), up(e, z + h))}" fill="${esq}"/>`
      + `<polygon points="${pts(up(b, z), up(c, z), up(c, z + h), up(b, z + h))}" fill="${dir}"/>`
      + `<polygon points="${pts(up(a, z + h), up(b, z + h), up(c, z + h), up(e, z + h))}" fill="${topo}"/></g>`;
  }

  // Todos de terno (escritório de advocacia): a cor do agente vai na gravata
  // (eles) ou no lenço/broche (elas) e no crachá.
  const VISUAL = {
    laya:        { cabelo: 'ondulado', corCabelo: '#6b21a8', feminina: true, terno: '#1e1b4b' },
    secretaria:  { cabelo: 'coque', corCabelo: '#3f2a1d', feminina: true, extra: 'oculos', terno: '#831843' },
    leitor:      { cabelo: 'curto', corCabelo: '#1c1917', feminina: false, extra: 'oculos', terno: '#1e293b' },
    djen:        { cabelo: 'curto', corCabelo: '#78350f', feminina: false, terno: '#1e3a8a', pele: '#c68642', peleSombra: '#a0692f' },
    tribunais:   { cabelo: 'chanel', corCabelo: '#9ca3af', feminina: true, extra: 'oculos', terno: '#334155' },
    email:       { cabelo: 'curto', corCabelo: '#2b2b2b', feminina: false, terno: '#164e63' },
    carteira:    { cabelo: 'curto', corCabelo: '#292524', feminina: false, terno: '#3f3f46', pele: '#e0ac69', peleSombra: '#b8864b' },
    prazos:      { cabelo: 'rabo', corCabelo: '#111827', feminina: true, extra: 'headset', terno: '#111827' },
    estagiario:  { cabelo: 'cacheado', corCabelo: '#1c1410', feminina: false, terno: '#475569', pele: '#8d5524', peleSombra: '#6b3f1b' },
    agenda:      { cabelo: 'longo', corCabelo: '#b45309', feminina: true, terno: '#4c1d95' },
    financeiro:  { cabelo: 'curto', corCabelo: '#3f2a1d', feminina: false, extra: 'oculos', terno: '#14532d' },
    comercial:   { cabelo: 'longo', corCabelo: '#1f1a17', feminina: true, terno: '#7c2d12' },
    whatsapp:    { cabelo: 'curto', corCabelo: '#1c1917', feminina: false, extra: 'headset', terno: '#1f2937' },
    assistente:  { cabelo: 'blackpower', corCabelo: '#1c1410', feminina: true, extra: 'headset', terno: '#0f172a', pele: '#7a4a2a', peleSombra: '#5a3520' },
    parcerias:   { cabelo: 'ondulado', corCabelo: '#7c2d12', feminina: true, terno: '#581c87' },
    relatorios:  { cabelo: 'chanel', corCabelo: '#facc15', feminina: true, extra: 'oculos', terno: '#374151' },
    guardiao:    { cabelo: 'curto', corCabelo: '#57534e', feminina: false, terno: '#18181b' },
    pesquisador: { cabelo: 'rabo', corCabelo: '#5b3a1a', feminina: true, extra: 'oculos', terno: '#115e59' },
    verificador: { cabelo: 'chanel', corCabelo: '#1f1a17', feminina: true, terno: '#881337', pele: '#8d5524', peleSombra: '#6b3f1b' },
    testador:    { cabelo: 'curto', corCabelo: '#57534e', feminina: false, extra: 'headset', terno: '#292524' },
    cerebro:     { cabelo: 'curto', corCabelo: '#d1d5db', feminina: false, extra: 'oculos', terno: '#134e4a' },
    produtor:    { cabelo: 'longo', corCabelo: '#7c2d12', feminina: true, terno: '#7c2d12' },
    fechador:    { cabelo: 'curto', corCabelo: '#1c1917', feminina: false, terno: '#0c4a6e', pele: '#c68642', peleSombra: '#a0692f' },
    coletor:     { cabelo: 'rabo', corCabelo: '#3f2a1d', feminina: true, extra: 'oculos', terno: '#365314' },
    atendente:   { cabelo: 'ondulado', corCabelo: '#3f2a1d', feminina: true, extra: 'headset', terno: '#701a75' },
    negociador:  { cabelo: 'curto', corCabelo: '#3f2a1d', feminina: false, extra: 'headset', terno: '#78350f', pele: '#e0ac69', peleSombra: '#b8864b' },
    copiloto:    { cabelo: 'curto', corCabelo: '#9ca3af', feminina: false, extra: 'oculos', terno: '#1e3a8a', pele: '#c68642', peleSombra: '#a0692f' },
    analista:    { cabelo: 'coque', corCabelo: '#1c1917', feminina: true, extra: 'oculos', terno: '#450a0a' },
    calculista:  { cabelo: 'curto', corCabelo: '#a8a29e', feminina: false, extra: 'oculos', terno: '#164e63' },
    voce:        { cabelo: 'longo', corCabelo: '#5a3825', feminina: true, terno: '#1e293b' },
    // A CEO (Dra. Letícia, advogada chefe): terno preto, lenço dourado e coroa.
    // Dra. Letícia é negra, de cabelo black grande caindo para baixo (Jessica, 13/11/2026).
    ceo:         { cabelo: 'blackLongo', corCabelo: '#120c08', feminina: true, extra: 'oculos', terno: '#0b0b0f', coroa: true, pele: '#6b3f22', peleSombra: '#4e2c17' },
  };

  function cabelo(tipo, cor, corAgente) {
    switch (tipo) {
      case 'rabo': return `<g><path d="M -12 -64 Q -12 -80 0 -80 Q 12 -80 12 -64 L 12 -60 Q 0 -70 -12 -60 Z" fill="${cor}"/><path class="rabo" d="M 10 -72 Q 26 -70 22 -50 Q 20 -44 16 -46 Q 18 -60 9 -64 Z" fill="${cor}"/><circle cx="11" cy="-70" r="2.5" fill="${corAgente}"/></g>`;
      case 'coque': return `<g><path d="M -12 -63 Q -12 -79 0 -79 Q 12 -79 12 -63 L 12 -59 Q 0 -68 -12 -59 Z" fill="${cor}"/><circle cx="0" cy="-83" r="7" fill="${cor}"/></g>`;
      case 'longo': return `<path d="M -13 -62 Q -13 -80 0 -80 Q 13 -80 13 -62 L 14 -36 L 9 -36 L 9 -58 Q 0 -66 -9 -58 L -9 -36 L -14 -36 Z" fill="${cor}"/>`;
      case 'bone': return `<g><path d="M -12 -66 Q -12 -80 0 -80 Q 12 -80 12 -66 Z" fill="#1d4ed8"/><path d="M -12 -66 L 18 -66 Q 20 -63 16 -62 L -12 -62 Z" fill="#1e3a8a"/><text x="0" y="-70" font-size="6" font-weight="800" fill="#fff" text-anchor="middle">LB</text></g>`;
      case 'moicano': return `<path d="M -4 -70 L -6 -86 L -2 -80 L 0 -92 L 2 -80 L 6 -88 L 5 -70 Z" fill="${cor}"/>`;
      case 'blackLongo': return `<g>${[[-18, -74, 13], [18, -74, 13], [-9, -86, 12], [9, -86, 12], [0, -80, 15], [-20, -58, 12], [20, -58, 12], [-19, -44, 11], [19, -44, 11], [-16, -32, 10], [16, -32, 10], [-10, -28, 8], [10, -28, 8]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${cor}"/>`).join('')}</g>`;
      case 'blackpower': return `<g><circle cx="0" cy="-68" r="21" fill="${cor}"/>${[[-15, -80], [-6, -87], [5, -87], [14, -80], [-19, -67], [19, -67], [-16, -54], [16, -54]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" fill="${cor}"/>`).join('')}</g>`;
      case 'curto': return `<g><path d="M -12 -66 Q -12 -81 0 -81 Q 12 -81 12 -66 L 12 -62 L 10 -62 L 10 -67 Q 0 -73 -10 -67 L -10 -62 L -12 -62 Z" fill="${cor}"/><path d="M -6 -80 Q 2 -86 8 -79 Q 2 -81 -6 -80 Z" fill="${cor}"/></g>`;
      case 'cacheado': return `<g>${[-14, -8, -1, 6, 13, -12, 12, -15, 15].map((dx, i) => `<circle cx="${dx}" cy="${i < 5 ? -78 + Math.abs(dx) * 0.2 : i < 7 ? -64 : -52}" r="${i < 5 ? 7 : 6}" fill="${cor}"/>`).join('')}</g>`;
      case 'ondulado': return `<g><path d="M -13 -62 Q -14 -80 0 -80 Q 14 -80 13 -62 Q 16 -54 12 -46 Q 16 -40 11 -36 L 9 -58 Q 0 -66 -9 -58 L -11 -36 Q -16 -40 -12 -46 Q -16 -54 -13 -62 Z" fill="${cor}"/><path d="M 6 -79 Q 13 -70 12 -48" stroke="#f472b6" stroke-width="2.4" fill="none"/></g>`;
      case 'chanel': return `<path d="M -13 -62 Q -13 -80 0 -80 Q 13 -80 13 -62 L 14 -50 L 8 -50 L 8 -60 Q 0 -67 -8 -60 L -8 -50 L -14 -50 Z" fill="${cor}"/>`;
      default: return `<rect x="-6" y="-75" width="12" height="5" rx="1.5" fill="${AMARELO}"/>`;
    }
  }

  /** Minifigura. Origem: sentado = altura do tampo; em pé = pés no chão. */
  function minifig(id, cor, pose, atraso) {
    const v = VISUAL[id] || { corCabelo: '#333', feminina: true, terno: '#1e293b' };
    const terno = v.terno || '#1e293b';
    const emPe = ['andando', 'cafe', 'lendo', 'pebolim', 'empe'].includes(pose);
    const d = `style="animation-delay:${atraso}s"`;
    const bracos = pose === 'digitando' || pose === 'pebolim' || pose === 'jogando' ? 'bracos-rapidos' : pose === 'andando' ? 'bracos-andando' : '';
    const cabecaLonga = ['longo', 'ondulado', 'blackpower', 'blackLongo'].includes(v.cabelo);
    const pele = v.pele || AMARELO, peleSombra = v.peleSombra || AMARELO_SOMBRA;
    const xicara = pose === 'cafe' || pose === 'sentado';
    return `<g class="fig pose-${pose}" ${d}>`
      + (emPe ? `<g><ellipse cx="0" cy="0" rx="15" ry="5" fill="rgba(15,23,42,.18)"/>
          <g class="perna perna-e" ${d}><rect x="-12" y="-24" width="11" height="24" rx="2" fill="${terno}"/><rect x="-12" y="-4" width="11" height="4" rx="1" fill="#111"/></g>
          <g class="perna perna-d" ${d}><rect x="1" y="-24" width="11" height="24" rx="2" fill="${terno}"/><rect x="1" y="-4" width="11" height="4" rx="1" fill="#111"/></g>
          <rect x="-14" y="-28" width="28" height="5" rx="1.5" fill="${terno}"/></g>` : '')
      + `<g${emPe ? ' transform="translate(0 -14)"' : ''}>
        <g transform="translate(-13 -42)"><g class="braco braco-e ${bracos}" ${d}><path d="M 0 0 Q -7 6 -6 18 L 0 20 Q -1 10 4 4 Z" fill="${terno}"/><path d="M -6.4 16.5 L 0.2 18.5 L 0 20 L -6 18 Z" fill="#fff"/><circle cx="-3" cy="22" r="4.2" fill="${pele}"/><circle cx="-3" cy="24" r="1.8" fill="${peleSombra}"/></g></g>
        <g transform="translate(13 -42)"><g class="braco braco-d ${bracos} ${xicara ? 'gole' : ''}" ${d}><path d="M 0 0 Q 7 6 6 18 L 0 20 Q 1 10 -4 4 Z" fill="${terno}"/><path d="M 6.4 16.5 L -0.2 18.5 L 0 20 L 6 18 Z" fill="#fff"/><circle cx="3" cy="22" r="4.2" fill="${pele}"/><circle cx="3" cy="24" r="1.8" fill="${peleSombra}"/>
          ${xicara ? '<g><rect x="-1" y="14" width="8" height="8" rx="1.5" fill="#fff" stroke="#cbd5e1"/><path d="M 7 16 q 3 2 0 4" stroke="#cbd5e1" fill="none"/></g>' : ''}</g></g>
        <path d="M -12 -46 L 12 -46 L 16 -14 L -16 -14 Z" fill="${terno}"/>
        <path d="M -6.5 -46 L 6.5 -46 L 0 -31 Z" fill="#fff"/>
        ${v.feminina
          ? `<path d="M -5 -46 Q 0 -40 5 -46 L 3 -42 Q 0 -38 -3 -42 Z" fill="${cor}"/><circle cx="7" cy="-37" r="2" fill="${cor}"/>`
          : `<path d="M -1.8 -45 L 1.8 -45 L 2.8 -40 L 0 -31 L -2.8 -40 Z" fill="${cor}"/><path d="M -1.8 -45 L 1.8 -45 L 1.2 -43 L -1.2 -43 Z" fill="rgba(0,0,0,.25)"/>`}
        <path d="M -6.5 -46 L -1 -33 L -8 -38 L -10 -46 Z" fill="rgba(0,0,0,.28)"/>
        <path d="M 6.5 -46 L 1 -33 L 8 -38 L 10 -46 Z" fill="rgba(0,0,0,.28)"/>
        <circle cx="0" cy="-26" r="1.1" fill="rgba(255,255,255,.55)"/><circle cx="0" cy="-20" r="1.1" fill="rgba(255,255,255,.55)"/>
        <path d="M -12 -46 L 12 -46 L 12.6 -42 L -12.6 -42 Z" fill="rgba(255,255,255,.12)"/>
        ${pose === 'lendo' ? `<g><path d="M -14 -26 L 0 -22 L 14 -26 L 14 -12 L 0 -8 L -14 -12 Z" fill="#fff" stroke="#94a3b8"/><path d="M 0 -22 V -8" stroke="#94a3b8"/><path d="M -14 -26 L 0 -22 L 14 -26" stroke="${cor}" stroke-width="2" fill="none"/></g>` : ''}
        ${pose === 'conferindo' ? `<g><path d="M -13 -27 L 11 -30 L 13 -11 L -11 -8 Z" fill="#fff" stroke="#94a3b8"/>${[0, 1, 2].map((k) => `<path d="M -8 ${-24 + k * 4.5} L 7 ${-26 + k * 4.5}" stroke="#94a3b8" stroke-width="1.2"/>`).join('')}<path d="M 3 -14 l 3 3 l 6 -8" stroke="#16a34a" stroke-width="1.8" fill="none"/></g>` : ''}
        ${pose === 'jogando' ? '<g><rect x="-10" y="-24" width="20" height="9" rx="4" fill="#111827"/><circle cx="-5" cy="-19.5" r="1.5" fill="#22c55e"/><circle cx="5" cy="-19.5" r="1.5" fill="#ef4444"/></g>' : ''}
        <rect x="-5" y="-49" width="10" height="4" fill="${peleSombra}"/>
        <g class="cabeca" ${d}>
          ${cabecaLonga ? cabelo(v.cabelo, v.corCabelo, cor) : ''}
          <rect x="-11" y="-72" width="22" height="24" rx="6" fill="${pele}"/>
          <rect x="-11" y="-72" width="5" height="24" rx="3" fill="rgba(255,255,255,.25)"/>
          <g class="olhos" ${d}><ellipse cx="-4.5" cy="-61" rx="1.7" ry="2.1" fill="#111"/><ellipse cx="4.5" cy="-61" rx="1.7" ry="2.1" fill="#111"/>
            ${v.feminina ? '<path d="M -7 -63.5 l -1.6 -1.4 M 7 -63.5 l 1.6 -1.4" stroke="#111" stroke-width="0.9"/>' : ''}</g>
          ${pose === 'dormindo'
            ? '<path d="M -3 -54 q 3 1.5 6 0" stroke="#111" stroke-width="1.2" fill="none"/>'
            : `<path d="${pose === 'pebolim' || pose === 'jogando' ? 'M -5 -56 q 5 7 10 0 Z' : 'M -5 -55 q 5 5 10 0'}" stroke="${v.feminina ? '#dc2626' : '#111'}" stroke-width="${v.feminina ? 1.8 : 1.3}" fill="${pose === 'pebolim' || pose === 'jogando' ? '#fff' : 'none'}" stroke-linecap="round"/>`}
          ${v.feminina ? '<circle cx="-8" cy="-56" r="2" fill="#fb923c" opacity="0.45"/><circle cx="8" cy="-56" r="2" fill="#fb923c" opacity="0.45"/>' : ''}
          ${v.extra === 'oculos' ? '<g stroke="#111" stroke-width="1" fill="rgba(255,255,255,.35)"><circle cx="-4.5" cy="-61" r="3.6"/><circle cx="4.5" cy="-61" r="3.6"/><path d="M -1 -61 h 2"/></g>' : ''}
          ${!cabecaLonga ? cabelo(v.cabelo, v.corCabelo, cor) : ''}
          ${cabecaLonga ? `<path d="M -11 -64 Q -11 -80 0 -80 Q 11 -80 11 -64 Q 4 -72 -11 -64 Z" fill="${v.corCabelo}"/>` : ''}
          ${v.extra === 'headset' ? '<g><path d="M -13 -62 Q -13 -84 0 -84 Q 13 -84 13 -62" stroke="#111827" stroke-width="2" fill="none"/><rect x="-15" y="-65" width="4" height="8" rx="2" fill="#111827"/><path d="M -13 -58 Q -10 -52 -4 -52" stroke="#111827" stroke-width="1.3" fill="none"/></g>' : ''}
          ${chapeuDoTema((temaAtivo && temaAtivo.chapeu) || (v.coroa ? 'coroa' : null), v.cabelo, cor)}
        </g>
        ${pose === 'dormindo' ? `<g class="zzz" ${d}><text x="14" y="-80" font-size="10" font-weight="800" fill="#64748b">z</text><text x="20" y="-90" font-size="13" font-weight="800" fill="#64748b">z</text></g>` : ''}
      </g></g>`;
  }

  function quebrar(texto, max = 26, linhas = 2) {
    const out = [''];
    for (const w of String(texto).split(/\s+/)) {
      if ((out[out.length - 1] + ' ' + w).trim().length > max) {
        if (out.length === linhas) { out[out.length - 1] = out[out.length - 1].replace(/.{0,2}$/, '…'); break; }
        out.push(w);
      } else out[out.length - 1] = (out[out.length - 1] + ' ' + w).trim();
    }
    return out;
  }

  // ── Cenário fixo ──────────────────────────────────────────────────────────
  function fundo() {
    const P = 140;
    const jA = iso(0, 1.2), jB = iso(0, 3.2);
    const placa = (t, x) => { const p = up(iso(x, 0), 124); return `<text x="${r1(p.x)}" y="${r1(p.y)}" font-size="11" font-weight="800" fill="#3730a3" text-anchor="middle" transform="rotate(${ANG} ${r1(p.x)} ${r1(p.y)})">${t}</text>`; };
    const a = up(iso(1.4, 0), 112), b = up(iso(7.4, 0), 112), c = up(iso(7.4, 0), 76), e = up(iso(1.4, 0), 76);
    const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2 + 22;
    const cantos = [iso(0, 0), iso(W, 0), iso(W, D), iso(0, D)];
    return `<polygon points="${pts(iso(0, 0), iso(W, 0), up(iso(W, 0), P), up(iso(0, 0), P))}" fill="#c7d2fe"/>
      <polygon points="${pts(iso(0, 0), iso(0, D), up(iso(0, D), P), up(iso(0, 0), P))}" fill="#e0e7ff"/>
      <polygon points="${pts(iso(0, 0), iso(W, 0), up(iso(W, 0), 14), up(iso(0, 0), 14))}" fill="#a5b4fc"/>
      <polygon id="ev-janela" points="${pts(up(jA, 118), up(jB, 118), up(jB, 50), up(jA, 50))}" fill="#7dd3fc" stroke="#fff" stroke-width="5"/>
      <g id="ev-astro"></g>
      <polyline points="${pts(up(iso(0, 2.2), 118), up(iso(0, 2.2), 50))}" stroke="#fff" stroke-width="4"/>
      <g><polygon points="${pts(a, b, c, e)}" fill="#1e293b"/>
        <text x="${r1(cx)}" y="${r1(cy)}" fill="#e7c77d" font-size="14" font-weight="900" text-anchor="middle" letter-spacing="2" transform="rotate(${ANG} ${r1(cx)} ${r1(cy - 5)})">LETÍCIA BARROS · ADVOCACIA</text></g>
      ${placa('Biblioteca jurídica', 11.8)}${placa('Copa', 14.4)}${placa('Sala de reunião', 18.7)}
      <g id="ev-relogio"></g>
      <polygon points="${pts(...cantos)}" fill="#fde7c4"/>
      ${Array.from({ length: W + 1 }, (_, i) => `<polyline points="${pts(iso(i, 0), iso(i, D))}" stroke="#f3d3a1" stroke-width="1.2" fill="none"/>`).join('')}
      ${Array.from({ length: D + 1 }, (_, i) => `<polyline points="${pts(iso(0, i), iso(W, i))}" stroke="#f3d3a1" stroke-width="1.2" fill="none"/>`).join('')}
      <polygon points="${pts(iso(10.3, 4.2), iso(15.0, 4.2), iso(15.0, 7.4), iso(10.3, 7.4))}" fill="#c4b5fd" opacity="0.45"/>
      <text x="${r1(iso(12.7, 7.4).x)}" y="${r1(iso(12.7, 7.4).y + 14)}" font-size="11" font-weight="800" fill="#6d28d9" text-anchor="middle">🎮 CANTO DO DESCANSO</text>
      <polygon points="${pts(iso(ALA_X + 0.2, 4.6), iso(W - 0.2, 4.6), iso(W - 0.2, D - 0.2), iso(ALA_X + 0.2, D - 0.2))}" fill="#fef3c7" opacity="0.7"/>`;
  }

  // Salas dos setores: carpete cinza nos corredores, chão claro em cada sala e
  // divisórias baixas (com a cor do setor no topo) deixando o vão da porta.
  function zonasDoChao(salas) {
    const carpete = [iso(0.05, 0.05), iso(10.3, 0.05), iso(10.3, D - 0.05), iso(0.05, D - 0.05)];
    let html = `<polygon points="${pts(...carpete)}" fill="#d9e0ea"/>`;
    const H = 20, ESP = 0.09, VAO = 0.42;
    const paredes = [];
    const lado = (x0, y0, x1, y1, cor) => paredes.push({ x0, y0, x1, y1, cor, k: (x0 + x1) / 2 + (y0 + y1) / 2 });
    for (const z of salas) {
      const a = iso(z.x0, z.y0), b = iso(z.x1, z.y0), c = iso(z.x1, z.y1), e = iso(z.x0, z.y1);
      html += `<polygon points="${pts(a, b, c, e)}" fill="#fff8ec"/><polygon points="${pts(a, b, c, e)}" fill="${z.cor}" fill-opacity="0.1"/>`;
      lado(z.x0, z.y0, z.x1, z.y0, z.cor);
      lado(z.x0, z.y0, z.x0, z.y1, z.cor);
      if (z.porta === 'direita') {
        lado(z.x1, z.y0, z.x1, z.portaY - VAO, z.cor); lado(z.x1, z.portaY + VAO, z.x1, z.y1, z.cor);
        lado(z.x0, z.y1, z.x1, z.y1, z.cor);
        html += `<polygon points="${pts(iso(z.x1 + 0.08, z.portaY - 0.32), iso(z.x1 + 0.55, z.portaY - 0.32), iso(z.x1 + 0.55, z.portaY + 0.32), iso(z.x1 + 0.08, z.portaY + 0.32))}" fill="${z.cor}" fill-opacity=".35"/>`;
      } else {
        lado(z.x0, z.y1, z.faixaX - VAO, z.y1, z.cor); lado(Math.min(z.x1, z.faixaX + VAO), z.y1, z.x1, z.y1, z.cor);
        lado(z.x1, z.y0, z.x1, z.y1, z.cor);
        html += `<polygon points="${pts(iso(z.faixaX - 0.32, z.y1 + 0.08), iso(z.faixaX + 0.2, z.y1 + 0.08), iso(z.faixaX + 0.2, z.y1 + 0.5), iso(z.faixaX - 0.32, z.y1 + 0.5))}" fill="${z.cor}" fill-opacity=".35"/>`;
      }
    }
    paredes.sort((p, q) => p.k - q.k);
    for (const w of paredes) {
      if (w.y0 === w.y1) html += caixa(w.x0, w.y0 - ESP / 2, Math.max(0.01, w.x1 - w.x0), ESP, H, w.cor, '#e2e8f0', '#cbd5e1');
      else html += caixa(w.x0 - ESP / 2, w.y0, ESP, Math.max(0.01, w.y1 - w.y0), H, w.cor, '#e2e8f0', '#cbd5e1');
    }
    return html;
  }
  // Placa com o nome do setor, na borda esquerda da área (camada de cima, para
  // não sumir atrás das mesas).
  function placasDosSetores(zonas) {
    return zonas.map((z) => {
      const t = iso(z.x0 + 0.12, z.y1 - 0.15), texto = String(z.nome), w = texto.length * 7 + 16;
      return `<g transform="translate(${r1(t.x)} ${r1(t.y)}) rotate(${-ANG})"><rect x="0" y="-13" width="${w}" height="18" rx="9" fill="#fff" fill-opacity=".93" stroke="${z.cor}" stroke-width="1.5"/>
        <text x="${r1(w / 2)}" y="0" font-size="10.5" font-weight="900" fill="${z.cor}" text-anchor="middle" letter-spacing=".4">${esc(texto)}</text></g>`;
    }).join('');
  }

  function moveis() {
    const itens = [];
    const vidro = (a, b, alto = 44) => `<polygon points="${pts(iso(a.x, a.y), iso(b.x, b.y), up(iso(b.x, b.y), alto), up(iso(a.x, a.y), alto))}" fill="#bfdbfe" opacity="0.35" stroke="#93c5fd" stroke-width="1.5"/>`;
    const planta = (x, y) => { const b = iso(x + 0.22, y + 0.22); return caixa(x, y, 0.45, 0.45, 22, '#b45309', '#92400e', '#78350f') + `<g class="planta">${[-14, 0, 14, -7, 7].map((dx, i) => `<ellipse cx="${r1(b.x + dx)}" cy="${r1(b.y - 36 - (i > 2 ? 12 : 0))}" rx="9" ry="16" fill="${i % 2 ? '#15803d' : '#22c55e'}"/>`).join('')}</g>`; };
    const cores = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#f97316', '#06b6d4'];
    [10.4, 12.0].forEach((x, i) => itens.push({ k: x + 0.3, html: caixa(x, 0.1, 1.5, 0.35, 96, '#78350f', '#92400e', '#7c2d12')
      + [18, 42, 66].map((z, j) => Array.from({ length: 7 }, (_, k) => { const b = iso(x + 0.12 + k * 0.19, 0.45); return `<rect x="${r1(b.x - 4)}" y="${r1(b.y - z - 20 + (k % 3))}" width="7" height="${18 - (k % 3)}" rx="1" fill="${cores[(k + j + i) % 7]}"/>`; }).join('')).join('') }));
    const vap = iso(13.95, 2.47);
    itens.push({ k: 13.6 + 2.2 + 0.6, html: caixa(13.6, 2.2, 1.3, 0.6, 34, '#e5e7eb', '#9ca3af', '#6b7280') + caixa(13.75, 2.3, 0.45, 0.35, 26, '#1f2937', '#111827', '#0b1220', 34)
      + [0, 0.8, 1.6].map((t) => `<circle class="vapor" style="animation-delay:${t}s" cx="${r1(vap.x)}" cy="${r1(vap.y - 66)}" r="4" fill="#fff" opacity="0"/>`).join('')
      + `<text x="${r1(iso(14.5, 2.5).x)}" y="${r1(iso(14.5, 2.5).y - 38)}" font-size="14">🥐</text>` });
    itens.push({ k: 11.4 + 5.4, html: caixa(10.6, 5.0, 1.6, 0.8, 30, '#16a34a', '#166534', '#14532d')
      + `<polygon points="${pts(up(iso(10.7, 5.08), 30.5), up(iso(12.1, 5.08), 30.5), up(iso(12.1, 5.72), 30.5), up(iso(10.7, 5.72), 30.5))}" fill="#22c55e" stroke="#fff" stroke-width="1.2"/>`
      + [10.95, 11.25, 11.55, 11.85].map((x, i) => `<g class="vareta" style="animation-delay:${i * 0.2}s"><polyline points="${pts(up(iso(x, 4.85), 36), up(iso(x, 5.95), 36))}" stroke="#9ca3af" stroke-width="2"/><circle cx="${r1(iso(x, 5.4).x)}" cy="${r1(iso(x, 5.4).y - 36)}" r="3" fill="${i % 2 ? '#ef4444' : '#2563eb'}"/></g>`).join('')
      + `<circle class="bolinha" cx="${r1(iso(11.4, 5.4).x)}" cy="${r1(iso(11.4, 5.4).y - 32)}" r="2.2" fill="#fff"/>` });
    itens.push({ k: 13.5 + 4.8, html: caixa(12.9, 4.6, 1.5, 0.35, 20, '#475569', '#334155', '#1e293b')
      + `<polygon points="${pts(up(iso(13.0, 4.85), 26), up(iso(14.3, 4.85), 26), up(iso(14.3, 4.85), 64), up(iso(13.0, 4.85), 64))}" fill="#0f172a"/>`
      + `<polygon class="tela-game" points="${pts(up(iso(13.08, 4.87), 29), up(iso(14.22, 4.87), 29), up(iso(14.22, 4.87), 61), up(iso(13.08, 4.87), 61))}" fill="#7c3aed"/>`
      + `<text x="${r1(iso(13.65, 4.87).x)}" y="${r1(iso(13.65, 4.87).y - 40)}" font-size="12" text-anchor="middle">🏎️</text>` });
    itens.push({ k: 13.6 + 6.95, html: caixa(12.8, 6.75, 1.8, 0.5, 16, '#f472b6', '#db2777', '#be185d') + caixa(12.8, 7.05, 1.8, 0.2, 34, '#ec4899', '#be185d', '#9d174d') });
    itens.push({ k: 12.6 + 9.6, html: caixa(12.3, 9.4, 0.6, 0.25, 26, '#e5e7eb', '#9ca3af', '#6b7280') + `<text x="${r1(iso(12.6, 9.5).x)}" y="${r1(iso(12.6, 9.5).y - 30)}" font-size="13" text-anchor="middle">☕</text>` });
    itens.push({ k: 0.5 + D - 0.5, html: planta(0.25, D - 0.8) });
    itens.push({ k: 14.9 + 0.6, html: planta(14.7, 0.2) });
    // Sala de reunião (fundo da ala direita)
    itens.push({ k: ALA_X + 1.6, html: vidro({ x: ALA_X, y: 0 }, { x: ALA_X, y: 2.9 }) });
    itens.push({ k: ALA_X + 3.6 + 2, html: vidro({ x: 16.3, y: 3.35 }, { x: W, y: 3.35 }) });
    const cm = iso(MESA_REUNIAO.x, MESA_REUNIAO.y);
    itens.push({ k: MESA_REUNIAO.x + MESA_REUNIAO.y, html: `<ellipse cx="${r1(cm.x)}" cy="${r1(cm.y - 22)}" rx="100" ry="52" fill="#92400e"/><ellipse cx="${r1(cm.x)}" cy="${r1(cm.y - 28)}" rx="100" ry="52" fill="#b45309"/><ellipse cx="${r1(cm.x)}" cy="${r1(cm.y - 28)}" rx="72" ry="35" fill="#c2702a" opacity="0.5"/><text x="${r1(cm.x)}" y="${r1(cm.y - 24)}" font-size="10" font-weight="800" fill="#fde68a" text-anchor="middle">REUNIÃO</text>` });
    itens.push({ k: 0, html: `<polygon points="${pts(up(iso(17.3, 0), 118), up(iso(20.2, 0), 118), up(iso(20.2, 0), 60), up(iso(17.3, 0), 60))}" fill="#fff" stroke="#94a3b8" stroke-width="3"/>`
      + [0, 1, 2].map((k) => `<polyline points="${pts(up(iso(17.6, 0), 104 - k * 13), up(iso(19.2 - k * 0.3, 0), 104 - k * 13))}" stroke="${['#2563eb', '#16a34a', '#ef4444'][k]}" stroke-width="3"/>`).join('') });
    // Gabinete da Dra. Letícia (frente da ala direita)
    itens.push({ k: ALA_X + 4.6 + 1, html: vidro({ x: 16.3, y: 4.35 }, { x: W, y: 4.35 }) });
    itens.push({ k: ALA_X + 6.0, html: vidro({ x: ALA_X, y: 4.8 }, { x: ALA_X, y: D }) });
    itens.push({ k: CADEIRA_DRA.x + CADEIRA_DRA.y - 0.4, html: caixa(CADEIRA_DRA.x - 0.35, CADEIRA_DRA.y - 0.3, 0.7, 0.15, 58, '#111827', '#1f2937', '#0b1220') });
    itens.push({ k: MESA_DRA.x + MESA_DRA.y + 0.6, html: caixa(MESA_DRA.x, MESA_DRA.y, MESA_DRA.w, MESA_DRA.d, 32, '#78350f', '#5c2a0c', '#4a2109')
      + caixa(MESA_DRA.x + 0.2, MESA_DRA.y + 0.15, 0.45, 0.35, 2, '#94a3b8', '#64748b', '#475569', 32)
      + `<text x="${r1(iso(MESA_DRA.x + 1.3, MESA_DRA.y + 0.35).x)}" y="${r1(iso(MESA_DRA.x + 1.3, MESA_DRA.y + 0.35).y - 36)}" font-size="14">⚖️</text>` });
    itens.push({ k: 21.3 + 5.0, html: caixa(21.2, 4.6, 0.35, 1.4, 90, '#1e3a8a', '#1e40af', '#172554')
      + [16, 40, 64].map((z) => Array.from({ length: 6 }, (_, k) => { const b = iso(21.2, 4.75 + k * 0.2); return `<rect x="${r1(b.x - 2)}" y="${r1(b.y - z - 18 + (k % 2))}" width="6" height="16" rx="1" fill="${['#b91c1c', '#1e3a8a', '#15803d', '#a16207', '#7c2d12', '#334155'][k]}"/>`; }).join('')).join('') });
    itens.push({ k: 16.0 + 9.4, html: planta(15.8, 9.2) });
    return itens;
  }

  // ── Tela ──────────────────────────────────────────────────────────────────
  const CSS = `
    .ev-wrap{background:var(--surface);border:1px solid var(--border);border-radius:16px;padding:8px;position:relative;overflow:auto}
    .ev-wrap svg{display:block;width:100%;height:auto;min-width:760px}
    .ev-barra{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 12px}
    .ev-chip{display:inline-flex;align-items:center;gap:6px;border:1.5px solid var(--border);background:var(--surface);color:var(--text);border-radius:999px;padding:7px 14px;font-weight:700;font-size:13px;cursor:pointer}
    .ev-chip .bola{width:9px;height:9px;border-radius:50%}
    .ev-chip.cheio{border:0;color:#fff}
    .ev-resumo{display:inline-flex;gap:6px;align-items:center;border:1px solid var(--border);border-radius:999px;padding:7px 14px;font-weight:700;font-size:13px;background:var(--surface)}
    .ev-zoom{position:absolute;top:14px;right:14px;display:flex;gap:6px;align-items:center;background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:4px 8px;font-weight:700;font-size:12px;z-index:2}
    .ev-zoom button{border:1px solid var(--border);background:var(--surface);color:var(--text);border-radius:6px;width:26px;height:26px;cursor:pointer;font-weight:800}
    .ev-legenda{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:var(--text-muted);margin-top:8px}
    .ev-legenda span{display:inline-flex;gap:5px;align-items:center}
    .ev-legenda i{width:9px;height:9px;border-radius:50%;display:inline-block}
    .ev-hist{list-style:none;margin:10px 0 0;padding:0;max-height:340px;overflow:auto}
    .ev-hist li{border-bottom:1px solid var(--border);padding:8px 2px;font-size:13px;display:flex;gap:10px}
    .ev-hist time{color:var(--text-muted);white-space:nowrap;font-size:12px;min-width:92px}
    .ev-hist .erro{color:var(--red)}
    .pi-abas{display:flex;gap:6px;margin:4px 0 14px}
    .pi-abas button{border:1.5px solid var(--border);background:var(--surface);color:var(--text);border-radius:999px;padding:6px 14px;font-weight:700;cursor:pointer}
    .pi-abas button.on{background:var(--navy);color:var(--surface);border-color:var(--navy)}
    .pi-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:12px}
    .pi-kpi{border:1px solid var(--border);border-radius:12px;padding:12px;background:var(--surface)}
    .pi-kpi small{display:block;color:var(--text-muted);font-weight:700;font-size:12px}
    .pi-kpi b{display:block;font-size:26px;color:var(--navy);margin:2px 0}
    .pi-kpi span{font-size:11.5px;color:var(--text-muted)}
    .pi-grade{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px}
    .pi-card{border:1px solid var(--border);border-radius:12px;padding:12px;background:var(--surface)}
    .pi-card h4{margin:0 0 10px;font-size:14px;color:var(--navy)}
    .pi-barra{display:grid;grid-template-columns:118px 1fr 40px;gap:8px;align-items:center;font-size:12.5px;margin:6px 0}
    .pi-barra .trilho{background:var(--border);border-radius:6px;height:10px;overflow:hidden}
    .pi-barra .trilho i{display:block;height:100%;border-radius:6px}
    .pi-barra b{text-align:right}
    .pi-vazio{color:var(--text-muted);font-size:12.5px}
    .pi-tabela{width:100%;font-size:12.5px;border-collapse:collapse}
    .pi-tabela td{border-bottom:1px solid var(--border);padding:5px 4px}
    .pi-tabela td:last-child{text-align:right;font-weight:700}
    @media (max-width:600px){.pi-barra{grid-template-columns:96px 1fr 34px}}
    .ev-cartoes{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px;margin-top:14px}
    .ev-cartao{border:1px solid var(--border);border-radius:12px;padding:12px;background:var(--surface);cursor:pointer;display:flex;flex-direction:column;gap:6px;min-height:150px;text-align:left;color:var(--text);font:inherit}
    .ev-cartao:hover{border-color:var(--gold)}
    .ev-cartao:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
    .ev-cartao header{display:flex;align-items:center;gap:7px}
    .ev-cartao header b{font-size:14px;flex:1}
    .ev-cartao header .bola{width:9px;height:9px;border-radius:50%;flex:none}
    .ev-cartao header small{font-size:11px;font-weight:700;white-space:nowrap}
    .ev-cartao .faz{font-size:12px;color:#5b7bb4;line-height:1.35}
    .ev-cartao .nums{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12px;color:var(--text-muted);margin-top:2px}
    .ev-cartao .nums b{color:var(--text);font-size:14px;margin-right:3px}
    .ev-cartao .ult{margin-top:auto;font-size:11.5px;color:#5b7bb4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .ev-setor{margin-top:18px}
    .ev-setor h3{display:flex;align-items:center;gap:8px;margin:0 0 2px;font-size:15px}
    .ev-setor h3 small{font-size:12px;font-weight:600;color:var(--text-muted)}
    .ev-setor .ev-cartoes{margin-top:8px}
    .ev-cartao.ceo{border:1px solid #e7c77d;background:rgba(231,199,125,.10)}
    .ev-barra label.ev-tema{display:inline-flex;flex-direction:row;align-items:center;gap:4px;margin:0;border:1.5px solid var(--border);border-radius:999px;padding:3px 6px 3px 12px;font-weight:700;font-size:13px;color:var(--text);background:var(--surface);white-space:nowrap}
    .ev-barra label.ev-tema select{width:auto;min-width:0;margin:0;border:0;background:transparent;color:var(--text);font:inherit;font-weight:700;padding:4px;cursor:pointer;box-shadow:none}
    .ch-frase{font-size:16px;font-weight:800;margin:0 0 4px;color:var(--navy)}
    .ch-frase.urgente{color:var(--red)}
    .ch-tit{margin:14px 0 8px;color:var(--navy);font-size:14px}
    .ch-grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:8px}
    .ch-item{display:flex;gap:10px;align-items:center;text-align:left;border:1px solid var(--border);border-left:4px solid #b45309;border-radius:10px;padding:10px;background:var(--surface);color:var(--text);font:inherit;cursor:pointer}
    .ch-item:hover{border-color:#e7c77d}
    .ch-item:focus-visible{outline:2px solid #e7c77d;outline-offset:2px}
    .ch-item > b{font-size:22px;min-width:38px;text-align:center;color:#b45309}
    .ch-item span{display:flex;flex-direction:column;gap:2px}
    .ch-item strong{font-size:13.5px}
    .ch-item small{font-size:11.5px;color:var(--text-muted)}
    .ch-item.em-dia{border-left-color:var(--green);opacity:.75}
    .ch-item.em-dia > b{color:var(--green)}
  `;
  const CSS_SALA = `
    .bracos-rapidos.braco-e{animation:ev-digita .38s ease-in-out infinite alternate}
    .bracos-rapidos.braco-d{animation:ev-digita .38s ease-in-out infinite alternate-reverse}
    @keyframes ev-digita{from{transform:rotate(-6deg)}to{transform:rotate(8deg)}}
    .bracos-andando.braco-e{animation:ev-balanco .5s ease-in-out infinite alternate}
    .bracos-andando.braco-d{animation:ev-balanco .5s ease-in-out infinite alternate-reverse}
    @keyframes ev-balanco{from{transform:rotate(-18deg)}to{transform:rotate(18deg)}}
    .pose-andando .perna-e{animation:ev-passo .5s ease-in-out infinite alternate}
    .pose-andando .perna-d{animation:ev-passo .5s ease-in-out infinite alternate-reverse}
    @keyframes ev-passo{from{transform:translateY(0)}to{transform:translateY(-4px)}}
    .pose-andando{animation:ev-quica .25s ease-in-out infinite alternate}
    @keyframes ev-quica{to{transform:translateY(-2px)}}
    .pose-digitando .cabeca,.pose-jogando .cabeca,.pose-pebolim .cabeca{animation:ev-balanca 2.4s ease-in-out infinite}
    @keyframes ev-balanca{0%,100%{transform:rotate(0)}30%{transform:rotate(-4deg)}60%{transform:rotate(3deg)}}
    .gole{animation:ev-gole 6s ease-in-out infinite}
    @keyframes ev-gole{0%,60%,100%{transform:rotate(0)}70%,82%{transform:rotate(-120deg)}}
    .olhos{animation:ev-pisca 4.5s infinite;transform-origin:0 -61px}
    @keyframes ev-pisca{0%,93%,100%{transform:scaleY(1)}96%{transform:scaleY(.1)}}
    .pose-dormindo .cabeca{transform:rotate(14deg) translateY(4px)}
    .pose-dormindo .olhos{animation:none;transform:scaleY(.12)}
    .zzz{animation:ev-sobe 2.6s ease-in infinite}
    @keyframes ev-sobe{0%{opacity:0;transform:translate(0,6px)}30%{opacity:1}100%{opacity:0;transform:translate(6px,-14px)}}
    .rabo{transform-origin:10px -66px;animation:ev-rabo 1.8s ease-in-out infinite}
    @keyframes ev-rabo{50%{transform:rotate(8deg)}}
    .tela-linhas{animation:ev-rola 1.2s linear infinite}
    @keyframes ev-rola{from{transform:translateY(0)}to{transform:translateY(-6px)}}
    .icone{animation:ev-flutua 3.2s ease-out infinite;opacity:0}
    @keyframes ev-flutua{0%{opacity:0;transform:translateY(0) scale(.6)}15%{opacity:1;transform:translateY(-6px) scale(1)}100%{opacity:0;transform:translateY(-46px) scale(.9)}}
    .balao{animation:ev-pop .5s cubic-bezier(.3,1.6,.5,1) both;transform-box:fill-box;transform-origin:50% 100%}
    @keyframes ev-pop{from{transform:scale(.4);opacity:0}to{transform:scale(1);opacity:1}}
    .vapor{animation:ev-vapor 2.4s ease-out infinite}
    @keyframes ev-vapor{0%{opacity:0;transform:translateY(0)}30%{opacity:.8}100%{opacity:0;transform:translateY(-22px)}}
    .planta{transform-origin:50% 100%;transform-box:fill-box;animation:ev-vento 5s ease-in-out infinite}
    @keyframes ev-vento{50%{transform:rotate(3deg)}}
    .vareta{animation:ev-vareta .6s ease-in-out infinite alternate}
    @keyframes ev-vareta{to{transform:translate(3px,-2px)}}
    .bolinha{animation:ev-bola 1.6s ease-in-out infinite alternate}
    @keyframes ev-bola{to{transform:translate(38px,20px)}}
    .tela-game{animation:ev-game 1.5s steps(3) infinite}
    @keyframes ev-game{33%{fill:#db2777}66%{fill:#2563eb}}
    .diamante{animation:ev-diamante 2.6s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 50%}
    @keyframes ev-diamante{0%,100%{transform:translateY(0) rotate(-4deg)}50%{transform:translateY(-7px) rotate(4deg)}}
    .luz-trabalhando,.luz-erro,.aura{animation:ev-pulsa 1.4s ease-in-out infinite}
    @keyframes ev-pulsa{50%{opacity:.35}}
    .ev-mesa,.chefe{cursor:pointer}
    .chefe:focus-visible{outline:2px solid #e7c77d}
    .pisca{animation:ev-pisca-luz 1.6s ease-in-out infinite}
    @keyframes ev-pisca-luz{50%{opacity:.25}}
    .cai{animation-name:ev-cai;animation-timing-function:linear;animation-iteration-count:infinite}
    @keyframes ev-cai{from{transform:translate(0,-20px) rotate(0)}50%{transform:translate(14px,calc(var(--queda) / 2)) rotate(180deg)}to{transform:translate(0,var(--queda)) rotate(360deg)}}
    .chama{transform-box:fill-box;transform-origin:50% 100%;animation:ev-chama .5s ease-in-out infinite alternate}
    @keyframes ev-chama{to{transform:scale(1.06,.9)}}
    .tremula{transform-box:fill-box;transform-origin:0 50%;animation:ev-tremula 1.8s ease-in-out infinite}
    @keyframes ev-tremula{50%{transform:skewY(-4deg) scaleX(.96)}}
    .fogo{animation:ev-fogo 2.1s ease-out infinite}
    @keyframes ev-fogo{0%{transform:scale(.1);opacity:0}20%{opacity:1}70%{transform:scale(1.2);opacity:.9}100%{transform:scale(1.4);opacity:0}}
    .selo-chefe{animation:ev-pulsa 1.4s ease-in-out infinite}
    @media (prefers-reduced-motion:reduce){.fig,.fig *,.icone,.balao,.vapor,.planta,.vareta,.bolinha,.tela-game,.diamante,.zzz,.pisca,.chama,.tremula,.fogo,.selo-chefe{animation:none!important}.cai,.ev-voos{display:none}}
  `;
  function garantirCss() {
    if (document.getElementById('escritorio-css')) return;
    const s = document.createElement('style'); s.id = 'escritorio-css'; s.textContent = CSS;
    document.head.appendChild(s);
  }

  const novo = (tag, attrs = {}) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };

  // Agente desenhado na mesa: cadeira, boneco (se sentado), mesa, monitor, crachá.
  function htmlMesa(a, i, m, sentado, pose) {
    const { bx, by } = m;
    const nb = iso(bx + 0.12, by + 0.2), topoMesa = iso(bx + 0.62, by + 0.12);
    const trabalhando = a.status === 'trabalhando';
    return caixa(bx + 0.32, by - 0.2, 0.6, 0.1, 44, '#4338ca', '#3730a3', '#312e81')
      + (sentado ? `<g transform="translate(${r1(topoMesa.x)} ${r1(topoMesa.y - 30)})">${minifig(a.id, a.cor, pose, -(i * 0.37))}</g>` : '')
      + caixa(bx, by, 1.2, 0.7, 30, '#fef3c7', '#e5c07b', '#d4a857')
      + caixa(bx + 0.1, by + 0.15, 0.35, 0.4, 2, '#94a3b8', '#64748b', '#475569', 30)
      + `<polygon points="${pts(up(nb, 32), up(iso(bx + 0.12, by + 0.55), 32), up(iso(bx + 0.12, by + 0.55), 58), up(nb, 58))}" fill="#1e293b"/>`
      + `<polygon points="${pts(up(nb, 35), up(iso(bx + 0.12, by + 0.52), 35), up(iso(bx + 0.12, by + 0.52), 55), up(nb, 55))}" fill="${a.status === 'desligado' ? '#0f172a' : a.status === 'erro' ? '#ef4444' : '#38bdf8'}"/>`
      + (a.status !== 'desligado' ? `<g class="${trabalhando && sentado ? 'tela-linhas' : ''}">${[0, 1, 2].map((k) => `<line x1="${r1(nb.x - 3 - k)}" y1="${r1(nb.y - 50 + k * 5)}" x2="${r1(nb.x - 13 - k)}" y2="${r1(nb.y - 44 + k * 5)}" stroke="#e0f2fe" stroke-width="1.4"/>`).join('')}</g>` : '')
      + caixa(bx + 0.95, by + 0.45, 0.12, 0.12, 9, '#fff', a.cor, a.cor, 30)
      + (trabalhando && sentado ? ['⚖️', '📄', '✅'].map((ic, k) => `<text class="icone" style="animation-delay:${k * 1.05 - i * 0.3}s" x="${r1(topoMesa.x + 26 + k * 4)}" y="${r1(topoMesa.y - 40)}" font-size="13">${ic}</text>`).join('') : '')
      + (a.status === 'erro' && sentado ? `<text x="${r1(topoMesa.x + 24)}" y="${r1(topoMesa.y - 52)}" font-size="16">⚠️</text>` : '');
  }

  function htmlCracha(a) {
    const balao = a.status === 'trabalhando' && a.ultima ? quebrar(a.ultima.texto) : null;
    const inicial = a.nome.replace(/^Dra?\.\s*/, '')[0] || '?';
    return `<rect x="-60" y="-12" width="120" height="22" rx="11" fill="#0f172a" opacity="0.92"/>
      <circle cx="-48" cy="-1" r="6.5" fill="${a.cor}"/><text x="-48" y="2" font-size="7.5" font-weight="800" fill="#fff" text-anchor="middle">${esc(inicial)}</text>
      <text x="3" y="3" fill="#f8fafc" font-size="11" font-weight="700" text-anchor="middle">${esc(a.nome)}</text>
      <circle class="luz-${a.status}" cx="50" cy="-1" r="4.2" fill="${COR_STATUS[a.status]}"/>
      ${a.id === 'laya' ? `<g transform="translate(0 -34)"><g class="diamante"><polygon points="-11,-4 -6,-11 6,-11 11,-4 0,11" fill="#a5f3fc" stroke="#0891b2" stroke-width="1.2" stroke-linejoin="round"/><polygon points="-11,-4 11,-4 0,11" fill="#67e8f9"/><polygon points="-6,-11 -2,-4 2,-4 6,-11" fill="#ecfeff"/></g></g>` : ''}
      ${a.id === 'cerebro' ? '<g transform="translate(0 -34)"><g class="diamante"><circle r="13" fill="#ccfbf1" stroke="#0d9488" stroke-width="1.5"/><text y="5" font-size="15" text-anchor="middle">🧠</text></g></g>' : ''}
      ${balao ? `<g class="balao"><rect x="-92" y="${-22 - balao.length * 14 - (['laya', 'cerebro'].includes(a.id) ? 26 : 0)}" width="184" height="${balao.length * 14 + 10}" rx="10" fill="#fff" stroke="${a.cor}" stroke-width="1.5"/>${balao.map((l, k) => `<text x="0" y="${-22 - balao.length * 14 - (['laya', 'cerebro'].includes(a.id) ? 26 : 0) + 16 + k * 14}" font-size="11" fill="#0f172a" text-anchor="middle">${esc(l)}</text>`).join('')}</g>` : ''}`;
  }

  function montarSala(container, agentesIniciais, opcoes) {
    const { setores = [], aoSelecionar, aoAbrirChefe } = opcoes;
    let plano = planejarSala(agentesIniciais, setores);
    D = plano.profundidade; SALAS = plano.salas; PASSAGENS = plano.passagens;
    const svg = novo('svg', { role: 'img', 'aria-label': 'Escritório virtual com os agentes do escritório', preserveAspectRatio: 'xMidYMid meet' });
    const cantos = [iso(0, 0), iso(W, 0), iso(W, D), iso(0, D)];
    const minX = cantos[3].x - 20, maxX = cantos[1].x + 20, minY = cantos[0].y - 200, maxY = cantos[2].y + 20;
    svg.setAttribute('viewBox', `${minX} ${minY} ${maxX - minX} ${maxY - minY}`);
    const estilo = novo('style'); estilo.textContent = CSS_SALA; svg.appendChild(estilo);
    const gFundo = novo('g'); gFundo.innerHTML = fundo(); svg.appendChild(gFundo);
    const gZonas = novo('g', { style: 'pointer-events:none' }); svg.appendChild(gZonas);
    const gTemaParede = novo('g', { style: 'pointer-events:none' }); svg.appendChild(gTemaParede);
    const camada = novo('g'); svg.appendChild(camada);
    // Envelopes de trabalho voando das mesas até a CEO.
    const gVoos = novo('g', { class: 'ev-voos', style: 'pointer-events:none' }); svg.appendChild(gVoos);
    const gRotulos = novo('g', { style: 'pointer-events:none' }); svg.appendChild(gRotulos);
    const gPlacas = novo('g', { style: 'pointer-events:none' }); svg.appendChild(gPlacas);
    const gPerto = novo('g'); svg.appendChild(gPerto);
    // Conversas entre agentes (do mural): uma fala por vez, com linha até o colega.
    const gConversa = novo('g', { style: 'pointer-events:none' }); svg.appendChild(gConversa);
    let conversas = [], assConversa = '', quadrosConversa = 0;
    const gTemaFrente = novo('g', { style: 'pointer-events:none' }); svg.appendChild(gTemaFrente);
    container.appendChild(svg);
    const caixaVista = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };

    gZonas.innerHTML = zonasDoChao(plano.zonas); gPlacas.innerHTML = placasDosSetores(plano.zonas);
    const mesaDoAgente = (a) => plano.mesas[a.id] || { bx: 10.9, by: 9.6, sala: null, assento: { x: 11.5, y: 9.2 } };

    // Placa do gabinete
    const pl = up(iso(21.0, 4.35), 58);
    gRotulos.insertAdjacentHTML('beforeend', `<g><rect x="${r1(pl.x - 128)}" y="${r1(pl.y - 12)}" width="256" height="22" rx="5" fill="#0f172a"/><text x="${r1(pl.x)}" y="${r1(pl.y + 3)}" font-size="10" font-weight="800" fill="#e7c77d" text-anchor="middle">👑 DIRETORIA · GABINETE DA DRA. LETÍCIA BARROS</text></g>`);

    const nos = []; // { k, node }
    for (const m of moveis()) { const g = novo('g'); g.innerHTML = m.html; nos.push({ k: m.k, node: g }); camada.appendChild(g); }

    // A CEO no gabinete: confere o que a equipe entrega. Clicar abre a Mesa da Chefe.
    const topoChefe = iso(MESA_DRA.x + 0.9, MESA_DRA.y + 0.12);
    const figChefe = novo('g', { class: 'chefe', tabindex: '0', role: 'button', 'aria-label': 'Dra. Letícia, CEO: abrir a Mesa da Chefe' });
    figChefe.setAttribute('transform', `translate(${r1(topoChefe.x)} ${r1(topoChefe.y - 32)})`);
    const abrirDaSala = (ev) => { ev.stopPropagation(); if (aoAbrirChefe) aoAbrirChefe(); };
    figChefe.addEventListener('click', abrirDaSala);
    figChefe.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); abrirDaSala(ev); } });
    nos.push({ k: CADEIRA_DRA.x + CADEIRA_DRA.y - 0.15, node: figChefe }); camada.appendChild(figChefe);
    const tagChefe = novo('g'); gRotulos.appendChild(tagChefe);
    tagChefe.setAttribute('transform', `translate(${r1(topoChefe.x)} ${r1(topoChefe.y - 156)})`);
    let chefe = { total: 0, urgentes: 0 }, assinaturaChefe = '';
    const desenharChefe = () => {
      const ass = `${temaAtivo ? temaAtivo.id : ''}|${chefe.total}|${chefe.urgentes}`;
      if (ass === assinaturaChefe) return;
      assinaturaChefe = ass;
      figChefe.innerHTML = `<ellipse cx="0" cy="34" rx="34" ry="12" fill="none" stroke="#e7c77d" stroke-width="2" class="aura"/>${minifig('ceo', '#e7c77d', 'conferindo', 0)}`;
      tagChefe.innerHTML = `<rect x="-74" y="-12" width="148" height="22" rx="11" fill="#e7c77d" stroke="#0f172a" stroke-width="1"/><text x="0" y="3" font-size="11" font-weight="800" fill="#0f172a" text-anchor="middle">👑 Dra. Letícia · CEO</text>`
        + (chefe.total ? `<g class="selo-chefe"><circle cx="74" cy="-12" r="12" fill="${chefe.urgentes ? '#dc2626' : '#b45309'}" stroke="#fff" stroke-width="2"/><text x="74" y="-8" font-size="10.5" font-weight="900" fill="#fff" text-anchor="middle">${chefe.total > 99 ? '99+' : chefe.total}</text></g>` : '');
    };
    // Enfeite do tema no chão (entra na ordem de profundidade como um móvel).
    const regEnfeite = { k: LUGAR_ENFEITE.x + LUGAR_ENFEITE.y, node: novo('g', { style: 'pointer-events:none' }) };
    nos.push(regEnfeite); camada.appendChild(regEnfeite.node);

    let agentes = agentesIniciais;
    const estados = {};
    const porId = {};
    const criarAgente = (a, i) => {
      const m = mesaDoAgente(a);
      // Classe própria: ".mesa" é a tela Mesa do caso (styles.css), cuja animação de
      // entrada (opacidade 0) recomeçava a cada reordenação e sumia com as mesas.
      const mesa = novo('g', { class: 'ev-mesa', tabindex: '0', role: 'button', 'aria-label': `Mesa de ${a.nome}` });
      mesa.addEventListener('click', (ev) => { ev.stopPropagation(); aoSelecionar(a.id); });
      mesa.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); aoSelecionar(a.id); } });
      const fig = novo('g', { style: 'cursor:pointer' });
      fig.addEventListener('click', (ev) => { ev.stopPropagation(); aoSelecionar(a.id); });
      const tag = novo('g');
      gRotulos.appendChild(tag);
      const regMesa = { k: m.bx + m.by + 0.6, node: mesa }, regFig = { k: 0, node: fig };
      nos.push(regMesa, regFig); camada.appendChild(mesa); camada.appendChild(fig);
      porId[a.id] = { mesa, fig, tag, regFig, assinaturaMesa: '', assinaturaFig: '', assinaturaTag: '' };
      estados[a.id] = { pos: { ...m.assento }, caminho: [], atividade: 'mesa', vaga: null, ate: performance.now() + 3000 + Math.random() * 6000, andando: false, chamado: null };
    };
    agentes.forEach(criarAgente);

    // Pessoa logada
    const eu = { pos: { x: 17.0, y: 8.6 }, caminho: [], andando: false };
    const figEu = novo('g'); const regEu = { k: 0, node: figEu }; nos.push(regEu); camada.appendChild(figEu);
    const tagEu = novo('g'); gRotulos.appendChild(tagEu);
    const meuNome = (typeof USER !== 'undefined' && USER?.name ? String(USER.name).split(' ')[0] : 'Você');
    let assinaturaEu = '';
    const teclas = new Set();
    const chamados = {};

    const ignora = (ev) => { const t = ev.target; return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); };
    const baixa = (ev) => {
      if (ignora(ev) || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(ev.key) || !document.body.contains(svg)) return;
      ev.preventDefault(); teclas.add(ev.key); eu.caminho = [];
    };
    const sobe = (ev) => teclas.delete(ev.key);
    window.addEventListener('keydown', baixa); window.addEventListener('keyup', sobe);
    svg.addEventListener('click', (ev) => {
      if (ev.target.closest && ev.target.closest('[data-acao]')) return;
      const ctm = svg.getScreenCTM(); if (!ctm) return;
      const pt = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm.inverse());
      const gx = (pt.x / LARG + pt.y / ALT) / 2, gy = (pt.y / ALT - pt.x / LARG) / 2;
      if (gx < 0.2 || gy < 0.2 || gx > W - 0.2 || gy > D - 0.2) return;
      eu.caminho = rota(eu.pos, { x: gx, y: gy }, null, null);
    });
    gPerto.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-acao]'); if (!b) return;
      ev.stopPropagation();
      const id = b.getAttribute('data-id'), acao = b.getAttribute('data-acao');
      if (acao === 'ver') aoSelecionar(id);
      else if (acao === 'chamar') chamados[id] = 'sala';
      else if (acao === 'liberar') delete chamados[id];
      assinaturaPerto = '';
    });
    let assinaturaPerto = '';

    const relogio = gFundo.querySelector('#ev-relogio'), janela = gFundo.querySelector('#ev-janela'), astro = gFundo.querySelector('#ev-astro');
    const pr = up(iso(8.6, 0), 92);
    let ultimoSegundo = -1;
    const desenharRelogio = () => {
      const agora = new Date();
      if (agora.getSeconds() === ultimoSegundo) return;
      ultimoSegundo = agora.getSeconds();
      const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(agora));
      const mi = agora.getUTCMinutes(), s = agora.getUTCSeconds();
      relogio.innerHTML = `<g transform="translate(${r1(pr.x)} ${r1(pr.y)})"><ellipse rx="20" ry="22" fill="#fff" stroke="#1e293b" stroke-width="3"/>
        ${Array.from({ length: 12 }, (_, i) => `<circle cx="${r1(Math.sin(i * Math.PI / 6) * 15)}" cy="${r1(-Math.cos(i * Math.PI / 6) * 16)}" r="1.2" fill="#334155"/>`).join('')}
        <line x1="0" y1="0" x2="0" y2="-9" stroke="#0f172a" stroke-width="3" stroke-linecap="round" transform="rotate(${(h % 12) * 30 + mi * 0.5})"/>
        <line x1="0" y1="0" x2="0" y2="-14" stroke="#0f172a" stroke-width="2" stroke-linecap="round" transform="rotate(${mi * 6 + s * 0.1})"/>
        <line x1="0" y1="2" x2="0" y2="-15" stroke="#ef4444" stroke-width="1" transform="rotate(${s * 6})"/><circle r="2" fill="#ef4444"/></g>`;
      if (s === 0 || !astro.innerHTML) {
        const dia = h >= 6 && h < 18, tarde = h >= 17 && h < 19;
        const ceu = dia ? (tarde ? '#fdba74' : '#7dd3fc') : '#1e1b4b';
        janela.setAttribute('fill', ceu);
        const jA = iso(0, 1.2), jB = iso(0, 3.2), jM = { x: (jA.x + jB.x) / 2, y: (jA.y + jB.y) / 2 };
        astro.innerHTML = dia ? `<circle cx="${r1(jM.x - 14)}" cy="${r1(jM.y - 96)}" r="9" fill="#fde047"/>`
          : `<circle cx="${r1(jM.x - 14)}" cy="${r1(jM.y - 96)}" r="8" fill="#f8fafc"/><circle cx="${r1(jM.x - 10)}" cy="${r1(jM.y - 99)}" r="7" fill="${ceu}"/>`;
      }
    };

    let vivo = true, ultimo = performance.now(), ordemAnterior = '';
    const quadro = () => {
      if (!vivo) return;
      if (!document.body.contains(svg)) { parar(); return; }
      const agoraMs = performance.now();
      const dt = Math.min(0.12, (agoraMs - ultimo) / 1000);
      ultimo = agoraMs;
      const ocupadas = new Set(Object.values(estados).map((e) => e.vaga).filter(Boolean));
      let naSala = 0;
      const cabecas = {};
      agentes.forEach((a, i) => {
        const m = mesaDoAgente(a), e = estados[a.id], r = porId[a.id];
        if (!e || !r) return;
        const naMesa = e.atividade === 'mesa' && !e.caminho.length;
        const irPara = (atividade, destino, vaga) => {
          e.caminho = rota(e.pos, destino, naMesa ? m : null, atividade === 'mesa' ? m : null);
          e.atividade = atividade; e.vaga = vaga; e.ate = agoraMs + 9000 + Math.random() * 9000;
        };
        const chamado = chamados[a.id] || null;
        if (chamado) {
          if (e.chamado !== chamado) {
            e.chamado = chamado;
            irPara(chamado, chamado === 'reuniao' ? LUGARES_REUNIAO[i % LUGARES_REUNIAO.length] : LUGARES_SALA[naSala % LUGARES_SALA.length], null);
          }
          if (chamado === 'sala') naSala++;
        } else {
          if (e.chamado) { e.chamado = null; e.ate = agoraMs; }
          if (a.status !== 'parado' && e.atividade !== 'mesa') irPara('mesa', m.assento, null);
          else if (a.status === 'parado' && !e.caminho.length && agoraMs > e.ate) {
            const livres = VAGAS.filter((v) => !ocupadas.has(v.id));
            if (!naMesa && Math.random() < 0.35) irPara('mesa', m.assento, null);
            else if (livres.length) { const v = livres[Math.floor(Math.random() * livres.length)]; ocupadas.add(v.id); irPara(v.atividade, v.p, v.id); }
            else e.ate = agoraMs + 4000;
          }
        }
        andar(e, VELOCIDADE * dt);

        const sentado = e.atividade === 'mesa' && !e.andando && Math.hypot(e.pos.x - m.assento.x, e.pos.y - m.assento.y) < 0.05;
        const poseMesa = a.status === 'desligado' ? 'dormindo' : a.status === 'trabalhando' ? 'digitando' : 'sentado';
        const assMesa = `${sentado}|${poseMesa}|${a.status}|${a.cor}`;
        if (assMesa !== r.assinaturaMesa) { r.mesa.innerHTML = htmlMesa(a, i, m, sentado, poseMesa); r.assinaturaMesa = assMesa; }

        let pose = 'andando';
        if (!e.andando) pose = { cafe: 'cafe', biblioteca: 'lendo', pebolim: 'pebolim', videogame: 'jogando', reuniao: 'empe', sala: 'empe' }[e.atividade] || 'andando';
        const sofa = pose === 'jogando';
        const assFig = sentado ? 'oculto' : `${pose}|${a.cor}`;
        if (assFig !== r.assinaturaFig) { r.fig.innerHTML = sentado ? '' : minifig(a.id, a.cor, pose, -(i * 0.37)); r.assinaturaFig = assFig; }
        const p = iso(e.pos.x, e.pos.y);
        if (!sentado) r.fig.setAttribute('transform', `translate(${r1(p.x)} ${r1(p.y - (sofa ? 16 : 0))})`);
        r.regFig.k = e.pos.x + e.pos.y + (sofa ? 0.2 : 0);

        const topoMesa = iso(m.bx + 0.62, m.by + 0.12);
        const cab = sentado ? { x: topoMesa.x, y: topoMesa.y - 122 } : { x: p.x, y: p.y - (sofa ? 16 : 0) - 106 };
        cabecas[a.id] = cab;
        const assTag = `${a.status}|${a.ultima?.texto || ''}|${a.nome}`;
        if (assTag !== r.assinaturaTag) { r.tag.innerHTML = htmlCracha(a); r.assinaturaTag = assTag; }
        r.tag.setAttribute('transform', `translate(${r1(cab.x)} ${r1(cab.y)})`);
      });

      // Pessoa logada: setas movem livremente; clique segue o caminho.
      if (teclas.size) {
        const v = 2.2 * dt; let dx = 0, dy = 0;
        if (teclas.has('ArrowUp')) { dx -= v; dy -= v; }
        if (teclas.has('ArrowDown')) { dx += v; dy += v; }
        if (teclas.has('ArrowLeft')) { dx -= v; dy += v; }
        if (teclas.has('ArrowRight')) { dx += v; dy -= v; }
        eu.pos = { x: Math.min(W - 0.3, Math.max(0.3, eu.pos.x + dx * 0.7)), y: Math.min(D - 0.3, Math.max(0.3, eu.pos.y + dy * 0.7)) };
        eu.andando = true;
      } else andar(eu, 2.0 * dt);
      const pe = iso(eu.pos.x, eu.pos.y);
      const assEu = eu.andando ? 'andando' : 'empe';
      if (assEu !== assinaturaEu) {
        figEu.innerHTML = `<ellipse cx="0" cy="0" rx="22" ry="8" fill="none" stroke="#e7c77d" stroke-width="2.5" class="aura"/>${minifig('voce', '#2a3f5f', assEu, 0)}`;
        tagEu.innerHTML = `<rect x="-52" y="-124" width="104" height="22" rx="11" fill="#e7c77d"/><text x="0" y="-109" font-size="11" font-weight="800" fill="#0f172a" text-anchor="middle">⭐ ${esc(meuNome)} (você)</text>`;
        assinaturaEu = assEu;
      }
      figEu.setAttribute('transform', `translate(${r1(pe.x)} ${r1(pe.y)})`);
      tagEu.setAttribute('transform', `translate(${r1(pe.x)} ${r1(pe.y)})`);
      regEu.k = eu.pos.x + eu.pos.y + 0.05;

      // Agente mais perto (até 1,5 célula): ver o trabalho ou chamar ao gabinete.
      let perto = null;
      agentes.forEach((a) => {
        const e = estados[a.id]; if (!e) return;
        const d = Math.hypot(e.pos.x - eu.pos.x, e.pos.y - eu.pos.y);
        if (d < 1.5 && (!perto || d < perto.d)) perto = { a, p: e.pos, d };
      });
      const assPerto = perto && !eu.andando ? `${perto.a.id}|${chamados[perto.a.id] || ''}` : '';
      if (assPerto !== assinaturaPerto) {
        if (!assPerto) gPerto.innerHTML = '';
        else {
          const { a, p } = perto, c = iso(p.x, p.y), bx = c.x + 34, by = c.y - 150;
          const botoes = [['ver', 'Ver trabalho'], chamados[a.id] ? ['liberar', 'Liberar'] : ['chamar', 'Chamar ao gabinete']];
          gPerto.innerHTML = `<g class="balao"><rect x="${r1(bx)}" y="${r1(by)}" width="176" height="78" rx="12" fill="#fff" stroke="${a.cor}" stroke-width="2"/>
            <text x="${r1(bx + 12)}" y="${r1(by + 20)}" font-size="12" font-weight="800" fill="#0f172a">${esc(a.nome)} · ${esc(a.cargo)}</text>
            ${botoes.map(([acao, t], k) => `<g data-acao="${acao}" data-id="${a.id}" style="cursor:pointer"><rect x="${r1(bx + 10)}" y="${r1(by + 28 + k * 24)}" width="156" height="20" rx="6" fill="${k === 0 ? a.cor : '#0f172a'}"/><text x="${r1(bx + 88)}" y="${r1(by + 42 + k * 24)}" font-size="11" font-weight="700" fill="#fff" text-anchor="middle">${t}</text></g>`).join('')}</g>`;
        }
        assinaturaPerto = assPerto;
      }

      // Profundidade: reordena só quando a ordem muda.
      nos.sort((x, y) => x.k - y.k);
      const ordem = nos.map((n) => n.k.toFixed(2)).join(',');
      if (ordem !== ordemAnterior) { nos.forEach((n) => camada.appendChild(n.node)); ordemAnterior = ordem; }
      desenharVoos(agoraMs, cabecas);
      desenharConversa(cabecas);
      desenharRelogio();
      setTimeout(() => requestAnimationFrame(quadro), 40);
    };
    // Fluxo de trabalho até a CEO: quem trabalha manda mais envelopes; parado, menos.
    const reduzMovimento = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const destinoVoo = up(iso(MESA_DRA.x + 0.45, MESA_DRA.y + 0.35), 44);
    const ICONE_SETOR = { gestao: '📋', comercial: '📝', atendimento: '💬', producao: '📄', controladoria: '📰', financeiro: '💰', qualidade: '✅' };
    const voos = [];
    let proximoVoo = performance.now() + 1500, chegou = 0;
    function desenharVoos(agoraMs, cabecas) {
      if (reduzMovimento) return;
      if (agoraMs > proximoVoo && voos.length < 6) {
        const sorteio = agentes.flatMap((a) => (a.status === 'trabalhando' ? [a, a, a] : a.status === 'parado' ? [a] : []));
        const a = sorteio[Math.floor(Math.random() * sorteio.length)];
        if (a && cabecas[a.id]) voos.push({ de: { x: cabecas[a.id].x, y: cabecas[a.id].y + 46 }, icone: ICONE_SETOR[a.setor] || '✉️', cor: a.cor, t0: agoraMs });
        proximoVoo = agoraMs + 1400 + Math.random() * 2200;
      }
      const DUR = 2600;
      for (let k = voos.length - 1; k >= 0; k--) if (agoraMs - voos[k].t0 > DUR) { voos.splice(k, 1); chegou = agoraMs; }
      if (!voos.length && agoraMs - chegou > 900) { if (gVoos.firstChild) gVoos.innerHTML = ''; return; }
      gVoos.innerHTML = voos.map((v) => {
        const f = (agoraMs - v.t0) / DUR, e = f < 0.5 ? 2 * f * f : 1 - ((-2 * f + 2) ** 2) / 2;
        const c = { x: (v.de.x + destinoVoo.x) / 2, y: Math.min(v.de.y, destinoVoo.y) - 170 };
        const x = (1 - e) ** 2 * v.de.x + 2 * (1 - e) * e * c.x + e ** 2 * destinoVoo.x;
        const y = (1 - e) ** 2 * v.de.y + 2 * (1 - e) * e * c.y + e ** 2 * destinoVoo.y;
        const op = f < 0.1 ? f * 10 : f > 0.92 ? (1 - f) * 12 : 1;
        return `<g transform="translate(${r1(x)} ${r1(y)})" opacity="${r1(op)}"><circle r="11" fill="#fff" stroke="${v.cor}" stroke-width="2"/><text y="4.5" font-size="12" text-anchor="middle">${v.icone}</text></g>`;
      }).join('') + (agoraMs - chegou < 900 ? `<text x="${r1(destinoVoo.x + 26)}" y="${r1(destinoVoo.y - 30 - (agoraMs - chegou) / 30)}" font-size="13" font-weight="900" fill="#b45309" opacity="${r1(1 - (agoraMs - chegou) / 900)}">📥 +1</text>` : '');
    }
    function desenharConversa(cabecas) {
      const vis = conversas.filter((c) => cabecas[c.de] && cabecas[c.para] && c.falas.length);
      if (!vis.length) { if (assConversa) { gConversa.innerHTML = ''; assConversa = ''; } return; }
      const dur = vis.map((c) => c.falas.length * 5000 + 2500), ciclo = dur.reduce((x, y) => x + y, 0);
      let resto = Date.now() % ciclo, idx = 0;
      while (resto >= dur[idx]) { resto -= dur[idx]; idx++; }
      const c = vis[idx], fi = Math.min(c.falas.length - 1, Math.floor(resto / 5000)), f = c.falas[fi];
      const quem = f.quem === c.para ? c.para : c.de, outro = quem === c.de ? c.para : c.de;
      const chave = `${c.id}-${fi}`;
      quadrosConversa++;
      // Redesenha quando a fala muda (com o "pop") e a cada 10 quadros para acompanhar quem anda.
      if (chave === assConversa && quadrosConversa % 10) return;
      const nova = chave !== assConversa; assConversa = chave;
      const ha = cabecas[quem], ou = cabecas[outro], cor = (agentes.find((a) => a.id === quem) || {}).cor || '#6366f1';
      const linhas = quebrar(f.texto, 32, 3), w = 214, h = linhas.length * 13 + 16, bx = ha.x - w / 2, by = ha.y - 46 - h;
      gConversa.innerHTML = `<g class="${nova ? 'balao' : ''}">
        <line x1="${r1(ha.x)}" y1="${r1(ha.y - 14)}" x2="${r1(ou.x)}" y2="${r1(ou.y - 14)}" stroke="${cor}" stroke-width="1.5" stroke-dasharray="4 5" opacity=".6"/>
        <rect x="${r1(bx)}" y="${r1(by)}" width="${w}" height="${h}" rx="${h / 2}" fill="#eef2ff" stroke="${cor}" stroke-width="2"/>
        <circle cx="${r1(ha.x - 6)}" cy="${r1(by + h + 7)}" r="5" fill="#eef2ff" stroke="${cor}" stroke-width="1.5"/>
        ${linhas.map((l, k) => `<text x="${r1(ha.x)}" y="${r1(by + 14 + k * 13)}" font-size="10.5" fill="#1e1b4b" text-anchor="middle">${esc(l)}</text>`).join('')}
        <text x="${r1(ou.x)}" y="${r1(ou.y - 30)}" font-size="14" text-anchor="middle">💭</text></g>`;
    }
    const parar = () => { vivo = false; window.removeEventListener('keydown', baixa); window.removeEventListener('keyup', sobe); };
    function aplicarTema(t) {
      temaAtivo = t || null;
      gTemaParede.innerHTML = t ? varalDoTema(t) + faixaDoTema(t) + paredeExtraDoTema(t) : '';
      regEnfeite.node.innerHTML = t ? enfeiteDoTema(t) : '';
      gTemaFrente.innerHTML = t ? particulasDoTema(t, caixaVista) : '';
      for (const r of Object.values(porId)) { r.assinaturaMesa = ''; r.assinaturaFig = ''; }
      assinaturaEu = ''; assinaturaChefe = '';
      desenharChefe();
    }
    aplicarTema(opcoes.tema || null);
    requestAnimationFrame(quadro);

    return {
      atualizar(novos) {
        const ids = new Set(agentes.map((x) => x.id));
        agentes = novos;
        const chegaram = novos.filter((a) => !ids.has(a.id));
        if (chegaram.length) {
          // Agente novo: refaz a planta e manda quem mudou de mesa para a mesa nova.
          // (Se a planta ficar mais funda que o andar, recarregar a tela redesenha.)
          plano = planejarSala(novos, setores); SALAS = plano.salas; PASSAGENS = plano.passagens;
          gZonas.innerHTML = zonasDoChao(plano.zonas); gPlacas.innerHTML = placasDosSetores(plano.zonas);
          novos.forEach((a) => { const e = estados[a.id], m = mesaDoAgente(a); if (e) { e.caminho = rota(e.pos, m.assento, null, m); e.atividade = 'mesa'; porId[a.id].assinaturaMesa = ''; } });
        }
        chegaram.forEach((a) => criarAgente(a, novos.indexOf(a)));
      },
      aplicarTema,
      atualizarChefe(c) { if (c) chefe = c; desenharChefe(); },
      mostrarConversas(lista) { conversas = lista || []; assConversa = ''; },
      reunir(sim) {
        for (const k of Object.keys(chamados)) delete chamados[k];
        if (sim) agentes.filter((a) => a.status !== 'desligado').forEach((a) => { chamados[a.id] = 'reuniao'; });
      },
      parar,
    };
  }

  // ── Painel de um agente ───────────────────────────────────────────────────
  const haQuanto = (iso) => {
    const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    if (min < 1) return 'agora';
    if (min < 60) return `há ${min} min`;
    const h = Math.round(min / 60);
    return h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} d`;
  };
  const quando = (iso) => iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  // ── Cérebro: perguntar, atualizar do Obsidian e organizar o cofre ─────────
  async function abrirCerebro() {
    const corpo = el(`<div>
      <div class="pi-abas"><button data-aba="perguntar" class="on">Perguntar</button><button data-aba="importar">Atualizar do Obsidian</button><button data-aba="organizar">Organizar o cofre</button></div>
      <div id="cb-resumo" style="font-size:12.5px;color:var(--text-muted);margin-bottom:10px"></div>
      <div id="cb-aba"></div></div>`);
    openModal('Cérebro · Biblioteca do escritório', corpo, { wide: true });
    const resumo = async () => {
      try {
        const r = await api('/api/cerebro/resumo');
        corpo.querySelector('#cb-resumo').textContent = r.notas
          ? `${r.notas} notas na biblioteca · ${r.indexados} de ${r.trechos} trechos já entendidos pelo sentido · atualizado em ${quando(r.ultimaAtualizacao)}`
          : 'A biblioteca está vazia: use "Atualizar do Obsidian" para o Cérebro ler o cofre.';
      } catch { /* resumo é só informativo */ }
    };
    const abas = {
      perguntar(box) {
        box.innerHTML = `<form id="cb-form" class="form-grid">
            <label style="grid-column:1/-1">Pergunta<textarea name="pergunta" rows="3" required placeholder="Ex.: qual a nossa tese de horas extras para vigilante 12x36?"></textarea></label>
            <label>Cliente (opcional)<input name="cliente" placeholder="Nome do cliente"></label>
            <label>Processo (opcional)<input name="processo" placeholder="Número do processo"></label>
            <button class="btn-primary" type="submit" style="grid-column:1/-1">Perguntar ao Cérebro</button></form>
          <div id="cb-resp" style="margin-top:12px"></div>`;
        box.querySelector('#cb-form').onsubmit = async (e) => {
          e.preventDefault();
          const out = box.querySelector('#cb-resp'); out.innerHTML = '<div class="spinner"></div>';
          try {
            const r = await api('/api/cerebro/perguntar', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target))) });
            out.innerHTML = `<div class="pi-card"><p style="white-space:pre-wrap;line-height:1.55;margin:0">${esc(r.resposta)}</p></div>
              ${r.fontes.length ? `<h4 style="margin:12px 0 4px;color:var(--navy)">Fontes (notas do Obsidian)</h4><ul class="ev-hist">${r.fontes.map((f) => `<li><span><b>${esc(f.caminho || f.titulo)}</b><br><small style="color:var(--text-muted)">${esc(f.trecho)}</small></span></li>`).join('')}</ul>` : ''}`;
          } catch (err) { out.innerHTML = `<div class="empty">${esc(err.message)}</div>`; }
        };
      },
      importar(box) {
        box.innerHTML = `<p style="font-size:14px;line-height:1.55">Escolha a pasta do cofre do Obsidian (<b>CRMLeticia</b>). O Cérebro lê só as notas <b>.md</b>; anexos e as pastas internas do Obsidian ficam de fora. Só o que mudou é reprocessado, e notas apagadas no cofre saem da biblioteca.</p>
          <input type="file" id="cb-pasta" webkitdirectory multiple hidden><button class="btn-primary" id="cb-escolher">Escolher a pasta do cofre…</button>
          <div id="cb-prog" style="margin-top:12px;font-size:13.5px"></div>`;
        const input = box.querySelector('#cb-pasta');
        box.querySelector('#cb-escolher').onclick = () => input.click();
        input.onchange = async () => {
          const prog = box.querySelector('#cb-prog');
          const arquivos = [...input.files].filter((f) => /\.md$/i.test(f.name))
            .map((f) => ({ f, caminho: f.webkitRelativePath.split('/').slice(1).join('/') }))
            .filter((x) => x.caminho && !x.caminho.split('/').some((p) => p.startsWith('.')));
          if (!arquivos.length) { prog.textContent = 'Nenhuma nota .md encontrada nessa pasta.'; return; }
          const soma = { novas: 0, atualizadas: 0, iguais: 0 };
          for (let i = 0; i < arquivos.length; i += 40) {
            const lote = await Promise.all(arquivos.slice(i, i + 40).map(async (x) => ({ caminho: x.caminho, texto: await x.f.text() })));
            const r = await api('/api/cerebro/importar', { method: 'POST', body: JSON.stringify({ notas: lote }) });
            soma.novas += r.novas; soma.atualizadas += r.atualizadas; soma.iguais += r.iguais;
            prog.textContent = `Lendo… ${Math.min(i + 40, arquivos.length)} de ${arquivos.length} notas`;
          }
          const fim = await api('/api/cerebro/concluir', { method: 'POST', body: JSON.stringify({ caminhos: arquivos.map((x) => x.caminho) }) });
          prog.innerHTML = `Pronto: ${soma.novas} novas, ${soma.atualizadas} atualizadas, ${soma.iguais} sem mudança, ${fim.apagadas} removidas. O Cérebro termina de entender o sentido dos trechos nos próximos minutos.`;
          resumo();
        };
      },
      async organizar(box) {
        box.innerHTML = '<div class="spinner"></div>';
        try {
          const r = await api('/api/cerebro/organizacao');
          const lista = (titulo, itens, fmt) => `<div class="pi-card"><h4>${titulo} (${itens.length})</h4>${itens.length ? `<ul class="ev-hist" style="max-height:180px">${itens.slice(0, 40).map((x) => `<li><span>${fmt(x)}</span></li>`).join('')}</ul>` : '<p class="pi-vazio">Nada a corrigir. </p>'}</div>`;
          box.innerHTML = `<p style="font-size:13.5px">${r.totalNotas} notas em ${r.pastas.length} ${plural(r.pastas.length, 'pasta(s)', { semNumero: true })}. Sugestões do Cérebro para deixar o cofre organizado:</p>
            <div class="pi-grade">
              ${lista('Links quebrados', r.linksQuebrados, (x) => `${esc(x.nota)} → <b>[[${esc(x.link)}]]</b>`)}
              ${lista('Títulos repetidos', r.titulosRepetidos, (x) => `<b>${esc(x.titulo)}</b>: ${x.caminhos.map(esc).join(' · ')}`)}
              ${lista('Notas soltas (sem link)', r.orfas, esc)}
              ${lista('Sem etiqueta', r.semTags, esc)}
              ${lista('Vazias', r.vazias, esc)}
            </div>
            <button class="btn-primary" id="cb-mapa" style="margin-top:12px">Baixar "Mapa do cofre.md" (índice para colocar no Obsidian)</button>`;
          box.querySelector('#cb-mapa').onclick = () => {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([r.mapaDoCofre], { type: 'text/markdown' }));
            a.download = 'Mapa do cofre.md'; a.click(); URL.revokeObjectURL(a.href);
          };
        } catch (err) { box.innerHTML = `<div class="empty">${esc(err.message)}</div>`; }
      },
    };
    const mostrar = (nome) => {
      corpo.querySelectorAll('[data-aba]').forEach((b) => b.classList.toggle('on', b.dataset.aba === nome));
      abas[nome](corpo.querySelector('#cb-aba'));
    };
    corpo.querySelectorAll('[data-aba]').forEach((b) => b.onclick = () => mostrar(b.dataset.aba));
    resumo();
    mostrar('perguntar');
  }

  // ── Dra. Lívia: respostas para aprovar e o tom de voz aprendido ───────────
  const INTENCAO_PT = { novo_caso: 'caso novo', andamento: 'andamento', documentos: 'documentos', agendar: 'agendar', financeiro: 'financeiro', negociacao: 'objeção na proposta', aprovacao: 'aguardando sua aprovação', outro: 'outro' };
  const OBJECAO_PT = { preco: 'preço', pensar: '"vou pensar"', consultar_alguem: 'consultar a família', prazo: 'prazo', garantia: 'quer garantia', confianca: 'confiança', outro_advogado: 'outro advogado/sindicato', medo_empresa: 'medo da empresa', custo_se_perder: 'custo se perder' };
  const lerJson = (v, padrao) => { try { return (typeof v === 'string' ? JSON.parse(v || 'null') : v) || padrao; } catch { return padrao; } };
  async function abrirAtendente() {
    const corpo = el(`<div>
      <div class="pi-abas"><button data-aba="pendente" class="on">Para aprovar</button><button data-aba="enviada">Enviadas</button><button data-aba="tom">Tom de voz</button></div>
      <p style="font-size:12.5px;color:var(--text-muted);margin:0 0 10px"><b>Nenhum agente manda mensagem ao cliente sozinho.</b> Tudo o que eles preparam (respostas, pedidos e cobranças de documentos, lembretes de assinatura, pedidos de dados) fica aqui, com o contexto, até alguém da equipe enviar, editar ou descartar. Quando você ajusta o texto, o agente aprende.</p>
      <div id="at-aba"></div></div>`);
    openModal('Mensagens para aprovar', corpo, { wide: true });
    const box = () => corpo.querySelector('#at-aba');
    const abas = {
      async pendente() {
        box().innerHTML = '<div class="spinner"></div>';
        const lista = await api('/api/atendente/rascunhos?status=pendente');
        if (!lista.length) { box().innerHTML = '<p class="pi-vazio">Nenhuma resposta esperando aprovação. </p>'; return; }
        box().innerHTML = lista.map((r) => {
          const alertas = lerJson(r.alertas, []);
          const rafael = r.agente === 'negociador';
          const NOMES = { atendente: 'Dra. Lívia', negociador: 'Dr. Rafael', coletor: 'Dra. Camila', fechador: 'Dr. Felipe', produtor: 'Dra. Bianca', analista: 'Dra. Helena', automacao: 'Automação do CRM' };
          // Como a mensagem sai depois de aprovada (automações com botões ou PIX, desde 20/10/2026).
          const envio = lerJson(r.envio, null);
          const comoSai = envio?.tipo === 'botoes' ? `Sai com os botões: ${(envio.botoes || []).map((b) => esc(String(b).split('|')[0])).join(' · ')}`
            : envio?.tipo === 'texto_pix' ? 'Sai com o botão de PIX da Dra.' : '';
          const ehContexto = r.intencao === 'aprovacao';
          const objecoes = lerJson(r.objecoes, []);
          return `<div class="pi-card" style="margin-bottom:10px" data-rasc="${r.id}">
            <h4 style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${r.urgente ? '<span class="etiqueta alerta">Urgente</span>' : ''}${esc(r.nome || '+' + r.phone)}
              <small style="font-weight:600;color:var(--text-muted)">· ${NOMES[r.agente] || 'Dra. Lívia'} · ${INTENCAO_PT[r.intencao] || r.intencao}${r.area ? ' · ' + esc(r.area) : ''} · ${quando(r.created_at)}</small></h4>
            ${rafael ? `<p style="margin:0 0 6px;font-size:13px"><b>Proposta nº ${esc(r.proposta_id || '')}</b> · objeção: ${objecoes.map((o) => esc(OBJECAO_PT[o] || o)).join(', ') || '—'}</p>` : ''}
            ${rafael && r.encaminhar === 'dra' ? `<p style="margin:0 0 6px;color:#b45309;font-size:13px">A Dra. foi avisada no WhatsApp: ${esc(r.motivo_urgencia || 'pediu outra condição')}</p>` : ''}
            ${r.urgente && r.motivo_urgencia ? `<p style="margin:0 0 6px;color:var(--red);font-size:13px">${esc(r.motivo_urgencia)}</p>` : ''}
            <p style="margin:0 0 6px;font-size:13px;background:var(--bg);padding:8px;border-radius:8px">${ehContexto ? `<b>Por que esta mensagem:</b> ${esc(String(r.mensagem_cliente).replace(/^CONTEXTO:\s*/, '').slice(0, 600))}` : `<b>Cliente:</b> ${esc(String(r.mensagem_cliente).slice(0, 600))}`}</p>
            ${alertas.length ? `<p style="margin:0 0 6px;color:#b45309;font-size:12.5px">Confira antes de enviar: ${alertas.map(esc).join(', ')}</p>` : ''}
            <textarea rows="4" style="width:100%;font-family:inherit;font-size:13.5px">${esc(r.resposta)}</textarea>
            ${comoSai ? `<p style="margin:4px 0 0;font-size:12.5px;color:var(--text-muted)">${comoSai}</p>` : ''}
            <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
              <button type="button" class="btn-gold" data-enviar="${r.id}">Enviar</button>
              <button type="button" class="btn-ghost" data-descartar="${r.id}">Descartar</button>
            </div></div>`;
        }).join('');
        box().querySelectorAll('[data-enviar]').forEach((b) => b.onclick = async () => {
          const card = b.closest('[data-rasc]'); b.disabled = true; b.textContent = 'Enviando…';
          try {
            await api(`/api/atendente/rascunhos/${b.dataset.enviar}/enviar`, { method: 'POST', body: JSON.stringify({ texto: card.querySelector('textarea').value }) });
            toast('Resposta enviada'); card.remove();
          } catch (e) { toast(e.message, 'error'); b.disabled = false; b.textContent = 'Enviar'; }
        });
        box().querySelectorAll('[data-descartar]').forEach((b) => b.onclick = async () => {
          const motivo = await pedirTexto('Descartar resposta', 'Por que descartar? (opcional: o agente aprende com isso)');
          if (motivo === null) return;
          try { await api(`/api/atendente/rascunhos/${b.dataset.descartar}/descartar`, { method: 'POST', body: JSON.stringify({ motivo }) }); b.closest('[data-rasc]').remove(); }
          catch (e) { toast(e.message, 'error'); }
        });
      },
      async enviada() {
        box().innerHTML = '<div class="spinner"></div>';
        const [a, b] = await Promise.all([api('/api/atendente/rascunhos?status=enviada'), api('/api/atendente/rascunhos?status=editada')]);
        const lista = [...a, ...b].sort((x, y) => String(y.decidido_em).localeCompare(String(x.decidido_em)));
        box().innerHTML = lista.length ? `<ul class="ev-hist">${lista.map((r) => `<li><time>${quando(r.decidido_em)}</time><span><b>${esc(r.nome || r.phone)}</b> ${r.status === 'editada' ? '<small style="color:#b45309">(ajustada por ' + esc(r.decidido_por || '') + ')</small>' : '<small style="color:var(--green)">(aprovada por ' + esc(r.decidido_por || '') + ')</small>'}<br>${esc(r.resposta_final || r.resposta)}</span></li>`).join('')}</ul>` : '<p class="pi-vazio">Nada enviado ainda.</p>';
      },
      async tom() {
        box().innerHTML = '<div class="spinner"></div>';
        const g = await api('/api/atendente/guia');
        box().innerHTML = `${g.texto ? `<div class="pi-card"><div style="white-space:pre-wrap;font-size:13.5px;line-height:1.55">${esc(g.texto)}</div></div>` : '<p class="pi-vazio">O guia ainda não foi gerado.</p>'}
          <button class="btn-primary" id="at-estudar" style="margin-top:10px">Estudar as conversas de novo</button>
          <p style="font-size:12px;color:var(--text-muted)">Lê as mensagens dos últimos 90 dias que a equipe escreveu (sem as automáticas), tira CPF, telefone e e-mail e atualiza o guia. Também roda sozinho toda segunda às 7h30.</p>`;
        box().querySelector('#at-estudar').onclick = async (ev) => {
          ev.target.disabled = true; ev.target.textContent = 'Estudando…';
          try { const r = await api('/api/atendente/estudar-tom', { method: 'POST', body: '{}' }); toast(r.guia ? `Guia atualizado com ${r.conversas} conversas` : 'Ainda não há conversas suficientes'); abas.tom(); }
          catch (e) { toast(e.message, 'error'); ev.target.disabled = false; }
        };
      },
    };
    const mostrar = (nome) => {
      corpo.querySelectorAll('[data-aba]').forEach((b) => b.classList.toggle('on', b.dataset.aba === nome));
      abas[nome]().catch((e) => { box().innerHTML = `<div class="empty">${esc(e.message)}</div>`; });
    };
    corpo.querySelectorAll('[data-aba]').forEach((b) => b.onclick = () => mostrar(b.dataset.aba));
    mostrar('pendente');
  }

  // ── Mural da equipe: reunião, conversas e memórias ────────────────────────
  async function abrirMural(agentes) {
    const nome = (id) => (agentes.find((a) => a.id === id) || {}).nome || id;
    const cor = (id) => (agentes.find((a) => a.id === id) || {}).cor || '#64748b';
    const corpo = el('<div><div class="spinner"></div></div>');
    openModal('Mural da equipe', corpo, { wide: true });
    const carregar = async () => {
      const m = await api('/api/escritorio/mural');
      const r = m.reuniao;
      corpo.innerHTML = `
        <div class="pi-card" style="margin-bottom:10px"><h4>Reunião da equipe ${r ? `· ${new Date(r.dia).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}` : ''}</h4>
          ${r ? `<p style="font-size:13.5px;line-height:1.55">${esc(r.ata)}</p>
            ${r.falas.length ? `<ul class="ev-hist" style="max-height:220px">${r.falas.map((f) => `<li><span><b style="color:${cor(f.agente)}">${esc(nome(f.agente))}:</b> ${esc(f.texto)}</span></li>`).join('')}</ul>` : ''}
            ${r.ideias.length ? `<h4 style="margin-top:10px">Ideias para a Dra.</h4><ul class="ev-hist">${r.ideias.map((i) => `<li><span><b style="color:${cor(i.agente)}">${esc(nome(i.agente))}:</b> ${esc(i.ideia)}</span></li>`).join('')}</ul>` : ''}`
            : '<p class="pi-vazio">A primeira reunião acontece hoje às 18h15, ou agora pelo botão abaixo.</p>'}
          <button class="btn-primary" id="mu-reuniao" style="margin-top:8px">Fazer a reunião agora</button></div>
        <div class="pi-grade">
          <div class="pi-card"><h4>Conversas entre a equipe</h4>${m.conversas.length ? `<ul class="ev-hist" style="max-height:340px">${m.conversas.map((c) => `<li><time>${quando(c.created_at)}</time><span><small style="color:var(--text-muted)">${esc(c.tema)}</small>${c.falas.map((f) => `<br><b style="color:${cor(f.quem)}">${esc(nome(f.quem))}:</b> ${esc(f.texto)}`).join('')}</span></li>`).join('')}</ul>` : '<p class="pi-vazio">As conversas aparecem conforme a equipe trabalha.</p>'}</div>
          <div class="pi-card"><h4>O que a equipe aprendeu</h4>${m.memorias.length ? `<ul class="ev-hist" style="max-height:340px">${m.memorias.map((x) => `<li><time>${quando(x.created_at)}</time><span><b style="color:${cor(x.agente)}">${esc(nome(x.agente))}:</b> ${esc(x.texto)}</span></li>`).join('')}</ul>` : '<p class="pi-vazio">As memórias nascem das reuniões e das suas correções.</p>'}</div>
        </div>`;
      corpo.querySelector('#mu-reuniao').onclick = async (ev) => {
        ev.target.disabled = true; ev.target.textContent = 'A equipe está reunida…';
        try { const x = await api('/api/escritorio/reuniao', { method: 'POST', body: '{}' }); toast(x.reuniao ? 'Reunião registrada' : (x.motivo || 'Não foi possível agora')); await carregar(); }
        catch (e) { toast(e.message, 'error'); ev.target.disabled = false; }
      };
    };
    try { await carregar(); } catch (e) { corpo.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  }

  // ── Dra. Helena: análise dos documentos x história contada ────────────────
  const NIVEL_ACHADO = { grave: ['', 'var(--red)'], atencao: ['', '#b45309'], favoravel: ['', 'var(--green)'], info: ['', 'var(--text-muted)'] };
  async function abrirAnalista() {
    const corpo = el('<div><div class="spinner"></div></div>');
    openModal('Dra. Helena · Analista de documentos', corpo, { wide: true });
    const carregar = async () => {
      const r = await api('/api/escritorio/analista');
      corpo.innerHTML = `
        <p style="font-size:12.5px;color:var(--text-muted);margin:0 0 10px">Ela lê cada foto e PDF do cliente (WhatsApp e CRM) e cruza com a história contada. Roda sozinha quando a Dra. Camila completa os documentos e de novo quando chega documento novo. Leitura automática: confira no original antes de usar.</p>
        <div class="pi-card" style="margin-bottom:10px"><h4>Analisar um caso agora</h4>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <select id="an-caso" style="flex:1;min-width:220px">${r.casos.map((c) => `<option value="${c.id}">${esc(c.cliente)} · ${esc(c.title)}</option>`).join('')}</select>
            <label style="font-size:13px;display:flex;gap:4px;align-items:center"><input type="checkbox" id="an-avisar"> avisar a Dra. no WhatsApp</label>
            <button class="btn-primary" id="an-rodar">Analisar</button>
          </div></div>
        ${r.analises.length ? r.analises.map((a) => {
          const achados = lerJson(a.achados, []);
          return `<details class="pi-card" style="margin-bottom:8px"${a === r.analises[0] ? ' open' : ''}>
            <summary style="cursor:pointer;font-weight:700">${esc(a.cliente)} <small style="color:var(--text-muted);font-weight:600">· ${a.documentos} ${plural(a.documentos, 'documento(s)', { semNumero: true })} · ${a.graves} ${plural(a.graves, 'grave(s)', { semNumero: true })} · ${a.atencao} de atenção · ${quando(a.created_at)}</small></summary>
            ${achados.length ? `<ul class="ev-hist" style="margin-top:8px">${achados.map((x) => `<li><span><b style="color:${(NIVEL_ACHADO[x.nivel] || NIVEL_ACHADO.info)[1]}">${(NIVEL_ACHADO[x.nivel] || NIVEL_ACHADO.info)[0]} ${esc(x.tema)}:</b> ${esc(x.texto)}${x.fontes && x.fontes.length ? ` <small style="color:var(--text-muted)">(${x.fontes.map(esc).join(', ')})</small>` : ''}</span></li>`).join('')}</ul>`
              : '<p style="margin:8px 0 0;color:var(--green)">Documentos coerentes com a história contada.</p>'}
          </details>`;
        }).join('') : '<p class="pi-vazio">Nenhuma análise ainda.</p>'}`;
      corpo.querySelector('#an-rodar').onclick = async (ev) => {
        const caso = corpo.querySelector('#an-caso').value;
        if (!caso) return;
        ev.target.disabled = true; ev.target.textContent = 'Lendo os documentos…';
        try {
          const x = await api(`/api/escritorio/analista/${caso}`, { method: 'POST', body: JSON.stringify({ avisar: corpo.querySelector('#an-avisar').checked }) });
          toast(`${x.documentos} ${plural(x.documentos, 'documento(s)', { semNumero: true })} lidos: ${x.graves} ${plural(x.graves, 'grave(s)', { semNumero: true })}, ${x.atencao} de atenção`);
          await carregar();
        } catch (e) { toast(e.message, 'error'); ev.target.disabled = false; ev.target.textContent = 'Analisar'; }
      };
    };
    try { await carregar(); } catch (e) { corpo.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  }

  // ── Dr. Otávio: possíveis clientes qualificados em % ──────────────────────
  const STATUS_LEAD_PT = { triagem: 'triagem', atendimento_inicial: 'atendimento', reuniao: 'reunião', documentacao_pendente: 'documentação', proposta: 'proposta', proposta_em_analise: 'proposta em análise', contrato_assinado: 'contrato assinado', convertido: 'cliente', fechada: 'fechada' };
  const corPct = (n) => (n >= 70 ? 'var(--green)' : n >= 40 ? '#b45309' : 'var(--red)');
  async function abrirCopiloto() {
    const corpo = el('<div><div class="spinner"></div></div>');
    openModal('Dr. Otávio · Copiloto comercial da Dra.', corpo, { wide: true });
    try {
      const lista = await api('/api/escritorio/copiloto');
      corpo.innerHTML = `
        <p style="font-size:12.5px;color:var(--text-muted);margin:0 0 10px">Chance de fechar = capacidade de pagar + potencial do caso + engajamento, a partir da conversa. Quando a conversa da Dra. chega na proposta, ele manda a sugestão só para ela no WhatsApp; ela responde <b>montar proposta N</b>. Estimativa: confira na conversa.</p>
        ${lista.length ? lista.map((l) => {
          const s = lerJson(l.capacidade_sinais, {});
          return `<details class="pi-card" style="margin-bottom:8px">
            <summary style="cursor:pointer;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
              <b style="font-size:20px;color:${corPct(l.fechamento_pct)};min-width:52px">${l.fechamento_pct}%</b>
              <span><b>${esc(l.name)}</b> <small style="color:var(--text-muted)">nº ${l.id} · ${esc(l.legal_area || 'sem área')} · ${esc(STATUS_LEAD_PT[l.status] || l.status)} · ${quando(l.capacidade_em)}</small><br>
              <small>capacidade de pagar <b style="color:${corPct(l.capacidade_pct)}">${l.capacidade_pct}%</b> · potencial do caso <b style="color:${corPct(l.potencial_pct)}">${l.potencial_pct}%</b>${s.confianca != null ? ` · confiança ${Math.round(s.confianca * 100)}%` : ''}</small></span>
            </summary>
            ${s.modalidade ? `<p style="margin:8px 0 4px;font-size:13.5px"><b>Forma sugerida:</b> ${esc(s.modalidade)}</p>` : ''}
            ${(s.motivos || []).length ? `<ul class="ev-hist">${s.motivos.map((x) => `<li><span>${esc(x)}</span></li>`).join('')}</ul>` : ''}
            ${(s.faltam || []).length ? `<p style="margin:6px 0 0;font-size:12.5px;color:var(--text-muted)">Ainda falta saber: ${s.faltam.map(esc).join(', ').replace(/_/g, ' ')}</p>` : ''}
          </details>`;
        }).join('') : '<p class="pi-vazio">Ninguém qualificado ainda: a qualificação acontece conforme os possíveis clientes conversam.</p>'}`;
    } catch (e) { corpo.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  }

  // ── Mesa da Chefe: a CEO recebe e confere tudo o que a equipe entrega ──────
  function abrirDestino(destino) {
    if (destino === 'aprovar') { abrirAtendente(); return; }
    if (destino.startsWith('agente:')) { abrirAgente(destino.slice(7)); return; }
    if (destino.startsWith('tela:')) { closeModal(); location.hash = '#' + destino.slice(5); }
  }
  async function abrirChefe() {
    const corpo = el('<div><div class="spinner"></div></div>');
    openModal('Mesa da Chefe · Dra. Letícia', corpo, { wide: true });
    try {
      const m = await api('/api/escritorio/chefe');
      const item = (i) => `<button type="button" class="ch-item${i.emDia ? ' em-dia' : ''}" data-destino="${esc(i.abrir)}">
          <b>${i.emDia ? '✓' : i.n}</b><span><strong>${esc(i.titulo)}</strong><small>${esc(i.detalhe)} · por ${esc(i.nomeAgente)}</small></span></button>`;
      corpo.innerHTML = `
        <p class="ch-frase${m.urgentes ? ' urgente' : ''}">${m.urgentes ? '' : m.total ? '' : ''}${esc(m.frase)}</p>
        <p style="font-size:12.5px;color:var(--text-muted);margin:0 0 12px">Todo o trabalho da equipe chega aqui: o que espera a sua decisão, o que os agentes avaliaram, as ideias da reunião e os recados do dia. Clique num item para abrir.</p>
        ${m.grupos.map((g) => `<h4 class="ch-tit">${g.id === 'conferir' ? '' : ''} ${esc(g.titulo)}</h4><div class="ch-grade">${g.itens.map(item).join('')}</div>`).join('')}
        <div class="pi-grade" style="margin-top:14px">
          <div class="pi-card"><h4>Ideias da última reunião</h4>${m.ideias.length ? `<ul class="ev-hist" style="max-height:260px">${m.ideias.map((i) => `<li><span><b>${esc(i.nome)}:</b> ${esc(i.ideia)}</span></li>`).join('')}</ul>` : '<p class="pi-vazio">Nenhuma ideia registrada ainda. A reunião da equipe acontece às 18h15.</p>'}</div>
          <div class="pi-card"><h4>Recados da equipe (últimas 24h)</h4>${m.recados.length ? `<ul class="ev-hist" style="max-height:260px">${m.recados.map((r) => `<li><time>${quando(r.em)}</time><span><b style="color:${r.cor}">${esc(r.nome)}:</b> ${esc(r.texto)}</span></li>`).join('')}</ul>` : '<p class="pi-vazio">Nenhum recado nas últimas 24 horas.</p>'}</div>
        </div>`;
      corpo.querySelectorAll('[data-destino]').forEach((b) => b.onclick = () => abrirDestino(b.dataset.destino));
    } catch (e) { corpo.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  }

  async function abrirAgente(id) {
    if (id === 'cerebro') { abrirCerebro(); return; }
    if (id === 'copiloto') { abrirCopiloto(); return; }
    if (id === 'atendente' || id === 'negociador') { abrirAtendente(); return; }
    if (id === 'analista') { abrirAnalista(); return; }
    const corpo = el('<div><div class="spinner"></div></div>');
    openModal('Agente', corpo, { wide: true });
    try {
      const r = await api(`/api/escritorio/agente/${encodeURIComponent(id)}`);
      const a = r.agente;
      $('#modal-title').textContent = `${a.nome} · ${a.cargo}`;
      corpo.innerHTML = `
        <p style="margin:0 0 8px"><span class="ev-chip" style="cursor:default"><span class="bola" style="background:${COR_STATUS[a.status]}"></span>${ROTULO_STATUS[a.status]}</span>
          <span style="color:var(--text-muted);font-size:13px;margin-left:8px">${a.depto} · ${a.execucoes24h} ${plural(a.execucoes24h, 'ação(ões)', { semNumero: true })} nas últimas 24h</span></p>
        <p style="font-size:14.5px;line-height:1.55">${esc(a.descricao)}</p>
        ${a.ultima ? `<p style="font-size:13.5px"><b>Última ação:</b> ${esc(a.ultima.texto)} ${a.ultima.em ? `<small style="color:var(--text-muted)">(${quando(a.ultima.em)})</small>` : ''}</p>` : ''}
        ${r.rotinas.length ? `<p style="font-size:12px;color:var(--text-muted)">Rotinas: ${r.rotinas.map(esc).join(', ')}</p>` : ''}
        <h4 style="margin:14px 0 0;color:var(--navy)">Trabalho recente</h4>
        ${r.historico.length ? `<ul class="ev-hist">${r.historico.map((h) => `<li><time>${quando(h.em)}</time><span class="${h.erro ? 'erro' : ''}">${h.erro ? '' : ''}${esc(h.texto)}</span></li>`).join('')}</ul>`
          : `<p class="pi-vazio">${a.emConstrucao ? 'Este agente ainda está em construção.' : 'Nada registrado nos últimos dias.'}</p>`}`;
      if (id === 'guardiao') corpo.appendChild(await secaoErros());
      if (id === 'coletor') corpo.prepend(await secaoFicha());
      if (id === 'carteira') corpo.prepend(await secaoCarteira());
    } catch (e) { corpo.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  }

  // ── Dr. Vítor: raio-x da carteira (pauta do dia, por gravidade e por colega) ──
  const GRAV_CARTEIRA = { critica: ['', 'Crítica'], alta: ['', 'Alta'], media: ['', 'Média'], baixa: ['', 'Ajuste'] };
  async function secaoCarteira() {
    const box = el('<div class="pi-card" style="margin-bottom:12px"></div>');
    let r;
    try { r = await api('/api/escritorio/carteira'); } catch (e) { box.innerHTML = `<p class="pi-vazio">${esc(e.message)}</p>`; return box; }
    if (!r) { box.innerHTML = '<h4 style="margin:0 0 4px">Raio-x da carteira</h4><p class="pi-vazio">O primeiro raio-x sai amanhã às 6h45.</p>'; return box; }
    let filtro = { grav: '', colega: '' };
    const colegas = [...new Map(r.pendencias.map((p) => [p.colega, p.nomeColega])).entries()];
    const desenhar = () => {
      const lista = r.pendencias.filter((p) => (!filtro.grav || p.gravidade === filtro.grav) && (!filtro.colega || p.colega === filtro.colega));
      const chip = (k, v, rot, n) => `<button type="button" class="${filtro[k] === v ? 'btn-sm' : 'btn-ghost'}" data-f="${k}" data-v="${esc(v)}" aria-pressed="${filtro[k] === v}">${rot}${n !== undefined ? ` (${n})` : ''}</button>`;
      box.innerHTML = `
        <h4 style="margin:0 0 4px">Raio-x da carteira · ${esc(r.dia.split('-').reverse().join('/'))}</h4>
        <p style="font-size:13px;margin:0 0 6px"><b>Saúde ${r.saude}%</b> · ${r.emDia} de ${r.conferidos.processos} processos em dia · ${r.conferidos.casos} casos conferidos${r.novas || r.resolvidas ? ` · desde a foto anterior: ${r.novas} ${plural(r.novas, 'nova(s)', { semNumero: true })}, ${r.resolvidas} ${plural(r.resolvidas, 'resolvida(s)', { semNumero: true })}` : ''}</p>
        <p style="font-size:12px;color:var(--text-muted);margin:0 0 8px">O Dr. Vítor confere tudo às 6h45 e repassa cada pendência ao colega que cuida dela. Nada aqui é alterado sozinho: a decisão é sempre da Dra.</p>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px">${chip('grav', '', 'Todas', r.pendencias.length)}${Object.entries(GRAV_CARTEIRA).filter(([g]) => r.contagem[g]).map(([g, [ic, rot]]) => chip('grav', g, `${ic} ${rot}`, r.contagem[g])).join('')}</div>
        ${colegas.length > 1 ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">${chip('colega', '', 'Todos os colegas')}${colegas.map(([id, nome]) => chip('colega', id, esc(nome), r.pendencias.filter((p) => p.colega === id).length)).join('')}</div>` : ''}
        ${lista.length ? `<div class="table-wrap" style="max-height:380px;overflow:auto"><table><thead><tr><th></th><th>Processo / caso</th><th>O que está acontecendo</th><th>O que fazer</th><th>Quem cuida</th></tr></thead><tbody>
          ${lista.map((p) => `<tr><td title="${GRAV_CARTEIRA[p.gravidade][1]}">${GRAV_CARTEIRA[p.gravidade][0]}</td><td>${esc(p.titulo)}</td><td><small>${esc(p.motivo)}</small></td><td><small>${esc(p.oQueFazer)}</small></td><td style="white-space:nowrap">${esc(p.nomeColega)}</td></tr>`).join('')}
          </tbody></table></div>` : `<p class="pi-vazio">${r.pendencias.length ? 'Nada com este filtro.' : 'Carteira em dia. '}</p>`}`;
      box.querySelectorAll('[data-f]').forEach((b) => b.onclick = () => { filtro = { ...filtro, [b.dataset.f]: b.dataset.v }; desenhar(); });
    };
    desenhar();
    return box;
  }

  // ── Dra. Camila: ficha automática (o que não foi gravado sozinho) ──────────
  const CAMPO_FICHA_PT = { nome: 'Nome completo', cpf: 'CPF', rg: 'RG', data_nascimento: 'Nascimento', email: 'E-mail', estado_civil: 'Estado civil', profissao: 'Profissão', cep: 'CEP', street: 'Rua', number: 'Número', neighborhood: 'Bairro', city: 'Cidade', state: 'UF' };
  async function secaoFicha() {
    const box = el('<div class="pi-card" style="margin-bottom:12px"></div>');
    const carregar = async () => {
      const lista = await api('/api/escritorio/ficha-pendencias');
      box.innerHTML = `<h4 style="margin:0 0 4px">Ficha automática: dados para conferir ${lista.length ? `(${lista.length})` : ''}</h4>
        <p style="font-size:12px;color:var(--text-muted);margin:0 0 8px">O que o lead ou o cliente manda (texto, foto, PDF) entra sozinho na ficha quando o campo está vazio. Aqui fica só o que precisa de você: o cadastro já tinha outro valor, a leitura ficou incerta ou o CPF não confere.</p>
        ${lista.length ? `<div class="table-wrap"><table><thead><tr><th>Quem</th><th>Campo</th><th>Hoje</th><th>Sugerido</th><th>Por quê</th><th></th></tr></thead><tbody>
          ${lista.map((p) => `<tr data-pend="${p.id}"><td>${esc(p.nome || p.phone)}<br><small style="color:var(--text-muted)">${p.alvo === 'lead' ? 'possível cliente' : 'cliente'}</small></td>
            <td>${esc(CAMPO_FICHA_PT[p.campo] || p.campo)}</td><td>${esc(p.valor_atual || '—')}</td><td><b>${esc(p.sugerido)}</b><br><small style="color:var(--text-muted)">${esc(p.fontes || '')}</small></td>
            <td><small>${esc(p.motivo)}</small></td>
            <td style="white-space:nowrap"><button class="btn-sm" data-acao="aplicar">Aplicar</button> <button class="btn-ghost" data-acao="ignorar">Ignorar</button></td></tr>`).join('')}
          </tbody></table></div>` : '<p class="pi-vazio">Nada para conferir. </p>'}`;
      box.querySelectorAll('[data-acao]').forEach((b) => b.onclick = async () => {
        const id = b.closest('[data-pend]').dataset.pend;
        b.disabled = true;
        try { await api(`/api/escritorio/ficha-pendencias/${id}/${b.dataset.acao}`, { method: 'POST', body: '{}' }); toast(b.dataset.acao === 'aplicar' ? 'Ficha atualizada' : 'Ignorado'); await carregar(); }
        catch (e) { toast(e.message, 'error'); b.disabled = false; }
      });
    };
    try { await carregar(); } catch (e) { box.innerHTML = `<p class="pi-vazio">${esc(e.message)}</p>`; }
    return box;
  }

  // ── Dr. Bento: erros do sistema (rastreador próprio, sem serviço de fora) ──
  async function secaoErros() {
    const box = el('<div style="margin-top:16px"></div>');
    const carregar = async (todos = false) => {
      const lista = await api(`/api/erros${todos ? '?todos=1' : ''}`);
      box.innerHTML = `
        <h4 style="margin:0 0 4px;color:var(--navy);display:flex;gap:8px;align-items:center;flex-wrap:wrap">Erros do sistema
          <small style="font-weight:600;color:var(--text-muted)">${lista.length ? `${lista.filter((x) => !x.resolvido).length} em aberto` : ''}</small>
          <button class="btn-ghost" style="margin-left:auto;font-size:12px" data-todos>${todos ? 'Só os em aberto' : 'Ver também os resolvidos'}</button></h4>
        <p style="font-size:12px;color:var(--text-muted);margin:0 0 8px">Erros do servidor e das telas, agrupados (o mesmo erro soma as vezes). CPF, telefone, e-mail e processo já chegam mascarados. A equipe é avisada na 1ª vez e, se continuar, a cada 6 h.</p>
        ${lista.length ? lista.map((x) => `<details class="pi-card" style="margin-bottom:6px;${x.resolvido ? 'opacity:.6' : ''}">
          <summary style="cursor:pointer"><b>${x.origem === 'tela' ? '' : ''} ${esc(x.mensagem)}</b>
            <small style="color:var(--text-muted)"> · ${x.vezes}x · último ${quando(x.ultimo_em)}${x.local ? ` · ${esc(x.local)}` : ''}${x.resolvido ? ' · resolvido' : ''}</small></summary>
          ${x.usuario ? `<p style="font-size:12.5px;margin:6px 0">Com quem: ${esc(x.usuario)} · desde ${quando(x.primeiro_em)}</p>` : ''}
          ${x.detalhe ? `<pre style="white-space:pre-wrap;font-size:11.5px;max-height:220px;overflow:auto;background:var(--bg);padding:8px;border-radius:8px">${esc(x.detalhe)}</pre>` : ''}
          ${x.resolvido ? '' : `<button class="btn-ghost" style="font-size:12px" data-resolver="${x.id}">Marcar como resolvido</button>`}
        </details>`).join('') : '<p class="pi-vazio">Nenhum erro registrado. </p>'}`;
      box.querySelector('[data-todos]').onclick = () => carregar(!todos).catch((e) => toast(e.message, 'error'));
      box.querySelectorAll('[data-resolver]').forEach((b) => b.onclick = async () => {
        try { await api(`/api/erros/${b.dataset.resolver}/resolvido`, { method: 'POST', body: '{}' }); await carregar(todos); }
        catch (e) { toast(e.message, 'error'); }
      });
    };
    try { await carregar(); } catch (e) { box.innerHTML = `<p class="pi-vazio">${esc(e.message)}</p>`; }
    return box;
  }

  // ── Métricas da IA ────────────────────────────────────────────────────────
  const ROT_PRAZO = { confirmado: 'Confirmados', descartado: 'Descartados (já tratados)', a_confirmar: 'A confirmar' };
  const ROT_DECISAO = { sim: 'Favoráveis', parcial: 'Em parte', nao: 'Desfavoráveis', indefinido: 'Sem cliente vinculado' };
  const ROT_PROPOSTA = { rascunho: 'Rascunho', enviada: 'Enviada', em_negociacao: 'Em negociação', aceita: 'Aceita', recusada: 'Recusada', expirada: 'Expirada' };
  const barras = (itens, cor, rotulos = {}) => {
    const max = Math.max(1, ...itens.map((x) => x.n));
    return itens.length ? itens.map((x) => `<div class="pi-barra"><span>${esc(rotulos[x.rotulo] || x.rotulo || x.nome)}</span><div class="trilho"><i style="width:${Math.round((x.n / max) * 100)}%;background:${x.cor || cor}"></i></div><b>${x.n}</b></div>`).join('')
      : '<p class="pi-vazio">Nada no período.</p>';
  };
  const colunas = (serie, cor) => {
    const max = Math.max(1, ...serie.map((s) => s.chamadas));
    const w = 300, h = 90, larg = w / serie.length;
    const dd = (d) => d.slice(8, 10) + '/' + d.slice(5, 7);
    return `<svg viewBox="0 0 ${w} ${h + 16}" style="width:100%;height:auto" role="img" aria-label="Chamadas por dia">
      ${serie.map((s, i) => { const bh = Math.round((s.chamadas / max) * h); return `<rect x="${r1(i * larg + larg * 0.15)}" y="${h - bh}" width="${r1(larg * 0.7)}" height="${bh}" rx="1.5" fill="${cor}"><title>${dd(s.dia)}: ${s.chamadas}</title></rect>`; }).join('')}
      <text x="0" y="${h + 13}" font-size="9" fill="currentColor" opacity=".6">${serie[0] ? dd(serie[0].dia) : ''}</text>
      <text x="${w}" y="${h + 13}" font-size="9" fill="currentColor" opacity=".6" text-anchor="end">hoje</text></svg>`;
  };

  async function abrirPainelIa(dias = 30) {
    const corpo = el('<div><div class="spinner"></div></div>');
    openModal('Métricas da IA', corpo, { wide: true });
    const carregar = async (d) => {
      corpo.innerHTML = '<div class="spinner"></div>';
      try {
        const m = await api(`/api/escritorio/painel-ia?dias=${d}`);
        const k = m.kpis;
        const tile = (rot, val, sub) => `<div class="pi-kpi"><small>${rot}</small><b>${val}</b><span>${sub}</span></div>`;
        corpo.innerHTML = `
          <p style="margin:0 0 6px;color:var(--text-muted);font-size:13px">Os agentes, o trabalho que fizeram, as suas intervenções e o uso das IAs.</p>
          <div class="pi-abas">${[7, 30, 90].map((x) => `<button data-dias="${x}" class="${x === d ? 'on' : ''}">Últimos ${x} dias</button>`).join('')}</div>
          <div class="pi-kpis">
            ${tile('Possíveis clientes', k.leads, `${k.leadsQualificados} qualificados pela IA · ${k.leadsConvertidos} viraram clientes`)}
            ${tile('Decisões lidas', k.decisoesLidas, 'sentenças e acórdãos resumidos à Dra.')}
            ${tile('Movimentações analisadas', k.movimentacoesAnalisadas, `de ${k.movimentacoesRecebidas} recebidas dos tribunais`)}
            ${tile('Suas intervenções', k.intervencoes, `${k.prazosConfirmados} prazos confirmados · ${k.prazosDescartados} descartados`)}
            ${tile('Laya acionada', k.layaAcionada, `${k.layaDecidiuSozinha} ${plural(k.layaDecidiuSozinha, 'decisão(ões)', { semNumero: true })} sozinha, sem IA paga`)}
            ${tile('IA sem custo', k.percentualSemCusto + '%', `${k.iaPaga} chamadas à OpenAI (paga) de ${k.iaTotal}`)}
          </div>
          <div class="pi-grade">
            <div class="pi-card"><h4>Trabalho por agente</h4>${barras(m.trabalhoPorAgente.filter((x) => x.n).slice(0, 10).map((x) => ({ ...x, rotulo: x.nome })), '#2563eb')}</div>
            <div class="pi-card"><h4>Prazos detectados: o que aconteceu</h4>${barras(m.prazos, '#7c3aed', ROT_PRAZO)}</div>
            <div class="pi-card"><h4>Leitura das decisões: resultado</h4>${barras(m.decisoes, '#0ea5e9', ROT_DECISAO)}</div>
            <div class="pi-card"><h4>Propostas: status</h4>${barras(m.propostas, '#ea580c', ROT_PROPOSTA)}</div>
            <div class="pi-card"><h4>Automações (estagiário e outras)</h4>${barras(m.automacoes, '#475569')}</div>
            <div class="pi-card"><h4>Chamadas à IA paga (OpenAI) por dia</h4>${colunas(m.seriePaga, '#2563eb')}</div>
            <div class="pi-card"><h4>Laya (grátis) acionada por dia</h4>${colunas(m.serieLaya, '#db2777')}</div>
            <div class="pi-card"><h4>IA grátis (Groq e Gemini) por dia</h4>${colunas(m.serieGratis, '#16a34a')}</div>
          </div>
          <details style="margin-top:12px"><summary style="cursor:pointer;font-weight:700">Ver os números em tabela</summary>
            <table class="pi-tabela" style="margin-top:8px"><tbody>
              ${Object.entries(m.uso.porProvedor).map(([p, n]) => `<tr><td>Chamadas · ${esc(p)}</td><td>${n}</td></tr>`).join('')}
              ${m.trabalhoPorAgente.map((x) => `<tr><td>${esc(x.nome)} · ${esc(x.cargo)}</td><td>${x.n}</td></tr>`).join('')}
              <tr><td>Minutas do Estagiário</td><td>${k.minutasEstagiario}</td></tr>
            </tbody></table></details>`;
        corpo.querySelectorAll('[data-dias]').forEach((b) => b.onclick = () => carregar(Number(b.dataset.dias)));
      } catch (e) { corpo.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
    };
    await carregar(dias);
  }

  // ── Rota ──────────────────────────────────────────────────────────────────
  Object.assign(ROUTES, {
    async escritorio(page) {
      garantirCss();
      const r = await api('/api/escritorio');
      page.innerHTML = `
        <div class="page-header"><div><h2>Escritório virtual</h2>
          <p class="sub">Cada setor tem a sua área. Todo o trabalho voa até a mesa da CEO, no gabinete: clique nela para conferir. Ande com as setas ou clicando no chão; perto de um agente, veja o trabalho dele ou chame-o ao gabinete.</p></div></div>
        <div class="ev-barra" id="ev-barra"></div>
        <div class="ev-wrap"><div class="ev-zoom"><button type="button" id="ev-menos" aria-label="Diminuir">−</button><span id="ev-zv">100%</span><button type="button" id="ev-mais" aria-label="Aumentar">+</button></div><div id="ev-sala"></div></div>
        <div class="ev-legenda">${Object.entries(ROTULO_STATUS).map(([s, t]) => `<span><i style="background:${COR_STATUS[s]}"></i>${t}</span>`).join('')}</div>
        <div id="ev-cartoes"></div>`;
      let agentes = r.agentes;
      const setores = r.setores || [];
      let chefe = r.chefe || { total: 0, urgentes: 0, frase: '' };
      let escolhaTema = lerEscolhaTema();
      const sala = montarSala($('#ev-sala'), agentes, { setores, aoSelecionar: abrirAgente, aoAbrirChefe: abrirChefe, tema: resolverTema(escolhaTema) });
      sala.atualizarChefe(chefe);
      let reunidos = false;
      const DESTAQUES = ['copiloto', 'atendente', 'negociador', 'analista', 'cerebro', 'laya', 'secretaria', 'leitor', 'produtor', 'coletor', 'prazos', 'estagiario'];
      const desenharBarra = (quandoAtualizou) => {
        const trab = agentes.filter((a) => a.status === 'trabalhando').length;
        const erros = agentes.filter((a) => a.status === 'erro').length;
        $('#ev-barra').innerHTML = `
          <span class="ev-resumo">${agentes.length} agentes em ${setores.length || '—'} setores · <span style="color:var(--green)">${trab} trabalhando</span>${erros ? ` · <span style="color:var(--red)">${erros} com erro</span>` : ''}</span>
          <small style="color:var(--text-muted)">atualizado ${quandoAtualizou}</small>
          <button type="button" class="ev-chip cheio" id="ev-chefe" style="background:#0f172a;color:#e7c77d">Mesa da Chefe${chefe.total ? ` · <span style="color:${chefe.urgentes ? '#fca5a5' : '#fff'}">${chefe.total} para conferir</span>` : ' · em dia'}</button>
          <label class="ev-tema">Tema <select id="ev-tema" aria-label="Tema festivo da sala">
            <option value="auto"${escolhaTema === 'auto' ? ' selected' : ''}>Automático${temaDoDia(new Date()) ? ` (${temaDoDia(new Date()).nome})` : ' (pela data)'}</option>
            <option value="nenhum"${escolhaTema === 'nenhum' ? ' selected' : ''}>Sem tema</option>
            ${Object.values(TEMAS).map((t) => `<option value="${t.id}"${escolhaTema === t.id ? ' selected' : ''}>${esc(t.nome)}</option>`).join('')}
          </select></label>
          ${DESTAQUES.map((id) => agentes.find((a) => a.id === id)).filter(Boolean).map((a) => `<button type="button" class="ev-chip" data-agente="${a.id}" style="border-color:${a.cor};color:${a.cor}"><span class="bola" style="background:${COR_STATUS[a.status]}"></span>${esc(a.nome)} · ${esc(a.cargo)}</button>`).join('')}
          <button type="button" class="ev-chip cheio" id="ev-metricas" style="background:#2563eb">Métricas da IA</button>
          <button type="button" class="ev-chip cheio" id="ev-aprovar" style="background:#b45309">Mensagens para aprovar</button>
          <button type="button" class="ev-chip cheio" id="ev-mural" style="background:#7c3aed">Mural da equipe</button>
          <button type="button" class="ev-chip cheio" id="ev-reunir" style="background:#b45309">${reunidos ? 'Encerrar reunião' : 'Reunir a equipe'}</button>`;
        $('#ev-barra').querySelectorAll('[data-agente]').forEach((b) => b.onclick = () => abrirAgente(b.dataset.agente));
        $('#ev-chefe').onclick = () => abrirChefe();
        $('#ev-tema').onchange = (ev) => { escolhaTema = ev.target.value; gravarEscolhaTema(escolhaTema); sala.aplicarTema(resolverTema(escolhaTema)); };
        $('#ev-metricas').onclick = () => abrirPainelIa();
        $('#ev-mural').onclick = () => abrirMural(agentes);
        $('#ev-aprovar').onclick = () => abrirAtendente();
        $('#ev-reunir').onclick = () => { reunidos = !reunidos; sala.reunir(reunidos); desenharBarra(quandoAtualizou); };
      };
      const cartao = (a) => `
          <button type="button" class="ev-cartao" data-agente="${a.id}" aria-label="${esc(a.nome)}: ${ROTULO_STATUS[a.status]}">
            <header><span class="bola" style="background:${a.cor}"></span><b>${esc(a.nome)}</b>
              <small style="color:${COR_TEXTO_STATUS[a.status]}">● ${ROTULO_STATUS[a.status]}</small></header>
            <div class="faz">${esc(a.cargo)} · ${esc(a.resumo || '')}</div>
            ${(a.metricas || []).length ? `<div class="nums">${a.metricas.map((m) => `<span><b>${m.n}</b>${esc(m.rotulo)}</span>`).join('')}</div>` : ''}
            <div class="ult" title="${esc(a.ultima?.texto || '')}">${a.ultima ? `${esc(a.ultima.texto)}${a.ultima.em ? ` · ${haQuanto(a.ultima.em)}` : ''}` : 'Aguardando a primeira tarefa'}</div>
          </button>`;
      // Cartões por setor, com a Diretoria (a CEO) primeiro.
      const desenharCartoes = () => {
        const caixa = $('#ev-cartoes');
        const conhecidos = new Set(setores.map((s) => s.id));
        const grupos = [...setores, { id: '_outros', nome: 'Outros', emoji: '👥', cor: '#64748b' }]
          .map((s) => ({ s, lista: agentes.filter((a) => (s.id === '_outros' ? !conhecidos.has(a.setor) : a.setor === s.id)) }))
          .filter((g) => g.lista.length);
        caixa.innerHTML = `
          <section class="ev-setor"><h3>Diretoria <small>quem confere tudo o que a equipe entrega</small></h3>
            <div class="ev-cartoes"><button type="button" class="ev-cartao ceo" id="ev-cartao-ceo" aria-label="Dra. Letícia, CEO: abrir a Mesa da Chefe">
              <header><span class="bola" style="background:#e7c77d"></span><b>Dra. Letícia Barros</b><small style="color:${chefe.urgentes ? '#dc2626' : chefe.total ? '#b45309' : '#16a34a'}">● ${chefe.total ? `${chefe.total} para conferir` : 'Em dia'}</small></header>
              <div class="faz">CEO · Advogada chefe · recebe os fluxos, recados e avaliações de todos os agentes</div>
              <div class="ult">${esc(chefe.frase || '')}</div></button></div></section>
          ${grupos.map((g) => `<section class="ev-setor"><h3 style="color:${g.s.cor}">${esc(g.s.nome)} <small>${plural(g.lista.length, 'agente(s)')}</small></h3>
            <div class="ev-cartoes">${g.lista.map(cartao).join('')}</div></section>`).join('')}`;
        caixa.querySelectorAll('[data-agente]').forEach((b) => b.onclick = () => abrirAgente(b.dataset.agente));
        $('#ev-cartao-ceo').onclick = () => abrirChefe();
      };
      desenharBarra('agora');
      desenharCartoes();
      // Conversas reais da equipe passam em balões na sala (atualiza a cada 2 min).
      const carregarConversas = () => api('/api/escritorio/mural').then((m) => sala.mostrarConversas(m.conversas.slice(0, 8))).catch(() => {});
      carregarConversas();
      const timerConversas = setInterval(() => { if (!document.body.contains($('#ev-sala svg'))) { clearInterval(timerConversas); return; } carregarConversas(); }, 120000);
      let zoom = 1;
      const svg = $('#ev-sala svg');
      const aplicarZoom = () => { svg.style.width = `${zoom * 100}%`; $('#ev-zv').textContent = `${Math.round(zoom * 100)}%`; };
      $('#ev-menos').onclick = () => { zoom = Math.max(0.6, zoom - 0.2); aplicarZoom(); };
      $('#ev-mais').onclick = () => { zoom = Math.min(2, zoom + 0.2); aplicarZoom(); };
      // Atualiza o status a cada 30 s enquanto a tela estiver aberta.
      const timer = setInterval(async () => {
        if (!document.body.contains(svg)) { clearInterval(timer); return; }
        try {
          const n = await api('/api/escritorio');
          agentes = n.agentes; chefe = n.chefe || chefe;
          sala.atualizar(agentes); sala.atualizarChefe(chefe); desenharBarra('agora'); desenharCartoes();
        } catch { /* tenta de novo na próxima */ }
      }, 30000);
    },
  });
  window.abrirPainelIa = abrirPainelIa;
})();
