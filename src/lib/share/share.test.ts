import { describe, expect, it } from "vitest";
import { DEMO_ITINERARY, DEMO_JOURNAL } from "@/app/preview/trip/demo-data";
import { publicJournal, publicSnapshot, publicTexts, redact, slugFor } from "./snapshot";

describe("public trip pages", () => {
  it("removes contact details from text", () => {
    expect(redact("Call +65 9123 4567 or mail me@x.com, see www.deals.com")).toBe(
      "Call [removed] or mail [removed], see [removed]",
    );
    expect(redact("Open 09:00-17:00, 500 yen")).toBe("Open 09:00-17:00, 500 yen");
  });

  it("never publishes names, ids or spending", () => {
    const plan = {
      ...DEMO_ITINERARY,
      groupNote: "Mei gets the market",
      days: DEMO_ITINERARY.days.map((d) => ({ ...d, places: d.places.map((p) => ({ ...p, forWhom: ["Mei"] })) })),
    };
    const snap = publicSnapshot(plan);
    const json = JSON.stringify(snap);
    expect(snap.groupNote).toBeNull();
    expect(json).not.toContain("Mei");
    expect(json).not.toContain(DEMO_ITINERARY.days[0].places[0].id as string);
    expect(publicJournal(DEMO_JOURNAL).stats.spent).toBeNull();
    expect(publicTexts(snap, DEMO_JOURNAL)).toContain(DEMO_JOURNAL.intro);
  });

  it("makes readable, unguessable links", () => {
    expect(slugFor("Kyoto with Friends!", "ab12cd")).toBe("kyoto-with-friends-ab12cd");
    expect(slugFor("Café São Paulo", "ab12cd")).toBe("cafe-sao-paulo-ab12cd");
    expect(slugFor("東京", "ab12cd")).toBe("trip-ab12cd");
    expect(slugFor("x")).toMatch(/^x-[a-z0-9]{6}$/);
  });
});
