// Meus Remédios: funciona sem internet e trata os botões da notificação.
const V = 'mr-v11';
const BASE = ['/pessoal/', '/pessoal/index.html', '/pessoal/manifest.json', '/pessoal/icon.svg', '/pessoal/icon-192.png', '/fonts/atkinson.woff2', '/img/meus-remedios.webp'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(BASE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('mr-') && k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(V).then((ca) => ca.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request).then((r) => r || caches.match('/pessoal/index.html'))));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const keys = (e.notification.data && e.notification.data.keys) || [];
  const acao = e.action || 'abrir';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => x.url.includes('/pessoal/'));
    if (acao !== 'abrir' && c) c.postMessage({ acao, keys });
    if (c) return c.focus();
    return self.clients.openWindow('/pessoal/index.html');
  }));
});
