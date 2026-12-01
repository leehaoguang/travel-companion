import type { Itinerary } from "../itinerary/schema";
import { INTEREST_LABELS, type Interest, NEUTRAL, PACE_STOPS, type Traveller } from "./preferences";

export type PlaceVotes = { placeId: string; up: string[]; down: string[] };

const LEVEL = ["not for them", "fine", "LOVES"] as const;

/** Names of stops the group voted out (more 👎 than 👍). The re-plan must not keep them. */
export function votedOut(it: Itinerary, votes: PlaceVotes[]): string[] {
  const byId = new Map(votes.map((v) => [v.placeId, v]));
  return it.days
    .flatMap((d) => d.places)
    .filter((p) => {
      const v = p.id ? byId.get(p.id) : undefined;
      return v !== undefined && v.down.length > v.up.length;
    })
    .map((p) => p.name);
}

/** Stops from `names` that are still in the plan (case-insensitive). */
export function stillIn(it: Itinerary, names: string[]): string[] {
  const kept = new Set(it.days.flatMap((d) => d.places.map((p) => p.name.toLowerCase())));
  return names.filter((n) => kept.has(n.toLowerCase()));
}

/**
 * The message that asks the AI to re-plan a saved trip for the whole group. Pure function (unit-tested):
 * travellers' quiz answers + everyone's votes + the current plan + an optional request from the user.
 * The AI must still answer with the planItinerary tool; code then scores fairness (lib/group/fairness.ts).
 */
export function replanRequest(
  it: Itinerary,
  travellers: Traveller[],
  votes: PlaceVotes[],
  instruction?: string | null,
): string {
  const byId = new Map(votes.map((v) => [v.placeId, v]));
  const out = votedOut(it, votes);
  const answered = travellers.filter((t) => t.prefs);
  const budgets = answered.map((t) => t.prefs?.dailyBudget).filter((b): b is number => b != null && b > 0);
  const slowest = answered.map((t) => t.prefs?.pace ?? "balanced").sort((a, b) => PACE_STOPS[a] - PACE_STOPS[b])[0];

  const people = travellers.map((t) => {
    const p = t.prefs ?? NEUTRAL;
    const tastes = (Object.keys(p.interests) as Interest[])
      .map((k) => `${INTEREST_LABELS[k]}: ${LEVEL[p.interests[k]]}`)
      .join(", ");
    return [
      `- ${t.name}${t.prefs ? "" : " (hasn't done the quiz; assume easy-going)"}: pace ${p.pace}`,
      p.dailyBudget != null ? `; budget ${p.dailyBudget} ${it.currency}/day` : "; no budget limit given",
      `; ${tastes}`,
      p.dealbreakers.length ? `; DEALBREAKERS: ${p.dealbreakers.join(", ")}` : "",
    ].join("");
  });

  const plan = it.days.map((d) => {
    const stops = d.places.map((pl) => {
      const v = pl.id ? byId.get(pl.id) : undefined;
      const tags = [v?.up.length ? `👍 ${v.up.join(", ")}` : "", v?.down.length ? `👎 ${v.down.join(", ")}` : ""]
        .filter(Boolean)
        .join("; ");
      return `  ${pl.time} ${pl.name} [${pl.category}, ${pl.estCost} ${it.currency}]${tags ? ` (${tags})` : ""}`;
    });
    return [`Day ${d.day}: ${d.title}`, ...stops].join("\n");
  });

  return [
    `Re-plan this ${it.days.length}-day trip to ${it.destination} so it's fair to the whole group of ${travellers.length}.`,
    instruction?.trim() ? `\nRequest from the group: "${instruction.trim().slice(0, 300)}"` : "",
    "\nTravellers:",
    ...people,
    "\nCurrent plan (with votes):",
    ...plan,
    "\nRules:",
    "- NEVER include anything that breaks someone's dealbreaker (e.g. no hikes if anyone says 'No hiking'; every meal stop must suit a vegetarian if anyone is vegetarian).",
    "- Keep stops with 👍 votes.",
    out.length
      ? `- REMOVE these stops (the group voted against them) and put something different in their place, ideally for the people who voted against: ${out.join("; ")}.`
      : "",
    "- Every traveller should get something they LOVE on most days; spread the highlights so no one is left out. Prefer stops that several people love.",
    "- Avoid stops that are 'not for them' for most of the group.",
    slowest ? `- Pace: plan for the slowest pace (${slowest}, about ${PACE_STOPS[slowest]} stops a day).` : "",
    budgets.length
      ? `- Budget: the essential stops of each day must cost at most ${Math.min(...budgets)} ${it.currency} per person (the lowest budget in the group). Pricier extras are allowed only with optional: true, so people can skip them.`
      : "",
    "- Set forWhom on each stop to the names of the travellers it's mainly for.",
    "- Set groupNote to 1-2 friendly sentences explaining the balance, naming people (e.g. \"Day 2 has Mei's night market and Arjun's museum\").",
    `- Keep the same destination, number of days, currency${it.startDate ? `, and start date ${it.startDate}` : ""}.`,
    "Call planItinerary with the complete new itinerary.",
  ]
    .filter(Boolean)
    .join("\n");
}
