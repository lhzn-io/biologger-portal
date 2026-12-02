import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { markAsOf, niceStep, renderLines, type Area, type Glyph, type Line, type Span } from "@lhzn-io/timecharts/chart";
import { timeTrack } from "@lhzn-io/timecharts/time-axis";
import "@lhzn-io/timecharts/tokens.css";
import "@lhzn-io/timecharts/charts.css";
import "./charts-local.css";
import { CollectButton, useCollectItem } from "../collect/collect";
import { GuideLink } from "../components/GuideLink";
import { lines } from "../collect/prompt";
import { chartText } from "../collect/texts";
import { currentRampColor, donorName, modelPhrase } from "./current";
import { timeArrows } from "./currentArrows";
import { elevationAt, type Dem } from "./dem";
import { postureByDepth, quantile, UPRIGHT_DEG, wrap180, type SideStats } from "./posture";
import { analyzeRoll, PITCH_LIMIT_DEG, STEP_AMBIGUOUS_DEG } from "./roll";
import { LIGHT_SHADE, lightSpans, moonlitShade, moonlitSpans } from "./strip";
import { temperatureColor, temperatureScale } from "./temperature";
import { BIN_M, BRIDGE_S, DIP_M, layerDepths, thermoclines, transitNear } from "./thermocline";
import { indexAt, strideIndices, timeOf, type Track } from "./track";

const CHART_POINTS = 1500;
const ZONE = "UTC";

export interface ChartSeries {
  id: string;
  title: string;
  unit: string;
  xs: number[];
  lines: Line[];
  areas?: Area[];
  spans?: Span[];
  yTicks?: { at: number[]; label: (v: number) => string };
  /** Least padding above and below the data, in value units. */
  minPad?: number;
  /** Include zero in the value range, and the least value the range reaches down to. */
  zero?: boolean;
  floor?: number;
  /** One short line under the chart; how to read it goes in `caption`, behind the (i) button. */
  summary?: string;
  /** One or two sentences; the method and its limits are in the guide, at `doc`. */
  caption?: string;
  /** The guide page and anchor that explain the chart (under /docs/guide/). */
  doc?: string;
  /** Facts for the Collect prompt beyond the line statistics. */
  notes?: [string, string][];
  /** Arrows in a row along the chart's top (the current's direction, north up). */
  glyphs?: Glyph[];
}

/** Roll direction colors: positive roll (right side down) and negative. */
const ROLL_POS = "#f472b6";
const ROLL_NEG = "#38bdf8";

/** Per drawn point, whether any sample in its interval (up to the next drawn point) is doubtful. */
function spanFlags(idx: number[], n: number, doubt: Uint8Array): boolean[] {
  return idx.map((i0, j) => {
    const i1 = j + 1 < idx.length ? idx[j + 1]! : n;
    for (let i = i0; i < i1; i++) if (doubt[i]) return true;
    return false;
  });
}

function rollSeries(track: Track, idx: number[], xs: number[]): ChartSeries {
  const roll = analyzeRoll(track);
  const n = track.count;
  const lo: number[] = [];
  const hi: number[] = [];
  const mid: number[] = [];
  const spans: Span[] = [];
  let doubtFrom: number | null = null;
  idx.forEach((i0, j) => {
    const i1 = j + 1 < idx.length ? idx[j + 1]! : n;
    let mn = Infinity;
    let mx = -Infinity;
    let doubtful = false;
    for (let i = i0; i < i1; i++) {
      const c = roll.cum[i]!;
      if (c < mn) mn = c;
      if (c > mx) mx = c;
      if (roll.doubt[i]) doubtful = true;
    }
    lo.push(mn / 360);
    hi.push(mx / 360);
    mid.push(roll.cum[i0]! / 360);
    // Doubtful stretches, merged over consecutive drawn points, as full-height spans; each reaches one drawn point
    // past its ends (the bridge's good samples), so a short stretch on a long track stays visible.
    if (doubtful && doubtFrom == null) doubtFrom = xs[Math.max(0, j - 1)]!;
    if ((!doubtful || j === idx.length - 1) && doubtFrom != null) {
      spans.push({
        x0: doubtFrom,
        x1: doubtful ? timeOf(track, n - 1) : xs[j]!,
        fill: "rgba(148, 163, 184, 0.3)",
        title: "Roll uncertain here (pitch beyond 65 degrees, a step too large to unwrap, or a gap): bridged, and the total after it uncertain by at least half a turn",
      });
      doubtFrom = null;
    }
  });
  // The revolution rug: one mark per drawn interval holding completed turns, along the time axis, taller for more
  // turns and colored by their net direction; paler where any of them is doubtful.
  const perPoint = new Map<number, { pos: number; neg: number; doubtful: boolean }>();
  for (const r of roll.revolutions) {
    let j = 0;
    let lo2 = 0;
    let hi2 = idx.length - 1;
    while (lo2 <= hi2) {
      const m = (lo2 + hi2) >> 1;
      if (idx[m]! <= r.i) {
        j = m;
        lo2 = m + 1;
      } else hi2 = m - 1;
    }
    const e = perPoint.get(j) ?? { pos: 0, neg: 0, doubtful: false };
    if (r.sense > 0) e.pos++;
    else e.neg++;
    e.doubtful ||= r.doubtful;
    perPoint.set(j, e);
  }
  for (const [j, e] of perPoint) {
    const net = e.pos - e.neg;
    const color = net >= 0 ? ROLL_POS : ROLL_NEG;
    // A drawn interval is under a pixel wide over a long track; each mark covers a few, so it stays visible.
    const x0 = xs[Math.max(0, j - 2)]!;
    const x1 = xs[Math.min(xs.length - 1, j + 3)]!;
    spans.push({
      x0,
      x1,
      edge: 6 + Math.min(10, 2 * (e.pos + e.neg)),
      fill: e.doubtful ? `${color}55` : color,
      title: `${e.pos} turn${e.pos === 1 ? "" : "s"} right side down, ${e.neg} the other way${e.doubtful ? " (doubtful)" : ""}`,
    });
  }

  // Across each doubtful run of drawn points the held total means nothing, so the solid line and its range band
  // break there. A dashed connector joins the good points either side, inside a band half a turn either way: the
  // least the bridged change can be wrong by near vertical (a gap can hide more).
  const flagged = spanFlags(idx, n, roll.doubt);
  const solid = mid.map((v, j) => (flagged[j] ? NaN : v));
  const bridge: number[] = new Array<number>(mid.length).fill(NaN);
  const bLo: number[] = new Array<number>(mid.length).fill(NaN);
  const bHi: number[] = new Array<number>(mid.length).fill(NaN);
  let stretches = 0;
  for (let j = 0; j < mid.length; ) {
    if (!flagged[j]) {
      j++;
      continue;
    }
    let k = j;
    while (k < mid.length && flagged[k]) k++;
    stretches++;
    const a = Math.max(0, j - 1);
    const b = Math.min(mid.length - 1, k);
    const endsInside = k >= mid.length;
    const v0 = mid[a]!;
    const v1 = endsInside ? v0 : roll.cum[idx[b]!]! / 360;
    for (let q = a; q <= b; q++) {
      const f = b > a ? (xs[q]! - xs[a]!) / (xs[b]! - xs[a]!) : 0;
      bridge[q] = v0 + f * (v1 - v0);
      bLo[q] = bridge[q]! - 0.5;
      bHi[q] = bridge[q]! + 0.5;
    }
    j = k;
  }
  for (let j = 0; j < mid.length; j++) {
    if (flagged[j]) {
      lo[j] = NaN;
      hi[j] = NaN;
    }
  }

  const finite = (v: number) => Number.isFinite(v);
  const lowest = Math.min(...lo.filter(finite), ...bLo.filter(finite));
  const highest = Math.max(...hi.filter(finite), ...bHi.filter(finite));
  const step = Math.max(1, Math.round(niceStep(Math.max(1, highest - lowest))));
  const at: number[] = [];
  for (let v = Math.floor(lowest / step) * step - step; v <= Math.ceil(highest / step) * step + step; v += step) at.push(v);
  const pos = roll.revolutions.filter((r) => r.sense > 0).length;
  const neg = roll.revolutions.length - pos;
  const doubtfulTurns = roll.revolutions.filter((r) => r.doubtful).length;
  const rate = track.manifest.rate_hz;
  // The bundle's roll_deg is the simulator's static (gravity) roll, a moving average over about 2 to 3 s at the
  // tag's rate, then decimated: a spin faster than about 0.3 rev/s is averaged away before it is sampled, so the
  // fallback under-reports spinning. The exporter's native-rate columns, when present, carry their own smoothing.
  const continuity = (track.manifest as unknown as { roll_continuity?: { roll_smoothing_s?: number } | null }).roll_continuity;
  const smoothing = Number(continuity?.roll_smoothing_s);
  const ceiling =
    roll.source === "viewer"
      ? `unwrapped here from the ${rate} Hz roll, which is smoothed over about 2 to 3 s; turns faster than about 0.3 rev/s are smoothed away, so spinning is under-reported`
      : `unwrapped by the exporter at the tag's native rate${Number.isFinite(smoothing) && smoothing > 0 ? `, roll smoothed over ${smoothing} s` : ""}`;
  return {
    id: "roll",
    title: "Cumulative roll (revolutions)",
    unit: "",
    xs,
    lines: [
      { ys: bridge, color: "#94a3b8", width: 1.5, dash: "4 3", label: "Bridged (uncertain)", fmt: (v) => `${v.toFixed(2)} rev, uncertain by at least 0.5` },
      { ys: solid, color: ROLL_POS, label: "Cumulative roll", fmt: (v) => `${v.toFixed(2)} rev` },
    ],
    areas: [
      { lo: bLo, hi: bHi, fill: "#94a3b8", opacity: 0.35 },
      { lo, hi, fill: ROLL_POS, opacity: 0.22 },
    ],
    spans,
    yTicks: { at, label: (v) => `${v}` },
    // At least two revolutions of height, so rocking within one turn reads as a thin band between the rules.
    minPad: Math.max(0.1, (2.4 - (highest - lowest)) / 2),
    summary:
      `${pos + neg} full turn${pos + neg === 1 ? "" : "s"}${doubtfulTurns ? ` (${doubtfulTurns} doubtful)` : ""}; ` +
      `net ${((roll.cum[n - 1]! - roll.cum[0]!) / 360).toFixed(2)}` +
      `${stretches ? `; ${stretches} uncertain bridge${stretches === 1 ? "" : "s"} (dashed)` : ""}.`,
    caption:
      `Running total of roll in turns: spinning climbs past the whole-turn rules, rocking stays in a band. Ticks mark ` +
      `turns (pink right side down, blue left). Dashed and shaded: roll uncertain there (bridged).` +
      (roll.source === "viewer" ? " Spins faster than about 0.3 rev/s are smoothed away." : ""),
    doc: "viewer.html#cumulative-roll",
    notes: [
      ["roll_source", ceiling],
      ["revolutions", `${pos} positive (right side down), ${neg} negative, ${doubtfulTurns} of them doubtful`],
      ["net_roll_rev", ((roll.cum[n - 1]! - roll.cum[0]!) / 360).toFixed(2)],
      ["doubtful_samples", `${roll.doubtfulSteps} of ${n} (step over ${STEP_AMBIGUOUS_DEG} deg, pitch beyond ${PITCH_LIMIT_DEG} deg, or a gap)`],
      ["bridged", `across each doubtful stretch only the shortest rotation between the good samples either side is kept; ${(roll.bridgedDeg / 360).toFixed(2)} turns registered inside them set aside (absolute sum)`],
      ["uncertainty", `${stretches} bridged stretches at chart resolution; motion inside each is unknown, and each bridged change can be wrong by up to 0.5 turn near vertical (more across a gap), an error that offsets the rest of the total; net turns are therefore uncertain by up to 0.5 turn per bridge`],
      ["counting", "a turn counts when the running total passes 360 degrees, plus 30 degrees for the first of a direction"],
    ],
  };
}

const RIGHT_COLOR = "#fb923c"; // right side down (positive roll)
const LEFT_COLOR = "#2dd4bf"; // left side down
/** A side's median line is drawn at full strength where the side holds at least this fraction of the interval. */
const STRONG_SHARE = 0.25;

/**
 * Roll angle over time, mirrored: right side down above zero, left side down below. Per drawn interval, the rolls to
 * each side get their own median line and 10 to 90 percent band, so a fish that banks both ways within an interval
 * shows both, and one that holds a side shows one. A signed median of both sides together would fall between the
 * two humps and read as upright. Samples within UPRIGHT_DEG of upright count to neither side (as in the by-depth
 * view), so an upright interval draws no side line; a side's line is faint where it holds under a quarter of the
 * interval, and the tooltip gives each side's share.
 */
function postureSeries(track: Track, idx: number[], xs: number[]): ChartSeries {
  const n = track.count;
  const blank = () => ({ lo: [] as number[], mid: [] as number[], hi: [] as number[], share: [] as number[], strong: [] as number[] });
  const side = { right: blank(), left: blank() };
  const upright: number[] = [];
  let deepest = 90;
  for (let j = 0; j < idx.length; j++) {
    const i0 = idx[j]!;
    const i1 = j + 1 < idx.length ? idx[j + 1]! : n;
    const pos: number[] = [];
    const neg: number[] = [];
    let total = 0;
    for (let i = i0; i < i1; i++) {
      const r = track.roll[i]!;
      if (!Number.isFinite(r)) continue;
      const w = wrap180(r);
      total++;
      if (w >= UPRIGHT_DEG) pos.push(w);
      else if (w <= -UPRIGHT_DEG) neg.push(w);
    }
    pos.sort((a, b) => a - b);
    neg.sort((a, b) => a - b);
    const put = (s: ReturnType<typeof blank>, v: number[], lo: number, hi: number) => {
      const share = total ? v.length / total : NaN;
      const mid = quantile(v, 0.5);
      s.lo.push(quantile(v, lo));
      s.mid.push(mid);
      s.hi.push(quantile(v, hi));
      s.share.push(100 * share);
      s.strong.push(share >= STRONG_SHARE ? mid : NaN);
    };
    put(side.right, pos, 0.1, 0.9);
    put(side.left, neg, 0.1, 0.9); // lo is the most negative: furthest over to the left
    upright.push(total ? (100 * (total - pos.length - neg.length)) / total : NaN);
    deepest = Math.max(deepest, Math.abs(quantile(neg, 0.1)) || 0, quantile(pos, 0.9) || 0);
  }
  const all = Array.from(track.roll, wrap180).filter(Number.isFinite);
  const rightShare = all.filter((r) => r >= UPRIGHT_DEG).length / Math.max(1, all.length);
  const leftShare = all.filter((r) => r <= -UPRIGHT_DEG).length / Math.max(1, all.length);
  const reach = Math.min(180, Math.ceil(deepest / 45) * 45);
  const pct = (v: number) => `${v.toFixed(0)} % of interval`;
  return {
    id: "posture",
    title: "Roll angle (degrees)",
    unit: "",
    xs,
    lines: [
      // full medians, faint; they carry the tooltip and legend
      { ys: side.right.mid, color: RIGHT_COLOR, opacity: 0.35, label: "Right side down", fmt: (v) => `${v.toFixed(0)} deg right` },
      { ys: side.left.mid, color: LEFT_COLOR, opacity: 0.35, label: "Left side down", fmt: (v) => `${(-v).toFixed(0)} deg left` },
      // drawn over them at full strength where the side holds at least STRONG_SHARE of the interval
      { ys: side.right.strong, color: RIGHT_COLOR, label: "", tip: false },
      { ys: side.left.strong, color: LEFT_COLOR, label: "", tip: false },
      // tooltip only: how the interval divides between the sides and upright (the tooltip lists them in reverse)
      { ys: side.left.share, color: LEFT_COLOR, label: "Left side down, share", hidden: true, fmt: pct },
      { ys: upright, color: "currentColor", label: `Upright (within ${UPRIGHT_DEG} deg), share`, hidden: true, fmt: pct },
      { ys: side.right.share, color: RIGHT_COLOR, label: "Right side down, share", hidden: true, fmt: pct },
      // invisible, so the scale reaches the left band's far edge (areas only widen the scale upward)
      { ys: side.left.lo, color: "transparent", width: 0, opacity: 0, label: "", tip: false },
    ],
    areas: [
      { lo: side.right.lo, hi: side.right.hi, fill: RIGHT_COLOR, opacity: 0.22 },
      { lo: side.left.lo, hi: side.left.hi, fill: LEFT_COLOR, opacity: 0.22 },
    ],
    zero: true,
    floor: -90,
    yTicks: { at: [-180, -135, -90, -45, 0, 45, 90, 135, 180].filter((v) => Math.abs(v) <= reach), label: (v) => `${v}` },
    minPad: 2,
    caption:
      `Tipped onto its side: above zero right side down, below left. Each side's median and 10 to 90 % range per ` +
      `interval; hover for shares. Whole record: right ${(100 * rightShare).toFixed(0)} %, left ${(100 * leftShare).toFixed(0)} %.`,
    doc: "viewer.html#roll-angle",
    notes: [
      ["definition", `roll angle, positive right side down, negative left side down; per interval each side summarized separately, counting rolls past ${UPRIGHT_DEG} deg`],
      ["time_rolled_past_20_deg", `right ${(100 * rightShare).toFixed(1)} %, left ${(100 * leftShare).toFixed(1)} %`],
      ["roll_source", "static (gravity) roll from the accelerometer, smoothed over about 2 to 3 s by the simulator"],
    ],
  };
}

const CURRENT_SPEED = "#22c55e";
const CURRENT_UP = "#2dd4bf";
const CURRENT_EAST = "#f59e0b";
const CURRENT_NORTH = "#60a5fa";

/**
 * The ocean current the track was corrected with: speed, then its east and north components, at the drawn samples
 * (the exporter's values at those times). Stretches where the model had no value, so the exporter used still water,
 * are shaded and drawn as gaps.
 */
/** The page follows the system's light theme unless it is set to dark (see index.css). */
function pageIsLight(): boolean {
  if (typeof document === "undefined" || typeof matchMedia === "undefined") return false;
  return document.documentElement.dataset.theme !== "dark" && matchMedia("(prefers-color-scheme: light)").matches;
}

function currentSeries(track: Track, idx: number[], xs: number[]): ChartSeries | null {
  const c = track.current;
  if (!c) return null;
  const n = track.count;
  const doubt = Uint8Array.from(c.missing, (v) => (v ? 1 : 0));
  const flagged = spanFlags(idx, n, doubt);
  const at = (a: Float32Array) => idx.map((i, j) => (flagged[j] ? NaN : a[i]!));
  const spans: Span[] = [];
  let from: number | null = null;
  flagged.forEach((f, j) => {
    if (f && from == null) from = xs[Math.max(0, j - 1)]!;
    if ((!f || j === flagged.length - 1) && from != null) {
      spans.push({
        x0: from,
        x1: f ? timeOf(track, n - 1) : xs[j]!,
        fill: "rgba(148, 163, 184, 0.3)",
        title: "No model current here (on land, below the model's seafloor, or outside its grid): the track used still water",
      });
      from = null;
    }
  });
  const speeds = Array.from(c.speed).filter(Number.isFinite).sort((a, b) => a - b);
  const missingShare = c.missing.reduce((s, v) => s + (v ? 1 : 0), 0) / Math.max(1, n);
  const model = donorName(c.model);
  const ms = (v: number) => `${v.toFixed(2)} m/s`;
  // Where the water flows, hour by hour, in the standard currents colors (the chart thins them to fit its width):
  // the table whose weak end contrasts with the page, the dark twin on a light page and the light table on a dark one.
  const table = pageIsLight() ? "dark" : "light";
  const hex = (rgb: [number, number, number]) => `#${rgb.map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("")}`;
  const glyphs: Glyph[] = timeArrows(track).map((a) => ({
    x: timeOf(track, a.i),
    deg: a.toward,
    color: hex(currentRampColor(a.speed, table)),
    title: `${ms(a.speed)} toward ${a.toward.toFixed(0)} deg (hourly mean)`,
  }));
  return {
    id: "current",
    title: "Ocean current at the animal (m/s)",
    unit: "m/s",
    xs,
    lines: [
      { ys: at(c.speed), color: CURRENT_SPEED, label: "Speed", fmt: ms },
      { ys: at(c.east), color: CURRENT_EAST, label: "Eastward", width: 1, fmt: ms },
      { ys: at(c.north), color: CURRENT_NORTH, label: "Northward", width: 1, fmt: ms },
    ],
    spans,
    glyphs,
    zero: true,
    minPad: 0.02,
    summary: speeds.length
      ? `${model}: median ${ms(quantile(speeds, 0.5))}, 95th percentile ${ms(quantile(speeds, 0.95))}`
      : `${model}: no values`,
    caption:
      `The ${modelPhrase(c.model)} current the track was corrected with, at the animal's depth; a model, not a measurement. ` +
      `Arrows: where the water flows, hourly, north up. ` +
      `Shaded: no model value (${(100 * missingShare).toFixed(1)} % of the record), still water used.` +
      (c.model.caveat ? ` Model note: ${c.model.caveat}` : ""),
    doc: "currents.html#the-current-on-a-track-page",
    notes: [
      ["ocean_model", model],
      ["sampling", "once a minute along the reconstructed track, at the animal's depth, interpolated between"],
      ["no_value_share", `${(100 * missingShare).toFixed(1)} % of samples (still water used)`],
    ],
  };
}

/** The series the charts draw, from the same arrays the map and 3D view use (and the Collect prompt reads). */
function chartSeries(track: Track, dem: Dem | null): ChartSeries[] {
  const idx = strideIndices(track.count, CHART_POINTS);
  const xs = idx.map((i) => timeOf(track, i));
  const pick = (a: Float32Array) => idx.map((i) => a[i]!);
  const seafloor = dem ? idx.map((i) => elevationAt(dem, track.lat[i]!, track.lon[i]!)) : null;
  const depthLines: Line[] = [{ ys: pick(track.depth).map((d) => -d), color: "#fbbf24", label: "Animal", fmt: (v) => `${(-v).toFixed(0)} m` }];
  if (seafloor) depthLines.push({ ys: seafloor, color: "#94a3b8", label: "Seafloor (DEM)", dash: "3 2", fmt: (v) => `${(-v).toFixed(0)} m` });
  for (const k of [0, 1] as const)
    if (thermoclines(track).some((tr) => tr.layers[k]))
      depthLines.push({
        ys: pick(layerDepths(track, k)).map((d) => -d),
        color: "#cbd5e1",
        label: k ? "Lower thermocline" : "Upper thermocline",
        dash: k ? "1 3" : "5 3",
        fmt: (v) => `${(-v).toFixed(0)} m`,
      });
  // Dynamic body acceleration, each on its own chart: ODBA (sum of the absolute axes) is never below VeDBA (vector
  // length) for the same motion, up to root 3 times it, so on one axis ODBA covered VeDBA.
  const unit = track.units.vedba || "m/s^2";
  const odba: ChartSeries[] = track.odba
    ? [{ id: "odba", title: `ODBA (${track.units.odba || unit})`, unit: "", xs, lines: [{ ys: pick(track.odba), color: "#a78bfa", label: "ODBA" }] }]
    : [];
  const current = currentSeries(track, idx, xs);
  const vertical = verticalCurrentSeries(track, idx, xs);
  // Nautical twilight and night behind every chart, as on the studio timeline but fainter (the charts are read for
  // their lines); a chart's own spans draw over them.
  const light: Span[] = lightSpans(track).map((l) => ({
    x0: l.t0,
    x1: l.t1,
    fill: l.light === "night" ? "rgba(129, 140, 248, 0.08)" : "rgba(129, 140, 248, 0.035)",
    title: LIGHT_SHADE[l.light].title,
  }));
  for (const m of moonlitSpans(track)) light.push({ x0: m.t0, x1: m.t1, ...moonlitShade(m.lit, true) });
  const all: ChartSeries[] = [
    { id: "depth", title: "Depth (m, below the surface)", unit: "m", xs, lines: depthLines },
    ...(track.temperature
      ? [
          {
            id: "temperature",
            title: "Water temperature (°C)",
            unit: "°C",
            xs,
            lines: [{ ys: pick(track.temperature), color: "#f87171", label: "Temperature", fmt: (v: number) => `${v.toFixed(1)} °C` }],
            caption:
              "From the tag's external sensor, at the animal's depth; logged once a second or less often and interpolated between readings.",
          },
        ]
      : []),
    { id: "vedba", title: `VeDBA (${unit})`, unit: "", xs, lines: [{ ys: pick(track.vedba), color: "#3b9cff", label: "VeDBA" }] },
    ...odba,
    { id: "pitch", title: "Pitch (degrees)", unit: "deg", xs, lines: [{ ys: pick(track.pitch), color: "#34d399", label: "Pitch" }] },
    postureSeries(track, idx, xs),
    rollSeries(track, idx, xs),
    ...(current ? [current] : []),
    ...(vertical ? [vertical] : []),
  ];
  return all.map((s) => ({ ...s, spans: [...light, ...(s.spans ?? [])] }));
}

/**
 * The model's vertical current at the animal, in cm/s on its own chart: on the current chart's m/s scale it would sit
 * on the zero line. Shown, not applied to the track (the depth is measured). Gaps where the model had no value.
 */
function verticalCurrentSeries(track: Track, idx: number[], xs: number[]): ChartSeries | null {
  const up = track.current?.up;
  if (!up || !up.some(Number.isFinite)) return null;
  const m = track.current!.model;
  const model = donorName(m);
  const computed = m.wSource === "continuity";
  const cms = (v: number) => `${v.toFixed(2)} cm/s`;
  const mags = Array.from(up, (v) => Math.abs(v) * 100).filter(Number.isFinite).sort((a, b) => a - b);
  return {
    id: "current_up",
    title: "Vertical ocean current at the animal (cm/s, up positive)",
    unit: "cm/s",
    xs,
    lines: [{ ys: idx.map((i) => up[i]! * 100), color: CURRENT_UP, label: "Upward", fmt: cms }],
    zero: true,
    minPad: 0.05,
    summary: `${model}: median size ${cms(quantile(mags, 0.5))}, 95th percentile ${cms(quantile(mags, 0.95))}`,
    caption:
      (computed
        ? `Computed from the ${modelPhrase(m)}'s horizontal current by continuity (the model gives no vertical velocity), at the animal's depth, up positive. `
        : `The ${modelPhrase(m)}'s vertical velocity at the animal's depth, up positive; a model, not a measurement. `) +
      `Not applied to the track: the depth is measured. For scale, 1 cm/s is 36 m an hour.`,
    doc: "currents.html#the-current-on-a-track-page",
    notes: [
      ["ocean_model", model],
      [
        "variable",
        computed
          ? "upward velocity computed from the model's horizontal current by continuity, at the animal's depth"
          : "the model's own upward velocity in z, at the animal's depth",
      ],
      ["applied", "no; the track's depth comes from the pressure sensor"],
    ],
  };
}

const DAY = "#fbbf24";
const NIGHT = "#818cf8";

/**
 * Roll by depth band as a butterfly: upright at the center, left side down to the left, right side down to the right.
 * Per band, day and night on their own rows, each side gets a dot at the median and a bar over the middle half of
 * its rolls, labelled with the share of the band's time spent on that side. Bands with under a minute of data are
 * left out. This is the view that tests whether the animal rolls more at depth, and to which side.
 */
function PostureByDepth({ track, collectId }: { track: Track; collectId: string }) {
  const bins = useMemo(() => postureByDepth(track).filter((b) => b.minutes >= 1), [track]);
  const fig = useRef<HTMLElement>(null);
  const [info, setInfo] = useState(false);
  const title = `Roll by depth, ${track.manifest.deployment_id}`;
  const text = () =>
    lines([
      ["chart", "Roll by depth band, each side apart, day (sun above the horizon) and night"],
      ["definition", "degrees from upright per side; share = time on that side; static (gravity) roll smoothed over 2 to 3 s"],
      ...bins.map((b) => {
        const s = (x: SideStats, name: string) =>
          `${name} ${(100 * x.share).toFixed(0)} % of the time, median ${Number.isFinite(x.median) ? x.median.toFixed(0) : "-"} deg`;
        return [`${b.top}-${b.bottom} m ${b.period}`, `${s(b.left, "left side down")}; ${s(b.right, "right side down")}; ${b.minutes.toFixed(0)} min`] as [
          string,
          string,
        ];
      }),
    ]);
  useCollectItem(collectId, title, text, fig);
  const rows = bins.map((b) => ({ ...b, key: `${b.top}-${b.bottom}:${b.period}` }));
  const xMax = Math.max(90, ...bins.flatMap((b) => [b.left.p75, b.right.p75]).filter(Number.isFinite).map((v) => Math.ceil(v / 30) * 30));
  const B = 640; // the butterfly's width; the time histogram sits to its right
  const histW = 130;
  const W = B + histW;
  const rowH = 13;
  const labelW = 74;
  const H = rows.length * rowH + 26;
  const mid = labelW + (B - labelW - 8) / 2;
  const half = (B - labelW - 8) / 2 - 22; // room for the share labels at the ends
  const x = (deg: number, sign: 1 | -1) => mid + sign * (deg / xMax) * half;
  // Time in each row, as a share of all the time summarized: how much data each row's statistics stand on.
  const totalMin = rows.reduce((sum, b) => sum + b.minutes, 0);
  const maxMin = Math.max(1e-9, ...rows.map((b) => b.minutes));
  const hist0 = B + 6;
  const histBar = histW - 40; // room for the percent label after the longest bar
  return (
    <figure ref={fig} data-collect-item>
      <figcaption className="mb-1 flex flex-wrap items-center text-xs text-muted">
        <CollectButton id={collectId} title={title} kind="chart" />
        Roll by depth
        <InfoButton open={info} onToggle={() => setInfo(!info)} what="this chart" />
        <span className="ml-3 flex items-center gap-3">
          <span className="flex items-center gap-1">
            <i className="inline-block h-2 w-2 rounded-full" style={{ background: DAY }} />
            day
          </span>
          <span className="flex items-center gap-1">
            <i className="inline-block h-2 w-2 rounded-full" style={{ background: NIGHT }} />
            night
          </span>
        </span>
      </figcaption>
      {rows.length === 0 ? (
        <p className="text-xs text-muted">No depth and roll samples to summarize.</p>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-4xl" role="img" aria-label={title}>
          <rect x={x(UPRIGHT_DEG, -1)} width={x(UPRIGHT_DEG, 1) - x(UPRIGHT_DEG, -1)} y={0} height={H - 18} fill="currentColor" opacity={0.06} />
          <line x1={hist0} x2={hist0} y1={0} y2={H - 18} stroke="currentColor" strokeOpacity={0.25} />
          <text x={hist0} y={H - 6} fontSize={8.5} fill="currentColor" opacity={0.6}>
            time in band
          </text>
          {rows.map((b, row) => {
            const y = row * rowH + rowH / 2;
            const len = (b.minutes / maxMin) * histBar;
            const share = (100 * b.minutes) / Math.max(1e-9, totalMin);
            return (
              <g key={`hist:${b.key}`}>
                <title>{`${b.top}-${b.bottom} m, ${b.period}: ${b.minutes.toFixed(0)} min, ${share.toFixed(1)} % of the time summarized`}</title>
                <rect x={hist0} y={y - 4} width={Math.max(0.5, len)} height={8} fill={b.period === "day" ? DAY : NIGHT} fillOpacity={0.7} />
                <text x={hist0 + len + 4} y={y + 3} fontSize={8} fill="currentColor" opacity={0.55}>
                  {share < 1 ? "<1" : share.toFixed(0)}%
                </text>
              </g>
            );
          })}
          {Array.from({ length: xMax / 30 + 1 }, (_, k) => k * 30).flatMap((v) =>
            ([-1, 1] as const)
              .filter((s) => v > 0 || s > 0)
              .map((s) => (
                <g key={`${v}:${s}`}>
                  <line x1={x(v, s)} x2={x(v, s)} y1={0} y2={H - 18} stroke="currentColor" strokeOpacity={v === 0 ? 0 : v === 90 ? 0.25 : 0.1} />
                  <text x={x(v, s)} y={H - 6} textAnchor="middle" fontSize={8.5} fill="currentColor" opacity={0.6}>
                    {v === 0 ? "upright" : v === 90 ? `90 ${s < 0 ? "left" : "right"}` : v}
                  </text>
                </g>
              )),
          )}
          {rows.map((b, row) => {
            const y = row * rowH + rowH / 2;
            const band = `${b.top}-${b.bottom} m`;
            const showBand = row === 0 || rows[row - 1]!.top !== b.top;
            const color = b.period === "day" ? DAY : NIGHT;
            return (
              <g key={b.key} opacity={b.minutes < 10 ? 0.5 : 1}>
                {showBand && (
                  <text x={labelW - 8} y={y + 3} textAnchor="end" fontSize={9} fill="currentColor" opacity={0.7}>
                    {band}
                  </text>
                )}
                <text x={mid} y={y + 3} textAnchor="middle" fontSize={8} fill={color} opacity={0.85}>
                  <title>{`${band}, ${b.period}: within ${UPRIGHT_DEG} deg of upright ${(100 * b.upright).toFixed(0)} % of the time`}</title>
                  {(100 * b.upright).toFixed(0)}%
                </text>
                {(
                  [
                    [b.left, -1],
                    [b.right, 1],
                  ] as const
                ).map(([s, sign]) =>
                  s.share > 0 && Number.isFinite(s.median) ? (
                    <g key={sign}>
                      <title>{`${band}, ${b.period}, ${sign < 0 ? "left" : "right"} side down: ${(100 * s.share).toFixed(0)} % of the time, median ${s.median.toFixed(0)} deg (middle half ${s.p25.toFixed(0)} to ${s.p75.toFixed(0)}), ${b.minutes.toFixed(0)} min in the band`}</title>
                      <line
                        x1={x(s.p25, sign)}
                        x2={x(s.p75, sign)}
                        y1={y}
                        y2={y}
                        stroke={color}
                        strokeWidth={2.5}
                        strokeLinecap="round"
                        strokeOpacity={0.35 + 0.65 * Math.min(1, s.share * 2)}
                      />
                      <circle cx={x(s.median, sign)} cy={y} r={2.6} fill={color} fillOpacity={0.35 + 0.65 * Math.min(1, s.share * 2)} />
                      <text
                        x={x(Math.max(s.p75, s.median), sign) + sign * 5}
                        y={y + 3}
                        textAnchor={sign < 0 ? "end" : "start"}
                        fontSize={8}
                        fill="currentColor"
                        opacity={0.55}
                      >
                        {(100 * s.share).toFixed(0)}%
                      </text>
                    </g>
                  ) : null,
                )}
              </g>
            );
          })}
        </svg>
      )}
      <InfoNote open={info} doc="viewer.html#roll-by-depth">
        Per depth band, day and night: share upright (center), each side&apos;s median (dot), middle half (bar) and share of
        time; right, the time in each row.
      </InfoNote>
    </figure>
  );
}

const utcHm = (t: number) => new Date(t * 1000).toISOString().slice(11, 16);

/**
 * Temperature against depth on the descent or ascent nearest the cursor (within 6 h): the profile the thermocline
 * lines come from, its layers shaded, and the animal's depth at the cursor marked.
 */
function TemperatureProfile({ track, cursor, collectId }: { track: Track; cursor: number; collectId: string }) {
  const transits = useMemo(() => thermoclines(track), [track]);
  const tr = transits.length ? transitNear(track, timeOf(track, cursor)) : null;
  const fig = useRef<HTMLElement>(null);
  const [info, setInfo] = useState(false);
  const title = `Temperature profile, ${track.manifest.deployment_id}`;
  const text = () =>
    tr
      ? lines([
          ["chart", `Temperature against depth on the ${tr.dir === "down" ? "descent" : "ascent"} at ${utcHm(tr.tStart)} UTC, median per 2 m, smoothed over 6 m`],
          ...tr.layers.map((l, k): [string, string] => [
            `${k ? "lower" : "upper"} thermocline`,
            `${l.top.toFixed(0)} to ${l.bottom.toFixed(0)} m, steepest at ${l.peak.toFixed(0)} m (${l.grad.toFixed(2)} degC/m), ${l.tTop.toFixed(1)} to ${l.tBottom.toFixed(1)} degC`,
          ]),
          ["sensor lag", tr.lagM == null ? "no descent and ascent pair within 3 h" : `the descent reads ${tr.lagM} m deeper than the ascent`],
        ])
      : "No descent or ascent within 6 h of the cursor.";
  useCollectItem(collectId, title, text, fig);
  if (!transits.length) return null;
  const W = 420;
  const H = 260;
  const L = 44;
  const B = 22;
  const zMax = tr ? Math.ceil(tr.depth[tr.depth.length - 1]! / 50) * 50 : 100;
  const temps = tr ? Array.from(tr.temp) : [0, 1];
  const tLo = Math.floor(Math.min(...temps));
  const tHi = Math.ceil(Math.max(...temps));
  const x = (v: number) => L + ((v - tLo) / Math.max(1, tHi - tLo)) * (W - L - 8);
  const y = (z: number) => 6 + (z / zMax) * (H - B - 6);
  const zNow = track.depth[cursor]!;
  const zStep = niceStep(zMax, 5);
  const tStep = Math.max(1, niceStep(tHi - tLo, 5));
  return (
    <figure ref={fig} data-collect-item>
      <figcaption className="mb-1 flex flex-wrap items-center text-xs text-muted">
        <CollectButton id={collectId} title={title} kind="chart" />
        Temperature profile
        <InfoButton open={info} onToggle={() => setInfo(!info)} what="this chart" />
        <span className="ml-3">
          {tr
            ? `${tr.dir === "down" ? "Descent" : "Ascent"} at ${utcHm(tr.tStart)} UTC` +
              (tr.layers.length ? `; ${tr.layers.map((l, k) => `${k ? "lower" : "upper"} thermocline ${l.peak.toFixed(0)} m`).join(", ")}` : "; no thermocline")
            : "No descent or ascent within 6 h of the cursor"}
        </span>
      </figcaption>
      {tr && (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-md" role="img" aria-label={title}>
          {tr.layers.map((l, k) => (
            <g key={k}>
              <title>{`${k ? "Lower" : "Upper"} thermocline: ${l.top.toFixed(0)} to ${l.bottom.toFixed(0)} m, steepest at ${l.peak.toFixed(0)} m, ${l.grad.toFixed(2)} °C/m`}</title>
              <rect x={L} width={W - L - 8} y={y(l.top)} height={Math.max(1, y(l.bottom) - y(l.top))} fill="#cbd5e1" fillOpacity={0.12} />
              <line x1={L} x2={W - 8} y1={y(l.peak)} y2={y(l.peak)} stroke="#cbd5e1" strokeDasharray={k ? "1 3" : "5 3"} />
            </g>
          ))}
          {Array.from({ length: Math.floor(zMax / zStep) + 1 }, (_, j) => j * zStep).map((z) => (
            <text key={`z${z}`} x={L - 4} y={y(z) + 3} textAnchor="end" fontSize={9} fill="currentColor" opacity={0.6}>
              {z} m
            </text>
          ))}
          {Array.from({ length: Math.floor((tHi - tLo) / tStep) + 1 }, (_, j) => tLo + j * tStep).map((v) => (
            <text key={`t${v}`} x={x(v)} y={H - 6} textAnchor="middle" fontSize={9} fill="currentColor" opacity={0.6}>
              {v} °C
            </text>
          ))}
          <polyline
            points={Array.from(tr.depth, (z, j) => `${x(tr.temp[j]!).toFixed(1)},${y(z).toFixed(1)}`).join(" ")}
            fill="none"
            stroke="#f87171"
            strokeWidth={1.5}
          />
          {Number.isFinite(zNow) && zNow <= zMax && (
            <g>
              <title>{`The animal at the cursor: ${zNow.toFixed(0)} m`}</title>
              <line x1={L} x2={W - 8} y1={y(zNow)} y2={y(zNow)} stroke="#facc15" strokeOpacity={0.7} />
            </g>
          )}
        </svg>
      )}
      <InfoNote open={info} doc="viewer.html#thermoclines">
        The tag&apos;s own readings on one pass through the water column: median per 2 m, smoothed over 6 m. Shaded:
        where temperature falls at least 0.05 °C/m around a steepest point of 0.1 °C/m or more, with at least 1 °C
        between top and bottom. Yellow: the animal&apos;s depth at the cursor.
        {tr?.lagM != null && ` Sensor lag: this descent reads each temperature ${tr.lagM} m deeper than the ascent within 3 h of it.`}
      </InfoNote>
    </figure>
  );
}

/** Depth ticks for the section's square-root axis, up to its bottom. */
const SECTION_TICKS = [0, 10, 25, 50, 100, 200, 400, 800];

/**
 * The whole deployment's temperature section from the tag's own passes: each pass a column colored by the
 * temperatures it measured, only over the depths it sampled (gaps stay empty), the thermoclines marked per pass
 * (steepest point, with the band as a bar) and joined between full passes at most BRIDGE_S apart, the animal's
 * depth as a faint line, night shaded. A click moves the cursor. Depth is on a square-root scale so the upper
 * layer has room.
 */
function TemperatureSection({ track, cursor, onTime, collectId }: { track: Track; cursor: number; onTime: (t: number) => void; collectId: string }) {
  const transits = useMemo(() => thermoclines(track), [track]);
  const scale = useMemo(() => temperatureScale(track), [track]);
  const fig = useRef<HTMLElement>(null);
  const [info, setInfo] = useState(false);
  const title = `Temperature section, ${track.manifest.deployment_id}`;
  const full = useMemo(() => transits.filter((x) => !x.partial), [transits]);
  const text = () =>
    lines([
      ["chart", "Temperature against depth on every pass of the deployment, from the tag's own readings; thermoclines per pass"],
      ["passes", `${full.length} full (15 to 300 m), ${transits.length - full.length} partial (15 to ${DIP_M} m)`],
      ...transits.map((x): [string, string] => [
        `${new Date(x.tStart * 1000).toISOString().slice(0, 16)}Z ${x.dir}${x.partial ? " (partial)" : ""}`,
        x.layers.map((l, k) => `${k ? "lower" : "upper"} ${l.peak.toFixed(0)} m (${l.top.toFixed(0)} to ${l.bottom.toFixed(0)} m)`).join("; ") || "no layer",
      ]),
    ]);
  useCollectItem(collectId, title, text, fig);
  const geom = useMemo(() => {
    if (!transits.length || !scale) return null;
    const W = 900;
    const H = 280;
    const L = 46;
    const R = 8;
    const T = 6;
    const B = 22;
    const t0 = timeOf(track, 0);
    const t1 = timeOf(track, track.count - 1);
    let deepest = 0;
    for (const d of track.depth) if (d > deepest) deepest = d;
    const bottoms = transits.flatMap((x) => x.layers.map((l) => l.bottom));
    const zMax = Math.min(Math.ceil(deepest / 50) * 50, Math.max(200, Math.ceil((Math.max(0, ...bottoms) * 1.3) / 100) * 100));
    const x = (t: number) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R);
    const y = (z: number) => T + Math.sqrt(Math.max(0, Math.min(z, zMax)) / zMax) * (H - T - B);
    const minW = 25 * 60;
    const css = (c: [number, number, number]) => `rgb(${c.map((v) => Math.round(v * 255)).join(",")})`;
    const columns = transits.map((tr) => {
      const w = Math.max(tr.tEnd - tr.tStart, minW);
      const x0 = x(tr.t - w / 2);
      const x1 = x(tr.t + w / 2);
      const cells: { y0: number; y1: number; fill: string }[] = [];
      for (let j = 0; j < tr.depth.length; j++) {
        const z = tr.depth[j]!;
        if (!tr.sampled[j] || z > zMax) continue;
        cells.push({ y0: y(z - BIN_M / 2), y1: y(z + BIN_M / 2), fill: css(temperatureColor(tr.temp[j]!, scale.lo, scale.hi)) });
      }
      return { tr, x0, x1, cells };
    });
    const idx = strideIndices(track.count, 1500);
    const animal = idx.map((i) => `${x(timeOf(track, i)).toFixed(1)},${y(track.depth[i]!).toFixed(1)}`).join(" ");
    const night = lightSpans(track).map((l) => ({
      x0: x(l.t0),
      x1: x(l.t1),
      fill: l.light === "night" ? "rgba(129, 140, 248, 0.10)" : "rgba(129, 140, 248, 0.05)",
    }));
    const joins = ([0, 1] as const).flatMap((k) => {
      const pts = full.flatMap((tr) => (tr.layers[k] ? [{ t: tr.t, z: tr.layers[k].peak }] : []));
      return pts.slice(1).flatMap((b, n) => {
        const a = pts[n]!;
        return b.t - a.t <= BRIDGE_S && a.z <= zMax && b.z <= zMax ? [{ k, x1: x(a.t), y1: y(a.z), x2: x(b.t), y2: y(b.z) }] : [];
      });
    });
    const allDays: { x: number; label: string }[] = [];
    for (let d = Math.ceil(t0 / 86400) * 86400; d <= t1; d += 86400) allDays.push({ x: x(d), label: new Date(d * 1000).toISOString().slice(5, 10) });
    const step = Math.max(1, Math.ceil(allDays.length / 10));
    return { W, H, L, R, T, B, zMax, x, y, columns, animal, night, joins, days: allDays.filter((_, n) => n % step === 0), t0, t1 };
  }, [track, transits, full, scale]);
  if (!geom) return null;
  const { W, H, L, R, T, B, zMax, x, y, columns, animal, night, joins, days, t0, t1 } = geom;
  const xNow = x(timeOf(track, cursor));
  return (
    <figure ref={fig} data-collect-item>
      <figcaption className="mb-1 flex flex-wrap items-center text-xs text-muted">
        <CollectButton id={collectId} title={title} kind="chart" />
        Temperature section
        <InfoButton open={info} onToggle={() => setInfo(!info)} what="this chart" />
        <span className="ml-3">
          {full.length} full passes, {transits.length - full.length} partial; circles mark the upper thermocline, squares the
          lower, bars the layer band
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full cursor-pointer"
        role="img"
        aria-label={title}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const f = ((e.clientX - r.left) / r.width) * W;
          onTime(t0 + ((f - L) / (W - L - R)) * (t1 - t0));
        }}
      >
        {night.map((n, k) => (
          <rect key={`n${k}`} x={n.x0} width={Math.max(0, n.x1 - n.x0)} y={T} height={H - T - B} fill={n.fill} />
        ))}
        {SECTION_TICKS.filter((z) => z <= zMax).map((z) => (
          <g key={`z${z}`}>
            <line x1={L} x2={W - R} y1={y(z)} y2={y(z)} stroke="currentColor" strokeOpacity={0.08} />
            <text x={L - 4} y={y(z) + 3} textAnchor="end" fontSize={9} fill="currentColor" opacity={0.6}>
              {z} m
            </text>
          </g>
        ))}
        {days.map((d) => (
          <text key={d.label} x={d.x} y={H - 6} textAnchor="middle" fontSize={9} fill="currentColor" opacity={0.6}>
            {d.label}
          </text>
        ))}
        {columns.map(({ tr, x0, x1, cells }) => (
          <g key={tr.i0} opacity={tr.partial ? 0.6 : 1}>
            <title>
              {`${tr.partial ? "Partial pass" : tr.dir === "down" ? "Descent" : "Ascent"} at ${utcHm(tr.tStart)} UTC` +
                (tr.layers.length ? `: ${tr.layers.map((l, k) => `${k ? "lower" : "upper"} thermocline ${l.peak.toFixed(0)} m`).join(", ")}` : "")}
            </title>
            {cells.map((c, k) => (
              <rect key={k} x={x0} width={Math.max(1, x1 - x0)} y={c.y0} height={Math.max(0.5, c.y1 - c.y0)} fill={c.fill} />
            ))}
          </g>
        ))}
        <polyline points={animal} fill="none" stroke="currentColor" strokeOpacity={0.35} strokeWidth={0.7} />
        {joins.map((j, n) => (
          <line key={`j${n}`} x1={j.x1} y1={j.y1} x2={j.x2} y2={j.y2} stroke="currentColor" strokeOpacity={0.6} strokeDasharray={j.k ? "1 3" : "4 3"} />
        ))}
        {columns.flatMap(({ tr }) =>
          tr.layers.map((l, k) =>
            l.peak > zMax ? null : (
              <g key={`m${tr.i0}:${k}`} opacity={tr.partial ? 0.55 : 1}>
                <line x1={x(tr.t)} x2={x(tr.t)} y1={y(l.top)} y2={y(l.bottom)} stroke="currentColor" strokeWidth={1.2} strokeOpacity={0.6} />
                {k ? (
                  <rect x={x(tr.t) - 3} y={y(l.peak) - 3} width={6} height={6} fill="#0b1220" stroke="currentColor" strokeWidth={1} />
                ) : (
                  <circle cx={x(tr.t)} cy={y(l.peak)} r={3} fill={tr.partial ? "none" : "#0b1220"} stroke="currentColor" strokeWidth={1} />
                )}
              </g>
            ),
          ),
        )}
        <line x1={xNow} x2={xNow} y1={T} y2={H - B} stroke="#facc15" strokeWidth={1.2} />
      </svg>
      <InfoNote open={info} doc="viewer.html#thermoclines">
        Each column is one pass of the animal through the water: full passes from 15 to 300 m (usually the dawn descent and
        the dusk ascent) and, drawn fainter, partial ones from 15 to {DIP_M} m and back, which sample only the top of the
        upper layer. Columns cover only the depths the pass sampled, colored on this track&apos;s temperature scale. Dashed
        lines join full passes at most 12 h apart; between passes nothing is measured. Gray line: the animal&apos;s depth.
      </InfoNote>
    </figure>
  );
}

/** The (i) button for a chart's method note; the note itself is drawn by InfoNote, under the chart. */
function InfoButton({ open, onToggle, what }: { open: boolean; onToggle: () => void; what: string }) {
  return (
    <button
      type="button"
      aria-label={open ? `Hide how ${what} is made` : `How ${what} is made`}
      aria-expanded={open}
      title={open ? undefined : "How this chart is made"}
      onClick={onToggle}
      className="ml-1.5 h-4 w-4 shrink-0 rounded-full border border-line font-serif text-[10px] leading-none text-muted italic hover:text-ink"
    >
      i
    </button>
  );
}

function InfoNote({ open, doc, children }: { open: boolean; doc?: string; children: ReactNode }) {
  return open ? (
    <p className="mt-1 max-w-3xl border-l-2 border-line pl-2 text-xs text-muted">
      {children}
      {doc && (
        <>
          {" "}
          <GuideLink to={doc}>More in the guide</GuideLink>
        </>
      )}
    </p>
  ) : null;
}

/** One chart with its caption, Collect button and click-to-scrub (also used by the compare page). */
export function Chart({
  series,
  onTime,
  collectId,
  text,
  deploymentId,
}: {
  series: ChartSeries;
  deploymentId: string;
  onTime: (t: number) => void;
  collectId: string;
  text: () => string;
}) {
  const plot = useRef<HTMLDivElement>(null);
  const fig = useRef<HTMLElement>(null);
  const [info, setInfo] = useState(false);
  const itemTitle = `${series.title}, ${deploymentId}`;
  useCollectItem(collectId, itemTitle, text, fig);
  useEffect(() => {
    const el = plot.current;
    if (!el) return;
    const opts = {
      xs: series.xs,
      lines: series.lines,
      unit: series.unit,
      timeZone: ZONE,
      areas: series.areas,
      spans: series.spans,
      yTicks: series.yTicks,
      minPad: series.minPad,
      zero: series.zero,
      floor: series.floor,
      glyphs: series.glyphs,
    };
    let rendered = renderLines(el, opts);
    const ro = new ResizeObserver(() => {
      rendered = renderLines(el, opts);
    });
    ro.observe(el);
    // A press moves the cursor to the time under the pointer, and dragging scrubs: the cursor, and the 3D view as
    // the page's chart-click choice says, follow the pointer.
    let held: number | null = null;
    const pickAt = (clientX: number) => onTime(rendered.timeAt(clientX));
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      held = e.pointerId;
      try {
        el.setPointerCapture(e.pointerId); // keeps the drag when the pointer leaves the chart
      } catch {
        // not a live pointer (a synthetic event): scrub without capture
      }
      e.preventDefault(); // no text selection while dragging
      pickAt(e.clientX);
    };
    const move = (e: PointerEvent) => {
      if (held === e.pointerId) pickAt(e.clientX); // the browser sends pointer moves at most once a frame
    };
    const up = (e: PointerEvent) => {
      if (held === e.pointerId) held = null;
    };
    el.style.touchAction = "pan-y"; // a sideways drag on a touch screen scrubs; an up or down one still scrolls
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    return () => {
      ro.disconnect();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
  }, [series, onTime]);
  return (
    <figure ref={fig} data-collect-item>
      <figcaption className="mb-1 flex flex-wrap items-center text-xs text-muted">
        <CollectButton id={collectId} title={itemTitle} kind="chart" />
        {series.title}
        {series.caption && <InfoButton open={info} onToggle={() => setInfo(!info)} what="this chart" />}
        <span className="ml-3">
          {series.lines.filter((l) => l.label && !l.hidden).map((l) => (
            <span key={l.label} className="mr-3">
              <i className="mr-1 inline-block h-0.5 w-3 align-middle" style={{ background: l.color }} />
              {l.label}
            </span>
          ))}
        </span>
      </figcaption>
      <div ref={plot} className="plot">
        <svg />
        <div className="plot-labels" />
      </div>
      {series.summary && <p className="mt-0.5 text-xs text-muted">{series.summary}</p>}
      {series.caption && (
        <InfoNote open={info} doc={series.doc}>
          {series.caption}
        </InfoNote>
      )}
    </figure>
  );
}

/**
 * Linked charts and the time track; clicking or dragging across a chart, or dragging the track, moves the shared
 * cursor and reports the picked sample through `onPick`, which the page uses to move the 3D view with it.
 */
export default function Charts({
  track,
  dem,
  cursor,
  onCursor,
  onPick,
  collectKey,
}: {
  track: Track;
  dem: Dem | null;
  cursor: number;
  onCursor: (index: number) => void;
  onPick?: (index: number) => void;
  collectKey: string;
}) {
  const series = useMemo(() => chartSeries(track, dem), [track, dem]);
  const slot = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const onTime = useMemo(
    () => (t: number) => {
      const i = indexAt(track, t);
      onCursor(i);
      onPick?.(i);
    },
    [track, onCursor, onPick],
  );

  // The time track dresses a plain range input (timeTrack replaces it in the DOM), so it is built here, not by React.
  useEffect(() => {
    const host = slot.current;
    if (!host) return;
    host.replaceChildren();
    const range = document.createElement("input");
    range.type = "range";
    range.min = "0";
    range.max = String(track.count - 1);
    range.step = "1";
    range.value = "0";
    range.setAttribute("aria-label", "Time along the track");
    host.append(range);
    timeTrack(range, (v) => timeOf(track, Math.round(v)), { timeZone: ZONE });
    const onInput = () => {
      const i = Number(range.value);
      onCursor(i);
      onPick?.(i);
    };
    range.addEventListener("input", onInput);
    input.current = range;
    return () => range.removeEventListener("input", onInput);
  }, [track, onCursor, onPick]);

  useEffect(() => {
    if (input.current && input.current.value !== String(cursor)) input.current.value = String(cursor);
    markAsOf(timeOf(track, cursor));
  }, [track, cursor]);

  return (
    <div className="space-y-3">
      <div ref={slot} />
      {series.map((s) => (
        <Fragment key={s.id}>
          <Chart
            series={s}
            onTime={onTime}
            collectId={`${collectKey}:chart-${s.id}`}
            deploymentId={track.manifest.deployment_id}
            text={() => chartText(s, track, cursor)}
          />
          {s.id === "posture" && <PostureByDepth track={track} collectId={`${collectKey}:chart-posture-depth`} />}
          {s.id === "temperature" && <TemperatureProfile track={track} cursor={cursor} collectId={`${collectKey}:chart-temperature-profile`} />}
          {s.id === "temperature" && <TemperatureSection track={track} cursor={cursor} onTime={onTime} collectId={`${collectKey}:chart-temperature-section`} />}
        </Fragment>
      ))}
    </div>
  );
}
