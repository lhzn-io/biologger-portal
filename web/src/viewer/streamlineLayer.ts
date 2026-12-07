/**
 * The 3D view's current as light streamlines across the track, with moving marks along them (lhzn-blue streamlets,
 * after Ware, Kelley and Pilar 2014), traced through the ocean model's own cells (`currentField.ts`).
 *
 * Each line starts on the track where it crosses a multiple of 25 m of depth, or every hour where it crosses none
 * (`crossingSeeds`), and is traced horizontally at the animal's depth there, with the field at that sample's time:
 * the model's time is read off the track's own timeline. Only the lines within WINDOW_S of the cursor time are drawn.
 * A line reaches at most 0.45 of the current arrows' spacing each way (the finest whose neighbors stay apart on
 * screen), or with a longer reach (`setReach`) on through 1 or 2 of the model's cells past the seed's, kept half a
 * spacing apart from lines at the same depth level. Lines are faint (alpha 0.15); marks carry the direction: a solid head with a thin rim
 * and a tail that thins and fades behind it, sized in screen pixels. Marks sit evenly in travel time along a line
 * and move on a display clock where 1 m/s crosses the view in 20 s, whether or not the track is playing; still,
 * they hold at half a gap. Colors are the currents ramp (`currentRampColor`) by the speed at the seed, with the
 * arrows' rule: the dark table over shallow (pale) seafloor, the light one over deep (dark) seafloor.
 */
import * as THREE from "three";
import { ARROW_PX, DEEP_M, MAX_FINE, onLine, SPACING, STEPS_M } from "./arrowLayer";
import { currentRampColor } from "./current";
import { alongTrack } from "./currentArrows";
import type { CurrentField } from "./currentField";
import { elevationAt, type Dem } from "./dem";
import { HOVER_PX, segmentDistance2, type Projector } from "./hover";
import {
  holdMinGap,
  markHeads,
  markPhase,
  medianSpeed,
  Occupancy,
  pointAt,
  crossingSeeds,
  CROSS_EVERY_M,
  traceLine,
  travelPerDisplay,
  type StreamLine,
} from "./streamlines";
import { timeOf, type OceanModel, type Track } from "./track";

/** Lines are drawn within this time (s) of the cursor, either side. */
export const WINDOW_S = 3600;
/** Line opacity. */
export const LINE_ALPHA = 0.15;
/** Marks are this far apart on screen (px) at the median speed, at the zoom where a spacing first shows. */
const MARK_GAP_PX = 30;
/** Never closer than this (px), however slow the flow. */
const MARK_MIN_GAP_PX = 14;
/** Head radius (px), its rim's width (px), and their opacities. */
export const HEAD_PX = 1.4;
const RIM_PX = 0.6;
const HEAD_ALPHA = 0.75;
const RIM_ALPHA = 0.35;
/** The tail behind each head (px), in FADES segments of rising width and opacity. */
export const TAIL_PX = 13;
export const FADES = 4;
export const TAIL_WIDTH_PX: [number, number] = [0.4, 2.6];
/** Sides of the head and rim polygons. */
const SIDES = 6;
/** At most this many marks are drawn. */
const MAX_MARKS = 5000;
/** The rim's color over dark (deep) seafloor and over pale (shallow) seafloor. */
const RIM_ON_DARK = new THREE.Color("#0b1220");
const RIM_ON_PALE = new THREE.Color("#ffffff");

/** The tail segment widths (px), thin at the far end. */
export const tailWidths = (): number[] =>
  Array.from({ length: FADES }, (_, k) => TAIL_WIDTH_PX[0] + ((TAIL_WIDTH_PX[1] - TAIL_WIDTH_PX[0]) * k) / (FADES - 1));
/** The tail segment opacities, faint at the far end. */
const tailAlpha = (k: number) => 0.08 + (0.5 * (k + 1)) / FADES;

/** One streamline as drawn. */
export interface DrawnLine {
  line: StreamLine;
  /** The track sample it was seeded at, and the animal's depth there (m). */
  i: number;
  depth: number;
  /** The seed's time (s, Unix). */
  t: number;
  /** Shift (m east, north, depth) that puts the seed on the drawn track line. */
  shift: [number, number, number];
  /** The current at the seed (m/s). */
  east: number;
  north: number;
  speed: number;
  ink: THREE.Color;
  rim: THREE.Color;
}

interface Level {
  step: number;
  /** In time order. */
  lines: DrawnLine[];
  /** The first vertex of each line in `object`, and the vertex count after the last. */
  vtx: number[];
  /** Mark spacing in travel time (s), and the minimum spacing (m). */
  gap: number;
  object: THREE.LineSegments;
}

export class StreamlineLayer {
  readonly group = new THREE.Group();
  private readonly steps: number[];
  private readonly levels = new Map<number, Level>();
  private readonly dist: Float64Array;
  private readonly marks: THREE.Mesh;
  private positions = new Float32Array(0);
  private colors = new Float32Array(0);
  /** Travel time (s) on the marks' clock. */
  private clock = 0;
  private shown: Level | null = null;
  /** Model cells each half reaches past the seed's; 0 for the usual length. */
  private reach = 0;
  /** The track samples lines start from. */
  private readonly seeds: number[];
  /** The shown level's lines in the cursor's window: [first, end). */
  private range: [number, number] = [0, 0];

  constructor(
    private readonly track: Track,
    private readonly field: CurrentField,
    /** Scene units per meter. */
    private readonly unit: number,
    private readonly dem: Dem | null,
    /** The samples the track line is drawn through: seeds go on that line. */
    private readonly lineIdx: number[],
  ) {
    this.dist = alongTrack(track);
    const total = this.dist[track.count - 1] ?? 0;
    this.steps = STEPS_M.filter((s) => total / s <= MAX_FINE);
    this.seeds = crossingSeeds(track.t, track.depth);
    const geo = new THREE.BufferGeometry();
    this.marks = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.marks.renderOrder = 6;
    this.marks.frustumCulled = false; // rebuilt every frame
    this.group.add(this.marks);
  }

  /** The lines of a spacing, traced on first use. */
  private level(step: number): Level {
    const have = this.levels.get(step);
    if (have) return have;
    const tr = this.track;
    const lines: DrawnLine[] = [];
    // Longer lines stay half a spacing apart from others at the same depth level, the earlier line kept (Jobard
    // and Lefer 1997); a dive's column of lines, one per level, is never thinned.
    const occs = new Map<number, Occupancy>();
    for (const i of this.seeds) {
      const depth = tr.depth[i]!;
      const t = timeOf(tr, i);
      if (!Number.isFinite(depth) || !Number.isFinite(tr.east[i]!) || !Number.isFinite(tr.north[i]!)) continue;
      let occ: Occupancy | null = null;
      if (this.reach > 0) {
        const key = Math.round(depth / CROSS_EVERY_M);
        occ = occs.get(key) ?? new Occupancy(0.5 * step);
        occs.set(key, occ);
      }
      const o = occ;
      const reach = o
        ? {
            cells: this.reach,
            cellAt: (e: number, n: number) => this.field.cellAt(e, n),
            cellSize: (k: number) => this.field.cellSize(k),
            near: (e: number, n: number) => o.near(e, n),
          }
        : null;
      const sample = (e: number, n: number) => {
        const s = this.field.sample(e, n, depth, t);
        return s ? ([s.u, s.v] as const) : null;
      };
      const line = traceLine(sample, tr.east[i]!, tr.north[i]!, step, { reach });
      if (!line || line.east.length < 2) continue;
      occ?.add(line);
      const [oe, on, od] = onLine(tr, this.lineIdx, i);
      const s0 = sample(tr.east[i]!, tr.north[i]!)!;
      const speed = Math.hypot(s0[0], s0[1]);
      const floor = this.dem ? elevationAt(this.dem, tr.lat[i]!, tr.lon[i]!) : NaN;
      const deep = Number.isFinite(floor) && -floor > DEEP_M;
      lines.push({
        line,
        i,
        depth,
        t,
        shift: [oe - tr.east[i]!, on - tr.north[i]!, od - depth],
        east: s0[0],
        north: s0[1],
        speed,
        ink: new THREE.Color(...currentRampColor(speed, deep ? "light" : "dark")),
        rim: deep ? RIM_ON_DARK : RIM_ON_PALE,
      });
    }
    // Marks 30 px apart at the median speed and 14 px at least, at the zoom where this spacing first shows.
    const mPerPx = step / (SPACING * ARROW_PX);
    const median = medianSpeed(lines.map((l) => l.line)) || 0.1;
    const gap = (MARK_GAP_PX * mPerPx) / median;
    for (const l of lines) holdMinGap(l.line, gap, MARK_MIN_GAP_PX * mPerPx);
    const vtx: number[] = [0];
    for (const l of lines) vtx.push(vtx[vtx.length - 1]! + 2 * (l.line.east.length - 1));
    const level: Level = { step, lines, vtx, gap, object: this.lineObject(lines) };
    level.object.visible = false;
    this.group.add(level.object);
    this.levels.set(step, level);
    return level;
  }

  /** A spacing's lines as one set of segments, at unit vertical scale (the object is scaled by the exaggeration). */
  private lineObject(lines: DrawnLine[]): THREE.LineSegments {
    const n = lines.reduce((a, l) => a + 2 * (l.line.east.length - 1), 0);
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const u = this.unit;
    let v = 0;
    for (const l of lines) {
      const { east, north } = l.line;
      const y = -(l.depth + l.shift[2]) * u;
      for (let q = 0; q + 1 < east.length; q++)
        for (const r of [q, q + 1]) {
          pos.set([(east[r]! + l.shift[0]) * u, y, -(north[r]! + l.shift[1]) * u], v * 3);
          col.set([l.ink.r, l.ink.g, l.ink.b], v * 3);
          v++;
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const obj = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: LINE_ALPHA, depthWrite: false }));
    obj.renderOrder = 5;
    return obj;
  }

  /**
   * Draws the spacing for `unitsPerPixel` (scene units per screen pixel where the camera looks) and its marks.
   * `dt` is the display time since the last frame (s), `still` holds the marks still. `cursor` (a sample index,
   * fractional between samples) limits the lines to those within WINDOW_S of its time; null draws them all.
   */
  update(
    exaggeration: number,
    unitsPerPixel: number,
    camera: THREE.PerspectiveCamera,
    size: { w: number; h: number },
    dt: number,
    still: boolean,
    cursor: number | null = null,
  ): void {
    const step =
      this.steps.find((s) => (s * this.unit) / unitsPerPixel >= SPACING * ARROW_PX) ?? this.steps[this.steps.length - 1];
    const level = step != null ? this.level(step) : null;
    if (this.shown && this.shown !== level) this.shown.object.visible = false;
    this.shown = level;
    const geo = this.marks.geometry;
    if (!level) {
      geo.setDrawRange(0, 0);
      return;
    }
    level.object.visible = true;
    level.object.scale.y = exaggeration;
    this.range = this.window(level, cursor);
    const [j0, j1] = this.range;
    level.object.geometry.setDrawRange(level.vtx[j0]!, level.vtx[j1]! - level.vtx[j0]!);
    // The clock: one display second is viewWidth / 20 s of travel, so 1 m/s crosses the view in 20 s.
    const mPerPx = unitsPerPixel / this.unit;
    if (!still && dt > 0) this.clock += Math.min(dt, 0.1) * travelPerDisplay(size.w * mPerPx);
    const phase = markPhase(this.clock, level.gap, still);
    this.buildMarks(level, phase, exaggeration, camera, size.h, mPerPx);
  }

  /** The shown lines of a level: those in the cursor's window. */
  private inWindow(level: Level): DrawnLine[] {
    return level.lines.slice(this.range[0], this.range[1]);
  }

  /** The level's lines within WINDOW_S of the cursor's time, as [first, end); all of them without a cursor. */
  private window(level: Level, cursor: number | null): [number, number] {
    const n = level.lines.length;
    if (cursor == null || !Number.isFinite(cursor) || this.track.count === 0) return [0, n];
    const i = Math.min(this.track.count - 1, Math.max(0, Math.round(cursor)));
    const tc = timeOf(this.track, i);
    const first = (t: number) => {
      let lo = 0;
      let hi = n;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (level.lines[mid]!.t < t) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    };
    return [first(tc - WINDOW_S), first(tc + WINDOW_S + 1e-6)];
  }

  private buildMarks(level: Level, phase: number, exag: number, camera: THREE.PerspectiveCamera, heightPx: number, mPerPx: number): void {
    const u = this.unit;
    const camPos = camera.getWorldPosition(new THREE.Vector3());
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const k = (2 * Math.tan((camera.fov * Math.PI) / 360)) / (heightPx || 400); // scene units per px per unit distance
    const perPx = (p: THREE.Vector3) => p.distanceTo(camPos) * k;
    const tailM = TAIL_PX * mPerPx;
    const widths = tailWidths();
    // Vertices per mark: two triangles per tail segment, the head's fan and the rim's ring.
    const perMark = FADES * 6 + SIDES * 3 + SIDES * 6;
    const most = this.inWindow(level).reduce((n, l) => n + Math.ceil(l.line.tau[l.line.tau.length - 1]! / level.gap) + 1, 0);
    const need = Math.min(MAX_MARKS, most) * perMark;
    if (this.positions.length < need * 3) {
      this.positions = new Float32Array(need * 3);
      this.colors = new Float32Array(need * 4);
      const geo = this.marks.geometry;
      geo.setAttribute("position", new THREE.BufferAttribute(this.positions, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(this.colors, 4));
    }
    const pos = this.positions;
    const col = this.colors;
    const cap = pos.length / 3;
    let v = 0;
    const put = (p: THREE.Vector3, c: THREE.Color, a: number) => {
      pos[v * 3] = p.x;
      pos[v * 3 + 1] = p.y;
      pos[v * 3 + 2] = p.z;
      col[v * 4] = c.r;
      col[v * 4 + 1] = c.g;
      col[v * 4 + 2] = c.b;
      col[v * 4 + 3] = a;
      v++;
    };
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const d = new THREE.Vector3();
    const side = new THREE.Vector3();
    const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const ndc = new THREE.Vector3();
    const scene = (l: DrawnLine, s: number, out: THREE.Vector3) => {
      const [e, n] = pointAt(l.line, s);
      return out.set((e + l.shift[0]) * u, -(l.depth + l.shift[2]) * exag * u, -(n + l.shift[1]) * u);
    };
    // A ribbon from a to b, `w` px wide, facing the camera.
    const ribbon = (w: number, c: THREE.Color, alpha: number) => {
      d.subVectors(b, a);
      side.subVectors(camPos, a).cross(d);
      if (side.lengthSq() === 0) return;
      side.normalize();
      const ha = (w / 2) * perPx(a);
      const hb = (w / 2) * perPx(b);
      p[0]!.copy(a).addScaledVector(side, ha);
      p[1]!.copy(a).addScaledVector(side, -ha);
      p[2]!.copy(b).addScaledVector(side, hb);
      p[3]!.copy(b).addScaledVector(side, -hb);
      for (const q of [0, 1, 2, 1, 3, 2]) put(p[q]!, c, alpha);
    };
    // A ring (or disc, from 0) between radii r0 and r1 px around `a`, facing the camera.
    const ring = (r0: number, r1: number, c: THREE.Color, alpha: number) => {
      const s = perPx(a);
      for (let j = 0; j < SIDES; j++) {
        const t0 = (2 * Math.PI * j) / SIDES;
        const t1 = (2 * Math.PI * (j + 1)) / SIDES;
        const at = (r: number, t: number, out: THREE.Vector3) =>
          out.copy(a).addScaledVector(right, Math.cos(t) * r * s).addScaledVector(up, Math.sin(t) * r * s);
        at(r1, t0, p[0]!);
        at(r1, t1, p[1]!);
        if (r0 <= 0) {
          for (const q of [p[0]!, p[1]!, a]) put(q, c, alpha);
          continue;
        }
        at(r0, t0, p[2]!);
        at(r0, t1, p[3]!);
        for (const q of [0, 1, 2, 1, 3, 2]) put(p[q]!, c, alpha);
      }
    };
    const head = new THREE.Vector3();
    for (const l of this.inWindow(level)) {
      for (const s of markHeads(l.line, phase, level.gap)) {
        if (v + perMark > cap) break;
        scene(l, s, head);
        ndc.copy(head).project(camera);
        if (!(ndc.z > -1 && ndc.z < 1 && Math.abs(ndc.x) < 1.05 && Math.abs(ndc.y) < 1.05)) continue;
        // Tail: FADES segments behind the head, thin and faint at the far end.
        for (let f = 0; f < FADES; f++) {
          const s1 = s - tailM + (tailM * f) / FADES;
          const s2 = s - tailM + (tailM * (f + 1)) / FADES;
          if (s2 <= 0) continue;
          scene(l, Math.max(0, s1), a);
          if (f === FADES - 1) b.copy(head);
          else scene(l, s2, b);
          ribbon(widths[f]!, l.ink, tailAlpha(f));
        }
        // Head, then its rim in the ground's color, so it reads over any shade.
        a.copy(head);
        ring(0, HEAD_PX, l.ink, HEAD_ALPHA);
        ring(HEAD_PX - RIM_PX / 2, HEAD_PX + RIM_PX / 2, l.rim, RIM_ALPHA);
      }
    }
    const geo = this.marks.geometry;
    geo.setDrawRange(0, v);
    const pa = geo.getAttribute("position") as THREE.BufferAttribute | undefined;
    const ca = geo.getAttribute("color") as THREE.BufferAttribute | undefined;
    if (pa) pa.needsUpdate = true;
    if (ca) ca.needsUpdate = true;
  }

  /** Sets how many model cells past the seed's each half of a line reaches (0 for the usual length). */
  setReach(cells: number): void {
    const r = Math.max(0, Math.round(cells));
    if (r === this.reach) return;
    this.reach = r;
    for (const l of this.levels.values()) {
      this.group.remove(l.object);
      l.object.geometry.dispose();
      (l.object.material as THREE.Material).dispose();
    }
    this.levels.clear();
    this.shown = null;
  }

  set visible(on: boolean) {
    this.group.visible = on;
  }

  /** The field's upstream product and retrieval time, when it names them. */
  get provenance(): string | null {
    return this.field.provenance;
  }

  /** The ocean model the field comes from. */
  get model(): OceanModel {
    return this.field.model;
  }

  dispose(): void {
    for (const o of [this.marks, ...[...this.levels.values()].map((l) => l.object)]) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
    this.levels.clear();
  }

  /** The drawn line passing within `tolPx` of (x, y), nearest first, with its spacing; null if none. */
  hit(project: Projector, x: number, y: number, exaggeration: number, tolPx = HOVER_PX): { line: DrawnLine; step: number } | null {
    const level = this.shown;
    if (!level || !this.group.visible) return null;
    const u = this.unit;
    const a = new THREE.Vector3();
    let best: DrawnLine | null = null;
    let bestD = tolPx * tolPx;
    for (const l of this.inWindow(level)) {
      const { east, north } = l.line;
      const yv = -(l.depth + l.shift[2]) * exaggeration * u;
      let prev: [number, number, number] | null = null;
      for (let q = 0; q < east.length; q++) {
        const pr = project(a.set((east[q]! + l.shift[0]) * u, yv, -(north[q]! + l.shift[1]) * u));
        if (pr && prev) {
          const [d2] = segmentDistance2(x, y, prev[0], prev[1], pr[0], pr[1]);
          if (d2 <= bestD) [best, bestD] = [l, d2];
        }
        prev = pr;
      }
    }
    return best ? { line: best, step: level.step } : null;
  }
}
