// Permite abrir la app sin internet
const CACHE = 'dominguez-store-v3';
const APP_FILES = ['./', './index.html', './manifest.json'];
const LIBRARY_HOSTS = ['cdn.tailwindcss.com', 'unpkg.com', 'cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];
// SDK de Firebase (solo los scripts de la librería, nunca los datos)
const isFirebaseLib = url => url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/');

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => Promise.allSettled(APP_FILES.map(file => cache.add(new Request(file, { cache: 'reload' })))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(names => Promise.all(names.filter(n => n.startsWith('dominguez-store-') && n !== CACHE).map(n => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

async function save(request, response) {
  if (response && (response.ok || response.type === 'opaque')) {
    const cache = await caches.open(CACHE);
    await cache.put(request, response.clone()).catch(() => {});
  }
}

// Archivos de la app: primero internet (para recibir actualizaciones); sin señal, la copia
async function appFile(event) {
  const request = event.request;
  const cache = await caches.open(CACHE);
  const copy = async () =>
    (await cache.match(request, { ignoreSearch: true })) ||
    (request.mode === 'navigate'
      ? (await cache.match('./index.html')) || (await cache.match('./'))
      : undefined);

  const network = fetch(request).then(async response => {
    await save(request, response);
    return response;
  });
  event.waitUntil(network.catch(() => {}));

  try {
    // Con señal muy débil no se queda esperando: a los 4 segundos usa la copia
    const slow = new Promise(resolve => setTimeout(async () => resolve(await copy()), 4000));
    return (await Promise.race([network, slow])) || (await network);
  } catch (e) {
    return (await copy()) || new Response(
      '<meta charset="utf-8"><meta name="viewport" content="width=device-width"><p style="font:18px sans-serif;padding:24px">Sin conexión. Abre la app una vez con internet.</p>',
      { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }
}

// Librerías y letras: primero la copia, y se renueva por detrás
async function libraryFile(event) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(event.request);
  const network = fetch(event.request).then(async response => {
    await save(event.request, response);
    return response;
  });
  event.waitUntil(network.catch(() => {}));
  return saved || network;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Lo de Firebase (datos, sesión, fotos) nunca pasa por aquí: firestore.googleapis.com,
  // firebasestorage.googleapis.com, identitytoolkit y securetoken no están en ninguna lista
  if (url.origin === self.location.origin) event.respondWith(appFile(event));
  else if (LIBRARY_HOSTS.includes(url.hostname) || isFirebaseLib(url)) event.respondWith(libraryFile(event));
});
