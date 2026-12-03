import type { LngLat } from "../geo/distance";

/**
 * Phase 5 offline maps: work out which map tiles cover the trip, so the service worker can store them.
 * Standard "slippy map" tile maths (Web Mercator): https://wiki.openstreetmap.org/wiki/Slippy_map_tilenames
 */
export function lngLatToTile([lng, lat]: LngLat, z: number): [number, number] {
  const n = 2 ** z;
  const x = Math.floor(((lng + 180) / 360) * n);
  const r = (Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return [Math.min(n - 1, Math.max(0, x)), Math.min(n - 1, Math.max(0, y))];
}

/**
 * Tiles {z,x,y} covering the area around the given points, from zoom `minZoom` up to `maxZoom`,
 * padded by ~`padKm`. Stops adding zoom levels once `cap` would be exceeded (be kind to the free tile server).
 */
export function tilesFor(
  points: LngLat[],
  {
    minZoom = 10,
    maxZoom = 14,
    padKm = 1.5,
    cap = 1200,
  }: { minZoom?: number; maxZoom?: number; padKm?: number; cap?: number } = {},
): { z: number; x: number; y: number }[] {
  if (!points.length) return [];
  const lats = points.map((p) => p[1]);
  const lngs = points.map((p) => p[0]);
  const dLat = padKm / 111;
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const dLng = padKm / (111 * Math.cos((midLat * Math.PI) / 180));
  const sw: LngLat = [Math.min(...lngs) - dLng, Math.min(...lats) - dLat];
  const ne: LngLat = [Math.max(...lngs) + dLng, Math.max(...lats) + dLat];

  const out: { z: number; x: number; y: number }[] = [];
  for (let z = minZoom; z <= maxZoom; z++) {
    const [x0, y1] = lngLatToTile(sw, z);
    const [x1, y0] = lngLatToTile(ne, z);
    const level: { z: number; x: number; y: number }[] = [];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) level.push({ z, x, y });
    if (out.length + level.length > cap) break;
    out.push(...level);
  }
  return out;
}

/** For multi-city trips, cover each stop's neighbourhood instead of one giant box. */
export function tilesForStops(points: LngLat[], opts: Parameters<typeof tilesFor>[1] = {}) {
  const seen = new Map<string, { z: number; x: number; y: number }>();
  const cap = opts?.cap ?? 1200;
  // Small clusters: points within ~30 km of the first point in a group share one box.
  const groups: LngLat[][] = [];
  for (const p of points) {
    const g = groups.find((gr) => Math.abs(gr[0][0] - p[0]) < 0.35 && Math.abs(gr[0][1] - p[1]) < 0.3);
    if (g) g.push(p);
    else groups.push([p]);
  }
  for (const g of groups) {
    for (const t of tilesFor(g, { ...opts, cap: Math.max(50, Math.floor(cap / groups.length)) })) {
      seen.set(`${t.z}/${t.x}/${t.y}`, t);
    }
  }
  return [...seen.values()];
}
