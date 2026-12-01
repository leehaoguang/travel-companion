import { Redis } from "@upstash/redis";
import { distanceKm, type LngLat } from "./distance";

/**
 * Geocoding = turning a place name into map coordinates.
 *
 * Free, key-less OpenStreetMap geocoders, tried in order:
 *  1. Photon (photon.komoot.io): fast, but a shared public server that rate-limits bursts.
 *     If it errors we stop using it for a few minutes (a tiny "circuit breaker").
 *  2. Nominatim (nominatim.openstreetmap.org): OSM's official geocoder. Strict policy:
 *     max 1 request/second + an identifying User-Agent, so requests go through a queue.
 * Results are cached for 30 days (Upstash Redis + memory) so popular places are looked up once.
 * Errors are never cached: only a genuine "not found" is.
 */
const USER_AGENT = "travel-companion/0.1 (+https://github.com/leehaoguang/travel-companion)";
const CACHE_TTL_S = 60 * 60 * 24 * 30;

export type GeoHit = { coords: LngLat; osmId: string | null; label: string; source: "photon" | "nominatim" };
type Fetch = typeof fetch;

// ---------- cache ----------
const memory = new Map<string, GeoHit | null>();
const redis = process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN ? Redis.fromEnv() : null;

async function cached(key: string, load: () => Promise<GeoHit | null>): Promise<GeoHit | null> {
  if (memory.has(key)) return memory.get(key) ?? null;
  const rkey = `geo:v4:${key}`; // bump the version when lookup logic changes
  try {
    const hit = await redis?.get<GeoHit | "none">(rkey);
    if (hit !== undefined && hit !== null) {
      const value = hit === "none" ? null : hit;
      memory.set(key, value);
      return value;
    }
  } catch {
    // cache is best-effort
  }
  const value = await load(); // throws on provider errors → nothing cached
  memory.set(key, value);
  redis?.set(rkey, value ?? "none", { ex: CACHE_TTL_S }).catch(() => {});
  return value;
}

// ---------- Photon ----------
let photonDownUntil = 0;
const PHOTON_COOLDOWN_MS = 5 * 60 * 1000;

type PhotonFeature = {
  geometry: { coordinates: [number, number] };
  properties: { osm_type?: string; osm_id?: number; name?: string; city?: string; state?: string; country?: string };
};

async function photon(params: Record<string, string>, fetchImpl: Fetch): Promise<GeoHit[]> {
  if (Date.now() < photonDownUntil) throw new Error("photon cooling down");
  const url = `https://photon.komoot.io/api/?${new URLSearchParams({ lang: "en", limit: "5", ...params })}`;
  try {
    const res = await fetchImpl(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(`Photon ${res.status}`);
    const json = (await res.json()) as { features?: PhotonFeature[] };
    return (json.features ?? []).map((f) => ({
      coords: f.geometry.coordinates,
      osmId: f.properties.osm_type && f.properties.osm_id ? `${f.properties.osm_type}${f.properties.osm_id}` : null,
      label: [f.properties.name, f.properties.city ?? f.properties.state, f.properties.country]
        .filter(Boolean)
        .join(", "),
      source: "photon" as const,
    }));
  } catch (e) {
    photonDownUntil = Date.now() + PHOTON_COOLDOWN_MS;
    throw e;
  }
}

// ---------- Nominatim (1 request / second) ----------
let nominatimQueue: Promise<unknown> = Promise.resolve();
let NOMINATIM_GAP_MS = 1100;

type NominatimRow = { lat: string; lon: string; osm_type?: string; osm_id?: number; display_name?: string };

function nominatim(params: Record<string, string>, fetchImpl: Fetch): Promise<GeoHit[]> {
  const run = async () => {
    const qs = new URLSearchParams({ format: "jsonv2", limit: "3", "accept-language": "en", ...params });
    const res = await fetchImpl(`https://nominatim.openstreetmap.org/search?${qs}`, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`Nominatim ${res.status}`);
    const rows = (await res.json()) as NominatimRow[];
    return rows.map((r) => ({
      coords: [Number(r.lon), Number(r.lat)] as LngLat,
      osmId: r.osm_type && r.osm_id ? `${r.osm_type[0]?.toUpperCase()}${r.osm_id}` : null,
      label: r.display_name ?? "",
      source: "nominatim" as const,
    }));
  };
  const result = nominatimQueue.then(run, run);
  // The next request starts ≥1.1 s after this one finishes, success or not.
  const gap = () => new Promise((r) => setTimeout(r, NOMINATIM_GAP_MS));
  nominatimQueue = result.then(gap, gap);
  return result;
}

// ---------- public API ----------

/** Try each provider in order; an error moves on to the next. Throws only if every provider failed. */
async function firstHit(attempts: Array<() => Promise<GeoHit | undefined>>): Promise<GeoHit | null> {
  let failures = 0;
  for (const attempt of attempts) {
    try {
      const hit = await attempt();
      if (hit) return hit;
    } catch {
      failures++;
    }
  }
  if (failures === attempts.length) throw new Error("all geocoders failed");
  return null;
}

/** Find the centre of a destination like "Kyoto, Japan". */
export function geocodeDestination(destination: string, fetchImpl: Fetch = fetch) {
  return cached(`dest:${destination.toLowerCase()}`, () =>
    firstHit([
      async () => (await photon({ q: destination, limit: "1" }, fetchImpl))[0],
      async () => (await nominatim({ q: destination, limit: "1" }, fetchImpl))[0],
    ]),
  );
}

const GENERIC_SUFFIX =
  /\s+(restaurant|dining room|cafe|café|coffee|bar|hawker (centre|center)|food court|eatery|kitchen|bistro)$/i;

/**
 * Names the AI writes vs. names on OpenStreetMap often differ by a subtitle or a generic word:
 * "Cheong Fatt Tze - The Blue Mansion" → "Cheong Fatt Tze"; "Kebaya Dining Room" → "Kebaya".
 * Returns the original name first, then up to two simpler variants.
 */
export function nameVariants(name: string): string[] {
  const out = [name.trim()];
  const noSubtitle = name.split(/\s+[-–—:|]\s+|\s*\(/)[0]?.trim();
  if (noSubtitle && noSubtitle.length >= 3) out.push(noSubtitle);
  const noGeneric = (noSubtitle || name).replace(GENERIC_SUFFIX, "").trim();
  if (noGeneric.length >= 3) out.push(noGeneric);
  return [...new Set(out)].slice(0, 3);
}

/**
 * Find a named place near the destination. Results further than `maxKm` from the centre are rejected,
 * so "Central Station" in Kyoto can't land in Sydney. Simpler name variants are only tried if the
 * full name finds nothing (each extra try costs a request to a shared free service).
 */
export function geocodePlace(
  name: string,
  destination: string,
  center: LngLat | null,
  {
    maxKm = 80,
    near = null,
    nearKm = 30,
    fetchImpl = fetch,
  }: { maxKm?: number; near?: LngLat | null; nearKm?: number; fetchImpl?: Fetch } = {},
) {
  const area = destination.split(",")[0]?.trim() || destination;
  // Search around the AI's own estimate for this place when we have one (essential for multi-city trips,
  // where the destination's centre can be hundreds of km away), else around the destination.
  const anchor = near ?? center;
  const bias: Record<string, string> = anchor ? { lon: String(anchor[0]), lat: String(anchor[1]) } : {};
  const box: Record<string, string> = anchor
    ? { viewbox: [anchor[0] - 0.5, anchor[1] + 0.5, anchor[0] + 0.5, anchor[1] - 0.5].join(","), bounded: "1" }
    : {};
  // Accept a result close to the AI's estimate, or close to the destination centre.
  const ok = (h: GeoHit) =>
    (!near && !center) ||
    (near !== null && distanceKm(near, h.coords) <= nearKm) ||
    (center !== null && distanceKm(center, h.coords) <= maxKm);
  const nearKey = near ? `@${near[0].toFixed(1)},${near[1].toFixed(1)}` : "";
  return cached(`place:${name.toLowerCase()}|${destination.toLowerCase()}${nearKey}`, async () => {
    let lastError: unknown = null;
    let anyAnswer = false;
    for (const variant of nameVariants(name)) {
      try {
        const hit = await firstHit([
          async () => (await photon({ q: `${variant}, ${area}`, ...bias }, fetchImpl)).find(ok),
          async () => (await nominatim({ q: variant, ...box }, fetchImpl)).find(ok),
        ]);
        anyAnswer = true;
        if (hit) return hit;
      } catch (e) {
        lastError = e;
      }
    }
    // Only a clean "nothing found" is cacheable; if every attempt errored, let the caller retry later.
    if (!anyAnswer) throw lastError ?? new Error("all geocoders failed");
    return null;
  });
}

/** Run async work over items with at most `limit` in flight. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

/** Test helper: reset provider state between tests (and optionally shorten the Nominatim gap). */
export function __resetGeoState({ nominatimGapMs = 1100 }: { nominatimGapMs?: number } = {}) {
  memory.clear();
  photonDownUntil = 0;
  nominatimQueue = Promise.resolve();
  NOMINATIM_GAP_MS = nominatimGapMs;
}
