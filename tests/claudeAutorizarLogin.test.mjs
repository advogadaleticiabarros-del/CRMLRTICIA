// Conector do Claude (11/12/2026): com um login vencido guardado no navegador, a tela
// "Autorizar o Claude" recebia 401, mandava para o CRM, o CRM via o token guardado,
// abria direto e devolvia para a tela de autorizar, num laço sem tela de login.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync('public/claude-autorizar.html', 'utf8');
const script = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));

function rodar({ salvo, status }) {
  const armazenado = salvo ? { crm_token: salvo, crm_user: '{"id":1}' } : {};
  const elementos = {};
  const el = (id) => (elementos[id] ||= { id, hidden: true, textContent: '', disabled: false, focus() {} });
  const ctx = {
    location: { search: '?client_id=c&state=s', pathname: '/claude/autorizar', href: '' },
    URLSearchParams,
    localStorage: {
      getItem: (k) => (k in armazenado ? armazenado[k] : null),
      setItem: (k, v) => { armazenado[k] = String(v); },
      removeItem: (k) => { delete armazenado[k]; },
    },
    document: { getElementById: el },
    fetch: async () => ({ status, ok: status < 400, json: async () => ({ pessoa: 'Dra.', cliente: 'Claude', retorno: 'claude.ai' }) }),
  };
  vm.runInNewContext(script, ctx);
  return { armazenado, elementos };
}

const esperar = () => new Promise((r) => setTimeout(r, 20));

test('login vencido: apaga o token velho para o CRM mostrar a tela de login', async () => {
  const { armazenado, elementos } = rodar({ salvo: 'jwt-vencido', status: 401 });
  await esperar();
  assert.equal(armazenado.crm_token, undefined);
  assert.equal(armazenado.crm_user, undefined);
  assert.match(armazenado.claude_voltar, /^\/claude\/autorizar\?/);
  assert.equal(elementos.semLogin.hidden, false);
});

test('login válido: mantém a sessão e mostra o pedido', async () => {
  const { armazenado, elementos } = rodar({ salvo: 'jwt-bom', status: 200 });
  await esperar();
  assert.equal(armazenado.crm_token, 'jwt-bom');
  assert.equal(armazenado.claude_voltar, undefined);
  assert.equal(elementos.pedido.hidden, false);
});

test('sem login: pede para entrar sem chamar o CRM', async () => {
  const { armazenado, elementos } = rodar({ salvo: null, status: 200 });
  await esperar();
  assert.match(armazenado.claude_voltar, /^\/claude\/autorizar\?/);
  assert.equal(elementos.semLogin.hidden, false);
});

// Segunda trava: o CRM só devolve para a tela de autorizar com login que o servidor aceita.
const app = fs.readFileSync('public/app.js', 'utf8').split(String.fromCharCode(13)).join('');
const iniV = app.indexOf('async function voltarParaClaudeSeLoginValer(');
const codigoVoltar = app.slice(iniV, app.indexOf('\n}\n', iniV) + 2);

async function voltar({ status, semRede = false }) {
  const armazenado = { claude_voltar: '/claude/autorizar?x=1' };
  let logouts = 0;
  const ctx = {
    API: '', TOKEN: 'jwt', location: { href: '/' },
    localStorage: { removeItem: (k) => { delete armazenado[k]; } },
    fetch: async () => { if (semRede) throw new Error('rede'); return { ok: status < 400, status }; },
    logout: () => { logouts++; },
  };
  vm.runInNewContext(codigoVoltar + '\nthis.f = voltarParaClaudeSeLoginValer;', ctx);
  await ctx.f('/claude/autorizar?x=1');
  return { armazenado, logouts, href: ctx.location.href };
}

test('CRM com login vencido: mostra o login e guarda a volta para autorizar', async () => {
  const r = await voltar({ status: 401 });
  assert.equal(r.logouts, 1);
  assert.equal(r.href, '/');
  assert.equal(r.armazenado.claude_voltar, '/claude/autorizar?x=1');
});

test('CRM com login válido: volta para autorizar', async () => {
  const r = await voltar({ status: 200 });
  assert.equal(r.logouts, 0);
  assert.equal(r.href, '/claude/autorizar?x=1');
  assert.equal(r.armazenado.claude_voltar, undefined);
});

test('CRM sem rede: volta para autorizar (que mostra o erro), sem logout', async () => {
  const r = await voltar({ status: 0, semRede: true });
  assert.equal(r.logouts, 0);
  assert.equal(r.href, '/claude/autorizar?x=1');
});
