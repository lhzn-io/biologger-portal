import { describe, expect, it } from "vitest";
import { CurrentField } from "./currentField";
import { encodeCurrentField, gridField } from "./currentField.fixture";
import {
  FLOOR_M_S,
  HALF_SHARE,
  holdMinGap,
  markHeads,
  markPhase,
  medianSpeed,
  crossingSeeds,
  Occupancy,
  pointAt,
  traceLine,
  travelPerDisplay,
  type Reach,
  type Sampler,
} from "./streamlines";

const uniform =
  (u: number, v: number): Sampler =>
  () => [u, v];

const radii = (L: { east: Float64Array; north: Float64Array }) => Array.from(L.east, (x, q) => Math.hypot(x, L.north[q]!));

describe("crossingSeeds", () => {
  const secs = (n: number) => Array.from({ length: n }, (_, i) => i);

  it("starts a line at each 25 m level a dive passes, down and back up", () => {
    // 0 to 100 m and back at 1 m/s: levels 25, 50, 75 and 100 going down, 75, 50 and 25 coming up.
    const depth = [...Array.from({ length: 101 }, (_, i) => i), ...Array.from({ length: 100 }, (_, i) => 99 - i)];
    expect(crossingSeeds(secs(depth.length), depth, 25, 2, 3600)).toEqual([0, 25, 50, 75, 100, 125, 150, 175]);
  });

  it("counts jitter across a level once, until the depth has been 2 m from it", () => {
    expect(crossingSeeds(secs(6), [24, 26, 24, 26, 24.5, 25.5], 25, 2, 3600)).toEqual([0, 1]);
    // 28 m is 3 m past the level, so the next crossing, back up to 24 m, starts a line.
    expect(crossingSeeds(secs(5), [24, 26, 24, 28, 24], 25, 2, 3600)).toEqual([0, 1, 4]);
  });

  it("starts one every fallback interval where no level is crossed", () => {
    const n = 7201;
    expect(crossingSeeds(secs(n), new Array(n).fill(10), 25, 2, 3600)).toEqual([0, 3600, 7200]);
  });

  it("skips samples with no depth", () => {
    expect(crossingSeeds([0, 1, 2, 3], [20, NaN, 30, 30], 25, 2, 3600)).toEqual([0, 2]);
  });
});

describe("traceLine", () => {
  it("draws a straight line at the vector's angle in a uniform field", () => {
    const L = traceLine(uniform(0.3, 0.4), 100, 200, 1000)!;
    expect(L.stops).toEqual(["length", "length"]);
    // Every point on the line through the seed at atan2(0.4, 0.3), from upstream to downstream.
    for (let q = 0; q < L.east.length; q++) expect(0.4 * (L.east[q]! - 100) - 0.3 * (L.north[q]! - 200)).toBeCloseTo(0, 6);
    const n = L.east.length - 1;
    expect(Math.atan2(L.north[n]! - L.north[0]!, L.east[n]! - L.east[0]!)).toBeCloseTo(Math.atan2(0.4, 0.3), 9);
    expect(L.s[n]).toBeCloseTo(2 * HALF_SHARE * 1000, 6);
    expect(L.east[L.seedAt]).toBe(100);
    expect(L.north[L.seedAt]).toBe(200);
  });

  it("follows a solid rotation on a circle to within 1%", () => {
    const w = 0.001; // rad/s: 0.5 m/s at 500 m
    const L = traceLine((x, y) => [-w * y, w * x], 500, 0, 1500)!;
    // 675 m each way: 155 degrees of the circle.
    const r = radii(L);
    for (const x of r) expect(Math.abs(x - 500) / 500).toBeLessThan(0.01);
    expect(Math.atan2(L.north[L.north.length - 1]!, L.east[L.east.length - 1]!)).toBeCloseTo((0.45 * 1500) / 500, 2);
  });

  it("follows a solid rotation through the model's own cells to within 1%", () => {
    const w = 0.001;
    const spec = gridField({ n: 40, size: 50, x0: -1000, y0: -1000, flow: (x, y) => [-w * y, w * x] });
    const { meta, mesh, days } = encodeCurrentField(spec);
    const f = new CurrentField(meta, mesh, days);
    const L = traceLine((x, y) => {
      const s = f.sample(x, y, 5, 0);
      return s ? [s.u, s.v] : null;
    }, 500, 0, 1500)!;
    for (const x of radii(L)) expect(Math.abs(x - 500) / 500).toBeLessThan(0.01);
    expect(L.stops).toEqual(["length", "length"]);
  });

  it("stops at the edge of the field", () => {
    const L = traceLine((x) => (x <= 100 ? [0.2, 0] : null), 0, 0, 1000)!;
    expect(L.stops).toEqual(["length", "edge"]);
    expect(Math.max(...L.east)).toBeLessThanOrEqual(100);
    expect(Math.max(...L.east)).toBeGreaterThan(80);
  });

  it("stops below the water column", () => {
    // The seafloor shoals eastward, 100 m deep at x = 0 to 0 at x = 1000; at 50 m the water ends at x = 500.
    const spec = gridField({ n: 20, size: 50, depthAt: (x) => 100 - 0.1 * x, flow: () => [0.3, 0] });
    const { meta, mesh, days } = encodeCurrentField(spec);
    const f = new CurrentField(meta, mesh, days);
    const L = traceLine((x, y) => {
      const s = f.sample(x, y, 50, 0);
      return s ? [s.u, s.v] : null;
    }, 300, 500, 2000)!;
    expect(L.stops[1]).toBe("edge");
    expect(Math.max(...L.east)).toBeLessThanOrEqual(500);
    expect(Math.max(...L.east)).toBeGreaterThan(470);
  });

  it("stops under 1 cm/s", () => {
    expect(traceLine(uniform(0.005, 0.005), 0, 0, 1000)).toBeNull();
    // Slowing eastward: 0.1 m/s at x = 0, under the floor past x = 90.
    const L = traceLine((x) => [0.1 - 0.001 * x, 0], 0, 0, 1000)!;
    expect(L.stops[1]).toBe("slow");
    expect(Math.max(...L.east)).toBeLessThanOrEqual(90 + 1e-6);
    expect(Math.max(...L.east)).toBeGreaterThan(80);
    expect(FLOOR_M_S).toBe(0.01);
  });

  it("stops each half at its share of the spacing", () => {
    const L = traceLine(uniform(0, 1), 0, 0, 200)!;
    expect(L.stops).toEqual(["length", "length"]);
    expect(Math.min(...L.north)).toBeCloseTo(-90, 6);
    expect(Math.max(...L.north)).toBeCloseTo(90, 6);
  });

  it("gives no line where the seed has no value", () => {
    expect(traceLine(() => null, 0, 0, 100)).toBeNull();
  });
});

describe("traceLine with a reach in model cells", () => {
  /** Cells as strips `w` m wide across the x axis. */
  const strips = (cells: number, w: number, near?: Reach["near"]): Reach => ({
    cells,
    cellAt: (x) => Math.floor(x / w),
    cellSize: () => w,
    near,
  });

  it("runs each half through its reach of cells past the seed's", () => {
    // Steps of 100 / 8 m from x = 50: a half stops before the point that enters a second cell past the seed's.
    const one = traceLine(uniform(1, 0), 50, 0, 100, { reach: strips(1, 100) })!;
    expect(one.stops).toEqual(["cells", "cells"]);
    expect(Math.min(...one.east)).toBeCloseTo(-100, 9);
    expect(Math.max(...one.east)).toBeCloseTo(187.5, 9);
    const two = traceLine(uniform(1, 0), 50, 0, 100, { reach: strips(2, 100) })!;
    expect(Math.min(...two.east)).toBeCloseTo(-200, 9);
    expect(Math.max(...two.east)).toBeCloseTo(287.5, 9);
  });

  it("is never shorter than the usual share of the spacing", () => {
    const L = traceLine(uniform(1, 0), 50, 0, 100, { reach: strips(1, 10) })!;
    expect(L.stops).toEqual(["cells", "cells"]);
    expect(Math.max(...L.east) - 50).toBeCloseTo(HALF_SHARE * 100, 9);
    expect(50 - Math.min(...L.east)).toBeCloseTo(HALF_SHARE * 100, 9);
  });

  it("stops near another line past the usual length, and starts none near one", () => {
    const L = traceLine(uniform(1, 0), 50, 0, 100, { reach: strips(2, 100, (x) => x > 120) })!;
    expect(L.stops).toEqual(["cells", "near"]);
    expect(Math.max(...L.east)).toBeCloseTo(112.5, 9);
    // Within the usual length, a line close by does not cut it short.
    const M = traceLine(uniform(1, 0), 50, 0, 100, { reach: strips(2, 100, (x) => x > 60 && x < 95) })!;
    expect(Math.max(...M.east)).toBeGreaterThan(95);
    expect(traceLine(uniform(1, 0), 50, 0, 100, { reach: strips(2, 100, () => true) })).toBeNull();
  });

  it("stops at the edge of the mesh", () => {
    const sample: Sampler = (x) => (x < 150 ? [1, 0] : null);
    const L = traceLine(sample, 50, 0, 100, { reach: strips(2, 100) })!;
    expect(L.stops[1]).toBe("edge");
    expect(Math.max(...L.east)).toBeLessThan(150);
  });
});

describe("Occupancy", () => {
  it("finds points of the lines added within its distance, across bins", () => {
    const occ = new Occupancy(10);
    const line = traceLine(uniform(1, 0), 0, 0, 100)!;
    expect(occ.near(0, 5)).toBe(false);
    occ.add(line);
    expect(occ.near(0, 9.9)).toBe(true);
    expect(occ.near(44, -9.9)).toBe(true);
    expect(occ.near(0, 10.1)).toBe(false);
    expect(occ.near(60, 0)).toBe(false);
  });
});

describe("marks", () => {
  it("sit evenly in travel time: evenly in distance in uniform flow", () => {
    const L = traceLine(uniform(0.5, 0), 0, 0, 1000)!;
    const heads = markHeads(L, 10, 100);
    // 900 m at 0.5 m/s is 1800 s: heads at 10, 110, ... 1710 s, that is 5 m and then every 50 m.
    expect(heads.length).toBe(18);
    heads.forEach((s, k) => expect(s).toBeCloseTo(5 + 50 * k, 6));
  });

  it("sit evenly in travel time where the flow speeds up", () => {
    // u = 0.1 + 0.001 x: the travel time from x1 to x2 is ln(u2 / u1) / 0.001.
    const L = traceLine((x) => [0.1 + 0.001 * x, 0], 100, 0, 400)!;
    const heads = markHeads(L, 0, 200).map((s) => pointAt(L, s)[0]);
    expect(heads.length).toBeGreaterThan(2);
    for (let k = 1; k < heads.length; k++) {
      const dt = Math.log((0.1 + 0.001 * heads[k]!) / (0.1 + 0.001 * heads[k - 1]!)) / 0.001;
      // Within 1%: between points a head is placed linearly in travel time.
      expect(Math.abs(dt - 200)).toBeLessThan(2);
      if (k > 1) expect(heads[k]! - heads[k - 1]!).toBeGreaterThan(heads[k - 1]! - heads[k - 2]!);
    }
  });

  it("are held a minimum distance apart where the flow is slow", () => {
    const L = traceLine((x) => (x < 50 ? [0.02, 0] : [0.5, 0]), 0, 0, 200)!;
    holdMinGap(L, 100, 10);
    const heads = markHeads(L, 0, 100);
    for (let k = 1; k < heads.length; k++) expect(heads[k]! - heads[k - 1]!).toBeGreaterThan(10 - 1e-6);
  });

  it("are still at half a gap, and move with the clock otherwise", () => {
    expect(markPhase(123.4, 10, true)).toBe(5);
    expect(markPhase(0, 10, true)).toBe(5);
    expect(markPhase(23, 10, false)).toBeCloseTo(3, 9);
    expect(markPhase(-3, 10, false)).toBeCloseTo(7, 9);
  });

  it("run on a clock where 1 m/s crosses the view in 20 s", () => {
    // A view 2 km across: 100 s of travel per second on screen, so 1 m/s covers 2 km in 20 s.
    expect(travelPerDisplay(2000)).toBe(100);
    expect(2000 / travelPerDisplay(2000)).toBe(20);
  });

  it("take the median speed of the lines", () => {
    expect(medianSpeed([traceLine(uniform(0.2, 0), 0, 0, 100)!, traceLine(uniform(0.4, 0), 0, 0, 100)!])).toBeCloseTo(0.4, 9);
    expect(medianSpeed([])).toBe(0);
  });
});
