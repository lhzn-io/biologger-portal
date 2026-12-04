import * as THREE from "three";

/**
 * The drawn track point nearest the middle of the view, for the orbit pivot: among `lines` (flat x, y, z arrays in
 * scene units, one per track, as the track lines are drawn), the point in front of the camera and inside the view
 * whose projection lies nearest the view's center. Null when no point is in view.
 */
export function nearestToCenter(camera: THREE.Camera, lines: ArrayLike<number>[]): THREE.Vector3 | null {
  const p = new THREE.Vector3();
  let best: THREE.Vector3 | null = null;
  let bestD = Infinity;
  for (const pos of lines) {
    for (let k = 0; k + 2 < pos.length; k += 3) {
      p.set(pos[k]!, pos[k + 1]!, pos[k + 2]!).project(camera);
      if (!(p.z > -1 && p.z < 1 && Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1)) continue;
      const d = p.x * p.x + p.y * p.y;
      if (d < bestD) {
        bestD = d;
        best = new THREE.Vector3(pos[k]!, pos[k + 1]!, pos[k + 2]!);
      }
    }
  }
  return best;
}
