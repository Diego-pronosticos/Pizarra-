/* Service worker de la Pizarra de Pronósticos.
   - La página y los datos: primero la red (para tener siempre lo último) y, sin conexión, la última copia guardada.
   - Iconos y tipografías: primero la copia guardada (no cambian).
   - Las consultas en directo a ESPN no pasan por aquí: si no hay red, simplemente no hay directo. */
const VERSION = 'pizarra-v11';
const SHELL = ['./', './index.html', './cuenta.js', './estadisticas.js', './privacidad.html', './instalar.html', './icons/qr-instalar.png', './manifest.webmanifest', './icons/pz2-192.png', './icons/pz2-512.png', './icons/pz2-apple-180.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  try {
    const res = await fetch(req, { cache: 'no-store' });
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) {
      // marca la respuesta para que la página sepa que son datos guardados (sin conexión)
      const h = new Headers(hit.headers); h.set('X-Pizarra-Cache', '1');
      return new Response(await hit.blob(), { status: hit.status, statusText: hit.statusText, headers: h });
    }
    if (req.mode === 'navigate') {
      const shell = await cache.match('./index.html');
      if (shell) return shell;
    }
    throw err;
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
  return res;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.endsWith('espn.com')) return;                       // directo: siempre a la red
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') { e.respondWith(cacheFirst(req)); return; }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/icons/')) { e.respondWith(cacheFirst(req)); return; }
  e.respondWith(networkFirst(req));                                    // página, data.json, escudos
});
