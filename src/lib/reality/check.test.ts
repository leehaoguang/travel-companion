import { beforeEach, describe, expect, it, vi } from "vitest";
import { __resetGeoState } from "../geo/geocode";
import type { Itinerary } from "../itinerary/schema";
import { __clearRealityCache } from "./cache";
import { checkItinerary, fixRequest } from "./check";
import { evaluateHours, localDateTime } from "./hours";

const place = (name: string, time: string, coords: [number, number], extra: Record<string, unknown> = {}) => ({
  name,
  category: "sight" as const,
  time,
  durationMinutes: 90,
  estCost: 0,
  note: "",
  approxLng: coords[0],
  approxLat: coords[1],
  coords,
  coordsSource: "osm" as const,
  osmId: null as string | null,
  ...extra,
});

// Monday 17 May 2027 in Taipei
const trip = (overrides: Partial<Itinerary> = {}): Itinerary => ({
  title: "Test",
  destination: "Taipei, Taiwan",
  currency: "TWD",
  budgetTotal: null,
  startDate: "2027-05-17",
  countryCode: "SG",
  tips: [],
  center: [121.56, 25.03],
  stats: { places: 3, located: 3, approximate: 0, estTotal: 0 },
  days: [
    {
      day: 1,
      title: "Museums",
      places: [
        place("National Palace Museum", "09:30", [121.5485, 25.1024], { osmId: "W1" }),
        place("Far Away Temple", "11:15", [121.8, 25.2], { osmId: "W2" }),
        place("Elephant Mountain", "15:00", [121.5767, 25.0273], { category: "nature" }),
      ],
    },
  ],
  ...overrides,
});

/** Fake versions of every outside service the check uses. */
function fakeServices({ down = false } = {}) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (down) throw new TypeError("fetch failed");
    if (url.includes("nominatim") && url.includes("/lookup")) {
      return Response.json([
        { osm_type: "way", osm_id: 1, extratags: { opening_hours: "Tu-Su 09:00-17:00" } }, // closed Mondays
        { osm_type: "way", osm_id: 2, extratags: { opening_hours: "Mo-Su 08:00-20:00" } },
      ]);
    }
    if (url.includes("routed-foot")) {
      return Response.json({
        code: "Ok",
        routes: [
          {
            legs: [
              { duration: 6000, distance: 30000 },
              { duration: 7200, distance: 35000 },
            ],
          },
        ],
      });
    }
    if (url.includes("routed-car")) {
      // 60 min by car → ~83 min ride: arriving at Far Away Temple long after 11:15
      return Response.json({
        code: "Ok",
        routes: [
          {
            legs: [
              { duration: 3600, distance: 32000 },
              { duration: 1200, distance: 30000 },
            ],
          },
        ],
      });
    }
    if (url.includes("archive-api.open-meteo")) {
      return Response.json({
        daily: { time: ["2026-05-17"], precipitation_sum: [12], temperature_2m_max: [30], temperature_2m_min: [23] },
      });
    }
    if (url.includes("date.nager.at"))
      return Response.json([{ date: "2027-05-17", name: "Test Holiday", global: true }]);
    return new Response("not found", { status: 404 });
  }) as unknown as typeof fetch;
}

beforeEach(() => {
  __clearRealityCache();
  __resetGeoState({ nominatimGapMs: 1 });
});

describe("evaluateHours", () => {
  const mon = (t: string) => localDateTime("2027-05-17", t);
  it("knows a museum is closed on Mondays", () => {
    expect(evaluateHours("Tu-Su 09:00-17:00", "TW", mon("10:00"), 90).status).toBe("closed");
  });
  it("flags a visit that runs past closing time", () => {
    const r = evaluateHours("Mo-Su 09:00-17:00", "TW", mon("16:30"), 90);
    expect(r).toEqual({ status: "closes-during", text: "09:00–17:00" });
  });
  it("flags arriving well before opening", () => {
    expect(evaluateHours("Mo-Su 11:00-22:00", "TW", mon("09:30"), 120).status).toBe("opens-late");
  });
  it("is open within hours, says 24 hours, and never guesses", () => {
    expect(evaluateHours("Mo-Su 09:00-17:00", "TW", mon("10:00"), 90).status).toBe("open");
    expect(evaluateHours("24/7", "TW", mon("03:00"), 60).text).toBe("open 24 hours");
    expect(evaluateHours(null, "TW", mon("10:00"), 60).status).toBe("unknown");
    expect(evaluateHours("not a real spec ###", "TW", mon("10:00"), 60).status).toBe("unknown");
  });
});

describe("checkItinerary", () => {
  it("finds a closed museum, a late arrival, rain on an outdoor stop and a holiday", async () => {
    const r = await checkItinerary(trip(), { fetchImpl: fakeServices(), now: new Date("2026-12-01T00:00:00Z") });
    const d = r.days[0];
    expect(d.date).toBe("2027-05-17");
    expect(d.weekday).toBe("Monday");
    expect(d.holiday).toBe("Test Holiday");
    expect(d.weather).toMatchObject({ source: "typical", rainChance: 100 });
    expect(d.stops[0]).toMatchObject({ hours: "closed" });
    expect(d.stops[1].travel).toMatchObject({ mode: "ride", minutes: 83 });
    expect(d.stops[1].lateBy).toBeGreaterThan(60);
    const kinds = d.issues.map((i) => `${i.level}:${i.kind}`);
    expect(kinds).toEqual(expect.arrayContaining(["error:closed", "error:late", "info:rain", "info:holiday"]));
    expect(d.issues.find((i) => i.kind === "closed")?.message).toContain("closed on Test Holiday (Monday)");
    expect(d.ok).toBe(false);
    expect(r.summary).toMatchObject({ days: 1, okDays: 0, hoursKnown: 2, stops: 3 });
  });

  it("long day-trip legs are estimated as a train, not a taxi", async () => {
    const { legsForDay } = await import("./travel");
    const f = vi.fn(async (u: RequestInfo | URL) =>
      String(u).includes("routed-car")
        ? Response.json({ code: "Ok", routes: [{ legs: [{ duration: 9000, distance: 140000 }] }] }) // 2.5 h, 140 km
        : Response.json({ code: "Ok", routes: [{ legs: [{ duration: 100000, distance: 130000 }] }] }),
    ) as unknown as typeof fetch;
    const [leg] = await legsForDay(
      [
        [139.767, 35.681],
        [139.599, 36.758],
      ],
      f,
    ); // Tokyo → Nikko
    expect(leg.mode).toBe("ride");
    expect(leg.minutes).toBe(Math.round((140 / 70) * 60 + 25)); // 145 min, not 2.5h × 1.3 + 5 = 200 min
  });

  it("still answers when every outside service is down (no crash, honest unknowns)", async () => {
    const r = await checkItinerary(trip(), { fetchImpl: fakeServices({ down: true }), budgetMs: 2000 });
    const d = r.days[0];
    expect(d.stops.every((s) => s.hours === "unknown")).toBe(true);
    expect(d.stops[1].travel?.estimated).toBe(true); // distance-based fallback
    expect(d.weather).toBeNull();
  });

  it("asks for dates when there are none", async () => {
    const r = await checkItinerary(trip({ startDate: null }), { fetchImpl: fakeServices() });
    expect(r.notes[0]).toMatch(/Add travel dates/);
    expect(r.days[0].date).toBeNull();
    expect(r.days[0].stops[0].hours).toBe("unknown");
  });
});

describe("fixRequest", () => {
  it("tells the AI exactly what's wrong and to leave other days alone", async () => {
    const it2 = trip();
    const r = await checkItinerary(it2, { fetchImpl: fakeServices(), now: new Date("2026-12-01T00:00:00Z") });
    const msg = fixRequest(r.days[0], it2.days[0].places);
    expect(msg).toContain("Please fix Day 1 (Monday 2027-05-17)");
    expect(msg).toContain("National Palace Museum is closed");
    expect(msg).toContain("keep every other day exactly the same");
    expect(msg).not.toContain("Test Holiday (public holiday)"); // info-level notes aren't "problems"
  });
});

describe("reflowDay", () => {
  it("pushes unreachable stops later (rounded to 5 min), never earlier, never reorders", async () => {
    const { reflowDay } = await import("./reflow");
    const day = [
      { name: "A", time: "09:00", durationMinutes: 90 },
      { name: "B", time: "10:30", durationMinutes: 60 }, // 25 min away → earliest 10:55
      { name: "C", time: "15:00", durationMinutes: 60 }, // plenty of slack → unchanged
    ];
    const r = reflowDay(day, [null, 25, 10]);
    expect(r.places.map((p) => p.time)).toEqual(["09:00", "10:55", "15:00"]);
    expect(r.moved).toBe(1);
    expect(day[1].time).toBe("10:30"); // input untouched
  });

  it("chains: a delay early in the day pushes later stops too, but unknown travel breaks the chain", async () => {
    const { reflowDay } = await import("./reflow");
    const day = [
      { time: "09:00", durationMinutes: 120 },
      { time: "10:00", durationMinutes: 60 },
      { time: "11:00", durationMinutes: 60 },
      { time: "11:30", durationMinutes: 30 },
    ];
    const r = reflowDay(day, [null, 20, 13, null]);
    expect(r.places.map((p) => p.time)).toEqual(["09:00", "11:20", "12:35", "11:30"]);
  });
});
