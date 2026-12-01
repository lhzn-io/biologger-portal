import { describe, expect, it } from "vitest";
import { oneTrackPerDeployment, overviewArea, overviewTracks } from "./shownTracks";
import type { TrackRow } from "./types";

const row = (deployment_id: string, run_id: string, published = 0) => ({ deployment_id, run_id, published }) as TrackRow;
const ids = (rows: TrackRow[]) => rows.map((t) => `${t.deployment_id}/${t.run_id}`);

describe("oneTrackPerDeployment", () => {
  it("prefers the published track", () => {
    expect(ids(oneTrackPerDeployment([row("A", "20261118-1"), row("A", "20261113-1", 1), row("A", "20261117-1")]))).toEqual([
      "A/20261113-1",
    ]);
  });
  it("falls back to the most recent run, whatever the input order", () => {
    expect(ids(oneTrackPerDeployment([row("A", "20261113-1"), row("A", "20261118-1"), row("B", "20261110-1")]))).toEqual([
      "A/20261118-1",
      "B/20261110-1",
    ]);
  });
  it("returns nothing for no tracks", () => {
    expect(oneTrackPerDeployment([])).toEqual([]);
  });
});

describe("overviewTracks", () => {
  it("splits deployments by whether one of their tracks is reviewed", () => {
    const { reviewed, unreviewed } = overviewTracks([
      row("A", "20261118-1"),
      row("A", "20261113-1", 1),
      row("B", "20261201-061624_dr"),
      row("B", "20261201-061937_pin"),
    ]);
    expect(ids(reviewed)).toEqual(["A/20261113-1"]);
    expect(ids(unreviewed)).toEqual(["B/20261201-061937_pin"]);
  });
});

describe("overviewArea", () => {
  const at = (lat: number[], lon: number[]) => ({ bounds: { lat, lon } }) as unknown as TrackRow;
  const close = (box: number[] | null, want: number[]) => want.forEach((v, k) => expect(box?.[k]).toBeCloseTo(v, 6));
  it("frames the tracks drawn with a margin, however large the relief", () => {
    close(overviewArea([at([39.5, 40], [-70, -69.5])], [-72, 37, -68, 41]), [-70.1, 39.4, -69.4, 40.1]);
  });
  it("widens when a track further out is added", () => {
    close(overviewArea([at([39.5, 40], [-70, -69.5]), at([38.06, 39.9], [-70.8, -69.7])], null), [-70.9, 37.96, -69.4, 40.1]);
  });
  it("is the relief without tracks, and null with neither", () => {
    expect(overviewArea([], [-71, 39, -69, 40.3])).toEqual([-71, 39, -69, 40.3]);
    expect(overviewArea([], null)).toBeNull();
  });
});
