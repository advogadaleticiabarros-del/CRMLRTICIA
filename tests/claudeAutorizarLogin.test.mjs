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
