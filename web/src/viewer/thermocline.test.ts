import { describe, expect, it } from "vitest";
import { findTransits, isothermDepth, layerDepths, profileOf, thermoclines, transitNear } from "./thermocline";
import type { Track } from "./track";

/** Water: a mixed layer over a tanh step at `z1` (drop d1 over width w1) and optionally a second at `z2`. */
const water =
  (steps: [z: number, drop: number, width: number][], surface = 23) =>
  (z: number) =>
    steps.reduce((T, [zc, drop, w]) => T - (drop / 2) * (1 + Math.tanh((z - zc) / w)), surface);

/** A 1 Hz track from a depth function of time (s), with temperature read from `water`. */
function track(n: number, depthAt: (s: number) => number, T: (z: number) => number | null): Track {
  const depth = Float32Array.from({ length: n }, (_, i) => depthAt(i));
  return {
    count: n,
    t: Float32Array.from({ length: n }, (_, i) => i),
    depth,
    temperature: T(0) == null ? null : Float32Array.from(depth, (z) => T(z) as number),
    manifest: { t0: 1_700_000_000, rate_hz: 1 },
  } as unknown as Track;
}

/** Surface for an hour, down to `bottom` at `rate` m/s (optionally pausing), deep for an hour, back up. */
function dive(bottom: number, rate = 0.4, pause?: { at: number; s: number }) {
  const down = bottom / rate;
  const p = pause ? pause.s : 0;
  const t1 = 3600;
  const t2 = t1 + down + p;
  const t3 = t2 + 3600;
  const t4 = t3 + down;
  const n = Math.ceil(t4 + 3600);
  const at = (s: number) => {
    if (s < t1) return 2;
    if (s < t2) {
      const u = s - t1;
      if (pause && u * rate >= pause.at) return u - pause.at / rate < p ? pause.at : Math.min(bottom, (u - p) * rate);
      return Math.min(bottom, u * rate);
    }
    if (s < t3) return bottom;
    if (s < t4) return bottom - (s - t3) * rate;
    return 2;
  };
  return { n, at };
}

describe("thermocline", () => {
  it("finds a descent and an ascent through 300 m", () => {
    const { n, at } = dive(600);
    const tr = track(n, at, water([[40, 3, 6]]));
    expect(findTransits(tr, 300).map((x) => x.dir)).toEqual(["down", "up"]);
  });

  it("recovers two layers within 4 m", () => {
    const { n, at } = dive(700);
    const tr = track(n, at, water([[30, 3, 6], [250, 8, 30]]));
    const [d] = thermoclines(tr);
    expect(d!.layers).toHaveLength(2);
    expect(Math.abs(d!.layers[0]!.peak - 30)).toBeLessThanOrEqual(4);
    expect(Math.abs(d!.layers[1]!.peak - 250)).toBeLessThanOrEqual(4);
    expect(d!.layers[0]!.tTop).toBeGreaterThan(d!.layers[0]!.tBottom);
  });

  it("gives one layer for one step and none for mixed water", () => {
    const { n, at } = dive(500);
    expect(thermoclines(track(n, at, water([[60, 6, 8]])))[0]!.layers).toHaveLength(1);
    expect(thermoclines(track(n, at, water([])))[0]!.layers).toHaveLength(0);
  });

  it("ignores a step smaller than the minimum drop", () => {
    const { n, at } = dive(500);
    expect(thermoclines(track(n, at, water([[60, 0.6, 2]])))[0]!.layers).toHaveLength(0);
  });

  it("does not move the peak when the fish pauses mid-descent", () => {
    const steps: [number, number, number][] = [[40, 4, 6], [220, 7, 25]];
    const a = dive(600);
    const b = dive(600, 0.4, { at: 180, s: 900 });
    const pa = thermoclines(track(a.n, a.at, water(steps)))[0]!.layers.map((l) => l.peak);
    const pb = thermoclines(track(b.n, b.at, water(steps)))[0]!.layers.map((l) => l.peak);
    expect(pb).toEqual(pa);
  });

  it("uses 60 m passes on a track that never reaches 300 m", () => {
    const { n, at } = dive(120);
    const [d] = thermoclines(track(n, at, water([[30, 4, 5]])));
    expect(d!.layers).toHaveLength(1);
    expect(Math.abs(d!.layers[0]!.peak - 30)).toBeLessThanOrEqual(4);
  });

  it("samples the surface layer from readings before the descent", () => {
    const { n, at } = dive(500);
    const p = profileOf(track(n, at, water([[40, 3, 6]])), 0, 3700)!;
    expect(p.depth[0]).toBe(1);
    expect(p.temp[0]).toBeCloseTo(23, 0);
  });

  it("has no transits without temperature, and holds the layer depth around a transit", () => {
    const { n, at } = dive(600);
    expect(thermoclines(track(n, at, () => null))).toEqual([]);
    const tr = track(n, at, water([[40, 3, 6]]));
    const z = layerDepths(tr, 0);
    expect(Number.isFinite(z[0]!)).toBe(true);
    expect(Number.isNaN(layerDepths(tr, 1)[0]!)).toBe(true);
    expect(transitNear(tr, tr.manifest.t0 + 4000)!.dir).toBe("down");
  });

  it("finds the depth where the profile reaches a temperature", () => {
    const { n, at } = dive(600);
    const [d] = thermoclines(track(n, at, water([[100, 10, 10]])));
    expect(Math.abs(isothermDepth(d!, 18)! - 100)).toBeLessThanOrEqual(3);
    expect(isothermDepth(d!, 30)).toBeNull();
    expect(isothermDepth(d!, 5)).toBeNull();
  });

  it("reports sensor lag as the descent reading deeper", () => {
    const { n, at } = dive(600);
    const T = water([[60, 6, 10]]);
    // A first-order sensor with a 20 s time constant.
    const base = track(n, at, T);
    const lagged = new Float32Array(n);
    lagged[0] = T(at(0));
    for (let i = 1; i < n; i++) lagged[i] = lagged[i - 1]! + (T(at(i)) - lagged[i - 1]!) / 20;
    const tr = { ...base, temperature: lagged } as Track;
    const [d] = thermoclines(tr);
    expect(d!.lagM).toBeGreaterThan(0);
  });
});
