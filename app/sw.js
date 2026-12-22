// Cuidar Junto: guarda o app no aparelho para abrir mesmo sem internet.
const V = 'cj-v22';
const BASE = ['/', '/index.html', '/conta.js', '/conta.js?v=15', '/instalar.js', '/manifest.json', '/icon.svg', '/icon-192.png', '/fonts/atkinson.woff2', '/img/boas-vindas.webp'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(BASE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin !== location.origin && !u.hostname.endsWith('jsdelivr.net') && !u.hostname.endsWith('cdnjs.cloudflare.com')) return;
  if (u.pathname === '/config.js' || u.origin === location.origin) {
    // rede primeiro, cópia guardada se estiver sem internet
    e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(V).then((ca) => ca.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then((r) => r || caches.match('/'))));
  } else {
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((n) => { const c = n.clone(); caches.open(V).then((ca) => ca.put(e.request, c)); return n; })));
  }
});
// tocar na notificação abre (ou traz para a frente) o app
self.addEventListener('notificationclick', (e) => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => { for (const c of cs) if ('focus' in c) return c.focus(); return self.clients.openWindow('/'); })); });
// aviso que chega do servidor mesmo com o app fechado (lembrete do remédio, dose sem marcar)
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Cuidar Junto', { body: d.body || '', tag: d.tag || 'cj', renotify: true, requireInteraction: !!d.fixo, silent: false, vibrate: [300, 150, 300, 150, 300], icon: '/icon-192.png', badge: '/icon-192.png', data: { url: '/' } }));
});
