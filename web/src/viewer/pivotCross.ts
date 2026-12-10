import * as THREE from "three";

/** Length of each crosshair arm and the gap left open at its center (screen pixels). */
const ARM_PX = 11;
const GAP_PX = 4;
/** Arm width, and the width of the dark outline drawn under it so it reads over light and dark terrain (pixels). */
const LINE_PX = 2;
const OUTLINE_PX = 4;

/**
 * A crosshair at the orbit point, drawn at a constant size on screen and over everything else in the scene. Add
 * `group` to the scene and call update() once a frame.
 */
export class PivotCross {
  readonly group = new THREE.Group();

  constructor(color = 0xdecf03) {
    const fill = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false });
    const outline = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5, depthTest: false, depthWrite: false });
    // In pixel units: update() scales the group so one unit spans one pixel at the orbit point.
    const arm = (w: number, extra: number, mat: THREE.Material, order: number) => {
      const len = ARM_PX + extra;
      const mid = GAP_PX + ARM_PX / 2;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(dx ? len : w, dy ? len : w), mat);
        m.position.set(dx * mid, dy * mid, 0);
        m.renderOrder = order;
        m.frustumCulled = false;
        this.group.add(m);
      }
    };
    arm(OUTLINE_PX, OUTLINE_PX - LINE_PX, outline, 1000);
    arm(LINE_PX, 0, fill, 1001);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(LINE_PX * 0.75, 12), fill);
    dot.renderOrder = 1001;
    dot.frustumCulled = false;
    this.group.add(dot);
    this.group.visible = false;
    this.group.frustumCulled = false;
    this.group.name = "pivot-crosshair";
  }

  /**
   * Show the crosshair at `at` (scene units), or hide it for null. `perPixel` is scene units per screen pixel at the
   * point's distance.
   */
  update(camera: THREE.Camera, at: THREE.Vector3 | null, perPixel: number): void {
    this.group.visible = at != null;
    if (!at) return;
    this.group.position.copy(at);
    this.group.quaternion.copy(camera.quaternion);
    this.group.scale.setScalar(Math.max(perPixel, 1e-9));
  }
}
