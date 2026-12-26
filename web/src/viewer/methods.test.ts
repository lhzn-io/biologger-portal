import { describe, expect, it } from "vitest";
import { describeMethods, gap, GUIDE, methodsText, PACKAGE_MOVE_NOTE, sheetUtc } from "./methods";
import { parseTrack, type PipelineStep, type TrackManifest } from "./track";

const NAMES = ["t", "north_m", "east_m", "depth_m", "heading_deg", "pitch_deg", "roll_deg", "vedba"];
const step = (s: string, method: string, params: Record<string, unknown> = {}): PipelineStep => ({ step: s, method, version: 1, status: "applied", params });

/** A 3-sample track with the given manifest fields (fixes in seconds). */
function track(over: Partial<TrackManifest> & { heading?: number } = {}) {
  const n = 3;
  const data = new Float32Array(NAMES.length * n);
  for (let i = 0; i < n; i++) {
    data[i] = i;
    data[4 * n + i] = over.heading ?? 90;
  }
  const manifest = {
    schema: "track-bundle-v1", deployment_id: "D", run_id: "R", track_model_used: "dead_reckoning",
    origin: { lat: 39.9, lon: -70.2 }, fixes: [], t0: 1785246600, rate_hz: 1, count: n,
    columns: NAMES.map((name, k) => ({ name, offset_bytes: k * n * 4 })),
    bounds: { lat: [39, 40], lon: [-71, -70], depth_m: [0, 0] },
    provenance: { sim_git_commit: "x", sim_git_dirty: false },
    ...over,
  } as TrackManifest;
  return parseTrack(manifest, data.buffer);
}

const fix = (kind: string, t: number) => ({ kind, t, time_utc: "", lat: 39.9, lon: -70.2 });

describe("methods section", () => {
  it("reads sheet times", () => {
    expect(sheetUtc("8/6/26 08:00")).toBe(Date.UTC(2026, 7, 6, 8, 0) / 1000);
    expect(sheetUtc("2026-08-06T05:43:00Z")).toBe(Date.UTC(2026, 7, 6, 5, 43) / 1000);
    expect(sheetUtc("")).toBeNull();
    expect(sheetUtc("soon")).toBeNull();
  });

  it("states gaps in hours and minutes", () => {
    expect(gap(35 * 60)).toBe("35 min");
    expect(gap(2 * 3600 + 17 * 60)).toBe("2 h 17 min");
    expect(gap(3 * 3600)).toBe("3 h");
    expect(gap(57 * 3600 + 5 * 60)).toBe("57 h");
  });

  it("explains a pinned run and flags a large turn, a stretch and a late end fix (WHOI.001_20260728)", () => {
    const tr = track({
      track_model_used: "fix_pinned",
      fixes: [fix("start", 1785246600), fix("end", 1785246602)],
      pipeline: [
        step("dead_reckoning", "constant", { constant_speed_m_s: 1.0, configured_speed_model: "odba_scaled" }),
        step("placement", "fix_pinned", { scale: 0.599, rotation_deg: -163.5 }),
      ],
      metrics: [
        { name: "end_fix_miss_before_placement", value: 512082.7, unit: "m", by: "export-track" },
        { name: "end_fix_miss", value: 0, unit: "m", by: "export-track" },
      ],
    });
    const x = describeMethods(tr, {
      time_location_utc: "7/28/26 15:00",
      package_placement: "dorsal muscle",
      attachment_method: "intramuscular darts",
      package_orientation: "forward",
      notes: "remaining axy data captures 2 instances of the package moving",
    });
    const by = Object.fromEntries(x.steps.map((s) => [s.label, s.text]));
    expect(by["Speed through the water"]).toBe("A constant 1 m/s, assumed (the tag does not measure speed).");
    expect(by["Ocean current"]).toBe("None: the animal moves only through the water.");
    expect(by.Placement).toContain("ended 512 km from the end fix");
    expect(by.Placement).toContain("turned 164° about the release point and scaled by 0.60");
    expect(by.Placement).toContain("about 0.60 m/s");
    expect(x.cautions.some((c) => c.text.startsWith("Pinning had to turn the track 164°"))).toBe(true);
    expect(x.cautions.some((c) => c.text.startsWith("Pinning shrank the track by 0.60"))).toBe(false);
    expect(x.cautions.some((c) => c.text.startsWith("The end position was fixed at 2026-07-28 15:00 UTC, 1 h 10 min after"))).toBe(true);
    expect(x.sheet).toEqual([
      { label: "Package", text: "dorsal muscle, intramuscular darts, forward-facing" },
      { label: "Notes", text: "remaining axy data captures 2 instances of the package moving" },
    ]);
    expect(methodsText("D", "R", x)).toContain("Cautions:\n- The metadata sheet notes that the package moved");
  });

  it("says how depth was made and where pitch was used", () => {
    const made = (projected: boolean, ...depth: PipelineStep[]) => {
      const pipeline = [...depth, step("dead_reckoning", "constant", { pitch_projection: projected }), step("placement", "fix_pinned")];
      const x = describeMethods(track({ track_model_used: "fix_pinned", pipeline }));
      return Object.fromEntries(x.steps.map((s) => [s.label, s.text]));
    };
    const pitch3d = made(true, step("depth", "pitch_fused", { sensor_step_m: 1.0, pitch_offset_deg_median: -1.36 }));
    expect(pitch3d.Depth).toContain("swim speed times the sine of pitch");
    expect(pitch3d.Depth).toContain("(sensor step 1.00 m)");
    expect(pitch3d.Depth).toContain("median pitch offset of -1.4°");
    expect(pitch3d["Speed through the water"]).toContain("times the cosine of its pitch");
    const pin = made(false, step("depth", "acausal_interpolate"));
    expect(pin.Depth).toBe("Interpolated between the depth sensor's readings, then averaged over 5 s.");
    expect(pin["Speed through the water"]).not.toContain("cosine");
    // Runs exported before the step was recorded say nothing about depth.
    expect(made(false).Depth).toBeUndefined();
  });

  it("flags a late start and an ODBA-scaled speed (WHOI.002_20260626)", () => {
    const tr = track({
      t0: 1782691200,
      fixes: [fix("start", 1782485700)],
      pipeline: [step("dead_reckoning", "odba_scaled", { odba_speed_factor: 2.0 }), step("placement", "fix_pinned", { scale: 5.34, rotation_deg: 144.8 })],
      track_model_used: "fix_pinned",
    });
    const x = describeMethods(tr);
    expect(x.steps.find((s) => s.label === "Speed through the water")!.text).toContain("ODBA (g) times 2 m/s per g");
    expect(x.cautions[0]!.text).toMatch(/^The speed through the water is ODBA-scaled/);
    expect(x.cautions.some((c) => /^The tag's record starts 57 h after the release fix/.test(c.text))).toBe(true);
    expect(x.cautions.some((c) => c.text.startsWith("Pinning stretched the track by 5.34"))).toBe(true);
    expect(x.cautions.some((c) => c.text.includes("ODBA-scaled with an unfitted factor"))).toBe(true);
  });

  it("raises nothing for a dead-reckoned run with a current and states the line for fix interpolation", () => {
    const dr = describeMethods(
      track({
        fixes: [fix("start", 1785246600)],
        pipeline: [step("dead_reckoning", "constant", { constant_speed_m_s: 1 }), step("current_correction", "forcingkit", { donor_used: "necofs", drift_end_m: { north: -3000, east: -4000 } })],
        metrics: [{ name: "end_fix_miss", value: 17006.6, unit: "m", by: "export-track" }],
      }),
    );
    expect(dr.cautions).toEqual([]);
    expect(dr.steps.find((s) => s.label === "Ocean current")!.text).toBe("The NECOFS model's current is added along the track; by the end it has carried the animal 5 km.");
    expect(dr.steps.find((s) => s.label === "Placement")!.text).toBe("Dead reckoning from the release fix, not adjusted to the end fix: it ends 17 km from the end fix.");
    const line = describeMethods(track({ track_model_used: "fix_interpolation", heading: NaN }));
    expect(line.steps.map((s) => s.label)).toEqual(["Record", "Heading", "Placement"]);
    expect(line.steps[1]!.text).toMatch(/^The tag has no magnetometer/);
  });

  it("shows notes written into the run", () => {
    const x = describeMethods(track({ provenance: { sim_git_commit: "x", sim_git_dirty: false, notes: ["Tag moved at 2026-08-01 04:10 UTC."] } }));
    expect(x.cautions.map((c) => c.text)).toContain("Tag moved at 2026-08-01 04:10 UTC.");
  });

  it("links each caution to the guide's account of its method", () => {
    const x = describeMethods(
      track({
        t0: 1782691200,
        fixes: [fix("start", 1782485700)],
        track_model_used: "fix_pinned",
        pipeline: [step("dead_reckoning", "constant", { constant_speed_m_s: 1 }), step("placement", "fix_pinned", { scale: 0.92, rotation_deg: -180 })],
      }),
    );
    expect(x.cautions.map((c) => c.guide)).toEqual([GUIDE.pinning, GUIDE.timing]);
    expect(x.cautions[0]!.text).toContain("Part of the turn may instead come from the record's late start");
    expect(x.cautions[1]!.text).toContain("could have gone up to 206 km");
    expect(x.cautions[1]!.text).toContain("the unrecorded movement is folded into that turn and scale");
    expect(x.steps.find((s) => s.label === "Placement")!.guide).toBe(GUIDE.pinning);
  });

  it("describes each mount when the package moved (WHOI.002_20260626, two mounts)", () => {
    const x = describeMethods(
      track({
        pipeline: [
          step("orientation", "per_mount", {
            mounts: [
              { start_utc: null, mount_yaw_deg: 180, attachment_pitch_deg: -9.663, attachment_roll_deg: 7.881 },
              { start_utc: "2026-07-03T09:59:00+00:00", mount_yaw_deg: 54, attachment_pitch_deg: 15.835, attachment_roll_deg: -133.382 },
            ],
          }),
          step("dead_reckoning", "constant", { constant_speed_m_s: 1 }),
        ],
      }),
    );
    const heading = x.steps.find((s) => s.label === "Heading")!.text;
    expect(heading).toContain("fitted separately for each of its 2 mounts");
    expect(heading).toContain("from the start: tag turned 180.0° on the animal, attachment pitch -9.7°, roll 7.9°");
    expect(heading).toContain("from 2026-07-03 09:59 UTC: tag turned 54.0° on the animal, attachment pitch 15.8°, roll -133.4°");
  });

  it("cautions when the sheet says the package moved but the run fits one angle (WHOI.001_20260728)", () => {
    const notes = "one axy failed, remaining axy data captures 2 instances of the package moving so needs segmentation";
    const pinned = () =>
      track({
        track_model_used: "fix_pinned",
        pipeline: [
          step("dead_reckoning", "constant", { constant_speed_m_s: 1 }),
          step("placement", "fix_pinned", { scale: 0.5993, rotation_deg: -163.52 }),
        ],
      });
    const x = describeMethods(pinned(), { notes });
    expect(x.cautions[0]!.guide).toBe(GUIDE.heading);
    expect(x.cautions[0]!.text).toMatch(/^The metadata sheet notes that the package moved on the animal/);
    expect(x.cautions[0]!.text).toContain("one turn (164°) and one scale (0.60)");
    expect(x.cautions[1]!.text).toContain("Part of the turn may come from the package moves");
    expect(describeMethods(pinned(), { notes: "est weight 125 lbs" }).cautions.some((c) => c.guide === GUIDE.heading)).toBe(false);
    expect(PACKAGE_MOVE_NOTE.test("the package moved twice")).toBe(true);
    expect(PACKAGE_MOVE_NOTE.test("tag slipped back on day 3")).toBe(true);
    expect(PACKAGE_MOVE_NOTE.test("long recovery boatside")).toBe(false);
  });

  it("adds the deployment's methods note to the cautions (WHOI.002_20260626: SPOT fixes expected)", () => {
    const note = "Positions from the deployment's SPOT satellite tag during the deployment are expected.";
    const x = describeMethods(track(), { methods_note: `  ${note}\n` });
    expect(x.cautions.at(-1)).toEqual({ text: note, guide: GUIDE.methods });
    expect(describeMethods(track(), { methods_note: " " }).cautions).toEqual([]);
  });

  it("does not raise the package-move caution when the run is fitted per mount", () => {
    const x = describeMethods(
      track({
        pipeline: [
          step("orientation", "per_mount", {
            mounts: [
              { start_utc: null, mount_yaw_deg: 180, attachment_pitch_deg: -9.7, attachment_roll_deg: 7.9 },
              { start_utc: "2026-07-03T09:59:00+00:00", mount_yaw_deg: 54, attachment_pitch_deg: 15.8, attachment_roll_deg: -133.4 },
            ],
          }),
          step("dead_reckoning", "constant", { constant_speed_m_s: 1 }),
        ],
      }),
      { notes: "the package moved twice" },
    );
    expect(x.cautions.some((c) => c.guide === GUIDE.heading)).toBe(false);
  });
});

