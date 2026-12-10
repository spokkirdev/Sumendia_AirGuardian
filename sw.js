// Service worker: tras la primera visita, la web funciona sin conexión. Solo se registra en la
// versión compilada (tools/build.py rellena VERSION y PRECACHE y marca index.html con
// <meta name="ag-build">); en web/ (desarrollo) main.js no lo registra.
//
//   · Recursos con huella (?v=…): inmutables → primero la caché.
//   · Páginas: primero la red (para ver siempre la última versión) y, sin conexión, la copia guardada.
//   · Resto (p. ej. data/model.json): red y, sin conexión, caché.
// Al activar una versión nueva se borran las cachés de las anteriores.
const VERSION = '__AG_VERSION__';
const PRECACHE = /* __AG_PRECACHE__ */ [];
const CACHE = `ag-${VERSION}`;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ag-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const store = (req, res) => {
  if (res.ok && res.type === 'basic') {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(req, copy));
  }
  return res;
};

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // la web no pide nada a terceros (CSP)
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => store('./', res)).catch(() => caches.match('./')));
    return;
  }
  if (url.searchParams.has('v')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => store(req, res))));
    return;
  }
  e.respondWith(fetch(req).then((res) => store(req, res)).catch(() => caches.match(req)));
});
