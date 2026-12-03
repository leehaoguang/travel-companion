import type { LngLat } from "../geo/distance";
import type { Itinerary } from "../itinerary/schema";
import { tilesForStops } from "./tiles";

/** Is the offline service worker running (production builds only)? */
export async function offlineReady() {
  if (!("serviceWorker" in navigator)) return false;
  const reg = await navigator.serviceWorker.getRegistration();
  return Boolean(reg?.active);
}

/**
 * "Save for offline": fetch this page, the map style and the map tiles around every stop; the service worker
 * (public/sw.js) stores each response as it passes through. Returns how many tiles were saved.
 */
export async function saveForOffline(
  it: Itinerary,
  styleUrl: string,
  onProgress: (done: number, total: number) => void,
): Promise<{ saved: number; total: number }> {
  // The page itself (and its data), so it opens offline.
  await fetch(window.location.href, { credentials: "include" }).catch(() => null);

  // Style → TileJSON → versioned tile URL template, e.g. .../planet/20261122_…/{z}/{x}/{y}.pbf
  const style = await (await fetch(styleUrl)).json();
  const src = style.sources?.openmaptiles;
  const tileJson = src?.url ? await (await fetch(src.url)).json() : src;
  const template: string | undefined = tileJson?.tiles?.[0];
  if (!template) throw new Error("Couldn't read the map style");
  const maxZoom = Math.min(14, tileJson.maxzoom ?? 14);
  if (style.sprite) {
    for (const ext of [".json", ".png", "@2x.json", "@2x.png"]) await fetch(`${style.sprite}${ext}`).catch(() => null);
  }

  const points = it.days.flatMap((d) => d.places.map((p) => p.coords).filter((c): c is LngLat => c !== null));
  const tiles = tilesForStops(points.length ? points : it.center ? [it.center] : [], { maxZoom });
  let done = 0;
  let saved = 0;
  const queue = [...tiles];
  // 6 at a time: polite to the free tile server, still quick.
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let t = queue.shift(); t; t = queue.shift()) {
        const url = template.replace("{z}", String(t.z)).replace("{x}", String(t.x)).replace("{y}", String(t.y));
        const ok = await fetch(url)
          .then((r) => r.ok)
          .catch(() => false);
        if (ok) saved++;
        onProgress(++done, tiles.length);
      }
    }),
  );
  return { saved, total: tiles.length };
}
