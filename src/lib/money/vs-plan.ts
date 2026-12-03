import type { Itinerary, Place } from "../itinerary/schema";

/**
 * Phase 5 "spending vs plan": compare what the group has actually spent (shared expenses) with what the
 * plan estimated, per person and per category, so far in the trip. Pure function.
 */
export type SpendCategory = "food" | "activity" | "shopping" | "transport" | "stay" | "other";

export const SPEND_LABELS: Record<SpendCategory, string> = {
  food: "Food",
  activity: "Activities",
  shopping: "Shopping",
  transport: "Transport",
  stay: "Stay",
  other: "Other",
};

/** Which money category a planned stop belongs to. */
export function spendCategoryOf(c: Place["category"]): SpendCategory {
  if (c === "food" || c === "shopping" || c === "transport" || c === "stay") return c;
  return "activity";
}

export type SpendRow = { category: SpendCategory; planned: number; spent: number; overPct: number | null };
export type VsPlan = {
  /** the plan is compared up to and including this day (null = whole trip) */
  throughDay: number | null;
  rows: SpendRow[];
  planned: number;
  spent: number;
  /** short, plain-English nudges like "You're 20% over on food" */
  notes: string[];
};

/**
 * @param expenses amounts already converted to the trip currency, with their category
 * @param travellers number of people sharing the trip (spending is compared per person)
 * @param throughDay compare against the plan up to this day (e.g. today during the trip); null = whole plan
 */
export function spendingVsPlan(
  it: Pick<Itinerary, "days">,
  expenses: { amountTrip: number; category: string }[],
  travellers: number,
  throughDay: number | null,
): VsPlan {
  const people = Math.max(1, travellers);
  const planned = new Map<SpendCategory, number>();
  for (const d of it.days) {
    if (throughDay !== null && d.day > throughDay) continue;
    for (const p of d.places) {
      if (p.optional) continue; // optional extras aren't part of the base plan
      const c = spendCategoryOf(p.category);
      planned.set(c, (planned.get(c) ?? 0) + p.estCost);
    }
  }
  const spent = new Map<SpendCategory, number>();
  for (const e of expenses) {
    const c = (e.category in SPEND_LABELS ? e.category : "other") as SpendCategory;
    spent.set(c, (spent.get(c) ?? 0) + e.amountTrip / people);
  }

  const cats = (Object.keys(SPEND_LABELS) as SpendCategory[]).filter((c) => planned.get(c) || spent.get(c));
  const rows = cats.map((c): SpendRow => {
    const pl = Math.round(planned.get(c) ?? 0);
    const sp = Math.round(spent.get(c) ?? 0);
    return { category: c, planned: pl, spent: sp, overPct: pl > 0 ? Math.round(((sp - pl) / pl) * 100) : null };
  });

  const notes: string[] = [];
  for (const r of rows) {
    const label = SPEND_LABELS[r.category].toLowerCase();
    // Flag meaningful overspend only: at least 15% and more than a token amount.
    if (r.overPct !== null && r.overPct >= 15 && r.spent - r.planned >= Math.max(5, r.planned * 0.1)) {
      notes.push(
        `You're ${r.overPct}% over on ${label}` +
          (r.category === "food" ? ". Try 'Hungry now' in trip mode for nearby cafés and local spots." : "."),
      );
    }
    // Categories with no plan (often hotels and transport) are shown but never flagged.
  }
  const totalPlanned = rows.reduce((s, r) => s + r.planned, 0);
  const totalSpent = rows.reduce((s, r) => s + r.spent, 0);
  if (!notes.length && totalPlanned > 0 && totalSpent <= totalPlanned) notes.push("On track with the plan so far.");
  return { throughDay, rows, planned: totalPlanned, spent: totalSpent, notes };
}
