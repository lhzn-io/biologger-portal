import { lengthText, tempText, useUnits } from "../lib/units";
import { GuideLink } from "../components/GuideLink";
import { useState, type ReactNode } from "react";
import type { DepthScale } from "./dem";
import type { InspectorFrame } from "./inspector";
import type { ChartPick, CurrentDisplay, LineReach, TrackColor } from "./link";

const PICKS: { value: ChartPick; label: string; note: string }[] = [
  { value: "lock", label: "lock", note: "Lock the view: only the cursor moves" },
  { value: "look", label: "turn", note: "Turn to the animal: the camera stays put and faces it" },
  { value: "center", label: "center", note: "Center on the animal: the camera moves, keeping its distance and angle" },
];

const REACH_OPTIONS: { value: LineReach; label: string; note: string }[] = [
  { value: 0, label: "at track", note: "At the track: the usual length" },
  { value: 1, label: "1 cell", note: "One model cell past the track's cell each way" },
  { value: 2, label: "2 cells", note: "Two model cells past the track's cell each way" },
];

const CURRENT_OPTIONS: { value: CurrentDisplay; label: string; note: string }[] = [
  { value: "lines", label: "lines", note: "Streamlines on the model's own cells at the animal's depth" },
  { value: "arrows", label: "arrows", note: "Where the water flows; longer is faster" },
  { value: "off", label: "off", note: "Not drawn" },
];

const sel = "rounded border border-line bg-surface px-1 text-ink";

const btn = "rounded border border-line bg-panel/90 px-2 py-0.5 text-muted hover:text-ink";
/** A toggle button while on. */
const btnOn = "rounded border border-accent/70 bg-panel/90 px-2 py-0.5 text-ink";

/** Body lengths per 1 m/s the physics inspector can draw its arrows at. */
const INSPECTOR_SCALES = [0.5, 1, 2, 4];

const TRACK_COLORS: { value: TrackColor; label: string; note: string }[] = [
  { value: "depth", label: "depth", note: "Animal depth" },
  { value: "odba", label: "ODBA", note: "ODBA (body acceleration), an activity measure, averaged along the line" },
  { value: "current", label: "current", note: "Ocean current speed: the model current the track was corrected with, averaged along the line" },
  { value: "temperature", label: "temp.", note: "Water temperature from the tag's sensor, averaged along the line" },
];

/** The Controls sections, in order; which are open is kept in this browser. */
type SectionId = "inspector" | "view" | "color" | "current" | "overlays" | "pick";
const OPEN_STORE = "biologger-portal:scene-controls-open";
const DEFAULT_OPEN: SectionId[] = ["inspector", "view"];

function readOpen(): Set<SectionId> {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(OPEN_STORE) ?? "null") as unknown;
    if (Array.isArray(v)) return new Set(v.filter((x): x is SectionId => typeof x === "string") as SectionId[]);
  } catch {
    // a bad stored value falls back to the default
  }
  return new Set(DEFAULT_OPEN);
}

/**
 * One collapsible group of controls. Closed, its heading shows the current setting (`state`); `guide`, where given,
 * puts a book link to the guide's explanation beside the title.
 */
function Section({
  id,
  title,
  state,
  guide,
  open,
  onToggle,
  children,
}: {
  id: SectionId;
  title: string;
  state: string;
  guide?: string;
  open: boolean;
  onToggle: (id: SectionId, open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <details className="group border-t border-line/60 first:border-t-0" open={open} onToggle={(e) => onToggle(id, e.currentTarget.open)}>
      <summary className="flex cursor-pointer list-none items-center gap-1.5 py-1.5 text-ink [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="inline-block w-2 text-muted transition-transform group-open:rotate-90">
          ▸
        </span>
        <span>{title}</span>
        {guide && <GuideLink to={guide} />}
        {!open && <span className="ml-auto truncate pl-2 text-muted">{state}</span>}
      </summary>
      <div className="space-y-1.5 pb-2 pl-3.5">{children}</div>
    </details>
  );
}

/** A row of radio buttons with short labels; each option's `note`, where given, is its hover title. */
function Choice<T extends string | number>({
  name,
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  name: string;
  label: string;
  options: { value: T; label: string; note?: string }[];
  value: T;
  onChange: (v: T) => void;
  disabled?: (v: T) => string | null;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
      {options.map((o) => {
        const off = disabled?.(o.value) ?? null;
        return (
          <label key={String(o.value)} className={`flex items-center gap-1 ${off ? "opacity-50" : ""}`} title={off ?? o.note}>
            <input type="radio" name={name} disabled={!!off} checked={value === o.value && !off} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        );
      })}
    </div>
  );
}

/** A short label and a dropdown; the chosen option's `note` (or a disabled option's reason) is the hover title. */
function Menu<T extends string | number>({
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  label: string;
  options: { value: T; label: string; note: string }[];
  value: T;
  onChange: (v: T) => void;
  disabled?: (v: T) => string | null;
}) {
  const chosen = options.find((o) => o.value === value);
  return (
    <label className="flex items-center gap-2" title={chosen?.note}>
      <span className="w-12 shrink-0">{label}</span>
      <select
        className={`${sel} min-w-0 flex-1`}
        value={String(value)}
        onChange={(e) => onChange(options.find((o) => String(o.value) === e.target.value)!.value)}
      >
        {options.map((o) => {
          const off = disabled?.(o.value) ?? null;
          return (
            <option key={String(o.value)} value={String(o.value)} disabled={!!off} title={off ?? o.note}>
              {o.label}
            </option>
          );
        })}
      </select>
    </label>
  );
}

/** A checkbox with a short label; `note` is its hover title. */
function Check({
  label,
  note,
  checked,
  onChange,
  disabled,
}: {
  label: ReactNode;
  note: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className={`flex items-center gap-1.5 ${disabled ? "opacity-50" : ""}`} title={note}>
      <input type="checkbox" disabled={disabled} checked={checked && !disabled} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

/**
 * The 3D view's controls, top right: zoom to the animal and reset the view always shown, the rest behind "Controls",
 * in collapsible sections (physics inspector, view, track color, current, overlays, chart clicks). The panel never
 * reaches past the bottom of the view; it scrolls inside it instead.
 */
export default function SceneControls({
  onFocus,
  studio,
  onStudio,
  fullscreen,
  onFullscreen,
  onHome,
  exaggeration,
  onExaggeration,
  follow,
  onFollow,
  basis,
  onBasis,
  pick,
  onPick,
  trackColor,
  onTrackColor,
  hasOdba,
  hasCurrent,
  hasTemperature,
  speciesScale,
  trackScale,
  species,
  inspector,
  onInspector,
  inspectorScale,
  onInspectorScale,
  display,
  onDisplay,
  hasField,
  anim,
  onAnim,
  reducedMotion,
  reach,
  onReach,
  tilt,
  onTilt,
  hasVertical,
  hover,
  onHover,
  thermo,
  onThermo,
  hasThermocline,
  tempRange,
  tempMid,
  onTempMid,
}: {
  onFocus: () => void;
  /** The view fills the browser window. */
  studio: boolean;
  onStudio: () => void;
  /** The view is in the browser's full screen. */
  fullscreen: boolean;
  onFullscreen: () => void;
  onHome: () => void;
  exaggeration: number;
  onExaggeration: (x: number) => void;
  follow: boolean;
  onFollow: (on: boolean) => void;
  basis: DepthScale["basis"];
  onBasis: (b: DepthScale["basis"]) => void;
  /** The species scale, or null when the track has no species to share one with. */
  speciesScale: DepthScale | null;
  /** What a click on an "Along the track" chart does to the camera. */
  pick: ChartPick;
  onPick: (p: ChartPick) => void;
  trackColor: TrackColor;
  onTrackColor: (c: TrackColor) => void;
  /** The track bundle has an ODBA column. */
  hasOdba: boolean;
  /** The track bundle has the applied ocean current. */
  hasCurrent: boolean;
  /** The track bundle has water temperature. */
  hasTemperature: boolean;
  trackScale: DepthScale;
  species?: string;
  /** The physics inspector when shown (always drawn locked to the heading; a link's old "north" also shows it), or null. */
  inspector: InspectorFrame | null;
  onInspector: (frame: InspectorFrame | null) => void;
  /** Body lengths per 1 m/s in the inspector. */
  inspectorScale: number;
  onInspectorScale: (scale: number) => void;
  /** How the current is shown: streamlines, arrows or not at all. */
  display: CurrentDisplay;
  onDisplay: (d: CurrentDisplay) => void;
  /** The track bundle has the model's own cells around the track (for the streamlines). */
  hasField: boolean;
  /** The streamlines' marks move; the system asks for reduced motion (then they hold still). */
  anim: boolean;
  onAnim: (on: boolean) => void;
  reducedMotion: boolean;
  /** Model cells each half of a streamline reaches past the seed's (0: the usual length, near the track). */
  reach: LineReach;
  onReach: (r: LineReach) => void;
  /** The arrows tilt with the vertical current. */
  tilt: boolean;
  onTilt: (on: boolean) => void;
  /** The track's model gives a vertical current. */
  hasVertical: boolean;
  /** The hover readout is shown. */
  hover: boolean;
  onHover: (on: boolean) => void;
  /** Thermocline disks under the animal are shown. */
  thermo: boolean;
  onThermo: (on: boolean) => void;
  /** The tag's profiles show at least one thermocline. */
  hasThermocline: boolean;
  /** The temperature scale's ends (degC), null without temperature; and its chosen middle, null for halfway. */
  tempRange: [number, number] | null;
  tempMid: number | null;
  onTempMid: (mid: number | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [sections, setSections] = useState<Set<SectionId>>(readOpen);
  const toggle = (id: SectionId, on: boolean) =>
    setSections((prev) => {
      if (prev.has(id) === on) return prev;
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      globalThis.localStorage?.setItem(OPEN_STORE, JSON.stringify([...next]));
      return next;
    });
  useUnits();
  const shownColor: TrackColor =
    (trackColor === "odba" && !hasOdba) || (trackColor === "current" && !hasCurrent) || (trackColor === "temperature" && !hasTemperature)
      ? "depth"
      : trackColor;
  const shownDisplay = display === "lines" && !hasField ? "off" : display === "arrows" && !hasCurrent ? "off" : display;
  const overlays = [thermo && hasThermocline ? "thermoclines" : null, hover ? "tooltip" : null].filter(Boolean).join(", ") || "none";
  return (
    <div className="pointer-events-none absolute top-2 right-2 bottom-2 z-20 flex flex-col items-end gap-1 text-xs">
      <div className="pointer-events-auto flex items-center gap-1">
        <span className="rounded border border-line bg-panel/90 px-1.5 py-0.5">
          <GuideLink to="viewer.html#moving-the-view" />
        </span>
        <button type="button" className={btn} onClick={onFocus} title="Glide to the animal at the cursor time">
          Zoom to animal
        </button>
        <button
          type="button"
          className={follow ? btnOn : btn}
          aria-pressed={follow}
          onClick={() => onFollow(!follow)}
          title="Follow the animal: the view orbits it as it moves; drag to circle, wheel to zoom"
        >
          Follow
        </button>
        <button type="button" className={btn} onClick={onHome}>
          Reset view
        </button>
        {!fullscreen && (
          <button type="button" className={btn} onClick={onStudio} title="Fill the browser window with the 3D view (Esc to leave)">
            {studio ? "Exit studio" : "Studio"}
          </button>
        )}
        {document.fullscreenEnabled && (
          <button type="button" className={btn} onClick={onFullscreen} title="Show the 3D view full screen (Esc to leave)">
            {fullscreen ? "Exit full screen" : "Full screen"}
          </button>
        )}
        <button
          type="button"
          className={inspector ? btnOn : btn}
          aria-pressed={!!inspector}
          onClick={() => onInspector(inspector ? null : "heading")}
          title="The animal at its attitude, with its velocities through the water, of the current and over the ground"
        >
          Physics
        </button>
        <button type="button" className={btn} aria-expanded={open} aria-controls="scene-controls" onClick={() => setOpen(!open)}>
          Controls {open ? "▴" : "▾"}
        </button>
      </div>
      {open && (
        <div
          id="scene-controls"
          className="scroll-slim pointer-events-auto min-h-0 w-56 overflow-y-auto overscroll-contain rounded-md border border-muted/40 bg-panel/95 px-3 py-1.5 text-muted shadow-lg shadow-black/50"
        >
          <Section
            id="inspector"
            title="Physics"
            guide="viewer.html#physics-inspector"
            state={inspector ? "shown" : "hidden"}
            open={sections.has("inspector")}
            onToggle={toggle}
          >
            <div className="flex items-center gap-2">
              <Check
                label="Show"
                note="The physics inspector: the animal at its attitude, with its velocities"
                checked={inspector !== null}
                onChange={(on) => onInspector(on ? "heading" : null)}
              />
              <select
                className={`${sel} ml-auto`}
                title="Arrow scale: the animal's body lengths per 1 m/s"
                aria-label="Arrow scale, body lengths per 1 m/s"
                value={inspectorScale}
                onChange={(e) => onInspectorScale(Number(e.target.value))}
              >
                {INSPECTOR_SCALES.map((s) => (
                  <option key={s} value={s}>
                    {s} {s === 1 ? "length" : "lengths"} per m/s
                  </option>
                ))}
              </select>
            </div>
          </Section>
          <Section id="view" title="View" guide="viewer.html#moving-the-view" state={`vert. ${exaggeration}x`} open={sections.has("view")} onToggle={toggle}>
            <label className="flex items-center gap-2" title="Vertical exaggeration of depths and terrain">
              <span className="shrink-0">
                vert. <span className="font-mono">{exaggeration}x</span>
              </span>
              <input
                type="range"
                className="min-w-0 flex-1"
                aria-label="Vertical exaggeration"
                min={1}
                max={20}
                value={exaggeration}
                onChange={(e) => onExaggeration(Number(e.target.value))}
              />
            </label>
          </Section>
          <Section
            id="color"
            title="Track color"
            state={TRACK_COLORS.find((c) => c.value === shownColor)!.label}
            open={sections.has("color")}
            onToggle={toggle}
          >
            <Choice
              name="track-color"
              label="Track color"
              options={TRACK_COLORS}
              value={shownColor}
              onChange={onTrackColor}
              disabled={(c) =>
                c === "odba" && !hasOdba
                  ? "ODBA: not in this track bundle"
                  : c === "current" && !hasCurrent
                    ? "Current: no current correction in this track"
                    : c === "temperature" && !hasTemperature
                      ? "Temperature: not in this track bundle"
                      : null
              }
            />
            {shownColor === "depth" && (
              <Choice
                name="depth-basis"
                label="Depth scale"
                options={[
                  {
                    value: "species",
                    label: `species${speciesScale ? ` ${lengthText(speciesScale.max)}` : ""}`,
                    note: `Depth colors: one scale for every ${species ?? "species"} track, 0 to the deepest of them`,
                  },
                  {
                    value: "track",
                    label: `track ${lengthText(trackScale.max)}`,
                    note: "Depth colors: this track's own scale, 0 to its deepest",
                  },
                ]}
                value={basis === "species" && speciesScale ? "species" : "track"}
                onChange={onBasis}
                disabled={(b) => (b === "species" && !speciesScale ? "No species recorded" : null)}
              />
            )}
            {tempRange && shownColor === "temperature" && (
              <div className="flex items-center gap-2">
                <Check
                  label="mid"
                  note="Set the temperature where the colors turn from cool to warm"
                  checked={tempMid != null}
                  onChange={(on) => onTempMid(on ? Math.round(tempRange[0] + tempRange[1]) / 2 : null)}
                />
                {tempMid != null && (
                  <>
                    <input
                      type="range"
                      className="min-w-0 flex-1"
                      min={tempRange[0] + 0.5}
                      max={tempRange[1] - 0.5}
                      step={0.5}
                      value={tempMid}
                      aria-label="Middle of the temperature scale, degrees C"
                      onChange={(e) => onTempMid(Number(e.target.value))}
                    />
                    <span className="font-mono">{tempText(tempMid)}</span>
                  </>
                )}
              </div>
            )}
          </Section>
          <Section
            id="current"
            title="Current"
            guide="viewer.html#current-direction"
            state={shownDisplay === "lines" ? `lines, ${REACH_OPTIONS.find((o) => o.value === reach)?.label ?? ""}` : shownDisplay}
            open={sections.has("current")}
            onToggle={toggle}
          >
            <Menu
              label="show"
              options={CURRENT_OPTIONS}
              value={shownDisplay}
              onChange={onDisplay}
              disabled={(d) =>
                d === "lines" && !hasField ? "No model cells in this track" : d === "arrows" && !hasCurrent ? "No current correction in this track" : null
              }
            />
            {display === "lines" && hasField && (
              <>
                <Menu label="length" options={REACH_OPTIONS} value={reach} onChange={onReach} />
                <Check
                  label="Animate"
                  note={
                    reducedMotion
                      ? "Held still: your system asks for reduced motion"
                      : "Marks move with the water, 1 m/s across the view in 20 s, also while paused"
                  }
                  checked={anim}
                  onChange={onAnim}
                  disabled={reducedMotion}
                />
              </>
            )}
            {display === "arrows" && hasCurrent && (
              <Check
                label="Tilt with vertical"
                note={hasVertical ? "Arrows tilt with rising or sinking water, exaggerated like the depth" : "This model gives no vertical current"}
                checked={tilt}
                onChange={onTilt}
                disabled={!hasVertical}
              />
            )}
          </Section>
          <Section id="overlays" title="Overlays" state={overlays} open={sections.has("overlays")} onToggle={toggle}>
            <div className="flex items-center gap-1.5">
              <Check
                label="Thermoclines"
                note={
                  hasThermocline
                    ? `Disks 1 km across under the animal, from the tag's own dive profiles${tempMid != null ? `; dashed ring at ${tempText(tempMid)}` : ""}`
                    : "No temperature profile in this track"
                }
                checked={thermo}
                onChange={onThermo}
                disabled={!hasThermocline}
              />
              <GuideLink to="viewer.html#thermoclines" />
            </div>
            <div className="flex items-center gap-1.5">
              <Check label="Track tooltip" note="The values under the pointer, on the track, a current line or an arrow" checked={hover} onChange={onHover} />
              <GuideLink to="viewer.html#hover-readout" />
            </div>
          </Section>
          <Section id="pick" title="Chart click" state={PICKS.find((p) => p.value === pick)?.label ?? ""} open={sections.has("pick")} onToggle={toggle}>
            <Choice name="chart-pick" label="A click on a chart below" options={PICKS} value={pick} onChange={onPick} />
          </Section>
        </div>
      )}
    </div>
  );
}
