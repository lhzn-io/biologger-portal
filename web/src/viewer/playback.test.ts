import { describe, expect, it } from "vitest";
import { advance, angleAt, parseSpeed, rewind, speedLabel, splitPosition, stepSpeed, valueAt } from "./playback";

describe("playback speed", () => {
  it("reads typed speeds within the range", () => {
    expect(parseSpeed("1")).toBe(1);
    expect(parseSpeed(" 2.5x ")).toBe(2.5);
    expect(parseSpeed("600 X")).toBe(600);
    expect(parseSpeed(".5")).toBe(0.5);
    expect(parseSpeed("0")).toBeNull();
    expect(parseSpeed("0.05")).toBeNull();
    expect(parseSpeed("100000")).toBeNull();
    expect(parseSpeed("fast")).toBeNull();
    expect(parseSpeed("")).toBeNull();
  });

  it("steps through the ladder, from a step or from between steps", () => {
    expect(stepSpeed(1, 1)).toBe(2);
    expect(stepSpeed(60, 1)).toBe(120);
    expect(stepSpeed(60, -1)).toBe(30);
    expect(stepSpeed(45, 1)).toBe(60);
    expect(stepSpeed(45, -1)).toBe(30);
    expect(stepSpeed(1, -1)).toBe(1); // the slowest step stays; slower speeds are typed
    expect(stepSpeed(0.5, 1)).toBe(1);
    expect(stepSpeed(3600, 1)).toBe(3600);
  });

  it("labels speeds", () => {
    expect(speedLabel(60)).toBe("60");
    expect(speedLabel(0.25)).toBe("0.25");
    expect(speedLabel(2.5)).toBe("2.5");
  });
});

describe("playback position", () => {
  it("advances by real time times speed, without a one-sample minimum", () => {
    // 1x on a 1 Hz track: one frame at 60 frames per second moves a sixtieth of a sample
    expect(advance(10, 1 / 60, 1, 1)).toBeCloseTo(10 + 1 / 60, 9);
    expect(advance(10, 1, 60, 1)).toBe(70);
    expect(advance(10, -1, 60, 1)).toBe(10);
  });

  it("interpolates columns and angles between samples", () => {
    expect(splitPosition(2.25, 5)).toEqual([2, 3, 0.25]);
    expect(splitPosition(9, 5)).toEqual([4, 4, 0]);
    const depth = new Float32Array([100, 110, NaN, 130]);
    expect(valueAt(depth, 0.5)).toBe(105);
    expect(valueAt(depth, 1.5)).toBe(110); // the next sample is missing: hold the earlier one
    expect(valueAt(depth, 3)).toBe(130);
    expect(angleAt(new Float32Array([350, 10]), 0.5)).toBeCloseTo(360, 9); // the short way across north
    expect(angleAt(new Float32Array([10, 350]), 0.25)).toBeCloseTo(5, 9);
    expect(angleAt(new Float32Array([-170, 170]), 0.5)).toBeCloseTo(-180, 9);
  });
});

describe("rewind", () => {
  // 1 Hz for 100 s, then a 1000 s gap, then 1 Hz again.
  const times = Array.from({ length: 200 }, (_, i) => (i < 100 ? i : 1000 + i));
  const at = (i: number) => times[i]!;

  it("steps back by track time, keeping the fraction", () => {
    expect(rewind(50, 30, at, times.length)).toBeCloseTo(20);
    expect(rewind(50.5, 30, at, times.length)).toBeCloseTo(20.5);
  });

  it("counts a gap as the time it spans", () => {
    // Sample 150 is at 1150 s; 30 s earlier is 1120 s, sample 120.
    expect(rewind(150, 30, at, times.length)).toBeCloseTo(120);
    // Sample 101 is at 1101 s; 30 s earlier, 1071 s, falls in the gap after sample 99 (99 s).
    const r = rewind(101, 30, at, times.length);
    expect(r).toBeGreaterThan(99);
    expect(r).toBeLessThan(100);
  });

  it("stops at the start", () => {
    expect(rewind(10, 30, at, times.length)).toBe(0);
    expect(rewind(0, 30, at, times.length)).toBe(0);
  });
});
