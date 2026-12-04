import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CurrentField } from "./currentField";
import { encodeCurrentField, gridField } from "./currentField.fixture";
import { LINE_ALPHA, StreamlineLayer, tailWidths } from "./streamlineLayer";
import { parseTrack, type TrackManifest } from "./track";

const T0 = 1660358220;
const BASE = ["t", "north_m", "east_m", "depth_m", "heading_deg", "pitch_deg", "roll_deg", "vedba"];

/** Depth (m) at second i: dives from 10 to 90 m and back at 0.5 m/s, one every 320 s. */
const dive = (i: number) => {
  const q = i % 320;
  return 10 + (q <= 160 ? q / 2 : (320 - q) / 2);
};

/** A 1 Hz track northward at 1 m/s, `n` samples, at depth `depth(i)`. */
function track(n: number, depth: (i: number) => number = () => 20) {
  const data = new Float32Array(BASE.length * n);
  for (let i = 0; i < n; i++) {
    data[i] = i;
    data[n + i] = i;
    data[3 * n + i] = depth(i);
  }
  const manifest = {
    schema: "track-bundle-v1", deployment_id: "D", run_id: "R", track_model_used: "dead_reckoning",
    origin: { lat: 41.5, lon: -70.6 }, fixes: [], t0: T0, rate_hz: 1, count: n,
    columns: BASE.map((name, k) => ({ name, offset_bytes: k * n * 4 })),
    bounds: { lat: [41.5, 41.52], lon: [-70.6, -70.6], depth_m: [0, 100] },
    provenance: { sim_git_commit: "x", sim_git_dirty: false },
  } as unknown as TrackManifest;
  return parseTrack(manifest, data.buffer);
}

/** Water 100 m deep from -1 km to 2 km east and -0.5 km to 2.5 km north, flowing east at 0.3 m/s. */
function field() {
  const spec = gridField({ n: 30, size: 100, x0: -1000, y0: -500, hours: [T0, T0 + 3600], flow: () => [0.3, 0] });
  const { meta, mesh, days } = encodeCurrentField(spec);
  return new CurrentField(meta, mesh, days);
}

function view() {
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1e5);
  camera.position.set(0, 2500, -900);
  camera.lookAt(0, -20, -900);
  camera.updateMatrixWorld();
  return camera;
}

const SIZE = { w: 800, h: 800 };

describe("StreamlineLayer", () => {
  const tr = track(1800);
  const idx = Array.from({ length: tr.count }, (_, i) => i);

  it("draws faint lines across the track at the current's angle, one per hour where no depth level is crossed", () => {
    const layer = new StreamlineLayer(track(7300), field(), 1, null, Array.from({ length: 7300 }, (_, i) => i));
    layer.update(1, 1, view(), SIZE, 0, true);
    const lines = layer.group.children.find((o) => o instanceof THREE.LineSegments) as THREE.LineSegments;
    expect((lines.material as THREE.LineBasicMaterial).opacity).toBe(LINE_ALPHA);
    expect(LINE_ALPHA).toBe(0.15);
    const pos = lines.geometry.getAttribute("position") as THREE.BufferAttribute;
    // At 20 m the track crosses no 25 m level: lines at the start and every hour, 0, 3600 and 7200 m north (the
    // field ends 2.5 km north, so the last two have no water). Each reaches 0.45 of the 100 m spacing each way.
    const zs = new Set<number>();
    let minX = Infinity;
    let maxX = -Infinity;
    for (let k = 0; k < pos.count; k++) {
      zs.add(Math.round(pos.getZ(k)));
      expect(pos.getY(k)).toBe(-20);
      minX = Math.min(minX, pos.getX(k));
      maxX = Math.max(maxX, pos.getX(k));
    }
    expect([...zs].map(Math.abs)).toEqual([0]);
    expect(minX).toBeCloseTo(-45, 6);
    expect(maxX).toBeCloseTo(45, 6);
  });

  it("starts a line at each 25 m level a dive crosses, at the animal's depth there", () => {
    const tr = track(320, dive);
    const layer = new StreamlineLayer(tr, field(), 1, null, Array.from({ length: 320 }, (_, i) => i));
    layer.update(1, 1, view(), SIZE, 0, true);
    const hits = new Map<number, number>();
    const flat = (p: THREE.Vector3): [number, number, number] => [p.x, p.z, 1];
    // From 10 m at the start, down through 25, 50 and 75 m at seconds 30, 80 and 130, up through them at 190, 240, 290.
    for (const i of [0, 30, 80, 130, 190, 240, 290]) {
      const hit = layer.hit(flat, 10, -i - 2, 1);
      if (hit) hits.set(hit.line.i, hit.line.depth);
    }
    expect([...hits]).toEqual([
      [0, 10],
      [30, 25],
      [80, 50],
      [130, 75],
      [190, 75],
      [240, 50],
      [290, 25],
    ]);
  });

  it("draws only the lines within an hour of the cursor", () => {
    const n = 4 * 3600;
    const layer = new StreamlineLayer(track(n), field(), 1, null, Array.from({ length: n }, (_, i) => i));
    const drawn = (cursor: number | null) => {
      layer.update(1, 1, view(), SIZE, 0, true, cursor);
      const lines = layer.group.children.find((o) => o instanceof THREE.LineSegments && o.visible) as THREE.LineSegments;
      return lines.geometry.drawRange.count;
    };
    // Hourly lines at 0, 3600, ... m north; only the first lies in the field's water, so the window decides
    // whether it shows.
    expect(drawn(null)).toBeGreaterThan(0);
    expect(drawn(1800)).toBeGreaterThan(0);
    expect(drawn(3600)).toBeGreaterThan(0);
    expect(drawn(3 * 3600)).toBe(0);
  });

  it("reaches further into the field with a reach in cells, and back again", () => {
    // Lines start at 0 m north (20 m deep) and at 150 m north, where the track steps down across 25 m; the line at
    // 0 m lies on a row of cell edges, the one at 150 m inside a row of cells.
    const layer = new StreamlineLayer(track(1800, (i) => (i < 150 ? 20 : 30)), field(), 1, null, idx);
    const span = () => {
      const lines = layer.group.children.find((o) => o instanceof THREE.LineSegments && o.visible) as THREE.LineSegments;
      const pos = lines.geometry.getAttribute("position") as THREE.BufferAttribute;
      const zs = new Set<number>();
      let maxX = -Infinity;
      for (let k = 0; k < pos.count; k++) {
        zs.add(Math.round(pos.getZ(k)));
        maxX = Math.max(maxX, pos.getX(k));
      }
      return { lines: zs.size, maxX };
    };
    layer.update(1, 1, view(), SIZE, 0, true);
    expect(span()).toEqual({ lines: 2, maxX: expect.closeTo(45, 6) });
    // Triangles are halves of 100 m squares: one cell more reaches past 45 m; two cells further still.
    layer.setReach(1);
    layer.update(1, 1, view(), SIZE, 0, true);
    const one = span();
    expect(one.lines).toBe(2); // 150 m apart, never within half a spacing
    expect(one.maxX).toBeGreaterThan(45);
    layer.setReach(2);
    layer.update(1, 1, view(), SIZE, 0, true);
    expect(span().maxX).toBeGreaterThan(one.maxX);
    expect(layer.group.children.filter((o) => o instanceof THREE.LineSegments)).toHaveLength(1);
    layer.setReach(0);
    layer.update(1, 1, view(), SIZE, 0, true);
    expect(span().maxX).toBeCloseTo(45, 6);
  });

  it("scales the lines with the exaggeration", () => {
    const layer = new StreamlineLayer(tr, field(), 1, null, idx);
    layer.update(3, 1, view(), SIZE, 0, true);
    const lines = layer.group.children.find((o) => o instanceof THREE.LineSegments && o.visible)!;
    expect(lines.scale.y).toBe(3);
  });

  it("builds the marks each frame: still under `still`, moving on the clock otherwise", () => {
    const layer = new StreamlineLayer(tr, field(), 1, null, idx);
    const cam = view();
    const marks = layer.group.children.find((o) => o instanceof THREE.Mesh) as THREE.Mesh;
    const snap = () => {
      const n = marks.geometry.drawRange.count;
      const p = marks.geometry.getAttribute("position") as THREE.BufferAttribute;
      return Array.from((p.array as Float32Array).slice(0, n * 3));
    };
    layer.update(1, 1, cam, SIZE, 0.016, true);
    const a = snap();
    expect(a.length).toBeGreaterThan(0);
    layer.update(1, 1, cam, SIZE, 0.5, true);
    expect(snap()).toEqual(a);
    layer.update(1, 1, cam, SIZE, 0.05, false);
    expect(snap()).not.toEqual(a);
    const colors = marks.geometry.getAttribute("color") as THREE.BufferAttribute;
    expect(colors.itemSize).toBe(4);
  });

  it("finds the line under the pointer", () => {
    const layer = new StreamlineLayer(tr, field(), 1, null, idx);
    layer.update(1, 1, view(), SIZE, 0, true);
    // Scene x and z as screen px: the line seeded at the start runs along z = 0.
    const flat = (p: THREE.Vector3): [number, number, number] => [p.x, p.z, 1];
    const hit = layer.hit(flat, 10, -2, 1);
    expect(hit?.line.i).toBe(0);
    expect(hit?.step).toBe(100);
    expect(hit?.line.speed).toBeCloseTo(0.3, 3);
    expect(layer.hit(flat, 200, -2, 1)).toBeNull();
  });

  it("tapers the tails from 0.4 to 2.6 px in four segments", () => {
    expect(tailWidths().map((w) => Number(w.toFixed(3)))).toEqual([0.4, 1.133, 1.867, 2.6]);
  });
});
