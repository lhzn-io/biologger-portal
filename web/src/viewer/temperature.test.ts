import { describe, expect, it } from "vitest";
import { temperatureColor, temperatureFraction, temperatureScale } from "./temperature";
import type { Track } from "./track";

const track = (temps: number[] | null): Track =>
  ({
    count: temps?.length ?? 10,
    temperature: temps ? Float32Array.from(temps) : null,
    manifest: { rate_hz: 1 },
  }) as unknown as Track;

describe("temperature", () => {
  it("has no scale without a temperature column", () => {
    expect(temperatureScale(track(null))).toBeNull();
    expect(temperatureScale(track([NaN, NaN]))).toBeNull();
  });

  it("fits whole degrees around the track's range, ends always ticked", () => {
    const temps = Array.from({ length: 1000 }, (_, i) => 9.6 + (i / 999) * (26.3 - 9.6));
    const s = temperatureScale(track(temps))!;
    expect([s.lo, s.hi]).toEqual([9, 27]);
    expect(s.ticks[0]).toBe(9);
    expect(s.ticks[s.ticks.length - 1]).toBe(27);
    expect(s.ticks.length).toBeLessThanOrEqual(5);
  });

  it("keeps round ticks clear of the ends", () => {
    // 5 to 28: step 5; 25 is within three quarters of a step of 28, so it gives way
    const temps = Array.from({ length: 1000 }, (_, i) => 5.2 + (i / 999) * (27.6 - 5.2));
    expect(temperatureScale(track(temps))!.ticks).toEqual([5, 10, 15, 20, 28]);
  });

  it("spans at least 2 degrees for a near-constant track", () => {
    const s = temperatureScale(track(Array(100).fill(18.2)))!;
    expect(s.hi - s.lo).toBe(2);
  });

  it("runs from navy (cold) to red (warm), clamped at the ends", () => {
    const [r0, , b0] = temperatureColor(5, 10, 20);
    const [r1, , b1] = temperatureColor(25, 10, 20);
    expect(b0).toBeGreaterThan(r0);
    expect(r1).toBeGreaterThan(b1);
    expect(temperatureColor(10, 10, 20)).toEqual(temperatureColor(0, 10, 20));
    expect(temperatureColor(NaN, 10, 20)).toEqual([0.6, 0.6, 0.6]);
  });

  it("puts the ramp's middle at a chosen temperature", () => {
    expect(temperatureFraction(15, 10, 20)).toBe(0.5);
    expect(temperatureFraction(13, 10, 20, 13)).toBe(0.5);
    expect(temperatureFraction(11.5, 10, 20, 13)).toBe(0.25);
    expect(temperatureFraction(16.5, 10, 20, 13)).toBe(0.75);
    expect(temperatureFraction(15, 10, 20, 25)).toBe(0.5); // a middle outside the ends is ignored
    expect(temperatureColor(13, 10, 20, 13)).toEqual(temperatureColor(15, 10, 20));
  });
});
