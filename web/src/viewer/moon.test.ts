import { describe, expect, it } from "vitest";
import { MOONRISE_DEG, moonElevation, moonLitFraction, moonPhase, nightPhases } from "./moon";
import { crossing, lightSpans, moonlitSpans } from "./strip";
import type { Track } from "./track";

// Reference values from the astral library (independent of this code) at 39.9 N, 69.3 W.
const LAT = 39.9;
const LON = -69.3;
const at = (iso: string) => Date.parse(iso) / 1000;
const el = (t: number) => moonElevation(LAT, LON, t);

describe("moon", () => {
  it("puts the moon where astral does, less the parallax from Earth's surface", () => {
    // astral's elevation is from Earth's center; from the surface the moon sits 0.95 cos(elevation) degrees lower.
    for (const [iso, geo] of [
      ["2025-08-28T03:00:00Z", -20.968],
      ["2022-08-13T06:00:00Z", 36.707],
      ["2025-07-23T12:00:00Z", 44.405],
    ] as const)
      expect(Math.abs(el(at(iso)) - (geo - 0.9507 * Math.cos(geo * (Math.PI / 180))))).toBeLessThan(0.15);
  });

  it("rises and sets within a few minutes of astral's times", () => {
    const near = (iso: string) => {
      const t = at(iso);
      return crossing(el, t - 3600, t + 3600, MOONRISE_DEG) - t;
    };
    for (const iso of ["2025-08-28T15:24:00Z", "2025-08-28T01:06:00Z", "2022-08-13T00:32:00Z", "2022-08-13T11:21:00Z", "2025-07-23T07:41:00Z", "2025-07-23T23:38:00Z"])
      expect(Math.abs(near(iso))).toBeLessThan(5 * 60);
  });

  it("is full, new and half lit at the published phases", () => {
    expect(moonLitFraction(at("2022-08-12T01:36:00Z"))).toBeGreaterThan(0.99); // full moon
    expect(moonLitFraction(at("2025-07-10T20:37:00Z"))).toBeGreaterThan(0.99); // full moon
    expect(moonLitFraction(at("2025-07-24T19:11:00Z"))).toBeLessThan(0.01); // new moon
    expect(moonLitFraction(at("2025-08-23T06:06:00Z"))).toBeLessThan(0.01); // new moon
    expect(Math.abs(moonLitFraction(at("2025-08-31T06:25:00Z")) - 0.5)).toBeLessThan(0.02); // first quarter
  });

  it("waxes from new to full and wanes after", () => {
    expect(moonPhase(at("2025-08-31T06:25:00Z")).waxing).toBe(true); // first quarter
    expect(moonPhase(at("2025-07-18T00:38:00Z")).waxing).toBe(false); // last quarter
  });

  it("gives one phase per night the deployment touches, dated by its evening", () => {
    // WHOI.006: tagged 2025-08-28 18:07 UTC, recovered 2025-08-30 13:14 UTC, at 69.3 W
    const nights = nightPhases(at("2025-08-28T18:07:00Z"), at("2025-08-30T13:14:00Z"), -69.3);
    expect(nights.map((n) => n.title.split(":")[0])).toEqual(["Night of Aug 28", "Night of Aug 29"]);
    expect(nights.every((n) => n.waxing)).toBe(true); // five to seven days after the 2025-08-23 new moon
    expect(nightPhases(null, 1, 0)).toEqual([]);
    const long = nightPhases(0, 40 * 86400, 0);
    expect(long.length).toBe(12);
  });

  it("tints only the dark part of a moonlit night", () => {
    // A still animal at 39.9 N, 69.3 W, 2022-08-13 02:00 to 12:00 UTC (the night after a full moon): the moon is
    // up all night and sets after sunrise, so the moonlit stretch runs to the end of morning twilight.
    const t0 = at("2022-08-13T02:00:00Z");
    const count = 601;
    const track = {
      count,
      lat: new Float32Array(count).fill(LAT),
      lon: new Float32Array(count).fill(LON),
      t: Float64Array.from({ length: count }, (_, i) => i * 60),
      manifest: { t0, rate_hz: 1 / 60 },
    } as unknown as Track;
    const moon = moonlitSpans(track, 300);
    const dark = lightSpans(track, 300);
    expect(moon.length).toBe(1);
    expect(moon[0]!.lit).toBeGreaterThan(0.95);
    expect(Math.abs(moon[0]!.t1 - dark[dark.length - 1]!.t1)).toBeLessThan(1);
  });
});
