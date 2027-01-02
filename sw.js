/* VEXOR 3D — Service Worker */
const VERSION = 'vexor-v5';
const SHELL = `${VERSION}-shell`;
const RUNTIME = `${VERSION}-runtime`;
const PRECACHE = [
  '/', '/offline.html', '/vexor-engine.js?v=4', '/pwa.js', '/manifest.webmanifest',
  '/favicon.svg?v=3', '/favicon.png?v=3', '/logo-vexor.svg', '/logo-vexor-light.svg',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-maskable-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(SHELL).then((c) => Promise.all(PRECACHE.map((u) => c.add(u).catch(() => {}))))
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)));
    if (self.registration.navigationPreload) { try { await self.registration.navigationPreload.enable(); } catch (_) {} }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // Nunca cachear API, Admin, Studio ou redirect /vinco (licença/IP validada no servidor em tempo real)
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/admin') || url.pathname.startsWith('/studio') || url.pathname.startsWith('/vinco')) return;

  // Páginas: rede primeiro, cache como reserva, página offline por último
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const pre = await e.preloadResponse;
        const res = pre || await fetch(req);
        const cc = (res && res.headers && res.headers.get('cache-control')) || '';
        if (res && res.ok && !res.redirected && !/no-store/i.test(cc)) {
          const c = await caches.open(RUNTIME); c.put(req, res.clone());
        }
        return res;
      } catch (_) {
        return (await caches.match(req, { ignoreSearch: true })) ||
               (await caches.match('/')) ||
               (await caches.match('/offline.html'));
      }
    })());
    return;
  }

  // Arquivos estáticos: usa cache e atualiza em segundo plano
  e.respondWith((async () => {
    const cached = await caches.match(req);
    const net = fetch(req).then((res) => {
      if (res && res.ok) caches.open(RUNTIME).then((c) => c.put(req, res.clone()));
      return res;
    }).catch(() => cached);
    return cached || net;
  })());
});
