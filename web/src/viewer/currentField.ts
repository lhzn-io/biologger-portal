/**
 * The ocean model's current around the track on the model's own grid (`current-field-v1`, written by
 * biologger-sim beside the track bundle), for the 3D view's streamlines.
 *
 * The bundle holds the model's native cells near the track: an unstructured mesh of triangles (NECOFS FVCOM) with
 * sigma layers, and per model hour the eastward and northward current of the elements kept that hour, as the model
 * wrote them (element centroid values, mm/s), with the surface elevation at their nodes. Sampling:
 * - Element values are averaged to each node over the kept elements that share it, ignoring missing values.
 * - In depth, at each corner of the triangle, linearly between that node's layer centers at elevation
 *   `siglay*(h+zeta)+zeta`; above the top kept center or below the deepest, the nearest kept layer. Below the
 *   seafloor (interpolated across the triangle) there is no value.
 * - Across the triangle, the corners' values are interpolated barycentrically.
 * - In time, linearly between model hours, and up to half an hour past the first and last.
 *
 * Positions are meters east and north of the track's origin, as in the track bundle.
 */
import { resolve } from "../lib/mode";
import type { OceanModel } from "./track";

export const CURRENT_FIELD_SCHEMA = "current-field-v1";

/** `track.json`'s pointer to the field. */
export interface CurrentFieldRef {
  file: string;
  schema: string;
}

export interface CurrentFieldHourMeta {
  /** Unix seconds UTC of the model hour. */
  t: number;
  /** The day file holding the hour, and the byte offset of its block. */
  file: string;
  offset: number;
  /** Elements and nodes kept this hour. */
  elements: number;
  nodes: number;
  /** The layers kept this hour, zero-based from the surface, inclusive. */
  k0: number;
  k1: number;
}

/** An ISO 8601 time as "2026-12-07 15:01 UTC"; the text itself when it does not parse. */
function isoMinute(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

/** An ISO 8601 time's UTC day, "2026-02-18"; the text itself when it does not parse. */
function isoDay(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toISOString().slice(0, 10);
}

export interface CurrentFieldMeta {
  schema: string;
  /**
   * The ocean model and, when the exporter recorded them, where its values came from: `product`, forcingkit's id
   * (`necofs_seaplan_hindcast`); `collection`, the upstream server's own name (SMAST's THREDDS collection,
   * `Seaplan_33_Hindcast_v1`); `modified_utc`, when the server last wrote the files read; `retrieved_utc`, when the
   * records were downloaded. Each is one value or several; times are ISO 8601 UTC, first and last.
   */
  model: {
    source: string;
    label: string;
    credit: string;
    product?: string | string[];
    collection?: string | string[];
    modified_utc?: string | string[];
    retrieved_utc?: string | string[];
  };
  store_schema?: string;
  radius_m: number;
  /** The model's sigma layer count. */
  layers: number;
  missing_int16: number;
  mesh: { file: string; nodes: number; triangles: number };
  hours: CurrentFieldHourMeta[];
}

/** One model hour, unpacked. */
interface Hour {
  t: number;
  k0: number;
  nk: number;
  /** Mesh triangle to row in this hour's element list. */
  element: Map<number, number>;
  /** Ascending mesh node indices kept this hour. */
  nodes: Uint32Array;
  /** Node values (m/s), node-major per kept layer (`j*nk + k - k0`); NaN where no kept element had a value. */
  u: Float32Array;
  v: Float32Array;
  /** Surface elevation at the kept nodes (m, positive up); 0 where missing. */
  zeta: Float32Array;
}

/** A point's current (m/s, east and north). */
export interface FieldSample {
  u: number;
  v: number;
}

/** Past the first and last model hour, the field holds this long (s). */
const HOLD_S = 1800;

export class CurrentField {
  readonly meta: CurrentFieldMeta;
  /** Node positions (m from the track origin) and water depth (m, positive down). */
  readonly east: Float32Array;
  readonly north: Float32Array;
  readonly h: Float32Array;
  /** Sigma at layer centers, node-major (`n*K + k`), negative, surface first. */
  readonly siglay: Float32Array;
  readonly tri: Uint32Array;
  private readonly K: number;
  private readonly hours: Hour[];
  private readonly ix: MeshIndex;
  private hint = -1;
  private readonly w = new Float64Array(3);
  private readonly wCell = new Float64Array(3);

  constructor(meta: CurrentFieldMeta, mesh: ArrayBuffer, days: ReadonlyMap<string, ArrayBuffer>) {
    if (meta.schema !== CURRENT_FIELD_SCHEMA) throw new Error(`unknown current field schema ${meta.schema}`);
    this.meta = meta;
    const N = meta.mesh.nodes;
    const M = meta.mesh.triangles;
    const K = (this.K = meta.layers);
    const need = (3 * N + N * K + 3 * M) * 4;
    if (mesh.byteLength < need) throw new Error(`${meta.mesh.file} is shorter than field.json says`);
    let o = 0;
    const f32 = (n: number) => {
      const a = new Float32Array(mesh, o, n);
      o += n * 4;
      return a;
    };
    this.east = f32(N);
    this.north = f32(N);
    this.h = f32(N);
    this.siglay = f32(N * K);
    this.tri = new Uint32Array(mesh, o, M * 3);
    this.ix = buildIndex(this.east, this.north, this.tri);
    this.hours = meta.hours
      .map((hm) => {
        const buf = days.get(hm.file);
        if (!buf) throw new Error(`current field: ${hm.file} missing`);
        return unpackHour(hm, buf, this.tri, meta.missing_int16);
      })
      .sort((a, b) => a.t - b.t);
  }

  /** The ocean model, as the track's other current displays name one. */
  get model(): OceanModel {
    const m = this.meta.model;
    return { id: m.source || null, label: m.label || null, credit: m.credit || null, wSource: null, caveat: null };
  }

  /**
   * Where the field's values came from, "Seaplan_33_Hindcast_v1, file written 2026-02-18, retrieved 2026-12-07
   * 15:01 UTC": the upstream server's collection (or, for fields exported before it was recorded, forcingkit's
   * product id), several joined with "+"; the day the server last wrote the files ("files written 2025-08-28 to
   * 2025-12-10" for a span); and when the records were last downloaded. Each part is left out when the field does not
   * record it; null when it records none. The written date is the file's, not the model run's or a forecast cycle's.
   */
  get provenance(): string | null {
    const { product, collection, modified_utc: m, retrieved_utc: r } = this.meta.model;
    const list = (v: string | string[] | undefined) => (v == null ? [] : Array.isArray(v) ? v : [v]);
    const names = list(collection).length ? list(collection) : list(product);
    const name = names.length ? names.join("+") : null;
    const days = [...new Set(list(m).map((iso) => isoDay(iso)))];
    const written = days.length === 0 ? null : days.length === 1 ? `file written ${days[0]}` : `files written ${days[0]} to ${days[days.length - 1]}`;
    const last = list(r).at(-1);
    const retrieved = last ? `retrieved ${isoMinute(last)}` : null;
    const parts = [name, written, retrieved].filter(Boolean);
    return parts.length ? parts.join(", ") : null;
  }

  /** The first and last model hour (Unix s), or null when there is none. */
  get span(): [number, number] | null {
    const n = this.hours.length;
    return n ? [this.hours[0]!.t, this.hours[n - 1]!.t] : null;
  }

  /** The mesh triangle holding (east, north) and its barycentric weights, or -1 off the mesh. */
  locate(east: number, north: number, w: Float64Array = this.w): number {
    const k = locate(this.ix, east, north, this.hint, w);
    if (k >= 0) this.hint = k;
    return k;
  }

  /** The mesh triangle holding (east, north), or -1 off the mesh. */
  cellAt(east: number, north: number): number {
    return this.locate(east, north, this.wCell);
  }

  /** A mesh triangle's size: the side (m) of the equilateral triangle of the same area; NaN for none. */
  cellSize(k: number): number {
    return k >= 0 && k < this.ix.size.length ? this.ix.size[k]! : NaN;
  }

  /**
   * The current (m/s) at `east`, `north` (m from the origin), `depth` (m, positive down) and Unix time `t`, or null
   * off the kept cells, below the seafloor, or more than half an hour outside the model hours.
   */
  sample(east: number, north: number, depth: number, t: number): FieldSample | null {
    const hs = this.hours;
    if (!hs.length || !Number.isFinite(t)) return null;
    if (t < hs[0]!.t - HOLD_S || t > hs[hs.length - 1]!.t + HOLD_S) return null;
    const w = this.w;
    const k = this.locate(east, north, w);
    if (k < 0) return null;
    // The bracketing hours and their weights.
    let hi = 0;
    while (hi < hs.length && hs[hi]!.t <= t) hi++;
    const a = hs[Math.max(0, hi - 1)]!;
    const b = hs[Math.min(hs.length - 1, hi)]!;
    const f = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
    const sa = f < 1 ? this.atHour(a, k, w, depth) : null;
    const sb = f > 0 && b !== a ? this.atHour(b, k, w, depth) : null;
    if (sa && sb) return { u: sa.u + (sb.u - sa.u) * f, v: sa.v + (sb.v - sa.v) * f };
    // One hour without the cell (each hour keeps its own cells): the other alone.
    return sa ?? sb;
  }

  /** The current at one hour, in triangle `k` with weights `w`, at `depth`. */
  private atHour(hr: Hour, k: number, w: Float64Array, depth: number): FieldSample | null {
    if (!hr.element.has(k)) return null;
    const K = this.K;
    const n0 = this.tri[k * 3]!;
    const n1 = this.tri[k * 3 + 1]!;
    const n2 = this.tri[k * 3 + 2]!;
    const j0 = findSorted(hr.nodes, n0);
    const j1 = findSorted(hr.nodes, n1);
    const j2 = findSorted(hr.nodes, n2);
    if (j0 < 0 || j1 < 0 || j2 < 0) return null;
    const H = w[0]! * this.h[n0]! + w[1]! * this.h[n1]! + w[2]! * this.h[n2]!;
    const z = -depth;
    if (!(z >= -H)) return null; // below the water column (or no depth)
    // At each corner, linear in depth between that node's own layer centers; then barycentric across the corners
    // (the order of biologger-sim's reference sampler).
    const nodes = [n0, n1, n2];
    const rows = [j0, j1, j2];
    let u = 0;
    let v = 0;
    for (let q = 0; q < 3; q++) {
      if (!(w[q]! > 1e-9)) continue;
      const p = this.atNode(hr, nodes[q]!, rows[q]!, z, K);
      if (!p) return null;
      u += w[q]! * p[0];
      v += w[q]! * p[1];
    }
    return Number.isFinite(u) && Number.isFinite(v) ? { u, v } : null;
  }

  /**
   * The current at node `n` (row `j` of the hour) at elevation `z`: linear between its layer centers
   * `siglay*(h+zeta)+zeta` that have a value, holding the nearest one beyond them; null with no layer value.
   */
  private atNode(hr: Hour, n: number, j: number, z: number, K: number): [number, number] | null {
    const nk = hr.nk;
    const zeta = hr.zeta[j]!;
    const col = this.h[n]! + zeta;
    let prevC = NaN;
    let prevU = NaN;
    let prevV = NaN;
    for (let kk = 0; kk < nk; kk++) {
      const u = hr.u[j * nk + kk]!;
      const v = hr.v[j * nk + kk]!;
      if (!Number.isFinite(u) || !Number.isFinite(v)) continue;
      const c = this.siglay[n * K + hr.k0 + kk]! * col + zeta; // centers fall with k
      if (z >= c) {
        if (!Number.isFinite(prevC)) return [u, v]; // above the shallowest center with a value
        const f = prevC > c ? (prevC - z) / (prevC - c) : 0;
        return [prevU + (u - prevU) * f, prevV + (v - prevV) * f];
      }
      [prevC, prevU, prevV] = [c, u, v];
    }
    return Number.isFinite(prevC) ? [prevU, prevV] : null; // below the deepest center with a value
  }
}

/** Unpacks one hour block, averaging element values to the nodes (missing values left out). */
function unpackHour(hm: CurrentFieldHourMeta, buf: ArrayBuffer, tri: Uint32Array, missing: number): Hour {
  const ne = hm.elements;
  const nn = hm.nodes;
  const nk = hm.k1 - hm.k0 + 1;
  let o = hm.offset;
  const end = o + (ne + nn) * 4 + 2 * ne * nk * 2 + nn * 2;
  if (end > buf.byteLength || o % 4 !== 0) throw new Error(`current field: hour ${hm.t} lies outside ${hm.file}`);
  const elements = new Uint32Array(buf, o, ne);
  o += ne * 4;
  const nodes = new Uint32Array(buf, o, nn);
  o += nn * 4;
  // i16 blocks may start at an offset that is 2 mod 4 (u's length), which Int16Array accepts.
  const u16 = new Int16Array(buf, o, ne * nk);
  o += ne * nk * 2;
  const v16 = new Int16Array(buf, o, ne * nk);
  o += ne * nk * 2;
  const z16 = new Int16Array(buf, o, nn);
  const element = new Map<number, number>();
  elements.forEach((e, r) => element.set(e, r));
  const eu = new Float32Array(ne * nk);
  const ev = new Float32Array(ne * nk);
  for (let q = 0; q < ne * nk; q++) {
    eu[q] = u16[q] === missing || v16[q] === missing ? NaN : u16[q]! / 1000;
    ev[q] = u16[q] === missing || v16[q] === missing ? NaN : v16[q]! / 1000;
  }
  const corners = new Int32Array(ne * 3);
  for (let r = 0; r < ne; r++)
    for (let c = 0; c < 3; c++) corners[r * 3 + c] = findSorted(nodes, tri[elements[r]! * 3 + c]!);
  const avg = averageToNodes(eu, ev, corners, nn, nk);
  const zeta = new Float32Array(nn);
  for (let j = 0; j < nn; j++) zeta[j] = z16[j] === missing ? 0 : z16[j]! / 1000;
  return { t: hm.t, k0: hm.k0, nk, element, nodes: Uint32Array.from(nodes), u: avg.u, v: avg.v, zeta };
}

/**
 * Element values to node values: each node's mean over the elements that have it as a corner (`corners`, three
 * node rows per element, -1 for none), per layer, leaving out NaN. A node with no value in a layer gets NaN.
 */
export function averageToNodes(
  eu: ArrayLike<number>,
  ev: ArrayLike<number>,
  corners: ArrayLike<number>,
  nn: number,
  nk: number,
): { u: Float32Array; v: Float32Array } {
  const su = new Float64Array(nn * nk);
  const sv = new Float64Array(nn * nk);
  const cnt = new Uint16Array(nn * nk);
  const ne = corners.length / 3;
  for (let r = 0; r < ne; r++)
    for (let c = 0; c < 3; c++) {
      const j = corners[r * 3 + c]!;
      if (j < 0) continue;
      for (let k = 0; k < nk; k++) {
        const x = eu[r * nk + k]!;
        const y = ev[r * nk + k]!;
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        const q = j * nk + k;
        su[q] = su[q]! + x;
        sv[q] = sv[q]! + y;
        cnt[q] = cnt[q]! + 1;
      }
    }
  const u = new Float32Array(nn * nk);
  const v = new Float32Array(nn * nk);
  for (let q = 0; q < nn * nk; q++) {
    u[q] = cnt[q] ? su[q]! / cnt[q]! : NaN;
    v[q] = cnt[q] ? sv[q]! / cnt[q]! : NaN;
  }
  return { u, v };
}

/** The index of `x` in ascending `a`, or -1. */
function findSorted(a: Uint32Array, x: number): number {
  let lo = 0;
  let hi = a.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const m = a[mid]!;
    if (m === x) return mid;
    if (m < x) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}

/** The mesh with a bin grid for point location (lhzn-blue streamlets' index, in local meters). */
export interface MeshIndex {
  tri: Uint32Array;
  /** Per triangle: x0, y0 and the inverse of its edge matrix (barycentric weights). */
  inv: Float64Array;
  /** Per triangle: the side (m) of the equilateral triangle of its area. */
  size: Float64Array;
  minX: number;
  minY: number;
  cell: number;
  nx: number;
  ny: number;
  /** CSR: bin b holds list[start[b] .. start[b+1]). */
  start: Int32Array;
  list: Int32Array;
}

export function buildIndex(x: ArrayLike<number>, y: ArrayLike<number>, tri: Uint32Array): MeshIndex {
  const t = tri.length / 3;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let q = 0; q < tri.length; q++) {
    const i = tri[q]!;
    minX = Math.min(minX, x[i]!);
    maxX = Math.max(maxX, x[i]!);
    minY = Math.min(minY, y[i]!);
    maxY = Math.max(maxY, y[i]!);
  }
  const inv = new Float64Array(t * 6);
  const size = new Float64Array(t);
  let area = 0;
  for (let k = 0; k < t; k++) {
    const i0 = tri[k * 3]!;
    const i1 = tri[k * 3 + 1]!;
    const i2 = tri[k * 3 + 2]!;
    const ax = x[i1]! - x[i0]!;
    const ay = y[i1]! - y[i0]!;
    const bx = x[i2]! - x[i0]!;
    const by = y[i2]! - y[i0]!;
    const det = ax * by - bx * ay;
    if (det === 0) inv.set([x[i0]!, y[i0]!, NaN, NaN, NaN, NaN], k * 6);
    else inv.set([x[i0]!, y[i0]!, by / det, -bx / det, -ay / det, ax / det], k * 6);
    area += Math.abs(det) / 2;
    size[k] = Math.sqrt((2 * Math.abs(det)) / Math.sqrt(3));
  }
  if (!t) [minX, minY, maxX, maxY] = [0, 0, 0, 0];
  // Bins about two triangles across on average, so a lookup tests a handful.
  const cell = Math.sqrt((area / Math.max(1, t)) * 2) || 1;
  const nx = Math.max(1, Math.ceil((maxX - minX) / cell));
  const ny = Math.max(1, Math.ceil((maxY - minY) / cell));
  const span = (k: number) => {
    const xs = [x[tri[k * 3]!]!, x[tri[k * 3 + 1]!]!, x[tri[k * 3 + 2]!]!];
    const ys = [y[tri[k * 3]!]!, y[tri[k * 3 + 1]!]!, y[tri[k * 3 + 2]!]!];
    return [
      Math.max(0, Math.floor((Math.min(...xs) - minX) / cell)),
      Math.min(nx - 1, Math.floor((Math.max(...xs) - minX) / cell)),
      Math.max(0, Math.floor((Math.min(...ys) - minY) / cell)),
      Math.min(ny - 1, Math.floor((Math.max(...ys) - minY) / cell)),
    ] as const;
  };
  const count = new Int32Array(nx * ny + 1);
  for (let k = 0; k < t; k++) {
    const [bx0, bx1, by0, by1] = span(k);
    for (let j = by0; j <= by1; j++) for (let i = bx0; i <= bx1; i++) count[j * nx + i + 1]!++;
  }
  for (let b = 0; b < nx * ny; b++) count[b + 1]! += count[b]!;
  const start = count.slice();
  const fill = count.slice();
  const list = new Int32Array(count[nx * ny]!);
  for (let k = 0; k < t; k++) {
    const [bx0, bx1, by0, by1] = span(k);
    for (let j = by0; j <= by1; j++) for (let i = bx0; i <= bx1; i++) list[fill[j * nx + i]!++] = k;
  }
  return { tri, inv, size, minX, minY, cell, nx, ny, start, list };
}

/** The triangle holding (px, py) and its barycentric weights in `w`, or -1; `hint` is tried first. */
export function locate(ix: MeshIndex, px: number, py: number, hint: number, w: Float64Array): number {
  const test = (k: number) => {
    const o = k * 6;
    const dx = px - ix.inv[o]!;
    const dy = py - ix.inv[o + 1]!;
    const w1 = ix.inv[o + 2]! * dx + ix.inv[o + 3]! * dy;
    const w2 = ix.inv[o + 4]! * dx + ix.inv[o + 5]! * dy;
    const w0 = 1 - w1 - w2;
    if (!(w0 >= -1e-9 && w1 >= -1e-9 && w2 >= -1e-9)) return false;
    w[0] = w0;
    w[1] = w1;
    w[2] = w2;
    return true;
  };
  if (hint >= 0 && hint * 6 < ix.inv.length && test(hint)) return hint;
  // The far edges belong to the last bins.
  const i = Math.min(ix.nx - 1, Math.floor((px - ix.minX) / ix.cell));
  const j = Math.min(ix.ny - 1, Math.floor((py - ix.minY) / ix.cell));
  if (!(i >= 0 && j >= 0)) return -1;
  const b = j * ix.nx + i;
  for (let q = ix.start[b]!; q < ix.start[b + 1]!; q++) if (test(ix.list[q]!)) return ix.list[q]!;
  return -1;
}

/**
 * Loads a track's field: field.json, then mesh.bin and the day files together. `base` is the track's folder
 * (`/tracks/<deployment>/<run>`); `ref` is `track.json`'s `current_field`.
 */
export async function loadCurrentField(base: string, ref: CurrentFieldRef): Promise<CurrentField> {
  if (ref.schema !== CURRENT_FIELD_SCHEMA) throw new Error(`unknown current field schema ${ref.schema}`);
  const dir = ref.file.includes("/") ? ref.file.slice(0, ref.file.lastIndexOf("/") + 1) : "";
  const get = async (name: string) => {
    const res = await fetch(resolve(`${base}/${name}`));
    if (!res.ok) throw new Error(`current field not available (${name}: ${res.status})`);
    return res;
  };
  const meta = (await (await get(ref.file)).json()) as CurrentFieldMeta;
  const files = [...new Set(meta.hours.map((h) => h.file))];
  const [mesh, ...days] = await Promise.all([meta.mesh.file, ...files].map(async (f) => (await get(dir + f)).arrayBuffer()));
  return new CurrentField(meta, mesh!, new Map(files.map((f, i) => [f, days[i]!])));
}
