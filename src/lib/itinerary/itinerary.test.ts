import { beforeEach, describe, expect, it, vi } from "vitest";
import { repairItineraryInput } from "../ai/repair";
import { summarizeForModel } from "../ai/tools";
import { __resetGeoState } from "../geo/geocode";
import { locateItinerary, plausibleRadiusKm } from "./locate";
import { dayColor, estimateTotal, ItineraryInput } from "./schema";

const place = (name: string, approx: [number, number], extra: Partial<Record<string, unknown>> = {}) => ({
  name,
  category: "sight" as const,
  time: "09:00",
  durationMinutes: 60,
  estCost: 500,
  note: "",
  approxLng: approx[0],
  approxLat: approx[1],
  ...extra,
});

const input = ItineraryInput.parse({
  title: "Kyoto test",
  destination: "Kyoto, Japan",
  currency: "JPY",
  budgetTotal: 1000,
  startDate: null,
  countryCode: null,
  tips: [],
  days: [
    { day: 1, title: "One", places: [place("Known", [135.77, 35.0]), place("Unknown nearby", [135.75, 35.02])] },
    { day: 2, title: "Two", places: [place("Hallucinated far away", [-74.0, 40.7])] },
  ],
});

/** Geocoders know "Known" and the destination; nothing else. */
const fetchImpl = vi.fn(async (url: RequestInfo | URL) => {
  const u = String(url);
  const q = new URL(u).searchParams.get("q") ?? "";
  const features =
    q.startsWith("Known") || q === "Kyoto, Japan"
      ? [{ geometry: { coordinates: q === "Kyoto, Japan" ? [135.768, 35.011] : [135.771, 35.001] }, properties: {} }]
      : [];
  return new Response(JSON.stringify(u.includes("photon") ? { features } : []), { status: 200 });
}) as unknown as typeof fetch;

beforeEach(() => __resetGeoState({ nominatimGapMs: 1 }));

describe("locateItinerary", () => {
  it("uses OpenStreetMap first, the AI's estimate second, and drops implausible estimates", async () => {
    const it = await locateItinerary(input, fetchImpl);
    const [known, nearby] = it.days[0].places;
    const [far] = it.days[1].places;
    expect(known).toMatchObject({ coordsSource: "osm", coords: [135.771, 35.001] });
    expect(nearby).toMatchObject({ coordsSource: "ai", coords: [135.75, 35.02] });
    expect(far).toMatchObject({ coordsSource: null, coords: null });
    expect(it.stats).toEqual({ places: 3, located: 1, approximate: 1, estTotal: 1500 });
    expect(it.center).toEqual([135.768, 35.011]);
  });

  it("summarises for the model without the full itinerary, flagging unverified places", async () => {
    const it = await locateItinerary(input, fetchImpl);
    const s = summarizeForModel(it);
    expect(s).toContain("1/3 places were verified");
    expect(s).toContain("Hallucinated far away (day 2)");
    expect(s).toContain("budget 1000 JPY");
    expect(s.length).toBeLessThan(600);
  });
});

describe("plausibleRadiusKm", () => {
  const JAPAN_CENTER: [number, number] = [138.25, 36.2];
  it("stays at city size for a city trip", () => {
    expect(
      plausibleRadiusKm(
        [135.768, 35.011],
        [
          [135.77, 35.0],
          [135.73, 35.04],
          [135.67, 35.02],
        ],
      ),
    ).toBe(80);
  });
  it("widens for a multi-city trip (Tokyo, Kyoto, Osaka from Japan's centre)", () => {
    const r = plausibleRadiusKm(JAPAN_CENTER, [
      [139.77, 35.68],
      [139.8, 35.71],
      [135.77, 35.0],
      [135.5, 34.69],
      [135.73, 35.04],
    ]);
    expect(r).toBeGreaterThan(300);
    expect(r).toBeLessThanOrEqual(1500);
  });
  it("one hallucinated far-away place can't widen a city trip", () => {
    const pts: [number, number][] = [
      [135.77, 35.0],
      [135.73, 35.04],
      [135.67, 35.02],
      [135.76, 34.97],
      [135.78, 35.01],
      [-74.0, 40.7],
    ];
    expect(plausibleRadiusKm([135.768, 35.011], pts)).toBe(80);
  });
});

describe("locateItinerary time budget", () => {
  it("falls back to the AI's estimates instead of waiting past the budget", async () => {
    const never = vi.fn(() => new Promise<Response>(() => {})) as unknown as typeof fetch; // geocoders hang
    const t = Date.now();
    const it = await locateItinerary(input, never, { budgetMs: 150 });
    expect(Date.now() - t).toBeLessThan(1500);
    expect(it.days[0].places.map((p) => p.coordsSource)).toEqual(["ai", "ai"]);
    expect(it.stats.located).toBe(0);
  });
});

describe("repairItineraryInput", () => {
  it("fixes the mistakes free models actually make", () => {
    const broken = {
      "-destination": "Kyoto, Japan",
      currency: "jpy",
      days: [
        {
          places: [
            place("Kinkaku-ji", [135.73, 35.04], { time: "9:00", note: "x".repeat(400), durationMinutes: 2000 }),
          ],
        },
      ],
    };
    const fixed = ItineraryInput.safeParse(repairItineraryInput(broken));
    expect(fixed.success).toBe(true);
    if (!fixed.success) return;
    expect(fixed.data.title).toBe("Trip to Kyoto, Japan");
    expect(fixed.data.currency).toBe("JPY");
    expect(fixed.data.budgetTotal).toBeNull();
    expect(fixed.data.days[0].day).toBe(1);
    expect(fixed.data.days[0].places[0]).toMatchObject({ time: "09:00", durationMinutes: 720 });
    expect(fixed.data.days[0].places[0].note).toHaveLength(240);
  });

  it("leaves hopeless input invalid so the model retries instead", () => {
    expect(ItineraryInput.safeParse(repairItineraryInput({ destination: "Kyoto" })).success).toBe(false);
  });
});

describe("helpers", () => {
  it("cycles day colours and sums costs", () => {
    expect(dayColor(1)).toBe(dayColor(11));
    expect(estimateTotal([{ places: [{ estCost: 2 }, { estCost: 3 }] }, { places: [] }])).toBe(5);
  });
});
