import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LngLat } from "./distance";
import { distanceKm } from "./distance";
import { __resetGeoState, geocodeDestination, geocodePlace, mapLimit, nameVariants } from "./geocode";

const KYOTO: LngLat = [135.768, 35.011];

const photonBody = (coords: LngLat[], name = "Place") => ({
  features: coords.map((c, i) => ({
    geometry: { coordinates: c },
    properties: { osm_type: "N", osm_id: 100 + i, name, city: "Kyoto", country: "Japan" },
  })),
});
const nominatimBody = (coords: LngLat[]) =>
  coords.map(([lon, lat], i) => ({ lat: String(lat), lon: String(lon), osm_type: "way", osm_id: 200 + i }));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** A fake fetch that routes to Photon / Nominatim handlers and records calls. */
function fakeFetch(handlers: { photon?: () => Response | Promise<Response>; nominatim?: () => Response }) {
  const calls: string[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("photon.komoot.io")) {
      calls.push("photon");
      if (!handlers.photon) throw new TypeError("fetch failed");
      return handlers.photon();
    }
    calls.push("nominatim");
    if (!handlers.nominatim) throw new TypeError("fetch failed");
    return handlers.nominatim();
  });
  return { fetch: fn as unknown as typeof fetch, calls };
}

beforeEach(() => __resetGeoState({ nominatimGapMs: 1 }));

describe("distanceKm", () => {
  it("matches a known distance (Kyoto → Osaka ≈ 43 km)", () => {
    expect(distanceKm(KYOTO, [135.502, 34.694])).toBeGreaterThan(38);
    expect(distanceKm(KYOTO, [135.502, 34.694])).toBeLessThan(48);
  });
});

describe("geocodePlace", () => {
  it("uses Photon when it answers", async () => {
    const f = fakeFetch({ photon: () => json(photonBody([[135.766, 35.005]], "Nishiki Market")) });
    const hit = await geocodePlace("Nishiki Market", "Kyoto, Japan", KYOTO, { fetchImpl: f.fetch });
    expect(hit?.source).toBe("photon");
    expect(hit?.coords).toEqual([135.766, 35.005]);
    expect(f.calls).toEqual(["photon"]);
  });

  it("falls back to Nominatim when Photon is down, then skips Photon while it cools down", async () => {
    const f = fakeFetch({ nominatim: () => json(nominatimBody([[135.793, 35.012]])) });
    const a = await geocodePlace("Nanzen-ji", "Kyoto, Japan", KYOTO, { fetchImpl: f.fetch });
    const b = await geocodePlace("Ginkaku-ji", "Kyoto, Japan", KYOTO, { fetchImpl: f.fetch });
    expect(a?.source).toBe("nominatim");
    expect(b?.source).toBe("nominatim");
    expect(f.calls).toEqual(["photon", "nominatim", "nominatim"]); // Photon tried once, then circuit open
  });

  it("accepts a match near the AI's estimate even when far from the destination centre (multi-city)", async () => {
    const osakaCastle: LngLat = [135.526, 34.687];
    const f = fakeFetch({ photon: () => json(photonBody([osakaCastle])) });
    const hit = await geocodePlace("Osaka Castle", "Japan", [138.25, 36.2], {
      fetchImpl: f.fetch,
      near: [135.52, 34.69],
    });
    expect(hit?.coords).toEqual(osakaCastle);
  });

  it("when several places share a name, picks the one nearest the AI's estimate", async () => {
    const wrongCafe: LngLat = [2.39, 48.84]; // another "Café Marly" across Paris (Photon's first result)
    const louvreCafe: LngLat = [2.3355, 48.8612];
    const f = fakeFetch({ photon: () => json(photonBody([wrongCafe, louvreCafe])) });
    const hit = await geocodePlace("Café Marly", "Paris, France", [2.3522, 48.8566], {
      fetchImpl: f.fetch,
      near: [2.336, 48.861],
    });
    expect(hit?.coords).toEqual(louvreCafe);
  });

  it("rejects a same-name place far from the AI's estimate (Café Marly in Marly-le-Roi, not the Louvre)", async () => {
    const marlyLeRoi: LngLat = [2.0955, 48.8713];
    const f = fakeFetch({
      photon: () => json(photonBody([marlyLeRoi])),
      nominatim: () => json(nominatimBody([marlyLeRoi])),
    });
    const hit = await geocodePlace("Café Marly", "Paris, France", [2.3522, 48.8566], {
      fetchImpl: f.fetch,
      near: [2.3385, 48.8611],
    });
    expect(hit).toBeNull(); // → the AI's own estimate is used, marked approximate
  });

  it("rejects results far from the destination", async () => {
    const sydney: LngLat = [151.2, -33.87];
    const f = fakeFetch({ photon: () => json(photonBody([sydney])), nominatim: () => json(nominatimBody([sydney])) });
    expect(await geocodePlace("Central Station", "Kyoto, Japan", KYOTO, { fetchImpl: f.fetch })).toBeNull();
  });

  it("never caches a failure: a later call tries again", async () => {
    const down = fakeFetch({});
    await expect(geocodePlace("Tofuku-ji", "Kyoto, Japan", KYOTO, { fetchImpl: down.fetch })).rejects.toThrow();
    __resetGeoState({ nominatimGapMs: 1 }); // providers recover (memory cache was empty anyway)
    const up = fakeFetch({ photon: () => json(photonBody([[135.774, 34.976]])) });
    expect((await geocodePlace("Tofuku-ji", "Kyoto, Japan", KYOTO, { fetchImpl: up.fetch }))?.coords).toEqual([
      135.774, 34.976,
    ]);
  });

  it("caches genuine results in memory", async () => {
    const f = fakeFetch({ photon: () => json(photonBody([[135.729, 35.039]])) });
    await geocodePlace("Kinkaku-ji", "Kyoto, Japan", KYOTO, { fetchImpl: f.fetch });
    await geocodePlace("Kinkaku-ji", "Kyoto, Japan", KYOTO, { fetchImpl: f.fetch });
    expect(f.calls).toEqual(["photon"]);
  });
});

describe("nameVariants", () => {
  it("drops subtitles and generic suffixes the AI adds", () => {
    expect(nameVariants("Cheong Fatt Tze - The Blue Mansion")).toEqual([
      "Cheong Fatt Tze - The Blue Mansion",
      "Cheong Fatt Tze",
    ]);
    expect(nameVariants("Kebaya Dining Room")).toEqual(["Kebaya Dining Room", "Kebaya"]);
    expect(nameVariants("Senso-ji (Asakusa)")).toEqual(["Senso-ji (Asakusa)", "Senso-ji"]);
    expect(nameVariants("Kinkaku-ji")).toEqual(["Kinkaku-ji"]);
  });

  it("tries a simpler name only when the full one finds nothing", async () => {
    const asked: string[] = [];
    const f = vi.fn(async (input: RequestInfo | URL) => {
      const q = new URL(String(input)).searchParams.get("q") ?? "";
      asked.push(q);
      const found = q.startsWith("Kebaya,") ? [[100.335, 5.418] as LngLat] : [];
      return json(photonBody(found));
    }) as unknown as typeof fetch;
    const hit = await geocodePlace("Kebaya Dining Room", "Penang, Malaysia", [100.33, 5.41], { fetchImpl: f });
    expect(hit?.coords).toEqual([100.335, 5.418]);
    expect(asked[0]).toBe("Kebaya Dining Room, Penang");
  });
});

describe("geocodeDestination", () => {
  it("returns the first match", async () => {
    const f = fakeFetch({ photon: () => json(photonBody([KYOTO], "Kyoto")) });
    expect((await geocodeDestination("Kyoto, Japan", f.fetch))?.coords).toEqual(KYOTO);
  });
});

describe("mapLimit", () => {
  it("keeps order and never exceeds the concurrency limit", async () => {
    let inFlight = 0;
    let peak = 0;
    const out = await mapLimit([1, 2, 3, 4, 5], 2, async (n) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      return n * 10;
    });
    expect(out).toEqual([10, 20, 30, 40, 50]);
    expect(peak).toBe(2);
  });
});
