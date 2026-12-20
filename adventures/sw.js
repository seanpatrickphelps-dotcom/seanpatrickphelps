// Phelps Adventures shell cache. Never cache /api/* — those responses are private family data.
const VERSION = "adventures-v11";
const SHELL = [
  "/adventures",
  "/adventures/",
  "/adventures/index.html",
  "/adventures/adventures.css",
  "/adventures/adventures.js",
  "/adventures/manifest.webmanifest",
  "/adventures/icon-192.png",
  "/adventures/icon-512.png",
  "/adventures/icon-512-maskable.png",
  "/adventures/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

function isPrivateApi(url) {
  return url.pathname === "/api/adventures" || url.pathname.startsWith("/api/adventures");
}

function isAdventuresShell(url) {
  return url.pathname === "/adventures" || url.pathname === "/adventures/" || url.pathname.startsWith("/adventures/");
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (isPrivateApi(url) || url.pathname.startsWith("/api/")) return;
  if (!isAdventuresShell(url)) return;

  const isDocument = event.request.mode === "navigate" || url.pathname === "/adventures" || url.pathname === "/adventures/" || url.pathname.endsWith(".html");
  if (isDocument) {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((cache) => cache.put("/adventures/index.html", copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match("/adventures/index.html").then((hit) => hit || caches.match("/adventures"))),
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((hit) => {
      const fetched = fetch(event.request).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((cache) => cache.put(event.request, copy)).catch(() => {});
        }
        return res;
      }).catch(() => hit);
      return hit || fetched;
    }),
  );
});
