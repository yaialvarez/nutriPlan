/*
 * Service worker: permite abrir la app sin conexión (por ejemplo en el súper).
 * - Páginas: red primero y, si no hay conexión, la última copia guardada.
 * - Resto (JS/CSS con hash, iconos, fotos de productos): caché primero.
 * Los datos van dentro del JS cifrado, así que la caché no guarda nada en claro.
 */
const CACHE = 'portal-v3';
const IMG_CACHE = 'portal-img-v1';
const MAX_IMAGENES = 80;
const PRECACHE = ['./', './index.html', './theme.js', './manifest.webmanifest', './favicon.svg'];

async function limitarCache(cache, max) {
  const keys = await cache.keys();
  if (keys.length > max) {
    await Promise.all(keys.slice(0, keys.length - max).map((k) => cache.delete(k)));
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE && k !== IMG_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // La sincronización con GitHub siempre va a la red
  if (url.hostname === 'api.github.com' || url.hostname === 'gist.githubusercontent.com') return;

  if (request.mode === 'navigate') {
    // Saltar la caché HTTP (GitHub Pages da 10 min) para ver el menú recién publicado
    event.respondWith(
      fetch(request.url, { cache: 'no-cache', credentials: 'same-origin' })
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put('./index.html', copy));
          return response;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  if (request.destination === 'image' && url.origin !== self.location.origin) {
    event.respondWith(
      caches.open(IMG_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request).then((response) => {
            if (response.ok || response.type === 'opaque') {
              const copy = response.clone();
              cache.put(request, copy).then(() => limitarCache(cache, MAX_IMAGENES));
            }
            return response;
          });
        })
      )
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.open(CACHE).then((cache) =>
      cache.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            cache.put(request, copy);
          }
          return response;
        });
      })
    )
  );
});
