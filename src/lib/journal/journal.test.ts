import { describe, expect, it } from "vitest";
import { DEMO_ITINERARY } from "@/app/preview/trip/demo-data";
import { journalFacts, matchPhoto } from "./facts";
import { checkJournal } from "./write";

const it_ = DEMO_ITINERARY; // Day 1 = 2027-05-17: Kinkaku-ji 09:00, Nishiki Market, Pontocho Alley

describe("photo placement", () => {
  it("uses the photo's location first (nearest stop within 400 m)", () => {
    const nishiki = it_.days[0].places[1];
    const [lng, lat] = nishiki.coords as [number, number];
    expect(matchPhoto({ takenAt: null, lat: lat + 0.001, lng }, it_)).toEqual({
      day: 1,
      placeName: nishiki.name,
      how: "location",
    });
  });

  it("falls back to the time: the stop that had started by then", () => {
    const first = it_.days[0].places[0];
    const m = matchPhoto({ takenAt: `2027-05-17T${first.time.slice(0, 2)}:20`, lat: null, lng: null }, it_);
    expect(m).toEqual({ day: 1, placeName: first.name, how: "time" });
  });

  it("knows the day but not the stop when the time is far from any stop, and nothing without data", () => {
    expect(matchPhoto({ takenAt: "2027-05-18T05:00", lat: null, lng: null }, it_)).toEqual({
      day: 2,
      placeName: null,
      how: "time",
    });
    expect(matchPhoto({ takenAt: null, lat: 0, lng: 0 }, it_)).toEqual({ day: null, placeName: null, how: "none" });
  });
});

describe("journal facts", () => {
  it("counts only ticked stops when the Today tab was used, and computes distance and favourites in code", () => {
    const f = journalFacts(it_, {
      travellers: 3,
      done: { 1: ["Kinkaku-ji", "Nishiki Market"] },
      netVotes: new Map([["nishiki market", 2]]),
      spentPerPerson: 12000,
    });
    expect(f.days[0].stops.map((s) => s.name)).toEqual(["Kinkaku-ji", "Nishiki Market"]);
    expect(f.days[0].skipped).toEqual(["Pontocho Alley"]);
    expect(f.days[0].stops[1].favourite).toBe(true);
    expect(f.days[0].km).toBeGreaterThan(3);
    expect(f.days[1].stops).toHaveLength(3); // no ticks that day → all planned stops count
    expect(f.stats).toMatchObject({ days: 2, stops: 5, spent: 12000, currency: "JPY" });
  });

  it("fixes an AI highlight that isn't one of that day's stops", () => {
    const f = journalFacts(it_, { travellers: 1, netVotes: new Map([["tenryu-ji", 1]]) });
    const j = checkJournal(
      {
        title: "T",
        intro: "I",
        closing: "C",
        days: [
          { day: 1, highlight: "nishiki market", entry: "Day one." },
          { day: 2, highlight: "Tokyo Tower", entry: "Day two." },
        ],
      },
      f,
    );
    expect(j.days[0].highlight).toBe("Nishiki Market"); // case fixed
    expect(j.days[1].highlight).toBe("Tenryu-ji"); // invented → the group favourite
    expect(j.days[1].date).toBe("2027-05-18");
  });
});

describe("clip", () => {
  it("trims long AI text at a word boundary", async () => {
    const { clip } = await import("./write");
    expect(clip("Short title", 90)).toBe("Short title");
    expect(clip("Kyoto with friends: Kinkaku-ji, Nishiki Market, Pontocho Alley", 30)).toBe("Kyoto with friends…");
  });
});
