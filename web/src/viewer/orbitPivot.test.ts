import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { nearestDistance, trackPivot, wheelSpeedScale } from "./orbitPivot";

/** A camera 100 units above the origin, looking straight down, north (-z) up the screen. */
function above() {
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
  camera.position.set(0, 100, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return camera;
}

// From 100 up with a 60 degree view, half the view's height spans 57.7 units at depth 100: PICK_RADIUS (0.12) is 6.9
// units there and FISH_RADIUS (0.36) 20.8.
describe("trackPivot", () => {
  it("takes, of the track points near the middle of the view, the one nearest the camera, over every track", () => {
    // 3 east at 50 below the camera is 0.10 from the middle; 0, 0 at 200 below lies exactly behind it on screen.
    const near = [3, 50, 0];
    const far = [0, -100, 0];
    expect(trackPivot(above(), [far, near])?.toArray()).toEqual([3, 50, 0]);
    expect(trackPivot(above(), [[-3, -20, 2, 30, -10, 0], [50, -20, 50]])?.toArray()).toEqual([-3, -20, 2]);
  });

  it("with no track point near the middle, takes the one projected nearest it, in view first, never behind", () => {
    expect(trackPivot(above(), [[30, 0, 0, 20, 0, 0]])?.toArray()).toEqual([20, 0, 0]);
    // 500 units east is far outside the view; 200 up is behind the camera.
    expect(trackPivot(above(), [[500, 0, 0, 20, 0, 0]])?.toArray()).toEqual([20, 0, 0]);
    expect(trackPivot(above(), [[500, 0, 0, 900, 0, 0]])?.toArray()).toEqual([500, 0, 0]);
    expect(trackPivot(above(), [[0, 200, 0]])).toBeNull();
  });

  it("takes the animal within FISH_RADIUS of the middle, even over a track point on it", () => {
    expect(trackPivot(above(), [[0, 0, 0]], new THREE.Vector3(15, 0, 0))?.toArray()).toEqual([15, 0, 0]);
    expect(trackPivot(above(), [[0, 0, 0]], new THREE.Vector3(25, 0, 0))?.toArray()).toEqual([0, 0, 0]);
  });

  it("with no track point near the middle, prefers the animal over track points up to three times nearer it", () => {
    expect(trackPivot(above(), [[10, 0, 0]], new THREE.Vector3(25, 0, 0))?.toArray()).toEqual([25, 0, 0]);
    expect(trackPivot(above(), [[10, 0, 0]], new THREE.Vector3(35, 0, 0))?.toArray()).toEqual([10, 0, 0]);
  });

  it("aims at a given point of the view", () => {
    // From 100 up with a 60 degree view, x = 57.7 sits at the right edge (NDC x = 1).
    expect(trackPivot(above(), [[0, 0, 0, 40, 0, 0]], null, { x: 0.7, y: 0 })?.toArray()).toEqual([40, 0, 0]);
  });

  it("returns null with no tracks and no animal", () => {
    expect(trackPivot(above(), [])).toBeNull();
  });
});

describe("nearestDistance", () => {
  it("takes the nearest of the track points and the animal", () => {
    const eye = new THREE.Vector3(0, 0, 0);
    expect(nearestDistance(eye, [[3, 4, 0, 10, 0, 0]])).toBe(5);
    expect(nearestDistance(eye, [[3, 4, 0]], new THREE.Vector3(0, 2, 0))).toBe(2);
    expect(nearestDistance(eye, [])).toBe(Infinity);
  });
});

describe("wheelSpeedScale", () => {
  it("scales the wheel to the distance to the track, with a floor and never above 1", () => {
    expect(wheelSpeedScale(2, 10, 0.1)).toBeCloseTo(0.2);
    expect(wheelSpeedScale(0.01, 10, 0.1)).toBeCloseTo(0.01);
    expect(wheelSpeedScale(20, 10, 0.1)).toBe(1);
    expect(wheelSpeedScale(Infinity, 10, 0.1)).toBe(1);
    expect(wheelSpeedScale(2, 0, 0.1)).toBe(1);
  });
});
