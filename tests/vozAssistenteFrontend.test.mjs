// Tela do assistente de voz (29/11/2026): o arquivo carrega sem erro de sintaxe,
// usa só a rota de leitura e entra no index.html.
import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const js = readFileSync(new URL('../public/vozAssistente.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

test('vozAssistente.js tem sintaxe válida', () => {
  assert.doesNotThrow(() => new vm.Script(js, { filename: 'vozAssistente.js' }));
});

test('só chama as rotas do assistente de voz (nada de gravar no CRM nem enviar a cliente)', () => {
  const rotas = [...js.matchAll(/api\('([^']+)'/g)].map((m) => m[1]);
  // app.js usa API = '' e cada chamada leva o /api (erro de 29/11: '/voz/perguntar' dava 404 e "JSON.parse" na tela).
  assert.deepStrictEqual([...new Set(rotas)].sort(), ['/api/voz/falar?', '/api/voz/perguntar']); // falar = fala gravada (Firefox)
  assert.ok(!/sendText|whatsapp/i.test(js));
});

test('animação: orbe da ElevenLabs em WebGL2, com a licença MIT e reserva sem WebGL', () => {
  assert.match(js, /#version 300 es/);
  assert.match(js, /getContext\('webgl2'/);
  assert.match(js, /MIT License — Copyright \(c\) 2025 Eleven Labs Inc\./);
  assert.match(js, /voz-sem-webgl/);
  assert.match(js, /logo-sem-fundo\.png/);
  assert.ok(!/storage\.googleapis\.com/.test(js), 'a textura de ruído é gerada aqui, sem baixar de fora');
});

test('uma cor para cada reação (inativo, ouvindo, consultando, respondendo) e holográfico no mouse', () => {
  const pal = js.slice(js.indexOf('const PALETAS = ['), js.indexOf('const HOVER'));
  assert.strictEqual((pal.match(/\]\], \/\//g) || []).length, 4);
  assert.match(js, /const HOVER = /);
});

test('index.html carrega o assistente depois do app.js', () => {
  assert.ok(html.indexOf('/vozAssistente.js') > html.indexOf('/app.js'));
});

test('a rota chamada pela tela existe no servidor com o mesmo caminho', () => {
  const app = readFileSync(new URL('../src/app.ts', import.meta.url), 'utf8');
  const rota = readFileSync(new URL('../src/routes/voz.ts', import.meta.url), 'utf8');
  assert.match(app, /app\.use\('\/api\/voz',/);
  assert.match(rota, /router\.post\('\/perguntar'/);
  assert.match(js, /api\('\/api\/voz\/perguntar'/);
});

test('erro técnico do navegador (em inglês) não aparece na tela', () => {
  assert.match(js, /!\/JSON\|fetch\|network\|Unexpected\|token\/i/);
});

test('Firefox e outros: grava a fala e manda ao servidor; reconhecimento nativo só no Chrome/Edge', () => {
  assert.ok(js.includes('let usarNativo = !!SR && /Chrome|Edg') && js.includes('!/Firefox|FxiOS'));
  assert.ok(js.includes('new MediaRecorder('));
  assert.ok(js.includes("api('/api/voz/falar?'"));
  const rota = readFileSync(new URL('../src/routes/voz.ts', import.meta.url), 'utf8');
  assert.ok(rota.includes("router.post('/falar', express.raw("));
  assert.ok(rota.includes('transcreverAudio'));
});

test('partículas desconstruídas em volta do orbe, uma reação por estado, somem antes da beira', () => {
  assert.ok(js.includes('function criarPoeira('));
  assert.ok(js.includes('<canvas class="voz-poeira"'));
  for (const modo of ["'ouvindo'", "'pensando'", "'falando'"]) assert.ok(js.includes(`modo === ${modo}`), modo);
  assert.ok(js.includes('dBorda'));
});

test('TV ao fundo: mede o ruído e descarta som sem pausa, sem pedir para segurar nada', () => {
  assert.ok(js.includes('autoGainControl: false'));
  assert.ok(js.includes('limiarFala'));
  assert.ok(js.includes('Tem muito som ao fundo'));
  assert.ok(!/segure o microfone/i.test(js));
  assert.ok(js.includes('function cancelarGravacao('));
});

test('detector de voz humana (Silero VAD em WebAssembly) com versões fixas e reserva por volume', () => {
  assert.ok(js.includes("https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.31/dist/"));
  assert.ok(js.includes("https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/"));
  assert.ok(js.includes('positiveSpeechThreshold: 0.72'));
  assert.ok(js.includes("if (vadEstado !== 'falhou' && await ouvirComVad()) return;"));
  assert.ok(js.includes('function destruirVad('));
});

test('palavra de ativação "Ravena": Vosk no navegador, só resultado final com confiança alta, só com o painel aberto', () => {
  assert.ok(js.includes("https://cdn.jsdelivr.net/npm/vosk-browser@0.0.8/dist/vosk.js"));
  assert.ok(js.includes("'/vendor/vosk/vosk-model-small-pt-0.3.tar.gz'"));
  assert.ok(js.includes("const PALAVRA = 'ravenna';"));
  assert.ok(js.includes("(w.conf ?? 1) >= 0.85"));
  assert.ok(!/partialresult/.test(js), 'resultado parcial não dispara (a TV gerou falso positivo no parcial)');
  assert.ok(js.includes('desligarAtivacao();'));
  assert.ok(js.includes('function continuarDepoisDaPalavra('));
});
