import type { Day, Itinerary, Place } from "../itinerary/schema";

/**
 * Phase 5 "trip mode" logic, all pure functions (unit-tested, no AI):
 *  - which day of the trip is today, and what's on now / next
 *  - "Running late": push the rest of the day back and, if it no longer fits, drop the least-wanted stop
 *  - "Hungry now" / "It's raining": slot a nearby place into the day and re-time what follows
 */

export const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};
const pad = (n: number) => String(n).padStart(2, "0");
/** Minutes → "HH:MM", rounded UP to 5 minutes, capped at 23:55. */
export const toTime = (min: number) => {
  const r = Math.min(23 * 60 + 55, Math.ceil(min / 5) * 5);
  return `${pad(Math.floor(r / 60))}:${pad(r % 60)}`;
};

/** Day number for a calendar date ("YYYY-MM-DD"), or null if the trip isn't on that date (or has no dates). */
export function tripDayFor(it: Pick<Itinerary, "startDate" | "days">, date: string): number | null {
  if (!it.startDate) return null;
  const diff = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${it.startDate}T00:00:00Z`)) / 86_400_000);
  const day = diff + 1;
  return it.days.some((d) => d.day === day) ? day : null;
}

export type LiveStatus = {
  /** index of the stop happening now, if any */
  current: number | null;
  /** index of the next stop not yet done, if any */
  next: number | null;
  /** minutes until the next stop starts (negative = you should already be there) */
  startsIn: number | null;
  /** how late you are for the next stop (0 if on time) */
  lateBy: number;
  finished: boolean;
};

/** What's on now and next, given the time (minutes since midnight) and the stops you've marked done. */
export function liveStatus(day: Pick<Day, "places">, now: number, done: ReadonlySet<number> = new Set()): LiveStatus {
  const open = day.places.map((_, i) => i).filter((i) => !done.has(i));
  const startOf = (i: number) => toMin(day.places[i].time);
  const endOf = (i: number) => startOf(i) + day.places[i].durationMinutes;
  const current = open.find((i) => startOf(i) <= now && now < endOf(i)) ?? null;
  // Next: the first stop after the current one; or, with nothing on now, the first one not yet over;
  // or, if every remaining stop's time has passed, the first remaining one (you're running late).
  const next =
    current !== null ? (open.find((i) => i > current) ?? null) : (open.find((i) => endOf(i) > now) ?? open[0] ?? null);
  const startsIn = next !== null ? toMin(day.places[next].time) - now : null;
  return {
    current,
    next,
    startsIn,
    lateBy: current === null && startsIn !== null && startsIn < 0 ? -startsIn : 0,
    finished: current === null && next === null,
  };
}

export type Change = { name: string; from: string; to: string };
export type DayChange = { places: Place[]; moved: Change[]; dropped: string[]; added: string[] };

/** The latest a day may run after an adjustment: 30 min past its planned end, but at least 22:00 and at most 23:30. */
function latestEnd(places: Place[]) {
  const plannedEnd = Math.max(...places.map((p) => toMin(p.time) + p.durationMinutes));
  return Math.min(23 * 60 + 30, Math.max(22 * 60, plannedEnd + 30));
}

/**
 * Re-time stops from `from` onward so none starts before `earliest`, keeping a gap (see gapsOf) between
 * consecutive stops. Never moves anything earlier than planned.
 */
function retime(places: Place[], from: number, earliest: number, originalGaps: number[]) {
  let prevEnd = earliest - (originalGaps[from] ?? 10);
  return places.map((p, i) => {
    if (i < from) return p;
    const start = Math.max(toMin(p.time), prevEnd + (originalGaps[i] ?? 10));
    prevEnd = start + p.durationMinutes;
    return { ...p, time: toTime(start) };
  });
}

/**
 * Gap before each stop in the original plan, kept between 10 and 30 min: enough to get there,
 * but free time in the original plan is what gets used up when you're behind. The first stop gets 10.
 */
function gapsOf(places: Place[]) {
  return places.map((p, i) =>
    i === 0
      ? 10
      : Math.min(30, Math.max(10, toMin(p.time) - (toMin(places[i - 1].time) + places[i - 1].durationMinutes))),
  );
}

function diff(before: Place[], after: Place[]): Change[] {
  const byName = new Map(before.map((p) => [p.name, p.time]));
  return after
    .filter((p) => byName.has(p.name) && byName.get(p.name) !== p.time)
    .map((p) => ({ name: p.name, from: byName.get(p.name) as string, to: p.time }));
}

/**
 * "Running late": the rest of the day (stops not done, from `from`) moves back so the next stop starts
 * at `now + travel` (default 15 min). If the day then runs too late, drop the least-wanted remaining stop:
 * most 👎 votes first, then optional extras, then anything but meals. Repeat until it fits (keep ≥1 stop).
 * `score` gives each stop's net votes by name (👍 − 👎).
 */
export function runningLate(
  day: Pick<Day, "places">,
  now: number,
  from: number,
  { travel = 15, score = new Map<string, number>() }: { travel?: number; score?: Map<string, number> } = {},
): DayChange {
  let places = [...day.places];
  const dropped: string[] = [];
  const limit = latestEnd(places);
  for (;;) {
    const shifted = retime(places, from, now + travel, gapsOf(places));
    const end = Math.max(...shifted.map((p) => toMin(p.time) + p.durationMinutes));
    const remaining = shifted.length - from;
    if (end <= limit || remaining <= 1) {
      return { places: shifted, moved: diff(day.places, shifted), dropped, added: [] };
    }
    const candidates = shifted.slice(from).map((p, k) => ({ p, i: from + k }));
    candidates.sort(
      (a, b) =>
        (score.get(a.p.name) ?? 0) - (score.get(b.p.name) ?? 0) ||
        Number(!!b.p.optional) - Number(!!a.p.optional) ||
        Number(a.p.category === "food") - Number(b.p.category === "food") ||
        b.i - a.i, // otherwise the latest stop
    );
    const drop = candidates[0];
    dropped.push(drop.p.name);
    places = places.filter((_, i) => i !== drop.i);
  }
}

/**
 * Put a new stop into the day at `at` (minutes), before the stop at index `before` (or at the end),
 * optionally replacing that stop (`replace: true`, used to swap an outdoor stop for an indoor one when it rains).
 * Everything after is re-timed so nothing overlaps.
 */
export function insertStop(
  day: Pick<Day, "places">,
  stop: Omit<Place, "time">,
  at: number,
  before: number | null,
  { replace = false }: { replace?: boolean } = {},
): DayChange {
  const idx = before ?? day.places.length;
  const newStop: Place = { ...stop, time: toTime(at) };
  const places = [...day.places];
  let removed: Place[] = [];
  if (replace && before !== null) removed = places.splice(idx, 1, newStop);
  else places.splice(idx, 0, newStop);
  const gaps = gapsOf(places);
  gaps[idx] = 0;
  if (idx + 1 < gaps.length) gaps[idx + 1] = 15; // walk from the new stop to the next one
  const shifted = retime(places, idx + 1, toMin(newStop.time) + newStop.durationMinutes + 15, gaps);
  return {
    places: shifted,
    moved: diff(day.places, shifted),
    dropped: removed.map((p) => p.name),
    added: [newStop.name],
  };
}

/** Outdoor kinds of stop that rain spoils. */
export const isOutdoor = (p: Pick<Place, "category">) => p.category === "nature" || p.category === "activity";
