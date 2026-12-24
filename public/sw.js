// Funciona sem rede: guarda a app; os dados dos livros já estão no aparelho.
const CACHE = 'exlibris-v2';
self.addEventListener('install', (e) => { self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const sameOrigin = url.origin === location.origin;
  const isAsset = sameOrigin || /fonts\.(googleapis|gstatic)\.com|books\.google|covers\.openlibrary/.test(url.host);
  if (!isAsset) return; // pedidos à IA e às pesquisas vão sempre à rede
  // Rede primeiro para a app (apanha atualizações), cache se estiver sem rede.
  e.respondWith(
    // A página em si nunca vem da cache do navegador: assim as atualizações chegam logo
    (e.request.mode === 'navigate' ? fetch(e.request.url, { cache: 'no-store' }) : fetch(e.request)).then((r) => {
      if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(CACHE).then((ca) => ca.put(e.request, c)); }
      return r;
    }).catch(() => caches.match(e.request).then((m) => m || (e.request.mode === 'navigate' ? caches.match('./index.html') : undefined)))
  );
});
