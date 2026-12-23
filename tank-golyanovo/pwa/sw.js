// Офлайн-копия игры. Список файлов и версию подставляет сборка (vite.config.ts).
// На том же адресе github.io живут и другие сайты, поэтому чужие кэши не трогаем.
const PREFIX = 'tank-golyanovo-';
const CACHE = PREFIX + '__VERSION__';
const FILES = __FILES__;

const save = async () => {
  const cache = await caches.open(CACHE);
  const have = await Promise.all(FILES.map((f) => cache.match(f)));
  const missing = FILES.filter((_, i) => !have[i]);
  if (missing.length) await cache.addAll(missing.map((f) => new Request(f, { cache: 'reload' })));
};
const cached = async (key) => (await caches.open(CACHE)).match(key, { ignoreSearch: true, ignoreVary: true });

self.addEventListener('install', (e) => e.waitUntil(save().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

// Страница: сначала сеть, чтобы обновления приходили сами. Нет ответа за 3 секунды — берём копию.
const page = async (req) => {
  const net = fetch(req, { cache: 'no-cache' });
  net.catch(() => {});
  const copy = await cached('./index.html');
  if (!copy) return net;
  const late = new Promise((ok) => setTimeout(ok, 3000, copy));
  return Promise.race([net.then((r) => (r.ok ? r : copy), () => copy), late]);
};

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  if (request.mode === 'navigate') {
    e.respondWith(page(request));
    e.waitUntil(save().catch(() => {})); // если браузер или соседний сайт стёр копию, собираем заново
  } else {
    e.respondWith(cached(request).then((r) => r || fetch(request)));
  }
});
