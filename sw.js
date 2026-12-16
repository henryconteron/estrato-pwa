/* Increment VERSION on every release that changes any shell file. */
const VERSION = 'v1.13.1';
// Scope-specific prefix: another PWA on the same origin keeps its own caches.
const PREFIX = 'estrato-' + encodeURIComponent(self.registration.scope) + '-';
const CACHE = PREFIX + VERSION;
const SHELL = ['./', './index.html','./estructural.js','./geologia.js','./campanas-drive.mjs','./campanas-ui.mjs','./recursos/qrcode-generator.mjs','./recursos/mapa-napo.json','./qgis/Estrato_Geologia_QGIS.zip', './interface.css', './recursos/arenisca-cuaderno.webp', './recursos/tipografia/gloock.woff2', './recursos/tipografia/dm-sans.woff2', './recursos/tipografia/simbolos.woff2', './manifest.webmanifest', './icon-192.png', './icon-512.png', './estrato-banner-v2.png', './estrato-logo-v2.png'];
const shellURL = path => new URL(path, self.registration.scope).href;
const shellRequest = path => new Request(shellURL(path), {cache: 'reload'});

async function missingFiles(cache) {
  const present = await Promise.all(SHELL.map(async path => (await cache.match(shellURL(path)))?.ok));
  return SHELL.filter((_, index) => !present[index]);
}

// A registered worker may outlive its data. Only the active worker repairs
// its own cache. Do not mix resources from a pending release.
let checking;
async function checkShell() {
  let cache = await caches.open(CACHE);
  const missing = await missingFiles(cache);
  if (!missing.length) return true;
  const index = await fetch(shellRequest('./index.html'));
  if (!index.ok || !(await index.text()).includes("const APP_VERSION='" + VERSION.slice(1) + "';")) return false;
  // WebKit puede conservar el nombre de una caché vacía que ya no acepta escrituras.
  // Solo se reemplaza esa caché de recursos. Los registros viven en IndexedDB.
  if (missing.length === SHELL.length && !(await cache.keys()).length) {
    await caches.delete(CACHE);
    cache = await caches.open(CACHE);
  }
  await cache.addAll(missing.map(shellRequest));
  return (await missingFiles(cache)).length === 0;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Bypass the HTTP cache so the new version contains the new files.
    await cache.addAll(SHELL.map(shellRequest));
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await Promise.all((await caches.keys()).filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
  if (event.data?.type === 'CHECK_SHELL' && event.ports[0]) {
    checking ??= checkShell().catch(() => false).finally(() => { checking = undefined; });
    event.waitUntil(checking.then(ok => event.ports[0].postMessage({ok, version: VERSION})));
  }
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Navigation always uses the same cached shell, including query strings.
    if (event.request.mode === 'navigate') {
      const shell = await cache.match(shellURL('./index.html')) || await cache.match(shellURL('./'));
      if (shell) return shell;
    }
    const cached = await cache.match(event.request);
    if (cached) return cached;
    return fetch(event.request);
  })());
});
