import { setUnits, SPEED_UNITS, TEMP_UNITS, useUnits } from "../lib/units";

/** The header's unit toggles: speed (with lengths following it) and temperature. Kept in this browser. */
export function UnitsControl() {
  const u = useUnits();
  const seg = (on: boolean) => (on ? "px-1.5 py-0.5 text-ink bg-line/60" : "px-1.5 py-0.5 text-muted hover:text-ink");
  return (
    <span className="flex items-center gap-2 text-xs" title="Display units, kept in this browser; see the guide's Units section">
      <span role="radiogroup" aria-label="Speed and length units" className="flex overflow-hidden rounded border border-line">
        {SPEED_UNITS.map((s) => (
          <button key={s} type="button" role="radio" aria-checked={u.speed === s} className={seg(u.speed === s)} onClick={() => setUnits({ speed: s })}>
            {s}
          </button>
        ))}
      </span>
      <span role="radiogroup" aria-label="Temperature units" className="flex overflow-hidden rounded border border-line">
        {TEMP_UNITS.map((t) => (
          <button key={t} type="button" role="radio" aria-checked={u.temp === t} className={seg(u.temp === t)} onClick={() => setUnits({ temp: t })}>
            °{t}
          </button>
        ))}
      </span>
    </span>
  );
}
