// ── Assistente de voz do CRM (29/11/2026) ───────────────────────────────────
// Pergunta falada → resposta falada, com os dados do próprio CRM.
//  • Ouvir e falar: recursos nativos do navegador (SpeechRecognition e
//    speechSynthesis), sem custo e sem mandar áudio para fora.
//  • Entender: o servidor interpreta a pergunta sozinho (src/services/assistenteVoz.ts);
//    a IA só entra como reserva quando ele não entende.
//  • Animação: o orbe da ElevenLabs UI (MIT), em WebGL2: esfera líquida com curvas que
//    se movem com a voz e uma cor para cada reação (dourado parado, com a logo da Dra. no
//    centro; holográfico com o mouse; ciano ouvindo; violeta consultando; âmbar respondendo),
//    e partículas desconstruídas que se desprendem do orbe e reagem a cada estado.
//  • Palavra de ativação "Ravena" (Vosk, no navegador) com o painel aberto.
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
  let historico = []; // últimas trocas { pergunta, fala }, para a IA entender "e os prazos dela?"
  let reconhecimento = null, ouvindoTexto = '';
  let audio = null; // { ctx, analisador, stream, buf }
  let nivel = 0, pulsoFala = 0;
  const lerPref = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v === '1'; } catch { return d; } };
  const gravarPref = (k, v) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch { /* sem armazenamento */ } };
  let conversaContinua = lerPref('voz_continua', false);
  let falarRespostas = lerPref('voz_falar', true);

  // ───────────────────────── orbe (adaptado do Orb da ElevenLabs UI) ─────────────────────────
  // Pedido da Jessica (29/11/2026): "algo que já existe [...] Orbe da ElevenLabs [...] movimento,
  // curvas ao falar [...] mudanças de cores a cada reação". O shader abaixo é o do componente
  // Orb de https://github.com/elevenlabs/ui (apps/www/registry/elevenlabs-ui/ui/orb.tsx),
  // levado de React/three.js para WebGL2 puro. Mudanças nossas: textura de ruído gerada aqui
  // (sem baixar de fora), borda suave, cores por reação e volume real do microfone e da fala.
  //
  // MIT License — Copyright (c) 2025 Eleven Labs Inc.
  // Permission is hereby granted, free of charge, to any person obtaining a copy of this software
  // and associated documentation files (the "Software"), to deal in the Software without
  // restriction, including without limitation the rights to use, copy, modify, merge, publish,
  // distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
  // Software is furnished to do so, subject to the following conditions: The above copyright
  // notice and this permission notice shall be included in all copies or substantial portions of
  // the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
  // IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A
  // PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
  // LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
  // OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
  // DEALINGS IN THE SOFTWARE.

  // Cor de cada reação: [cor escura, cor clara] da rampa do orbe (0..1).
  const PALETAS = [
    [[0.36, 0.25, 0.09], [0.93, 0.76, 0.40]], // inativo: dourado da logo
    [[0.02, 0.36, 0.78], [0.45, 0.93, 1.00]], // ouvindo: ciano elétrico
    [[0.33, 0.12, 0.80], [0.98, 0.45, 0.86]], // consultando: violeta → magenta
    [[0.85, 0.30, 0.10], [1.00, 0.70, 0.45]], // respondendo: âmbar → coral
  ];
  const HOVER = [[0.30, 0.22, 0.75], [0.55, 0.98, 0.92]]; // holográfico

  const ORBE_VERT = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const ORBE_FRAG = `#version 300 es
precision highp float;
uniform float uTime;
uniform float uAnimation;
uniform float uInverted;
uniform float uOffsets[7];
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform float uInputVolume;
uniform float uOutputVolume;
uniform float uOpacity;
uniform sampler2D uPerlinTexture;
in vec2 vUv;
out vec4 outColor;

const float PI = 3.14159265358979323846;

bool drawOval(vec2 polarUv, vec2 polarCenter, float a, float b, bool reverseGradient, float softness, out vec4 color) {
  vec2 p = polarUv - polarCenter;
  float oval = (p.x * p.x) / (a * a) + (p.y * p.y) / (b * b);
  float edge = smoothstep(1.0, 1.0 - softness, oval);
  if (edge > 0.0) {
    float gradient = reverseGradient ? (1.0 - (p.x / a + 1.0) / 2.0) : ((p.x / a + 1.0) / 2.0);
    gradient = mix(0.5, gradient, 0.1);
    color = vec4(vec3(gradient), 0.85 * edge);
    return true;
  }
  return false;
}

vec3 colorRamp(float grayscale, vec3 color1, vec3 color2, vec3 color3, vec3 color4) {
  if (grayscale < 0.33) return mix(color1, color2, grayscale * 3.0);
  else if (grayscale < 0.66) return mix(color2, color3, (grayscale - 0.33) * 3.0);
  return mix(color3, color4, (grayscale - 0.66) * 3.0);
}

vec2 hash2(vec2 p) {
  return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
}

float noise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float n = mix(
    mix(dot(hash2(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0)), dot(hash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0)), u.x),
    mix(dot(hash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)), dot(hash2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0)), u.x),
    u.y);
  return 0.5 + 0.5 * n;
}

float sharpRing(vec3 decomposed, float time) {
  float noise = mix(noise2D(vec2(decomposed.x, time) * 5.0), noise2D(vec2(decomposed.y, time) * 5.0), decomposed.z);
  noise = (noise - 0.5) * 2.5;
  return 1.0 + noise * 0.3 * 1.5;
}

float smoothRing(vec3 decomposed, float time) {
  float noise = mix(noise2D(vec2(decomposed.x, time) * 6.0), noise2D(vec2(decomposed.y, time) * 6.0), decomposed.z);
  noise = (noise - 0.5) * 5.0;
  return 0.9 + noise * 0.2;
}

float flow(vec3 decomposed, float time) {
  return mix(texture(uPerlinTexture, vec2(time, decomposed.x / 2.0)).r, texture(uPerlinTexture, vec2(time, decomposed.y / 2.0)).r, decomposed.z);
}

void main() {
  // Sem limite (pedido da Jessica): o orbe ocupa ~80% da área e se desfaz no fundo, sem borda.
  vec2 uv = (vUv * 2.0 - 1.0) * 1.25;
  float radius = length(uv);
  float theta = atan(uv.y, uv.x);
  if (theta < 0.0) theta += 2.0 * PI;
  vec3 decomposed = vec3(theta / (2.0 * PI), mod(theta / (2.0 * PI) + 0.5, 1.0) + 1.0, abs(theta / PI - 1.0));

  float noise = flow(decomposed, radius * 0.03 - uAnimation * 0.2) - 0.5;
  theta += noise * mix(0.08, 0.25, uOutputVolume);

  vec4 color = vec4(1.0, 1.0, 1.0, 1.0);
  float originalCenters[7] = float[7](0.0, 0.5 * PI, 1.0 * PI, 1.5 * PI, 2.0 * PI, 2.5 * PI, 3.0 * PI);
  float centers[7];
  for (int i = 0; i < 7; i++) centers[i] = originalCenters[i] + 0.5 * sin(uTime / 20.0 + uOffsets[i]);

  float a, b;
  vec4 ovalColor;
  for (int i = 0; i < 7; i++) {
    float n = texture(uPerlinTexture, vec2(mod(centers[i] + uTime * 0.05, 1.0), 0.5)).r;
    a = 0.5 + n * 0.3;
    b = n * mix(3.5, 2.5, uInputVolume);
    bool reverseGradient = (i % 2 == 1);
    float distTheta = min(abs(theta - centers[i]), min(abs(theta + 2.0 * PI - centers[i]), abs(theta - 2.0 * PI - centers[i])));
    if (drawOval(vec2(distTheta, radius), vec2(0.0, 0.0), a, b, reverseGradient, 0.6, ovalColor)) {
      color.rgb = mix(color.rgb, ovalColor.rgb, ovalColor.a);
      color.a = max(color.a, ovalColor.a);
    }
  }

  float ringRadius1 = sharpRing(decomposed, uTime * 0.1);
  float ringRadius2 = smoothRing(decomposed, uTime * 0.1);
  float inputRadius1 = radius + uInputVolume * 0.2;
  float inputRadius2 = radius + uInputVolume * 0.15;
  float opacity1 = mix(0.2, 0.6, uInputVolume);
  float opacity2 = mix(0.15, 0.45, uInputVolume);
  float ringAlpha1 = (inputRadius2 >= ringRadius1) ? opacity1 : 0.0;
  float ringAlpha2 = smoothstep(ringRadius2 - 0.05, ringRadius2 + 0.05, inputRadius1) * opacity2;
  float totalRingAlpha = max(ringAlpha1, ringAlpha2);
  color.rgb = 1.0 - (1.0 - color.rgb) * (1.0 - vec3(1.0) * totalRingAlpha);

  float luminance = mix(color.r, 1.0 - color.r, uInverted);
  color.rgb = colorRamp(luminance, vec3(0.0), uColor1, uColor2, vec3(1.0));

  // Nosso ajuste para o painel escuro: o fundo preto do orbe some e as curvas de luz flutuam
  // sobre o halo (fica sem contorno: só a luz).
  float brilho = max(color.r, max(color.g, color.b));
  color.a *= mix(1.0, smoothstep(0.03, 0.55, brilho), uInverted);
  // sem borda: some aos poucos do meio para fora
  color.a *= uOpacity * (1.0 - smoothstep(0.7, 1.22, radius));
  outColor = vec4(color.rgb * color.a, color.a);
}`;

  /** Textura de ruído suave que se repete (no lugar da imagem perlin-noise.png do original). */
  function texturaDeRuido(N = 256) {
    const dados = new Uint8Array(N * N * 4);
    const grade = (p) => { const g = new Float32Array(p * p); for (let i = 0; i < g.length; i++) g[i] = Math.random(); return g; };
    const oitavas = [[4, 0.5], [8, 0.25], [16, 0.15], [32, 0.1]].map(([p, w]) => ({ p, w, g: grade(p) }));
    const suave = (t) => t * t * (3 - 2 * t);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        let v = 0;
        for (const o of oitavas) {
          const fx = (x / N) * o.p, fy = (y / N) * o.p, ix = Math.floor(fx), iy = Math.floor(fy);
          const tx = suave(fx - ix), ty = suave(fy - iy);
          const at = (i, j) => o.g[((j % o.p) * o.p) + (i % o.p)];
          const a = at(ix, iy), b = at(ix + 1, iy), c = at(ix, iy + 1), d = at(ix + 1, iy + 1);
          v += o.w * ((a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * ty);
        }
        const k = (y * N + x) * 4, c = Math.max(0, Math.min(255, Math.round(v * 255)));
        dados[k] = c; dados[k + 1] = c; dados[k + 2] = c; dados[k + 3] = 255;
      }
    }
    return { dados, N };
  }

  function motorOrbe(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true });
    if (!gl) return null;
    const compilar = (tipo, fonte) => {
      const sh = gl.createShader(tipo); gl.shaderSource(sh, fonte); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || 'shader');
      return sh;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compilar(gl.VERTEX_SHADER, ORBE_VERT));
    gl.attachShader(prog, compilar(gl.FRAGMENT_SHADER, ORBE_FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'programa');
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    const { dados, N } = texturaDeRuido();
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, dados);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const U = {};
    for (const n of ['uTime', 'uAnimation', 'uInverted', 'uOffsets', 'uColor1', 'uColor2', 'uInputVolume', 'uOutputVolume', 'uOpacity', 'uPerlinTexture']) U[n] = gl.getUniformLocation(prog, n);
    gl.uniform1fv(U.uOffsets, new Float32Array(Array.from({ length: 7 }, () => Math.random() * Math.PI * 2)));
    gl.uniform1i(U.uPerlinTexture, 0);
    gl.uniform1f(U.uInverted, 1); // modo escuro do original (o painel é escuro)
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    let perdido = false;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); perdido = true; });
    return {
      tipo: 'WebGL',
      quadro(s) {
        if (perdido) return false;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(U.uTime, s.time);
        gl.uniform1f(U.uAnimation, s.animacao);
        gl.uniform1f(U.uInputVolume, s.entrada);
        gl.uniform1f(U.uOutputVolume, s.saida);
        gl.uniform1f(U.uOpacity, s.opacidade);
        gl.uniform3fv(U.uColor1, s.c1);
        gl.uniform3fv(U.uColor2, s.c2);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        return true;
      },
      destruir() { try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* já foi */ } },
    };
  }

  // ───────────────────────── partículas desconstruídas em volta do orbe ─────────────────────────
  // A Jessica (29/11/2026): "eu gosto de partículas desconstruídas". O orbe é a estrutura; as
  // partículas se desprendem dele e se desfazem no espaço, com um comportamento por reação:
  //  • parado: poeira dourada soltando-se devagar da borda;
  //  • ouvindo: puxadas de fora para dentro (o orbe "absorve" a voz), no ritmo do microfone;
  //  • consultando: orbitam em espiral;
  //  • respondendo: explodem para fora a cada palavra;
  //  • mouse: fogem do cursor.
  // Desenhadas numa camada do tamanho do palco, somem antes da beira: nenhum limite aparece.
  function criarPoeira(canvas) {
    const g = canvas.getContext('2d');
    const MAX = REDUZIR ? 450 : 1500;
    const ps = [];
    let acumulado = 0, mx = -1e4, my = -1e4, mouseAtivo = 0;
    const palco = canvas.parentElement;
    palco.addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; mouseAtivo = 1; });
    palco.addEventListener('pointerleave', () => { mouseAtivo = 0; });
    // correnteza suave (curl de um potencial analítico): as partículas nunca andam em linha reta
    const curl = (x, y, t) => {
      const a1 = 1.7 * x + 0.6 * t, b1 = 1.3 * y - 0.4 * t, a2 = 3.1 * y + 2.3 * x + 0.9 * t;
      const dx = 1.7 * Math.cos(a1) * Math.cos(b1) + 1.15 * Math.cos(a2);
      const dy = -1.3 * Math.sin(a1) * Math.sin(b1) + 1.55 * Math.cos(a2);
      return [dy, -dx];
    };
    const rnd = (a, b) => a + Math.random() * (b - a);

    function nascer(modo, cx, cy, R, nivel) {
      const a = Math.random() * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const p = { x: 0, y: 0, vx: 0, vy: 0, vida: 0, max: rnd(2.5, 5.5), tam: rnd(0.5, 1.9), mix: Math.random(), modo };
      if (modo === 'ouvindo') {
        const r = R * rnd(1.9, 2.9), v = rnd(50, 110) * (0.6 + nivel);
        p.x = cx + c * r; p.y = cy + s * r; p.vx = -c * v + -s * v * 0.25; p.vy = -s * v + c * v * 0.25; p.max = rnd(1.4, 2.6);
      } else if (modo === 'pensando') {
        const r = R * rnd(1.05, 1.7), v = rnd(40, 90);
        p.x = cx + c * r; p.y = cy + s * r; p.vx = -s * v; p.vy = c * v; p.max = rnd(2, 4);
      } else if (modo === 'falando') {
        const r = R * rnd(0.8, 1.0), v = rnd(70, 190) * (0.4 + nivel);
        p.x = cx + c * r; p.y = cy + s * r; p.vx = c * v; p.vy = s * v; p.max = rnd(1.2, 2.8); p.tam = rnd(0.6, 2.4);
      } else {
        const r = R * rnd(0.82, 1.04), v = rnd(8, 28);
        p.x = cx + c * r; p.y = cy + s * r; p.vx = c * v - s * v * 0.6; p.vy = s * v + c * v * 0.6;
      }
      ps.push(p);
    }

    return function quadro(est) {
      // est: { dt, time, modo, nivel, c1, c2, dpr, centro: [x, y] em px css, raio em px css }
      const dpr = est.dpr;
      const r = canvas.getBoundingClientRect();
      const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, r.width, r.height);
      const [cx, cy] = est.centro, R = est.raio, dt = est.dt, nivel = est.nivel;
      // quantas nascem por segundo em cada reação (a voz aumenta)
      const taxa = { inativo: 45, ouvindo: 90 + nivel * 260, pensando: 110, falando: 60 + nivel * 420 }[est.modo] || 40;
      acumulado += taxa * dt;
      while (acumulado >= 1) { acumulado -= 1; if (ps.length < MAX) nascer(est.modo, cx, cy, R, nivel); }
      const borda = Math.min(r.width, r.height) * 0.12;
      g.globalCompositeOperation = 'lighter';
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        p.vida += dt;
        const dx = p.x - cx, dy = p.y - cy, dist = Math.hypot(dx, dy) || 1;
        if (p.vida > p.max || (p.modo === 'ouvindo' && dist < R * 0.85)) { ps.splice(i, 1); continue; }
        const [fx, fy] = curl(p.x / 140, p.y / 140, est.time * 0.6);
        const forca = p.modo === 'falando' ? 40 : p.modo === 'ouvindo' ? 12 : 28;
        p.vx += fx * forca * dt; p.vy += fy * forca * dt;
        if (p.modo === 'pensando') { p.vx += (-dx / dist) * 30 * dt; p.vy += (-dy / dist) * 30 * dt; } // mantém a órbita
        if (p.modo === 'ouvindo') { p.vx += (-dx / dist) * 60 * (0.5 + nivel) * dt; p.vy += (-dy / dist) * 60 * (0.5 + nivel) * dt; }
        if (mouseAtivo) {
          const ex = p.x - mx, ey = p.y - my, d2 = Math.hypot(ex, ey);
          if (d2 < 90) { const f = (90 - d2) / 90; p.vx += (ex / (d2 || 1)) * f * 420 * dt; p.vy += (ey / (d2 || 1)) * f * 420 * dt; }
        }
        const atrito = Math.pow(p.modo === 'falando' ? 0.55 : 0.75, dt);
        p.vx *= atrito; p.vy *= atrito;
        p.x += p.vx * dt; p.y += p.vy * dt;
        // brilho: acende rápido, apaga devagar; some perto da beira (sem limite visível)
        const f = p.vida / p.max;
        let alfa = Math.min(1, f * 6) * Math.pow(1 - f, 1.4);
        const dBorda = Math.min(p.x, p.y, r.width - p.x, r.height - p.y);
        alfa *= Math.max(0, Math.min(1, dBorda / borda));
        if (alfa <= 0.01) continue;
        const m = p.mix, cor = [0, 1, 2].map((k) => Math.round(255 * Math.min(1, est.c1[k] + (est.c2[k] - est.c1[k]) * m + (1 - f) * 0.15)));
        const vel = Math.hypot(p.vx, p.vy);
        g.globalAlpha = alfa * 0.9;
        if (vel > 60) { // fragmento rápido: um traço curto na direção do movimento
          g.strokeStyle = `rgb(${cor[0]},${cor[1]},${cor[2]})`;
          g.lineWidth = p.tam * 0.9; g.lineCap = 'round';
          const k = Math.min(0.06, 9 / vel);
          g.beginPath(); g.moveTo(p.x - p.vx * k, p.y - p.vy * k); g.lineTo(p.x, p.y); g.stroke();
        } else {
          g.fillStyle = `rgb(${cor[0]},${cor[1]},${cor[2]})`;
          g.beginPath(); g.arc(p.x, p.y, p.tam, 0, Math.PI * 2); g.fill();
        }
      }
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    };
  }

  /** Laço da animação. Só roda com o painel aberto (economia de bateria). */
  function criarAnimacao(canvas) {
    // time e animacao seguem o original: time anda a 0,5×; animacao acelera com a fala.
    const s = { time: 0, animacao: 0.1, velocidade: 0.1, entrada: 0, saida: 0.3, opacidade: 0, hover: 0, c1: [...PALETAS[0][0]], c2: [...PALETAS[0][1]] };
    let alvoHover = 0, raf = 0, ultimo = 0, eng = null, pronto = null;
    const orbe = canvas.parentElement || canvas;
    const camadaPoeira = raiz && raiz.querySelector('.voz-poeira');
    const poeira = camadaPoeira ? criarPoeira(camadaPoeira) : null;
    orbe.addEventListener('pointerenter', () => { alvoHover = 1; });
    orbe.addEventListener('pointerleave', () => { alvoHover = 0; });
    function medir() {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(r.width * dpr));
      if (canvas.width !== w) { canvas.width = w; canvas.height = w; }
    }
    const lim = (n) => Math.min(1, Math.max(0, n));
    function laco(tm) {
      raf = requestAnimationFrame(laco);
      const dt = Math.min(1 / 20, ultimo ? (tm - ultimo) / 1000 : 0.016); ultimo = tm;
      const passo = REDUZIR ? dt * 0.5 : dt;
      s.time += passo * 0.5;
      if (s.opacidade < 1) s.opacidade = Math.min(1, s.opacidade + dt * 2);
      s.hover += (alvoHover - s.hover) * Math.min(1, dt * 5);
      // volume de entrada (microfone) e de saída (fala), como no modo automático do original,
      // somados ao volume real: o orbe responde à voz de verdade.
      const t = s.time * 2;
      let alvoIn = 0, alvoOut = 0.3 + s.hover * 0.25;
      if (estado === 'ouvindo') {
        const mic = nivelMicrofone();
        alvoIn = lim(0.35 + mic * 0.9 + Math.sin(t * 3.2) * 0.12); alvoOut = 0.45;
      } else if (estado === 'falando') {
        pulsoFala *= 0.9;
        alvoIn = lim(0.65 + Math.sin(t * 4.8) * 0.22);
        alvoOut = lim(0.6 + pulsoFala * 0.35 + Math.sin(t * 3.6) * 0.18);
      } else if (estado === 'pensando') {
        alvoIn = lim(0.38 + 0.07 * Math.sin(t * 0.7) + 0.05 * Math.sin(t * 2.1) * Math.sin(t * 0.37 + 1.2));
        alvoOut = lim(0.48 + 0.12 * Math.sin(t * 1.05 + 0.6));
      }
      s.entrada += (alvoIn - s.entrada) * 0.2;
      s.saida += (alvoOut - s.saida) * 0.2;
      const alvoVel = 0.1 + (1 - Math.pow(s.saida - 1, 2)) * 0.9;
      s.velocidade += (alvoVel - s.velocidade) * 0.12;
      s.animacao += passo * s.velocidade;
      nivel = Math.max(s.entrada, s.saida * 0.6);
      // cores: vão até a paleta da reação (e ao holográfico com o mouse em cima), sem salto
      const pal = PALETAS[MODO[estado]], hv = estado === 'inativo' ? s.hover * 0.8 : s.hover * 0.3;
      for (let i = 0; i < 3; i++) {
        s.c1[i] += (pal[0][i] + (HOVER[0][i] - pal[0][i]) * hv - s.c1[i]) * 0.08;
        s.c2[i] += (pal[1][i] + (HOVER[1][i] - pal[1][i]) * hv - s.c2[i]) * 0.08;
      }
      if (raiz) {
        raiz.style.setProperty('--voz-nivel', nivel.toFixed(3));
        raiz.style.setProperty('--voz-cor', `${(s.c2[0] * 255) | 0}, ${(s.c2[1] * 255) | 0}, ${(s.c2[2] * 255) | 0}`);
        raiz.style.setProperty('--voz-cor2', `${(s.c1[0] * 255) | 0}, ${(s.c1[1] * 255) | 0}, ${(s.c1[2] * 255) | 0}`);
      }
      medir();
      if (eng && !eng.quadro(s)) { eng.destruir(); eng = null; canvas.classList.add('voz-sem-webgl'); }
      if (poeira) {
        const rp = camadaPoeira.getBoundingClientRect(), ro = canvas.getBoundingClientRect();
        poeira({ dt: passo, time: s.time, modo: estado, nivel, c1: s.c1, c2: s.c2, dpr: Math.min(window.devicePixelRatio || 1, 2),
          centro: [ro.left - rp.left + ro.width / 2, ro.top - rp.top + ro.height / 2], raio: ro.width * 0.4 });
      }
    }
    return {
      async iniciar() {
        if (!pronto) {
          pronto = (async () => {
            medir();
            try { eng = motorOrbe(canvas); } catch (e) { console.warn('[voz] orbe sem WebGL:', e?.message || e); eng = null; }
            if (!eng) canvas.classList.add('voz-sem-webgl');
          })();
        }
        await pronto;
        if (!raf) { ultimo = 0; raf = requestAnimationFrame(laco); }
      },
      parar() { cancelAnimationFrame(raf); raf = 0; },
      get tipo() { return eng ? 'Orbe em WebGL' : 'Orbe simplificado'; },
    };
  }

  // ───────────────────────── microfone (só para medir o volume) ─────────────────────────
  async function ligarMicrofone() {
    if (audio || !navigator.mediaDevices?.getUserMedia) return;
    try {
      // Sem ganho automático: ele aumentava o som da TV nas pausas. Com ele desligado, a voz perto do
      // microfone fica bem mais forte que o som de longe (29/11: "ela está ouvindo a televisão").
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false, channelCount: 1 } });
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const analisador = ctx.createAnalyser(); analisador.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analisador);
      audio = { ctx, analisador, stream, buf: new Uint8Array(analisador.fftSize) };
    } catch { audio = null; }
  }
  function desligarMicrofone(forcar = false) {
    if (!audio) return;
    if (!forcar && ativ && aberto) return; // a espera pela palavra "Ravena" usa o microfone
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

  // Como ouvir (29/11/2026): o reconhecimento do próprio navegador só é confiável no Chrome e
  // no Edge. No Firefox ele abria o microfone e nunca devolvia o texto (a Jessica falava e
  // nada chegava ao servidor). Nos outros navegadores a tela grava a fala, para sozinha no
  // silêncio e o servidor transcreve (Whisper da Groq, o mesmo que já transcreve os áudios recebidos pelo CRM).
  const UA = navigator.userAgent || '';
  let usarNativo = !!SR && /Chrome|Edg\//.test(UA) && !/Firefox|FxiOS|OPR\//.test(UA);
  let gravacao = null; // { rec, partes, falou, inicio, ultimaVoz, timer }

  // ───────────────────────── detector de voz humana (Silero VAD, WebAssembly) ─────────────────────────
  // Pedido da Jessica (29/11/2026): "ela tem que pegar a minha voz em primeiro plano, está ouvindo a
  // televisão" e "procure no GitHub algum projeto estilo Jarvis para usarmos". Usa o ricky0123/vad
  // (licença ISC, https://github.com/ricky0123/vad), que roda o modelo Silero VAD (MIT) em WebAssembly
  // pelo onnxruntime-web (MIT). Ele reconhece VOZ HUMANA, não só volume: começa quando você fala e
  // termina quando você para. Para a voz da TV (de longe), exigimos alta certeza do modelo e um volume
  // bem acima do fundo. Carregado da CDN só quando o painel abre; se falhar, fica o detector por volume.
  const VAD_CDN = 'https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.31/dist/';
  const ORT_CDN = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
  let vadEstado = 'nao_carregado'; // nao_carregado | carregando | pronto | falhou
  let vadInst = null, vadPromessa = null, vadSessao = null;

  function carregarScript(src) {
    return new Promise((ok, erro) => {
      const s = document.createElement('script');
      s.src = src; s.async = true; s.crossOrigin = 'anonymous';
      s.onload = () => ok(); s.onerror = () => erro(new Error('script'));
      document.head.appendChild(s);
    });
  }

  async function obterVad() {
    if (vadEstado === 'falhou') return null;
    if (vadInst) return vadInst;
    if (!vadPromessa) {
      vadEstado = 'carregando';
      vadPromessa = (async () => {
        if (!window.ort) await carregarScript(ORT_CDN + 'ort.wasm.min.js');
        if (!window.vad) await carregarScript(VAD_CDN + 'bundle.min.js');
        const inst = await window.vad.MicVAD.new({
          model: 'v5',
          baseAssetPath: VAD_CDN,
          onnxWASMBasePath: ORT_CDN,
          startOnLoad: false,
          // usa o mesmo microfone da animação (sem ganho automático), sem desligar entre perguntas
          getStream: async () => { await ligarMicrofone(); if (!audio) throw new Error('microfone'); return audio.stream; },
          pauseStream: async () => {},
          resumeStream: async (st) => st,
          positiveSpeechThreshold: 0.72, // exige certeza de que é voz (a TV de longe fica abaixo)
          negativeSpeechThreshold: 0.5,
          redemptionMs: 650, // pausa curta no meio da frase não corta
          preSpeechPadMs: 250,
          minSpeechMs: 350,
          onSpeechStart: () => { if (vadSessao) vadSessao.falando(); },
          onSpeechEnd: (aud) => { if (vadSessao) vadSessao.terminou(aud); },
          onVADMisfire: () => { if (vadSessao) vadSessao.engano(); },
        });
        vadInst = inst; vadEstado = 'pronto';
        return inst;
      })().catch((e) => { console.warn('[voz] detector de voz indisponível, usando o volume:', e?.message || e); vadEstado = 'falhou'; vadInst = null; return null; });
    }
    return vadPromessa;
  }

  /** Volume médio (RMS) de um trecho de áudio. */
  const rmsDe = (a) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * a[i]; return Math.sqrt(s / Math.max(1, a.length)); };

  /** Ouve com o detector de voz. Devolve false se ele não estiver disponível (aí usa outro modo). */
  async function ouvirComVad() {
    mudarEstado('ouvindo');
    raiz.querySelector('.voz-ouvido').textContent = vadEstado === 'pronto' ? 'Pode falar…' : 'Preparando o ouvido…';
    const inst = await obterVad();
    if (!inst) { mudarEstado('inativo'); return false; }
    if (estado !== 'ouvindo') return true; // fechou ou cancelou enquanto carregava
    // mede o fundo por 300 ms para separar a sua voz do som ambiente
    await ligarMicrofone();
    const amostras = [];
    const t0 = performance.now();
    while (performance.now() - t0 < 300) { amostras.push(nivelMicrofone()); await new Promise((r) => setTimeout(r, 30)); }
    const fundo = amostras.sort((a, b) => a - b)[Math.floor(amostras.length / 2)] || 0;
    raiz.querySelector('.voz-ouvido').textContent = 'Pode falar…';
    return new Promise((fim) => {
      let inicioFala = 0, encerrada = false;
      const sair = async () => { if (encerrada) return; encerrada = true; clearInterval(vigia); vadSessao = null; try { await inst.pause(); } catch { /* já parou */ } fim(true); };
      const vigia = setInterval(() => {
        if (estado !== 'ouvindo') { sair(); return; }
        const agora = performance.now();
        if (!inicioFala && agora - t0 > 9000) { sair(); mudarEstado('inativo'); mostrarAviso('Não ouvi nada. Toque de novo e fale.'); }
        // fala sem fim (TV, conversa ao fundo): descarta
        if (inicioFala && agora - inicioFala > 14000) { sair(); mudarEstado('inativo'); mostrarAviso('Tem muito som ao fundo e não consegui separar a sua voz. Fale mais perto do microfone ou baixe o som.'); }
      }, 200);
      vadSessao = {
        falando() { inicioFala = performance.now(); raiz.querySelector('.voz-ouvido').textContent = 'Ouvindo…'; },
        engano() { inicioFala = 0; },
        async terminou(aud) {
          // voz baixa demais em relação ao fundo = de longe (TV): ignora e continua ouvindo
          const vol = rmsDe(aud) * 5; // mesma escala do nivelMicrofone
          if (vol < Math.max(0.08, fundo * 1.8)) { inicioFala = 0; raiz.querySelector('.voz-ouvido').textContent = 'Pode falar…'; return; }
          await sair();
          const wav = window.vad.utils.encodeWAV(aud);
          await enviarAudio(new Blob([wav], { type: 'audio/wav' }));
        },
      };
      inst.start().catch(() => { sair(); });
    });
  }

  /** Envia o áudio da fala ao servidor (transcreve e responde na mesma chamada). */
  async function enviarAudio(blob) {
    desligarMicrofoneSeOcioso();
    raiz.querySelector('.voz-ouvido').textContent = 'Entendendo o que você disse…';
    mudarEstado('pensando');
    const q = new URLSearchParams();
    if (contexto.cliente_id) q.set('cliente_id', String(contexto.cliente_id));
    if (contexto.caso_id) q.set('caso_id', String(contexto.caso_id));
    let r;
    try {
      const h64 = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(historico.slice(-4)))));
      r = await api('/api/voz/falar?' + q.toString(), { method: 'POST', headers: { 'Content-Type': (blob.type || 'audio/webm').split(';')[0], 'X-Voz-Historico': h64 }, body: blob });
    } catch (e) { r = respostaDeErro(e); }
    raiz.querySelector('.voz-ouvido').textContent = r.pergunta || '';
    await responder(r, r.pergunta);
  }

  /** O detector mantém o microfone; fora dele, desliga para não ficar com o microfone aberto. */
  function desligarMicrofoneSeOcioso() { if (!vadInst) desligarMicrofone(); }

  function destruirVad() {
    const inst = vadInst;
    vadInst = null; vadPromessa = null; vadSessao = null;
    if (vadEstado === 'pronto') vadEstado = 'nao_carregado';
    if (inst) inst.destroy().catch(() => {});
  }

  // ───────────────────────── palavra de ativação: "Ravena" ─────────────────────────
  // A Jessica (29/11/2026): "quero uma palavra de ativação" → "Ravena", só com o painel aberto.
  // Reconhecimento Vosk (vosk-browser, Apache 2.0; modelo vosk-model-small-pt-0.3, Apache 2.0)
  // rodando NO NAVEGADOR: nada sai do computador até a palavra ser dita. O reconhecedor só aceita
  // a palavra ou "desconhecido"; o modelo grafa a pronúncia como "ravenna". Vale só o resultado
  // FINAL com confiança alta: nos testes, a fala da TV gerou "ravenna" só em resultado parcial.
  //  • "Ravena" e pausa → som curto e ouve a pergunta (detector de voz);
  //  • "Ravena, o que eu tenho amanhã?" de uma vez → usa o áudio guardado depois da palavra.
  const VOSK_JS = 'https://cdn.jsdelivr.net/npm/vosk-browser@0.0.8/dist/vosk.js';
  const VOSK_MODELOS = ['/vendor/vosk/vosk-model-small-pt-0.3.tar.gz', 'https://ccoreilly.github.io/vosk-browser/models/vosk-model-small-pt-0.3.tar.gz'];
  const PALAVRA = 'ravenna';
  let usarAtivacao = lerPref('voz_ativacao', true);
  let ativ = null; // { rec, no, fonte, anel, total, taxa, pronto }
  let ativPromessa = null, ativFalhou = false, modeloVosk = null;

  async function carregarModeloVosk() {
    if (modeloVosk) return modeloVosk;
    if (!window.Vosk) await carregarScript(VOSK_JS);
    for (const url of VOSK_MODELOS) {
      try {
        if (url.startsWith('/')) { const h = await fetch(url, { method: 'HEAD' }); if (!h.ok) continue; }
        modeloVosk = await window.Vosk.createModel(url);
        return modeloVosk;
      } catch { /* tenta o próximo endereço */ }
    }
    throw new Error('modelo de voz indisponível');
  }

  /** Liga a espera pela palavra (painel aberto). */
  async function ligarAtivacao() {
    if (!usarAtivacao || ativFalhou || ativ || ativPromessa) return;
    ativPromessa = (async () => {
      const modelo = await carregarModeloVosk();
      await ligarMicrofone();
      if (!audio || !aberto || !usarAtivacao) return;
      const taxa = audio.ctx.sampleRate;
      const rec = new modelo.KaldiRecognizer(taxa, JSON.stringify([PALAVRA, '[unk]']));
      rec.setWords(true);
      const anel = new Float32Array(taxa * 10); // últimos 10 s de áudio
      const a = { rec, anel, total: 0, taxa, no: null, fonte: null, ultimoDisparo: 0 };
      rec.on('result', (m) => tratarResultado(a, m.result));
      const no = audio.ctx.createScriptProcessor(4096, 1, 1);
      no.onaudioprocess = (e) => {
        const d = e.inputBuffer.getChannelData(0);
        for (let i = 0; i < d.length; i++) a.anel[(a.total + i) % a.anel.length] = d[i];
        a.total += d.length;
        // alimenta sempre, para os tempos do reconhecedor baterem com o áudio guardado; fora do estado
        // inativo (ouvindo, consultando, falando) o resultado é ignorado em tratarResultado
        try { rec.acceptWaveform(e.inputBuffer); } catch { /* quadro perdido */ }
      };
      const fonte = audio.ctx.createMediaStreamSource(audio.stream);
      fonte.connect(no); no.connect(audio.ctx.destination);
      a.no = no; a.fonte = fonte;
      ativ = a;
      atualizarDica();
    })().catch((e) => { console.warn('[voz] palavra de ativação indisponível:', e?.message || e); ativFalhou = true; atualizarDica(); })
      .finally(() => { ativPromessa = null; });
    return ativPromessa;
  }

  function desligarAtivacao() {
    const a = ativ;
    ativ = null;
    if (!a) return;
    try { a.fonte.disconnect(); a.no.disconnect(); } catch { /* já desligado */ }
    try { a.rec.remove(); } catch { /* sem remove nesta versão */ }
    atualizarDica();
  }

  /** Trecho do áudio guardado entre dois instantes (em segundos desde o início da escuta). */
  function recorte(a, ini, fim, minimo = 0.4) {
    const i0 = Math.max(a.total - a.anel.length, Math.floor(ini * a.taxa)), i1 = Math.min(a.total, Math.ceil(fim * a.taxa));
    if (i1 - i0 < Math.max(1, a.taxa * minimo)) return null;
    const out = new Float32Array(i1 - i0);
    for (let i = 0; i < out.length; i++) out[i] = a.anel[(i0 + i) % a.anel.length];
    return out;
  }

  /** WAV 16 bits mono (para mandar o trecho ao servidor). */
  function wavDe(amostras, taxa) {
    const buf = new ArrayBuffer(44 + amostras.length * 2), v = new DataView(buf);
    const txt = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    txt(0, 'RIFF'); v.setUint32(4, 36 + amostras.length * 2, true); txt(8, 'WAVE'); txt(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, taxa, true);
    v.setUint32(28, taxa * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); txt(36, 'data'); v.setUint32(40, amostras.length * 2, true);
    for (let i = 0; i < amostras.length; i++) { const x = Math.max(-1, Math.min(1, amostras[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
    return new Blob([buf], { type: 'audio/wav' });
  }

  /** Som curto de "pode falar". */
  function sinalSonoro() {
    try {
      const ctx = audio?.ctx || new AudioContext();
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
      o.type = 'sine'; o.frequency.setValueAtTime(880, t); o.frequency.exponentialRampToValueAtTime(1320, t + 0.12);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.26);
    } catch { /* sem som */ }
  }

  function tratarResultado(a, r) {
    const palavras = (r && r.result) || [];
    const i = palavras.findIndex((w) => w.word === PALAVRA && (w.conf ?? 1) >= 0.85);
    if (i < 0 || estado !== 'inativo' || !aberto) return;
    const agora = performance.now();
    if (agora - a.ultimoDisparo < 2500) return;
    a.ultimoDisparo = agora;
    const fimPalavra = palavras[i].end;
    calarVoz();
    // A pergunta pode vir junto ("Ravena, o que eu tenho amanhã?") ou depois de uma pausa. Os tempos
    // das palavras "desconhecidas" do reconhecedor cortam a frase (teste de 29/11: 0,8 s de 2 s); por
    // isso o fim da fala é medido pelo volume do áudio guardado. O reconhecedor pode separar "Ravena," do resto da frase: olha o áudio guardado desde o fim
    // da palavra. Se a fala continua, grava até a pessoa parar; se não, faz o som e espera a pergunta.
    continuarDepoisDaPalavra(a, palavras[i].start, fimPalavra);
  }

  /** Volume (RMS) do áudio guardado entre dois instantes, em segundos. */
  function volumeEntre(a, ini, fim) {
    const t = recorte(a, ini, fim, 0) || new Float32Array(0);
    if (!t.length) return 0;
    let s2 = 0; for (let k = 0; k < t.length; k += 4) s2 += t[k] * t[k];
    return Math.sqrt(s2 / Math.ceil(t.length / 4));
  }

  function continuarDepoisDaPalavra(a, iniPalavra, fimPalavra) {
    mudarEstado('ouvindo');
    raiz.querySelector('.voz-ouvido').textContent = 'Ouvindo…';
    const fundo = volumeEntre(a, Math.max(0, iniPalavra - 1.5), iniPalavra - 0.1);
    const limiar = Math.max(0.012, fundo * 2.5);
    let ultimaVoz = 0, falou = false;
    const inicio = a.total / a.taxa;
    const vigia = setInterval(() => {
      if (estado !== 'ouvindo' || !aberto) { clearInterval(vigia); return; }
      const agora = a.total / a.taxa;
      // examina o áudio novo em janelas de 150 ms desde o fim da palavra
      for (let t0 = Math.max(fimPalavra, ultimaVoz || fimPalavra); t0 + 0.15 <= agora; t0 += 0.15) {
        if (volumeEntre(a, t0, t0 + 0.15) > limiar) { falou = true; ultimaVoz = t0 + 0.15; }
      }
      if (!falou && agora - inicio > 0.9) { // nada depois da palavra: pede a pergunta
        clearInterval(vigia); mudarEstado('inativo'); sinalSonoro(); ouvir(); return;
      }
      const fimDaFala = falou && agora - ultimaVoz > 1.0;
      if (fimDaFala || agora - fimPalavra > 14) {
        clearInterval(vigia);
        const trecho = recorte(a, fimPalavra + 0.05, Math.min(agora, ultimaVoz + 0.35));
        if (trecho) enviarAudio(wavDe(trecho, a.taxa)); else { mudarEstado('inativo'); sinalSonoro(); ouvir(); }
      }
    }, 100);
  }

  function atualizarDica() {
    if (!raiz) return;
    const ativa = !!ativ && usarAtivacao;
    ROTULO.inativo = ativa ? 'Diga “Ravena” ou toque para falar' : 'Toque para falar';
    if (estado === 'inativo') raiz.querySelector('.voz-estado').textContent = ROTULO.inativo;
    const cx = raiz.querySelector('.voz-op-ativacao');
    if (cx) { cx.checked = usarAtivacao; cx.closest('label').title = ativFalhou ? 'A palavra de ativação não carregou neste navegador.' : ''; }
  }

  async function ouvir() {
    calarVoz();
    ouvindoTexto = '';
    raiz.querySelector('.voz-ouvido').textContent = '';
    // 1º: detector de voz humana (todos os navegadores); se não carregar, os modos antigos
    if (vadEstado !== 'falhou' && await ouvirComVad()) return;
    if (!usarNativo) { await gravar(); return; }
    mudarEstado('ouvindo');
    ligarMicrofone();
    reconhecimento = new SR();
    reconhecimento.lang = 'pt-BR';
    reconhecimento.interimResults = true;
    reconhecimento.continuous = false;
    reconhecimento.maxAlternatives = 1;
    let falhou = false;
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
      if (e.error === 'not-allowed') { mostrarAviso('O microfone está bloqueado. Libere o microfone para este site no cadeado da barra de endereço.'); return; }
      if (e.error === 'no-speech') { mostrarAviso('Não ouvi nada. Toque de novo e fale.'); return; }
      // serviço de voz do navegador fora do ar: passa a gravar e transcrever no servidor
      if (e.error === 'network' || e.error === 'service-not-allowed' || e.error === 'language-not-supported') { falhou = true; usarNativo = false; }
    };
    reconhecimento.onend = () => {
      reconhecimento = null;
      desligarMicrofone();
      if (estado !== 'ouvindo') return;
      if (ouvindoTexto) perguntar(ouvindoTexto);
      else if (falhou) gravar();
      else mudarEstado('inativo');
    };
    try { reconhecimento.start(); } catch { usarNativo = false; gravar(); }
  }

  /**
   * Grava a fala. Automático: mede o barulho de fundo (TV, rua) e só conta como fala o som bem
   * acima dele; para depois de ~1,1 s de silêncio.
   */
  async function gravar(manual = false) {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      mostrarAviso('Este navegador não grava áudio. Digite a pergunta abaixo.');
      raiz.querySelector('.voz-input').focus();
      return;
    }
    await ligarMicrofone();
    if (!audio) { mostrarAviso('O microfone está bloqueado. Libere o microfone para este site no cadeado da barra de endereço.'); mudarEstado('inativo'); return; }
    const tipo = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
    let rec;
    try { rec = new MediaRecorder(audio.stream, tipo ? { mimeType: tipo } : undefined); } catch { mostrarAviso('Não consegui gravar o áudio. Digite a pergunta abaixo.'); return; }
    const g = { rec, partes: [], falou: manual, inicio: performance.now(), ultimaVoz: 0, timer: 0, enviado: false, manual, fundo: null, amostras: [] };
    gravacao = g;
    rec.ondataavailable = (e) => { if (e.data && e.data.size) g.partes.push(e.data); };
    rec.onstop = () => enviarGravacao(g);
    rec.start(250);
    mudarEstado('ouvindo');
    raiz.querySelector('.voz-ouvido').textContent = manual ? 'Ouvindo… solte para enviar' : 'Pode falar…';
    g.timer = setInterval(() => {
      const agora = performance.now(), v = nivelMicrofone();
      if (g.manual) { if (agora - g.inicio > 30000) pararGravacao(); return; }
      // os primeiros 350 ms medem o fundo; depois ele segue devagar o som que não é fala
      if (g.fundo === null) { g.amostras.push(v); if (agora - g.inicio < 350) return; const ord = [...g.amostras].sort((a, b) => a - b); g.fundo = ord[Math.floor(ord.length * 0.5)] || 0; }
      const limiarFala = Math.max(0.1, g.fundo * 2.2 + 0.05), limiarSilencio = Math.max(0.06, g.fundo * 1.4 + 0.02);
      if (v > limiarFala) { if (!g.falou) raiz.querySelector('.voz-ouvido').textContent = 'Ouvindo…'; g.falou = true; g.ultimaVoz = agora; }
      else if (v > limiarSilencio && g.falou) g.ultimaVoz = agora - 600; // som no meio: espera um pouco menos
      else if (!g.falou) g.fundo = g.fundo * 0.97 + v * 0.03;
      const silencio = g.falou && agora - g.ultimaVoz > 1100;
      const semFala = !g.falou && agora - g.inicio > 7000;
      // 12 s de som sem pausa não é uma pergunta: é TV ou conversa ao fundo. Descarta e orienta.
      if (agora - g.inicio > 12000) { cancelarGravacao(); mudarEstado('inativo'); mostrarAviso('Tem muito som ao fundo e não consegui separar a sua voz. Fale mais perto do microfone ou baixe o som e toque de novo.'); return; }
      if (silencio || semFala) pararGravacao();
    }, 50);
  }

  /** Joga fora a gravação em andamento (sem enviar). */
  function cancelarGravacao() {
    const g = gravacao;
    if (!g) return;
    clearInterval(g.timer);
    g.enviado = true;
    gravacao = null;
    try { if (g.rec.state !== 'inactive') g.rec.stop(); } catch { /* já parou */ }
    desligarMicrofone();
  }

  function pararGravacao() {
    const g = gravacao;
    if (!g) return;
    clearInterval(g.timer);
    gravacao = null;
    try { if (g.rec.state !== 'inactive') g.rec.stop(); else enviarGravacao(g); } catch { enviarGravacao(g); }
  }

  async function enviarGravacao(g) {
    if (g.enviado) return;
    g.enviado = true;
    desligarMicrofone();
    if (estado !== 'ouvindo') return; // painel fechado ou cancelado
    if (!g.falou || !g.partes.length) { mudarEstado('inativo'); mostrarAviso('Não ouvi nada. Toque de novo e fale.'); return; }
    const blob = new Blob(g.partes, { type: g.rec.mimeType || g.partes[0].type || 'audio/webm' });
    raiz.querySelector('.voz-ouvido').textContent = 'Entendendo o que você disse…';
    mudarEstado('pensando');
    const q = new URLSearchParams();
    if (contexto.cliente_id) q.set('cliente_id', String(contexto.cliente_id));
    if (contexto.caso_id) q.set('caso_id', String(contexto.caso_id));
    let r;
    try {
      const h64 = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(historico.slice(-4)))));
      r = await api('/api/voz/falar?' + q.toString(), { method: 'POST', headers: { 'Content-Type': blob.type.split(';')[0] || 'audio/webm', 'X-Voz-Historico': h64 }, body: blob });
    } catch (e) { r = respostaDeErro(e); }
    raiz.querySelector('.voz-ouvido').textContent = r.pergunta || '';
    await responder(r, r.pergunta);
  }

  function pararDeOuvir() {
    if (vadSessao) { mudarEstado('inativo'); return; }
    if (gravacao) { pararGravacao(); return; }
    if (reconhecimento) { try { reconhecimento.stop(); } catch { /* já parou */ } }
  }

  function tocarOrbe() {
    if (estado === 'ouvindo') pararDeOuvir();
    else if (estado === 'falando') { calarVoz(); mudarEstado('inativo'); }
    else if (estado === 'inativo') ouvir();
  }

  // ───────────────────────── pergunta ao CRM ─────────────────────────
  /** Sempre em português: mensagem técnica do navegador (em inglês) nunca vai para a tela. */
  function respostaDeErro(e) {
    const msg = String(e?.message || '');
    const emPortugues = msg && /[ãçéêíóôõú]|^(Não|Muitas|Sessão|Acesso)/.test(msg) && !/JSON|fetch|network|Unexpected|token/i.test(msg);
    return { fala: emPortugues ? msg : 'Não consegui consultar o CRM agora. Tente de novo em instantes.', detalhes: [], links: [], entendeu: 'nao' };
  }

  async function perguntar(texto) {
    texto = String(texto || '').trim();
    if (!texto) return;
    raiz.querySelector('.voz-ouvido').textContent = texto;
    mudarEstado('pensando');
    let r;
    try {
      r = await api('/api/voz/perguntar', { method: 'POST', body: JSON.stringify({ pergunta: texto, contexto, historico: historico.slice(-4) }) });
    } catch (e) { r = respostaDeErro(e); }
    await responder(r, texto);
  }

  async function responder(r, pergunta) {
    if (r.contexto) contexto = r.contexto;
    if (pergunta && r.fala) historico = [...historico, { pergunta: String(pergunta).slice(0, 300), fala: String(r.fala).slice(0, 500) }].slice(-6);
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
        <canvas class="voz-poeira" aria-hidden="true"></canvas>
        <button type="button" class="voz-orbe" aria-label="Toque para falar">
          <span class="voz-halo" aria-hidden="true"></span>
          <canvas class="voz-canvas" aria-hidden="true"></canvas>
          <img class="voz-logo" src="/logo-sem-fundo.png" alt="" aria-hidden="true" decoding="async" />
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
        <label><input type="checkbox" class="voz-op-ativacao" ${usarAtivacao ? 'checked' : ''}/> Palavra “Ravena”</label>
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
    raiz.querySelector('.voz-op-ativacao').addEventListener('change', (e) => {
      usarAtivacao = e.target.checked; gravarPref('voz_ativacao', usarAtivacao);
      if (usarAtivacao) { ativFalhou = false; ligarAtivacao(); } else { desligarAtivacao(); if (estado === 'inativo') desligarMicrofone(true); }
    });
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
    ligarAtivacao();
    if (ouvirJa) ouvir();
  }

  function fechar() {
    if (!aberto) return;
    aberto = false;
    if (estado === 'ouvindo') { mudarEstado('inativo'); pararDeOuvir(); }
    if (gravacao) { clearInterval(gravacao.timer); try { gravacao.rec.stop(); } catch { /* já parou */ } gravacao = null; }
    calarVoz();
    desligarAtivacao();
    destruirVad();
    desligarMicrofone(true);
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

  // mostrarEstado: só visual (demonstração e testes da animação), não pergunta nada ao CRM.
  window.assistenteVoz = { abrir, fechar, mostrarEstado: (e) => { if (MODO[e] !== undefined) mudarEstado(e); } };
})();
