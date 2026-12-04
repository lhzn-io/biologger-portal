import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { nearestToCenter } from "./orbitPivot";

/** A camera 100 units above the origin, looking straight down, north (-z) up the screen. */
function above() {
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
  camera.position.set(0, 100, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return camera;
}

describe("nearestToCenter", () => {
  it("picks the track point whose projection is nearest the view's center, over every track", () => {
    const one = [30, -10, 0, 12, -40, 5];
    const other = [-3, -20, 2, 50, -20, 50];
    expect(nearestToCenter(above(), [one, other])?.toArray()).toEqual([-3, -20, 2]);
  });

  it("ignores points outside the view and behind the camera", () => {
    // 500 units east is far outside a 60 degree view from 100 up; 200 up is behind the camera.
    expect(nearestToCenter(above(), [[500, 0, 0, 0, 200, 0]])).toBeNull();
    expect(nearestToCenter(above(), [[500, 0, 0, 20, 0, 0]])?.toArray()).toEqual([20, 0, 0]);
  });

  it("returns null with no tracks", () => {
    expect(nearestToCenter(above(), [])).toBeNull();
  });
});
