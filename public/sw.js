// Offline cache: precache the shell, then cache-first for same-origin GETs
// (hashed assets are immutable), network-first for navigations.
const CACHE = "plateplex-v1";
const SHELL = ["./", "manifest.webmanifest", "icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function store(request, response) {
  if (response && response.ok && response.type === "basic") {
    const cache = await caches.open(CACHE);
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (
    request.method !== "GET" ||
    new URL(request.url).origin !== self.location.origin
  )
    return;
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((r) => store(request, r))
        .catch(
          async () =>
            (await caches.match(request)) || (await caches.match("./")),
        ),
    );
    return;
  }
  event.respondWith(
    caches
      .match(request)
      .then((hit) => hit || fetch(request).then((r) => store(request, r))),
  );
});
