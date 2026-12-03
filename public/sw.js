// Travel Companion service worker (Phase 5: works offline on the trip).
// Plain JavaScript, no build step. What it does:
//  - App code (/_next/static, immutable): cache-first.
//  - Map tiles, fonts and sprites from OpenFreeMap: cache-first (they're versioned); styles/TileJSON: stale-while-revalidate.
//  - Pages you've opened (/, /plan, /trips/...): network-first, falling back to the saved copy when offline.
//  - Never touches /api, /auth, sign-in or Supabase: those always go to the network.
const VERSION = "v1";
const APP = `tc-app-${VERSION}`;
const PAGES = `tc-pages-${VERSION}`;
const TILES = `tc-tiles-${VERSION}`;
const MAX_PAGES = 40;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([APP, PAGES, TILES]);
      for (const key of await caches.keys()) if (key.startsWith("tc-") && !keep.has(key)) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

async function cacheFirst(cacheName, request) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

async function staleWhileRevalidate(cacheName, request) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  const network = fetch(request)
    .then((res) => {
      if (res.ok) cache.put(request, res.clone());
      return res;
    })
    .catch(() => hit);
  return hit ?? network;
}

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(key);
}

async function networkFirst(request) {
  const cache = await caches.open(PAGES);
  try {
    const res = await fetch(request);
    if (res.ok && res.type === "basic") {
      await cache.put(request, res.clone());
      trim(PAGES, MAX_PAGES);
    }
    return res;
  } catch (err) {
    const hit = await cache.match(request, { ignoreVary: true });
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (url.hostname === "tiles.openfreemap.org") {
    const versioned = /\.(pbf|png|webp|jpg)$/.test(url.pathname) || url.pathname.includes("/fonts/");
    event.respondWith(versioned ? cacheFirst(TILES, request) : staleWhileRevalidate(TILES, request));
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/") || url.pathname.startsWith("/login"))
    return;

  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/maplibre/") ||
    url.pathname === "/icon.svg"
  ) {
    event.respondWith(cacheFirst(APP, request));
    return;
  }
  const isPage = request.mode === "navigate" || request.headers.get("RSC") === "1" || url.searchParams.has("_rsc");
  if (
    isPage &&
    (url.pathname === "/" ||
      url.pathname === "/plan" ||
      url.pathname.startsWith("/trips") ||
      url.pathname.startsWith("/preview"))
  ) {
    event.respondWith(networkFirst(request));
  }
});
