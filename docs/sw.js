// App-shell cache: the app opens offline; API calls (Claude, or a local model's server) always go to the network.
const CACHE = 'ruvet-v14';
const SHELL = [
  './', 'index.html', 'styles.css', 'lint.js', 'offline.js', 'local.js', 'app.js', 'backend-api.js', 'demo.js', 'vendor/anthropic.js', 'manifest.webmanifest',
  'fonts/fonts.css', 'fonts/OFL.txt', ...['inter', 'space-grotesk', 'jetbrains-mono'].flatMap((f) => [`fonts/${f}-latin.woff2`, `fonts/${f}-latin-ext.woff2`]),
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'data/danbooru-tags.txt',
  ...['core', 'description', 'booru_shared', 'tag', 'hybrid', 'critic'].map((n) => `prompts/sapphire/${n}.txt`),
];

// The shell's addresses, to keep the runtime cache to these files (not every page of the site the app is served from).
const SHELL_URLS = new Set(SHELL.map((u) => new URL(u, location).href));

self.addEventListener('install', (e) => {
  // cache: 'reload' skips the HTTP cache, so a new version never installs a stale copy of a file.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // Only this app's old caches: others on the same origin (another app on the same GitHub Pages site) are left alone.
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ruvet-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Network first so updates show up immediately; cache is the offline fallback.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const shell = SHELL_URLS.has(url.origin + url.pathname);
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        // waitUntil keeps the worker alive until the copy is stored.
        if (res.ok && shell) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r ?? Response.error())),
  );
});
