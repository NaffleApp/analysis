// Naffle Analysis offline support: keeps the page and its scripts on the device after one online visit.
// Team data (data/*.enc), version.json and GitHub uploads are never cached here — the page falls back to the
// games already saved in this browser when it can't reach them.
const CACHE = 'naffle-analysis-0.17';
const SHELL = './';
const LIBS = [
  'https://unpkg.com/react@18.2.0/umd/react.production.min.js',
  'https://unpkg.com/react-dom@18.2.0/umd/react-dom.production.min.js',
  'https://unpkg.com/@babel/standalone@7.23.10/babel.min.js',
  'https://cdn.tailwindcss.com/3.4.1',
];
const isLib = (url) => LIBS.includes(url) || url.startsWith('https://unpkg.com/') || url.startsWith('https://cdn.tailwindcss.com/');

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(async (c) => {
    await c.add(new Request(SHELL, { cache: 'reload' })).catch(() => {});
    await Promise.all(LIBS.map(u => c.match(u).then(hit => hit || fetch(new Request(u, { mode: 'no-cors' })).then(r => c.put(u, r))).catch(() => {})));
  }));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keep = await caches.open(CACHE);
    for (const k of await caches.keys()) {
      if (k === CACHE || !k.startsWith('naffle-analysis-')) continue;
      // carry the scripts over so an update made offline-capable devices never lose them
      const old = await caches.open(k);
      for (const u of LIBS) { const r = await old.match(u); if (r && !(await keep.match(u))) await keep.put(u, r); }
      await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // the page: network first (so updates arrive), saved copy when offline
  if (req.mode === 'navigate' || (url.origin === location.origin && /\/(index\.html)?$/.test(url.pathname) && url.pathname.startsWith(new URL(SHELL, self.registration.scope).pathname))) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      try {
        const r = await fetch(req);
        if (r.ok) c.put(SHELL, r.clone());
        return r;
      } catch (err) {
        return (await c.match(SHELL)) || (await c.match(req, { ignoreSearch: true })) || Response.error();
      }
    })());
    return;
  }
  // React / Babel / Tailwind: pinned versions, so the saved copy is always right
  if (isLib(req.url)) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match(req.url);
      if (hit) return hit;
      const r = await fetch(req);
      c.put(req.url, r.clone()).catch(() => {});
      return r;
    })());
  }
});
