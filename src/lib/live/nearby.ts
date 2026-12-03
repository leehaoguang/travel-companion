import { distanceKm, type LngLat } from "../geo/distance";
import { nominatimGet } from "../geo/geocode";
import { cachedJson } from "../reality/cache";
import { evaluateHours, localDateTime } from "../reality/hours";
import type { HoursStatus } from "../reality/schema";

/**
 * Phase 5: "Hungry now" and "It's raining" look up REAL places near you on OpenStreetMap (Nominatim),
 * then check their opening hours for right now. No AI involved: these must be facts, and fast.
 */
export type NearbyKind = "food" | "indoor";

export type NearbyPlace = {
  name: string;
  /** OSM type, e.g. restaurant, cafe, museum, mall */
  type: string;
  coords: LngLat;
  osmId: string | null;
  distanceKm: number;
  /** rough walking time: straight-line distance × 1.3, at 4.8 km/h */
  walkMinutes: number;
  hours: HoursStatus;
  hoursText: string | null;
  cuisine: string | null;
  vegetarian: boolean | null;
};

type Row = {
  name?: string;
  lat: string;
  lon: string;
  type: string;
  osm_type?: string;
  osm_id?: number;
  extratags?: Record<string, string> | null;
};

/** What we search for, and which OSM types we accept (Nominatim's keyword search can match bus stops etc.). */
const SEARCHES: Record<NearbyKind, { terms: string[]; types: Set<string> }> = {
  food: { terms: ["restaurant", "cafe"], types: new Set(["restaurant", "cafe", "fast_food", "food_court"]) },
  indoor: {
    terms: ["museum", "mall", "cinema"],
    types: new Set(["museum", "mall", "department_store", "cinema", "gallery", "arts_centre", "aquarium"]),
  },
};

export const walkMinutes = (km: number) => Math.max(1, Math.round(((km * 1.3) / 4.8) * 60));

/** ~1.1 km box around a point. */
function viewbox([lng, lat]: LngLat, km = 1.1) {
  const dLat = km / 111;
  const dLng = km / (111 * Math.cos((lat * Math.PI) / 180));
  return [lng - dLng, lat + dLat, lng + dLng, lat - dLat].map((n) => n.toFixed(5)).join(",");
}

async function search(kind: NearbyKind, center: LngLat, fetchImpl?: typeof fetch): Promise<Row[]> {
  // Round to ~100 m so people standing near each other share the cache; places don't move, so cache a day.
  const key = `nearby:v1:${kind}:${center[0].toFixed(3)},${center[1].toFixed(3)}`;
  return cachedJson(key, 86400, async () => {
    const rows: Row[] = [];
    for (const term of SEARCHES[kind].terms) {
      rows.push(
        ...(await nominatimGet<Row[]>(
          "search",
          { amenity: term, viewbox: viewbox(center), bounded: "1", extratags: "1", limit: "15" },
          fetchImpl,
        )),
      );
    }
    return rows;
  });
}

export async function findNearby(
  kind: NearbyKind,
  center: LngLat,
  {
    date,
    time,
    countryCode = null,
    vegetarian = false,
    fetchImpl,
  }: {
    date: string;
    time: string;
    countryCode?: string | null;
    vegetarian?: boolean;
    fetchImpl?: typeof fetch;
  },
): Promise<NearbyPlace[]> {
  const rows = await search(kind, center, fetchImpl);
  const seen = new Set<string>();
  const start = localDateTime(date, time);
  const places = rows
    .filter((r) => r.name && SEARCHES[kind].types.has(r.type))
    .map((r): NearbyPlace => {
      const coords: LngLat = [Number(r.lon), Number(r.lat)];
      const km = distanceKm(center, coords);
      const t = r.extratags ?? {};
      // Food: can we eat there in the next hour? Indoor: the next two hours.
      const h = evaluateHours(t.opening_hours, countryCode, start, kind === "food" ? 60 : 120);
      const veg = t["diet:vegetarian"] ?? t["diet:vegan"];
      return {
        name: r.name as string,
        type: r.type,
        coords,
        osmId: r.osm_type && r.osm_id ? `${r.osm_type[0]?.toUpperCase()}${r.osm_id}` : null,
        distanceKm: Math.round(km * 100) / 100,
        walkMinutes: walkMinutes(km),
        hours: h.status,
        hoursText: h.text,
        cuisine: t.cuisine?.replace(/_/g, " ").replace(/;/g, ", ") ?? null,
        vegetarian: veg ? ["yes", "only"].includes(veg) : null,
      };
    })
    .filter((p) => {
      const k = p.osmId ?? p.name;
      if (seen.has(k)) return false;
      seen.add(k);
      return p.hours !== "closed" && p.hours !== "opens-late";
    })
    .filter((p) => !vegetarian || p.vegetarian !== false);

  // Known-open first, then hours-unknown; vegetarian-friendly first when someone needs it; then nearest.
  const rank = (p: NearbyPlace) =>
    (p.hours === "open" ? 0 : p.hours === "closes-during" ? 1 : 2) * 10 + (vegetarian && p.vegetarian ? 0 : 1);
  return places.sort((a, b) => rank(a) - rank(b) || a.distanceKm - b.distanceKm).slice(0, 8);
}
