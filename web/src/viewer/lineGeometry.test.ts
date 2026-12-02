import { describe, expect, it } from "vitest";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { setLinePoints } from "./lineGeometry";

const points = (n: number) => Array.from({ length: n * 3 }, (_, i) => i);

describe("setLinePoints", () => {
  it("disposes the geometry before giving it more points, so the renderer's draw cap is cleared", () => {
    const geo = new LineGeometry();
    geo.setPositions(points(10));
    // What WebGLBindingStates stores on a first draw; its dispose listener deletes it.
    const cached = geo as LineGeometry & { _maxInstanceCount?: number };
    cached._maxInstanceCount = 9;
    geo.addEventListener("dispose", () => delete cached._maxInstanceCount);
    setLinePoints(geo, points(40), points(40));
    expect(cached._maxInstanceCount).toBeUndefined();
    expect(geo.getAttribute("instanceStart").count).toBe(39);
    expect(geo.getAttribute("instanceColorStart").count).toBe(39);
  });
});
