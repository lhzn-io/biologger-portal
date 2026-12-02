/**
 * Redrawing a track line through a different set of samples. three.js caps an instanced geometry's draw count at the
 * count it had when first drawn (WebGLBindingStates caches it as `_maxInstanceCount` and clears it only when the
 * geometry is disposed), so a line given more points than it first had silently loses its end: zooming in on a
 * track first drawn from afar refines the stretch around the animal (detail.ts) and cut the last hours off the line.
 * Disposing first frees the old buffers and clears that cap; the renderer uploads the new ones on the next frame.
 */
import type { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";

export function setLinePoints(geo: LineGeometry, positions: Float32Array | number[], colors?: Float32Array | number[]): void {
  geo.dispose();
  geo.setPositions(positions);
  if (colors) geo.setColors(colors);
}
