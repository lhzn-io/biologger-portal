/**
 * Thermoclines from the tag's own temperature profiles. Each descent from near the surface to depth (and each ascent
 * back) samples the whole water column it crosses, like a CTD cast. Per transit: median temperature per depth bin, the
 * vertical gradient, and the layers where temperature falls fastest. Nothing is fit; every threshold is a constant
 * below, documented in the viewer guide ("Thermoclines").
 */
import { timeOf, type Track } from "./track";

/** Line colors in the 2D charts and the timeline: upper layer cyan, lower fuchsia (apart from the gray seafloor,
 * the amber animal and the violet roll). The 3D disks stay neutral gray so they never read as a track color. */
export const THERMO_COLORS = ["#22d3ee", "#e879f9"] as const;

/** A transit starts at the last sample this shallow (m)... */
export const SHALLOW_M = 15;
/** ...and ends at the first sample this deep (m), or the reverse for an ascent. */
export const DEEP_M = 300;
/** A track that never reaches DEEP_M uses transits to this depth instead (upper layers only). */
export const SHALLOW_DEEP_M = 60;
/** Shorter excursions from SHALLOW_M to this depth (m) and back, mostly at night, count as partial passes: they sample
 * the top of the upper layer only, so they give its upper estimate but are not joined into the layer lines. */
export const DIP_M = 40;
/** Readings this long (s) on either side of a partial pass join its profile (short: night excursions are minutes apart). */
export const DIP_PRE_S = 5 * 60;
/** Longest transit (s): slower passes are not one profile. */
export const MAX_TRANSIT_S = 120 * 60;
/** Readings this long (s) on either side of a pass join its profile, so the surface layer and the water below
 * DEEP_M (where the animal goes on down or comes up from) are sampled. */
export const PRE_S = 30 * 60;
/** Depth bin (m). */
export const BIN_M = 2;
/** Running mean over this many bins (6 m). */
export const SMOOTH_BINS = 3;
/** A layer is where temperature falls at least this fast (degC/m)... */
export const EXTENT_GRAD = 0.05;
/** ...reaching at least this at its steepest (degC/m)... */
export const PEAK_GRAD = 0.1;
/** ...with at least this temperature drop from top to bottom (degC). */
export const MIN_DROP_C = 1;
/** Layers closer than this (m) are one layer. A judgment between two cases: inside WHOI.001_20250827's broad lower
 * layer (about 170 to 370 m) the fall rate dips below EXTENT_GRAD for 24 m, which would split it and move its steepest
 * point between the pieces from pass to pass; WHOI.006_20250828's two layers (near 45 and 139 m) are 38 m apart. */
export const MERGE_M = 30;
/** At most this many layers per transit: the largest drops, named upper and lower by depth. */
export const MAX_LAYERS = 2;
/** Between two full passes that both show a layer, its depth is interpolated when they are at most this far apart
 * (s): a dusk ascent and the next dawn descent are joined, a dawn descent and the dusk ascent 15 h later are not (the
 * animal spends the day deep and far away, and no pass measures the layer in between). */
export const BRIDGE_S = 12 * 3600;
/** A descent and the next ascent are compared for sensor lag only when this close (s): over longer spans the water
 * itself changes (WHOI.001_20250827's upper layer rose 10 m between dawn and dusk). */
export const LAG_PAIR_S = 3 * 3600;
/** A transit's layer stands alone this long (s) on either side of it. */
export const HOLD_S = 6 * 3600;
/** A layer's strength is its steepest fall: weak below this (degC/m, under twice PEAK_GRAD)... */
export const WEAK_BELOW = 0.2;
/** ...and strong from this. A judgment on the passes so far: WHOI.001_20260728's upper layers reach 0.30 to 1.40 and
 * its one lower layer 0.10. */
export const STRONG_FROM = 0.5;

export interface ThermoLayer {
  /** Depths (m) of the layer's top, bottom, and steepest point. */
  top: number;
  bottom: number;
  peak: number;
  /** Steepest fall (degC/m). */
  grad: number;
  /** Temperature (degC) at the top and bottom. */
  tTop: number;
  tBottom: number;
}

export interface Transit {
  dir: "down" | "up";
  /** First and last sample of the pass (the profile also uses PRE_S of readings at the surface end). */
  i0: number;
  i1: number;
  /** Unix seconds: start, end and middle of the pass. */
  tStart: number;
  tEnd: number;
  t: number;
  /** Profile: bin-center depths (m) and smoothed temperature (degC). */
  depth: Float32Array;
  temp: Float32Array;
  /** Which bins the pass's own readings fell in (1); the others are filled between neighbors. */
  sampled: Uint8Array;
  /** A short excursion to DIP_M rather than a full pass: only its upper layer is kept, and it is not joined into the
   * layer lines. */
  partial: boolean;
  /** Layers by depth, shallowest first. */
  layers: ThermoLayer[];
  /** How much deeper (m) the descent reads each temperature than the ascent that follows within LAG_PAIR_S, over 10 to
   * 200 m: sensor lag shows as a positive value. Set on both passes of the pair; null without one. */
  lagM: number | null;
}

/** Descents and ascents between SHALLOW_M and `deep` within MAX_TRANSIT_S, in time order. One pass over the depths. */
export function findTransits(track: Track, deep: number): { i0: number; i1: number; dir: "down" | "up" }[] {
  const out: { i0: number; i1: number; dir: "down" | "up" }[] = [];
  let lastShallow = -1;
  let lastDeep = -1;
  for (let i = 0; i < track.count; i++) {
    const z = track.depth[i]!;
    if (!Number.isFinite(z)) continue;
    if (z <= SHALLOW_M) {
      if (lastDeep >= 0 && timeOf(track, i) - timeOf(track, lastDeep) <= MAX_TRANSIT_S) out.push({ i0: lastDeep, i1: i, dir: "up" });
      lastDeep = -1;
      lastShallow = i;
    } else if (z >= deep) {
      if (lastShallow >= 0 && timeOf(track, i) - timeOf(track, lastShallow) <= MAX_TRANSIT_S) out.push({ i0: lastShallow, i1: i, dir: "down" });
      lastShallow = -1;
      lastDeep = i;
    }
  }
  return out;
}

/** Median temperature per BIN_M bin over samples [a, b], empty bins filled linearly, smoothed over SMOOTH_BINS. */
export function profileOf(track: Track, a: number, b: number): { depth: Float32Array; temp: Float32Array; sampled: Uint8Array } | null {
  const T = track.temperature!;
  let zmax = -Infinity;
  for (let i = a; i <= b; i++) if (Number.isFinite(track.depth[i]!) && Number.isFinite(T[i]!)) zmax = Math.max(zmax, track.depth[i]!);
  if (!Number.isFinite(zmax)) return null;
  const nb = Math.floor(Math.max(0, zmax) / BIN_M) + 1;
  const bins: number[][] = Array.from({ length: nb }, () => []);
  for (let i = a; i <= b; i++) {
    const z = track.depth[i]!;
    const v = T[i]!;
    if (!Number.isFinite(z) || !Number.isFinite(v)) continue;
    bins[Math.min(nb - 1, Math.max(0, Math.floor(z / BIN_M)))]!.push(v);
  }
  const med = bins.map((xs) => {
    if (!xs.length) return NaN;
    xs.sort((p, q) => p - q);
    const m = xs.length >> 1;
    return xs.length % 2 ? xs[m]! : (xs[m - 1]! + xs[m]!) / 2;
  });
  const have = med.flatMap((v, j) => (Number.isFinite(v) ? [j] : []));
  if (have.length < 2) return null;
  const filled = med.map((v, j) => {
    if (Number.isFinite(v)) return v;
    if (j < have[0]!) return med[have[0]!]!;
    if (j > have[have.length - 1]!) return med[have[have.length - 1]!]!;
    let k = 0;
    while (have[k + 1]! < j) k++;
    const j0 = have[k]!;
    const j1 = have[k + 1]!;
    return med[j0]! + ((med[j1]! - med[j0]!) * (j - j0)) / (j1 - j0);
  });
  const half = SMOOTH_BINS >> 1;
  const temp = Float32Array.from(filled, (_, j) => {
    let s = 0;
    for (let d = -half; d < SMOOTH_BINS - half; d++) s += filled[Math.min(nb - 1, Math.max(0, j + d))]!;
    return s / SMOOTH_BINS;
  });
  const depth = Float32Array.from({ length: nb }, (_, j) => (j + 0.5) * BIN_M);
  const sampled = Uint8Array.from(med, (v) => (Number.isFinite(v) ? 1 : 0));
  return { depth, temp, sampled };
}

/** Fall rate -dT/dz (degC/m) at each bin, centered differences inside and one-sided at the ends. */
function fallRate(depth: Float32Array, temp: Float32Array): Float32Array {
  const n = depth.length;
  return Float32Array.from({ length: n }, (_, j) => {
    const a = Math.max(0, j - 1);
    const b = Math.min(n - 1, j + 1);
    return b > a ? -(temp[b]! - temp[a]!) / (depth[b]! - depth[a]!) : 0;
  });
}

/** The layers of one profile: runs at or above EXTENT_GRAD, merged within MERGE_M, kept when steep and deep enough. */
export function layersOf(depth: Float32Array, temp: Float32Array): ThermoLayer[] {
  const g = fallRate(depth, temp);
  const runs: [number, number][] = [];
  for (let j = 0; j < g.length; j++) {
    if (g[j]! < EXTENT_GRAD) continue;
    let k = j;
    while (k + 1 < g.length && g[k + 1]! >= EXTENT_GRAD) k++;
    const last = runs[runs.length - 1];
    if (last && depth[j]! - depth[last[1]]! < MERGE_M) last[1] = k;
    else runs.push([j, k]);
    j = k;
  }
  const layers: { layer: ThermoLayer; drop: number }[] = [];
  for (const [a, b] of runs) {
    let k = a;
    for (let j = a; j <= b; j++) if (g[j]! > g[k]!) k = j;
    const drop = temp[a]! - temp[b]!;
    if (g[k]! < PEAK_GRAD || drop < MIN_DROP_C) continue;
    layers.push({ layer: { top: depth[a]!, bottom: depth[b]!, peak: depth[k]!, grad: g[k]!, tTop: temp[a]!, tBottom: temp[b]! }, drop });
  }
  return layers
    .sort((p, q) => q.drop - p.drop)
    .slice(0, MAX_LAYERS)
    .map((x) => x.layer)
    .sort((p, q) => p.peak - q.peak);
}

/** Least-squares depth shift (m, BIN_M steps within 20 m) of profile b against profile a over 10 to 200 m. */
export function profileShift(a: Transit, b: Transit): number | null {
  let best: number | null = null;
  let bestErr = Infinity;
  for (let s = -10; s <= 10; s++) {
    let err = 0;
    let n = 0;
    for (let j = 0; j < a.depth.length; j++) {
      const z = a.depth[j]!;
      if (z < 10 || z > 200) continue;
      const k = j + s;
      if (k < 0 || k >= b.depth.length) continue;
      err += (a.temp[j]! - b.temp[k]!) ** 2;
      n++;
    }
    if (n >= 20 && err / n < bestErr) {
      bestErr = err / n;
      best = s * BIN_M;
    }
  }
  return best;
}

export type Strength = "weak" | "moderate" | "strong";

/** A layer's strength class from its steepest fall (degC/m). */
export const strengthOf = (grad: number): Strength => (grad < WEAK_BELOW ? "weak" : grad < STRONG_FROM ? "moderate" : "strong");

/** The steepest fall (degC/m) and its depth (m) over the bins the pass sampled, at or below `z0`; null if none. */
export function steepestFall(tr: Transit, z0 = 0): { grad: number; z: number } | null {
  const g = fallRate(tr.depth, tr.temp);
  let best: { grad: number; z: number } | null = null;
  for (let j = 0; j < g.length; j++) if (tr.sampled[j] && tr.depth[j]! >= z0 && (!best || g[j]! > best.grad)) best = { grad: g[j]!, z: tr.depth[j]! };
  return best;
}

/**
 * What a pass says about layer `k` (0 upper, 1 lower): the layer and its strength, or, when the pass found no such
 * layer, the steepest fall it did measure where the layer would be (anywhere for the upper; for the lower, MERGE_M or
 * more below the upper layer, since a steep run any nearer would have joined it).
 * Null for a lower layer on a pass with no upper one: nothing to look below.
 */
export function layerVerdict(
  tr: Transit,
  k: 0 | 1,
): { layer: ThermoLayer; strength: Strength } | { layer: null; steepest: { grad: number; z: number } | null } | null {
  const layer = tr.layers[k];
  if (layer) return { layer, strength: strengthOf(layer.grad) };
  if (k === 1 && !tr.layers[0]) return null;
  return { layer: null, steepest: steepestFall(tr, k ? tr.layers[0]!.bottom + MERGE_M : 0) };
}

const cache = new WeakMap<Track, Transit[]>();

/** Every transit's profile and layers, in time order; empty without a temperature column. Memoized per track. */
export function thermoclines(track: Track): Transit[] {
  const hit = cache.get(track);
  if (hit) return hit;
  const out: Transit[] = [];
  if (track.temperature) {
    let zmax = -Infinity;
    for (let i = 0; i < track.count; i++) if (track.depth[i]! > zmax) zmax = track.depth[i]!;
    const deep = zmax >= DEEP_M ? DEEP_M : SHALLOW_DEEP_M;
    const hz = track.manifest.rate_hz || 1;
    const add = (i0: number, i1: number, dir: "down" | "up", padS: number, partial: boolean) => {
      const pad = Math.round(padS * hz);
      const p = profileOf(track, Math.max(0, i0 - pad), Math.min(track.count - 1, i1 + pad));
      if (!p) return;
      const tStart = timeOf(track, i0);
      const tEnd = timeOf(track, i1);
      const layers = layersOf(p.depth, p.temp);
      out.push({ dir, i0, i1, tStart, tEnd, t: (tStart + tEnd) / 2, ...p, partial, layers: partial ? layers.slice(0, 1) : layers, lagM: null });
    };
    for (const { i0, i1, dir } of findTransits(track, deep)) add(i0, i1, dir, PRE_S, false);
    // Partial passes: excursions to DIP_M that are not part of a full pass (within 10 min of one).
    const full = out.map((x) => [x.tStart - 600, x.tEnd + 600] as const);
    if (deep > DIP_M)
      for (const { i0, i1, dir } of findTransits(track, DIP_M)) {
        const t0 = timeOf(track, i0);
        const t1 = timeOf(track, i1);
        if (!full.some(([a, b]) => t0 < b && t1 > a)) add(i0, i1, dir, DIP_PRE_S, true);
      }
    out.sort((p, q) => p.tStart - q.tStart);
    const passes = out.filter((x) => !x.partial);
    for (let k = 0; k < passes.length; k++) {
      const d = passes[k]!;
      if (d.dir !== "down") continue;
      const u = passes.slice(k + 1).find((x) => x.dir === "up");
      const shift = u && u.t - d.t <= LAG_PAIR_S ? profileShift(d, u) : null;
      // The ascent matches the descent's reading at depth z at z + shift; a lagging sensor makes the descent read
      // each temperature deeper than the ascent does, a negative shift, reported as a positive lag.
      if (u && shift != null) d.lagM = u.lagM = -shift;
    }
  }
  cache.set(track, out);
  return out;
}

const series = new WeakMap<Track, Float32Array[]>();

/**
 * Depth (m) of layer `k` (0 upper, 1 lower) at every sample, from full passes only: interpolated in time between
 * consecutive passes that both show it when at most BRIDGE_S apart, held for HOLD_S around a pass otherwise, NaN
 * elsewhere. Memoized.
 */
export function layerDepths(track: Track, k: 0 | 1): Float32Array {
  const hit = series.get(track);
  if (hit) return hit[k]!;
  const transits = thermoclines(track).filter((tr) => !tr.partial);
  const all = [0, 1].map((layer) => {
    const out = new Float32Array(track.count).fill(NaN);
    const pts = transits.flatMap((tr) => (tr.layers[layer] ? [{ t: tr.t, z: tr.layers[layer].peak }] : []));
    if (!pts.length) return out;
    let p = 0;
    for (let i = 0; i < track.count; i++) {
      const t = timeOf(track, i);
      while (p + 1 < pts.length && pts[p + 1]!.t <= t) p++;
      const a = pts[p]!;
      const b = pts[p + 1];
      if (t < a.t) out[i] = a.t - t <= HOLD_S ? a.z : NaN;
      else if (b && b.t - a.t <= BRIDGE_S) out[i] = a.z + ((b.z - a.z) * (t - a.t)) / (b.t - a.t);
      else if (t - a.t <= HOLD_S) out[i] = a.z;
      else if (b && b.t - t <= HOLD_S) out[i] = b.z;
    }
    return out;
  });
  series.set(track, all);
  return all[k]!;
}

const sources = new WeakMap<Track, Float32Array[]>();

/**
 * For layer `k` at every sample, the index (into the full passes, in time order) of the pass that speaks for it: where
 * layerDepths draws the layer, the nearest pass that found it; elsewhere the nearest full pass within HOLD_S, which
 * found none. NaN with no pass that near. Memoized.
 */
export function layerSources(track: Track, k: 0 | 1): Float32Array {
  const hit = sources.get(track);
  if (hit) return hit[k]!;
  const passes = thermoclines(track).filter((tr) => !tr.partial);
  const all = [0, 1].map((layer) => {
    const out = new Float32Array(track.count).fill(NaN);
    const depth = layerDepths(track, layer as 0 | 1);
    const nearest = (t: number, ok: (tr: Transit) => boolean) => {
      let best = -1;
      passes.forEach((tr, j) => {
        if (ok(tr) && (best < 0 || Math.abs(tr.t - t) < Math.abs(passes[best]!.t - t))) best = j;
      });
      return best;
    };
    for (let i = 0; i < track.count; i++) {
      const t = timeOf(track, i);
      const j = Number.isFinite(depth[i]!) ? nearest(t, (tr) => !!tr.layers[layer]) : nearest(t, () => true);
      if (j >= 0 && (Number.isFinite(depth[i]!) || Math.abs(passes[j]!.t - t) <= HOLD_S)) out[i] = j;
    }
    return out;
  });
  sources.set(track, all);
  return all[k]!;
}

/** Shallowest depth (m) at which a profile reaches `temp` (degC) going down, interpolated between bins; null if never. */
export function isothermDepth(tr: Transit, temp: number): number | null {
  if (tr.temp[0]! <= temp) return tr.temp[0]! === temp ? tr.depth[0]! : null;
  for (let j = 1; j < tr.depth.length; j++) {
    const a = tr.temp[j - 1]!;
    const b = tr.temp[j]!;
    if (b <= temp) return tr.depth[j - 1]! + ((a - temp) / (a - b || 1)) * (tr.depth[j]! - tr.depth[j - 1]!);
  }
  return null;
}

/** The full pass whose middle is nearest `unix`, if within HOLD_S. */
export function transitNear(track: Track, unix: number): Transit | null {
  let best: Transit | null = null;
  for (const tr of thermoclines(track)) if (!tr.partial && (!best || Math.abs(tr.t - unix) < Math.abs(best.t - unix))) best = tr;
  return best && Math.abs(best.t - unix) <= HOLD_S ? best : null;
}
