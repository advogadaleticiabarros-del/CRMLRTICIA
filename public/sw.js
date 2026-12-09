/* Service worker do CRM — instalação (PWA), Web Push (app fechado) e clique em notificação.
   v4 (09/12/2026): NÃO usa mais a Cache Storage. A cópia do site que ele guardava fez o
   Chromium derrubar a página (mensagem inválida em blink.mojom.CacheStorageCache): o CRM
   ficava com a tela vazia no navegador e no programa para Windows. Agora os pedidos vão
   direto à rede e, ao ativar, ele apaga qualquer cópia antiga. Ver o runbook. */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .catch(() => {})
      .then(() => self.clients.claim())
  );
});

// Web Push: alerta do servidor (chega mesmo com o app fechado)
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  const title = d.title || 'CRM Jurídico';
  const opts = {
    body: d.body || '',
    icon: '/logo.png',
    badge: '/logo.png',
    tag: d.tag || undefined,
    data: { url: d.url || '/' },
  };
  e.waitUntil(self.registration.showNotification(title, opts));
});

// Clique na notificação → foca a janela do app (ou abre a URL)
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cls) => {
      for (const c of cls) { if ('focus' in c) { c.navigate && c.navigate(url); return c.focus(); } }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    })
  );
});
