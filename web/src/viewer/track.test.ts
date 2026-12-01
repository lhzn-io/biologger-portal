import { describe, expect, it } from "vitest";
import { elevationAt, type Dem } from "./dem";
import { hideColumns } from "../lib/hideColumns";
import { indexAt, parseTrack, strideIndices, toLatLon, type TrackManifest } from "./track";

function bundle(n: number): [TrackManifest, ArrayBuffer] {
  const names = ["t", "north_m", "east_m", "depth_m", "heading_deg", "pitch_deg", "roll_deg", "vedba"];
  const data = new Float32Array(names.length * n);
  for (let i = 0; i < n; i++) {
    data[i] = i; // t
    data[n + i] = i * 10; // north
    data[2 * n + i] = -i * 5; // east
    data[3 * n + i] = 100 + i; // depth
  }
  const manifest = {
    schema: "track-bundle-v1", deployment_id: "D", run_id: "R", track_model_used: "fix_pinned",
    origin: { lat: 35.534425, lon: -45.694675 }, fixes: [], t0: 1660358220, rate_hz: 1, count: n,
    columns: names.map((name, k) => ({ name, offset_bytes: k * n * 4 })),
    bounds: { lat: [35.53, 35.54], lon: [-45.70, -45.69], depth_m: [100, 100 + n] },
    provenance: { sim_git_commit: "x", sim_git_dirty: false },
  } as TrackManifest;
  return [manifest, data.buffer];
}

describe("track bundles", () => {
  it("reads column blocks by offset", () => {
    const [m, buf] = bundle(5);
    const tr = parseTrack(m, buf);
    expect(Array.from(tr.north)).toEqual([0, 10, 20, 30, 40]);
    expect(Array.from(tr.depth)).toEqual([100, 101, 102, 103, 104]);
    expect(tr.lat[0]).toBeCloseTo(35.534425, 9);
  });

  it("reads an odba column when the bundle has one", () => {
    const [m, buf] = bundle(3);
    expect(parseTrack(m, buf).odba).toBeNull();
    const withOdba = new Float32Array(9 * 3);
    withOdba.set(new Float32Array(buf));
    withOdba.set([0.5, 1.5, 2.5], 8 * 3);
    m.columns = [...m.columns, { name: "odba", offset_bytes: 8 * 3 * 4 }];
    expect(Array.from(parseTrack(m, withOdba.buffer).odba!)).toEqual([0.5, 1.5, 2.5]);
  });

  it("matches biologger-sim's equirectangular georeference", () => {
    // RED001 end fix from its bundle: north -2215.5589 m, east -14072.9444 m from the start fix.
    const [lat, lon] = toLatLon({ lat: 35.534425, lon: -45.694675 }, -2215.558913392904, -14072.944438191462);
    expect(lat).toBeCloseTo(35.5145, 6);
    expect(lon).toBeCloseTo(-45.8502, 6);
  });

  it("points a track without magnetometer heading along the fix-to-fix bearing", () => {
    const [m, buf] = bundle(4);
    new Float32Array(buf).fill(NaN, 4 * 4, 5 * 4); // heading column all NaN
    m.fixes = [
      { kind: "start", t: 0, time_utc: "", lat: 35.53, lon: -45.69 },
      { kind: "end", t: 3, time_utc: "", lat: 35.53, lon: -45.59 }, // due east
    ];
    const tr = parseTrack(m, buf);
    expect(tr.headingSource).toBe("fix bearing");
    expect(tr.heading[0]).toBeCloseTo(90, 3);
    expect(parseTrack(bundle(4)[0], bundle(4)[1]).headingSource).toBe("tag");
  });

  it("finds the nearest sample and strides", () => {
    const [m, buf] = bundle(100);
    const tr = parseTrack(m, buf);
    expect(indexAt(tr, m.t0 + 41.4)).toBe(41);
    expect(indexAt(tr, m.t0 + 41.6)).toBe(42);
    expect(indexAt(tr, m.t0 - 10)).toBe(0);
    const s = strideIndices(100, 10);
    expect(s[0]).toBe(0);
    expect(s[s.length - 1]).toBe(99);
  });
});

describe("DEM lookups", () => {
  it("interpolates between cell centers and returns NaN outside", () => {
    const dem = {
      meta: { width: 2, height: 2, bounds: [0, 0, 2, 2], dx: 1, dy: 1 },
      grid: new Float32Array([-100, -200, -300, -400]), // north row first
    } as unknown as Dem;
    expect(elevationAt(dem, 1.5, 0.5)).toBeCloseTo(-100); // center of the north-west cell
    expect(elevationAt(dem, 1, 1)).toBeCloseTo(-250); // middle of the four
    expect(Number.isNaN(elevationAt(dem, 5, 5))).toBe(true);
  });
});

describe("hideColumns", () => {
  it("keeps the columns readable but out of key enumeration", () => {
    const track = hideColumns({ count: 2, north: new Float32Array([1, 2]), current: { east: new Float32Array([3, 4]), donor: "x" } });
    expect(track.north[1]).toBe(2);
    expect(track.current.east[0]).toBe(3);
    expect(Object.keys(track)).toEqual(["count", "current"]);
    expect(Object.keys(track.current)).toEqual(["donor"]);
    const seen: string[] = [];
    for (const k in track) seen.push(k);
    expect(seen).toEqual(["count", "current"]);
  });
});

describe("track-bundle-v2", () => {
  // Two chunks across midnight UTC: 3 samples on the first day, 2 on the second, t restarting in each.
  const names = ["t", "north_m", "east_m", "depth_m", "heading_deg", "pitch_deg", "roll_deg", "vedba"];
  const block = (ts: number[], north: number[]) => {
    const n = ts.length;
    const data = new Float32Array(names.length * n);
    data.set(ts, 0);
    data.set(north, n);
    data.set(north.map((x) => 100 + x), 3 * n);
    return data.buffer;
  };
  const midnight = 1751155200; // 2025-06-29T00:00:00Z
  const manifest = {
    schema: "track-bundle-v2", deployment_id: "D", run_id: "R", track_model_used: "fix_pinned",
    origin: { lat: 35.534425, lon: -45.694675 }, fixes: [], t0: midnight - 3, rate_hz: 1, count: 5,
    columns: names.map((name) => ({ name })),
    data: {
      chunks: [
        { file: "samples/2025-06-28.f32", start: 0, count: 3, t0: midnight - 3, bytes: 96, sha256: "" },
        { file: "samples/2025-06-29.f32", start: 3, count: 2, t0: midnight, bytes: 64, sha256: "" },
      ],
    },
    bounds: { lat: [35.53, 35.54], lon: [-45.7, -45.69], depth_m: [100, 105] },
    provenance: { sim_git_commit: "x", sim_git_dirty: false },
  } as unknown as TrackManifest;

  it("joins the chunks and puts t back on one clock", () => {
    const tr = parseTrack(manifest, [block([0, 1, 2], [0, 1, 2]), block([0, 1], [3, 4])]);
    expect(Array.from(tr.t)).toEqual([0, 1, 2, 3, 4]);
    expect(tr.t).toBeInstanceOf(Float64Array);
    expect(Array.from(tr.north)).toEqual([0, 1, 2, 3, 4]);
    expect(Array.from(tr.depth)).toEqual([100, 101, 102, 103, 104]);
    expect(indexAt(tr, midnight + 1)).toBe(4);
  });

  it("refuses chunks that do not match the manifest", () => {
    expect(() => parseTrack(manifest, [block([0, 1, 2], [0, 1, 2])])).toThrow(/disagree/);
  });

  it("keeps one-second steps past 194 days", () => {
    // Float32 seconds since one start step by 2 s after 2**24 s; per-chunk t0 keeps them exact.
    const late = midnight + 200 * 86400;
    const m = { ...manifest, t0: midnight, count: 2, data: { chunks: [{ ...manifest.data!.chunks![0]!, start: 0, count: 2, t0: late, bytes: 64 }] } } as TrackManifest;
    const tr = parseTrack(m, [block([0, 1], [0, 1])]);
    expect(tr.t[1]! - tr.t[0]!).toBe(1);
    expect(tr.t[0]).toBe(200 * 86400);
  });
});
