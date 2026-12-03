import { type Day, dayDate, type Itinerary } from "../itinerary/schema";

/**
 * Phase 5: take the plan out of the app.
 *  - toIcs(): a calendar file (RFC 5545) with one event per stop, importable into Google/Apple/Outlook calendars.
 *  - googleMapsDayUrl(): one day's stops as a Google Maps route (opens the app on phones).
 */

/** Escape text for an .ics field (commas, semicolons, backslashes and newlines are special). */
function esc(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Lines longer than 75 bytes must be folded (continuation lines start with a space). */
function fold(line: string) {
  const out: string[] = [];
  let rest = line;
  while (new TextEncoder().encode(rest).length > 75) {
    let n = 74;
    while (new TextEncoder().encode(rest.slice(0, n)).length > 74) n--;
    out.push(rest.slice(0, n));
    rest = ` ${rest.slice(n)}`;
  }
  out.push(rest);
  return out.join("\r\n");
}

/** "2027-05-17" + "09:30" + 90 → local (floating) start/end like 20270517T093000. */
function stamp(date: string, time: string, addMinutes = 0) {
  const [h, m] = time.split(":").map(Number);
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCMinutes(h * 60 + m + addMinutes);
  return d.toISOString().replace(/[-:]/g, "").slice(0, 15);
}

/**
 * A calendar with one event per stop. Times are "floating" (no time zone), so they show at the local
 * time of wherever the traveller is — what you want for a trip abroad. Needs a start date.
 */
export function toIcs(it: Itinerary, { now = new Date(), uidBase = "trip" } = {}): string | null {
  if (!it.startDate) return null;
  const dtstamp = `${now.toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Travel Companion//trip-companion-ai.vercel.app//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(it.title)}`,
  ];
  for (const d of it.days) {
    const date = dayDate(it.startDate, d.day);
    if (!date) continue;
    d.places.forEach((p, i) => {
      const where = p.coords ? `\r\nGEO:${p.coords[1].toFixed(6)};${p.coords[0].toFixed(6)}` : "";
      lines.push(
        "BEGIN:VEVENT",
        `UID:${uidBase}-d${d.day}-s${i}@trip-companion-ai`,
        `DTSTAMP:${dtstamp}`,
        `DTSTART:${stamp(date, p.time)}`,
        `DTEND:${stamp(date, p.time, p.durationMinutes)}`,
        fold(`SUMMARY:${esc(p.name)}`),
        fold(`DESCRIPTION:${esc([`Day ${d.day}: ${d.title}`, p.note].filter(Boolean).join("\n"))}`),
        fold(`LOCATION:${esc(`${p.name}, ${it.destination}`)}`) + where,
        "END:VEVENT",
      );
    });
  }
  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

const point = (p: Day["places"][number], destination: string) =>
  p.coords ? `${p.coords[1].toFixed(6)},${p.coords[0].toFixed(6)}` : `${p.name}, ${destination}`;

/**
 * One day as a Google Maps route: first stop → last stop with the others as waypoints (max 9).
 * With `from` (your current position), the route starts where you are.
 */
export function googleMapsDayUrl(
  day: Pick<Day, "places">,
  destination: string,
  { from, mode = "walking" }: { from?: [number, number] | null; mode?: "walking" | "transit" | "driving" } = {},
): string | null {
  const stops = day.places.map((p) => point(p, destination));
  if (!stops.length) return null;
  const origin = from ? `${from[1].toFixed(6)},${from[0].toFixed(6)}` : stops.length > 1 ? stops[0] : null;
  const rest = from ? stops : stops.slice(1);
  const params = new URLSearchParams({ api: "1", destination: rest.at(-1) ?? stops[0], travelmode: mode });
  if (origin) params.set("origin", origin);
  const waypoints = rest.slice(0, -1).slice(0, 9);
  if (waypoints.length) params.set("waypoints", waypoints.join("|"));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/** A safe file name, e.g. "Kyoto with friends" → "kyoto-with-friends.ics". */
export function icsFileName(title: string) {
  return `${
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "trip"
  }.ics`;
}
