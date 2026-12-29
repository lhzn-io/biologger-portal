import { describe, expect, it } from "vitest";
import { solarElevation } from "./posture";
import { availableSeries, crossing, envelope, indexAtFraction, isConstant, lightAt, lightSpans, sharedRanges, stepExtremes, STRIP_SERIES } from "./strip";
import type { Track } from "./track";

describe("studio strip", () => {
  it("takes each column's min and max, skipping missing values", () => {
    const { lo, hi, min, max } = envelope([1, 5, NaN, 3, 2, 8, NaN, NaN], 4);
    expect([...lo]).toEqual([1, 3, 2, NaN]);
    expect([...hi]).toEqual([5, 3, 8, NaN]);
    expect([min, max]).toEqual([1, 8]);
  });

  it("keeps a flash that falls between two drawn points", () => {
    const light = [50, 50, 95, 50, NaN, NaN, 51, 52];
    expect(stepExtremes(light, [0, 4, 6], 8)).toEqual({ lo: [50, NaN, 51], hi: [95, NaN, 52] });
    // Every sample drawn: the two lines are the samples themselves.
    expect(stepExtremes(light, [2, 3], 4)).toEqual({ lo: [95, 50], hi: [95, 50] });
  });

  it("offers light only for bundles that have it", () => {
    const base = { depth: [], pitch: [], roll: [], vedba: [], odba: null, speed: null, current: null, accel: null } as unknown as Track;
    expect(availableSeries({ ...base, light: null }).map((s) => s.key)).not.toContain("light");
    expect(availableSeries({ ...base, light: new Float32Array(1) }).map((s) => s.key)).toContain("light");
  });

  it("offers ODBA only for bundles that have it", () => {
    const base = { depth: [], pitch: [], roll: [], vedba: [], speed: null, current: null, accel: null } as unknown as Track;
    expect(availableSeries({ ...base, odba: null }).map((s) => s.key)).not.toContain("odba");
    expect(availableSeries({ ...base, odba: new Float32Array(1) }).map((s) => s.key)).toContain("odba");
  });

  it("calls a speed that never changes assumed", () => {
    const base = { depth: [], pitch: [], roll: [], vedba: [], odba: null, current: null, accel: null } as unknown as Track;
    const label = (speed: number[]) =>
      availableSeries({ ...base, speed: Float32Array.from(speed) }).find((s) => s.key === "speed")!.label;
    expect(label([1, 1, NaN, 1])).toBe("assumed speed");
    expect(label([1, 1.2, 0.8])).toBe("water speed");
    expect(isConstant([NaN, 2, 2])).toBe(true);
  });

  it("offers the seafloor series only with a DEM", () => {
    const base = { depth: [], pitch: [], roll: [], vedba: [], odba: null, speed: null, current: null, accel: null } as unknown as Track;
    expect(availableSeries(base).map((s) => s.key)).not.toContain("seafloor");
    expect(availableSeries(base, {} as never).map((s) => s.key)).toEqual(expect.arrayContaining(["seafloor", "above"]));
  });

  it("puts depth and seafloor on one scale, other series on their own", () => {
    const by = (k: string) => STRIP_SERIES.find((s) => s.key === k)!;
    const r = sharedRanges([
      { s: by("depth"), min: 0, max: 600 },
      { s: by("seafloor"), min: 300, max: 1100 },
      { s: by("pitch"), min: -40, max: 50 },
    ]);
    expect(r.get("depth")).toEqual([0, 1100]);
    expect(r.get("seafloor")).toEqual([0, 1100]);
    expect(r.get("pitch")).toEqual([-40, 50]);
  });

  it("splits day, nautical twilight and night at the almanac's sunrise (-0.833 degrees) and -12 degrees", () => {
    expect(lightAt(0)).toBe("day");
    expect(lightAt(-0.833)).toBe("day");
    expect(lightAt(-0.9)).toBe("twilight");
    expect(lightAt(-12)).toBe("twilight");
    expect(lightAt(-12.1)).toBe("night");
  });

  // Reference times from the astral library (independent of this code) for 39.9 N, 69.3 W on 2025-08-28:
  // nautical dawn 09:00:01 UTC, sunrise 10:01:51, sunset 23:14:06.
  const at = (iso: string) => Date.parse(iso) / 1000;
  it("puts the sun where an almanac does", () => {
    expect(solarElevation(39.9, -69.3, at("2025-08-28T10:01:51Z"))).toBeCloseTo(-0.833, 1);
    expect(solarElevation(39.9, -69.3, at("2025-08-28T23:14:06Z"))).toBeCloseTo(-0.833, 1);
    expect(solarElevation(39.9, -69.3, at("2025-08-28T09:00:01Z"))).toBeCloseTo(-12, 1);
  });

  it("finds a crossing to the second", () => {
    const t = crossing((s) => s / 60, 0, 600, 4.25); // a line through 4.25 at 255 s
    expect(Math.abs(t - 255)).toBeLessThan(0.5);
  });

  it("puts a still track's band edges within a minute of the almanac's", () => {
    // One sample a minute at a fixed spot from 2025-08-28 06:00 to 12:00 UTC: night, nautical dawn, then day.
    const t0 = at("2025-08-28T06:00:00Z");
    const count = 361;
    const track = {
      count,
      lat: new Float32Array(count).fill(39.9),
      lon: new Float32Array(count).fill(-69.3),
      t: Float64Array.from({ length: count }, (_, i) => i * 60),
      manifest: { t0, rate_hz: 1 / 60 },
    } as unknown as Track;
    const spans = lightSpans(track, 50); // columns of 7.2 minutes, coarser than the strip's
    expect(spans.map((s) => s.light)).toEqual(["night", "twilight"]);
    expect(Math.abs(spans[0]!.t1 - at("2025-08-28T09:00:01Z"))).toBeLessThan(60);
    expect(Math.abs(spans[1]!.t1 - at("2025-08-28T10:01:51Z"))).toBeLessThan(60);
  });

  it("maps the strip's ends to the first and last samples", () => {
    const track = { count: 101 } as Track;
    expect(indexAtFraction(track, 0)).toBe(0);
    expect(indexAtFraction(track, 0.5)).toBe(50);
    expect(indexAtFraction(track, 1.2)).toBe(100);
    expect(indexAtFraction(track, -1)).toBe(0);
  });
});
