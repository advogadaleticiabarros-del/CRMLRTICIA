// "Unexpected token '<', "<html> <h"... is not valid JSON" (17/12/2026): durante a
// reinicialização de uma publicação o nginx devolve a página 502 em HTML; a tela
// tentava ler como JSON e mostrava o erro técnico do navegador.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync('public/app.js', 'utf8').split(String.fromCharCode(13)).join('');
const ini = src.indexOf('async function api(path');
const fim = src.indexOf('\n}\n', ini) + 2;
const codigoApi = src.slice(ini, fim);

const HTML_502 = '<html>\r\n<head><title>502 Bad Gateway</title></head>\r\n<body><center><h1>502 Bad Gateway</h1></center></body></html>';
const resposta = (status, corpo) => ({
  status, ok: status >= 200 && status < 300, headers: { get: () => null },
  text: async () => corpo,
  json: async () => JSON.parse(corpo),
});

function montar(sequencia) {
  const chamadas = [];
  const erros = [];
  const ctx = {
    API: '', TOKEN: 't', USER: { id: 1 }, API_ESPERA_REINICIO_MS: 1, setTimeout, JSON,
    localStorage: { getItem: () => 't', setItem: () => {}, removeItem: () => {} },
    fetch: async (url, init) => {
      chamadas.push(`${(init.method || 'GET').toUpperCase()} ${url}`);
      const r = sequencia[Math.min(chamadas.length - 1, sequencia.length - 1)];
      if (r instanceof Error) throw r;
      return r;
    },
    logout: () => {}, mostrarAceiteTermos: () => {}, enviarErroTela: (m) => erros.push(m),
    location: { reload: () => {} },
  };
  vm.createContext(ctx);
  vm.runInContext(`${codigoApi}; this.api = api;`, ctx);
  return { ctx, chamadas, erros };
}

test('leitura durante a reinicialização: espera, tenta de novo e devolve os dados', async () => {
  const m = montar([resposta(502, HTML_502), resposta(502, HTML_502), resposta(200, '{"ok":true}')]);
  assert.deepEqual(await m.ctx.api('/api/andamentos/termometro'), { ok: true });
  assert.equal(m.chamadas.length, 3);
  assert.deepEqual(m.erros, [], 'reinicialização não vira relatório de erro da tela');
});

test('leitura com o servidor fora por muito tempo: para e mostra mensagem clara, sem o erro técnico', async () => {
  const m = montar([resposta(502, HTML_502)]);
  await assert.rejects(() => m.ctx.api('/api/andamentos/resumo'), (e) => {
    assert.doesNotMatch(e.message, /Unexpected token|JSON/);
    assert.match(e.message, /sendo atualizado/);
    assert.equal(e.status, 502);
    return true;
  });
  assert.equal(m.chamadas.length, 4, '1 pedido + 3 novas tentativas, não infinito');
});

test('ação (POST) durante a reinicialização não é repetida sozinha e avisa para conferir', async () => {
  const m = montar([resposta(502, HTML_502), resposta(200, '{"ok":true}')]);
  await assert.rejects(() => m.ctx.api('/api/processes/85/sync', { method: 'POST' }), /pode não ter terminado/);
  assert.deepEqual(m.chamadas, ['POST /api/processes/85/sync'], 'sincronizar/salvar nunca é enviado duas vezes');
});

test('sem conexão (fetch falha) numa leitura: tenta de novo; numa ação, não', async () => {
  const sem = new TypeError('Failed to fetch');
  const leitura = montar([sem, resposta(200, '{"ok":1}')]);
  assert.deepEqual(await leitura.ctx.api('/api/x'), { ok: 1 });
  const acao = montar([sem]);
  await assert.rejects(() => acao.ctx.api('/api/x', { method: 'PUT' }), /Sem conexão com o CRM/);
  assert.equal(acao.chamadas.length, 1);
});

test('erro 503 do próprio CRM (com JSON) continua mostrando a mensagem dele, sem repetir', async () => {
  const m = montar([resposta(503, '{"error":"O mapa da API não está disponível neste servidor."}')]);
  await assert.rejects(() => m.ctx.api('/api/claude/rotas'), /mapa da API/);
  assert.equal(m.chamadas.length, 1);
});

test('resposta 200 que não é JSON: mensagem clara, sem o erro técnico', async () => {
  const m = montar([resposta(200, '<html>login</html>')]);
  await assert.rejects(() => m.ctx.api('/api/x'), (e) => !/Unexpected token/.test(e.message));
});
