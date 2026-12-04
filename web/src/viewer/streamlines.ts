/**
 * Streamlines across the track and the moving marks along them (lhzn-blue streamlets, after Ware, Kelley and Pilar
 * 2014): the geometry, without drawing. Positions are meters east and north of the track's origin.
 *
 * - Seeds: where the track crosses a multiple of CROSS_EVERY_M of depth, so a dive leaves a column of lines, one per
 *   level, each at the time the animal passed it; and every FALLBACK_S where it crosses none.
 * - Tracing: midpoint (RK2) steps along the flow from the seed, downstream and upstream, each half at most HALF_SHARE
 *   of the spacing so neighbors do not overlap along the track. A half stops where the field has no value (the edge
 *   of the model's cells kept for the track, or below the water column) or where the flow drops under FLOOR_M_S.
 * - Reach (optional): each half instead runs on through a set number of the model's cells past the seed's, to show
 *   more of the field around the track. Lines that long can meet, so past its usual length a half also stops where
 *   it comes within a separation distance of a line already drawn, and a seed that close starts no line (Jobard and
 *   Lefer 1997).
 * - Marks: heads at even travel times along a line, as particles released at a steady rate would sit, so they bunch
 *   where the flow is slow; never closer than a minimum distance. Moving, they all advance on one clock, so relative
 *   speeds read true; still, they sit at half a gap.
 */

/** The current (m/s, east and north) at a point, or null where the field has no value. */
export type Sampler = (east: number, north: number) => readonly [number, number] | null;

/** A line stops where the current is slower than this (m/s). */
export const FLOOR_M_S = 0.01;
/** Each half of a line reaches at most this share of the seed spacing. */
export const HALF_SHARE = 0.45;
/** Integration steps per half at most; and never longer than MAX_DS_M. */
const STEPS_PER_HALF = 48;
const MAX_DS_M = 25;
/** The display clock: a current of 1 m/s crosses the view's width in this many seconds. */
export const CROSS_S = 20;

/** Why a half of a line ended: no field value, slow water, its full length, its reach in model cells, or another
 * line close by. */
export type Stop = "edge" | "slow" | "length" | "cells" | "near";

export interface StreamLine {
  /** Points from upstream to downstream (m from the origin). */
  east: Float64Array;
  north: Float64Array;
  /** Arc length from the upstream end (m). */
  s: Float64Array;
  /** Travel time from the upstream end at the field's own speed (s); spread where the marks would bunch. */
  tau: Float64Array;
  /** Current speed per point (m/s). */
  speed: Float64Array;
  /** The point the line was seeded at. */
  seedAt: number;
  /** How the upstream and downstream halves ended. */
  stops: [Stop, Stop];
}

/** Lines start where the track crosses a multiple of this depth (m). */
export const CROSS_EVERY_M = 25;
/** After a level starts a line, it starts another only once the track has been this far (m) from it (depth jitter). */
export const REARM_M = 2;
/** Where the track crosses no level for this long (s), a line starts anyway (the mixed layer, level swimming). */
export const FALLBACK_S = 3600;

/**
 * The samples lines start from: the first sample at or past each crossing of a multiple of `every` m of depth, and
 * one wherever `fallback` s pass with no line started (including the first valid sample). A level that has started
 * a line starts another only after the depth has been at least `rearm` m from it, so sensor jitter across a level
 * counts once. Times `t` (s) increase; samples with no depth are skipped. Indices come out increasing.
 */
export function crossingSeeds(
  t: ArrayLike<number>,
  depth: ArrayLike<number>,
  every = CROSS_EVERY_M,
  rearm = REARM_M,
  fallback = FALLBACK_S,
): number[] {
  const out: number[] = [];
  /** Levels (as multiples of `every`) that started a line and have not yet been left by `rearm`. */
  const held = new Set<number>();
  let prev = NaN;
  let lastSeed = -Infinity;
  for (let i = 0; i < t.length; i++) {
    const d = depth[i]!;
    const ti = t[i]!;
    if (!Number.isFinite(d) || !Number.isFinite(ti)) continue;
    let seed = false;
    if (Number.isFinite(prev)) {
      // Levels passed or reached going down (prev < L <= d), or going up (d <= L < prev).
      const k0 = d >= prev ? Math.floor(prev / every) + 1 : Math.ceil(d / every);
      const k1 = d >= prev ? Math.floor(d / every) : Math.ceil(prev / every) - 1;
      for (let k = Math.max(1, k0); k <= k1; k++) {
        if (held.has(k)) continue;
        held.add(k);
        seed = true;
      }
    }
    for (const k of held) if (Math.abs(d - k * every) >= rearm) held.delete(k);
    if (!seed && ti - lastSeed >= fallback) seed = true;
    if (seed) {
      out.push(i);
      lastSeed = ti;
    }
    prev = d;
  }
  return out;
}

/**
 * A longer reach for each half of a line, counted in the model's own cells: past the seed's cell, a half crosses
 * into at most `cells` more (and is never shorter than HALF_SHARE of the spacing). `near` stops a half where it
 * comes too close to a line already drawn.
 */
export interface Reach {
  cells: number;
  /** The model cell (triangle) at a point, or -1 off the mesh. */
  cellAt: (east: number, north: number) => number;
  /** A cell's size (m), to keep several integration steps inside each cell. */
  cellSize: (cell: number) => number;
  near?: (east: number, north: number) => boolean;
}

/** With a reach, a half is at most this long (m) and takes at most this many steps. */
const REACH_MAX_M = 30000;
const REACH_MAX_STEPS = 1500;
/** With a reach, integration steps are about this share of the cell they are in. */
const CELL_STEPS = 8;

/**
 * The line through (east, north) for seeds `step` m apart, or null when the seed itself has no value or slow water
 * (or, with a reach, lies near a line already drawn).
 */
export function traceLine(
  sample: Sampler,
  east: number,
  north: number,
  step: number,
  { floor = FLOOR_M_S, reach = null }: { floor?: number; reach?: Reach | null } = {},
): StreamLine | null {
  const v0 = sample(east, north);
  if (!v0 || !(Math.hypot(v0[0], v0[1]) >= floor)) return null;
  if (reach?.near?.(east, north)) return null;
  const minLen = HALF_SHARE * step;
  const maxLen = reach ? Math.max(minLen, REACH_MAX_M) : minLen;
  const seedCell = reach ? reach.cellAt(east, north) : -1;
  const ds = reach
    ? Math.min(MAX_DS_M, Math.max(minLen / STEPS_PER_HALF, reach.cellSize(seedCell) / CELL_STEPS))
    : Math.min(minLen / STEPS_PER_HALF, MAX_DS_M);
  const half = (dir: 1 | -1) => {
    const pts: number[] = []; // east, north, speed
    let x = east;
    let y = north;
    let len = 0;
    let stop: Stop = "length";
    let cell = seedCell;
    let crossed = 0;
    while (len < maxLen - 1e-9 && pts.length < REACH_MAX_STEPS * 3) {
      const h = Math.min(ds, maxLen - len);
      const a = sample(x, y);
      if (!a) {
        stop = "edge";
        break;
      }
      const la = Math.hypot(a[0], a[1]);
      if (!(la >= floor)) {
        stop = "slow";
        break;
      }
      const mx = x + (dir * a[0] * h) / (2 * la);
      const my = y + (dir * a[1] * h) / (2 * la);
      const m = sample(mx, my);
      if (!m) {
        stop = "edge";
        break;
      }
      const lm = Math.hypot(m[0], m[1]);
      if (!(lm >= floor)) {
        stop = "slow";
        break;
      }
      const nx = x + (dir * m[0] * h) / lm;
      const ny = y + (dir * m[1] * h) / lm;
      const e = sample(nx, ny);
      if (!e) {
        stop = "edge";
        break;
      }
      const le = Math.hypot(e[0], e[1]);
      if (!(le >= floor)) {
        stop = "slow";
        break;
      }
      if (reach) {
        // Once at its usual length, the half ends where it would enter one cell more than its reach.
        const c = reach.cellAt(nx, ny);
        if (c !== cell) {
          crossed++;
          cell = c;
        }
        const past = len >= minLen - 1e-9;
        if (past && crossed > reach.cells) {
          stop = "cells";
          break;
        }
        if (past && reach.near?.(nx, ny)) {
          stop = "near";
          break;
        }
      }
      pts.push(nx, ny, le);
      x = nx;
      y = ny;
      len += h;
    }
    return { pts, stop };
  };
  const up = half(-1);
  const down = half(1);
  const n = 1 + (up.pts.length + down.pts.length) / 3;
  const line: StreamLine = {
    east: new Float64Array(n),
    north: new Float64Array(n),
    s: new Float64Array(n),
    tau: new Float64Array(n),
    speed: new Float64Array(n),
    seedAt: up.pts.length / 3,
    stops: [up.stop, down.stop],
  };
  let q = 0;
  const put = (x: number, y: number, sp: number) => {
    line.east[q] = x;
    line.north[q] = y;
    line.speed[q] = sp;
    if (q > 0) {
      const d = Math.hypot(x - line.east[q - 1]!, y - line.north[q - 1]!);
      line.s[q] = line.s[q - 1]! + d;
      line.tau[q] = line.tau[q - 1]! + travelTime(d, line.speed[q - 1]!, sp);
    }
    q++;
  };
  for (let k = up.pts.length - 3; k >= 0; k -= 3) put(up.pts[k]!, up.pts[k + 1]!, up.pts[k + 2]!);
  put(east, north, Math.hypot(v0[0], v0[1]));
  for (let k = 0; k < down.pts.length; k += 3) put(down.pts[k]!, down.pts[k + 1]!, down.pts[k + 2]!);
  return line;
}

/** The time (s) to cover `d` m at a speed changing linearly along it from `a` to `b` m/s. */
function travelTime(d: number, a: number, b: number): number {
  return Math.abs(b - a) > 1e-6 * a ? (d * Math.log(b / a)) / (b - a) : (2 * d) / (a + b);
}

/** The points of the lines drawn so far, binned for asking whether a point lies within `d` m of any of them. */
export class Occupancy {
  private readonly bins = new Map<string, number[]>();
  constructor(private readonly d: number) {}

  add(line: StreamLine): void {
    for (let q = 0; q < line.east.length; q++) {
      const key = `${Math.floor(line.east[q]! / this.d)},${Math.floor(line.north[q]! / this.d)}`;
      const bin = this.bins.get(key);
      if (bin) bin.push(line.east[q]!, line.north[q]!);
      else this.bins.set(key, [line.east[q]!, line.north[q]!]);
    }
  }

  near(east: number, north: number): boolean {
    const i = Math.floor(east / this.d);
    const j = Math.floor(north / this.d);
    const d2 = this.d * this.d;
    for (let jj = j - 1; jj <= j + 1; jj++)
      for (let ii = i - 1; ii <= i + 1; ii++) {
        const bin = this.bins.get(`${ii},${jj}`);
        if (!bin) continue;
        for (let q = 0; q < bin.length; q += 2) {
          const dx = bin[q]! - east;
          const dy = bin[q + 1]! - north;
          if (dx * dx + dy * dy < d2) return true;
        }
      }
    return false;
  }
}

/** The median current speed over the lines' points (m/s), or 0 without points. */
export function medianSpeed(lines: readonly StreamLine[]): number {
  const all: number[] = [];
  for (const L of lines) for (const v of L.speed) all.push(v);
  if (!all.length) return 0;
  all.sort((a, b) => a - b);
  return all[Math.floor(all.length / 2)]!;
}

/**
 * Holds a line's marks at least `minGapM` apart, `gap` being their spacing in travel time (s): where the flow is so
 * slow that one gap would cover less than `minGapM`, its travel time is shortened to match.
 */
export function holdMinGap(line: StreamLine, gap: number, minGapM: number): void {
  let shift = 0;
  const tau = line.tau;
  for (let q = 1; q < tau.length; q++) {
    const ds = line.s[q]! - line.s[q - 1]!;
    const dt = tau[q]! - shift - tau[q - 1]!;
    const cap = (ds / minGapM) * gap;
    if (dt > cap) shift += dt - cap;
    tau[q] = tau[q]! - shift;
  }
}

/** The marks' phase (s of travel time) on a clock of `clockS`: moving, the clock modulo the gap; still, half a gap. */
export function markPhase(clockS: number, gap: number, still: boolean): number {
  if (still || !(gap > 0)) return gap / 2;
  return ((clockS % gap) + gap) % gap;
}

/** Travel seconds of the field per second on screen, for a view `viewWidthM` across: 1 m/s crosses it in CROSS_S. */
export const travelPerDisplay = (viewWidthM: number): number => viewWidthM / CROSS_S;

/** The arc lengths (m from the upstream end) of the marks' heads at `phase`, one every `gap` of travel time. */
export function markHeads(line: StreamLine, phase: number, gap: number): number[] {
  const out: number[] = [];
  const tau = line.tau;
  const end = tau[tau.length - 1]!;
  if (!(gap > 0) || tau.length < 2) return out;
  for (let t = phase; t <= end; t += gap) {
    const q = upper(tau, t);
    const a = tau[q - 1]!;
    const b = tau[q]!;
    const f = b > a ? (t - a) / (b - a) : 0;
    out.push(line.s[q - 1]! + f * (line.s[q]! - line.s[q - 1]!));
  }
  return out;
}

/** The point at arc length `s` along a line (clamped to its ends), as east and north. */
export function pointAt(line: StreamLine, s: number): [number, number] {
  const S = line.s;
  if (S.length < 2 || s <= 0) return [line.east[0]!, line.north[0]!];
  const q = upper(S, s);
  const a = S[q - 1]!;
  const b = S[q]!;
  const f = b > a ? Math.min(1, (s - a) / (b - a)) : 0;
  return [line.east[q - 1]! + f * (line.east[q]! - line.east[q - 1]!), line.north[q - 1]! + f * (line.north[q]! - line.north[q - 1]!)];
}

/** The first index whose value exceeds t (at least 1, at most the last), in an ascending array. */
function upper(a: ArrayLike<number>, t: number): number {
  let lo = 1;
  let hi = a.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid]! <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
