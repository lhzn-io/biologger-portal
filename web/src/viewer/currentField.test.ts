import { describe, expect, it } from "vitest";
import { averageToNodes, buildIndex, CurrentField, locate } from "./currentField";
import { encodeCurrentField, gridField, type FixtureSpec } from "./currentField.fixture";

const field = (spec: FixtureSpec) => {
  const { meta, mesh, days } = encodeCurrentField(spec);
  return new CurrentField(meta, mesh, days);
};

describe("locate", () => {
  // Two triangles over the unit square, split along its diagonal.
  const ix = buildIndex([0, 10, 10, 0], [0, 0, 10, 10], Uint32Array.from([0, 1, 2, 0, 2, 3]));
  const w = new Float64Array(3);

  it("finds the triangle and its barycentric weights", () => {
    expect(locate(ix, 8, 2, -1, w)).toBe(0);
    // (8, 2) = 0.2 * (0,0) + 0.6 * (10,0) + 0.2 * (10,10)
    expect([...w].map((x) => Number(x.toFixed(9)))).toEqual([0.2, 0.6, 0.2]);
    expect(locate(ix, 2, 8, -1, w)).toBe(1);
    expect(w[0]! + w[1]! + w[2]!).toBeCloseTo(1, 12);
    // (2, 8) = 0.2 * (0,0) + 0.2 * (10,10) + 0.6 * (0,10)
    expect([...w].map((x) => Number(x.toFixed(9)))).toEqual([0.2, 0.2, 0.6]);
  });

  it("gives the weights of a vertex and an edge", () => {
    expect(locate(ix, 10, 0, -1, w)).toBe(0);
    expect([...w].map((x) => Number(x.toFixed(9)))).toEqual([0, 1, 0]);
    expect(locate(ix, 5, 5, -1, w)).toBeGreaterThanOrEqual(0);
    expect(w[0]).toBeCloseTo(0.5, 9);
  });

  it("returns -1 off the mesh, and ignores a wrong hint", () => {
    expect(locate(ix, -1, 5, -1, w)).toBe(-1);
    expect(locate(ix, 5, 11, 0, w)).toBe(-1);
    expect(locate(ix, 2, 8, 0, w)).toBe(1);
  });
});

describe("averageToNodes", () => {
  it("averages element values to their corners, leaving out NaN", () => {
    // Elements 0 and 1 share nodes 0 and 2; two layers each.
    const corners = [0, 1, 2, 0, 2, 3];
    const eu = [1, 10, 3, NaN];
    const ev = [2, 20, 4, NaN];
    const { u, v } = averageToNodes(eu, ev, corners, 4, 2);
    // Node 0, layer 0: (1 + 3) / 2; layer 1: element 1 is missing, so element 0 alone.
    expect(u[0]).toBe(2);
    expect(u[1]).toBe(10);
    expect(v[1]).toBe(20);
    // Node 1 is only in element 0; node 3 only in element 1, whose layer 1 is missing.
    expect(u[2]).toBe(1);
    expect(u[6]).toBe(3);
    expect(Number.isNaN(u[7])).toBe(true);
    expect(Number.isNaN(v[7])).toBe(true);
  });
});

describe("CurrentField.cellAt and cellSize", () => {
  it("gives the triangle at a point and its size as the side of an equilateral triangle of its area", () => {
    const f = field(gridField({ n: 10, size: 100, flow: () => [0.1, 0] }));
    const k = f.cellAt(437, 512);
    expect(k).toBeGreaterThanOrEqual(0);
    // Half of a 100 m square: 5000 m2, the area of an equilateral triangle 107.46 m on a side.
    expect(f.cellSize(k)).toBeCloseTo(Math.sqrt(20000 / Math.sqrt(3)), 6);
    expect(f.cellAt(-50, 512)).toBe(-1);
    expect(f.cellSize(-1)).toBeNaN();
  });
});

describe("CurrentField.sample", () => {
  it("reproduces a linear field inside the mesh", () => {
    const f = field(gridField({ n: 10, size: 100, flow: (x, y) => [0.001 * x - 0.2, 0.0005 * y] }));
    const s = f.sample(437, 512, 10, 0)!;
    expect(s.u).toBeCloseTo(0.237, 2);
    expect(s.v).toBeCloseTo(0.256, 2);
  });

  it("is linear in depth between layer centers and holds the nearest layer beyond them", () => {
    // Four layers in 100 m of water: centers at -12.5, -37.5, -62.5 and -87.5 m; u = 0.1, 0.2, 0.3, 0.4 m/s.
    const f = field(gridField({ n: 4, size: 100, layers: 4, flow: (_x, _y, k) => [0.1 * (k + 1), 0] }));
    expect(f.sample(150, 150, 25, 0)!.u).toBeCloseTo(0.15, 6);
    expect(f.sample(150, 150, 50, 0)!.u).toBeCloseTo(0.25, 6);
    expect(f.sample(150, 150, 2, 0)!.u).toBeCloseTo(0.1, 6);
    expect(f.sample(150, 150, 95, 0)!.u).toBeCloseTo(0.4, 6);
  });

  it("places layer centers with the surface elevation", () => {
    const spec = gridField({ n: 2, size: 100, layers: 2, flow: (_x, _y, k) => [k, 0] });
    // zeta 20 m: the column is 120 m, centers at +20 - 30 = -10 m and +20 - 90 = -70 m.
    spec.hours[0]!.zeta = Array(9).fill(20);
    const f = field(spec);
    expect(f.sample(50, 50, 40, 0)!.u).toBeCloseTo(0.5, 6);
    expect(f.sample(50, 50, 10, 0)!.u).toBeCloseTo(0, 6);
  });

  it("is linear between hours and holds half an hour past the ends", () => {
    const f = field(gridField({ n: 2, size: 100, hours: [0, 3600], flow: (_x, _y, _k, t) => [t === 0 ? 0.1 : 0.3, 0] }));
    expect(f.sample(50, 50, 1, 900)!.u).toBeCloseTo(0.15, 6);
    expect(f.sample(50, 50, 1, 3600 + 1700)!.u).toBeCloseTo(0.3, 6);
    expect(f.sample(50, 50, 1, -1900)).toBeNull();
    expect(f.span).toEqual([0, 3600]);
  });

  it("has no value off the mesh, off the kept cells, or below the seafloor", () => {
    const spec = gridField({ n: 2, size: 100, depth: 50, flow: () => [0.2, 0] });
    spec.hours[0]!.elements = [0, 1];
    spec.hours[0]!.u = [0.2, 0.2];
    spec.hours[0]!.v = [0, 0];
    const f = field(spec);
    expect(f.sample(60, 20, 10, 0)).not.toBeNull();
    expect(f.sample(150, 150, 10, 0)).toBeNull(); // a mesh cell not kept this hour
    expect(f.sample(-10, 20, 10, 0)).toBeNull(); // off the mesh
    expect(f.sample(60, 20, 51, 0)).toBeNull(); // below the seafloor
  });

  it("gives no value in a triangle whose corner has none", () => {
    const spec = gridField({ n: 1, size: 100, flow: () => [0.2, 0] });
    spec.hours[0]!.u = [0.2, NaN];
    spec.hours[0]!.v = [0, NaN];
    const f = field(spec);
    // Triangle 0's corners 0 and 3 are shared with triangle 1, so they keep triangle 0's value; corner 1 is its own.
    expect(f.sample(90, 5, 1, 0)!.u).toBeCloseTo(0.2, 6);
    // Triangle 1's corner 2 (the top left) is only in triangle 1, which is missing.
    expect(f.sample(5, 90, 1, 0)).toBeNull();
  });

  it("rejects a file of another schema", () => {
    const { meta, mesh, days } = encodeCurrentField(gridField({ n: 1, size: 1, flow: () => [0, 0] }));
    expect(() => new CurrentField({ ...meta, schema: "current-field-v0" }, mesh, days)).toThrow(/schema/);
  });

  it("names the upstream collection, file date and retrieval time when the field records them", () => {
    const { meta, mesh, days } = encodeCurrentField(gridField({ n: 1, size: 1, flow: () => [0, 0] }));
    expect(new CurrentField(meta, mesh, days).provenance).toBeNull();
    const withModel = (extra: object) => new CurrentField({ ...meta, model: { ...meta.model, ...extra } }, mesh, days).provenance;
    expect(
      withModel({
        product: ["necofs_seaplan_hindcast"],
        collection: ["Seaplan_33_Hindcast_v1"],
        modified_utc: ["2026-02-18T21:39:47+00:00", "2026-02-18T21:39:47+00:00"],
        retrieved_utc: ["2026-12-07T14:50:24+00:00", "2026-12-07T15:01:00+00:00"],
      }),
    ).toBe("Seaplan_33_Hindcast_v1, file written 2026-02-18, retrieved 2026-12-07 15:01 UTC");
    expect(
      withModel({
        product: ["necofs_history", "necofs_gom7_archive"],
        collection: ["necofs_history", "NECOFS_GOM"],
        modified_utc: ["2025-08-28T14:09:42+00:00", "2025-12-10T17:43:23+00:00"],
        retrieved_utc: ["2026-12-07T15:02:04+00:00", "2026-12-07T16:38:33+00:00"],
      }),
    ).toBe("necofs_history+NECOFS_GOM, files written 2025-08-28 to 2025-12-10, retrieved 2026-12-07 16:38 UTC");
  });

  it("falls back to the product id for fields exported before the collection was recorded", () => {
    const { meta, mesh, days } = encodeCurrentField(gridField({ n: 1, size: 1, flow: () => [0, 0] }));
    const withModel = (extra: object) => new CurrentField({ ...meta, model: { ...meta.model, ...extra } }, mesh, days).provenance;
    expect(withModel({ product: "necofs_history", retrieved_utc: "2026-11-25T14:03:27Z" })).toBe("necofs_history, retrieved 2026-11-25 14:03 UTC");
    expect(
      withModel({ product: ["necofs_history", "necofs_gom7_archive"], retrieved_utc: ["2026-11-25T14:03:00+00:00", "2026-12-07T14:29:24+00:00"] }),
    ).toBe("necofs_history+necofs_gom7_archive, retrieved 2026-12-07 14:29 UTC");
  });
});
