// AgriLens service worker: keeps the app shell available offline.
// Farm data and photos (/api/*) are never cached, because they are private.
const CACHE = "agrilens-shell-v12";
const SHELL = [
  "/",
  "/styles.css",
  "/app.js",
  "/i18n.js",
  "/i18n/keys.js",
  "/config.js",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // fonts etc. go straight to the network
  if (url.pathname.startsWith("/api/")) return; // never cache private data

  // Opening the app: show the saved page instantly (so the app opens even while the server
  // is still waking up), and refresh the saved copy in the background.
  // Only a genuine app page is saved, never a host's "waking up" page or an error.
  if (req.mode === "navigate") {
    event.respondWith(
      caches.match("/").then((cached) => {
        const refresh = fetch(req)
          .then(async (res) => {
            if (res.ok) {
              const text = await res.clone().text();
              if (text.includes('id="app"')) {
                const c = await caches.open(CACHE);
                await c.put("/", new Response(text, { headers: { "Content-Type": "text/html; charset=utf-8" } }));
              }
            }
            return res;
          })
          .catch(() => cached);
        return cached || refresh;
      })
    );
    return;
  }

  // Scripts, styles and icons: show the saved copy now, refresh it in the background.
  event.respondWith(
    caches.match(req).then((cached) => {
      const refresh = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || refresh;
    })
  );
});
