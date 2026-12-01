import { distanceKm, type LngLat } from "../geo/distance";
import { geocodeDestination, geocodePlace, mapLimit } from "../geo/geocode";
import { estimateTotal, type Itinerary, type ItineraryInput, type Place } from "./schema";

const MAX_KM_FROM_CENTER = 80;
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
  // Public geocoders are shared free services: keep concurrency low, and stop starting lookups
  // once the time budget is spent.
  const hits = await mapLimit(flat, 3, (p) =>
    within(geocodePlace(p.name, input.destination, center, { fetchImpl }), left(), null),
  );

  let i = 0;
  const days = input.days.map((d) => ({
    ...d,
    places: d.places.map((p): Place => {
      const hit = hits[i++];
      if (hit) return { ...p, coords: hit.coords, coordsSource: "osm", osmId: hit.osmId };
      const approx: LngLat = [p.approxLng, p.approxLat];
      const plausible = center ? distanceKm(center, approx) <= MAX_KM_FROM_CENTER : true;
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
