import { describe, expect, it } from "vitest";
import {
  alignedIndex,
  belowSeafloor,
  convergenceNote,
  currentConvergence,
  currentSummary,
  describeVariant,
  metricValue,
  placementSummary,
  separation,
  defaultShown,
  MODEL_COLORS,
  NO_CURRENT_COLOR,
  variantColor,
  ODBA_NO_CURRENT_COLOR,
  variantDashed,
} from "./compare";
import type { Dem } from "./dem";
import { parseTrack, type PipelineStep, type TrackManifest } from "./track";

const NAMES = ["t", "north_m", "east_m", "depth_m", "heading_deg", "pitch_deg", "roll_deg", "vedba"];

/** A track of `n` samples heading east at `east_m_s`, at the given depth, with an optional pipeline record. */
function track(n: number, opts: { east_m_s?: number; depth?: number; model?: string; pipeline?: PipelineStep[]; metrics?: TrackManifest["metrics"] } = {}) {
  const data = new Float32Array(NAMES.length * n);
  for (let i = 0; i < n; i++) {
    data[i] = i;
    data[2 * n + i] = i * (opts.east_m_s ?? 1);
    data[3 * n + i] = opts.depth ?? 50;
  }
  const manifest = {
    schema: "track-bundle-v1", deployment_id: "D", run_id: "R", track_model_used: opts.model ?? "dead_reckoning",
    origin: { lat: 35.534425, lon: -45.694675 }, fixes: [], t0: 1660358220, rate_hz: 1, count: n,
    columns: NAMES.map((name, k) => ({ name, offset_bytes: k * n * 4 })),
    bounds: { lat: [35.53, 35.54], lon: [-45.70, -45.69], depth_m: [0, 0] },
    provenance: { sim_git_commit: "x", sim_git_dirty: false },
    pipeline: opts.pipeline,
    metrics: opts.metrics,
  } as TrackManifest;
  return parseTrack(manifest, data.buffer);
}

const step = (s: string, method: string, params: Record<string, unknown> = {}): PipelineStep => ({ step: s, method, version: 1, status: "applied", params });
const CURRENT = step("current_correction", "forcingkit", { donor_used: "necofs", samples: 100, missing: 5, drift_end_m: { north: -3000, east: -4000 } });

describe("track comparison", () => {
  it("labels and orders reconstructions by placement and current", () => {
    const dr = describeVariant(track(3, { pipeline: [step("dead_reckoning", "constant")] }));
    const drCur = describeVariant(track(3, { pipeline: [step("dead_reckoning", "constant"), CURRENT] }));
    const pin = describeVariant(track(3, { model: "fix_pinned", pipeline: [step("placement", "fix_pinned")] }));
    const pinCur = describeVariant(track(3, { model: "fix_pinned", pipeline: [CURRENT, step("placement", "fix_pinned")] }));
    const old = describeVariant(track(3, { model: "fix_pinned" }));
    expect(dr.label).toBe("Dead reckoning, no current");
    expect(drCur.label).toBe("Dead reckoning, NECOFS current");
    expect(pinCur.label).toBe("Pinned to the end fix, NECOFS current");
    expect(old.current).toBeUndefined();
    expect(old.label).toContain("earlier export");
    expect([old, pinCur, dr, pin, drCur].sort((a, b) => a.order - b.order).map((v) => v.label)).toEqual([
      dr.label, drCur.label, pin.label, pinCur.label, old.label,
    ]);
    // Color is the model, the dash the placement: every pair still differs in one or the other.
    const look = (v: typeof dr) => `${variantColor(v)}${variantDashed(v) ? " dashed" : ""}`;
    expect(new Set([dr, drCur, pin, pinCur, old].map(look)).size).toBe(5);
    expect(variantColor(drCur)).toBe(variantColor(pinCur));
    expect(variantColor(dr)).toBe(NO_CURRENT_COLOR);
    expect([dr, drCur].every(variantDashed) && ![pin, pinCur, old].some(variantDashed)).toBe(true);
  });

  it("tells the pitch variants from pin by label, color and order", () => {
    const pinned = (projected: boolean, depth: string, status: PipelineStep["status"] = "applied") =>
      describeVariant(track(3, { model: "fix_pinned", pipeline: [
        { ...step("depth", depth), status },
        step("dead_reckoning", "constant", { pitch_projection: projected }),
        step("placement", "fix_pinned"),
      ] }));
    const pin = pinned(false, "acausal_interpolate");
    const pitchDepth = pinned(false, "pitch_fused");
    const horizontal = pinned(true, "acausal_interpolate");
    const pitch3d = pinned(true, "pitch_fused");
    const all = [pin, pitchDepth, horizontal, pitch3d];
    expect(all.map((v) => v.pitch)).toEqual(["none", "depth", "horizontal", "both"]);
    expect(pin.label).toBe("Pinned to the end fix, no current");
    expect(pitchDepth.label).toBe("Pinned to the end fix, no current, depth from pitch");
    expect(pitch3d.label).toBe("Pinned to the end fix, no current, depth and horizontal speed from pitch");
    expect(new Set(all.map((v) => variantColor(v))).size).toBe(4);
    expect(MODEL_COLORS.some((c) => all.some((v) => variantColor(v) === c))).toBe(false);
    const necofs = describeVariant(track(3, { model: "fix_pinned", pipeline: [CURRENT, step("placement", "fix_pinned")] }));
    expect([necofs, pitch3d, pin, horizontal, pitchDepth].sort((a, b) => a.order - b.order)).toEqual([...all, necofs]);
  });

  it("gives each model its own color", () => {
    const pinned = (donor: string) =>
      describeVariant(track(3, { model: "fix_pinned", pipeline: [step("current_correction", "forcingkit", { donor_used: donor }), step("placement", "fix_pinned")] }));
    const colors = ["necofs", "doppio", "hycom", "somewhere"].map((d) => variantColor(pinned(d)));
    expect(colors).toEqual([...MODEL_COLORS]);
    expect(colors).not.toContain(NO_CURRENT_COLOR);
  });

  it("opens with dead reckoning and older exports hidden", () => {
    const at = (id: string, pipeline: ReturnType<typeof step>[] | undefined, model = "dead_reckoning") => ({
      id,
      info: describeVariant(track(3, { model, ...(pipeline ? { pipeline } : {}) })),
    });
    const dr = at("dr", [step("dead_reckoning", "constant")]);
    const drCur = at("dr_cur", [step("dead_reckoning", "constant"), CURRENT]);
    const pin = at("pin", [step("placement", "fix_pinned")], "fix_pinned");
    const pinCur = at("pin_cur", [CURRENT, step("placement", "fix_pinned")], "fix_pinned");
    const old = at("old", undefined, "fix_pinned");
    expect([...defaultShown([dr, drCur, pin, pinCur, old])]).toEqual(["pin", "pin_cur"]);
    expect([...defaultShown([dr, drCur, old])]).toEqual(["dr", "dr_cur"]);
    expect([...defaultShown([old])]).toEqual(["old"]);
  });

  it("orders current variants by model, and labels a local model by its own name", () => {
    const pinned = (params: Record<string, unknown>) =>
      describeVariant(track(3, { model: "fix_pinned", pipeline: [step("current_correction", "forcingkit", params), step("placement", "fix_pinned")] }));
    const regional = pinned({ donor_used: "regional-x", donor_label: "Example regional model" });
    const doppio = pinned({ donor_used: "doppio" });
    const necofs = pinned({ donor_used: "necofs" });
    const none = describeVariant(track(3, { model: "fix_pinned", pipeline: [step("placement", "fix_pinned")] }));
    expect(regional.label).toBe("Pinned to the end fix, Example regional model current");
    expect([regional, doppio, none, necofs].sort((a, b) => a.order - b.order).map((v) => v.current ?? "none")).toEqual([
      "none",
      "necofs",
      "doppio",
      "regional-x",
    ]);
  });

  it("reads the current, placement and metrics from the record", () => {
    const tr = track(3, {
      model: "fix_pinned",
      pipeline: [CURRENT, step("placement", "fix_pinned", { scale: 1.5, rotation_deg: 43 })],
      metrics: [{ name: "end_fix_miss_before_placement", value: 29078, unit: "m", by: "export-track" }],
    });
    const c = currentSummary(tr)!;
    expect(c.donor).toBe("NECOFS");
    expect(c.missingShare).toBeCloseTo(0.05, 9);
    expect(c.driftEnd).toEqual({ north: -3000, east: -4000 });
    expect(placementSummary(tr)).toEqual({ method: "fix_pinned", scale: 1.5, rotationDeg: 43 });
    expect(metricValue(tr, "end_fix_miss_before_placement")).toBe(29078);
    expect(metricValue(tr, "end_fix_miss")).toBeNull();
    expect(currentSummary(track(3))).toBeNull();
  });

  it("counts dives more than the margin below the DEM seafloor", () => {
    // A flat 100 m seafloor around the track's start (the origin lies between the four cell centers).
    const dem = {
      meta: { width: 2, height: 2, bounds: [-45.7, 35.53, -45.69, 35.54], dx: 0.005, dy: 0.005 },
      grid: new Float32Array([-100, -100, -100, -100]),
    } as unknown as Dem;
    const deep = belowSeafloor(track(4, { east_m_s: 0, depth: 150 }), dem);
    expect(deep.share).toBe(1);
    expect(deep.maxBelowM).toBeCloseTo(50, 3);
    expect(deep.covered).toBe(1);
    const shallow = belowSeafloor(track(4, { east_m_s: 0, depth: 105 }), dem); // within the 10 m margin
    expect(shallow.share).toBe(0);
  });

  it("measures how far two tracks run apart at the same time", () => {
    const a = track(5, { east_m_s: 1 });
    const b = track(5, { east_m_s: 2 });
    expect(separation(a, b, [0, 2, 4])).toEqual([0, 2, 4]);
    expect(alignedIndex(a, b, 3)).toBe(3);
  });
});

describe("current correction convergence", () => {
  const passes = (converged: boolean, shifts: number[]) =>
    step("current_correction", "forcingkit", { donor_used: "necofs", passes: shifts.length, pass_shift_max_m: shifts, convergence_m: 50, converged });

  it("reads the passes, the last shift and the limit", () => {
    const t = track(3, { model: "fix_pinned", pipeline: [passes(false, [59201.2, 391.3, 67.2])] });
    expect(currentConvergence(t)).toEqual({ converged: false, passes: 3, lastShiftM: 67.2, limitM: 50 });
    expect(convergenceNote(currentConvergence(t))).toBe(
      "Current correction not converged: 3 passes, last shift 67 m (limit 50 m); provisional",
    );
    expect(describeVariant(t).label).toBe("Pinned to the end fix, NECOFS current (not converged)");
  });

  it("says nothing for a converged run or one without a pass record", () => {
    const settled = track(3, { pipeline: [passes(true, [900, 12])] });
    expect(currentConvergence(settled)?.converged).toBe(true);
    expect(convergenceNote(currentConvergence(settled))).toBe("");
    expect(describeVariant(settled).label).toBe("Dead reckoning, NECOFS current");
    expect(currentConvergence(track(3, { pipeline: [CURRENT] }))).toBeNull();
    expect(currentConvergence(track(3))).toBeNull();
  });
});

describe("ODBA-scaled speed", () => {
  it("is named, ordered after the constant-speed run and colored apart", () => {
    const dr = describeVariant(track(3, { pipeline: [step("dead_reckoning", "constant")] }));
    const drOdba = describeVariant(track(3, { pipeline: [step("dead_reckoning", "odba_scaled")] }));
    expect(dr.speed).toBe("constant");
    expect(drOdba.speed).toBe("odba_scaled");
    expect(drOdba.label).toBe("Dead reckoning, no current, ODBA-scaled speed");
    expect(drOdba.order).toBeGreaterThan(dr.order);
    expect(variantColor(dr)).toBe(NO_CURRENT_COLOR);
    expect(variantColor(drOdba)).toBe(ODBA_NO_CURRENT_COLOR);
  });
});
