// Laço da ponte do TJES reaproveitável (programa para Windows, 28/11/2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rodarPonte } from '../scripts/ponte-escritorio/ponte.mjs';

test('busca o pedido, envia só ao TJES, devolve a resposta e avisa "conectada"', async () => {
  const chamadas = [];
  const estados = [];
  let ponte;
  let rodada = 0;
  const f = async (url, init = {}) => {
    chamadas.push([init.method || 'GET', url]);
    if (url.includes('/api/mni-ponte/pedidos')) {
      rodada++;
      if (rodada > 1) { ponte.parar(); return { ok: true, status: 200, json: async () => [] }; }
      return { ok: true, status: 200, json: async () => [{ id: 'abc123', url: 'https://pje.tjes.jus.br/pje/intercomunicacao', corpo: '<x/>', cabecalhos: { 'Content-Type': 'text/xml' } }] };
    }
    if (url.startsWith('https://pje.tjes.jus.br/')) return { status: 200, text: async () => '<ok/>' };
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
  ponte = rodarPonte({ servidor: 'https://crm.exemplo', token: 't', log: () => {}, aoMudar: (e) => estados.push(e), f });
  await ponte.terminou;
  assert.deepEqual(estados, ['conectada']);
  assert.ok(chamadas.some(([m, u]) => m === 'POST' && u === 'https://pje.tjes.jus.br/pje/intercomunicacao'));
  assert.ok(chamadas.some(([m, u]) => m === 'POST' && u === 'https://crm.exemplo/api/mni-ponte/respostas/abc123'));
});

test('endereço fora da lista do TJES não é chamado', async () => {
  const chamadas = [];
  let ponte;
  let rodada = 0;
  const f = async (url, init = {}) => {
    chamadas.push(url);
    if (url.includes('/api/mni-ponte/pedidos')) {
      rodada++;
      if (rodada > 1) { ponte.parar(); return { ok: true, status: 200, json: async () => [] }; }
      return { ok: true, status: 200, json: async () => [{ id: 'x1', url: 'https://site-qualquer.com/roubar', corpo: '', cabecalhos: {} }] };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  };
  ponte = rodarPonte({ servidor: 'https://crm.exemplo', token: 't', log: () => {}, f });
  await ponte.terminou;
  assert.ok(!chamadas.some((u) => u.startsWith('https://site-qualquer.com')));
});
