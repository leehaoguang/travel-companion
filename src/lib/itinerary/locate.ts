import { distanceKm, type LngLat } from "../geo/distance";
import { geocodeDestination, geocodePlace, mapLimit } from "../geo/geocode";
import { estimateTotal, type Itinerary, type ItineraryInput, type Place } from "./schema";

const CITY_KM = 80;
const MAX_REGION_KM = 1500;

/**
 * How far from the destination centre a place may plausibly be. A city trip keeps 80 km; a trip whose
 * stops are spread out (e.g. "Japan: Tokyo, Kyoto, Osaka") widens to cover them, up to 1,500 km.
 * Uses the 80th percentile of the AI's own estimates, so one hallucinated far-away place can't widen it.
 */
export function plausibleRadiusKm(center: LngLat | null, estimates: LngLat[]): number {
  if (!center || estimates.length === 0) return CITY_KM;
  const d = estimates.map((e) => distanceKm(center, e)).sort((a, b) => a - b);
  const p80 = d[Math.min(d.length - 1, Math.floor(d.length * 0.8))];
  return Math.min(MAX_REGION_KM, Math.max(CITY_KM, p80 * 1.25));
}
/** Total time we'll spend verifying places. Long trips (40+ stops) must still answer well inside the
 * serverless time limit; anything not verified in time falls back to the AI's estimate. */
export const GEOCODE_BUDGET_MS = 20_000;

/** Resolve to `fallback` if `p` hasn't settled within `ms` (the work keeps going and still fills the cache). */
function within<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  if (ms <= 0) return Promise.resolve(fallback);
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(fallback), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      () => {
        clearTimeout(t);
        resolve(fallback);
      },
    );
  });
}

/**
 * Turn the AI's itinerary into one with map coordinates.
 * Each place: OpenStreetMap (Photon → Nominatim) first; if that fails, the AI's own estimate,
 * but only if it's near the destination; otherwise the place is listed without a pin.
 */
export async function locateItinerary(
  input: ItineraryInput,
  fetchImpl?: typeof fetch,
  { budgetMs = GEOCODE_BUDGET_MS }: { budgetMs?: number } = {},
): Promise<Itinerary> {
  const deadline = Date.now() + budgetMs;
  const left = () => deadline - Date.now();
  const dest = await within(geocodeDestination(input.destination, fetchImpl), Math.min(left(), 8000), null);
  const center = dest?.coords ?? null;

  const flat = input.days.flatMap((d) => d.places);
  const estimate = (p: (typeof flat)[number]): LngLat => [p.approxLng, p.approxLat];
  const radiusKm = plausibleRadiusKm(center, flat.map(estimate));
  // Public geocoders are shared free services: keep concurrency low, and stop starting lookups
  // once the time budget is spent.
  const hits = await mapLimit(flat, 3, (p) =>
    within(
      geocodePlace(p.name, input.destination, center, { fetchImpl, maxKm: radiusKm, near: estimate(p) }),
      left(),
      null,
    ),
  );

  let i = 0;
  const days = input.days.map((d) => ({
    ...d,
    places: d.places.map((p): Place => {
      const hit = hits[i++];
      if (hit) return { ...p, coords: hit.coords, coordsSource: "osm", osmId: hit.osmId };
      const approx: LngLat = [p.approxLng, p.approxLat];
      const plausible = center ? distanceKm(center, approx) <= radiusKm : true;
      return { ...p, coords: plausible ? approx : null, coordsSource: plausible ? "ai" : null, osmId: null };
    }),
  }));

  const all = days.flatMap((d) => d.places);
  return {
    ...input,
    days,
    center: center ?? all.find((p) => p.coords)?.coords ?? null,
    stats: {
      places: all.length,
      located: all.filter((p) => p.coordsSource === "osm").length,
      approximate: all.filter((p) => p.coordsSource === "ai").length,
      estTotal: estimateTotal(input.days),
    },
  };
}
