/**
 * How a track was made, in words: the track page's methods section. Everything comes from the run's own record
 * (biologger-sim's pipeline steps and metrics in track.json) and the deployment's metadata sheet, so the text
 * matches the run on screen. Cautions are raised from the numbers (how far pinning had to turn or stretch the dead
 * reckoning, a record that starts after release, an end position fixed after the record ends), and each links to
 * the guide's account of the method behind it.
 */
import { duration, utc } from "../lib/format";
import { convergenceNote, currentConvergence, metricValue } from "./compare";
import { donorName, modelFromParams } from "./current";
import type { PipelineStep, Track } from "./track";

/** Pinning that turns the dead reckoning by this much or more (degrees) is flagged. */
export const ROTATION_CAUTION_DEG = 45;
/** Pinning that stretches or shrinks it by this factor or more is flagged. */
export const SCALE_CAUTION = 2;
/** A gap between release and the record's first sample, or between the record's end and the end position's fix,
 * larger than this (seconds) is flagged. */
export const GAP_CAUTION_S = 1800;

/** Where the user guide explains each part of the method (docs/src/viewer.rst and currents.rst). */
export const GUIDE = {
  methods: "viewer.html#how-this-track-was-made",
  heading: "viewer.html#heading-and-package-moves",
  speed: "viewer.html#speed-through-the-water",
  depth: "viewer.html#depth-between-readings",
  pinning: "viewer.html#pinning-to-the-end-fix",
  timing: "viewer.html#release-and-end-fix-timing",
  current: "currents.html#how-the-current-enters-a-track",
} as const;

export interface MethodLine {
  label: string;
  text: string;
  /** The guide page and anchor that explain this step. */
  guide?: string;
}

export interface Caution {
  text: string;
  /** The guide page and anchor that explain the method the caution is about. */
  guide: string;
}

export interface Methods {
  /** What was done, step by step. */
  steps: MethodLine[];
  /** What the numbers say to be careful about; empty when nothing stands out. */
  cautions: Caution[];
  /** The deployment's metadata sheet: package and notes, as entered. */
  sheet: MethodLine[];
}

const km = (m: number) => `${(m / 1000).toLocaleString("en-US", { maximumFractionDigits: m < 10000 ? 1 : 0 })} km`;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const deg = (v: number | null) => (v == null ? "?" : `${v.toFixed(1)}°`);

function lastStep(pipeline: PipelineStep[] | undefined, step: string): PipelineStep | undefined {
  return pipeline?.filter((s) => s.step === step).at(-1);
}

/** A time from the metadata sheet: "8/6/26 08:00" (month/day/two-digit year, UTC) or ISO 8601. Seconds, or null. */
export function sheetUtc(text: string | undefined): number | null {
  if (!text) return null;
  const m = text.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\s+(\d{1,2}):(\d{2})$/);
  if (m) {
    const year = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return Date.UTC(year, Number(m[1]) - 1, Number(m[2]), Number(m[4]), Number(m[5])) / 1000;
  }
  const iso = Date.parse(text.endsWith("Z") || /[+-]\d\d:?\d\d$/.test(text) ? text : `${text}Z`);
  return Number.isFinite(iso) ? iso / 1000 : null;
}

/** "57 h" from a day on, "2 h 17 min" from an hour, else "35 min". */
export function gap(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes >= 24 * 60) return `${Math.round(minutes / 60)} h`;
  if (minutes >= 60) return `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
  return `${minutes} min`;
}

interface Mount {
  start: number | null;
  yaw: number | null;
  pitch: number | null;
  roll: number | null;
}

/** A metadata-sheet note saying the package moved on the animal ("captures 2 instances of the package moving"). */
export const PACKAGE_MOVE_NOTE = /\b(package|tag)\b[^.;]*?\b(mov(ed|es|ing)|slip(ped|ping|s)?|shift(ed|ing|s)?)\b/i;

/** The package's mounts on the animal from biologger-sim's orientation step (method per_mount), or null. */
function mountsOf(pipeline: PipelineStep[] | undefined): Mount[] | null {
  const o = lastStep(pipeline, "orientation");
  if (!o || o.status !== "applied" || !Array.isArray(o.params.mounts)) return null;
  return (o.params.mounts as Record<string, unknown>[]).map((x) => ({
    start: typeof x.start_utc === "string" ? Date.parse(x.start_utc) / 1000 : null,
    yaw: num(x.mount_yaw_deg),
    pitch: num(x.attachment_pitch_deg),
    roll: num(x.attachment_roll_deg),
  }));
}

function headingText(track: Track): string {
  if (track.headingSource !== "tag") {
    return "The tag has no magnetometer, so the animal is drawn pointing along the bearing from the release fix to the end fix.";
  }
  const base = "From the tag's magnetometer, tilt-compensated with its accelerometer.";
  const mounts = mountsOf(track.manifest.pipeline);
  if (!mounts || mounts.length === 0) {
    return (
      `${base} One attachment angle (the tag's pitch and roll on the animal) is fitted over the whole record, so if ` +
      "the package moved on the animal, headings after the move are off by the change."
    );
  }
  const each = mounts
    .map((x, i) => `${i === 0 && x.start == null ? "from the start" : `from ${utc(x.start)}`}: tag turned ${deg(x.yaw)} on the animal, attachment pitch ${deg(x.pitch)}, roll ${deg(x.roll)}`)
    .join("; ");
  return mounts.length === 1
    ? `${base} The package's position on the animal was fitted from the record (${each}).`
    : `${base} The package moved on the animal, so the record is split at each move and the package's position ` +
        `is fitted separately for each of its ${mounts.length} mounts (${each}).`;
}

/** How depth was made between the sensor's readings, or null for a run exported before the step was recorded. */
function depthText(pipeline: PipelineStep[] | undefined): string | null {
  const d = lastStep(pipeline, "depth");
  if (!d) return null;
  if (d.method === "pitch_fused" && d.status === "applied") {
    const step = num(d.params.sensor_step_m);
    const offset = num(d.params.pitch_offset_deg_median);
    return (
      "Estimated from the animal's pitch and the depth sensor: swim speed times the sine of pitch predicts depth " +
      `between readings, and each reading corrects it${step != null ? ` (sensor step ${step.toFixed(2)} m)` : ""}.` +
      (offset != null ? ` The fit found a median pitch offset of ${deg(offset)}.` : "")
    );
  }
  if (d.method === "acausal_interpolate") return "Interpolated between the depth sensor's readings, then averaged over 5 s.";
  return `${d.method} (${d.status}).`;
}

export function describeMethods(track: Track, fields: Record<string, string> = {}): Methods {
  const m = track.manifest;
  const steps: MethodLine[] = [];
  const cautions: Caution[] = [];
  /** Timing cautions, listed after the placement's. */
  const timing: Caution[] = [];
  const start = m.fixes.find((f) => f.kind === "start");
  const end = m.fixes.find((f) => f.kind === "end");
  const recordEnd = m.t0 + (m.count - 1) / m.rate_hz;
  /** Seconds between the release fix and the record's first sample, when large enough to flag. */
  let lateStart: number | null = null;

  steps.push({
    label: "Record",
    text:
      `${m.count.toLocaleString("en-US")} samples at ${m.rate_hz} Hz, ${utc(m.t0)} to ${utc(recordEnd)} ` +
      `(${duration(m.t0, recordEnd)}). Fixes: ${start ? `release ${utc(start.t)}` : "no release fix"}, ` +
      `${end ? `end ${utc(end.t)}` : "no end fix"}.`,
    guide: GUIDE.timing,
  });
  if (start && m.t0 - start.t > GAP_CAUTION_S) {
    lateStart = m.t0 - start.t;
  }
  const located = sheetUtc(fields.time_location_utc);
  if (end && located != null && Math.abs(located - end.t) > GAP_CAUTION_S) {
    timing.push({
      text:
        `The end position was fixed at ${utc(located)}, ${gap(Math.abs(located - end.t))} ` +
        `${located > end.t ? "after" : "before"} the record ends; the track is pinned to that position at the ` +
        `record's end, so any drift in between is folded into the track.`,
      guide: GUIDE.timing,
    });
  }

  steps.push({ label: "Heading", text: headingText(track), guide: GUIDE.heading });
  // The sheet says the package moved, but the run fits one attachment angle to the whole record.
  const movedUnsplit =
    track.headingSource === "tag" && (mountsOf(m.pipeline)?.length ?? 0) < 2 && PACKAGE_MOVE_NOTE.test(fields.notes ?? "");

  const placement = m.track_model_used;
  const dr = lastStep(m.pipeline, "dead_reckoning");
  let speedMS: number | null = null;
  if (placement !== "fix_interpolation") {
    let text: string;
    if (!dr) text = "Not recorded (an earlier export without a pipeline record).";
    else if (dr.method === "odba_scaled") {
      const factor = num(dr.params.odba_speed_factor);
      text =
        `Scaled by activity: ODBA (g) times ${factor ?? "a factor of"} m/s per g. The factor is a default, not ` +
        `fitted to this deployment.`;
      cautions.push({
        text: "The speed through the water is ODBA-scaled with an unfitted factor; distances along the track are not measured.",
        guide: GUIDE.speed,
      });
    } else {
      speedMS = num(dr.params.constant_speed_m_s) ?? 1;
      text = `A constant ${speedMS} m/s, assumed (the tag does not measure speed).`;
    }
    if (dr?.params.pitch_projection === true) {
      text += " Horizontally, the animal moves at this speed times the cosine of its pitch, so steep dives cover less ground.";
    }
    steps.push({ label: "Speed through the water", text, guide: GUIDE.speed });
  }

  const depth = depthText(m.pipeline);
  if (depth) steps.push({ label: "Depth", text: depth, guide: GUIDE.depth });

  const cc = lastStep(m.pipeline, "current_correction");
  if (m.pipeline && placement !== "fix_interpolation") {
    if (!cc || cc.status !== "applied") {
      steps.push({ label: "Ocean current", text: "None: the animal moves only through the water.", guide: GUIDE.current });
    } else {
      const drift = cc.params.drift_end_m as { north?: number; east?: number } | undefined;
      const driftM = drift && num(drift.north) != null && num(drift.east) != null ? Math.hypot(drift.north!, drift.east!) : null;
      const conv = currentConvergence(track);
      steps.push({
        label: "Ocean current",
        text:
          `The ${donorName(modelFromParams(cc.params))} model's current is added along the track` +
          (driftM != null ? `; by the end it has carried the animal ${km(driftM)}` : "") +
          (conv ? ` (${conv.passes} sampling passes, ${conv.converged ? "converged" : "not converged"})` : "") +
          ".",
        guide: GUIDE.current,
      });
      const note = convergenceNote(currentConvergence(track));
      if (note) cautions.push({ text: `${note}.`, guide: GUIDE.current });
    }
  }

  const missBefore = metricValue(track, "end_fix_miss_before_placement");
  const miss = metricValue(track, "end_fix_miss");
  const place = lastStep(m.pipeline, "placement");
  if (placement === "dead_reckoning") {
    steps.push({
      label: "Placement",
      text:
        "Dead reckoning from the release fix, not adjusted to the end fix" +
        (miss != null ? `: it ends ${km(miss)} from the end fix.` : "."),
      guide: GUIDE.pinning,
    });
  } else if (placement === "fix_pinned") {
    const scale = num(place?.params.scale);
    const rot = num(place?.params.rotation_deg) ?? num(m.heading_correction_deg);
    steps.push({
      label: "Placement",
      text:
        "Pinned to the end fix: dead reckoning from the release fix" +
        (missBefore != null ? ` ended ${km(missBefore)} from the end fix, so the` : ", then the") +
        ` whole track was turned${rot != null ? ` ${Math.abs(rot).toFixed(0)}°` : ""} about the release point and scaled` +
        `${scale != null ? ` by ${scale.toFixed(2)}` : ""} to end on it` +
        (scale != null && speedMS != null ? ` (the assumed ${speedMS} m/s becomes about ${(speedMS * scale).toFixed(2)} m/s).` : "."),
      guide: GUIDE.pinning,
    });
    if (rot != null && Math.abs(rot) >= ROTATION_CAUTION_DEG) {
      cautions.push({
        text:
          `Pinning had to turn the track ${Math.abs(rot).toFixed(0)}°: the dead-reckoned headings point well away from ` +
          `where the animal went. The track keeps the dead-reckoned shape between the fixes, so positions between ` +
          `them are unreliable.` +
          (movedUnsplit ? ` Part of the turn may come from the package moves the metadata sheet notes (above).` : "") +
          (lateStart != null ? ` Part of the turn may instead come from the record's late start (below).` : ""),
        guide: GUIDE.pinning,
      });
    }
    if (scale != null && (scale >= SCALE_CAUTION || scale <= 1 / SCALE_CAUTION)) {
      cautions.push({
        text:
          `Pinning ${scale > 1 ? "stretched" : "shrank"} the track by ${scale.toFixed(2)}: the assumed speed, the ` +
          `headings${cc?.status === "applied" ? ", the current" : ""} or a mix of them are off by about that much.`,
        guide: GUIDE.pinning,
      });
    }
  } else if (placement === "fix_interpolation") {
    steps.push({
      label: "Placement",
      text: "A line from the release fix to the end fix, with the tag's depth and attitude drawn along it; no dead reckoning.",
      guide: GUIDE.pinning,
    });
  } else {
    steps.push({ label: "Placement", text: placement });
  }

  if (movedUnsplit && placement !== "fix_interpolation") {
    const rot = num(place?.params.rotation_deg) ?? num(m.heading_correction_deg);
    const scale = num(place?.params.scale);
    let text =
      "The metadata sheet notes that the package moved on the animal, but this run fits one attachment angle to the " +
      "whole record; it is not split at the moves (no per-mount orientation step). After each move the headings are " +
      "off by the change, so the dead reckoning heads in a wrong direction from then on.";
    if (placement === "fix_pinned") {
      text +=
        ` Pinning corrects the whole track with one turn${rot != null ? ` (${Math.abs(rot).toFixed(0)}°)` : ""} and one ` +
        `scale${scale != null ? ` (${scale.toFixed(2)})` : ""}, which cannot undo a heading error that starts partway ` +
        `through: positions between the fixes are unreliable even though both ends are right.`;
    } else if (placement === "dead_reckoning") {
      text += ` Its miss at the end fix${miss != null ? `, ${km(miss)},` : ""} includes that error.`;
    }
    cautions.unshift({ text, guide: GUIDE.heading });
  }
  if (lateStart != null) {
    const reach = speedMS != null ? ` (at the assumed ${speedMS} m/s it could have gone up to ${km(speedMS * lateStart)})` : "";
    const head =
      `The tag's record starts ${gap(lateStart)} after the release fix, and no sensor data covers that time. `;
    let text: string;
    if (placement === "fix_pinned") {
      text =
        head +
        `Dead reckoning starts from the release position at the record's first sample, as if the animal had stayed ` +
        `there${reach}. Pinning then turns and scales the whole track about the release point to end on the end fix, ` +
        `so the unrecorded movement is folded into that turn and scale, and the track's start is not where the ` +
        `animal was when the record began.`;
    } else if (placement === "dead_reckoning") {
      text =
        head +
        `Dead reckoning starts from the release position at the record's first sample, as if the animal had stayed ` +
        `there${reach}, so the whole track is offset by wherever the animal went in that time, and its miss at the ` +
        `end fix includes that offset.`;
    } else {
      text =
        head +
        `The track begins at the release position at the record's first sample, so the animal's movement before ` +
        `then is missing from it.`;
    }
    timing.unshift({ text, guide: GUIDE.timing });
  }
  cautions.push(...timing);
  // The team's note on this deployment's methods (its methods_note field), such as fixes expected later.
  if (fields.methods_note?.trim()) cautions.push({ text: fields.methods_note.trim(), guide: GUIDE.methods });
  // Notes written into the run at export (biologger-sim provenance.notes), shown as they are.
  for (const note of m.provenance.notes ?? []) {
    if (typeof note === "string" && note.trim()) cautions.push({ text: note.trim(), guide: GUIDE.methods });
  }

  const sheet: MethodLine[] = [];
  const pkg = [fields.package_placement, fields.attachment_method, fields.package_orientation && `${fields.package_orientation}-facing`]
    .filter((x): x is string => !!x && x.trim() !== "")
    .join(", ");
  if (pkg) sheet.push({ label: "Package", text: pkg });
  if (fields.notes?.trim()) sheet.push({ label: "Notes", text: fields.notes.trim() });

  return { steps, cautions, sheet };
}

/** The section as plain text (the Collect tray's copy). */
export function methodsText(depId: string, runId: string, x: Methods): string {
  const lines = [`How ${depId} run ${runId} was made`, ...x.steps.map((s) => `- ${s.label}: ${s.text}`)];
  if (x.cautions.length) lines.push("Cautions:", ...x.cautions.map((c) => `- ${c.text}`));
  if (x.sheet.length) lines.push("From the metadata sheet:", ...x.sheet.map((s) => `- ${s.label}: ${s.text}`));
  return lines.join("\n");
}
