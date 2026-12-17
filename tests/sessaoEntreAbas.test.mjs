// Login "não entrava" no computador (29/11/2026): uma aba antiga do CRM recebia
// 401 no sino e o logout dela apagava a sessão nova do navegador.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync('public/app.js', 'utf8').split(String.fromCharCode(13)).join('');
const ini = src.indexOf('async function api(path');
const fim = src.indexOf('\n}\n', ini) + 2;
const codigoApi = src.slice(ini, fim);

function montar({ tokenDaAba, salvo, respostas, armazenamentoQuebrado = false }) {
  const armazenado = { crm_token: salvo, crm_user: JSON.stringify({ id: 1 }) };
  const quebra = () => { if (armazenamentoQuebrado) throw new Error('QuotaExceededError: disco cheio'); };
  const chamadas = [];
  let logouts = 0;
  const ctx = {
    API: '', TOKEN: tokenDaAba, USER: { id: 1 }, JSON,
    localStorage: {
      getItem: (k) => { quebra(); return k in armazenado ? armazenado[k] : null; },
      setItem: (k, v) => { quebra(); armazenado[k] = v; },
      removeItem: (k) => { quebra(); delete armazenado[k]; },
    },
    fetch: async (url, init) => {
      const auth = init.headers.Authorization;
      chamadas.push(url === '/api/auth/me' ? `me ${auth}` : auth);
      const st = respostas(auth, url);
      const corpo = st < 400 ? { ok: true } : { error: 'x' };
      return { status: st, ok: st < 400, headers: { get: () => null }, json: async () => corpo, text: async () => JSON.stringify(corpo) };
    },
    logout: () => { logouts++; ctx.TOKEN = null; delete armazenado.crm_token; },
    mostrarAceiteTermos: () => {}, enviarErroTela: () => {},
    location: { reload: () => {} },
  };
  vm.createContext(ctx);
  vm.runInContext(`${codigoApi}; this.api = api;`, ctx);
  return { ctx, armazenado, chamadas, get logouts() { return logouts; } };
}

test('aba antiga com sessão vencida adota a sessão nova do navegador e não faz logout', async () => {
  const m = montar({ tokenDaAba: 'velho', salvo: 'novo', respostas: (auth) => (auth === 'Bearer novo' ? 200 : 401) });
  const r = await m.ctx.api('/api/notifications');
  assert.deepEqual(r, { ok: true });
  assert.equal(m.logouts, 0);
  assert.equal(m.armazenado.crm_token, 'novo', 'a sessão nova continua salva');
  assert.deepEqual(m.chamadas, ['Bearer velho', 'Bearer novo']);
});

test('sessão vencida de verdade (a salva é a mesma) continua fazendo logout', async () => {
  const m = montar({ tokenDaAba: 'velho', salvo: 'velho', respostas: () => 401 });
  await assert.rejects(() => m.ctx.api('/api/notifications'), /Sessão expirada/);
  assert.equal(m.logouts, 1);
  assert.deepEqual(m.chamadas, ['Bearer velho', 'me Bearer velho'], 'confere a sessão no servidor uma vez e não repete');
});

test('a sessão nova também recusada: logout, sem repetir para sempre', async () => {
  const m = montar({ tokenDaAba: 'velho', salvo: 'novo', respostas: () => 401 });
  await assert.rejects(() => m.ctx.api('/api/x'), /Sessão expirada/);
  assert.deepEqual(m.chamadas, ['Bearer velho', 'Bearer novo', 'me Bearer novo']);
  assert.equal(m.logouts, 1);
});

// "Fica piscando o login" (09/12/2026): o login dava certo, mas um 401 numa
// chamada de fundo (sino, alertas do navegador) fazia logout na hora; com o
// disco do computador cheio o navegador não guardava a sessão e virava loop.
test('401 numa chamada de fundo com a sessão viva no servidor não faz logout', async () => {
  const m = montar({ tokenDaAba: 'novo', salvo: 'novo',
    respostas: (auth, url) => (url === '/api/auth/me' ? 200 : 401) });
  await assert.rejects(() => m.ctx.api('/api/notifications'), (e) => e.status === 401 && !/Sessão expirada/.test(e.message));
  assert.equal(m.logouts, 0, 'continua logada');
  assert.equal(m.ctx.TOKEN, 'novo');
  assert.deepEqual(m.chamadas, ['Bearer novo', 'me Bearer novo']);
});

test('armazenamento do navegador quebrado (disco cheio) não derruba a sessão', async () => {
  const m = montar({ tokenDaAba: 'novo', salvo: 'novo', armazenamentoQuebrado: true, respostas: () => 200 });
  const r = await m.ctx.api('/api/tarefas');
  assert.deepEqual(r, { ok: true });
  assert.equal(m.logouts, 0);
});

test('armazenamento quebrado e 401 com sessão viva: segue logada', async () => {
  const m = montar({ tokenDaAba: 'novo', salvo: 'novo', armazenamentoQuebrado: true,
    respostas: (auth, url) => (url === '/api/auth/me' ? 200 : 401) });
  await assert.rejects(() => m.ctx.api('/api/push/subscribe'), (e) => e.status === 401);
  assert.equal(m.logouts, 0);
  assert.equal(m.ctx.TOKEN, 'novo');
});

test('login novo nesta aba durante a chamada: tenta de novo com o token novo, sem logout', async () => {
  const m = montar({ tokenDaAba: 'velho', salvo: 'velho',
    respostas: (auth) => {
      if (auth === 'Bearer velho') { m.ctx.TOKEN = 'novo'; return 401; } // entrou de novo enquanto esperava
      return 200;
    } });
  const r = await m.ctx.api('/api/notifications');
  assert.deepEqual(r, { ok: true });
  assert.equal(m.logouts, 0);
  assert.deepEqual(m.chamadas, ['Bearer velho', 'Bearer novo']);
});

test('na tela de login (sem token) o 401 é senha errada: sem conferir sessão, sem logout', async () => {
  const m = montar({ tokenDaAba: null, salvo: null, respostas: () => 401 });
  await assert.rejects(() => m.ctx.api('/api/auth/login'), /x/);
  assert.equal(m.logouts, 0);
  assert.equal(m.chamadas.length, 1);
});
