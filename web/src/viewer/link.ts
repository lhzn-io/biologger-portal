/** The track page's state in its URL, beside the camera vantagekit writes (cv, cam, cf), so a view can be shared. */

import type { InspectorFrame } from "./inspector";
import { DEFAULT_SPEED, SPEED_RANGE } from "./playback";

/** What the page restores from a shared link. Unset fields keep the page defaults. */
export interface PageLink {
  /** Cursor time, Unix seconds. */
  time?: number;
  exaggeration?: number;
  basis?: "species" | "track";
  follow?: boolean;
  /** What the camera does while the track plays. */
  play?: PlayCamera;
  /** What a click on a chart does to the 3D camera. */
  pick?: ChartPick;
  /** What the 3D view's track is colored by. */
  color?: TrackColor;
  /** Playback speed: seconds of track per second of playback. */
  speed?: number;
  /** The physics inspector inset: shown in a frame (heading, the default), or off. */
  phys?: InspectorFrame | "off";
  /** How the 3D view shows the current: lines, arrows, off, or null for the default (lines where the track has a
   * current field, else arrows where it has a current). */
  flow?: CurrentDisplay | null;
  /** The streamlines' marks move (true) or hold still (false). */
  anim?: boolean;
  /** Model cells each half of a streamline reaches past the seed's: 0 (the usual length, near the track), 1 or 2. */
  reach?: LineReach;
  /** The 3D view's hover readout: on, off, or null for the default (on). */
  hover?: boolean | null;
  /** Current arrows tilted by the vertical current: on, off, or null for the default (on). */
  tilt?: boolean | null;
  /** Thermocline disks under the animal in the 3D view (off by default). */
  thermo?: boolean;
  /** The temperature scale's middle (degC), or null for halfway between its ends. */
  tmid?: number | null;
  /** The charts' time window, Unix seconds (start, end), or null for the whole track. */
  win?: [number, number] | null;
  /** The pass whose temperature profile is open on the section chart, by its start (Unix seconds), or null. */
  pass?: number | null;
}

/** The 3D view's current: streamlines with moving marks on the model's own cells, arrows of the applied current, or
 * none. */
export type CurrentDisplay = "lines" | "arrows" | "off";
export const CURRENT_DISPLAYS: CurrentDisplay[] = ["lines", "arrows", "off"];
export type LineReach = 0 | 1 | 2;

/** The 3D view's track colors: the animal's depth, its ODBA (body acceleration, an activity measure), or the speed
 * of the ocean current the track was corrected with. */
export type TrackColor = "depth" | "odba" | "current" | "temperature";
const TRACK_COLOR_MODES: TrackColor[] = ["depth", "odba", "current", "temperature"];
/** Tracks are colored by ODBA unless the viewer picks depth (or the bundle has no ODBA). */
export const DEFAULT_TRACK_COLOR: TrackColor = "odba";

/** A chart click moves the cursor and: leaves the camera (lock), turns it in place to face the animal (look), or moves it to center the animal (center). */
export type ChartPick = "lock" | "look" | "center";
const CHART_PICKS: ChartPick[] = ["lock", "look", "center"];
export const DEFAULT_CHART_PICK: ChartPick = "lock";

/**
 * The camera during playback: left where it is (free), behind the animal turning with it (chase), or on the animal
 * at an angle the viewer sets with the mouse (orbit).
 */
export type PlayCamera = "free" | "chase" | "orbit";
export const PLAY_CAMERAS: PlayCamera[] = ["free", "chase", "orbit"];
/** Playback chases the animal unless the viewer picks otherwise. */
export const DEFAULT_PLAY_CAMERA: PlayCamera = "chase";

const EXAGGERATION_RANGE: [number, number] = [1, 20];

export function readPageLink(search: string): PageLink {
  const p = new URLSearchParams(search);
  const out: PageLink = {};
  const t = p.get("t");
  if (t) {
    const ms = Date.parse(t);
    if (Number.isFinite(ms)) out.time = ms / 1000;
  }
  const ve = Number(p.get("ve"));
  if (p.has("ve") && Number.isFinite(ve) && ve >= EXAGGERATION_RANGE[0] && ve <= EXAGGERATION_RANGE[1]) out.exaggeration = ve;
  const depth = p.get("depth");
  if (depth === "track" || depth === "species") out.basis = depth;
  if (p.get("follow") === "1") out.follow = true;
  const play = p.get("play");
  if (PLAY_CAMERAS.includes(play as PlayCamera)) out.play = play as PlayCamera;
  const pick = p.get("pick");
  if (CHART_PICKS.includes(pick as ChartPick)) out.pick = pick as ChartPick;
  const color = p.get("color");
  if (TRACK_COLOR_MODES.includes(color as TrackColor)) out.color = color as TrackColor;
  const speed = Number(p.get("speed"));
  if (p.has("speed") && speed >= SPEED_RANGE[0] && speed <= SPEED_RANGE[1]) out.speed = speed;
  const phys = p.get("phys");
  if (phys === "heading" || phys === "north" || phys === "off") out.phys = phys;
  const flow = p.get("flow");
  if (CURRENT_DISPLAYS.includes(flow as CurrentDisplay)) out.flow = flow as CurrentDisplay;
  else if (p.get("arrows") === "0") out.flow = "off"; // links from before the streamlines
  if (p.get("anim") === "0") out.anim = false;
  const reach = p.get("reach");
  if (reach === "1" || reach === "2") out.reach = Number(reach) as LineReach;
  const hover = p.get("hover");
  if (hover === "1" || hover === "0") out.hover = hover === "1";
  const tilt = p.get("tilt");
  if (tilt === "1" || tilt === "0") out.tilt = tilt === "1";
  if (p.get("thermo") === "1") out.thermo = true;
  const tmid = Number(p.get("tmid"));
  if (p.has("tmid") && Number.isFinite(tmid) && tmid > -5 && tmid < 40) out.tmid = tmid;
  const w = (p.get("w") ?? "").split(",").map((v) => Date.parse(v) / 1000);
  if (w.length === 2 && w.every(Number.isFinite) && w[1]! > w[0]!) out.win = [w[0]!, w[1]!];
  const pass = Date.parse(p.get("pass") ?? "") / 1000;
  if (Number.isFinite(pass)) out.pass = pass;
  return out;
}

/** Sets the page's parameters on `params`, leaving out the defaults so a plain link stays short. */
export function writePageLink(params: URLSearchParams, s: Required<PageLink>): void {
  params.set("t", new Date(Math.round(s.time) * 1000).toISOString().replace(".000Z", "Z"));
  params.set("ve", String(s.exaggeration));
  if (s.basis === "track") params.set("depth", "track");
  else params.delete("depth");
  if (s.follow) params.set("follow", "1");
  else params.delete("follow");
  if (s.play !== DEFAULT_PLAY_CAMERA) params.set("play", s.play);
  else params.delete("play");
  if (s.pick !== DEFAULT_CHART_PICK) params.set("pick", s.pick);
  else params.delete("pick");
  if (s.color !== DEFAULT_TRACK_COLOR) params.set("color", s.color);
  else params.delete("color");
  if (s.speed !== DEFAULT_SPEED) params.set("speed", String(s.speed));
  else params.delete("speed");
  if (s.phys !== "heading") params.set("phys", s.phys);
  else params.delete("phys");
  if (s.flow != null) params.set("flow", s.flow);
  else params.delete("flow");
  params.delete("arrows");
  if (!s.anim) params.set("anim", "0");
  else params.delete("anim");
  if (s.reach) params.set("reach", String(s.reach));
  else params.delete("reach");
  if (s.hover != null) params.set("hover", s.hover ? "1" : "0");
  else params.delete("hover");
  if (s.tilt != null) params.set("tilt", s.tilt ? "1" : "0");
  else params.delete("tilt");
  if (s.thermo) params.set("thermo", "1");
  else params.delete("thermo");
  if (s.tmid != null) params.set("tmid", String(s.tmid));
  else params.delete("tmid");
  const iso = (t: number) => new Date(Math.round(t) * 1000).toISOString().replace(".000Z", "Z");
  if (s.win) params.set("w", `${iso(s.win[0])},${iso(s.win[1])}`);
  else params.delete("w");
  if (s.pass != null) params.set("pass", iso(s.pass));
  else params.delete("pass");
}
