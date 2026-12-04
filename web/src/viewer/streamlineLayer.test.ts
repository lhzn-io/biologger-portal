import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CurrentField } from "./currentField";
import { encodeCurrentField, gridField } from "./currentField.fixture";
import { LINE_ALPHA, StreamlineLayer, tailWidths } from "./streamlineLayer";
import { parseTrack, type TrackManifest } from "./track";

const T0 = 1660358220;
const BASE = ["t", "north_m", "east_m", "depth_m", "heading_deg", "pitch_deg", "roll_deg", "vedba"];

/** A 1 Hz track northward at 1 m/s and 20 m deep, `n` samples. */
function track(n: number) {
  const data = new Float32Array(BASE.length * n);
  for (let i = 0; i < n; i++) {
    data[i] = i;
    data[n + i] = i;
    data[3 * n + i] = 20;
  }
  const manifest = {
    schema: "track-bundle-v1", deployment_id: "D", run_id: "R", track_model_used: "dead_reckoning",
    origin: { lat: 41.5, lon: -70.6 }, fixes: [], t0: T0, rate_hz: 1, count: n,
    columns: BASE.map((name, k) => ({ name, offset_bytes: k * n * 4 })),
    bounds: { lat: [41.5, 41.52], lon: [-70.6, -70.6], depth_m: [20, 20] },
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

  it("draws faint lines across the track at the current's angle, at the arrows' spacing", () => {
    const layer = new StreamlineLayer(tr, field(), 1, null, idx);
    layer.update(1, 1, view(), SIZE, 0, true);
    const lines = layer.group.children.find((o) => o instanceof THREE.LineSegments) as THREE.LineSegments;
    expect((lines.material as THREE.LineBasicMaterial).opacity).toBe(LINE_ALPHA);
    expect(LINE_ALPHA).toBe(0.15);
    const pos = lines.geometry.getAttribute("position") as THREE.BufferAttribute;
    // At 1 scene unit per pixel the spacing is 100 m: 18 lines from 50 m north, each 90 m across.
    const zs = new Set<number>();
    let minX = Infinity;
    let maxX = -Infinity;
    for (let k = 0; k < pos.count; k++) {
      zs.add(Math.round(pos.getZ(k)));
      expect(pos.getY(k)).toBe(-20);
      minX = Math.min(minX, pos.getX(k));
      maxX = Math.max(maxX, pos.getX(k));
    }
    expect([...zs].sort((a, b) => b - a)).toEqual(Array.from({ length: 18 }, (_, k) => -(50 + 100 * k)));
    expect(minX).toBeCloseTo(-45, 6);
    expect(maxX).toBeCloseTo(45, 6);
  });

  it("reaches further into the field with a reach in cells, and back again", () => {
    const layer = new StreamlineLayer(tr, field(), 1, null, idx);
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
    expect(span()).toEqual({ lines: 18, maxX: expect.closeTo(45, 6) });
    // Triangles are halves of 100 m squares: one cell more reaches past 45 m; two cells further still.
    layer.setReach(1);
    layer.update(1, 1, view(), SIZE, 0, true);
    const one = span();
    expect(one.lines).toBe(18); // parallel lines 100 m apart never come within half a spacing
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
    // Scene x and z as screen px: the line seeded 150 m north runs along z = -150.
    const flat = (p: THREE.Vector3): [number, number, number] => [p.x, p.z, 1];
    const hit = layer.hit(flat, 10, -152, 1);
    expect(hit?.line.i).toBe(150);
    expect(hit?.step).toBe(100);
    expect(hit?.line.speed).toBeCloseTo(0.3, 3);
    expect(layer.hit(flat, 200, -152, 1)).toBeNull();
  });

  it("tapers the tails from 0.4 to 2.6 px in four segments", () => {
    expect(tailWidths().map((w) => Number(w.toFixed(3)))).toEqual([0.4, 1.133, 1.867, 2.6]);
  });
});
