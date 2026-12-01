import { distanceKm, type LngLat } from "../geo/distance";
import { USER_AGENT } from "../geo/geocode";
import { cachedJson } from "./cache";

type Fetch = typeof fetch;
export type Leg = { minutes: number; km: number; mode: "walk" | "ride"; estimated: boolean };

/** Short hops are walked; anything longer than this on foot becomes a taxi/transit ride. */
const MAX_WALK_MIN = 20;

/**
 * Travel time between consecutive stops of a day, from OSRM (open-source routing over OpenStreetMap,
 * hosted free by FOSSGIS at routing.openstreetmap.de). One request per day per mode, cached 30 days.
 * Rides are estimated from driving time (+30% and 5 min for waiting/transfers), or for long day-trip legs
 * as a train at ~70 km/h + 25 min: no free transit router covers every city, so we say "estimated". If OSRM is down we fall back to distance maths.
 */
export async function legsForDay(points: LngLat[], fetchImpl: Fetch = fetch): Promise<Leg[]> {
  if (points.length < 2) return [];
  const [walk, drive] = await Promise.all([
    osrmLegs("foot", points, fetchImpl).catch(() => null),
    osrmLegs("car", points, fetchImpl).catch(() => null),
  ]);
  return points.slice(1).map((p, i) => {
    const km = distanceKm(points[i], p);
    const walkMin = walk?.[i]?.minutes ?? (km * 1.25 * 60) / 4.8;
    if (walkMin <= MAX_WALK_MIN) {
      return {
        minutes: Math.max(1, Math.round(walkMin)),
        km: round1(walk?.[i]?.km ?? km * 1.25),
        mode: "walk",
        estimated: !walk,
      };
    }
    const driveMin = drive?.[i]?.minutes ?? (km * 1.4 * 60) / 30;
    const roadKm = drive?.[i]?.km ?? km * 1.4;
    // City hops: taxi/transit ≈ driving time + 30% + 5 min. Long legs (40+ km, e.g. day trips):
    // a train is usually faster than the road, so estimate ~70 km/h door to door + 25 min for transfers.
    const cityRide = driveMin * 1.3 + 5;
    const minutes = roadKm >= 40 ? Math.min(cityRide, (roadKm / 70) * 60 + 25) : cityRide;
    return {
      minutes: Math.round(minutes),
      km: round1(drive?.[i]?.km ?? km * 1.4),
      mode: "ride",
      estimated: true,
    };
  });
}

async function osrmLegs(profile: "foot" | "car", points: LngLat[], fetchImpl: Fetch) {
  const coords = points.map(([lng, lat]) => `${lng.toFixed(5)},${lat.toFixed(5)}`).join(";");
  return cachedJson(`osrm:v1:${profile}:${coords}`, 30 * 86400, async () => {
    const res = await fetchImpl(
      `https://routing.openstreetmap.de/routed-${profile}/route/v1/driving/${coords}?overview=false`,
      { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(8000) },
    );
    if (!res.ok) throw new Error(`OSRM ${res.status}`);
    const json = (await res.json()) as {
      code: string;
      routes?: Array<{ legs: Array<{ duration: number; distance: number }> }>;
    };
    if (json.code !== "Ok" || !json.routes?.[0]) throw new Error(`OSRM ${json.code}`);
    return json.routes[0].legs.map((l) => ({ minutes: l.duration / 60, km: l.distance / 1000 }));
  });
}

const round1 = (n: number) => Math.round(n * 10) / 10;
