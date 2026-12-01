import type { LngLat } from "../geo/distance";
import type { Itinerary } from "../itinerary/schema";
import { type Leg, legsForDay } from "./travel";

/**
 * "The AI chooses the places; code does the arithmetic."
 * Language models are unreliable at clock maths, so after every plan we walk each day in order and
 * push any stop that can't be reached in time (previous start + visit + real travel time) to the
 * earliest realistic start, rounded up to 5 minutes. Stops are never moved earlier and never reordered.
 * Returns the adjusted itinerary and how many stops moved.
 */
export function reflowDay<T extends { time: string; durationMinutes: number }>(
  places: T[],
  travelMinutes: (number | null)[],
): { places: T[]; moved: number } {
  let moved = 0;
  const out = places.map((p) => ({ ...p }));
  for (let i = 1; i < out.length; i++) {
    const travel = travelMinutes[i];
    if (travel === null || travel === undefined) continue;
    const earliest = roundUp5(toMin(out[i - 1].time) + out[i - 1].durationMinutes + travel);
    if (earliest > toMin(out[i].time) && earliest < 24 * 60) {
      out[i].time = toHHMM(earliest);
      moved++;
    }
  }
  return { places: out, moved };
}

export async function reflowItinerary(
  it: Itinerary,
  { fetchImpl, budgetMs = 6000 }: { fetchImpl?: typeof fetch; budgetMs?: number } = {},
): Promise<{ itinerary: Itinerary; moved: number }> {
  let moved = 0;
  const days = await Promise.all(
    it.days.map(async (d) => {
      const pts = d.places.map((p) => p.coords).filter((c): c is LngLat => !!c);
      const legs = await Promise.race([
        legsForDay(pts, fetchImpl).catch(() => [] as Leg[]),
        new Promise<Leg[]>((r) => setTimeout(() => r([]), budgetMs)),
      ]);
      // travel[i] = minutes from the previous located stop (null when unknown)
      const travel: (number | null)[] = [];
      let li = 0;
      let seen = false;
      for (const p of d.places) {
        if (!p.coords) travel.push(null);
        else {
          travel.push(seen ? (legs[li++]?.minutes ?? null) : null);
          seen = true;
        }
      }
      const r = reflowDay(d.places, travel);
      moved += r.moved;
      return { ...d, places: r.places };
    }),
  );
  return { itinerary: { ...it, days }, moved };
}

const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};
const toHHMM = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const roundUp5 = (m: number) => Math.ceil(m / 5) * 5;
