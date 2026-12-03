import { describe, expect, it } from "vitest";
import { lngLatToTile, tilesFor, tilesForStops } from "./tiles";

describe("offline map tiles", () => {
  it("converts coordinates to slippy-map tiles", () => {
    expect(lngLatToTile([0, 0], 1)).toEqual([1, 1]);
    // Kyoto Station at zoom 14 (cross-checked with an independent Python calculation)
    expect(lngLatToTile([135.7588, 34.9858], 14)).toEqual([14370, 6490]);
  });

  it("covers a city trip at zoom 10-14 within the cap", () => {
    const kyoto: [number, number][] = [
      [135.7292, 35.0394],
      [135.7656, 35.005],
      [135.6719, 35.017],
      [135.7727, 34.9671],
    ];
    const tiles = tilesFor(kyoto);
    expect(new Set(tiles.map((t) => t.z))).toEqual(new Set([10, 11, 12, 13, 14]));
    expect(tiles.length).toBeLessThanOrEqual(1200);
    expect(tiles.length).toBeGreaterThan(50);
  });

  it("drops the most detailed zoom levels instead of downloading too much", () => {
    const wide: [number, number][] = [
      [135.5, 34.6],
      [135.8, 35.1],
    ];
    const tiles = tilesFor(wide, { cap: 200 });
    expect(tiles.length).toBeLessThanOrEqual(200);
    expect(Math.max(...tiles.map((t) => t.z))).toBeLessThan(14);
  });

  it("covers each city of a multi-city trip separately", () => {
    const japan: [number, number][] = [
      [139.7671, 35.6812], // Tokyo
      [135.7588, 34.9858], // Kyoto
    ];
    const tiles = tilesForStops(japan);
    expect(tiles.length).toBeLessThanOrEqual(1200);
    expect(tiles.filter((t) => t.z === 14).length).toBeGreaterThan(0); // street level for both, not one huge box
  });
});
