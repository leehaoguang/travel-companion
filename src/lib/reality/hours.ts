import opening_hours from "opening_hours";
import { nominatimGet } from "../geo/geocode";
import { getCached, setCached } from "./cache";
import type { HoursStatus } from "./schema";

type Fetch = typeof fetch;

/**
 * Opening hours come from OpenStreetMap's `opening_hours` tag, fetched for up to 50 places in ONE
 * Nominatim "lookup" request (respecting its 1 request/second policy). Cached for a week per place.
 * Many places (especially small shops/stalls) have no hours in OSM; we say "unknown", never guess.
 */
export async function fetchOpeningHours(osmIds: string[], fetchImpl?: Fetch): Promise<Map<string, string | null>> {
  const ids = [...new Set(osmIds.filter((id) => /^[NWR]\d+$/.test(id)))];
  const out = new Map<string, string | null>();
  const missing: string[] = [];
  const TTL = 7 * 86400;
  const cached = await Promise.all(ids.map((id) => getCached<string | null>(`oh:v1:${id}`)));
  ids.forEach((id, i) => {
    if (cached[i] === undefined) missing.push(id);
    else out.set(id, cached[i] as string | null);
  });
  for (let i = 0; i < missing.length; i += 50) {
    const batch = missing.slice(i, i + 50);
    const rows = await nominatimGet<Array<{ osm_type: string; osm_id: number; extratags?: Record<string, string> }>>(
      "lookup",
      { osm_ids: batch.join(","), extratags: "1" },
      fetchImpl,
    );
    const found = new Map(
      rows.map((r) => [`${r.osm_type[0]?.toUpperCase()}${r.osm_id}`, r.extratags?.opening_hours ?? null]),
    );
    for (const id of batch) {
      const value = found.get(id) ?? null;
      out.set(id, value);
      setCached(`oh:v1:${id}`, value, TTL);
    }
  }
  return out;
}

const pad = (n: number) => String(n).padStart(2, "0");
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** A wall-clock time at the destination, as a Date whose *local* getters read that wall time. */
export function localDateTime(date: string, time: string) {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return new Date(y, m - 1, d, hh, mm);
}

/**
 * Is the place open for the whole visit?
 * - closed: never open during the visit (message says when it opens, or that it's closed that day)
 * - opens-late / closes-during: open for only part of the visit
 */
export function evaluateHours(
  spec: string | null | undefined,
  countryCode: string | null,
  start: Date,
  durationMinutes: number,
): { status: HoursStatus; text: string | null } {
  if (!spec) return { status: "unknown", text: null };
  let oh: opening_hours;
  try {
    oh = new opening_hours(
      spec,
      // country/state let the library resolve "PH" (public holidays) where it has data
      { lat: 0, lon: 0, address: { country_code: (countryCode ?? "").toLowerCase(), state: "" } } as never,
      { mode: 0 } as never,
    );
  } catch {
    return { status: "unknown", text: null };
  }
  const end = new Date(start.getTime() + durationMinutes * 60_000);
  const dayStart = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, 0);
  const dayEnd = new Date(dayStart.getTime() + 86_400_000);
  const todays = oh.getOpenIntervals(dayStart, dayEnd);
  const allDay = todays.length === 1 && todays[0][1].getTime() - todays[0][0].getTime() >= 86_400_000 - 60_000;
  const text = allDay
    ? "open 24 hours"
    : todays.length
      ? todays.map(([a, b, unknown]) => `${hhmm(a)}–${hhmm(b)}${unknown ? "?" : ""}`).join(", ")
      : "closed all day";
  const during = oh.getOpenIntervals(start, end);
  if (during.length === 0) return { status: "closed", text };
  const first = during[0][0];
  const last = during[during.length - 1][1];
  // 15 minutes of slack either side: arriving a little before opening is normal.
  if (first.getTime() - start.getTime() > 15 * 60_000) return { status: "opens-late", text };
  if (end.getTime() - last.getTime() > 15 * 60_000 && !during[during.length - 1][2])
    return { status: "closes-during", text };
  return { status: "open", text };
}
