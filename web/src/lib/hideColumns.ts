/**
 * Makes an object's typed arrays (at the top level and in nested plain objects, such as a track's `current`)
 * non-enumerable; they read as before. React 19's development build logs a re-rendered component's changed props by
 * walking their enumerable keys, element by element for a typed array: switching the 3D view to another
 * 487,800-sample track, with its million-cell DEM, took 7 s there (production builds do not log). Object spreads drop
 * these arrays, so the app never spreads a parsed track or DEM.
 */
export function hideColumns<T extends object>(obj: T): T {
  for (const [key, value] of Object.entries(obj)) {
    if (ArrayBuffer.isView(value)) Object.defineProperty(obj, key, { value, enumerable: false, writable: true, configurable: true });
    else if (value && typeof value === "object" && !Array.isArray(value) && key !== "manifest" && key !== "units")
      hideColumns(value as object);
  }
  return obj;
}
