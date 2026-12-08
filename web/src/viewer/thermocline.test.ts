import { describe, expect, it } from "vitest";
import { findTransits, isothermDepth, layerDepths, layerSources, layerVerdict, profileOf, strengthOf, thermoclines, transitNear } from "./thermocline";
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

/** A depth function through (seconds, meters) key points, linear between them. */
function keyed(points: [number, number][]) {
  const n = points[points.length - 1]![0] + 1;
  const at = (s: number) => {
    let k = 0;
    while (k + 1 < points.length - 1 && points[k + 1]![0] <= s) k++;
    const [t0, z0] = points[k]!;
    const [t1, z1] = points[k + 1]!;
    return z0 + ((z1 - z0) * (s - t0)) / (t1 - t0 || 1);
  };
  return { n, at };
}

describe("thermocline", () => {
  it("counts a short dip as a partial pass, kept out of the layer lines", () => {
    // Surface, a full dive to 400 m and back, three hours at the surface with one dip to 50 m, then another full dive.
    const h = 3600;
    const { n, at } = keyed([
      [0, 2], [h, 2], [h + 1000, 400], [2 * h, 400], [2 * h + 1000, 2],
      [3.5 * h, 2], [3.5 * h + 150, 50], [3.5 * h + 300, 2],
      [5 * h, 2], [5 * h + 1000, 400], [6 * h, 400], [6 * h + 1000, 2], [7 * h, 2],
    ]);
    const tr = track(n, at, water([[25, 4, 4], [200, 6, 20]]));
    const all = thermoclines(tr);
    const partial = all.filter((x) => x.partial);
    expect(all.filter((x) => !x.partial)).toHaveLength(4);
    expect(partial.length).toBeGreaterThanOrEqual(1);
    expect(partial.every((x) => x.layers.length <= 1)).toBe(true);
    expect(Math.abs(partial[0]!.layers[0]!.peak - 25)).toBeLessThanOrEqual(4);
    expect(transitNear(tr, tr.manifest.t0 + 3.5 * h + 150)!.partial).toBe(false);
    // The bins a pass sampled: the dip reaches 50 m, not the 200 m layer.
    expect(partial[0]!.sampled.length).toBeLessThan(40);
  });

  it("joins full passes at most 12 h apart and leaves longer gaps empty", () => {
    const h = 3600;
    const dives = (gapH: number) =>
      keyed([
        [0, 2], [h, 2], [h + 1000, 400], [2 * h, 400], [2 * h + 1000, 2],
        [(2 + gapH) * h, 2], [(2 + gapH) * h + 1000, 400], [(3 + gapH) * h, 400], [(3 + gapH) * h + 1000, 2], [(4 + gapH) * h, 2],
      ]);
    const T = water([[30, 4, 5]]);
    const near = dives(9);
    const far = dives(16);
    const mid = (gapH: number) => Math.round((2 + gapH / 2) * h);
    expect(Number.isFinite(layerDepths(track(near.n, near.at, T), 0)[mid(9)]!)).toBe(true);
    expect(Number.isNaN(layerDepths(track(far.n, far.at, T), 0)[mid(16)]!)).toBe(true);
  });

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

  it("classes strength by the steepest fall", () => {
    expect(strengthOf(0.1)).toBe("weak");
    expect(strengthOf(0.2)).toBe("moderate");
    expect(strengthOf(0.5)).toBe("strong");
  });

  it("names a missing lower layer with the steepest fall below the upper one", () => {
    const { n, at } = dive(500);
    const tr = track(n, at, water([[40, 6, 3]]));
    const [d] = thermoclines(tr);
    const up = layerVerdict(d!, 0);
    expect(up && up.layer && up.strength).toBe("strong");
    const low = layerVerdict(d!, 1);
    expect(low && !low.layer && low.steepest!.z).toBeGreaterThanOrEqual(d!.layers[0]!.bottom + 30);
    expect(low && !low.layer && low.steepest!.grad).toBeLessThan(0.05);
    // Mixed water: the upper layer is "none" and there is nothing below it to judge.
    const [m] = thermoclines(track(n, at, water([])));
    expect(layerVerdict(m!, 0)).toMatchObject({ layer: null });
    expect(layerVerdict(m!, 1)).toBeNull();
  });

  it("points each sample at the pass that speaks for it, within the hold", () => {
    const { n, at } = dive(500);
    const tr = track(n, at, water([[40, 6, 6]]));
    const src = layerSources(tr, 0);
    const passes = thermoclines(tr).filter((x) => !x.partial);
    expect(passes).toHaveLength(2);
    expect(src[0]).toBe(0);
    expect(src[n - 1]).toBe(1);
    // The lower layer: no pass found one, so each sample names its nearest pass (which found none).
    expect(layerSources(tr, 1)[n - 1]).toBe(1);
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
