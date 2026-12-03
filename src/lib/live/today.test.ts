import { describe, expect, it } from "vitest";
import { DEMO_ITINERARY } from "@/app/preview/trip/demo-data";
import type { Place } from "../itinerary/schema";
import { insertStop, liveStatus, runningLate, toMin, toTime, tripDayFor } from "./today";

const stop = (name: string, time: string, durationMinutes = 60, extra: Partial<Place> = {}): Place => ({
  ...DEMO_ITINERARY.days[0].places[0],
  name,
  time,
  durationMinutes,
  ...extra,
});

describe("time helpers", () => {
  it("rounds up to 5 minutes and caps at 23:55", () => {
    expect(toTime(toMin("09:02"))).toBe("09:05");
    expect(toTime(24 * 60 + 30)).toBe("23:55");
  });
});

describe("which day is today", () => {
  it("maps calendar dates to trip days", () => {
    expect(tripDayFor(DEMO_ITINERARY, "2027-05-17")).toBe(1);
    expect(tripDayFor(DEMO_ITINERARY, "2027-05-18")).toBe(2);
    expect(tripDayFor(DEMO_ITINERARY, "2027-05-19")).toBeNull();
    expect(tripDayFor({ ...DEMO_ITINERARY, startDate: null }, "2027-05-17")).toBeNull();
  });
});

describe("what's on now and next", () => {
  const day = { places: [stop("A", "09:00", 60), stop("B", "11:00", 60), stop("C", "14:00", 60)] };

  it("finds the current and next stop", () => {
    const s = liveStatus(day, toMin("09:30"));
    expect(s).toMatchObject({ current: 0, next: 1, startsIn: 90, lateBy: 0, finished: false });
  });

  it("between stops, the next one is coming up", () => {
    expect(liveStatus(day, toMin("10:15"))).toMatchObject({ current: null, next: 1, startsIn: 45 });
  });

  it("knows you're late when a stop's time has passed and it isn't done", () => {
    const s = liveStatus(day, toMin("15:30"), new Set([0, 1]));
    expect(s).toMatchObject({ current: null, next: 2, lateBy: 90 });
  });

  it("is finished when everything is done", () => {
    expect(liveStatus(day, toMin("16:00"), new Set([0, 1, 2])).finished).toBe(true);
  });
});

describe("running late", () => {
  it("pushes the rest of the day back, using up free time between stops", () => {
    const day = { places: [stop("A", "09:00", 60), stop("B", "11:00", 60), stop("C", "13:00", 60)] };
    // It's 11:40 and you haven't reached B yet: B starts at 11:55 (now + 15), C keeps its 60 min gap.
    const r = runningLate(day, toMin("11:40"), 1);
    expect(r.places.map((p) => p.time)).toEqual(["09:00", "11:55", "13:25"]);
    expect(r.moved).toEqual([
      { name: "B", from: "11:00", to: "11:55" },
      { name: "C", from: "13:00", to: "13:25" }, // the 60 min of free time shrinks to a 30 min walk
    ]);
    expect(r.dropped).toEqual([]);
  });

  it("drops the least-wanted stop when the day no longer fits", () => {
    const day = {
      places: [
        stop("Lunch", "12:00", 60, { category: "food" }),
        stop("Museum", "14:00", 120),
        stop("Tower", "17:00", 90),
        stop("Dinner", "20:00", 90, { category: "food" }),
      ],
    };
    // Very late (15:00, haven't had lunch yet). Tower has 2 👎, so it goes first.
    const r = runningLate(day, toMin("15:00"), 0, { score: new Map([["Tower", -2]]) });
    expect(r.dropped).toEqual(["Tower"]);
    const end = Math.max(...r.places.map((p) => toMin(p.time) + p.durationMinutes));
    expect(end).toBeLessThanOrEqual(toMin("22:00"));
    expect(r.places.map((p) => p.name)).toEqual(["Lunch", "Museum", "Dinner"]);
  });

  it("prefers dropping optional extras, and keeps meals", () => {
    const day = {
      places: [
        stop("Temple", "10:00", 90),
        stop("Spa", "13:00", 180, { optional: true }),
        stop("Dinner", "19:00", 90, { category: "food" }),
      ],
    };
    const r = runningLate(day, toMin("17:00"), 0);
    expect(r.dropped).toEqual(["Spa"]);
    expect(r.places.map((p) => p.name)).toEqual(["Temple", "Dinner"]);
  });
});

describe("adding or swapping a stop", () => {
  const day = {
    places: [stop("A", "09:00", 60), stop("Park", "12:00", 90, { category: "nature" }), stop("C", "14:00", 60)],
  };

  it("adds a meal now and moves later stops if they'd overlap", () => {
    const r = insertStop(day, { ...stop("Ramen", "00:00", 45), category: "food" }, toMin("11:50"), 1);
    expect(r.places.map((p) => `${p.time} ${p.name}`)).toEqual(["09:00 A", "11:50 Ramen", "12:50 Park", "14:50 C"]);
    expect(r.added).toEqual(["Ramen"]);
  });

  it("swaps an outdoor stop for an indoor one at the same time", () => {
    const r = insertStop(day, stop("Museum", "00:00", 90), toMin("12:00"), 1, { replace: true });
    expect(r.places.map((p) => p.name)).toEqual(["A", "Museum", "C"]);
    expect(r.dropped).toEqual(["Park"]);
    expect(r.places[2].time).toBe("14:00");
  });
});
