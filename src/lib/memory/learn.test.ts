import { describe, expect, it } from "vitest";
import { NEUTRAL } from "../group/preferences";
import { classifyNote, deriveMemories, memoryPrompt, styleSummary } from "./learn";

const vote = (placeName: string, value: 1 | -1, at: string, category = "food") => ({
  placeName,
  category,
  destination: "Kyoto, Japan",
  value,
  tripId: "t1",
  at,
});

describe("travel-style memory", () => {
  it("learns from the latest quiz answers, votes and trip patterns", () => {
    const m = deriveMemories({
      quiz: [
        { prefs: { ...NEUTRAL, pace: "packed" }, tripId: "old", at: "2026-01-01" },
        {
          prefs: {
            ...NEUTRAL,
            pace: "relaxed",
            interests: { ...NEUTRAL.interests, food: 2, nightlife: 0 },
            dealbreakers: ["Vegetarian", "No hiking"],
          },
          tripId: "t1",
          at: "2026-06-01",
        },
      ],
      votes: [vote("Nishiki Market", 1, "2026-06-02"), vote("Kyoto Tower", -1, "2026-06-03", "sight")],
      trips: [
        { tripId: "t1", destination: "Kyoto, Japan", days: 2, categories: ["food", "food", "culture", "sight"] },
        { tripId: "t2", destination: "Taipei, Taiwan", days: 1, categories: ["food", "nightlife"] },
      ],
    });
    const texts = m.map((x) => `${x.kind}:${x.text}`);
    expect(texts).toContain("note:Prefers a relaxed pace (about 3 stops a day)");
    expect(texts).not.toContain("note:Prefers a packed pace (about 6 stops a day)");
    expect(texts).toContain("like:Loves food");
    expect(texts).toContain("avoid:Not into nightlife");
    expect(texts).toContain("note:Eats vegetarian");
    expect(texts).toContain("avoid:No hiking");
    expect(texts).toContain("like:Liked Nishiki Market (food, Kyoto)");
    expect(texts).toContain("avoid:Voted against Kyoto Tower (sight, Kyoto)");
    expect(texts).toContain("like:Often plans food stops");
    expect(texts).toContain("note:Has planned trips to Kyoto, Taipei");
  });

  it("uses only the newest vote per place, and one trip isn't a pattern", () => {
    const m = deriveMemories({
      quiz: [],
      votes: [vote("Nishiki Market", 1, "2026-01-01"), vote("Nishiki Market", -1, "2026-02-01")],
      trips: [{ tripId: "t1", destination: "Kyoto", days: 1, categories: ["food"] }],
    });
    expect(m.map((x) => x.text)).toEqual(["Voted against Nishiki Market (food, Kyoto)"]);
  });

  it("sorts typed notes into likes, avoids and notes", () => {
    expect(classifyNote("I don't eat pork")?.kind).toBe("avoid");
    expect(classifyNote("  I love   night markets ")).toEqual({
      kind: "like",
      text: "I love night markets",
      source: "you",
    });
    expect(classifyNote("Travelling with a toddler")?.kind).toBe("note");
    expect(classifyNote(" ")).toBeNull();
  });

  it("always tells the planner your own notes, diet and pace, then what's relevant", () => {
    const all = [
      { kind: "note" as const, text: "Prefers a relaxed pace (about 3 stops a day)", source: "quiz" as const },
      { kind: "note" as const, text: "Eats vegetarian", source: "quiz" as const },
      { kind: "avoid" as const, text: "I don't eat pork", source: "you" as const },
      { kind: "like" as const, text: "Liked Nishiki Market (food, Kyoto)", source: "vote" as const },
      { kind: "like" as const, text: "Liked Louvre (culture, Paris)", source: "vote" as const },
    ];
    const prompt = memoryPrompt(all, [all[3]]) ?? "";
    expect(prompt).toContain("- Note: Eats vegetarian");
    expect(prompt).toContain("- Avoid: I don't eat pork (they told us)");
    expect(prompt).toContain("Nishiki Market");
    expect(prompt).not.toContain("Louvre");
    expect(memoryPrompt([], [])).toBeNull();
    expect(styleSummary(all).pace).toBe("relaxed");
  });
});

describe("pace rule", () => {
  it("turns a remembered pace into an explicit rule for the planner", () => {
    const pace = {
      kind: "note" as const,
      text: "Prefers a relaxed pace (about 3 stops a day)",
      source: "quiz" as const,
    };
    expect(memoryPrompt([pace], [])).toContain("plan about 3 stops a day (meals included): at least 2 and at most 4");
  });
});
