/** Water temperature as the 3D view's track color: a scale fitted to the track and a cold-to-warm ramp. */
import { LINE_POINTS, segmentMeans } from "./activity";
import { strideIndices, type Track } from "./track";

export interface TemperatureScale {
  /** The ends of the color ramp, whole degrees C, from the 1st and 99th percentiles of the stretch means. */
  lo: number;
  hi: number;
  ticks: number[];
  /** Seconds per drawn stretch, for the legend's "mean per N s". */
  stretch_s: number;
}

/**
 * A scale for the track's temperature colors: the 1st to 99th percentile of the stretch means, widened to whole
 * degrees (and to at least 2 degrees across), so a few odd values do not compress the rest. Null when the bundle has
 * no temperature or none of it is finite.
 */
export function temperatureScale(track: Track): TemperatureScale | null {
  if (!track.temperature) return null;
  const idx = strideIndices(track.count, LINE_POINTS);
  const means = Array.from(segmentMeans(track.temperature, idx))
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  if (!means.length) return null;
  let lo = Math.floor(means[Math.floor(0.01 * (means.length - 1))]!);
  let hi = Math.ceil(means[Math.floor(0.99 * (means.length - 1))]!);
  if (hi - lo < 2) {
    const mid = Math.round((lo + hi) / 2);
    lo = mid - 1;
    hi = mid + 1;
  }
  const step = hi - lo <= 6 ? 1 : hi - lo <= 12 ? 2 : 5;
  // Round ticks inside the range, none within three quarters of a step of an end (the labels would overlap), then
  // both ends.
  const gap = 0.75 * step;
  const ticks: number[] = [lo];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) if (v - lo >= gap && hi - v >= gap) ticks.push(v);
  ticks.push(hi);
  const stretch_s = idx.length > 1 ? (idx[1]! - idx[0]!) / track.manifest.rate_hz : 1 / track.manifest.rate_hz;
  return { lo, hi, ticks: thin(ticks), stretch_s };
}

/** At most five ticks, always keeping both ends. */
function thin(ticks: number[]): number[] {
  if (ticks.length <= 5) return ticks;
  const every = Math.ceil((ticks.length - 1) / 4);
  return ticks.filter((_, k) => k % every === 0 || k === ticks.length - 1);
}

// Cold to warm, dark to light at the cold end so cold water reads as deep: navy, blue, teal, yellow, orange, red.
const RAMP: [number, [number, number, number]][] = [
  [0, [0.12, 0.16, 0.45]],
  [0.2, [0.15, 0.39, 0.92]],
  [0.4, [0.13, 0.75, 0.82]],
  [0.6, [0.99, 0.88, 0.28]],
  [0.8, [0.98, 0.45, 0.09]],
  [1, [0.8, 0.15, 0.15]],
];

/**
 * Where a temperature falls on the ramp, 0 to 1: linear from lo to hi, or, with a middle `mid` inside (lo, hi), lo to
 * mid onto the cold half and mid to hi onto the warm half, so the ramp's middle (teal to yellow) sits at `mid`.
 */
export function temperatureFraction(v: number, lo: number, hi: number, mid?: number | null): number {
  const f =
    mid != null && mid > lo && mid < hi
      ? v <= mid
        ? 0.5 * ((v - lo) / (mid - lo))
        : 0.5 + 0.5 * ((v - mid) / (hi - mid))
      : (v - lo) / (hi - lo || 1);
  return Math.min(1, Math.max(0, f));
}

/** Color of a temperature (degrees C) on the scale [lo, hi]: navy at or below lo to red at or above hi; with `mid`,
 * the ramp's middle sits at that temperature (temperatureFraction). */
export function temperatureColor(v: number, lo: number, hi: number, mid?: number | null): [number, number, number] {
  if (!Number.isFinite(v)) return [0.6, 0.6, 0.6];
  const t = temperatureFraction(v, lo, hi, mid);
  let k = 0;
  while (k < RAMP.length - 2 && t > RAMP[k + 1]![0]) k++;
  const [t0, c0] = RAMP[k]!;
  const [t1, c1] = RAMP[k + 1]!;
  const f = (t - t0) / (t1 - t0);
  return [c0[0] + (c1[0] - c0[0]) * f, c0[1] + (c1[1] - c0[1]) * f, c0[2] + (c1[2] - c0[2]) * f];
}
