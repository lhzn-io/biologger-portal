/** The studio timeline strip's series and the per-pixel envelopes it draws them from. */
import { elevationAt, type Dem } from "./dem";
import { MOONRISE_DEG, moonElevation, moonLitFraction } from "./moon";
import { solarElevation } from "./posture";
import { THERMO_COLORS, layerDepths, thermoclines } from "./thermocline";
import { indexAt, timeOf, type Track } from "./track";

export interface StripSeries {
  key: string;
  label: string;
  unit: string;
  color: string;
  /** Decimals shown: whole meters and degrees, m/s to 0.01, m/s^2 to 0.1 (as the inspector labels them). */
  digits: number;
  /** Drawn with larger values lower (depth), so the trace reads like a dive profile. */
  down?: boolean;
  /** Series with the same scale key share one vertical scale when shown together (the animal over the seafloor). */
  scale?: string;
  /** Why the values are what they are, when that is not obvious (shown on hover). */
  note?: string;
  /** Drawn as a dashed line (an SVG dash array) through each column's middle instead of a filled band. */
  dash?: string;
  values: (track: Track, dem: Dem | null) => ArrayLike<number> | null;
}

const hypot = (a: ArrayLike<number>, b: ArrayLike<number>, c?: ArrayLike<number>) =>
  Float32Array.from({ length: a.length }, (_, i) => Math.hypot(a[i]!, b[i]!, c ? c[i]! : 0));

/** Seafloor depth (m, positive down) under each sample, from the DEM; NaN off the DEM. Memoized per track and DEM. */
const floors = new WeakMap<Track, { dem: Dem; depth: Float32Array }>();
export function seafloorDepths(track: Track, dem: Dem): Float32Array {
  const hit = floors.get(track);
  if (hit && hit.dem === dem) return hit.depth;
  const depth = Float32Array.from({ length: track.count }, (_, i) => -elevationAt(dem, track.lat[i]!, track.lon[i]!));
  floors.set(track, { dem, depth });
  return depth;
}

/**
 * Moonlight (percent): the lit fraction of the moon's disc while the moon is above the horizon at the track's
 * position, 0 while it is below. Memoized per track.
 */
const moonlights = new WeakMap<Track, Float32Array>();
export function moonlight(track: Track): Float32Array {
  const hit = moonlights.get(track);
  if (hit) return hit;
  const out = new Float32Array(track.count);
  for (let i = 0; i < track.count; i++) {
    const t = track.manifest.t0 + track.t[i]!;
    const lat = track.lat[i]!;
    const lon = track.lon[i]!;
    out[i] =
      Number.isFinite(lat) && Number.isFinite(lon)
        ? moonElevation(lat, lon, t) >= MOONRISE_DEG
          ? Math.round(moonLitFraction(t) * 100)
          : 0
        : NaN;
  }
  moonlights.set(track, out);
  return out;
}

/** True when every finite value is the same (a speed dead reckoning assumed rather than measured). */
export function isConstant(values: ArrayLike<number>): boolean {
  let first = NaN;
  for (let i = 0; i < values.length; i++) {
    const v = values[i]!;
    if (!Number.isFinite(v)) continue;
    if (Number.isNaN(first)) first = v;
    else if (v !== first) return false;
  }
  return true;
}

export const STRIP_SERIES: StripSeries[] = [
  { key: "depth", label: "depth", unit: "m", color: "#60a5fa", digits: 0, down: true, scale: "depth", values: (t) => t.depth },
  {
    key: "seafloor",
    label: "seafloor",
    unit: "m",
    color: "#94a3b8",
    digits: 0,
    down: true,
    scale: "depth",
    note: "Seafloor depth under the track, from the DEM; drawn on the depth scale when depth is shown",
    values: (t, dem) => (dem ? seafloorDepths(t, dem) : null),
  },
  {
    key: "above",
    label: "above seafloor",
    unit: "m",
    color: "#a3e635",
    digits: 0,
    note: "Height of the animal above the seafloor (DEM depth minus the animal's depth)",
    values: (t, dem) => (dem ? Float32Array.from(seafloorDepths(t, dem), (f, i) => f - t.depth[i]!) : null),
  },
  {
    key: "temperature",
    label: "temperature",
    unit: "°C",
    color: "#f87171",
    digits: 1,
    note: "Water temperature from the tag's external sensor",
    values: (t) => t.temperature,
  },
  {
    key: "light",
    label: "light level",
    unit: "",
    color: "#fde047",
    digits: 0,
    note: "Light level as the number the tag logged: daylight, moonlight, bioluminescence or a camera light",
    values: (t) => t.light,
  },
  ...([0, 1] as const).map(
    (k): StripSeries => ({
      key: k ? "thermo_lower" : "thermo_upper",
      label: k ? "lower thermocline" : "upper thermocline",
      unit: "m",
      color: THERMO_COLORS[k],
      digits: 0,
      down: true,
      scale: "depth",
      dash: k ? "2 3" : "6 3",
      note:
        "Depth where temperature falls fastest, from the tag's own descents and ascents (each one a temperature " +
        "profile); joined between full passes up to 12 h apart, held 6 h around a single pass",
      values: (t) => (thermoclines(t).some((tr) => tr.layers[k]) ? layerDepths(t, k) : null),
    }),
  ),
  {
    key: "moon",
    label: "moonlight",
    unit: "%",
    color: "#e5e7eb",
    digits: 0,
    note: "Lit fraction of the moon's disc while the moon is above the horizon over the animal; 0 while it is below",
    values: (t) => (t.lat && t.lon ? moonlight(t) : null),
  },
  { key: "pitch", label: "pitch", unit: "°", color: "#f472b6", digits: 0, values: (t) => t.pitch },
  { key: "roll", label: "roll", unit: "°", color: "#a78bfa", digits: 0, values: (t) => t.roll },
  { key: "vedba", label: "VeDBA", unit: "m/s²", color: "#fbbf24", digits: 1, values: (t) => t.vedba },
  { key: "odba", label: "ODBA", unit: "m/s²", color: "#facc15", digits: 1, values: (t) => t.odba },
  {
    key: "speed",
    label: "water speed",
    unit: "m/s",
    color: "#34d399",
    digits: 2,
    note: "The through-water speed dead reckoning used",
    values: (t) => t.speed,
  },
  { key: "current", label: "current", unit: "m/s", color: "#2dd4bf", digits: 2, values: (t) => t.current?.speed ?? null },
  {
    key: "dynamic",
    label: "dynamic accel.",
    unit: "m/s²",
    color: "#fb923c",
    digits: 1,
    values: (t) => (t.accel ? hypot(...t.accel.dynamic) : null),
  },
];

/** The series a track has data for. A speed that never changes was assumed (the tags carry no speed sensor). */
export function availableSeries(track: Track, dem: Dem | null = null): StripSeries[] {
  return STRIP_SERIES.filter((s) => s.values(track, dem) != null).map((s) => {
    if (s.key !== "speed" || !isConstant(s.values(track, dem)!)) return s;
    return {
      ...s,
      label: "assumed speed",
      note: "The tag has no speed sensor: dead reckoning assumed this constant speed through the water",
    };
  });
}

/**
 * The vertical range of each shown series: its own finite range, or, for series sharing a scale key, the range over
 * all of them, so the animal's depth and the seafloor line up.
 */
export function sharedRanges(shown: { s: StripSeries; min: number; max: number }[]): Map<string, [number, number]> {
  const groups = new Map<string, [number, number]>();
  for (const { s, min, max } of shown) {
    if (!s.scale || !(min <= max)) continue;
    const g = groups.get(s.scale);
    groups.set(s.scale, g ? [Math.min(g[0], min), Math.max(g[1], max)] : [min, max]);
  }
  return new Map(shown.map(({ s, min, max }) => [s.key, (s.scale && groups.get(s.scale)) || [min, max]]));
}

/**
 * Min and max of `values` in each of `width` equal time columns (NaN where a column has no finite value), with the
 * finite range over the whole series. Columns are by sample index, which is uniform in time at the bundle's rate.
 */
export function envelope(values: ArrayLike<number>, width: number): { lo: Float32Array; hi: Float32Array; min: number; max: number } {
  const n = values.length;
  const lo = new Float32Array(width).fill(NaN);
  const hi = new Float32Array(width).fill(NaN);
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = values[i]!;
    if (!Number.isFinite(v)) continue;
    const c = Math.min(width - 1, Math.floor((i / n) * width));
    if (!(v >= lo[c]!)) lo[c] = v; // NaN compares false, so the first value lands
    if (!(v <= hi[c]!)) hi[c] = v;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { lo, hi, min, max };
}

/**
 * The lowest and highest finite value from each index up to the next (`end` closes the last), so a brief flash
 * between two drawn points still shows; NaN where a step has no value.
 */
export function stepExtremes(values: ArrayLike<number>, idx: number[], end: number): { lo: number[]; hi: number[] } {
  const lo: number[] = [];
  const hi: number[] = [];
  idx.forEach((i, k) => {
    let a = Infinity;
    let b = -Infinity;
    for (let j = i; j < Math.max(i + 1, idx[k + 1] ?? end); j++) {
      const v = values[j]!;
      if (v < a) a = v;
      if (v > b) b = v;
    }
    lo.push(a <= b ? a : NaN);
    hi.push(a <= b ? b : NaN);
  });
  return { lo, hi };
}

/**
 * Sunrise and sunset as almanacs, tide tables and chartplotters give them: the sun's center this far below the
 * horizon (its upper edge on the horizon, with standard refraction), in degrees.
 */
export const SUNRISE_DEG = -0.833;

/** Nautical twilight ends (dusk) and begins (dawn) with the sun's center this far below the horizon, in degrees. */
export const NAUTICAL_TWILIGHT_DEG = -12;

export type Light = "day" | "twilight" | "night";

/** Day: from sunrise to sunset. Twilight: from sunset until the sun is 12 degrees down (nautical). Night: below that. */
export function lightAt(sunDeg: number): Light {
  return sunDeg >= SUNRISE_DEG ? "day" : sunDeg >= NAUTICAL_TWILIGHT_DEG ? "twilight" : "night";
}

/** The sun's elevation (degrees) over the track at a time (Unix seconds), at the sample nearest that time. */
function sunOver(track: Track, t: number): number {
  const i = indexAt(track, t);
  return solarElevation(track.lat[i]!, track.lon[i]!, t);
}

/**
 * The time in [t0, t1] (Unix seconds) at which `f` crosses `deg`, by bisection to under a second; `f` must be on
 * opposite sides of `deg` at the ends (the sun's elevation, between two times a few minutes apart).
 */
export function crossing(f: (t: number) => number, t0: number, t1: number, deg: number): number {
  let lo = t0;
  let hi = t1;
  const below0 = f(t0) < deg;
  while (hi - lo > 0.5) {
    const mid = (lo + hi) / 2;
    if (f(mid) < deg === below0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Twilight and night spans as [start, end) column ranges, from the sun's elevation at the track's position in the
 * middle of each column. lightSpans refines their edges to the second.
 */
export function lightColumns(track: Track, width: number): { from: number; to: number; light: Exclude<Light, "day"> }[] {
  const out: { from: number; to: number; light: Exclude<Light, "day"> }[] = [];
  let start = -1;
  let cur: Light = "day";
  for (let c = 0; c <= width; c++) {
    let light: Light = "day";
    if (c < width) {
      const i = Math.min(track.count - 1, Math.floor(((c + 0.5) / width) * track.count));
      const lat = track.lat[i]!;
      const lon = track.lon[i]!;
      if (Number.isFinite(lat) && Number.isFinite(lon)) light = lightAt(solarElevation(lat, lon, track.manifest.t0 + track.t[i]!));
    }
    if (light === cur) continue;
    if (cur !== "day") out.push({ from: start, to: c, light: cur });
    cur = light;
    start = c;
  }
  return out;
}

/**
 * Twilight and night spans in track time (Unix seconds). The columns find which light holds where; each edge between
 * two columns is then the time, between their middles, at which the sun crosses the threshold that separates their
 * lights (SUNRISE_DEG between day and twilight, NAUTICAL_TWILIGHT_DEG between twilight and night). The track's own
 * start and end bound the first and last span.
 */
export function lightSpans(track: Track, columns = 1500): { t0: number; t1: number; light: Exclude<Light, "day"> }[] {
  const mid = (c: number) => timeOf(track, Math.min(track.count - 1, Math.floor(((c + 0.5) / columns) * track.count)));
  const start = timeOf(track, 0);
  const end = timeOf(track, track.count - 1);
  const spans = lightColumns(track, columns);
  const f = (t: number) => sunOver(track, t);
  const edge = (c: number, a: Light, b: Light) => {
    if (c <= 0) return start;
    if (c >= columns) return end;
    const deg = a === "night" || b === "night" ? NAUTICAL_TWILIGHT_DEG : SUNRISE_DEG;
    const t0 = mid(c - 1);
    const t1 = mid(c);
    // Both ends on one side: the lights jump the threshold within a sample (a gap); keep the column edge.
    return f(t0) < deg === f(t1) < deg ? (t0 + t1) / 2 : crossing(f, t0, t1, deg);
  };
  return spans.map((s, k) => {
    const before: Light = k > 0 && spans[k - 1]!.to === s.from ? spans[k - 1]!.light : "day";
    const after: Light = k < spans.length - 1 && spans[k + 1]!.from === s.to ? spans[k + 1]!.light : "day";
    return { t0: edge(s.from, before, s.light), t1: edge(s.to, s.light, after), light: s.light };
  });
}

/**
 * Stretches of twilight or night with the moon above the horizon at the animal's position, in track time (Unix
 * seconds), with the moon's lit fraction at each stretch's middle. Moonrise and moonset are found to the second as
 * the light bands' edges are (the moon's center at MOONRISE_DEG), then clipped to the twilight and night bands, since
 * moonlight in daylight does not matter.
 */
export function moonlitSpans(track: Track, columns = 1500): { t0: number; t1: number; lit: number }[] {
  const tAt = (c: number) => timeOf(track, Math.min(track.count - 1, Math.floor(((c + 0.5) / columns) * track.count)));
  const moonOver = (t: number) => {
    const i = indexAt(track, t);
    return moonElevation(track.lat[i]!, track.lon[i]!, t);
  };
  const start = timeOf(track, 0);
  const end = timeOf(track, track.count - 1);
  const up: [number, number][] = [];
  let from: number | null = null;
  let prevUp = false;
  for (let c = 0; c < columns; c++) {
    const t = tAt(c);
    const i = indexAt(track, t);
    const isUp = Number.isFinite(track.lat[i]!) && Number.isFinite(track.lon[i]!) && moonOver(t) >= MOONRISE_DEG;
    if (isUp !== prevUp) {
      const edge = c === 0 ? start : crossing(moonOver, tAt(c - 1), t, MOONRISE_DEG);
      if (isUp) from = edge;
      else if (from != null) up.push([from, edge]);
      prevUp = isUp;
    }
  }
  if (prevUp && from != null) up.push([from, end]);
  const dark = lightSpans(track, columns);
  const out: { t0: number; t1: number; lit: number }[] = [];
  for (const [a, b] of up)
    for (const d of dark) {
      const t0 = Math.max(a, d.t0);
      const t1 = Math.min(b, d.t1);
      if (t1 > t0) out.push({ t0, t1, lit: moonLitFraction((t0 + t1) / 2) });
    }
  // Neighboring pieces (twilight then night under one moon) join into one stretch.
  return out.reduce<{ t0: number; t1: number; lit: number }[]>((acc, s) => {
    const last = acc[acc.length - 1];
    if (last && s.t0 - last.t1 < 1) last.t1 = s.t1;
    else acc.push({ ...s });
    return acc;
  }, []);
}

/** How a moonlit stretch is tinted over the night shading: silver, stronger for a fuller moon. */
export function moonlitShade(lit: number, faint = false): { fill: string; title: string } {
  const a = faint ? 0.015 + 0.06 * lit : 0.03 + 0.14 * lit;
  return { fill: `rgba(226, 232, 240, ${a.toFixed(3)})`, title: `Moon up, ${Math.round(lit * 100)}% lit` };
}

/** How the strip and the charts shade twilight and night (an indigo tint, visible on the dark panels). */
export const LIGHT_SHADE: Record<Exclude<Light, "day">, { fill: string; title: string }> = {
  twilight: { fill: "rgba(129, 140, 248, 0.09)", title: "Nautical twilight: the sun 0 to 12° below the horizon" },
  night: { fill: "rgba(129, 140, 248, 0.2)", title: "Night: the sun more than 12° below the horizon" },
};

/** The sample index at a fraction of the strip's width. */
export function indexAtFraction(track: Track, f: number): number {
  return Math.max(0, Math.min(track.count - 1, Math.round(f * (track.count - 1))));
}
