import type { Itinerary } from "../itinerary/schema";
import { INTEREST_LABELS, type Interest, interestOf, NEUTRAL, PACE_STOPS, type Traveller } from "./preferences";

/**
 * How well a plan serves each traveller, computed in code (not by the AI) so it's repeatable and explainable.
 *
 * Per person, 0-100:
 *  - interests 40%: average "how much do I like this kind of stop" (love 1, fine 0.5, not for me 0)
 *  - highlights 30%: stops they love, aiming for at least one per day
 *  - pace 15%: stops per day vs. their preferred pace
 *  - budget 15%: planned daily spend (excluding optional extras) vs. their daily budget
 * The group score is the LOWEST person's score: a plan is only as fair as it is to the least-served person.
 */
export type PersonFairness = {
  userId: string;
  name: string;
  answered: boolean;
  score: number;
  highlights: number;
  /** interests this person loves that the plan barely covers */
  missing: string[];
  dailySpend: number;
  overBudget: boolean;
  paceNote: string | null;
  /** stops still in the plan that this person voted 👎 */
  dislikedStops: number;
};

export type GroupFairness = { score: number; spread: number; people: PersonFairness[] };

export function scorePerson(it: Itinerary, t: Traveller, downvoted: Set<string> = new Set()): PersonFairness {
  const prefs = t.prefs ?? NEUTRAL;
  const days = Math.max(1, it.days.length);
  const places = it.days.flatMap((d) => d.places);
  const scored = places.map((p) => interestOf(p.category)).filter((x): x is Interest => x !== null);

  const like = scored.length ? scored.reduce((s, k) => s + prefs.interests[k] / 2, 0) / scored.length : 0.5;
  const highlights = scored.filter((k) => prefs.interests[k] === 2).length;
  const loves = (Object.keys(prefs.interests) as Interest[]).filter((k) => prefs.interests[k] === 2);
  const highlightScore = loves.length === 0 ? 1 : Math.min(1, highlights / days);
  const missing = loves
    .filter((k) => scored.filter((s) => s === k).length < Math.ceil(days / 2))
    .map((k) => INTEREST_LABELS[k]);

  const perDay = places.length / days;
  const target = PACE_STOPS[prefs.pace];
  const paceScore = Math.max(0, 1 - Math.abs(perDay - target) / 3);
  const paceNote =
    perDay - target >= 1.5
      ? `busier than their ${prefs.pace} pace`
      : target - perDay >= 1.5
        ? `slower than their ${prefs.pace} pace`
        : null;

  const dailySpend = places.filter((p) => !p.optional).reduce((s, p) => s + p.estCost, 0) / days;
  const budget = prefs.dailyBudget;
  const overBudget = budget !== null && dailySpend > budget * 1.05;
  const budgetScore = budget === null || dailySpend <= budget ? 1 : budget / Math.max(dailySpend, 1);

  const dislikedStops = places.filter((p) => downvoted.has(p.name.toLowerCase())).length;
  const raw = 0.4 * like + 0.3 * highlightScore + 0.15 * paceScore + 0.15 * budgetScore;
  // Each stop you voted against that's still in the plan costs 5 points.
  const score = Math.max(0, Math.round(raw * 100) - dislikedStops * 5);

  return {
    userId: t.userId,
    name: t.name,
    answered: t.prefs !== null,
    score,
    highlights,
    missing,
    dailySpend: Math.round(dailySpend),
    overBudget,
    paceNote,
    dislikedStops,
  };
}

/** `downvotes` maps userId → lower-cased names of places that person voted against (names survive re-plans). */
export function groupFairness(
  it: Itinerary,
  travellers: Traveller[],
  downvotes: Map<string, Set<string>> = new Map(),
): GroupFairness {
  const people = travellers.map((t) => scorePerson(it, t, downvotes.get(t.userId)));
  const scores = people.map((p) => p.score);
  return {
    score: scores.length ? Math.min(...scores) : 0,
    spread: scores.length ? Math.max(...scores) - Math.min(...scores) : 0,
    people,
  };
}

/**
 * Code, not the model, makes the budget add up: on each day whose essential stops cost more than `dailyBudget`
 * per person, mark the priciest stops as optional extras until the rest fits. Returns how many were marked.
 */
export function markExtras(it: Itinerary, dailyBudget: number | null): { itinerary: Itinerary; marked: number } {
  if (dailyBudget == null) return { itinerary: it, marked: 0 };
  let marked = 0;
  const days = it.days.map((d) => {
    const places = d.places.map((p) => ({ ...p }));
    let essential = places.filter((p) => !p.optional).reduce((s, p) => s + p.estCost, 0);
    const byCost = places.filter((p) => !p.optional && p.estCost > 0).sort((a, b) => b.estCost - a.estCost);
    for (const p of byCost) {
      if (essential <= dailyBudget) break;
      p.optional = true;
      essential -= p.estCost;
      marked++;
    }
    return { ...d, places };
  });
  return { itinerary: { ...it, days }, marked };
}
