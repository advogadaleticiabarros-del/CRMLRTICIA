// 09/12/2026: o CRM parou de abrir neste computador (navegador e programa). O Chromium
// derrubava a página por mensagem inválida na Cache Storage (blink.mojom.CacheStorageCache),
// onde o service worker guardava a cópia do site. O sw.js deixou de usar a Cache Storage
// e apaga a cópia antiga ao ativar; continua só com o Web Push e o clique na notificação.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const sw = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const codigo = sw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

test('service worker não grava nem lê a Cache Storage', () => {
  assert.doesNotMatch(codigo, /\.put\(|\.addAll\(|\.add\(|caches\.match|caches\.open/);
  assert.doesNotMatch(codigo, /respondWith/, 'pedidos vão direto à rede, sem o service worker no meio');
});

test('ao ativar, apaga toda cópia antiga e assume as abas abertas', () => {
  assert.match(codigo, /addEventListener\('activate'/);
  assert.match(codigo, /caches\.keys\(\)/);
  assert.match(codigo, /caches\.delete\(/);
  assert.match(codigo, /clients\.claim\(\)/);
  assert.match(codigo, /skipWaiting\(\)/);
});

test('Web Push e clique na notificação continuam', () => {
  assert.match(codigo, /addEventListener\('push'/);
  assert.match(codigo, /showNotification\(/);
  assert.match(codigo, /addEventListener\('notificationclick'/);
});
