import type { Place } from "../itinerary/schema";
import type { DayCheck } from "./schema";

/** What to ask the AI when the user presses "Fix this day". */
export function fixRequest(day: DayCheck, places: Place[]): string {
  const problems = day.issues.filter((i) => i.level !== "info").map((i) => `- ${i.message}`);
  const when = day.date ? ` (${day.weekday} ${day.date})` : "";
  // Give the AI the real facts we found, so its fix is based on data, not guesses.
  const facts = places.map((p, i) => {
    const s = day.stops[i];
    const parts = [`${p.name}: planned ${p.time} for ${p.durationMinutes} min`];
    if (s?.hoursText) parts.push(`hours that day ${s.hoursText}`);
    if (s?.travel)
      parts.push(
        `${s.travel.minutes} min from the previous stop (${s.travel.mode === "walk" ? "walk" : "taxi/transit, estimated"})`,
      );
    return `- ${parts.join("; ")}`;
  });
  return [
    `Please fix Day ${day.day}${when}. The trip check found:`,
    ...problems,
    "",
    "Facts from the check (opening hours from OpenStreetMap, travel times from a routing engine):",
    ...facts,
    "",
    `Each stop's start time must be at least the previous start + its duration + the travel time, and every visit must fit inside the opening hours. Swap or drop stops if needed (e.g. a closed museum for one that's open that day). Keep the parts of Day ${day.day} that work, keep every other day exactly the same, and send the complete updated itinerary.`,
  ].join("\n");
}
