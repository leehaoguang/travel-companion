import type { LngLat } from "../geo/distance";
import { dayDate, type Itinerary, type Place } from "../itinerary/schema";
import { holidaysFor } from "./holidays";
import { evaluateHours, fetchOpeningHours, localDateTime } from "./hours";
import type { DayCheck, HealthReport, Issue, StopCheck, Weather } from "./schema";
import { type Leg, legsForDay } from "./travel";
import { weatherForDates } from "./weather";

type Fetch = typeof fetch;
type Deps = { fetchImpl?: Fetch; now?: Date; budgetMs?: number };

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const OUTDOOR = new Set(["nature", "activity"]);
const LATE_WARN_MIN = 15;
const LATE_ERROR_MIN = 60;

/** Resolve to `fallback` if `p` hasn't settled within `ms`, or if it fails. */
function within<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(fallback), Math.max(0, ms));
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

const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
const fmtDuration = (min: number) => {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? `${h}h${m ? ` ${m}m` : ""}` : `${m} min`;
};

/**
 * Is this plan actually doable? Checks every stop and day against open data:
 * opening hours on that date and time, travel time from the previous stop, public holidays and weather.
 * Every data source is optional: if one is slow or down, its checks show as "unknown" instead of failing.
 */
export async function checkItinerary(it: Itinerary, { fetchImpl, now = new Date(), budgetMs = 12_000 }: Deps = {}) {
  const deadline = Date.now() + budgetMs;
  const left = () => deadline - Date.now();
  const dates = it.days.map((d) => dayDate(it.startDate, d.day));
  const knownDates = dates.filter((d): d is string => !!d);
  const center: LngLat | null = it.center ?? it.days.flatMap((d) => d.places).find((p) => p.coords)?.coords ?? null;

  // Fetch all data in parallel, each with the remaining time budget.
  const osmIds = it.days
    .flatMap((d) => d.places.map((p) => (p.coordsSource === "osm" ? p.osmId : null)))
    .filter(Boolean);
  const [hoursById, legsByDay, weatherByDate, holidays] = await Promise.all([
    knownDates.length ? within(fetchOpeningHours(osmIds as string[], fetchImpl), left(), new Map()) : new Map(),
    Promise.all(
      it.days.map((d) => {
        const located = d.places.map((p) => p.coords);
        const pts = located.filter((c): c is LngLat => !!c);
        return within(legsForDay(pts, fetchImpl), left(), [] as Leg[]).then((legs) => ({ located, legs }));
      }),
    ),
    center && knownDates.length
      ? within(weatherForDates(center, knownDates, { now, fetchImpl }), left(), new Map<string, Weather>())
      : new Map<string, Weather>(),
    it.countryCode && knownDates.length
      ? within(
          holidaysFor(it.countryCode, [...new Set(knownDates.map((d) => Number(d.slice(0, 4))))], fetchImpl),
          left(),
          undefined,
        )
      : undefined,
  ]);

  const days: DayCheck[] = it.days.map((d, di) => {
    const date = dates[di];
    const weather = date ? (weatherByDate.get(date) ?? null) : null;
    const holiday = date && holidays ? (holidays.get(date) ?? null) : null;
    const issues: Issue[] = [];

    // Legs connect consecutive *located* stops; a stop without coordinates has no travel info.
    const { located, legs } = legsByDay[di];
    const stops: StopCheck[] = d.places.map(() => ({ hours: "unknown", hoursText: null, travel: null, lateBy: 0 }));
    let legIndex = 0;
    let seenFirst = false;
    d.places.forEach((_, i) => {
      if (!located[i]) return;
      if (seenFirst) stops[i].travel = legs[legIndex++] ?? null;
      seenFirst = true;
    });

    d.places.forEach((p, i) => {
      const s = stops[i];
      // Opening hours on that date
      if (date) {
        const spec = p.osmId ? hoursById.get(p.osmId) : null;
        const r = evaluateHours(spec, it.countryCode ?? null, localDateTime(date, p.time), p.durationMinutes);
        s.hours = r.status;
        s.hoursText = r.text;
        const weekday = WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
        if (r.status === "closed") {
          issues.push({
            level: "error",
            kind: "closed",
            stopIndex: i,
            message:
              r.text === "closed all day"
                ? `${p.name} is closed on ${holiday ? `${holiday} (${weekday})` : `${weekday}s`}.`
                : `${p.name} isn't open at ${p.time} (hours that day: ${r.text}).`,
          });
        } else if (r.status === "closes-during") {
          issues.push({
            level: "warning",
            kind: "closes",
            stopIndex: i,
            message: `${p.name} closes before your ${fmtDuration(p.durationMinutes)} visit ends (hours: ${r.text}).`,
          });
        } else if (r.status === "opens-late") {
          issues.push({
            level: "warning",
            kind: "opens-late",
            stopIndex: i,
            message: `${p.name} opens later than ${p.time} (hours: ${r.text}).`,
          });
        }
      }

      // Can you get here in time?
      if (i > 0 && s.travel) {
        const prev = d.places[i - 1];
        const arrive = minutesOf(prev.time) + prev.durationMinutes + s.travel.minutes;
        s.lateBy = Math.max(0, Math.round(arrive - minutesOf(p.time)));
        if (s.lateBy > LATE_WARN_MIN) {
          issues.push({
            level: s.lateBy > LATE_ERROR_MIN ? "error" : "warning",
            kind: "late",
            stopIndex: i,
            message: `Getting from ${prev.name} to ${p.name} takes ~${fmtDuration(s.travel.minutes)} ${
              s.travel.mode === "walk" ? "on foot" : "by taxi/transit"
            }; you'd arrive ~${fmtDuration(s.lateBy)} late.`,
          });
        }
      }

      // Outdoor stop on a rainy day: a real forecast is a warning; "typical for the season" is just a tip.
      if (weather && OUTDOOR.has(p.category)) {
        if (weather.source === "forecast" && weather.rainChance >= 60) {
          issues.push({
            level: "warning",
            kind: "rain",
            stopIndex: i,
            message: `${p.name} is outdoors and rain is ${weather.rainChance}% likely that day.`,
          });
        } else if (weather.source === "typical" && weather.rainChance >= 50) {
          issues.push({
            level: "info",
            kind: "rain",
            stopIndex: i,
            message: `${p.name} is outdoors; ${weather.rainChance}% of days around this date were rainy in past years, so pack an umbrella.`,
          });
        }
      }
    });

    const last = d.places.at(-1);
    if (last && minutesOf(last.time) + last.durationMinutes > 23 * 60 + 30) {
      issues.push({ level: "warning", kind: "long-day", stopIndex: null, message: "This day runs past 23:30." });
    }
    if (holiday) {
      issues.push({
        level: "info",
        kind: "holiday",
        stopIndex: null,
        message: `${holiday} (public holiday): expect crowds; some places may close.`,
      });
    }

    return {
      day: d.day,
      date,
      weekday: date ? WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()] : null,
      holiday,
      weather,
      stops,
      issues,
      ok: !issues.some((x) => x.level !== "info"),
    };
  });

  const all = days.flatMap((d) => d.issues);
  const stopsChecked = days.flatMap((d) => d.stops);
  const notes: string[] = [];
  if (!it.startDate) notes.push("Add travel dates to check opening hours, holidays and weather.");
  if (it.startDate && it.countryCode && holidays === null)
    notes.push(`Public holiday data isn't available for ${it.countryCode}.`);
  const hoursKnown = stopsChecked.filter((s) => s.hours !== "unknown").length;

  const report: HealthReport = {
    days,
    summary: {
      days: days.length,
      okDays: days.filter((d) => d.ok).length,
      errors: all.filter((x) => x.level === "error").length,
      warnings: all.filter((x) => x.level === "warning").length,
      hoursKnown,
      stops: stopsChecked.length,
    },
    notes,
  };
  return report;
}

export { fixRequest } from "./fix";
