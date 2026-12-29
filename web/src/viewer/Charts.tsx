import { Fragment, useEffect, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { markAsOf, niceStep, renderLines, type Area, type Glyph, type Line, type Span } from "@lhzn-io/timecharts/chart";
import { timeTrack } from "@lhzn-io/timecharts/time-axis";
import "@lhzn-io/timecharts/tokens.css";
import "@lhzn-io/timecharts/charts.css";
import "./charts-local.css";
import { CollectButton, useCollectItem } from "../collect/collect";
import { logVisit } from "../lib/visits";
import { GuideLink } from "../components/GuideLink";
import { lines } from "../collect/prompt";
import { chartText } from "../collect/texts";
import { currentRampColor, donorName, modelPhrase } from "./current";
import { timeArrows } from "./currentArrows";
import { elevationAt, type Dem } from "./dem";
import { postureByDepth, quantile, UPRIGHT_DEG, wrap180, type SideStats } from "./posture";
import { analyzeRoll, PITCH_LIMIT_DEG, STEP_AMBIGUOUS_DEG } from "./roll";
import { LIGHT_SHADE, lightSpans, moonlitShade, moonlitSpans, stepExtremes } from "./strip";
import { temperatureColor, temperatureScale } from "./temperature";
import { BIN_M, BRIDGE_S, DIP_M, THERMO_COLORS, layerDepths, layerSources, layerVerdict, strengthOf, thermoclines, type Transit } from "./thermocline";
import { indexAt, strideIndices, timeOf, type Track } from "./track";
import {
  fromLength,
  gradientText,
  lengthText,
  speedIsSI,
  speedText,
  toLength,
  toSpeed,
  toTemp,
  toVertical,
  unitLabels,
  useUnits,
  verticalDigits,
  type Units,
} from "../lib/units";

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
  /** Where the axis is drawn in another space (the depth chart's square root): a drawn value back to the quantity. */
  unroot?: (y: number) => number;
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
const LIGHT_COLOR = "#eab308";
const LIGHT_LOW_COLOR = "#a16207";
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

function currentSeries(track: Track, idx: number[], xs: number[], u: Units): ChartSeries | null {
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
  // Values drawn in the chosen speed unit (`ms` reads a drawn value; `si` an m/s one).
  const ms = (v: number) => `${v.toFixed(2)} ${unitLabels(u).speed}`;
  const si = (v: number) => speedText(v, 2, u);
  // Where the water flows, hour by hour, in the standard currents colors (the chart thins them to fit its width):
  // the table whose weak end contrasts with the page, the dark twin on a light page and the light table on a dark one.
  const table = pageIsLight() ? "dark" : "light";
  const hex = (rgb: [number, number, number]) => `#${rgb.map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("")}`;
  const glyphs: Glyph[] = timeArrows(track).map((a) => ({
    x: timeOf(track, a.i),
    deg: a.toward,
    color: hex(currentRampColor(a.speed, table)),
    title: `${si(a.speed)} toward ${a.toward.toFixed(0)} deg (hourly mean)`,
  }));
  return {
    id: "current",
    title: `Ocean current at the animal (${unitLabels(u).speed})`,
    unit: unitLabels(u).speed,
    xs,
    lines: [
      { ys: at(c.speed).map((v) => toSpeed(v, u)), color: CURRENT_SPEED, label: "Speed", fmt: ms },
      { ys: at(c.east).map((v) => toSpeed(v, u)), color: CURRENT_EAST, label: "Eastward", width: 1, fmt: ms },
      { ys: at(c.north).map((v) => toSpeed(v, u)), color: CURRENT_NORTH, label: "Northward", width: 1, fmt: ms },
    ],
    spans,
    glyphs,
    zero: true,
    minPad: toSpeed(0.02, u),
    summary: speeds.length
      ? `${model}: median ${si(quantile(speeds, 0.5))}, 95th percentile ${si(quantile(speeds, 0.95))}`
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

/** Depth rules on the depth chart's square-root axis, up to the deepest line: in meters, and in feet. */
const DEPTH_TICKS = [0, 25, 100, 250, 500, 1000, 2000, 3000, 4000, 5000];
const DEPTH_TICKS_FT = [0, 100, 250, 500, 1000, 2500, 5000, 10000, 15000];

/** A pass's word on layer k: "strong, 0.75 °C/m", or "none; steepest 0.05 °C/m at 101 m". */
function verdictText(tr: Transit, k: 0 | 1, u?: Units): string {
  const v = layerVerdict(tr, k);
  if (!v) return "";
  if (v.layer) return `${v.strength}, ${gradientText(v.layer.grad, 2, u)}`;
  return v.steepest ? `none; steepest ${gradientText(v.steepest.grad, 2, u)} at ${lengthText(v.steepest.z, 0, u)}` : "none";
}

/** A pass's layers in words: "upper thermocline 21 m (strong), no lower thermocline (steepest 0.05 °C/m at 101 m)". A
 * partial pass speaks for its upper layer only. */
function passLayersText(tr: Transit): string {
  return ([0, 1] as const)
    .filter((k) => !(tr.partial && k))
    .flatMap((k) => {
      const v = layerVerdict(tr, k);
      const name = k ? "lower" : "upper";
      if (!v) return [];
      if (v.layer) return [`${name} thermocline ${lengthText(v.layer.peak)} (${v.strength})`];
      return [`no ${name} thermocline` + (v.steepest ? ` (steepest ${gradientText(v.steepest.grad)} at ${lengthText(v.steepest.z)})` : "")];
    })
    .join(", ");
}

/** The series the charts draw, from the same arrays the map and 3D view use (and the Collect prompt reads). */
function chartSeries(track: Track, dem: Dem | null, win: [number, number] | null, u: Units): ChartSeries[] {
  // The drawn points spread over the window, so a narrower window draws finer (every sample under CHART_POINTS).
  const i0 = win ? indexAt(track, win[0]) : 0;
  const i1 = win ? indexAt(track, win[1]) : track.count - 1;
  const idx = strideIndices(i1 - i0 + 1, CHART_POINTS).map((i) => i + i0);
  const xs = idx.map((i) => timeOf(track, i));
  const pick = (a: Float32Array) => idx.map((i) => a[i]!);
  const len = (m: number) => toLength(m, u);
  const lu = unitLabels(u).length;
  const seafloor = dem ? idx.map((i) => len(elevationAt(dem, track.lat[i]!, track.lon[i]!))) : null;
  // Depth on a square-root axis, so the upper 100 m (the thermoclines) has room above a seafloor kilometers down:
  // each line draws the signed square root of its height (negative below the surface).
  const root = (v: number) => Math.sign(v) * Math.sqrt(Math.abs(v));
  const unroot = (y: number) => Math.sign(y) * y * y;
  const depthFmt = (y: number) => `${(-unroot(y)).toFixed(0)} ${lu}`;
  const depthLines: Line[] = [{ ys: pick(track.depth).map((d) => root(-len(d))), color: "#fbbf24", label: "Animal", fmt: depthFmt }];
  if (seafloor) depthLines.push({ ys: seafloor.map(root), color: "#94a3b8", label: "Seafloor (DEM)", dash: "3 2", fmt: depthFmt });
  for (const k of [0, 1] as const)
    if (thermoclines(track).some((tr) => tr.layers[k]))
      depthLines.push({
        ys: pick(layerDepths(track, k)).map((d) => root(-len(d))),
        color: THERMO_COLORS[k],
        width: 1.5,
        label: k ? "Lower thermocline" : "Upper thermocline",
        dash: k ? "2 2" : "5 3",
        fmt: depthFmt,
      });
  let deepest = 0;
  for (const l of depthLines) for (const y of l.ys) if (Number.isFinite(y) && -unroot(y) > deepest) deepest = -unroot(y);
  const depthTicks = {
    at: (speedIsSI(u) ? DEPTH_TICKS : DEPTH_TICKS_FT).filter((z) => z <= deepest).map((z) => -Math.sqrt(z)),
    label: (y: number) => `${Math.round(-unroot(y))} ${lu}`,
  };
  // Each layer's strength, or "none" from a pass that found no such layer, in the tooltip box: the rows hold the index
  // of the pass that speaks for the time (see layerSources). Lower first: the box lists them in reverse.
  const passes = thermoclines(track).filter((tr) => !tr.partial);
  for (const k of [1, 0] as const)
    if (passes.length)
      depthLines.push({
        ys: pick(layerSources(track, k)).map((j) => (Number.isFinite(j) && layerVerdict(passes[j]!, k) ? j : NaN)),
        color: THERMO_COLORS[k],
        label: k ? "Lower layer" : "Upper layer",
        hidden: true,
        fmt: (j) => verdictText(passes[j]!, k, u),
      });
  // Dynamic body acceleration, each on its own chart: ODBA (sum of the absolute axes) is never below VeDBA (vector
  // length) for the same motion, up to root 3 times it, so on one axis ODBA covered VeDBA.
  const unit = track.units.vedba || "m/s^2";
  const odba: ChartSeries[] = track.odba
    ? [{ id: "odba", title: `ODBA (${track.units.odba || unit})`, unit: "", xs, lines: [{ ys: pick(track.odba), color: "#a78bfa", label: "ODBA" }] }]
    : [];
  const light = lightSeries(track, idx, i1 + 1, xs);
  const current = currentSeries(track, idx, xs, u);
  const vertical = verticalCurrentSeries(track, idx, xs, u);
  // Nautical twilight and night behind every chart, as on the studio timeline but fainter (the charts are read for
  // their lines); a chart's own spans draw over them.
  const sky: Span[] = lightSpans(track).map((l) => ({
    x0: l.t0,
    x1: l.t1,
    fill: l.light === "night" ? "rgba(129, 140, 248, 0.08)" : "rgba(129, 140, 248, 0.035)",
    title: LIGHT_SHADE[l.light].title,
  }));
  for (const m of moonlitSpans(track)) sky.push({ x0: m.t0, x1: m.t1, ...moonlitShade(m.lit, true) });
  const all: ChartSeries[] = [
    { id: "depth", title: `Depth (${lu}, below the surface; square-root axis)`, unit: lu, xs, lines: depthLines, yTicks: depthTicks, unroot },
    ...(track.temperature
      ? [
          {
            id: "temperature",
            title: `Water temperature (${unitLabels(u).temp})`,
            unit: unitLabels(u).temp,
            xs,
            lines: [{ ys: pick(track.temperature).map((c) => toTemp(c, u)), color: "#f87171", label: "Temperature", fmt: (v: number) => `${v.toFixed(1)} ${unitLabels(u).temp}` }],
            caption:
              "From the tag's external sensor, at the animal's depth; logged once a second or less often and interpolated between readings.",
          },
        ]
      : []),
    ...(light ? [light] : []),
    { id: "vedba", title: `VeDBA (${unit})`, unit: "", xs, lines: [{ ys: pick(track.vedba), color: "#3b9cff", label: "VeDBA" }] },
    ...odba,
    { id: "pitch", title: "Pitch (degrees)", unit: "deg", xs, lines: [{ ys: pick(track.pitch), color: "#34d399", label: "Pitch" }] },
    postureSeries(track, idx, xs),
    rollSeries(track, idx, xs),
    ...(current ? [current] : []),
    ...(vertical ? [vertical] : []),
  ];
  // Spans cut to the drawn window.
  const a = xs[0] ?? 0;
  const b = xs[xs.length - 1] ?? 0;
  const cut = (sp: Span[]) => sp.flatMap((x) => (x.x1 < a || x.x0 > b ? [] : [{ ...x, x0: Math.max(a, x.x0), x1: Math.min(b, x.x1) }]));
  return all.map((s) => ({ ...s, spans: cut([...sky, ...(s.spans ?? [])]) }));
}

/**
 * The tag's light readings. The other charts draw evenly spaced samples; here each drawn step gives its highest and
 * lowest reading, because a flash lasts a second or two and would fall between samples on a track of days.
 */
function lightSeries(track: Track, idx: number[], end: number, xs: number[]): ChartSeries | null {
  if (!track.light) return null;
  const { lo, hi } = stepExtremes(track.light, idx, end);
  const fmt = (v: number) => v.toFixed(0);
  const every = idx.length === end - idx[0]!;
  return {
    id: "light",
    title: "Light level (tag units, relative)",
    unit: "",
    xs,
    lines: every
      ? [{ ys: hi, color: LIGHT_COLOR, label: "Light", fmt }]
      : [
          { ys: lo, color: LIGHT_LOW_COLOR, label: "Lowest in the step", fmt },
          { ys: hi, color: LIGHT_COLOR, label: "Highest in the step", fmt },
        ],
    caption:
      "Light as the number the tag logged, not converted to lux and not interpolated. Levels from different tag " +
      "models cannot be compared. Rises at night can be bioluminescence, moonlight or a light on the camera.",
    doc: "viewer.html#light-level",
  };
}

/**
 * The model's vertical current at the animal, in cm/s on its own chart: on the current chart's m/s scale it would sit
 * on the zero line. Shown, not applied to the track (the depth is measured). Gaps where the model had no value.
 */
function verticalCurrentSeries(track: Track, idx: number[], xs: number[], u: Units): ChartSeries | null {
  const up = track.current?.up;
  if (!up || !up.some(Number.isFinite)) return null;
  const m = track.current!.model;
  const model = donorName(m);
  const computed = m.wSource === "continuity";
  const vu = unitLabels(u).vertical;
  const cms = (v: number) => `${v.toFixed(verticalDigits(u))} ${vu}`;
  const mags = Array.from(up, (v) => Math.abs(toVertical(v, u))).filter(Number.isFinite).sort((a, b) => a - b);
  return {
    id: "current_up",
    title: `Vertical ocean current at the animal (${vu}, up positive)`,
    unit: vu,
    xs,
    lines: [{ ys: idx.map((i) => toVertical(up[i]!, u)), color: CURRENT_UP, label: "Upward", fmt: cms }],
    zero: true,
    minPad: toVertical(0.0005, u),
    summary: `${model}: median size ${cms(quantile(mags, 0.5))}, 95th percentile ${cms(quantile(mags, 0.95))}`,
    caption:
      (computed
        ? `Computed from the ${modelPhrase(m)}'s horizontal current by continuity (the model gives no vertical velocity), at the animal's depth, up positive. `
        : `The ${modelPhrase(m)}'s vertical velocity at the animal's depth, up positive; a model, not a measurement. `) +
      `Not applied to the track: the depth is measured. For scale, 1 cm/s is ${speedIsSI(u) ? "36 m" : "118 ft"} an hour.`,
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
function PostureByDepth({ track, collectId, linkTo }: { track: Track; collectId: string; linkTo?: (anchor: string) => string }) {
  useUnits();
  // A depth band's label in the chosen unit; the bands stay those of the data (meters).
  const band = (b: { top: number; bottom: number }) => (speedIsSI() ? `${b.top}-${b.bottom} m` : `${toLength(b.top).toFixed(0)}-${lengthText(b.bottom)}`);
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
        return [`${band(b)} ${b.period}`, `${s(b.left, "left side down")}; ${s(b.right, "right side down")}; ${b.minutes.toFixed(0)} min`] as [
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
    <figure ref={fig} data-collect-item id="chart-posture-depth" className="scroll-mt-4">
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
        <LinkButton anchor="chart-posture-depth" linkTo={linkTo} what="the roll by depth chart" />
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
                <title>{`${band(b)}, ${b.period}: ${b.minutes.toFixed(0)} min, ${share.toFixed(1)} % of the time summarized`}</title>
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
            const bandText = band(b);
            const showBand = row === 0 || rows[row - 1]!.top !== b.top;
            const color = b.period === "day" ? DAY : NIGHT;
            return (
              <g key={b.key} opacity={b.minutes < 10 ? 0.5 : 1}>
                {showBand && (
                  <text x={labelW - 8} y={y + 3} textAnchor="end" fontSize={9} fill="currentColor" opacity={0.7}>
                    {bandText}
                  </text>
                )}
                <text x={mid} y={y + 3} textAnchor="middle" fontSize={8} fill={color} opacity={0.85}>
                  <title>{`${bandText}, ${b.period}: within ${UPRIGHT_DEG} deg of upright ${(100 * b.upright).toFixed(0)} % of the time`}</title>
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
                      <title>{`${bandText}, ${b.period}, ${sign < 0 ? "left" : "right"} side down: ${(100 * s.share).toFixed(0)} % of the time, median ${s.median.toFixed(0)} deg (middle half ${s.p25.toFixed(0)} to ${s.p75.toFixed(0)}), ${b.minutes.toFixed(0)} min in the band`}</title>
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
 * One pass's temperature against depth, opened over the section chart from its column: the profile the thermocline
 * marks come from, its layers shaded, and the animal's depth at the cursor marked.
 */
function PassProfile({ tr, track, cursor, onClose }: { tr: Transit; track: Track; cursor: number; onClose: () => void }) {
  const units = unitLabels(useUnits());
  const W = 320;
  const H = 220;
  const L = 40;
  const B = 22;
  // Drawn in the chosen units: depths (z) and temperatures converted here, the layers where they are drawn.
  const depths = Array.from(tr.depth, (z) => toLength(z));
  const zMax = Math.ceil(depths[depths.length - 1]! / 50) * 50;
  const temps = Array.from(tr.temp, (c) => toTemp(c));
  const tLo = Math.floor(Math.min(...temps));
  const tHi = Math.ceil(Math.max(...temps));
  const x = (v: number) => L + ((v - tLo) / Math.max(1, tHi - tLo)) * (W - L - 8);
  const y = (z: number) => 6 + (z / zMax) * (H - B - 6);
  const zNow = toLength(track.depth[cursor]!);
  const zStep = niceStep(zMax, 5);
  const tStep = Math.max(1, niceStep(tHi - tLo, 5));
  const kind = tr.partial ? "Partial pass" : tr.dir === "down" ? "Descent" : "Ascent";
  const when = new Date(tr.tStart * 1000).toISOString().slice(0, 16).replace("T", " ");
  return (
    <div
      role="dialog"
      aria-label={`Temperature profile, ${kind.toLowerCase()} at ${when} UTC`}
      className="rounded border p-2 text-xs shadow-lg"
      style={{ background: "rgba(11, 18, 32, 0.96)", borderColor: "rgba(148, 163, 184, 0.35)" }}
    >
      <div className="mb-1 flex items-start gap-2">
        <span className="flex-1">
          {kind} at {when} UTC: {passLayersText(tr)}
        </span>
        <button type="button" onClick={onClose} aria-label="Close the profile" className="px-1 text-muted hover:text-white">
          ×
        </button>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Temperature against depth, ${kind.toLowerCase()} at ${when} UTC`}>
        {tr.layers.map((l, k) => (
          <g key={k}>
            <title>{`${k ? "Lower" : "Upper"} thermocline: ${toLength(l.top).toFixed(0)} to ${lengthText(l.bottom)}, steepest at ${lengthText(l.peak)}, ${gradientText(l.grad)} (${strengthOf(l.grad)})`}</title>
            <rect x={L} width={W - L - 8} y={y(toLength(l.top))} height={Math.max(1, y(toLength(l.bottom)) - y(toLength(l.top)))} fill={THERMO_COLORS[k]} fillOpacity={0.12} />
            <line x1={L} x2={W - 8} y1={y(toLength(l.peak))} y2={y(toLength(l.peak))} stroke={THERMO_COLORS[k]} strokeDasharray={k ? "1 3" : "5 3"} />
          </g>
        ))}
        {Array.from({ length: Math.floor(zMax / zStep) + 1 }, (_, j) => j * zStep).map((z) => (
          <text key={`z${z}`} x={L - 4} y={y(z) + 3} textAnchor="end" fontSize={9} fill="currentColor" opacity={0.6}>
            {z} {units.length}
          </text>
        ))}
        {Array.from({ length: Math.floor((tHi - tLo) / tStep) + 1 }, (_, j) => tLo + j * tStep).map((v) => (
          <text key={`t${v}`} x={x(v)} y={H - 6} textAnchor="middle" fontSize={9} fill="currentColor" opacity={0.6}>
            {v} {units.temp}
          </text>
        ))}
        <polyline
          points={depths.map((z, j) => `${x(temps[j]!).toFixed(1)},${y(z).toFixed(1)}`).join(" ")}
          fill="none"
          stroke="#f87171"
          strokeWidth={1.5}
        />
        {Number.isFinite(zNow) && zNow <= zMax && (
          <g>
            <title>{`The animal at the cursor: ${zNow.toFixed(0)} ${units.length}`}</title>
            <line x1={L} x2={W - 8} y1={y(zNow)} y2={y(zNow)} stroke="#facc15" strokeOpacity={0.7} />
          </g>
        )}
      </svg>
      <p className="mt-1 text-muted">
        Shaded: the thermocline layers. Yellow: the animal at the cursor.
        {tr.lagM != null && ` Sensor lag ${lengthText(tr.lagM)}.`} <GuideLink to="viewer.html#thermoclines" />
      </p>
    </div>
  );
}

/** Depth ticks for the section's square-root axis, up to its bottom: in meters, and in feet. */
const SECTION_TICKS = [0, 10, 25, 50, 100, 200, 400, 800];
const SECTION_TICKS_FT = [0, 25, 50, 100, 250, 500, 1000, 2500];

/**
 * The whole deployment's temperature section from the tag's own passes: each pass a column colored by the
 * temperatures it measured, only over the depths it sampled (gaps stay empty), the thermoclines marked per pass
 * (steepest point, with the band as a bar) and joined between full passes at most BRIDGE_S apart, the animal's
 * depth as a faint line, night shaded. A click moves the cursor. Depth is on a square-root scale so the upper
 * layer has room.
 */
/** Depth rules for the temperature section, in the display unit (meters or feet), to `zMax` (m). */
function sectionTicks(zMax: number): { z: number; label: number }[] {
  return (speedIsSI() ? SECTION_TICKS.map((z) => ({ z, label: z })) : SECTION_TICKS_FT.map((d) => ({ z: fromLength(d), label: d }))).filter((t) => t.z <= zMax);
}

type SectionGeom = {
  W: number;
  H: number;
  zMax: number;
  x: (t: number) => number;
  y: (z: number) => number;
  columns: { tr: Transit; x0: number; x1: number; cells: { y0: number; y1: number; fill: string }[] }[];
  animal: string;
  night: { x0: number; x1: number; fill: string }[];
  joins: { k: 0 | 1; x1: number; y1: number; x2: number; y2: number }[];
  rules: { x: number; label: string }[];
};

/** The temperature section's marks, in screen pixels. */
function SectionDrawing({ geom, clip, xNow }: { geom: SectionGeom; clip: string; xNow: number }) {
  const { W, H, zMax, x, y, columns, animal, night, joins, rules } = geom;
  const depthTicks = sectionTicks(zMax);
  return (
    <>
      <defs>
        <clipPath id={clip}>
          <rect x={0} y={0} width={W} height={H} />
        </clipPath>
      </defs>
      {night.map((n, k) => (
        <rect key={`n${k}`} x={n.x0} width={Math.max(0, n.x1 - n.x0)} y={0} height={H} fill={n.fill} />
      ))}
      {rules.map((r) => (
        <line key={`r${r.label}`} x1={r.x} x2={r.x} y1={0} y2={H} stroke="var(--chart-rule)" />
      ))}
      {depthTicks.map(({ z, label }) => (
        <line key={`z${label}`} x1={0} x2={W} y1={y(z)} y2={y(z)} stroke="var(--chart-grid)" strokeDasharray="2 4" />
      ))}
      {columns.map(({ tr, x0, x1, cells }) => (
        <g key={tr.i0} opacity={tr.partial ? 0.6 : 1} clipPath={`url(#${clip})`}>
          <title>
            {`${tr.partial ? "Partial pass" : tr.dir === "down" ? "Descent" : "Ascent"} at ${utcHm(tr.tStart)} UTC` +
              `: ${passLayersText(tr)}`}
          </title>
          {cells.map((c, k) => (
            <rect key={k} x={x0} width={Math.max(1, x1 - x0)} y={c.y0} height={Math.max(0.5, c.y1 - c.y0)} fill={c.fill} />
          ))}
        </g>
      ))}
      <polyline points={animal} fill="none" stroke="currentColor" strokeOpacity={0.35} strokeWidth={0.7} clipPath={`url(#${clip})`} />
      {joins.map((j, n) => (
        <line key={`j${n}`} clipPath={`url(#${clip})`} x1={j.x1} y1={j.y1} x2={j.x2} y2={j.y2} stroke={THERMO_COLORS[j.k]} strokeOpacity={0.8} strokeDasharray={j.k ? "1 3" : "4 3"} />
      ))}
      {columns.flatMap(({ tr }) =>
        tr.layers.map((l, k) =>
          l.peak > zMax ? null : (
            <g key={`m${tr.i0}:${k}`} opacity={tr.partial ? 0.55 : 1} clipPath={`url(#${clip})`}>
              <line x1={x(tr.t)} x2={x(tr.t)} y1={y(l.top)} y2={y(l.bottom)} stroke={THERMO_COLORS[k]} strokeWidth={1.2} strokeOpacity={0.6} />
              {k ? (
                <rect x={x(tr.t) - 3} y={y(l.peak) - 3} width={6} height={6} fill="#0b1220" stroke={THERMO_COLORS[k]} strokeWidth={1} />
              ) : (
                <circle cx={x(tr.t)} cy={y(l.peak)} r={3} fill={tr.partial ? "none" : "#0b1220"} stroke={THERMO_COLORS[k]} strokeWidth={1} />
              )}
            </g>
          ),
        ),
      )}
      {xNow >= 0 && xNow <= W && <line x1={xNow} x2={xNow} y1={0} y2={H} stroke="#facc15" strokeWidth={1.2} />}
    </>
  );
}

function TemperatureSection({
  track,
  cursor,
  win,
  pass,
  onPass,
  onTime,
  collectId,
  linkTo,
}: {
  track: Track;
  cursor: number;
  win: [number, number] | null;
  /** The pass whose profile is open, by its start (Unix seconds), or null; kept by the page, so it is in the link. */
  pass: number | null;
  onPass: (pass: number | null) => void;
  onTime: (t: number) => void;
  collectId: string;
  linkTo?: (anchor: string) => string;
}) {
  const clip = `sec${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  useUnits();
  const transits = useMemo(() => thermoclines(track), [track]);
  const scale = useMemo(() => temperatureScale(track), [track]);
  const fig = useRef<HTMLElement>(null);
  const [info, setInfo] = useState(false);
  const title = `Temperature section, ${track.manifest.deployment_id}`;
  const full = useMemo(() => transits.filter((x) => !x.partial), [transits]);
  useEffect(() => {
    if (pass == null) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onPass(null);
    };
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!fig.current?.contains(t)) onPass(null); // a click on the chart, its caption or the profile keeps it
    };
    window.addEventListener("keydown", key);
    document.addEventListener("pointerdown", down);
    return () => {
      window.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", down);
    };
  }, [pass, onPass]);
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
  // Laid out as the other charts are (a .plot: the drawing, depth labels in the right margin, dates under it), so its
  // time axis lines up with theirs; drawn in screen pixels, measured, so the text and markers keep their size.
  const plot = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const ready = transits.length > 0 && !!scale;
  useEffect(() => {
    const svg = plot.current?.querySelector("svg");
    if (!svg) return;
    const ro = new ResizeObserver(() => {
      const r = svg.getBoundingClientRect();
      const w = Math.round(r.width);
      const h = Math.round(r.height);
      setSize((old) => (old && old.w === w && old.h === h ? old : { w, h }));
    });
    ro.observe(svg);
    return () => ro.disconnect();
  }, [ready]);
  const geom = useMemo(() => {
    if (!ready || !scale || !size || size.w < 10 || size.h < 10) return null;
    const { w: W, h: H } = size;
    const T = 4;
    const t0 = win ? win[0] : timeOf(track, 0);
    const t1 = win ? win[1] : timeOf(track, track.count - 1);
    let deepest = 0;
    for (const d of track.depth) if (d > deepest) deepest = d;
    const bottoms = transits.flatMap((x) => x.layers.map((l) => l.bottom));
    const zMax = Math.min(Math.ceil(deepest / 50) * 50, Math.max(200, Math.ceil((Math.max(0, ...bottoms) * 1.3) / 100) * 100));
    const x = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * W;
    const y = (z: number) => T + Math.sqrt(Math.max(0, Math.min(z, zMax)) / zMax) * (H - T);
    const minW = ((t1 - t0) * 2) / W; // a column at least 2 px wide
    const css = (c: [number, number, number]) => `rgb(${c.map((v) => Math.round(v * 255)).join(",")})`;
    const columns = transits.filter((tr) => tr.tEnd + minW >= t0 && tr.tStart - minW <= t1).map((tr) => {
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
    const i0 = indexAt(track, t0);
    const idx = strideIndices(indexAt(track, t1) - i0 + 1, 1500).map((i) => i + i0);
    const animal = idx.map((i) => `${x(timeOf(track, i)).toFixed(1)},${y(track.depth[i]!).toFixed(1)}`).join(" ");
    const night = lightSpans(track)
      .filter((l) => l.t1 >= t0 && l.t0 <= t1)
      .map((l) => ({ ...l, t0: Math.max(t0, l.t0), t1: Math.min(t1, l.t1) }))
      .map((l) => ({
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
    // Time rules as on the other charts: UTC midnights labeled "Aug 28" (Mondays only past 12 days), labels thinned to
    // what the width holds.
    const fmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: ZONE });
    const weekly = t1 - t0 > 12 * 86400;
    const rules: { x: number; label: string }[] = [];
    for (let d = Math.floor(t0 / 86400) * 86400 + 86400; d < t1; d += 86400)
      if (!weekly || new Date(d * 1000).getUTCDay() === 1) rules.push({ x: x(d), label: fmt.format(new Date(d * 1000)) });
    const every = Math.ceil(rules.length / Math.max(3, Math.floor((W + 44) / 64)));
    return { W, H, T, zMax, x, y, columns, animal, night, joins, rules, every, t0, t1 };
  }, [track, transits, full, scale, win, size, ready]);
  if (!ready) return null;
  const xNow = geom ? geom.x(timeOf(track, cursor)) : NaN;
  // The open pass's column (none when the pass is outside the window, or from another track's link).
  const col = pass == null || !geom ? undefined : geom.columns.find((c) => Math.abs(c.tr.tStart - pass) < 1);
  const open = col && geom ? { tr: col.tr, at: (col.x0 + col.x1) / 2 / (geom.W + 44) } : null;
  return (
    <figure ref={fig} data-collect-item id="chart-temperature-section" className="relative scroll-mt-4">
      <figcaption className="mb-1 flex flex-wrap items-center text-xs text-muted">
        <CollectButton id={collectId} title={title} kind="chart" />
        Temperature section
        <InfoButton open={info} onToggle={() => setInfo(!info)} what="this chart" />
        <span className="ml-3">
          {full.length} full passes, {transits.length - full.length} partial; circles mark the upper thermocline, squares the
          lower, bars the layer band; click a pass for its profile
        </span>
        <LinkButton anchor="chart-temperature-section" linkTo={linkTo} what="the temperature section" />
      </figcaption>
      <div ref={plot} className="plot plot-section">
        <svg
          viewBox={geom ? `0 0 ${geom.W} ${geom.H}` : undefined}
          className="cursor-pointer"
          role="img"
          aria-label={title}
          onClick={(e) => {
            if (!geom) return;
            const { W, columns, t0, t1 } = geom;
            const r = e.currentTarget.getBoundingClientRect();
            const f = ((e.clientX - r.left) / r.width) * W;
            // The column within 6 px of the click (nearest middle when several are) opens its profile and takes the cursor.
            const tol = (6 * W) / r.width;
            let hit: (typeof columns)[number] | null = null;
            for (const c of columns)
              if (f >= c.x0 - tol && f <= c.x1 + tol && (!hit || Math.abs(f - (c.x0 + c.x1) / 2) < Math.abs(f - (hit.x0 + hit.x1) / 2))) hit = c;
            onPass(hit ? hit.tr.tStart : null);
            onTime(hit ? hit.tr.t : t0 + (f / W) * (t1 - t0));
          }}
        >
          {geom && <SectionDrawing geom={geom} clip={clip} xNow={xNow} />}
        </svg>
        {geom && (
          <div className="plot-labels">
            {geom.rules.map((r, i) =>
              i % geom.every === 0 ? (
                <span key={r.label} className="month" style={{ left: `${(100 * r.x) / geom.W}%` }}>
                  {r.label}
                </span>
              ) : null,
            )}
            <span className="axis" />
            {sectionTicks(geom.zMax).map(({ z, label }) => (
              <span key={label} className="ylab" style={{ top: `${(100 * geom.y(z)) / geom.H}%` }}>
                {label} {unitLabels().length}
              </span>
            ))}
          </div>
        )}
      </div>
      {open && (
        <div
          className="absolute top-6 z-10 w-80 max-w-[90%]"
          style={open.at < 0.55 ? { left: `calc(${(open.at * 100).toFixed(1)}% + 10px)` } : { right: `calc(${((1 - open.at) * 100).toFixed(1)}% + 10px)` }}
        >
          <PassProfile tr={open.tr} track={track} cursor={cursor} onClose={() => onPass(null)} />
        </div>
      )}
      <InfoNote open={info} doc="viewer.html#thermoclines">
        Click a column for that pass&apos;s temperature profile (Esc or a click elsewhere closes it). Each column is one pass of the animal through the water: full passes from 15 to 300 m (usually the dawn descent and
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
          <GuideLink to={doc} />
        </>
      )}
    </p>
  ) : null;
}

/**
 * The chain at a chart's top right (lhzn-blue's plot link): copies a link to the page as it is now (cursor, time
 * window, open pass, camera) that opens scrolled to this chart. "Link copied" shows beside it for a moment; where the
 * clipboard is refused, the link is shown to copy by hand.
 */
function LinkButton({ anchor, linkTo, what }: { anchor: string; linkTo?: (anchor: string) => string; what: string }) {
  const [done, setDone] = useState(false);
  if (!linkTo) return null;
  return (
    <button
      type="button"
      aria-label={`Copy a link to ${what}`}
      title="Copy a link to this chart as shown: the cursor, the time window and any open pass"
      className={`relative ml-auto inline-grid h-[15px] w-[15px] shrink-0 place-items-center rounded-[3px] border p-0 ${
        done ? "border-accent text-accent" : "border-line text-muted hover:border-accent hover:text-accent"
      }`}
      onClick={async () => {
        const url = linkTo(anchor);
        logVisit("action", "chart_link", { chart: anchor });
        try {
          await navigator.clipboard.writeText(url);
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        } catch {
          window.prompt("Copy this link:", url); // clipboard refused: show it to copy by hand
        }
      }}
    >
      <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true">
        <path
          d="M6.6 9.4l2.8-2.8M7.3 4.4l1.2-1.2a2.6 2.6 0 0 1 3.7 3.7L11 8.1M9 11.6l-1.2 1.2a2.6 2.6 0 0 1-3.7-3.7L5.3 7.9"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinecap="round"
        />
      </svg>
      {done && (
        <span className="absolute top-1/2 right-[calc(100%+6px)] -translate-y-1/2 border-l-2 border-accent bg-panel px-1.5 font-mono text-[10px] leading-relaxed whitespace-nowrap text-ink">
          Link copied
        </span>
      )}
    </button>
  );
}

/** The narrowest time window the charts zoom to (s). */
const MIN_WINDOW_S = 10 * 60;
/** Window buttons: span (s) and label. */
const WINDOW_SPANS: [number, string][] = [
  [3600, "1 h"],
  [6 * 3600, "6 h"],
  [86400, "1 day"],
];

/**
 * The charts' time window over the whole deployment: the animal's depth in miniature, the window as a box. Drag
 * across the bar to choose a window, drag the box to move it and its edges to resize it; the buttons set a window
 * around the cursor, Fit shows the whole track. The charts redraw when a drag ends.
 */
function WindowBar({
  track,
  cursor,
  win,
  onWin,
  place,
}: {
  track: Track;
  cursor: number;
  win: [number, number] | null;
  onWin: (win: [number, number] | null) => void;
  place: (at: number, before: number, after: number) => [number, number] | null;
}) {
  const start = timeOf(track, 0);
  const end = timeOf(track, track.count - 1);
  const span = Math.max(1, end - start);
  const bar = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<[number, number] | null>(null);
  const shown = draft ?? win;
  const mini = useMemo(() => {
    let deepest = 1;
    for (const d of track.depth) if (d > deepest) deepest = d;
    return strideIndices(track.count, 600)
      .map((i) => `${(((timeOf(track, i) - start) / span) * 1000).toFixed(1)},${(2 + (track.depth[i]! / deepest) * 26).toFixed(1)}`)
      .join(" ");
  }, [track, start, span]);
  const pct = (t: number) => `${(((t - start) / span) * 100).toFixed(3)}%`;
  const timeAt = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect();
    return start + Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * span;
  };
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const r = bar.current!.getBoundingClientRect();
    const t = timeAt(e.clientX);
    const edge = (6 / r.width) * span; // 6 px, in seconds
    const w = win ?? [start, end];
    const mode = win && Math.abs(t - w[0]) <= edge ? "left" : win && Math.abs(t - w[1]) <= edge ? "right" : win && t > w[0] && t < w[1] ? "move" : "new";
    const from = t;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
    let next: [number, number] | null = win;
    const clamp = (a: number, b: number): [number, number] => {
      if (b - a < MIN_WINDOW_S) b = a + MIN_WINDOW_S;
      if (b > end) [a, b] = [a - (b - end), end];
      if (a < start) [a, b] = [start, b + (start - a)];
      return [a, Math.min(end, b)];
    };
    const move = (ev: PointerEvent) => {
      const now = timeAt(ev.clientX);
      if (mode === "move") next = clamp(w[0] + now - from, w[1] + now - from);
      else if (mode === "left") next = clamp(Math.min(now, w[1] - MIN_WINDOW_S), w[1]);
      else if (mode === "right") next = clamp(w[0], Math.max(now, w[0] + MIN_WINDOW_S));
      else if (Math.abs(now - from) > edge) next = clamp(Math.min(from, now), Math.max(from, now));
      setDraft(next);
    };
    const up = () => {
      bar.current?.removeEventListener("pointermove", move);
      bar.current?.removeEventListener("pointerup", up);
      bar.current?.removeEventListener("pointercancel", up);
      setDraft(null);
      // A click without a drag outside the box moves the window there (keeping its width).
      if (mode === "new" && next === win && win) {
        const half = (win[1] - win[0]) / 2;
        onWin(place(from, half, half));
      } else if (next !== win) onWin(next && next[1] - next[0] < span ? next : null);
    };
    bar.current!.addEventListener("pointermove", move);
    bar.current!.addEventListener("pointerup", up);
    bar.current!.addEventListener("pointercancel", up);
  };
  const at = timeOf(track, cursor);
  const label = (t: number) => new Date(t * 1000).toISOString().slice(5, 16).replace("T", " ");
  return (
    <div className="text-xs text-muted">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <span>Charts show</span>
        {WINDOW_SPANS.map(([s, name]) => (
          <button
            key={name}
            type="button"
            onClick={() => onWin(place(at, s / 2, s / 2))}
            className={`rounded border border-line px-1.5 ${win && Math.abs(win[1] - win[0] - s) < 1 ? "text-white" : "hover:text-white"}`}
          >
            {name}
          </button>
        ))}
        <button type="button" onClick={() => onWin(null)} className={`rounded border border-line px-1.5 ${win ? "hover:text-white" : "text-white"}`}>
          Fit
        </button>
        <span className="ml-1 font-mono">
          {shown ? `${label(shown[0])} to ${label(shown[1])} UTC` : "the whole track"}
        </span>
        <span className="ml-auto">Drag on the bar to choose; Ctrl+wheel on a chart zooms, double-click resets</span>
      </div>
      <div
        ref={bar}
        onPointerDown={down}
        role="slider"
        aria-label="Charts' time window"
        aria-valuemin={start}
        aria-valuemax={end}
        aria-valuenow={shown ? shown[0] : start}
        className="relative h-8 cursor-ew-resize select-none overflow-hidden rounded border border-line"
        style={{ touchAction: "none" }}
      >
        <svg viewBox="0 0 1000 30" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          <polyline points={mini} fill="none" stroke="#fbbf24" strokeOpacity={0.5} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        </svg>
        {shown && (
          <div
            className="absolute inset-y-0 cursor-grab border-x-2"
            style={{ left: pct(shown[0]), width: pct(start + shown[1] - shown[0]), background: "rgba(148, 163, 184, 0.18)", borderColor: "#94a3b8" }}
          />
        )}
        <div className="absolute inset-y-0 w-px" style={{ left: pct(at), background: "#facc15" }} />
      </div>
    </div>
  );
}

/** One chart with its caption, Collect button and click-to-scrub (also used by the compare page). */
export function Chart({
  series,
  onTime,
  collectId,
  text,
  deploymentId,
  onZoom,
  linkTo,
}: {
  series: ChartSeries;
  deploymentId: string;
  onTime: (t: number) => void;
  collectId: string;
  text: () => string;
  /** Ctrl+wheel (or a trackpad pinch) zooms around the time under the pointer by `factor`; null resets the window. */
  onZoom?: (zoom: { at: number; factor: number } | null) => void;
  /** A link to the page scrolled to an anchor; with it, the chart has an id and a "link" button. */
  linkTo?: (anchor: string) => string;
}) {
  const plot = useRef<HTMLDivElement>(null);
  const fig = useRef<HTMLElement>(null);
  const [info, setInfo] = useState(false);
  // A taller plot, kept per chart in this browser.
  const tallKey = `chart-tall:${series.id}`;
  const [tall, setTall] = useState(() => {
    try {
      return localStorage.getItem(tallKey) === "1";
    } catch {
      return false;
    }
  });
  const toggleTall = () => {
    setTall(!tall);
    try {
      if (tall) localStorage.removeItem(tallKey);
      else localStorage.setItem(tallKey, "1");
    } catch {
      // storage blocked: the choice lasts for this page only
    }
  };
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
    // Ctrl+wheel zooms the time window around the pointer (a plain wheel scrolls the page); a double-click resets it.
    const wheel = (e: WheelEvent) => {
      if (!onZoom || !e.ctrlKey) return;
      e.preventDefault();
      onZoom({ at: rendered.timeAt(e.clientX), factor: Math.exp(e.deltaY * 0.002) });
    };
    const dbl = () => onZoom?.(null);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("dblclick", dbl);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    return () => {
      ro.disconnect();
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("dblclick", dbl);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
  }, [series, onTime, onZoom]);
  return (
    <figure ref={fig} data-collect-item id={linkTo ? `chart-${series.id}` : undefined} className="scroll-mt-4">
      <figcaption className="mb-1 flex flex-wrap items-center text-xs text-muted">
        <CollectButton id={collectId} title={itemTitle} kind="chart" />
        {series.title}
        {series.caption && <InfoButton open={info} onToggle={() => setInfo(!info)} what="this chart" />}
        <button
          type="button"
          onClick={toggleTall}
          className="ml-1 rounded px-1 text-muted hover:text-white"
          aria-pressed={tall}
          title={tall ? "Back to the usual height" : "Twice as tall"}
        >
          {tall ? "shorter" : "taller"}
        </button>
        <span className="ml-3">
          {series.lines.filter((l) => l.label && !l.hidden).map((l) => (
            <span key={l.label} className="mr-3">
              <i className="mr-1 inline-block h-0.5 w-3 align-middle" style={{ background: l.color }} />
              {l.label}
            </span>
          ))}
        </span>
        <LinkButton anchor={`chart-${series.id}`} linkTo={linkTo} what={`the ${series.title} chart`} />
      </figcaption>
      <div ref={plot} className={tall ? "plot plot-tall" : "plot"}>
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
  win: winSet,
  onWin,
  pass,
  onPass,
  linkTo,
}: {
  track: Track;
  dem: Dem | null;
  cursor: number;
  onCursor: (index: number) => void;
  onPick?: (index: number) => void;
  collectKey: string;
  /** The time window (Unix seconds) the charts draw, or null for the whole track. */
  win: [number, number] | null;
  onWin: (win: [number, number] | null) => void;
  pass: number | null;
  onPass: (pass: number | null) => void;
  /** A link to the page scrolled to an anchor (the "link" buttons). */
  linkTo?: (anchor: string) => string;
}) {
  // A link to one chart opens scrolled to it, once the charts are drawn (the 3D view above settles its height first).
  const anchor = useRef(typeof location === "undefined" ? "" : location.hash.slice(1));
  useEffect(() => {
    const id = anchor.current;
    if (!id.startsWith("chart-")) return;
    anchor.current = "";
    const timer = setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: "start" }), 600);
    return () => clearTimeout(timer);
  }, []);
  const start = timeOf(track, 0);
  const end = timeOf(track, track.count - 1);
  // A window from a link for another track, or one that has lost its overlap, draws the whole track.
  const win = useMemo((): [number, number] | null => {
    if (!winSet) return null;
    const a = Math.max(start, winSet[0]);
    const b = Math.min(end, winSet[1]);
    return b - a >= MIN_WINDOW_S && (a > start || b < end) ? [a, b] : null;
  }, [winSet, start, end]);
  const units = useUnits();
  const series = useMemo(() => chartSeries(track, dem, win, units), [track, dem, win, units]);
  // A window of `span` seconds around `at`, kept inside the track; the whole track (null) when it would cover it.
  const place = useMemo(
    () => (at: number, before: number, after: number) => {
      const span = Math.max(MIN_WINDOW_S, before + after);
      if (span >= end - start) return null;
      let a = at - (span * before) / Math.max(1, before + after);
      a = Math.min(Math.max(start, a), end - span);
      return [a, a + span] as [number, number];
    },
    [start, end],
  );
  // Ctrl+wheel events come many to a gesture: they gather for a frame and apply once.
  const pending = useRef<{ at: number; factor: number } | null>(null);
  const live = useRef(win);
  useEffect(() => {
    live.current = win;
  }, [win]);
  const onZoom = useMemo(
    () => (z: { at: number; factor: number } | null) => {
      if (!z) {
        onWin(null);
        return;
      }
      const first = !pending.current;
      pending.current = { at: z.at, factor: (pending.current?.factor ?? 1) * z.factor };
      if (!first) return;
      requestAnimationFrame(() => {
        const { at, factor } = pending.current!;
        pending.current = null;
        const [a, b] = live.current ?? [start, end];
        onWin(place(at, (at - a) * factor, (b - at) * factor));
      });
    },
    [onWin, place, start, end],
  );
  // The window follows the cursor when it leaves (playback, the time track, a pass jump), keeping its width.
  // Only a cursor move does this: a window dragged away from the cursor stays where it was put.
  const now = timeOf(track, cursor);
  const lastNow = useRef(now);
  useEffect(() => {
    if (now === lastNow.current) return;
    lastNow.current = now;
    const w = live.current;
    if (w && (now < w[0] || now > w[1])) {
      const half = (w[1] - w[0]) / 2;
      onWin(place(now, half, half));
    }
  }, [now, place, onWin]);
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
    // Shift with the left or right arrow jumps to the previous or next pass through the water (the arrows alone step
    // one sample, as on any range input).
    const passes = thermoclines(track);
    const onKey = (e: KeyboardEvent) => {
      if (!e.shiftKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight") || !passes.length) return;
      e.preventDefault();
      const t = timeOf(track, Number(range.value));
      const next = e.key === "ArrowRight" ? passes.find((p) => p.tStart > t + 1) : [...passes].reverse().find((p) => p.tStart < t - 1);
      if (!next) return;
      const i = indexAt(track, next.tStart);
      range.value = String(i);
      onCursor(i);
      onPick?.(i);
    };
    range.addEventListener("keydown", onKey);
    input.current = range;
    return () => {
      range.removeEventListener("input", onInput);
      range.removeEventListener("keydown", onKey);
    };
  }, [track, onCursor, onPick]);

  useEffect(() => {
    if (input.current && input.current.value !== String(cursor)) input.current.value = String(cursor);
    markAsOf(timeOf(track, cursor));
  }, [track, cursor]);

  return (
    <div className="space-y-3">
      <div ref={slot} />
      <WindowBar track={track} cursor={cursor} win={win} onWin={onWin} place={place} />
      {series.map((s) => (
        <Fragment key={s.id}>
          <Chart
            series={s}
            onTime={onTime}
            collectId={`${collectKey}:chart-${s.id}`}
            deploymentId={track.manifest.deployment_id}
            text={() => chartText(s, track, cursor)}
            onZoom={onZoom}
            linkTo={linkTo}
          />
          {s.id === "posture" && <PostureByDepth track={track} collectId={`${collectKey}:chart-posture-depth`} linkTo={linkTo} />}
          {s.id === "temperature" && <TemperatureSection track={track} cursor={cursor} win={win} pass={pass} onPass={onPass} linkTo={linkTo} onTime={onTime} collectId={`${collectKey}:chart-temperature-section`} />}
        </Fragment>
      ))}
    </div>
  );
}
