import { z } from "zod";
import type { Place } from "../itinerary/schema";

/**
 * Phase 4: each traveller's answers to the 30-second taste quiz.
 * Interests use three levels so the quiz stays quick: 0 = not for me, 1 = fine, 2 = love it.
 */
export const INTERESTS = ["food", "culture", "nature", "nightlife", "shopping", "activity", "relax"] as const;
export type Interest = (typeof INTERESTS)[number];

export const INTEREST_LABELS: Record<Interest, string> = {
  food: "Food",
  culture: "Culture & sights",
  nature: "Nature",
  nightlife: "Nightlife",
  shopping: "Shopping",
  activity: "Activities",
  relax: "Relaxing",
};

export const PACES = ["relaxed", "balanced", "packed"] as const;
export type Pace = (typeof PACES)[number];
/** Stops per day each pace is happiest with. */
export const PACE_STOPS: Record<Pace, number> = { relaxed: 3, balanced: 4.5, packed: 6 };

export const DEALBREAKER_PRESETS = [
  "No hiking",
  "Vegetarian",
  "No seafood",
  "No bars",
  "Avoid lots of stairs",
  "No early starts",
] as const;

const Level = z.union([z.literal(0), z.literal(1), z.literal(2)]);

export const Preferences = z.object({
  pace: z.enum(PACES),
  /** per person per day, in the trip's currency; null = no limit given */
  dailyBudget: z.number().min(0).max(100_000_000).nullable(),
  interests: z.object(Object.fromEntries(INTERESTS.map((k) => [k, Level])) as Record<Interest, typeof Level>),
  dealbreakers: z.array(z.string().trim().min(1).max(60)).max(8),
});
export type Preferences = z.infer<typeof Preferences>;

/** Someone who hasn't done the quiz yet counts as "fine with everything". */
export const NEUTRAL: Preferences = {
  pace: "balanced",
  dailyBudget: null,
  interests: { food: 1, culture: 1, nature: 1, nightlife: 1, shopping: 1, activity: 1, relax: 1 },
  dealbreakers: [],
};

export type Traveller = { userId: string; name: string; prefs: Preferences | null };

/** Which interest a stop serves (transport / hotels serve no one in particular). */
export function interestOf(category: Place["category"]): Interest | null {
  switch (category) {
    case "food":
    case "nature":
    case "nightlife":
    case "shopping":
    case "activity":
    case "relax":
    case "culture":
      return category;
    case "sight":
      return "culture";
    default:
      return null;
  }
}

/** Database row → Preferences (unknown or missing interests count as "fine"). */
export function toPreferences(r: {
  pace: string;
  daily_budget: number | string | null;
  interests: unknown;
  dealbreakers: string[] | null;
}): Preferences {
  const raw = (r.interests ?? {}) as Record<string, unknown>;
  const interests = { ...NEUTRAL.interests };
  for (const k of INTERESTS) {
    const v = Number(raw[k]);
    if (v === 0 || v === 1 || v === 2) interests[k] = v;
  }
  return {
    pace: (PACES as readonly string[]).includes(r.pace) ? (r.pace as Pace) : "balanced",
    dailyBudget: r.daily_budget == null ? null : Number(r.daily_budget),
    interests,
    dealbreakers: r.dealbreakers ?? [],
  };
}
