import { distanceKm, type LngLat } from "../geo/distance";
import { geocodeDestination, geocodePlace, mapLimit } from "../geo/geocode";
import { estimateTotal, type Itinerary, type ItineraryInput, type Place } from "./schema";

const MAX_KM_FROM_CENTER = 80;

/**
 * Turn the AI's itinerary into one with map coordinates.
 * Each place: OpenStreetMap (Photon → Nominatim) first; if that fails, the AI's own estimate,
 * but only if it's near the destination; otherwise the place is listed without a pin.
 */
export async function locateItinerary(input: ItineraryInput, fetchImpl?: typeof fetch): Promise<Itinerary> {
  const dest = await geocodeDestination(input.destination, fetchImpl).catch(() => null);
  const center = dest?.coords ?? null;

  const flat = input.days.flatMap((d) => d.places);
  // Public geocoders are shared free services: keep concurrency low.
  const hits = await mapLimit(flat, 2, (p) =>
    geocodePlace(p.name, input.destination, center, { fetchImpl }).catch(() => null),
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
