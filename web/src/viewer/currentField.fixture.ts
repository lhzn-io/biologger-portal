/**
 * Writes `current-field-v1` files from plain arrays, for tests: the inverse of `CurrentField`'s reader.
 */
import type { CurrentFieldMeta } from "./currentField";

export interface FixtureHour {
  t: number;
  /** Mesh triangles kept this hour. */
  elements: number[];
  k0: number;
  k1: number;
  /** Element values (m/s), element-major per kept layer; NaN for missing. */
  u: number[];
  v: number[];
  /** Surface elevation (m) per kept node (the unique corners of `elements`, ascending); 0 when left out. */
  zeta?: number[];
}

export interface FixtureSpec {
  east: number[];
  north: number[];
  h: number[];
  /** Sigma at layer centers, node-major; layers = siglay.length / nodes. */
  siglay: number[];
  triangles: [number, number, number][];
  hours: FixtureHour[];
}

const MISSING = -32768;

export function encodeCurrentField(spec: FixtureSpec): { meta: CurrentFieldMeta; mesh: ArrayBuffer; days: Map<string, ArrayBuffer> } {
  const N = spec.east.length;
  const K = spec.siglay.length / N;
  const M = spec.triangles.length;
  const mesh = new ArrayBuffer((3 * N + N * K + 3 * M) * 4);
  const f = new Float32Array(mesh, 0, 3 * N + N * K);
  f.set(spec.east, 0);
  f.set(spec.north, N);
  f.set(spec.h, 2 * N);
  f.set(spec.siglay, 3 * N);
  new Uint32Array(mesh, (3 * N + N * K) * 4, 3 * M).set(spec.triangles.flat());
  const blocks: Uint8Array[] = [];
  let offset = 0;
  const hours = spec.hours.map((hr) => {
    const nodes = [...new Set(hr.elements.flatMap((e) => spec.triangles[e]!))].sort((a, b) => a - b);
    const ne = hr.elements.length;
    const nn = nodes.length;
    const nk = hr.k1 - hr.k0 + 1;
    const raw = (ne + nn) * 4 + 2 * ne * nk * 2 + nn * 2;
    const size = Math.ceil(raw / 4) * 4;
    const buf = new ArrayBuffer(size);
    new Uint32Array(buf, 0, ne).set(hr.elements);
    new Uint32Array(buf, ne * 4, nn).set(nodes);
    const i16 = (x: number) => (Number.isFinite(x) ? Math.round(x * 1000) : MISSING);
    const o = (ne + nn) * 4;
    new Int16Array(buf, o, ne * nk).set(hr.u.map(i16));
    new Int16Array(buf, o + ne * nk * 2, ne * nk).set(hr.v.map(i16));
    new Int16Array(buf, o + 2 * ne * nk * 2, nn).set(nodes.map((_, j) => i16(hr.zeta?.[j] ?? 0)));
    blocks.push(new Uint8Array(buf));
    const meta = { t: hr.t, file: "day.bin", offset, elements: ne, nodes: nn, k0: hr.k0, k1: hr.k1 };
    offset += size;
    return meta;
  });
  const day = new Uint8Array(offset);
  let at = 0;
  for (const b of blocks) {
    day.set(b, at);
    at += b.length;
  }
  const meta: CurrentFieldMeta = {
    schema: "current-field-v1",
    model: { source: "necofs", label: "NECOFS (FVCOM GOM7)", credit: "NECOFS/UMASSD" },
    store_schema: "volume-v1",
    radius_m: 3000,
    layers: K,
    missing_int16: MISSING,
    mesh: { file: "mesh.bin", nodes: N, triangles: M },
    hours,
  };
  return { meta, mesh, days: new Map([["day.bin", day.buffer]]) };
}

/**
 * A square grid of `n` x `n` cells of `size` m, each split into two triangles, from (x0, y0); water `depth` m deep
 * everywhere unless `depthAt` gives one per node; `layers` evenly spaced sigma layers. Every triangle is kept, with
 * the element current from `flow(x, y, k)` at its centroid for each layer.
 */
export function gridField(opts: {
  n: number;
  size: number;
  x0?: number;
  y0?: number;
  depth?: number;
  depthAt?: (x: number, y: number) => number;
  layers?: number;
  hours?: number[];
  flow: (x: number, y: number, k: number, t: number) => [number, number];
}): FixtureSpec {
  const { n, size } = opts;
  const x0 = opts.x0 ?? 0;
  const y0 = opts.y0 ?? 0;
  const K = opts.layers ?? 1;
  const east: number[] = [];
  const north: number[] = [];
  const h: number[] = [];
  const siglay: number[] = [];
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const x = x0 + i * size;
      const y = y0 + j * size;
      east.push(x);
      north.push(y);
      h.push(opts.depthAt ? opts.depthAt(x, y) : (opts.depth ?? 100));
      for (let k = 0; k < K; k++) siglay.push(-(k + 0.5) / K);
    }
  const c = (j: number, i: number) => j * (n + 1) + i;
  const triangles: [number, number, number][] = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) triangles.push([c(j, i), c(j, i + 1), c(j + 1, i + 1)], [c(j, i), c(j + 1, i + 1), c(j + 1, i)]);
  const hours = (opts.hours ?? [0]).map((t) => {
    const u: number[] = [];
    const v: number[] = [];
    triangles.forEach((tr) => {
      const cx = (east[tr[0]]! + east[tr[1]]! + east[tr[2]]!) / 3;
      const cy = (north[tr[0]]! + north[tr[1]]! + north[tr[2]]!) / 3;
      for (let k = 0; k < K; k++) {
        const [a, b] = opts.flow(cx, cy, k, t);
        u.push(a);
        v.push(b);
      }
    });
    return { t, elements: triangles.map((_, k) => k), k0: 0, k1: K - 1, u, v };
  });
  return { east, north, h, siglay, triangles, hours };
}
