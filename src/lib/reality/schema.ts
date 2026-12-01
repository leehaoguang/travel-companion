/**
 * The trip health check ("is this plan actually doable?"): one report per itinerary.
 * Built by checkItinerary() from free, open data: opening hours (OpenStreetMap via Nominatim),
 * travel times (OSRM), weather (Open-Meteo) and public holidays (Nager.Date).
 */

export type HoursStatus = "open" | "closed" | "closes-during" | "opens-late" | "unknown";

export type StopCheck = {
  hours: HoursStatus;
  /** human-readable opening hours for that day, e.g. "09:00–17:00", when known */
  hoursText: string | null;
  /** getting here from the previous stop */
  travel: { minutes: number; km: number; mode: "walk" | "ride"; estimated: boolean } | null;
  /** minutes you'd arrive after the planned start time (0 = on time) */
  lateBy: number;
};

export type IssueKind = "closed" | "closes" | "opens-late" | "late" | "rain" | "long-day" | "holiday";

export type Issue = {
  level: "error" | "warning" | "info";
  kind: IssueKind;
  /** index of the stop within the day, or null for the whole day */
  stopIndex: number | null;
  message: string;
};

export type Weather = {
  source: "forecast" | "typical";
  /** chance of rain (forecast) or share of rainy days in past years (typical), 0–100 */
  rainChance: number;
  tempMin: number;
  tempMax: number;
};

export type DayCheck = {
  day: number;
  date: string | null;
  weekday: string | null;
  holiday: string | null;
  weather: Weather | null;
  stops: StopCheck[];
  issues: Issue[];
  ok: boolean;
};

export type HealthReport = {
  days: DayCheck[];
  summary: { days: number; okDays: number; errors: number; warnings: number; hoursKnown: number; stops: number };
  /** things we couldn't check, e.g. "Add travel dates to check opening hours and weather" */
  notes: string[];
};
