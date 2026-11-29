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

function montar({ tokenDaAba, salvo, respostas }) {
  const armazenado = { crm_token: salvo, crm_user: JSON.stringify({ id: 1 }) };
  const chamadas = [];
  let logouts = 0;
  const ctx = {
    API: '', TOKEN: tokenDaAba, USER: { id: 1 },
    localStorage: {
      getItem: (k) => (k in armazenado ? armazenado[k] : null),
      setItem: (k, v) => { armazenado[k] = v; },
      removeItem: (k) => { delete armazenado[k]; },
    },
    fetch: async (_url, init) => {
      const auth = init.headers.Authorization;
      chamadas.push(auth);
      const st = respostas(auth);
      return { status: st, ok: st < 400, headers: { get: () => null }, json: async () => (st < 400 ? { ok: true } : { error: 'x' }) };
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
  assert.equal(m.chamadas.length, 1, 'não tenta de novo');
});

test('a sessão nova também recusada: logout, sem repetir para sempre', async () => {
  const m = montar({ tokenDaAba: 'velho', salvo: 'novo', respostas: () => 401 });
  await assert.rejects(() => m.ctx.api('/api/x'), /Sessão expirada/);
  assert.equal(m.chamadas.length, 2);
  assert.equal(m.logouts, 1);
});
