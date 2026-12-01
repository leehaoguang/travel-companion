import { tool } from "ai";
import { locateItinerary } from "../itinerary/locate";
import { type Itinerary, ItineraryInput } from "../itinerary/schema";
import { reflowItinerary } from "../reality/reflow";

/**
 * The AI "draws" a trip by calling this tool with a structured itinerary.
 * The server looks up every place on OpenStreetMap, then:
 *  - the UI receives the full located itinerary (map + day list),
 *  - the model receives only a short summary (saves tokens; the user already sees the details).
 */
export const planItinerary = tool({
  description:
    "Create or update the trip itinerary shown to the user on the map. Always send the COMPLETE itinerary " +
    "(every day and place), including when the user only asks to change one part.",
  inputSchema: ItineraryInput,
  execute: async (input): Promise<Itinerary> => {
    const located = await locateItinerary(input);
    // Code, not the model, makes the times add up: shift stops that can't be reached in time.
    const { itinerary, moved } = await reflowItinerary(located);
    return { ...itinerary, stats: { ...itinerary.stats, retimed: moved } };
  },
  toModelOutput: ({ output }) => ({ type: "text", value: summarizeForModel(output) }),
});

export const tools = { planItinerary };

export function summarizeForModel(it: Itinerary) {
  const missing = it.days.flatMap((d) =>
    d.places.filter((p) => p.coordsSource !== "osm").map((p) => `${p.name} (day ${d.day})`),
  );
  return [
    `Itinerary "${it.title}" is now shown to the user: ${it.days.length} day(s), ${it.stats.places} places.`,
    `${it.stats.located}/${it.stats.places} places were verified on OpenStreetMap.`,
    it.stats.retimed
      ? `${it.stats.retimed} start time(s) were moved later so there's enough travel time between stops.`
      : "",
    missing.length
      ? `Not verified (shown approximately or not at all; consider using the exact map name): ${missing.join("; ")}.`
      : "",
    `Estimated activity spend: ${Math.round(it.stats.estTotal)} ${it.currency} per person` +
      (it.budgetTotal ? ` (budget ${it.budgetTotal} ${it.currency}).` : "."),
  ]
    .filter(Boolean)
    .join(" ");
}
