import { describe, expect, it } from "vitest";
import { DEMO_ITINERARY } from "@/app/preview/trip/demo-data";
import type { Itinerary } from "../itinerary/schema";
import { groupFairness, markExtras, scorePerson } from "./fairness";
import { NEUTRAL, type Preferences, type Traveller, toPreferences } from "./preferences";
import { replanRequest, stillIn, votedOut } from "./replan";

const foodie: Preferences = {
  pace: "relaxed",
  dailyBudget: 3000,
  interests: { food: 2, culture: 1, nature: 0, nightlife: 2, shopping: 1, activity: 0, relax: 1 },
  dealbreakers: ["Vegetarian"],
};
const outdoorsy: Preferences = {
  pace: "balanced",
  dailyBudget: null,
  interests: { food: 1, culture: 2, nature: 2, nightlife: 0, shopping: 0, activity: 1, relax: 1 },
  dealbreakers: ["No hiking"],
};
const mei: Traveller = { userId: "m", name: "Mei", prefs: foodie };
const arjun: Traveller = { userId: "a", name: "Arjun", prefs: outdoorsy };

/** Replace every stop's category (keeps names/times) to build test plans quickly. */
function withCategories(cats: string[][]): Itinerary {
  return {
    ...DEMO_ITINERARY,
    days: cats.map((day, i) => ({
      ...DEMO_ITINERARY.days[0],
      day: i + 1,
      places: day.map((c, j) => ({
        ...DEMO_ITINERARY.days[0].places[0],
        id: undefined,
        name: `Stop ${i}-${j}`,
        category: c as Itinerary["days"][number]["places"][number]["category"],
        estCost: 500,
      })),
    })),
  };
}

describe("fairness score", () => {
  it("scores a plan full of what you love higher than one full of what you don't", () => {
    const forMei = withCategories([
      ["food", "nightlife", "food"],
      ["food", "shopping", "nightlife"],
    ]);
    const forArjun = withCategories([
      ["nature", "sight", "nature"],
      ["culture", "nature", "sight"],
    ]);
    expect(scorePerson(forMei, mei).score).toBeGreaterThan(scorePerson(forArjun, mei).score + 30);
    expect(scorePerson(forArjun, arjun).score).toBeGreaterThan(scorePerson(forMei, arjun).score + 30);
  });

  it("the group score is the least-served person's score", () => {
    const forMei = withCategories([["food", "nightlife", "food"]]);
    const g = groupFairness(forMei, [mei, arjun]);
    expect(g.score).toBe(Math.min(...g.people.map((p) => p.score)));
    expect(g.people.find((p) => p.name === "Arjun")?.missing).toEqual(["Culture & sights", "Nature"]);
  });

  it("a balanced plan is fairer than a one-sided one", () => {
    const oneSided = withCategories([
      ["food", "nightlife", "food"],
      ["food", "nightlife", "shopping"],
    ]);
    const balanced = withCategories([
      ["nature", "food", "nightlife"],
      ["sight", "food", "nature"],
    ]);
    expect(groupFairness(balanced, [mei, arjun]).score).toBeGreaterThan(groupFairness(oneSided, [mei, arjun]).score);
  });

  it("flags over-budget days, ignoring optional extras", () => {
    const plan = withCategories([["food", "nightlife", "food"]]);
    plan.days[0].places[2].estCost = 5000; // 500 + 500 + 5000 = 6000 > 3000
    expect(scorePerson(plan, mei).overBudget).toBe(true);
    plan.days[0].places[2].optional = true; // now 1000 essential
    expect(scorePerson(plan, mei).overBudget).toBe(false);
  });

  it("notes when the pace is too busy and counts stops you voted against", () => {
    const busy = withCategories([["food", "food", "nightlife", "food", "shopping", "food", "nightlife"]]);
    const p = scorePerson(busy, mei, new Set(["stop 0-0"]));
    expect(p.paceNote).toMatch(/busier than their relaxed pace/);
    expect(p.dislikedStops).toBe(1);
  });

  it("treats people who haven't done the quiz as easy-going", () => {
    const p = scorePerson(withCategories([["food", "sight"]]), { userId: "x", name: "Sam", prefs: null });
    expect(p.answered).toBe(false);
    expect(p.score).toBeGreaterThan(50);
  });
});

describe("toPreferences", () => {
  it("reads a database row and fills gaps with neutral answers", () => {
    const p = toPreferences({
      pace: "weird",
      daily_budget: "2500.00",
      interests: { food: 2, nature: 7 },
      dealbreakers: null,
    });
    expect(p.pace).toBe("balanced");
    expect(p.dailyBudget).toBe(2500);
    expect(p.interests.food).toBe(2);
    expect(p.interests.nature).toBe(NEUTRAL.interests.nature);
    expect(p.dealbreakers).toEqual([]);
  });
});

describe("re-plan request", () => {
  const msg = replanRequest(
    DEMO_ITINERARY,
    [mei, arjun, { userId: "s", name: "Sam", prefs: null }],
    [{ placeId: DEMO_ITINERARY.days[0].places[2].id as string, up: [], down: ["Arjun"] }],
    "more street food",
  );

  it("includes everyone's tastes, dealbreakers and the group's request", () => {
    expect(msg).toContain("Mei: pace relaxed; budget 3000 JPY/day");
    expect(msg).toContain("DEALBREAKERS: Vegetarian");
    expect(msg).toContain("DEALBREAKERS: No hiking");
    expect(msg).toContain("Sam (hasn't done the quiz");
    expect(msg).toContain('"more street food"');
  });

  it("lists stops the group voted out, and code can check whether they're gone", () => {
    expect(msg).toContain(
      "REMOVE these stops (the group voted against them) and put something different in their place, ideally for the people who voted against: Pontocho Alley.",
    );
    const votes = [
      { placeId: DEMO_ITINERARY.days[0].places[2].id as string, up: [], down: ["Arjun"] },
      { placeId: DEMO_ITINERARY.days[0].places[0].id as string, up: ["Mei"], down: ["Arjun"] }, // tie: keep
    ];
    expect(votedOut(DEMO_ITINERARY, votes)).toEqual(["Pontocho Alley"]);
    expect(stillIn(DEMO_ITINERARY, ["pontocho alley", "Gion"])).toEqual(["pontocho alley"]);
  });

  it("shows votes next to stops and uses the slowest pace and lowest budget", () => {
    expect(msg).toContain("Pontocho Alley [culture, 3000 JPY] (👎 Arjun)");
    expect(msg).toContain("slowest pace (relaxed");
    expect(msg).toContain("at most 3000 JPY per person");
    expect(msg).toContain("start date 2027-05-17");
  });
});

describe("markExtras", () => {
  it("marks the priciest stops optional until each day fits the lowest budget", () => {
    const plan = withCategories([["food", "sight", "food"]]);
    plan.days[0].places[0].estCost = 40;
    plan.days[0].places[1].estCost = 22;
    plan.days[0].places[2].estCost = 15;
    const { itinerary, marked } = markExtras(plan, 30);
    expect(marked).toBe(2);
    expect(itinerary.days[0].places.map((p) => !!p.optional)).toEqual([true, true, false]);
    expect(scorePerson(itinerary, { ...mei, prefs: { ...foodie, dailyBudget: 30 } }).overBudget).toBe(false);
    expect(plan.days[0].places[0].optional).toBeUndefined(); // input not mutated
  });

  it("leaves plans alone when there's no budget or it already fits", () => {
    const plan = withCategories([["food", "sight"]]);
    expect(markExtras(plan, null).marked).toBe(0);
    expect(markExtras(plan, 5000).marked).toBe(0);
  });
});
