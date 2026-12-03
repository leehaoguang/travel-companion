import { describe, expect, it } from "vitest";
import { DEMO_ITINERARY } from "@/app/preview/trip/demo-data";
import { spendCategoryOf, spendingVsPlan } from "./vs-plan";

// Demo plan per person: Day 1 = Kinkaku-ji 500 (sight) + Nishiki 2500 (food) + Pontocho 3000 (culture);
// Day 2 = bamboo 0 + Tenryu-ji 500 + Fushimi 0.
describe("spending vs plan", () => {
  it("compares per-person spending with the plan up to a day", () => {
    const r = spendingVsPlan(
      DEMO_ITINERARY,
      [
        { amountTrip: 9000, category: "food" }, // 3 people → 3000 pp vs 2500 planned = +20%
        { amountTrip: 3000, category: "activity" }, // 1000 pp vs 3500 planned
        { amountTrip: 38314, category: "stay" }, // not in the plan: shown, never flagged
      ],
      3,
      1,
    );
    expect(r.rows.find((x) => x.category === "food")).toEqual({
      category: "food",
      planned: 2500,
      spent: 3000,
      overPct: 20,
    });
    expect(r.rows.find((x) => x.category === "activity")).toMatchObject({ planned: 3500, spent: 1000 });
    expect(r.rows.find((x) => x.category === "stay")).toMatchObject({ planned: 0, overPct: null });
    expect(r.notes[0]).toMatch(/^You're 20% over on food/);
    expect(r.notes).toHaveLength(1);
  });

  it("uses the whole plan when not travelling, and says when you're on track", () => {
    const r = spendingVsPlan(DEMO_ITINERARY, [{ amountTrip: 3000, category: "food" }], 3, null);
    expect(r.planned).toBe(6500);
    expect(r.notes).toEqual(["On track with the plan so far."]);
  });

  it("ignores optional extras and small overspends", () => {
    const it2 = structuredClone(DEMO_ITINERARY);
    it2.days[0].places[2].optional = true; // Pontocho no longer in the base plan
    const r = spendingVsPlan(it2, [{ amountTrip: 2560 * 3, category: "food" }], 3, null);
    expect(r.rows.find((x) => x.category === "activity")?.planned).toBe(1000);
    // food +2% isn't worth a nudge, and in total 2560 spent vs 3500 planned is on track
    expect(r.notes).toEqual(["On track with the plan so far."]);
    expect(spendCategoryOf("nature")).toBe("activity");
  });
});
