// ── Assistente de voz do CRM (29/11/2026) ───────────────────────────────────
// Pergunta falada → resposta falada, com os dados do próprio CRM.
//  • Ouvir e falar: recursos nativos do navegador (SpeechRecognition e
//    speechSynthesis), sem custo e sem mandar áudio para fora.
//  • Entender: o servidor interpreta a pergunta sozinho (src/services/assistenteVoz.ts);
//    a IA só entra como reserva quando ele não entende.
//  • Animação: micropartículas douradas em WebGPU (simulação em compute shader);
//    sem WebGPU, a mesma física roda em Canvas 2D com menos partículas.
//    Estados: inativo (formam a logo da Dra.), ouvindo (anel que pulsa com o
//    microfone), pensando (galáxia girando), falando (onda que segue a fala)
//    e mouse em cima (as partículas fogem e giram em volta do cursor).
// Usa os globais de app.js: api, esc, USER, caseDetail.
(function () {
  'use strict';

  const EQUIPE = ['admin', 'advogado', 'estagiario', 'staff', 'comercial'];
  const MODO = { inativo: 0, ouvindo: 1, pensando: 2, falando: 3 };
  const ROTULO = { inativo: 'Toque para falar', ouvindo: 'Ouvindo…', pensando: 'Consultando o CRM…', falando: 'Respondendo' };
  const REDUZIR = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const temVoz = 'speechSynthesis' in window;

  let raiz = null, botao = null, motor = null, aberto = false;
  let estado = 'inativo';
  let contexto = {};
  let reconhecimento = null, ouvindoTexto = '';
  let audio = null; // { ctx, analisador, stream, buf }
  let nivel = 0, pulsoFala = 0;
  const lerPref = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v === '1'; } catch { return d; } };
  const gravarPref = (k, v) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch { /* sem armazenamento */ } };
  let conversaContinua = lerPref('voz_continua', false);
  let falarRespostas = lerPref('voz_falar', true);

  // ───────────────────────── partículas: alvo de cada estado ─────────────────────────
  // A mesma conta existe em WGSL (WebGPU) e em JS (reserva em Canvas 2D).
  const WGSL_COMUM = /* wgsl */`
struct P { pos: vec2f, vel: vec2f, home: vec2f, seed: f32, bright: f32 };
struct U { time: f32, dt: f32, mode: f32, level: f32, mouse: vec2f, hover: f32, psize: f32, alpha: f32, p1: f32, p2: f32, p3: f32 };
fn hash(n: f32) -> f32 { return fract(sin(n) * 43758.5453); }
`;

  const WGSL_COMPUTE = WGSL_COMUM + /* wgsl */`
@group(0) @binding(0) var<storage, read_write> ps: array<P>;
@group(0) @binding(1) var<uniform> u: U;

fn alvo(p: P) -> vec2f {
  let t = u.time; let s = p.seed; let s2 = hash(s * 91.7 + 3.1); let a = s * 6.2831853;
  if (u.mode < 0.5) {
    let b = 0.0035 * sin(t * 1.3 + s * 40.0);
    return p.home * (1.0 + 0.012 * sin(t * 0.9)) + vec2f(b, -b);
  }
  if (u.mode < 1.5) {
    let R = 0.50 + u.level * 0.20 + (s2 - 0.5) * (0.05 + u.level * 0.22);
    let w = 1.0 + 0.10 * u.level * sin(a * 7.0 + t * 4.0);
    return vec2f(cos(a), sin(a)) * R * w;
  }
  if (u.mode < 2.5) {
    let r = 0.06 + pow(s2, 0.7) * 0.62;
    let arm = floor(hash(s * 13.0) * 3.0) * 2.0944;
    let ang = arm + r * 5.0 + t * (0.9 / (r + 0.25)) + (hash(s * 7.0) - 0.5) * 0.5;
    return vec2f(cos(ang), sin(ang)) * r;
  }
  let R = 0.42 + (s2 - 0.5) * 0.12 + u.level * 0.20 * sin(a * 9.0 + t * 9.0) + 0.04 * sin(a * 3.0 - t * 3.0);
  return vec2f(cos(a), sin(a)) * R;
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&ps)) { return; }
  var p = ps[i];
  var acc = (alvo(p) - p.pos) * 14.0 - p.vel * 5.5;
  let d = p.pos - u.mouse;
  let dist = length(d);
  if (u.hover > 0.01 && dist < 0.22) {
    let f = (0.22 - dist) / 0.22;
    acc += normalize(d + vec2f(0.00001, 0.0)) * f * f * 30.0 * u.hover;
    acc += vec2f(-d.y, d.x) * f * 18.0 * u.hover;
  }
  p.vel += acc * u.dt;
  p.pos += p.vel * u.dt;
  ps[i] = p;
}
`;

  const WGSL_RENDER = WGSL_COMUM + /* wgsl */`
@group(0) @binding(0) var<storage, read> ps: array<P>;
@group(0) @binding(1) var<uniform> u: U;
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) col: vec4f };

@vertex
fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var cs = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0), vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0));
  let p = ps[ii];
  let c = cs[vi];
  let spd = length(p.vel);
  let size = u.psize * (0.75 + p.bright * 0.6 + min(spd * 0.5, 0.9));
  var o: VO;
  o.pos = vec4f(p.pos + c * size, 0.0, 1.0);
  o.uv = c;
  var col = mix(vec3f(0.62, 0.45, 0.18), vec3f(0.95, 0.80, 0.43), p.bright);
  col = mix(col, vec3f(1.0, 0.95, 0.82), clamp(spd * 0.3 + u.hover * 0.12 + u.level * 0.12, 0.0, 0.5));
  let a = (0.30 + 0.55 * p.bright) * u.alpha;
  o.col = vec4f(col * a, a);
  return o;
}

@fragment
fn fs(i: VO) -> @location(0) vec4f {
  let r = dot(i.uv, i.uv);
  if (r > 1.0) { discard; }
  let f = 1.0 - r;
  return i.col * f * f;
}
`;

  const hash = (n) => { const x = Math.sin(n) * 43758.5453; return x - Math.floor(x); };
  function alvoJS(p, u, out) {
    const t = u.time, s = p.seed, s2 = hash(s * 91.7 + 3.1), a = s * 6.2831853;
    if (u.mode < 0.5) {
      const b = 0.0035 * Math.sin(t * 1.3 + s * 40), k = 1 + 0.012 * Math.sin(t * 0.9);
      out[0] = p.hx * k + b; out[1] = p.hy * k - b; return;
    }
    if (u.mode < 1.5) {
      const R = (0.50 + u.level * 0.20 + (s2 - 0.5) * (0.05 + u.level * 0.22)) * (1 + 0.10 * u.level * Math.sin(a * 7 + t * 4));
      out[0] = Math.cos(a) * R; out[1] = Math.sin(a) * R; return;
    }
    if (u.mode < 2.5) {
      const r = 0.06 + Math.pow(s2, 0.7) * 0.62;
      const ang = Math.floor(hash(s * 13) * 3) * 2.0944 + r * 5 + t * (0.9 / (r + 0.25)) + (hash(s * 7) - 0.5) * 0.5;
      out[0] = Math.cos(ang) * r; out[1] = Math.sin(ang) * r; return;
    }
    const R = 0.42 + (s2 - 0.5) * 0.12 + u.level * 0.20 * Math.sin(a * 9 + t * 9) + 0.04 * Math.sin(a * 3 - t * 3);
    out[0] = Math.cos(a) * R; out[1] = Math.sin(a) * R;
  }

  // ───────────────────────── a logo vira pontos ─────────────────────────
  /** Lê a logo e devolve pontos [x, y, brilho] no espaço -0.9..0.9 (brilho = relevo do dourado). */
  function pontosDaLogo() {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const L = 220;
        const c = document.createElement('canvas'); c.width = L; c.height = L;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0, L, L);
        let d;
        try { d = g.getImageData(0, 0, L, L).data; } catch { resolve(null); return; }
        const pts = [];
        for (let y = 0; y < L; y++) {
          for (let x = 0; x < L; x++) {
            const i = (y * L + x) * 4;
            const lum = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11);
            if (d[i + 3] > 110 && lum > 45) pts.push([(x / L) * 2 - 1, 1 - (y / L) * 2, Math.min(1, lum / 230)]);
          }
        }
        resolve(pts.length > 200 ? pts : null);
      };
      img.onerror = () => resolve(null);
      img.src = '/logo-sem-fundo.png';
    });
  }

  function montarParticulas(n, logo) {
    const dados = new Float32Array(n * 8);
    for (let i = 0; i < n; i++) {
      const seed = Math.random();
      let hx, hy, br;
      if (logo) {
        const p = logo[(Math.random() * logo.length) | 0];
        hx = (p[0] + (Math.random() - 0.5) / 110) * 0.86; hy = (p[1] + (Math.random() - 0.5) / 110) * 0.86; br = p[2];
      } else { // sem a imagem: um anel
        const a = seed * Math.PI * 2; hx = Math.cos(a) * 0.6; hy = Math.sin(a) * 0.6; br = 0.7;
      }
      const a0 = Math.random() * Math.PI * 2, r0 = 0.2 + Math.random() * 1.2;
      const o = i * 8;
      dados[o] = Math.cos(a0) * r0; dados[o + 1] = Math.sin(a0) * r0; // nasce espalhada e se junta
      dados[o + 2] = 0; dados[o + 3] = 0;
      dados[o + 4] = hx; dados[o + 5] = hy; dados[o + 6] = seed; dados[o + 7] = br;
    }
    return dados;
  }

  // ───────────────────────── motores de desenho ─────────────────────────
  async function motorWebGPU(canvas, logo) {
    if (!navigator.gpu) return null;
    const adapter = await navigator.gpu.requestAdapter().catch(() => null);
    if (!adapter) return null;
    const device = await adapter.requestDevice().catch(() => null);
    if (!device) return null;
    const ctx = canvas.getContext('webgpu');
    if (!ctx) return null;
    const formato = navigator.gpu.getPreferredCanvasFormat();
    ctx.configure({ device, format: formato, alphaMode: 'premultiplied' });

    const N = REDUZIR ? 9000 : 26000;
    const dados = montarParticulas(N, logo);
    const bufP = device.createBuffer({ size: dados.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(bufP, 0, dados);
    const bufU = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

    const modC = device.createShaderModule({ code: WGSL_COMPUTE });
    const modR = device.createShaderModule({ code: WGSL_RENDER });
    const pipeC = device.createComputePipeline({ layout: 'auto', compute: { module: modC, entryPoint: 'main' } });
    const pipeR = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: modR, entryPoint: 'vs' },
      fragment: {
        module: modR, entryPoint: 'fs',
        targets: [{ format: formato, blend: { color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' } } }],
      },
      primitive: { topology: 'triangle-list' },
    });
    const grupoC = device.createBindGroup({ layout: pipeC.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: bufP } }, { binding: 1, resource: { buffer: bufU } }] });
    const grupoR = device.createBindGroup({ layout: pipeR.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: bufP } }, { binding: 1, resource: { buffer: bufU } }] });
    const u = new Float32Array(12);
    let perdido = false;
    device.lost.then(() => { perdido = true; });

    return {
      tipo: 'WebGPU', n: N,
      quadro(s) {
        if (perdido) return false;
        u[0] = s.time; u[1] = s.dt; u[2] = s.mode; u[3] = s.level; u[4] = s.mx; u[5] = s.my; u[6] = s.hover;
        u[7] = (1.15 * s.dpr * 2) / canvas.width; u[8] = s.alpha;
        device.queue.writeBuffer(bufU, 0, u);
        const enc = device.createCommandEncoder();
        const pc = enc.beginComputePass();
        pc.setPipeline(pipeC); pc.setBindGroup(0, grupoC); pc.dispatchWorkgroups(Math.ceil(N / 64)); pc.end();
        const pr = enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', clearValue: { r: 0, g: 0, b: 0, a: 0 }, storeOp: 'store' }] });
        pr.setPipeline(pipeR); pr.setBindGroup(0, grupoR); pr.draw(6, N); pr.end();
        device.queue.submit([enc.finish()]);
        return true;
      },
      destruir() { try { bufP.destroy(); bufU.destroy(); device.destroy(); } catch { /* já foi */ } },
    };
  }

  function motorCanvas(canvas, logo) {
    const g = canvas.getContext('2d');
    const N = REDUZIR ? 1800 : 4200;
    const d = montarParticulas(N, logo);
    const ps = [];
    for (let i = 0; i < N; i++) { const o = i * 8; ps.push({ x: d[o], y: d[o + 1], vx: 0, vy: 0, hx: d[o + 4], hy: d[o + 5], seed: d[o + 6], br: d[o + 7] }); }
    const alvo = [0, 0];
    return {
      tipo: 'Canvas 2D', n: N,
      quadro(s) {
        const W = canvas.width, H = canvas.height, m = W / 2;
        g.clearRect(0, 0, W, H);
        g.globalCompositeOperation = 'lighter';
        const tam = Math.max(1, 1.5 * s.dpr);
        for (const p of ps) {
          alvoJS(p, s, alvo);
          let ax = (alvo[0] - p.x) * 14 - p.vx * 5.5, ay = (alvo[1] - p.y) * 14 - p.vy * 5.5;
          if (s.hover > 0.01) {
            const dx = p.x - s.mx, dy = p.y - s.my, dist = Math.hypot(dx, dy);
            if (dist < 0.22) {
              const f = (0.22 - dist) / 0.22, nx = dx / (dist || 1e-5), ny = dy / (dist || 1e-5);
              ax += nx * f * f * 30 * s.hover - dy * f * 18 * s.hover; ay += ny * f * f * 30 * s.hover + dx * f * 18 * s.hover;
            }
          }
          p.vx += ax * s.dt; p.vy += ay * s.dt; p.x += p.vx * s.dt; p.y += p.vy * s.dt;
          const spd = Math.hypot(p.vx, p.vy), luz = Math.min(0.5, spd * 0.3 + s.hover * 0.12 + s.level * 0.12);
          const r = 158 + 85 * p.br, gg = 115 + 89 * p.br, b = 46 + 64 * p.br;
          g.fillStyle = `rgba(${(r + (255 - r) * luz) | 0},${(gg + (242 - gg) * luz) | 0},${(b + (209 - b) * luz) | 0},${((0.3 + 0.55 * p.br) * Math.min(1, s.alpha * 1.6)).toFixed(3)})`;
          g.fillRect(m + p.x * m, m - p.y * m, tam, tam);
        }
        g.globalCompositeOperation = 'source-over';
        return true;
      },
      destruir() { /* nada a liberar */ },
    };
  }

  /** Laço da animação. Só roda com o painel aberto (economia de bateria). */
  function criarAnimacao(canvas) {
    const s = { time: 0, dt: 0.016, mode: 0, level: 0, mx: 9, my: 9, hover: 0, dpr: 1, alpha: 1 };
    // Brilho por estado: no anel e na galáxia as partículas se acumulam e estouram em branco.
    const BRILHO = [1, 0.42, 0.34, 0.42];
    let alvoHover = 0, raf = 0, ultimo = 0, eng = null, pronto = null;
    function medir() {
      const r = canvas.getBoundingClientRect();
      s.dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(r.width * s.dpr));
      if (canvas.width !== w) { canvas.width = w; canvas.height = w; }
    }
    canvas.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      s.mx = ((e.clientX - r.left) / r.width) * 2 - 1; s.my = 1 - ((e.clientY - r.top) / r.height) * 2; alvoHover = 1;
    });
    canvas.addEventListener('pointerleave', () => { alvoHover = 0; });
    function laco(t) {
      raf = requestAnimationFrame(laco);
      const dt = Math.min(1 / 30, ultimo ? (t - ultimo) / 1000 : 0.016); ultimo = t;
      s.dt = REDUZIR ? dt * 0.6 : dt; s.time += s.dt;
      s.hover += (alvoHover - s.hover) * Math.min(1, dt * 6);
      s.mode = MODO[estado];
      // nível: microfone de verdade ao ouvir; pulso das palavras ao falar
      let alvoNivel = 0;
      if (estado === 'ouvindo') alvoNivel = nivelMicrofone();
      else if (estado === 'falando') { pulsoFala *= 0.9; alvoNivel = 0.35 + 0.45 * pulsoFala + 0.12 * Math.sin(s.time * 13) * Math.sin(s.time * 5.3); }
      else if (estado === 'pensando') alvoNivel = 0.3;
      nivel += (alvoNivel - nivel) * Math.min(1, dt * 12);
      s.level = nivel;
      const tamCss = canvas.getBoundingClientRect().width || 500;
      const alvoAlpha = BRILHO[s.mode] * Math.min(1, Math.pow(tamCss / 480, 2));
      s.alpha += (alvoAlpha - s.alpha) * Math.min(1, dt * 5);
      if (raiz) raiz.style.setProperty('--voz-nivel', nivel.toFixed(3));
      medir();
      if (eng && !eng.quadro(s)) { eng.destruir(); eng = motorCanvas(canvas, null); }
    }
    return {
      async iniciar() {
        if (!pronto) {
          pronto = (async () => {
            const logo = await pontosDaLogo();
            medir();
            eng = await motorWebGPU(canvas, logo).catch(() => null);
            if (!eng) eng = motorCanvas(canvas, logo);
            canvas.dataset.motor = eng.tipo;
          })();
        }
        await pronto;
        if (!raf) { ultimo = 0; raf = requestAnimationFrame(laco); }
      },
      parar() { cancelAnimationFrame(raf); raf = 0; },
      get tipo() { return eng ? `${eng.tipo} · ${eng.n.toLocaleString('pt-BR')} partículas` : ''; },
    };
  }

  // ───────────────────────── microfone (só para medir o volume) ─────────────────────────
  async function ligarMicrofone() {
    if (audio || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const analisador = ctx.createAnalyser(); analisador.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analisador);
      audio = { ctx, analisador, stream, buf: new Uint8Array(analisador.fftSize) };
    } catch { audio = null; }
  }
  function desligarMicrofone() {
    if (!audio) return;
    audio.stream.getTracks().forEach((t) => t.stop());
    audio.ctx.close().catch(() => {});
    audio = null;
  }
  function nivelMicrofone() {
    if (!audio) return 0.25 + 0.1 * Math.sin(performance.now() / 300);
    audio.analisador.getByteTimeDomainData(audio.buf);
    let soma = 0;
    for (let i = 0; i < audio.buf.length; i++) { const v = (audio.buf[i] - 128) / 128; soma += v * v; }
    return Math.min(1, Math.sqrt(soma / audio.buf.length) * 5);
  }

  // ───────────────────────── voz: ouvir e falar ─────────────────────────
  // Voz feminina e humanizada (pedido da Jessica, 29/11/2026). Ordem de preferência:
  // vozes neurais femininas (Edge: Francisca/Thalita "Online (Natural)"), a voz do
  // Google (feminina, no Chrome) e, por último, a Maria do Windows. Voz masculina
  // nunca é escolhida sozinha. A pessoa pode trocar em "Voz" (fica salvo no navegador).
  const FEMININAS = /francisca|thalita|maria|let[ií]cia|luciana|vit[oó]ria|brenda|elza|giovanna|leila|manuela|yara|camila|fernanda|raquel|google/i;
  const MASCULINAS = /daniel|ant[oô]nio|donato|f[aá]bio|humberto|j[uú]lio|nicolau|val[eé]rio|mac[eé]rio|felipe|ricardo|eduardo/i;
  const ePtBr = (v) => /^pt(-|_)?BR/i.test(v.lang) || /portugu[eê]s.*brasil/i.test(v.name);
  function vozesFemininas() {
    if (!temVoz) return [];
    const nota = (v) => (/natural|online|neural/i.test(v.name) ? 10 : 0) + (/francisca/i.test(v.name) ? 3 : /thalita/i.test(v.name) ? 2 : 0)
      + (/google/i.test(v.name) ? 4 : 0) + (FEMININAS.test(v.name) ? 1 : 0);
    return speechSynthesis.getVoices().filter((v) => ePtBr(v) && !MASCULINAS.test(v.name)).sort((a, b) => nota(b) - nota(a));
  }
  let vozEscolhida = null;
  function escolherVoz() {
    const vs = vozesFemininas();
    let preferida = null;
    try { preferida = localStorage.getItem('voz_nome'); } catch { /* sem armazenamento */ }
    vozEscolhida = vs.find((v) => v.name === preferida) || vs[0] || null;
    preencherSeletorVoz(vs);
    return vozEscolhida;
  }
  function preencherSeletorVoz(vs) {
    const sel = raiz && raiz.querySelector('.voz-op-voz');
    if (!sel) return;
    sel.innerHTML = vs.length
      ? vs.map((v) => `<option value="${esc(v.name)}"${v === vozEscolhida ? ' selected' : ''}>${esc(v.name.replace(/^Microsoft\s+/i, '').replace(/\s*-\s*Portuguese \(Brazil\)/i, '').replace(/\s*\(Portuguese \(Brazil\)\)/i, ''))}</option>`).join('')
      : '<option value="">Voz do sistema</option>';
  }
  if (temVoz) { escolherVoz(); speechSynthesis.addEventListener?.('voiceschanged', escolherVoz); }

  /** Frases curtas faladas uma a uma: a pausa entre elas deixa a fala mais natural. */
  function emFrases(texto) {
    // Corta só em pontuação seguida de espaço: "1.234 reais" e "14h30" não se partem.
    return String(texto).replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).map((f) => f.trim()).filter(Boolean);
  }

  let falaAtual = 0;
  function calarVoz() { falaAtual++; if (temVoz) speechSynthesis.cancel(); }
  function falar(texto) {
    return new Promise((resolve) => {
      if (!temVoz || !falarRespostas || !texto) { resolve(); return; }
      speechSynthesis.cancel();
      const minha = ++falaAtual;
      const voz = vozEscolhida || escolherVoz();
      const natural = voz && /natural|online|neural|google/i.test(voz.name);
      const frases = emFrases(texto);
      let i = 0, acabou = false;
      const fim = () => { if (!acabou) { acabou = true; resolve(); } };
      const proxima = () => {
        if (minha !== falaAtual || i >= frases.length) { fim(); return; }
        const u = new SpeechSynthesisUtterance(frases[i++]);
        u.lang = 'pt-BR';
        if (voz) u.voice = voz;
        // Vozes neurais já têm entonação: velocidade normal. As antigas soam melhor um pouco mais rápidas e agudas.
        u.rate = natural ? 1.02 : 1.08;
        u.pitch = natural ? 1 : 1.08;
        u.onboundary = () => { pulsoFala = 1; };
        u.onstart = () => { pulsoFala = 1; };
        u.onend = () => setTimeout(proxima, 90);
        u.onerror = fim;
        speechSynthesis.speak(u);
      };
      proxima();
      // Alguns navegadores não disparam onend: garante a volta ao inativo.
      setTimeout(fim, Math.min(90000, 3000 + texto.length * 90));
    });
  }

  function mudarEstado(novo) {
    estado = novo;
    if (!raiz) return;
    raiz.dataset.estado = novo;
    raiz.querySelector('.voz-estado').textContent = ROTULO[novo];
    const mic = raiz.querySelector('.voz-mic');
    mic.setAttribute('aria-pressed', novo === 'ouvindo' ? 'true' : 'false');
    mic.setAttribute('aria-label', novo === 'ouvindo' ? 'Parar de ouvir' : novo === 'falando' ? 'Interromper a resposta' : 'Falar com o assistente');
  }

  async function ouvir() {
    if (!SR) {
      mostrarAviso('Este navegador não reconhece voz. Use o Chrome ou o Edge, ou digite a pergunta abaixo.');
      raiz.querySelector('.voz-input').focus();
      return;
    }
    calarVoz();
    ouvindoTexto = '';
    raiz.querySelector('.voz-ouvido').textContent = '';
    mudarEstado('ouvindo');
    ligarMicrofone();
    reconhecimento = new SR();
    reconhecimento.lang = 'pt-BR';
    reconhecimento.interimResults = true;
    reconhecimento.continuous = false;
    reconhecimento.maxAlternatives = 1;
    reconhecimento.onresult = (e) => {
      let final = '', parcial = '';
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) final += r[0].transcript; else parcial += r[0].transcript;
      }
      ouvindoTexto = (final || parcial).trim();
      raiz.querySelector('.voz-ouvido').textContent = ouvindoTexto;
    };
    reconhecimento.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') mostrarAviso('O microfone está bloqueado. Libere o microfone para este site no cadeado da barra de endereço.');
      else if (e.error === 'no-speech') mostrarAviso('Não ouvi nada. Toque de novo e fale.');
      else if (e.error === 'network') mostrarAviso('O reconhecimento de voz precisa de internet.');
    };
    reconhecimento.onend = () => {
      reconhecimento = null;
      desligarMicrofone();
      if (estado !== 'ouvindo') return;
      if (ouvindoTexto) perguntar(ouvindoTexto);
      else mudarEstado('inativo');
    };
    try { reconhecimento.start(); } catch { mudarEstado('inativo'); }
  }

  function pararDeOuvir() {
    if (reconhecimento) { try { reconhecimento.stop(); } catch { /* já parou */ } }
  }

  function tocarOrbe() {
    if (estado === 'ouvindo') pararDeOuvir();
    else if (estado === 'falando') { calarVoz(); mudarEstado('inativo'); }
    else if (estado === 'inativo') ouvir();
  }

  // ───────────────────────── pergunta ao CRM ─────────────────────────
  async function perguntar(texto) {
    texto = String(texto || '').trim();
    if (!texto) return;
    raiz.querySelector('.voz-ouvido').textContent = texto;
    mudarEstado('pensando');
    let r;
    try {
      r = await api('/api/voz/perguntar', { method: 'POST', body: JSON.stringify({ pergunta: texto, contexto }) });
    } catch (e) {
      // Sempre em português: mensagem técnica do navegador (em inglês) nunca vai para a tela.
      const msg = String(e?.message || '');
      const emPortugues = msg && /[ãçéêíóôõú]|^(Não|Muitas|Sessão|Acesso)/.test(msg) && !/JSON|fetch|network|Unexpected|token/i.test(msg);
      r = { fala: emPortugues ? msg : 'Não consegui consultar o CRM agora. Tente de novo em instantes.', detalhes: [], links: [], entendeu: 'nao' };
    }
    if (r.contexto) contexto = r.contexto;
    mostrarResposta(r);
    mudarEstado('falando');
    await falar(r.fala);
    if (estado !== 'falando') return; // interrompida
    mudarEstado('inativo');
    if (conversaContinua && aberto && r.entendeu !== 'nao') setTimeout(() => { if (aberto && estado === 'inativo') ouvir(); }, 350);
  }

  function mostrarAviso(t) {
    const el = raiz.querySelector('.voz-resposta');
    raiz.classList.add('voz-com-resposta');
    el.innerHTML = `<p class="voz-fala voz-fala-aviso">${esc(t)}</p>`;
  }

  function mostrarResposta(r) {
    const el = raiz.querySelector('.voz-resposta');
    raiz.classList.add('voz-com-resposta');
    const det = (r.detalhes || []).slice(0, 14);
    const origem = r.entendeu === 'ia' ? 'Entendido com ajuda da IA · dados do CRM' : r.entendeu === 'crm' ? 'Dados do CRM' : '';
    el.innerHTML = `
      <p class="voz-fala">${esc(r.fala || '')}</p>
      ${det.length ? `<ul class="voz-detalhes">${det.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}
      ${(r.links || []).length ? `<div class="voz-links">${r.links.map((l) => `<button type="button" class="voz-link" data-caso="${Number(l.id)}">Abrir ${esc(l.rotulo)}</button>`).join('')}</div>` : ''}
      ${origem ? `<p class="voz-origem">${esc(origem)}</p>` : ''}`;
    el.scrollTop = 0;
  }

  // ───────────────────────── tela ─────────────────────────
  const ICONE_MIC = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/></svg>';
  const ICONE_FECHAR = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  const ICONE_ENVIAR = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

  function montar() {
    raiz = document.createElement('div');
    raiz.className = 'voz-painel';
    raiz.setAttribute('role', 'dialog');
    raiz.setAttribute('aria-modal', 'true');
    raiz.setAttribute('aria-label', 'Assistente de voz do CRM');
    raiz.dataset.estado = 'inativo';
    raiz.hidden = true;
    raiz.innerHTML = `
      <div class="voz-topo">
        <div class="voz-marca"><span class="voz-titulo">Assistente</span><span class="voz-sub">Dra. Letícia Barros · Advocacia</span></div>
        <button type="button" class="voz-fechar" aria-label="Fechar o assistente (Esc)">${ICONE_FECHAR}</button>
      </div>
      <div class="voz-palco">
        <button type="button" class="voz-orbe" aria-label="Toque para falar">
          <canvas class="voz-canvas" aria-hidden="true"></canvas>
        </button>
        <p class="voz-estado" aria-live="polite">${ROTULO.inativo}</p>
        <p class="voz-ouvido" aria-live="polite"></p>
      </div>
      <div class="voz-resposta" aria-live="polite">
        <p class="voz-dica">Pergunte do seu jeito. Por exemplo:</p>
        <div class="voz-sugestoes">
          ${['O que eu tenho amanhã?', 'Quais prazos vencem esta semana?', 'Como está o caso da Maria?', 'Quantas intimações estão para confirmar?'].map((s) => `<button type="button" class="voz-sugestao">${esc(s)}</button>`).join('')}
        </div>
      </div>
      <form class="voz-form" autocomplete="off">
        <button type="button" class="voz-mic" aria-pressed="false" aria-label="Falar com o assistente">${ICONE_MIC}</button>
        <label class="sr-only" for="voz-input">Pergunta</label>
        <input id="voz-input" class="voz-input" type="text" maxlength="500" placeholder="Ou digite a pergunta…" enterkeyhint="send" />
        <button type="submit" class="voz-enviar" aria-label="Enviar pergunta">${ICONE_ENVIAR}</button>
      </form>
      <div class="voz-opcoes">
        <label><input type="checkbox" class="voz-op-falar" ${falarRespostas ? 'checked' : ''}/> Falar as respostas</label>
        <label><input type="checkbox" class="voz-op-continua" ${conversaContinua ? 'checked' : ''}/> Conversa contínua</label>
        <label class="voz-op-voz-rotulo">Voz <select class="voz-op-voz" aria-label="Voz do assistente"></select></label>
        <span class="voz-motor"></span>
      </div>`;
    document.body.appendChild(raiz);

    motor = criarAnimacao(raiz.querySelector('.voz-canvas'));
    raiz.querySelector('.voz-orbe').addEventListener('click', tocarOrbe);
    raiz.querySelector('.voz-mic').addEventListener('click', tocarOrbe);
    raiz.querySelector('.voz-fechar').addEventListener('click', fechar);
    raiz.querySelector('.voz-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = raiz.querySelector('.voz-input');
      const t = inp.value.trim();
      if (!t || estado === 'pensando') return;
      inp.value = '';
      if (estado === 'ouvindo') { mudarEstado('inativo'); pararDeOuvir(); }
      calarVoz();
      perguntar(t);
    });
    raiz.querySelector('.voz-resposta').addEventListener('click', (e) => {
      const sug = e.target.closest('.voz-sugestao');
      if (sug) { perguntar(sug.textContent); return; }
      const link = e.target.closest('.voz-link');
      if (link && typeof caseDetail === 'function') { fechar(); caseDetail(Number(link.dataset.caso)); }
    });
    raiz.querySelector('.voz-op-falar').addEventListener('change', (e) => { falarRespostas = e.target.checked; gravarPref('voz_falar', falarRespostas); if (!falarRespostas) calarVoz(); });
    raiz.querySelector('.voz-op-voz').addEventListener('change', (e) => {
      try { localStorage.setItem('voz_nome', e.target.value); } catch { /* sem armazenamento */ }
      escolherVoz();
      falar('Olá, doutora. Esta é a minha voz.');
    });
    escolherVoz();
    raiz.querySelector('.voz-op-continua').addEventListener('change', (e) => { conversaContinua = e.target.checked; gravarPref('voz_continua', conversaContinua); });
    raiz.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); fechar(); }
      if (e.key === 'Tab') { // mantém o foco dentro do painel
        const f = [...raiz.querySelectorAll('button, input')].filter((x) => !x.disabled && x.offsetParent !== null);
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    });
  }

  let focoAntes = null;
  async function abrir(ouvirJa) {
    if (!raiz) montar();
    if (aberto) return;
    aberto = true;
    focoAntes = document.activeElement;
    raiz.hidden = false;
    document.documentElement.classList.add('voz-aberta');
    requestAnimationFrame(() => raiz.classList.add('voz-visivel'));
    raiz.querySelector('.voz-orbe').focus();
    await motor.iniciar();
    raiz.querySelector('.voz-motor').textContent = motor.tipo;
    if (ouvirJa) ouvir();
  }

  function fechar() {
    if (!aberto) return;
    aberto = false;
    if (estado === 'ouvindo') { mudarEstado('inativo'); pararDeOuvir(); }
    calarVoz();
    desligarMicrofone();
    mudarEstado('inativo');
    raiz.classList.remove('voz-visivel');
    document.documentElement.classList.remove('voz-aberta');
    setTimeout(() => { if (!aberto) { raiz.hidden = true; motor.parar(); } }, 260);
    if (focoAntes && focoAntes.focus) focoAntes.focus();
  }

  // ───────────────────────── botão flutuante ─────────────────────────
  function podeUsar() {
    try { return typeof USER !== 'undefined' && USER && EQUIPE.includes(USER.role); } catch { return false; }
  }

  function atualizarBotao() {
    const app = document.getElementById('app-view');
    const visivel = !!app && !app.classList.contains('hidden') && podeUsar();
    if (visivel && !botao) {
      botao = document.createElement('button');
      botao.type = 'button';
      botao.className = 'voz-botao';
      botao.title = 'Assistente de voz (Alt+V)';
      botao.setAttribute('aria-label', 'Abrir o assistente de voz (Alt+V)');
      botao.innerHTML = '<img src="/logo-sem-fundo.png" alt="" width="34" height="34" decoding="async" />';
      botao.addEventListener('click', () => abrir(false));
      document.body.appendChild(botao);
    }
    if (botao) botao.hidden = !visivel;
    if (!visivel && aberto) fechar();
  }

  document.addEventListener('keydown', (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'v' || e.key === 'V') && podeUsar()) {
      const app = document.getElementById('app-view');
      if (!app || app.classList.contains('hidden')) return;
      e.preventDefault();
      if (aberto) tocarOrbe(); else abrir(true);
    }
  });

  function iniciar() {
    atualizarBotao();
    const app = document.getElementById('app-view');
    if (app) new MutationObserver(atualizarBotao).observe(app, { attributes: true, attributeFilter: ['class'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();

  window.assistenteVoz = { abrir, fechar };
})();
