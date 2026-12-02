/**
 * The thermoclines in the 3D view: a flat translucent disk at each layer's depth (as the strip's lines give it at the
 * cursor time), 1 km across the water under the animal, and a dashed ring where the profile nearest the cursor
 * reaches the temperature scale's chosen middle (the isotherm). Neutral gray, so it never reads as a track color.
 */
import * as THREE from "three";
import { isothermDepth, layerDepths, transitNear } from "./thermocline";
import { timeOf, type Track } from "./track";

/** Disk radius (m): local to the animal, not a field over the region. */
export const DISK_RADIUS_M = 1000;
const SEGMENTS = 96;

function ring(radius: number, color: string, dashed: boolean): THREE.LineLoop {
  const pts = Array.from({ length: SEGMENTS }, (_, k) => {
    const a = (k / SEGMENTS) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius);
  });
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = dashed
    ? new THREE.LineDashedMaterial({ color, dashSize: radius / 12, gapSize: radius / 18, transparent: true, opacity: 0.9 })
    : new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.7 });
  const loop = new THREE.LineLoop(geo, mat);
  if (dashed) loop.computeLineDistances();
  return loop;
}

function disk(radius: number, color: string, opacity: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(radius, SEGMENTS),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

export class ThermoclineLayer {
  readonly group = new THREE.Group();
  private readonly layers: THREE.Group[];
  private readonly isotherm: THREE.Group;

  constructor(
    private readonly track: Track,
    /** Scene units per meter. */
    private readonly unit: number,
  ) {
    const r = DISK_RADIUS_M * unit;
    this.layers = [0, 1].map(() => {
      const g = new THREE.Group();
      g.add(disk(r, "#cbd5e1", 0.14), ring(r, "#cbd5e1", false));
      g.renderOrder = 2;
      this.group.add(g);
      return g;
    });
    this.isotherm = new THREE.Group();
    this.isotherm.add(disk(r, "#fde68a", 0.06), ring(r, "#fde68a", true));
    this.group.add(this.isotherm);
    this.group.visible = false;
  }

  /**
   * Place the disks under the animal at `at` (fractional sample index), at `x`, `z` in scene units, with the
   * vertical exaggeration; `iso` is the isotherm temperature (degC) or null for none.
   */
  update(on: boolean, at: number, x: number, z: number, exag: number, iso: number | null): void {
    this.group.visible = on;
    if (!on) return;
    const i = Math.max(0, Math.min(this.track.count - 1, Math.round(at)));
    ([0, 1] as const).forEach((k) => {
      const d = layerDepths(this.track, k)[i]!;
      const g = this.layers[k]!;
      g.visible = Number.isFinite(d);
      if (g.visible) g.position.set(x, -d * exag * this.unit, z);
    });
    const tr = iso == null ? null : transitNear(this.track, timeOf(this.track, i));
    const d = tr && iso != null ? isothermDepth(tr, iso) : null;
    this.isotherm.visible = d != null;
    if (d != null) this.isotherm.position.set(x, -d * exag * this.unit, z);
  }
}
