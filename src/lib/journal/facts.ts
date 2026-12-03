import { distanceKm, type LngLat } from "../geo/distance";
import { dayDate, type Itinerary } from "../itinerary/schema";
import { toMin } from "../live/today";

/**
 * Phase 6 · travel journal. Pure functions (no AI): place photos on the right day and stop, and gather the
 * FACTS the AI may write about. The AI only turns these facts into prose; numbers are computed here.
 */

export type PhotoMeta = {
  id: string;
  takenAt: string | null;
  lat: number | null;
  lng: number | null;
  caption?: string | null;
};
export type PhotoMatch = { day: number | null; placeName: string | null; how: "location" | "time" | "none" };

const NEAR_KM = 0.4;

/**
 * Where was this photo taken? First by its GPS position (nearest stop within 400 m, same date if known),
 * then by its time (the stop that had started by then on that day), else unplaced.
 * `takenAt` is the camera's local time as "YYYY-MM-DDTHH:MM" (cameras store local time without a zone).
 */
export function matchPhoto(photo: Pick<PhotoMeta, "takenAt" | "lat" | "lng">, it: Itinerary): PhotoMatch {
  const date = photo.takenAt?.slice(0, 10) ?? null;
  const dayOfDate = date ? (it.days.find((d) => dayDate(it.startDate, d.day) === date)?.day ?? null) : null;

  if (photo.lat !== null && photo.lng !== null) {
    const here: LngLat = [photo.lng, photo.lat];
    let best: { day: number; name: string; km: number } | null = null;
    for (const d of it.days) {
      if (dayOfDate !== null && d.day !== dayOfDate) continue;
      for (const p of d.places) {
        if (!p.coords) continue;
        const km = distanceKm(here, p.coords);
        if (km <= NEAR_KM && (!best || km < best.km)) best = { day: d.day, name: p.name, km };
      }
    }
    if (best) return { day: best.day, placeName: best.name, how: "location" };
  }

  if (dayOfDate !== null && photo.takenAt && photo.takenAt.length >= 16) {
    const t = toMin(photo.takenAt.slice(11, 16));
    const places = it.days.find((d) => d.day === dayOfDate)?.places ?? [];
    const started = places.filter((p) => toMin(p.time) <= t + 15);
    const p = started.at(-1);
    // Only if the photo is within the stop's time (plus an hour of slack), else it's just "that day".
    if (p && t <= toMin(p.time) + p.durationMinutes + 60) return { day: dayOfDate, placeName: p.name, how: "time" };
    return { day: dayOfDate, placeName: null, how: "time" };
  }
  return { day: dayOfDate, placeName: null, how: "none" };
}

export type JournalFacts = {
  title: string;
  destination: string;
  travellers: number;
  days: {
    day: number;
    date: string | null;
    title: string;
    stops: { name: string; category: string; note: string; favourite: boolean; photos: number; captions: string[] }[];
    skipped: string[];
    km: number;
  }[];
  stats: { days: number; stops: number; km: number; photos: number; spent: number | null; currency: string };
};

/**
 * Everything the journal may mention. `done` = stops ticked off per day on the Today tab (if the trip used it);
 * without ticks, every planned stop counts as visited. Favourites = stops with more 👍 than 👎.
 */
export function journalFacts(
  it: Itinerary,
  opts: {
    travellers: number;
    done?: Record<number, string[]>;
    netVotes?: Map<string, number>;
    photos?: (PhotoMeta & PhotoMatch)[];
    spentPerPerson?: number | null;
  },
): JournalFacts {
  const photos = opts.photos ?? [];
  const days = it.days.map((d) => {
    const ticked = opts.done?.[d.day];
    const visited = ticked?.length ? d.places.filter((p) => ticked.includes(p.name)) : d.places;
    let km = 0;
    for (let i = 1; i < visited.length; i++) {
      const a = visited[i - 1].coords;
      const b = visited[i].coords;
      if (a && b) km += distanceKm(a, b);
    }
    return {
      day: d.day,
      date: dayDate(it.startDate, d.day),
      title: d.title,
      stops: visited.map((p) => {
        const mine = photos.filter((ph) => ph.day === d.day && ph.placeName === p.name);
        return {
          name: p.name,
          category: p.category,
          note: p.note,
          favourite: (opts.netVotes?.get(p.name.toLowerCase()) ?? 0) > 0,
          photos: mine.length,
          captions: mine.flatMap((ph) => (ph.caption ? [ph.caption] : [])),
        };
      }),
      skipped: d.places.filter((p) => !visited.includes(p)).map((p) => p.name),
      km: Math.round(km * 10) / 10,
    };
  });
  return {
    title: it.title,
    destination: it.destination,
    travellers: opts.travellers,
    days,
    stats: {
      days: days.length,
      stops: days.reduce((s, d) => s + d.stops.length, 0),
      km: Math.round(days.reduce((s, d) => s + d.km, 0) * 10) / 10,
      photos: photos.length,
      spent: opts.spentPerPerson ?? null,
      currency: it.currency,
    },
  };
}
