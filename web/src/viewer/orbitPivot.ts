import * as THREE from "three";

/**
 * Radius of the circle around the aim point that the orbit point is taken from, as a fraction of half the view's
 * height (0.12 is 6% of the height).
 */
export const PICK_RADIUS = 0.12;
/** The animal is the orbit point whenever it lies within this radius of the aim point (same units). */
export const FISH_RADIUS = 3 * PICK_RADIUS;
/**
 * With no track point inside PICK_RADIUS, the animal's screen distance from the aim point is multiplied by this before
 * it is compared with the track points' distances.
 */
export const FISH_WEIGHT = 1 / 3;

/**
 * The orbit point for a view, among `lines` (flat x, y, z arrays in scene units, one per track, as the track lines are
 * drawn) and the animal at `fish`; `aim` is a point of the view in normalized device coordinates (its center by
 * default). Screen distances are in half view heights.
 *
 * - The animal, when it lies within FISH_RADIUS of the aim point.
 * - Otherwise, of the track points within PICK_RADIUS of the aim point, the one nearest the camera. A circle that
 *   slides over the track as the view pans then picks the track from near to far, and a stretch of track far away that
 *   lies behind the aim point on screen does not win over a near one just beside it.
 * - With no track point in that circle, the point whose projection lies nearest the aim point (the animal's distance
 *   weighted by FISH_WEIGHT): one in view if any, or else the nearest in front of the camera, so a view panned off the
 *   track still turns about the track.
 *
 * Null when every point is behind the camera. The terrain is never a candidate.
 */
export function trackPivot(
  camera: THREE.Camera,
  lines: ArrayLike<number>[],
  fish: THREE.Vector3 | null = null,
  aim: { x: number; y: number } = { x: 0, y: 0 },
): THREE.Vector3 | null {
  const aspect = (camera as THREE.PerspectiveCamera).aspect || 1;
  const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
  const p = new THREE.Vector3();
  let near: THREE.Vector3 | null = null;
  let nearD = Infinity;
  let inView: THREE.Vector3 | null = null;
  let inViewD = Infinity;
  let ahead: THREE.Vector3 | null = null;
  let aheadD = Infinity;
  // The screen distance from the aim point, or NaN behind the camera, beyond the far plane, or not a number.
  const screen = (x: number, y: number, z: number) => {
    p.set(x, y, z).project(camera);
    if (!(p.z > -1 && p.z < 1)) return NaN;
    return Math.hypot((p.x - aim.x) * aspect, p.y - aim.y);
  };
  const consider = (x: number, y: number, z: number, d: number) => {
    if (Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1) {
      if (d < inViewD) {
        inViewD = d;
        inView = new THREE.Vector3(x, y, z);
      }
    } else if (d < aheadD) {
      aheadD = d;
      ahead = new THREE.Vector3(x, y, z);
    }
  };
  if (fish && screen(fish.x, fish.y, fish.z) <= FISH_RADIUS) return fish.clone();
  for (const pos of lines) {
    for (let k = 0; k + 2 < pos.length; k += 3) {
      const x = pos[k]!;
      const y = pos[k + 1]!;
      const z = pos[k + 2]!;
      const d = screen(x, y, z);
      if (!(d >= 0)) continue;
      if (d <= PICK_RADIUS) {
        const r = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
        if (r < nearD) {
          nearD = r;
          near = new THREE.Vector3(x, y, z);
        }
      }
      consider(x, y, z, d);
    }
  }
  if (near) return near;
  if (fish) {
    const d = screen(fish.x, fish.y, fish.z);
    if (d >= 0) consider(fish.x, fish.y, fish.z, d * FISH_WEIGHT);
  }
  return inView ?? ahead;
}

/** The distance (scene units) from `eye` to the nearest of the track points in `lines` and the animal at `fish`. */
export function nearestDistance(eye: THREE.Vector3, lines: ArrayLike<number>[], fish: THREE.Vector3 | null = null): number {
  let best = fish ? eye.distanceTo(fish) : Infinity;
  for (const pos of lines) {
    for (let k = 0; k + 2 < pos.length; k += 3) {
      const d = Math.hypot(pos[k]! - eye.x, pos[k + 1]! - eye.y, pos[k + 2]! - eye.z);
      if (d < best) best = d;
    }
  }
  return best;
}

/**
 * The factor for camera-controls' dollySpeed that makes one wheel step move the camera a set fraction of its distance
 * to the nearest track point or the animal (`near`) rather than of its distance to the orbit point (`toPivot`), with
 * `floor` as the least distance the step is a fraction of. camera-controls multiplies the distance to the orbit point
 * by 0.95^(steps * dollySpeed), which for a small step moves the camera about toPivot * steps * dollySpeed * 0.05;
 * scaling dollySpeed by near / toPivot makes that about near * steps * 0.05. Never above 1: the wheel is never faster
 * than camera-controls' own.
 */
export function wheelSpeedScale(near: number, toPivot: number, floor: number): number {
  if (!(toPivot > 0) || !Number.isFinite(near)) return 1;
  return Math.min(1, Math.max(near, floor) / toPivot);
}
