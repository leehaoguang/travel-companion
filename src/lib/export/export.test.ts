import { describe, expect, it } from "vitest";
import { DEMO_ITINERARY } from "@/app/preview/trip/demo-data";
import { googleMapsDayUrl, icsFileName, toIcs } from "./export";

describe("calendar export (.ics)", () => {
  const ics = toIcs(DEMO_ITINERARY, { now: new Date("2026-12-03T10:00:00Z"), uidBase: "t1" }) ?? "";

  it("has one event per stop on the real dates, in local (floating) time", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(6);
    // Day 1 = 17 May 2027; Kinkaku-ji 09:00 for 90 min
    expect(ics).toContain("DTSTART:20270517T090000\r\nDTEND:20270517T103000");
    // Day 2 = 18 May; Fushimi Inari 15:00
    expect(ics).toContain("DTSTART:20270518T150000");
    expect(ics).toContain("UID:t1-d1-s0@trip-companion-ai");
    expect(ics).toContain("GEO:35.039400;135.729200");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("escapes special characters and folds long lines", () => {
    const it2 = structuredClone(DEMO_ITINERARY);
    it2.days[0].places[0].name = "Tea, cakes; and \\ more";
    it2.days[0].places[0].note = "A very long note ".repeat(10);
    const out = toIcs(it2) ?? "";
    expect(out).toContain(["SUMMARY:Tea", ", cakes", "; and ", "", " more"].join("\\"));
    for (const line of out.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });

  it("needs a start date", () => {
    expect(toIcs({ ...DEMO_ITINERARY, startDate: null })).toBeNull();
    expect(icsFileName("Kyoto with friends!")).toBe("kyoto-with-friends.ics");
  });
});

describe("Google Maps export", () => {
  it("routes a day from the first stop through the others", () => {
    const url = new URL(googleMapsDayUrl(DEMO_ITINERARY.days[0], DEMO_ITINERARY.destination) ?? "");
    expect(url.origin + url.pathname).toBe("https://www.google.com/maps/dir/");
    expect(url.searchParams.get("origin")).toBe("35.039400,135.729200");
    expect(url.searchParams.get("waypoints")).toBe("35.005000,135.765600");
    expect(url.searchParams.get("destination")).toBe("35.006200,135.771200");
    expect(url.searchParams.get("travelmode")).toBe("walking");
  });

  it("starts from your position when given, and uses names when a stop has no map pin", () => {
    const day = structuredClone(DEMO_ITINERARY.days[0]);
    day.places[1].coords = null;
    const url = new URL(googleMapsDayUrl(day, "Kyoto, Japan", { from: [135.7, 35.0], mode: "transit" }) ?? "");
    expect(url.searchParams.get("origin")).toBe("35.000000,135.700000");
    expect(url.searchParams.get("waypoints")).toBe("35.039400,135.729200|Nishiki Market, Kyoto, Japan");
    expect(url.searchParams.get("travelmode")).toBe("transit");
  });
});
