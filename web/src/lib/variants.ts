import { runName } from "./runLinks";
import type { TrackRow } from "./types";

/**
 * The methods behind a run, from its name: biologger-sim names each export for its variant (`pin`,
 * `pin_cur_necofs`, `pin_pitch_3d`), and its docs have one section per variant. The run's own pipeline record
 * (viewer/compare.ts, viewer/methods.ts) says more, but needs the whole track loaded; the catalog has only the name.
 */
export interface VariantDoc {
  /** The section's key; runs of one variant share it, whatever their ocean model. */
  key: string;
  /** What the pages call it: `pin`, `pin_cur_<model>`. */
  name: string;
  /** What the run includes, in one line. */
  summary: string;
  /** The variant's section in biologger-sim's docs. */
  href: string;
}

/** biologger-sim's page of variants, with a `variant-<key>` label on each section (docs/source/variants.rst there). */
export const VARIANT_DOCS = "https://biologger-sim.docs.lhzn.io/variants.html";

const doc = (key: string, name: string, summary: string): VariantDoc => ({ key, name, summary, href: `${VARIANT_DOCS}#variant-${key}` });

/** In the order the pages list them, which is the docs' order. */
const VARIANTS: [RegExp, VariantDoc][] = [
  [/^dr$/, doc("dr", "dr", "Dead reckoning from the release fix, not adjusted to the end fix")],
  [/^dr_cur(_.+)?$/, doc("dr-cur", "dr_cur_<model>", "dr, with an ocean model's current added")],
  [/^pin$/, doc("pin", "pin", "Dead reckoning turned and scaled to end on the end fix")],
  [/^pin_cur(_.+)?$/, doc("pin-cur", "pin_cur_<model>", "pin, with an ocean model's current added")],
  [/^pin_pitch_depth$/, doc("pin-pitch-depth", "pin_pitch_depth", "pin, with depth estimated from pitch and the depth sensor")],
  [/^pin_pitch_3d$/, doc("pin-pitch-3d", "pin_pitch_3d", "pin_pitch_depth, with horizontal speed also reduced by pitch")],
  [/^(dr|pin)_odba$/, doc("odba", "dr_odba, pin_odba", "dr or pin, with speed scaled by body acceleration (ODBA)")],
  [/-postfacto$/, doc("postfacto", "fix line", "Earlier export: a line between the release and end fixes")],
];

/** The variant a run is, or null when its name is not one the docs describe. */
export function variantOf(runId: string): VariantDoc | null {
  const name = runName(runId);
  return VARIANTS.find(([re]) => re.test(name))?.[1] ?? null;
}

/** The run's name as the front page shows it: the variant with its model, or "fix line" for the first exports. */
export function variantLabel(runId: string): string {
  const v = variantOf(runId);
  return v?.key === "postfacto" ? v.name : runName(runId);
}

/** The variants among `tracks`, each once, in the docs' order. */
export function variantsIn(tracks: Pick<TrackRow, "run_id">[]): VariantDoc[] {
  const present = new Set(tracks.map((t) => variantOf(t.run_id)?.key));
  return VARIANTS.map(([, v]) => v).filter((v) => present.has(v.key));
}
