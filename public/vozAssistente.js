// ── Assistente de voz do CRM (29/11/2026) ───────────────────────────────────
// Pergunta falada → resposta falada, com os dados do próprio CRM.
//  • Ouvir e falar: recursos nativos do navegador (SpeechRecognition e
//    speechSynthesis), sem custo e sem mandar áudio para fora.
//  • Entender: o servidor interpreta a pergunta sozinho (src/services/assistenteVoz.ts);
//    a IA só entra como reserva quando ele não entende.
//  • Animação: micropartículas em WebGPU (simulação em compute shader), com três
//    estilos à escolha (Sinapse, Tear, Enxame) e uma cor para cada reação;
//    sem WebGPU, a mesma física roda em Canvas 2D com menos partículas.
//    Estados: inativo (formam a logo da Dra., em dourado), ouvindo (anel ciano que
//    pulsa com o microfone), pensando (galáxia violeta), falando (onda âmbar/coral)
//    e mouse em cima (brilho holográfico; as partículas fogem e giram no cursor).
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

  // ───────────────────────── partículas: três estilos fluidos ─────────────────────────
  // Pedido da Jessica (29/11/2026): "as micropartículas estão engessadas, quero coisas
  // fluidas, estilo sinapse, tear e enxame, para eu escolher". Em todos os estilos:
  //  • nada fica preso num ponto: cada partícula desliza entre dois pontos vizinhos
  //    da logo e é levada por um campo de correnteza (curl noise) que muda com o tempo;
  //  • a força que puxa para o desenho varia de partícula para partícula (movimento orgânico).
  // A física da poeira dourada roda na placa de vídeo (WebGPU) ou em JS (Canvas 2D).
  // A rede da Sinapse e os fios do Tear são desenhados por cima, numa segunda camada 2D.
  const ESTILOS = {
    sinapse: { nome: 'Sinapse', k: 5.0, damp: 2.6, flowIdle: 0.025, flow: 0.35, orbit: 0.15, streak: 0.5, poeira: 0.55 },
    tear: { nome: 'Tear', k: 5.0, damp: 2.6, flowIdle: 0.02, flow: 0.30, orbit: 0.25, streak: 1.0, poeira: 0.42 },
    enxame: { nome: 'Enxame', k: 4.0, damp: 2.0, flowIdle: 0.05, flow: 0.90, orbit: 0.60, streak: 3.0, poeira: 1.0 },
  };
  // Cor de cada reação (pedido da Jessica: "futurista, surreal [...] mudanças de cores a cada reação").
  // A = cor de base, B = cor de brilho (0..1), irid = quanto do brilho holográfico corre pela forma.
  const PALETAS = [
    { A: [0.62, 0.45, 0.18], B: [0.96, 0.81, 0.44], irid: 0.10 }, // inativo: dourado da logo
    { A: [0.05, 0.62, 0.95], B: [0.55, 0.98, 1.00], irid: 0.30 }, // ouvindo: ciano elétrico
    { A: [0.42, 0.18, 0.92], B: [1.00, 0.38, 0.86], irid: 0.45 }, // consultando: violeta → magenta
    { A: [1.00, 0.55, 0.20], B: [1.00, 0.42, 0.55], irid: 0.25 }, // respondendo: âmbar → coral
  ];
  const HOVER = { A: [0.70, 0.62, 0.95], B: [0.70, 1.00, 0.95], irid: 0.75 }; // holográfico
  const rgba = (c, a) => `rgba(${(c[0] * 255) | 0},${(c[1] * 255) | 0},${(c[2] * 255) | 0},${a.toFixed(3)})`;
  const clarear = (c, f) => c.map((v) => v + (1 - v) * f);
  const lerEstilo = () => { try { const v = localStorage.getItem('voz_estilo'); return ESTILOS[v] ? v : 'sinapse'; } catch { return 'sinapse'; } };

  // Correnteza: derivadas analíticas de um potencial ψ; curl = (∂ψ/∂y, −∂ψ/∂x). Igual em WGSL e JS.
  const WGSL_COMUM = /* wgsl */`
struct P { pos: vec2f, vel: vec2f, home: vec2f, home2: vec2f, seed: f32, bright: f32 };
struct U { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f };
fn hash(n: f32) -> f32 { return fract(sin(n) * 43758.5453); }
fn curl(p: vec2f, t: f32) -> vec2f {
  let a1 = 1.7 * p.x + 0.6 * t; let b1 = 1.3 * p.y - 0.4 * t;
  let a2 = 3.1 * p.y + 2.3 * p.x + 0.9 * t; let a3 = 4.3 * p.x - 3.7 * p.y - 1.1 * t;
  let dx = 1.7 * cos(a1) * cos(b1) + 1.15 * cos(a2) + 1.505 * cos(a3);
  let dy = -1.3 * sin(a1) * sin(b1) + 1.55 * cos(a2) - 1.295 * cos(a3);
  return vec2f(dy, -dx) * 0.33;
}
`;

  const WGSL_COMPUTE = WGSL_COMUM + /* wgsl */`
@group(0) @binding(0) var<storage, read_write> ps: array<P>;
@group(0) @binding(1) var<uniform> u: U;

fn alvo(p: P, t: f32, mode: f32, level: f32, orbit: f32) -> vec2f {
  let s = p.seed; let s2 = hash(s * 91.7 + 3.1); let a = s * 6.2831853;
  if (mode < 0.5) {
    let m = 0.5 + 0.5 * sin(t * (0.35 + 0.5 * hash(s * 3.3)) + s * 50.0);
    return mix(p.home, p.home2, m) * (1.0 + 0.01 * sin(t * 0.9));
  }
  var q: vec2f;
  if (mode < 1.5) {
    let R = 0.50 + level * 0.20 + (s2 - 0.5) * (0.07 + level * 0.22);
    q = vec2f(cos(a), sin(a)) * R * (1.0 + 0.10 * level * sin(a * 7.0 + t * 4.0));
  } else if (mode < 2.5) {
    let r = 0.06 + pow(s2, 0.7) * 0.62;
    let ang = floor(hash(s * 13.0) * 3.0) * 2.0944 + r * 5.0 + t * (0.9 / (r + 0.25)) + (hash(s * 7.0) - 0.5) * 0.5;
    q = vec2f(cos(ang), sin(ang)) * r;
  } else {
    let R = 0.42 + (s2 - 0.5) * 0.12 + level * 0.20 * sin(a * 9.0 + t * 9.0) + 0.04 * sin(a * 3.0 - t * 3.0);
    q = vec2f(cos(a), sin(a)) * R;
  }
  let g = t * orbit * (0.6 + 0.8 * hash(s * 5.1));
  return vec2f(q.x * cos(g) - q.y * sin(g), q.x * sin(g) + q.y * cos(g));
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&ps)) { return; }
  var p = ps[i];
  let t = u.a.x; let dt = u.a.y; let mode = u.a.z; let level = u.a.w;
  let mouse = u.b.xy; let hover = u.b.z;
  let k = u.c.y * (0.6 + 0.8 * hash(p.seed * 17.0)); let damp = u.c.z;
  let flow = select(u.d.z, u.c.w, mode > 0.5) * (1.0 + level * 1.5);
  var acc = (alvo(p, t, mode, level, u.d.x) - p.pos) * k - p.vel * damp + curl(p.pos * 1.4, t * 0.5) * flow * 4.0;
  let d = p.pos - mouse;
  let dist = length(d);
  if (hover > 0.01 && dist < 0.24) {
    let f = (0.24 - dist) / 0.24;
    acc += normalize(d + vec2f(0.00001, 0.0)) * f * f * 26.0 * hover;
    acc += vec2f(-d.y, d.x) * f * 22.0 * hover;
  }
  p.vel += acc * dt;
  p.pos += p.vel * dt;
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
  let size = u.b.w * (0.75 + p.bright * 0.6);
  // Rastro: o grão se alonga na direção do movimento (Enxame alonga mais).
  let dir = select(vec2f(1.0, 0.0), p.vel / max(spd, 0.0001), spd > 0.0001);
  let nor = vec2f(-dir.y, dir.x);
  let comp = size * (1.0 + min(spd * u.d.y * 2.2, 7.0));
  var o: VO;
  o.pos = vec4f(p.pos + dir * c.x * comp + nor * c.y * size, 0.0, 1.0);
  o.uv = c;
  // Cor da reação (paleta do estado, vinda do JS) + brilho holográfico que corre pela forma.
  var col = mix(u.e.rgb, u.f.rgb, clamp(p.bright * 0.75 + spd * 0.35, 0.0, 1.0));
  let fase = p.seed * 0.6 + u.a.x * 0.08 + length(p.pos) * 1.6;
  let irid = 0.55 + 0.45 * cos(6.2831853 * (vec3f(0.0, 0.33, 0.67) + fase));
  col = mix(col, irid, u.f.w * 0.45);
  let perto = clamp(1.0 - length(p.pos - u.b.xy) / 0.35, 0.0, 1.0) * u.b.z;
  col = mix(col, irid * vec3f(0.85, 0.95, 1.0), perto * 0.7);
  col = mix(col, vec3f(1.0, 0.97, 0.92), clamp(spd * 0.25 + u.a.w * 0.10, 0.0, 0.45));
  let a = (0.30 + 0.55 * p.bright) * u.c.x / (1.0 + min(spd * u.d.y * 1.2, 3.0));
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
  function curlJS(x, y, t, out) {
    const a1 = 1.7 * x + 0.6 * t, b1 = 1.3 * y - 0.4 * t, a2 = 3.1 * y + 2.3 * x + 0.9 * t, a3 = 4.3 * x - 3.7 * y - 1.1 * t;
    const dx = 1.7 * Math.cos(a1) * Math.cos(b1) + 1.15 * Math.cos(a2) + 1.505 * Math.cos(a3);
    const dy = -1.3 * Math.sin(a1) * Math.sin(b1) + 1.55 * Math.cos(a2) - 1.295 * Math.cos(a3);
    out[0] = dy * 0.33; out[1] = -dx * 0.33;
  }
  /** Alvo de uma partícula (mesma conta do WGSL). p: {hx, hy, h2x, h2y, seed}. */
  function alvoJS(p, s, est, out) {
    const t = s.time, sd = p.seed, s2 = hash(sd * 91.7 + 3.1), a = sd * 6.2831853;
    if (s.mode < 0.5) {
      const m = 0.5 + 0.5 * Math.sin(t * (0.35 + 0.5 * hash(sd * 3.3)) + sd * 50), k = 1 + 0.01 * Math.sin(t * 0.9);
      out[0] = (p.hx + (p.h2x - p.hx) * m) * k; out[1] = (p.hy + (p.h2y - p.hy) * m) * k; return;
    }
    let qx, qy;
    if (s.mode < 1.5) {
      const R = (0.50 + s.level * 0.20 + (s2 - 0.5) * (0.07 + s.level * 0.22)) * (1 + 0.10 * s.level * Math.sin(a * 7 + t * 4));
      qx = Math.cos(a) * R; qy = Math.sin(a) * R;
    } else if (s.mode < 2.5) {
      const r = 0.06 + Math.pow(s2, 0.7) * 0.62;
      const ang = Math.floor(hash(sd * 13) * 3) * 2.0944 + r * 5 + t * (0.9 / (r + 0.25)) + (hash(sd * 7) - 0.5) * 0.5;
      qx = Math.cos(ang) * r; qy = Math.sin(ang) * r;
    } else {
      const R = 0.42 + (s2 - 0.5) * 0.12 + s.level * 0.20 * Math.sin(a * 9 + t * 9) + 0.04 * Math.sin(a * 3 - t * 3);
      qx = Math.cos(a) * R; qy = Math.sin(a) * R;
    }
    const g = t * est.orbit * (0.6 + 0.8 * hash(sd * 5.1)), c = Math.cos(g), sn = Math.sin(g);
    out[0] = qx * c - qy * sn; out[1] = qx * sn + qy * c;
  }
  /** Um passo da física para uma partícula em JS (Canvas 2D e camada de rede/fios). */
  const tmpA = [0, 0], tmpC = [0, 0];
  function passoJS(p, s, est, kMul = 1, flowMul = 1) {
    alvoJS(p, s, est, tmpA);
    curlJS(p.x * 1.4, p.y * 1.4, s.time * 0.5, tmpC);
    const k = est.k * (0.6 + 0.8 * hash(p.seed * 17)) * kMul;
    const flow = (s.mode > 0.5 ? est.flow : est.flowIdle) * (1 + s.level * 1.5) * 4 * flowMul;
    let ax = (tmpA[0] - p.x) * k - p.vx * est.damp + tmpC[0] * flow;
    let ay = (tmpA[1] - p.y) * k - p.vy * est.damp + tmpC[1] * flow;
    if (s.hover > 0.01) {
      const dx = p.x - s.mx, dy = p.y - s.my, dist = Math.hypot(dx, dy);
      if (dist < 0.24) {
        const f = (0.24 - dist) / 0.24, nx = dx / (dist || 1e-5), ny = dy / (dist || 1e-5);
        ax += nx * f * f * 26 * s.hover - dy * f * 22 * s.hover; ay += ny * f * f * 26 * s.hover + dx * f * 22 * s.hover;
      }
    }
    p.vx += ax * s.dt; p.vy += ay * s.dt; p.x += p.vx * s.dt; p.y += p.vy * s.dt;
  }

  // ───────────────────────── a logo vira pontos ─────────────────────────
  /** Lê a logo e devolve pontos [x, y, brilho] no espaço -0.86..0.86 (brilho = relevo do dourado). */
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
            if (d[i + 3] > 110 && lum > 45) pts.push([((x / L) * 2 - 1) * 0.86, (1 - (y / L) * 2) * 0.86, Math.min(1, lum / 230)]);
          }
        }
        resolve(pts.length > 200 ? pts : null);
      };
      img.onerror = () => resolve(null);
      img.src = '/logo-sem-fundo.png';
    });
  }

  /** Sem a imagem, um anel faz as vezes da logo. */
  function logoOuAnel(logo) {
    if (logo) return logo;
    const pts = [];
    for (let i = 0; i < 2000; i++) { const a = (i / 2000) * Math.PI * 2; pts.push([Math.cos(a) * 0.6, Math.sin(a) * 0.6, 0.7]); }
    return pts;
  }

  /** Vizinhança da logo em grade: acha um ponto perto de outro sem varrer tudo. */
  function gradeDaLogo(pts) {
    const N = 24, celulas = new Map();
    const chave = (x, y) => `${Math.floor((x + 1) * N / 2)}|${Math.floor((y + 1) * N / 2)}`;
    for (const p of pts) { const k = chave(p[0], p[1]); if (!celulas.has(k)) celulas.set(k, []); celulas.get(k).push(p); }
    return {
      /** Ponto da logo a até ~r de (x, y), sorteado. */
      perto(x, y, r) {
        const cx = Math.floor((x + 1) * N / 2), cy = Math.floor((y + 1) * N / 2), raio = Math.max(1, Math.ceil(r * N / 2));
        for (let tent = 0; tent < 6; tent++) {
          const k = `${cx + Math.round((Math.random() * 2 - 1) * raio)}|${cy + Math.round((Math.random() * 2 - 1) * raio)}`;
          const l = celulas.get(k);
          if (l && l.length) return l[(Math.random() * l.length) | 0];
        }
        return pts[(Math.random() * pts.length) | 0];
      },
      qualquer() { return pts[(Math.random() * pts.length) | 0]; },
    };
  }

  /** Dados da poeira: pos, vel, home, home2 (ponto vizinho na logo), seed, brilho = 10 floats. */
  function montarParticulas(n, pts, grade) {
    const dados = new Float32Array(n * 10);
    for (let i = 0; i < n; i++) {
      const p = pts[(Math.random() * pts.length) | 0];
      const q = grade.perto(p[0], p[1], 0.07);
      const j = () => (Math.random() - 0.5) / 120;
      const a0 = Math.random() * Math.PI * 2, r0 = 0.2 + Math.random() * 1.2;
      const o = i * 10;
      dados[o] = Math.cos(a0) * r0; dados[o + 1] = Math.sin(a0) * r0; // nasce espalhada e se junta
      dados[o + 4] = p[0] + j(); dados[o + 5] = p[1] + j();
      dados[o + 6] = q[0] + j(); dados[o + 7] = q[1] + j();
      dados[o + 8] = Math.random(); dados[o + 9] = (p[2] + q[2]) / 2;
    }
    return dados;
  }

  // ───────────────────────── poeira dourada: WebGPU ou Canvas 2D ─────────────────────────
  async function motorWebGPU(canvas, pts, grade) {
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
    const dados = montarParticulas(N, pts, grade);
    const bufP = device.createBuffer({ size: dados.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(bufP, 0, dados);
    const bufU = device.createBuffer({ size: 96, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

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
    const u = new Float32Array(24);
    let perdido = false;
    device.lost.then(() => { perdido = true; });

    return {
      tipo: 'WebGPU', n: N,
      quadro(s, est) {
        if (perdido) return false;
        u.set([s.time, s.dt, s.mode, s.level, s.mx, s.my, s.hover, (1.15 * s.dpr * 2) / canvas.width,
          s.alpha * est.poeira, est.k, est.damp, est.flow, est.orbit, est.streak, est.flowIdle, 0,
          s.cA[0], s.cA[1], s.cA[2], 0, s.cB[0], s.cB[1], s.cB[2], s.irid]);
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

  function motorCanvas(canvas, pts, grade) {
    const g = canvas.getContext('2d');
    const N = REDUZIR ? 1800 : 4200;
    const d = montarParticulas(N, pts, grade);
    const ps = [];
    for (let i = 0; i < N; i++) { const o = i * 10; ps.push({ x: d[o], y: d[o + 1], vx: 0, vy: 0, hx: d[o + 4], hy: d[o + 5], h2x: d[o + 6], h2y: d[o + 7], seed: d[o + 8], br: d[o + 9] }); }
    return {
      tipo: 'Canvas 2D', n: N,
      quadro(s, est) {
        const W = canvas.width, m = W / 2;
        g.clearRect(0, 0, W, W);
        g.globalCompositeOperation = 'lighter';
        const tam = Math.max(1, 1.5 * s.dpr);
        g.lineWidth = tam; g.lineCap = 'round';
        for (const p of ps) {
          passoJS(p, s, est);
          const spd = Math.hypot(p.vx, p.vy), luz = Math.min(0.45, spd * 0.25 + s.level * 0.10);
          const mx = Math.min(1, p.br * 0.75 + spd * 0.35);
          const r = 255 * (s.cA[0] + (s.cB[0] - s.cA[0]) * mx), gg = 255 * (s.cA[1] + (s.cB[1] - s.cA[1]) * mx), b = 255 * (s.cA[2] + (s.cB[2] - s.cA[2]) * mx);
          const a = (0.3 + 0.55 * p.br) * Math.min(1, s.alpha * 1.6) * est.poeira / (1 + Math.min(spd * est.streak * 1.2, 3));
          const cor = `rgba(${(r + (255 - r) * luz) | 0},${(gg + (242 - gg) * luz) | 0},${(b + (209 - b) * luz) | 0},${a.toFixed(3)})`;
          const X = m + p.x * m, Y = m - p.y * m, L = Math.min(spd * est.streak * 2.2, 7) * tam;
          if (L > tam) { // rastro
            g.strokeStyle = cor; g.beginPath(); g.moveTo(X - (p.vx / spd) * L, Y + (p.vy / spd) * L); g.lineTo(X, Y); g.stroke();
          } else { g.fillStyle = cor; g.fillRect(X, Y, tam, tam); }
        }
        g.globalCompositeOperation = 'source-over';
        return true;
      },
      destruir() { /* nada a liberar */ },
    };
  }

  // ───────────────────────── camada de cima: rede (Sinapse) e fios (Tear) ─────────────────────────
  function criarRede(pts, grade) {
    const NN = REDUZIR ? 90 : 170;
    const nos = [];
    for (let i = 0; i < NN; i++) {
      const p = grade.qualquer(), q = grade.perto(p[0], p[1], 0.12);
      nos.push({ x: p[0], y: p[1], vx: 0, vy: 0, hx: p[0], hy: p[1], h2x: q[0], h2y: q[1], seed: Math.random(), luz: 0 });
    }
    const pulsos = [];
    let acumulado = 0;
    const vizinhos = (i, R) => { const out = []; const a = nos[i]; for (let j = 0; j < NN; j++) { if (j !== i && Math.hypot(nos[j].x - a.x, nos[j].y - a.y) < R) out.push(j); } return out; };
    return function desenhar(g, s, est, m) {
      const R = s.mode < 0.5 ? 0.17 : 0.2 + s.level * 0.12;
      for (const n of nos) { passoJS(n, s, est, 0.8, s.mode < 0.5 ? 1 : 1.3); n.luz *= 0.92; }
      // fios entre neurônios próximos
      g.lineWidth = Math.max(0.6, 0.7 * s.dpr);
      for (let i = 0; i < NN; i++) {
        const a = nos[i];
        for (let j = i + 1; j < NN; j++) {
          const b = nos[j], d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < R) {
            const f = 1 - d / R, al = f * f * 0.45 * s.alpha2 + (a.luz + b.luz) * 0.25 * f;
            g.strokeStyle = rgba(s.cB, al);
            g.beginPath(); g.moveTo(m + a.x * m, m - a.y * m); g.lineTo(m + b.x * m, m - b.y * m); g.stroke();
          }
        }
        // o cursor vira um neurônio: liga quem está perto
        if (s.hover > 0.05) {
          const d = Math.hypot(a.x - s.mx, a.y - s.my);
          if (d < 0.3) {
            g.strokeStyle = rgba(clarear(s.cB, 0.3), (1 - d / 0.3) * 0.6 * s.hover);
            g.beginPath(); g.moveTo(m + a.x * m, m - a.y * m); g.lineTo(m + s.mx * m, m - s.my * m); g.stroke();
          }
        }
      }
      // impulsos correndo pelos fios: mais rápidos e frequentes quando há voz
      acumulado += s.dt * (2.5 + s.level * 26 + s.hover * 6);
      while (acumulado > 1 && pulsos.length < 60) {
        acumulado -= 1;
        const i = (Math.random() * NN) | 0, viz = vizinhos(i, R);
        if (viz.length) pulsos.push({ a: i, b: viz[(Math.random() * viz.length) | 0], t: 0, saltos: 0 });
      }
      if (acumulado > 1) acumulado = 1;
      for (let k = pulsos.length - 1; k >= 0; k--) {
        const p = pulsos[k];
        p.t += s.dt * (1.6 + s.level * 2.5);
        const a = nos[p.a], b = nos[p.b];
        if (p.t >= 1) {
          b.luz = Math.min(1.5, b.luz + 0.8);
          const viz = p.saltos < 4 && Math.random() < 0.65 ? vizinhos(p.b, R).filter((j) => j !== p.a) : [];
          if (viz.length) { p.a = p.b; p.b = viz[(Math.random() * viz.length) | 0]; p.t = 0; p.saltos += 1; } else pulsos.splice(k, 1);
          continue;
        }
        const x = m + (a.x + (b.x - a.x) * p.t) * m, y = m - (a.y + (b.y - a.y) * p.t) * m;
        const rr = 2.2 * s.dpr;
        const gr = g.createRadialGradient(x, y, 0, x, y, rr * 3);
        gr.addColorStop(0, rgba(clarear(s.cB, 0.75), 0.95)); gr.addColorStop(1, rgba(s.cB, 0));
        g.fillStyle = gr; g.beginPath(); g.arc(x, y, rr * 3, 0, Math.PI * 2); g.fill();
      }
      // corpos dos neurônios
      for (const n of nos) {
        const x = m + n.x * m, y = m - n.y * m, r = (1.3 + n.luz * 1.8) * s.dpr;
        g.fillStyle = rgba(clarear(s.cB, 0.2 + n.luz * 0.3), Math.min(1, 0.55 * s.alpha2 + n.luz * 0.5));
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
    };
  }

  function criarTear(pts, grade) {
    const T = REDUZIR ? 40 : 80, L = 26;
    const fios = [];
    for (let i = 0; i < T; i++) {
      const p = grade.qualquer();
      const cab = { x: p[0], y: p[1], vx: 0, vy: 0, alvo: grade.perto(p[0], p[1], 0.12), seed: Math.random() };
      fios.push({ cab, rastro: Array.from({ length: L }, () => ({ x: p[0], y: p[1] })) });
    }
    const tmp = [0, 0], cur = [0, 0];
    return function desenhar(g, s, est, m) {
      g.lineCap = 'round'; g.lineJoin = 'round';
      for (const f of fios) {
        const c = f.cab;
        if (s.mode < 0.5) {
          // parado: a cabeça do fio pula de ponto em ponto da logo, tecendo os traços
          if (Math.hypot(c.alvo[0] - c.x, c.alvo[1] - c.y) < 0.03) c.alvo = grade.perto(c.x, c.y, 0.1);
          tmp[0] = c.alvo[0]; tmp[1] = c.alvo[1];
        } else {
          alvoJS({ hx: 0, hy: 0, h2x: 0, h2y: 0, seed: c.seed }, s, est, tmp);
          // trama: cada fio ondula de lado, mais forte com a voz
          const w = Math.sin(s.time * 3 + c.seed * 20) * 0.05 * (1 + s.level * 1.5), r = Math.hypot(tmp[0], tmp[1]) || 1;
          tmp[0] += (-tmp[1] / r) * w; tmp[1] += (tmp[0] / r) * w;
        }
        curlJS(c.x * 1.4, c.y * 1.4, s.time * 0.5, cur);
        const k = s.mode < 0.5 ? 9 : 6;
        let ax = (tmp[0] - c.x) * k - c.vx * 3.4 + cur[0] * (0.5 + s.level), ay = (tmp[1] - c.y) * k - c.vy * 3.4 + cur[1] * (0.5 + s.level);
        if (s.hover > 0.01) {
          const dx = c.x - s.mx, dy = c.y - s.my, dist = Math.hypot(dx, dy);
          if (dist < 0.26) { const q = (0.26 - dist) / 0.26; ax += (dx / (dist || 1e-5)) * q * 20 * s.hover - dy * q * 16 * s.hover; ay += (dy / (dist || 1e-5)) * q * 20 * s.hover + dx * q * 16 * s.hover; }
        }
        c.vx += ax * s.dt; c.vy += ay * s.dt; c.x += c.vx * s.dt; c.y += c.vy * s.dt;
        // o corpo segue a cabeça como uma linha solta
        const r = f.rastro;
        r[0].x = c.x; r[0].y = c.y;
        for (let i = 1; i < L; i++) { r[i].x += (r[i - 1].x - r[i].x) * 0.38; r[i].y += (r[i - 1].y - r[i].y) * 0.38; }
        const cab = r[0], cauda = r[L - 1];
        const gr = g.createLinearGradient(m + cab.x * m, m - cab.y * m, m + cauda.x * m, m - cauda.y * m);
        gr.addColorStop(0, rgba(clarear(s.cB, 0.35), Math.min(1, 1.1 * s.alpha2)));
        gr.addColorStop(1, rgba(s.cA, 0));
        g.strokeStyle = gr; g.lineWidth = Math.max(1, 1.6 * s.dpr);
        g.beginPath(); g.moveTo(m + r[0].x * m, m - r[0].y * m);
        for (let i = 1; i < L - 1; i++) {
          const mx = (r[i].x + r[i + 1].x) / 2, my = (r[i].y + r[i + 1].y) / 2;
          g.quadraticCurveTo(m + r[i].x * m, m - r[i].y * m, m + mx * m, m - my * m);
        }
        g.stroke();
      }
    };
  }

  /** Laço da animação. Só roda com o painel aberto (economia de bateria). */
  function criarAnimacao(canvas, camada) {
    const s = { time: 0, dt: 0.016, mode: 0, level: 0, mx: 9, my: 9, hover: 0, dpr: 1, alpha: 1, alpha2: 1, cA: [...PALETAS[0].A], cB: [...PALETAS[0].B], irid: PALETAS[0].irid };
    // Brilho por estado: no anel e na galáxia as partículas se acumulam e estouram em branco.
    const BRILHO = [1, 0.42, 0.34, 0.42];
    let estilo = lerEstilo();
    let alvoHover = 0, raf = 0, ultimo = 0, eng = null, pronto = null, pts = null, grade = null;
    let rede = null, tear = null;
    const g2 = camada.getContext('2d');
    function medir() {
      const r = canvas.getBoundingClientRect();
      s.dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(r.width * s.dpr));
      if (canvas.width !== w) { canvas.width = w; canvas.height = w; }
      if (camada.width !== w) { camada.width = w; camada.height = w; }
    }
    const alvoDoPonteiro = canvas.parentElement || canvas;
    alvoDoPonteiro.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      s.mx = ((e.clientX - r.left) / r.width) * 2 - 1; s.my = 1 - ((e.clientY - r.top) / r.height) * 2; alvoHover = 1;
    });
    alvoDoPonteiro.addEventListener('pointerleave', () => { alvoHover = 0; });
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
      const tamFator = Math.min(1, Math.pow(tamCss / 480, 2));
      s.alpha += (BRILHO[s.mode] * tamFator - s.alpha) * Math.min(1, dt * 5);
      s.alpha2 += ((s.mode === 0 ? 1 : 0.8) * Math.min(1, tamFator * 1.4) - s.alpha2) * Math.min(1, dt * 5);
      // cores: vão até a paleta da reação atual (e ao holográfico com o mouse em cima), sem salto
      const pal = PALETAS[s.mode], hv = s.mode === 0 ? s.hover * 0.85 : s.hover * 0.35, kc = Math.min(1, dt * 3.2);
      for (let i = 0; i < 3; i++) {
        s.cA[i] += (pal.A[i] + (HOVER.A[i] - pal.A[i]) * hv - s.cA[i]) * kc;
        s.cB[i] += (pal.B[i] + (HOVER.B[i] - pal.B[i]) * hv - s.cB[i]) * kc;
      }
      s.irid += (pal.irid + (HOVER.irid - pal.irid) * hv - s.irid) * kc;
      if (raiz) {
        raiz.style.setProperty('--voz-nivel', nivel.toFixed(3));
        raiz.style.setProperty('--voz-cor', `${(s.cB[0] * 255) | 0}, ${(s.cB[1] * 255) | 0}, ${(s.cB[2] * 255) | 0}`);
      }
      medir();
      const est = ESTILOS[estilo];
      if (eng && !eng.quadro(s, est)) { eng.destruir(); eng = motorCanvas(canvas, pts, grade); }
      const m = camada.width / 2;
      g2.clearRect(0, 0, camada.width, camada.height);
      if (estilo === 'sinapse') { g2.globalCompositeOperation = 'lighter'; (rede || (rede = criarRede(pts, grade)))(g2, s, est, m); }
      else if (estilo === 'tear') { g2.globalCompositeOperation = 'lighter'; (tear || (tear = criarTear(pts, grade)))(g2, s, est, m); }
      g2.globalCompositeOperation = 'source-over';
    }
    return {
      async iniciar() {
        if (!pronto) {
          pronto = (async () => {
            pts = logoOuAnel(await pontosDaLogo());
            grade = gradeDaLogo(pts);
            medir();
            eng = await motorWebGPU(canvas, pts, grade).catch(() => null);
            if (!eng) eng = motorCanvas(canvas, pts, grade);
            canvas.dataset.motor = eng.tipo;
          })();
        }
        await pronto;
        if (!raf) { ultimo = 0; raf = requestAnimationFrame(laco); }
      },
      parar() { cancelAnimationFrame(raf); raf = 0; },
      get estilo() { return estilo; },
      set estilo(v) { if (ESTILOS[v]) { estilo = v; try { localStorage.setItem('voz_estilo', v); } catch { /* sem armazenamento */ } } },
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
          <canvas class="voz-canvas voz-canvas-rede" aria-hidden="true"></canvas>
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
        <div class="voz-estilos" role="radiogroup" aria-label="Movimento das partículas">
          <span class="voz-estilos-rotulo">Movimento</span>
          ${Object.entries(ESTILOS).map(([k, e]) => `<button type="button" role="radio" class="voz-estilo" data-estilo="${k}" aria-checked="${k === lerEstilo()}">${e.nome}</button>`).join('')}
        </div>
        <label class="voz-op-voz-rotulo">Voz <select class="voz-op-voz" aria-label="Voz do assistente"></select></label>
        <span class="voz-motor"></span>
      </div>`;
    document.body.appendChild(raiz);

    motor = criarAnimacao(raiz.querySelector('.voz-canvas'), raiz.querySelector('.voz-canvas-rede'));
    raiz.querySelector('.voz-estilos').addEventListener('click', (e) => {
      const b = e.target.closest('.voz-estilo');
      if (!b) return;
      motor.estilo = b.dataset.estilo;
      raiz.querySelectorAll('.voz-estilo').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    });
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
