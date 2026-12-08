import { useState, type ReactNode } from "react";
import { GuideLink } from "../components/GuideLink";
import { activityColor, type ActivityScale } from "./activity";
import { currentColor, currentRampColor, donorAgency, donorCredit, modelPhrase, type CurrentScale } from "./current";
import type { OceanModel } from "./track";
import { LENGTH_FULL_M_S } from "./currentArrows";
import { elevationColor, trackDepthColor, type DepthScale } from "./dem";
import { temperatureColor, type TemperatureScale } from "./temperature";
import {
  fromLength,
  fromSpeed,
  fromTemp,
  rangeTicks,
  speedIsSI,
  tempIsSI,
  tempText,
  toLength,
  toSpeed,
  toTemp,
  unitLabels,
  useUnits,
} from "../lib/units";

/** A quantity a color bar can show in the chosen units. */
type Quantity = "length" | "speed" | "temp";

/** SI to display and back, for a quantity in the chosen units; null when it shows in SI. */
function converter(q: Quantity | undefined): { to: (v: number) => number; from: (v: number) => number } | null {
  if (q === "length" || q === "speed") {
    if (speedIsSI()) return null;
    return q === "length" ? { to: (v) => toLength(v), from: (v) => fromLength(v) } : { to: (v) => toSpeed(v), from: (v) => fromSpeed(v) };
  }
  if (q === "temp") return tempIsSI() ? null : { to: (v) => toTemp(v), from: (v) => fromTemp(v) };
  return null;
}

type Rgb = [number, number, number];

const css = ([r, g, b]: Rgb) => `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)})`;

/**
 * A horizontal color bar for a value range. With `open`, the last tick reads "N+" because colors saturate
 * beyond it; a scale fitted to the data it colors has no values past its end.
 */
function ColorBar({
  label,
  note,
  min = 0,
  max,
  color,
  ticks,
  open = true,
  quantity,
}: {
  label: string;
  note?: ReactNode;
  /** The bar's left end (0 unless the scale starts elsewhere, as temperature does). */
  min?: number;
  max: number;
  color: (v: number) => Rgb;
  ticks: number[];
  open?: boolean;
  /** The quantity, for ticks in the chosen units (the data's own `ticks` stand in SI). */
  quantity?: Quantity;
}) {
  // In other units: round ticks of the display unit, placed at their SI values; an open bar ends on its own end.
  const conv = converter(quantity);
  const shown: { at: number; label: number }[] = conv
    ? (() => {
        const lo = conv.to(min);
        const hi = conv.to(max);
        const inner = rangeTicks(lo, hi, 3).filter((d) => !open || hi - d > 0.15 * (hi - lo));
        if (open) inner.push(Number(hi.toPrecision(2)));
        return inner.map((d) => ({ at: conv.from(d), label: d }));
      })()
    : ticks.map((t) => ({ at: t, label: t }));
  const stops = Array.from({ length: 13 }, (_, k) => {
    const v = min + (k / 12) * (max - min);
    return `${css(color(v))} ${((k / 12) * 100).toFixed(1)}%`;
  });
  return (
    <div>
      <p className="mb-0.5">{label}</p>
      {note && <p className="-mt-0.5 mb-0.5 opacity-80">{note}</p>}
      <div className="h-2 rounded-sm" style={{ background: `linear-gradient(to right, ${stops.join(", ")})` }} />
      <div className="relative h-3 font-mono">
        {shown.map((t, k) => (
          <span
            key={t.label}
            className="absolute"
            style={{ left: `${((t.at - min) / (max - min || 1)) * 100}%`, transform: `translateX(${k === 0 ? 0 : k === shown.length - 1 ? -100 : -50}%)` }}
          >
            {t.label}
            {open && k === shown.length - 1 ? "+" : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

const ARROW_KEY_MIN = 0.02;
const ARROW_KEY_MAX = 3.1;
const ARROW_TICKS = [0.02, 0.1, 0.5, 3.1];

/**
 * The current arrows' (or streamlines') key: the standard currents ramp on its log speed scale, in the table drawn over
 * the seafloor under the animal (`table`): the dark one over shallow (pale) seafloor, the light one over deep.
 */
function ArrowKey({
  model,
  tilt,
  lines = null,
  table,
}: {
  model: OceanModel;
  tilt: number | null;
  lines?: { moving: boolean; reach?: number } | null;
  table: "light" | "dark";
}) {
  const at = (f: number) => ARROW_KEY_MIN * (ARROW_KEY_MAX / ARROW_KEY_MIN) ** f;
  const bar = (table: "light" | "dark") =>
    `linear-gradient(to right, ${Array.from({ length: 13 }, (_, k) => `${css(currentRampColor(at(k / 12), table))} ${((k / 12) * 100).toFixed(1)}%`).join(", ")})`;
  const pos = (v: number) => (Math.log(v / ARROW_KEY_MIN) / Math.log(ARROW_KEY_MAX / ARROW_KEY_MIN)) * 100;
  // In other units each tick reads its speed to one figure, placed where that speed is.
  const ticks = speedIsSI() ? ARROW_TICKS.map((t) => ({ at: t, label: t })) : ARROW_TICKS.map((t) => Number(toSpeed(t).toPrecision(1))).map((d) => ({ at: fromSpeed(d), label: d }));
  const unit = unitLabels().speed;
  return (
    <div>
      <p className="mb-0.5 flex items-center gap-1">
        {lines ? `Current lines (${unit})` : `Current arrows (${unit})`}
        <span className="pointer-events-auto">
          <GuideLink to="viewer.html#current-direction" />
        </span>
      </p>
      {lines ? (
        <p className="-mt-0.5 mb-0.5 opacity-80">
          {donorAgency(model)}
        </p>
      ) : (
        <p className="-mt-0.5 mb-0.5 opacity-80">
          {modelPhrase(model)}; head on the track, tail upstream; full length at {speedIsSI() ? LENGTH_FULL_M_S : Number(toSpeed(LENGTH_FULL_M_S).toPrecision(2))}
          {tilt != null && `; tilted by the vertical current, x${tilt} like the depth`}
        </p>
      )}
      <div className="h-1.5 rounded-sm" style={{ background: bar(table) }} />
      <div className="relative h-3 font-mono">
        {ticks.map((t, k) => (
          <span
            key={t.label}
            className="absolute"
            style={{ left: `${Math.min(100, Math.max(0, pos(t.at)))}%`, transform: `translateX(${k === 0 ? 0 : k === ticks.length - 1 ? -100 : -50}%)` }}
          >
            {t.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * Color keys for the terrain and the track: by depth (`depth`, meters below the surface; `species` names whose
 * tracks a species scale spans), by ODBA (`activity`) or by the applied current's speed (`current`); and for the
 * current arrows (`arrows`, the current's scale when they are drawn).
 */
export function Legend({
  depth,
  activity,
  current,
  arrows,
  lines = null,
  arrowTilt = null,
  currentTable = "dark",
  temperature,
  temperatureMid = null,
  species,
}: {
  depth?: DepthScale | null;
  activity?: ActivityScale | null;
  current?: CurrentScale | null;
  /** The current arrows are drawn (the current's scale, for the model's name). */
  arrows?: CurrentScale | null;
  /** The streamlines are drawn: the model, and whether their marks move. */
  lines?: { model: OceanModel; moving: boolean; reach?: number } | null;
  /** The arrows tilt with the vertical current: the scene's vertical exaggeration, else null. */
  arrowTilt?: number | null;
  /** The current ramp's table over the seafloor under the animal: "light" over deep seafloor, else "dark". */
  currentTable?: "light" | "dark";
  /** The track is colored by water temperature: its scale. */
  temperature?: TemperatureScale | null;
  /** The temperature scale's chosen middle (degC); null for halfway. */
  temperatureMid?: number | null;
  species?: string;
}) {
  useUnits();
  const units = unitLabels();
  return (
    <div className="pointer-events-none absolute top-2 left-2 w-44 space-y-1 rounded bg-panel/85 px-2 py-1.5 text-[10px] text-muted">
      <ColorBar label={`Seafloor depth (${units.length})`} max={3000} color={(d) => elevationColor(-d)} ticks={[0, 1000, 2000, 3000]} quantity="length" />
      {depth && (
        <ColorBar
          label={`Animal depth (${units.length})`}
          quantity="length"
          note={depth.basis === "species" && species ? <>all <i>{species}</i> tracks</> : "this track only"}
          max={depth.max}
          color={(d) => trackDepthColor(d, depth.max)}
          ticks={depth.ticks}
          open={false}
        />
      )}
      {temperature && (
        <ColorBar
          label={`Water temperature (${units.temp})`}
          quantity="temp"
          note={`mean per ${Math.round(temperature.stretch_s)} s (per sample up close), this track${temperatureMid != null ? `; middle ${tempText(temperatureMid)}` : ""}`}
          min={temperature.lo}
          max={temperature.hi}
          color={(v) => temperatureColor(v, temperature.lo, temperature.hi, temperatureMid)}
          ticks={temperature.ticks}
          open={false}
        />
      )}
      {activity && (
        <ColorBar
          label={`Animal ODBA (${activity.unit})`}
          note={`mean per ${Math.round(activity.stretch_s)} s (per sample up close), this track`}
          max={activity.max}
          color={(v) => activityColor(v, activity.max)}
          ticks={activity.ticks}
        />
      )}
      {current && (
        <ColorBar
          label={`Ocean current (${units.speed})`}
          quantity="speed"
          note={`${modelPhrase(current.model)}, mean per ${Math.round(current.stretch_s)} s (per sample up close); gray: no value`}
          max={current.max}
          color={(v) => currentColor(v, current.max)}
          ticks={current.ticks}
        />
      )}
      {arrows && <ArrowKey model={arrows.model} tilt={arrowTilt} table={currentTable} />}
      {lines && <ArrowKey model={lines.model} tilt={null} lines={lines} table={currentTable} />}
    </div>
  );
}

const ATTRIBUTION = "Topobathymetry: GEBCO 2025, GMRT (CC BY 4.0), NOAA BlueTopo, NCEI BAG; fused by topobathykit";

/**
 * The data credits behind a small (i), for the map and the 3D view: the terrain, and the ocean model of every shown
 * track with a current correction (`donors`, as the bundles name them).
 */
export function Credits({ donors = [] }: { donors?: (OceanModel | string | null | undefined)[] }) {
  const [open, setOpen] = useState(false);
  const ocean = [...new Set(donors.map(donorCredit).filter((c): c is string => c != null))];
  return (
    <div className="absolute right-2 bottom-2 flex items-end gap-1 text-[10px]">
      {open && (
        <div className="max-w-72 space-y-0.5 rounded bg-panel/90 px-2 py-1 text-muted">
          <p>{ATTRIBUTION}</p>
          {ocean.map((c) => (
            <p key={c}>{c}</p>
          ))}
        </div>
      )}
      <button
        type="button"
        aria-label={open ? "Hide data credits" : "Show data credits"}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="h-5 w-5 rounded-full border border-line bg-panel/90 font-serif text-xs text-muted italic hover:text-ink"
      >
        i
      </button>
    </div>
  );
}
