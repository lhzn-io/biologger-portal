import type { TrackRow } from "./types";

/**
 * One track per deployment, for the overview: the one an editor published, else the most recent run (run ids start
 * with their UTC start time). Keeps the order deployments first appear in `tracks`.
 */
export function oneTrackPerDeployment(tracks: TrackRow[]): TrackRow[] {
  const pick = new Map<string, TrackRow>();
  for (const t of tracks) {
    const cur = pick.get(t.deployment_id);
    if (!cur || (!cur.published && (t.published || t.run_id > cur.run_id))) pick.set(t.deployment_id, t);
  }
  return [...pick.values()];
}

/**
 * The overview's tracks: one per deployment (oneTrackPerDeployment), split into deployments with a reviewed track
 * and those without one, whose most recent run stands in for them when the viewer asks to see them.
 */
export function overviewTracks(tracks: TrackRow[]): { reviewed: TrackRow[]; unreviewed: TrackRow[] } {
  const picks = oneTrackPerDeployment(tracks);
  return { reviewed: picks.filter((t) => t.published), unreviewed: picks.filter((t) => !t.published) };
}

/** A lon/lat box: west, south, east, north (degrees). */
export type Box = [number, number, number, number];

/** Degrees of margin around the tracks on the overview map; less than the relief crop's 0.15 (server track_bbox). */
export const AREA_MARGIN_DEG = 0.1;

/**
 * The area the overview map shows, and whose shape its box takes: the extent of the tracks drawn, with a margin, so
 * the map frames the reviewed tracks and widens only when the deployments not yet reviewed are added. The relief's
 * crop (shared and reviewed tracks, with a wider margin) covers it then. The relief alone without tracks; null with
 * neither.
 */
export function overviewArea(tracks: TrackRow[], relief: Box | null): Box | null {
  const lats = tracks.flatMap((t) => t.bounds.lat ?? []);
  const lons = tracks.flatMap((t) => t.bounds.lon ?? []);
  if (!lats.length) return relief;
  const m = AREA_MARGIN_DEG;
  return [Math.min(...lons) - m, Math.min(...lats) - m, Math.max(...lons) + m, Math.max(...lats) + m];
}
