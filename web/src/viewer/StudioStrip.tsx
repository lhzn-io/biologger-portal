import { lengthText, speedText, tempText, useUnits } from "../lib/units";
import { useEffect, useMemo, useRef, useState } from "react";
import { valueAt } from "./playback";
import type { Dem } from "./dem";
import {
  availableSeries,
  envelope,
  indexAtFraction,
  LIGHT_SHADE,
  lightSpans,
  moonlitShade,
  moonlitSpans,
  sharedRanges,
  type StripSeries,
} from "./strip";
import { indexAt, timeOf, type Track } from "./track";

const HEIGHT = 84; // the plot, CSS px
const STORE = "biologger.studioStrip"; // the viewer's chosen series, kept in this browser only

function readChosen(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? "null") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : ["depth"];
  } catch {
    return ["depth"];
  }
}

function fmt(v: number, s: StripSeries): string {
  if (!Number.isFinite(v)) return "--";
  // Depths, speeds and temperatures in the chosen units; the rest as the data give them.
  if (s.unit === "m") return lengthText(v, s.digits);
  if (s.unit === "m/s") return speedText(v, s.digits);
  if (s.unit === "°C") return tempText(v, s.digits);
  return `${v.toFixed(s.digits)}${s.unit === "°" ? "°" : ` ${s.unit}`}`;
}

/**
 * The studio view's timeline: the chosen series drawn see-through over the 3D view, nautical twilight and night
 * shaded, the fixes marked, and the time cursor. A click or drag anywhere on it moves the cursor; with it focused,
 * the arrow keys step (shift for ten times as far).
 */
export default function StudioStrip({
  track,
  dem,
  cursor,
  onCursor,
  moments = [],
  right,
}: {
  track: Track;
  /** The terrain under the track, for the seafloor series; null without one. */
  dem: Dem | null;
  cursor: number;
  onCursor: (i: number) => void;
  /** Saved moments of this deployment: marked along the top; a click moves the cursor to one. */
  moments?: { id: string; t: number; title: string; own: boolean }[];
  /** CSS px kept clear on the right, for the physics inspector. */
  right: number;
}) {
  useUnits();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [chosen, setChosen] = useState<string[]>(readChosen);
  const series = useMemo(() => availableSeries(track, dem), [track, dem]);
  // Each series' values, computed once per track (dynamic acceleration is derived from three columns).
  const data = useMemo(() => new Map(series.map((s) => [s.key, s.values(track, dem)!])), [series, track, dem]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.floor(el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Keyed on the choice, not the array, so playback (a new cursor every frame) does not redo the envelopes.
  const chosenKey = chosen.join(",");
  const shown = useMemo(() => series.filter((s) => chosenKey.split(",").includes(s.key)), [series, chosenKey]);
  const paths = useMemo(() => {
    if (width < 2) return [];
    const envs = shown.map((s) => ({ s, ...envelope(data.get(s.key)!, width) }));
    const ranges = sharedRanges(envs);
    return envs.map(({ s, lo, hi }) => {
      const [min, max] = ranges.get(s.key)!;
      const span = max - min || 1;
      const y = (v: number) => {
        const f = (v - min) / span;
        return 2 + (s.down ? f : 1 - f) * (HEIGHT - 4);
      };
      if (s.dash) {
        // A line through each column's middle, broken where a column has no value.
        let d = "";
        let pen = "M";
        for (let c = 0; c < width; c++) {
          if (!Number.isFinite(lo[c]!)) {
            pen = "M";
            continue;
          }
          d += `${pen}${c + 0.5},${y((lo[c]! + hi[c]!) / 2).toFixed(1)}`;
          pen = "L";
        }
        return { key: s.key, color: s.color, d, dash: s.dash };
      }
      // The envelope as one closed band: along the column maxima, back along the minima.
      let d = "";
      let open = false;
      const top: string[] = [];
      const flush = (bottom: string[]) => {
        if (top.length) d += `M${top.join("L")}L${bottom.reverse().join("L")}Z`;
        top.length = 0;
      };
      let bottom: string[] = [];
      for (let c = 0; c < width; c++) {
        if (Number.isFinite(lo[c]!)) {
          top.push(`${c},${y(s.down ? lo[c]! : hi[c]!).toFixed(1)}`);
          bottom.push(`${c + 1},${y(s.down ? hi[c]! : lo[c]!).toFixed(1)}`);
          open = true;
        } else if (open) {
          flush(bottom);
          bottom = [];
          open = false;
        }
      }
      flush(bottom);
      return { key: s.key, color: s.color, d, dash: undefined };
    });
  }, [shown, data, width]);
  // Twilight and night, with their edges at the sun's crossing times, placed on the strip's time axis.
  const lights = useMemo(() => {
    if (width < 2) return null;
    const t0 = timeOf(track, 0);
    const span = timeOf(track, track.count - 1) - t0 || 1;
    const x = (t: number) => ((t - t0) / span) * width;
    return {
      bands: lightSpans(track, width).map((l) => ({ x0: x(l.t0), x1: x(l.t1), ...LIGHT_SHADE[l.light] })),
      moon: moonlitSpans(track, width).map((m) => ({ x0: x(m.t0), x1: x(m.t1), ...moonlitShade(m.lit) })),
    };
  }, [track, width]);
  const fixes = track.manifest.fixes.map((f) => ({ kind: f.kind, x: (indexAt(track, f.t) / Math.max(1, track.count - 1)) * width }));
  const x = (cursor / Math.max(1, track.count - 1)) * width;
  const t0 = timeOf(track, 0);
  const t1 = timeOf(track, track.count - 1);
  const marks = moments
    .filter((m) => m.t >= t0 && m.t <= t1)
    .map((m) => ({ ...m, i: indexAt(track, m.t), x: (indexAt(track, m.t) / Math.max(1, track.count - 1)) * width }));

  const seekAt = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    onCursor(indexAtFraction(track, (clientX - r.left) / r.width));
  };
  const toggle = (key: string) => {
    const next = chosen.includes(key) ? chosen.filter((k) => k !== key) : [...chosen, key];
    setChosen(next);
    try {
      localStorage.setItem(STORE, JSON.stringify(next));
    } catch {
      // a private window or blocked storage: the choice lasts for this page only
    }
  };

  return (
    <div
      className="absolute bottom-14 left-2 rounded border border-line/60 bg-panel/40 px-2 pt-1 pb-1.5 text-[11px] backdrop-blur-[1px]"
      style={{ right }}
    >
      <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-0.5" role="group" aria-label="Series on the timeline">
        {series.map((s) => {
          const on = chosen.includes(s.key);
          const v = valueAt(data.get(s.key)!, cursor);
          return (
            <button
              key={s.key}
              type="button"
              aria-pressed={on}
              title={`${on ? "Hide" : "Show"} ${s.label}${s.note ? `. ${s.note}` : ""}`}
              className={`flex items-center gap-1 rounded px-1 ${on ? "text-ink" : "text-muted opacity-70 hover:opacity-100"}`}
              onClick={() => toggle(s.key)}
            >
              <span style={{ color: s.color }}>{s.dash ? (on ? "┅" : "┄") : on ? "■" : "□"}</span>
              {s.label}
              {on && <span className="font-mono text-muted">{fmt(v, s)}</span>}
            </button>
          );
        })}
      </div>
      <div
        ref={box}
        role="slider"
        tabIndex={0}
        aria-label="Time along the track"
        aria-valuemin={0}
        aria-valuemax={track.count - 1}
        aria-valuenow={Math.round(cursor)}
        className="relative cursor-ew-resize touch-none outline-none focus-visible:ring-1 focus-visible:ring-accent"
        style={{ height: HEIGHT }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          seekAt(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) seekAt(e.clientX);
        }}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          const step = Math.max(1, Math.round(track.count / Math.max(1, width))) * (e.shiftKey ? 10 : 1);
          onCursor(Math.max(0, Math.min(track.count - 1, Math.round(cursor) + (e.key === "ArrowLeft" ? -step : step))));
        }}
      >
        <svg width={width} height={HEIGHT} className="block">
          {lights && [...lights.bands, ...lights.moon].map((l) => (
            <rect key={`${l.title}${l.x0}`} x={l.x0} y={0} width={l.x1 - l.x0} height={HEIGHT} fill={l.fill}>
              <title>{l.title}</title>
            </rect>
          ))}
          {paths.map((p) =>
            p.dash ? (
              <path key={p.key} d={p.d} fill="none" stroke={p.color} strokeOpacity={0.9} strokeWidth={1.4} strokeDasharray={p.dash} />
            ) : (
              <path key={p.key} d={p.d} fill={p.color} fillOpacity={0.55} stroke={p.color} strokeOpacity={0.8} strokeWidth={0.6} />
            ),
          )}
          {fixes.map((f) => (
            <g key={f.kind}>
              <line x1={f.x} x2={f.x} y1={0} y2={HEIGHT} stroke="#e2e8f0" strokeOpacity={0.5} strokeDasharray="2 3" />
              <text x={f.x + 3} y={10} fill="#e2e8f0" fillOpacity={0.7} fontSize={9}>
                {f.kind} fix
              </text>
            </g>
          ))}
          {marks.map((m) => (
            <path
              key={m.id}
              d={`M${m.x - 5},0L${m.x + 5},0L${m.x},8Z`}
              fill={m.own ? "#a5b4fc" : "#f9a8d4"}
              stroke="#0b1220"
              strokeWidth={0.5}
              className="cursor-pointer"
              onPointerDown={(e) => {
                e.stopPropagation();
                onCursor(m.i);
              }}
            >
              <title>{`${m.title}${m.own ? "" : " (shared with you)"}`}</title>
            </path>
          ))}
          <line x1={x} x2={x} y1={0} y2={HEIGHT} stroke="#facc15" strokeWidth={1.5} />
        </svg>
      </div>
    </div>
  );
}
