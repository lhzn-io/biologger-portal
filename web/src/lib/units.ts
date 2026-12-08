/**
 * Display units, chosen in the header and kept in this browser. The data and all math stay in SI; these functions
 * convert at display only. A system is keyed by its speed unit: "m/s" shows meters, kilometers and cm/s for the
 * vertical current; "kts" shows knots, feet, nautical miles and ft/h; "mph" shows miles per hour, feet, miles and
 * ft/h. Temperature is set apart, in degrees C or F.
 */
import { useSyncExternalStore } from "react";

export type SpeedUnit = "m/s" | "kts" | "mph";
export type TempUnit = "C" | "F";
export interface Units {
  speed: SpeedUnit;
  temp: TempUnit;
}

export const SPEED_UNITS: SpeedUnit[] = ["m/s", "kts", "mph"];
export const TEMP_UNITS: TempUnit[] = ["C", "F"];
export const DEFAULT_UNITS: Units = { speed: "m/s", temp: "C" };

const FT = 0.3048;

/** One display unit: its label and how many SI units (m, m/s) one of it is. */
interface Scale {
  label: string;
  si: number;
}

interface System {
  speed: Scale;
  /** Depths, heights and short distances. */
  length: Scale;
  /** Long distances. */
  long: Scale;
  /** The vertical current. */
  vertical: Scale;
  /** Decimals for a vertical current. */
  verticalDigits: number;
}

const SYSTEMS: Record<SpeedUnit, System> = {
  "m/s": {
    speed: { label: "m/s", si: 1 },
    length: { label: "m", si: 1 },
    long: { label: "km", si: 1000 },
    vertical: { label: "cm/s", si: 0.01 },
    verticalDigits: 2,
  },
  kts: {
    speed: { label: "kn", si: 1852 / 3600 },
    length: { label: "ft", si: FT },
    long: { label: "nmi", si: 1852 },
    vertical: { label: "ft/h", si: FT / 3600 },
    verticalDigits: 1,
  },
  mph: {
    speed: { label: "mph", si: 1609.344 / 3600 },
    length: { label: "ft", si: FT },
    long: { label: "mi", si: 1609.344 },
    vertical: { label: "ft/h", si: FT / 3600 },
    verticalDigits: 1,
  },
};

const STORE = "biologger-portal:units";
let current: Units = read();
const listeners = new Set<() => void>();

function read(): Units {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(STORE) ?? "null") as Partial<Units> | null;
    return {
      speed: v && SPEED_UNITS.includes(v.speed as SpeedUnit) ? (v.speed as SpeedUnit) : DEFAULT_UNITS.speed,
      temp: v && TEMP_UNITS.includes(v.temp as TempUnit) ? (v.temp as TempUnit) : DEFAULT_UNITS.temp,
    };
  } catch {
    return { ...DEFAULT_UNITS };
  }
}

/** The units now chosen, for code outside React (the 3D view's hover, texts built on demand). */
export function getUnits(): Units {
  return current;
}

/** Chooses units, keeps them in this browser and re-renders every view that reads them. */
export function setUnits(next: Partial<Units>): void {
  current = { ...current, ...next };
  try {
    globalThis.localStorage?.setItem(STORE, JSON.stringify(current));
  } catch {
    // Private windows may refuse storage; the choice then lasts for the page.
  }
  listeners.forEach((f) => f());
}

function subscribe(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

/** The units now chosen; the calling component re-renders when they change. */
export function useUnits(): Units {
  return useSyncExternalStore(subscribe, getUnits, getUnits);
}

const sys = (u: Units) => SYSTEMS[u.speed];

/** Unit labels in the chosen system. */
export function unitLabels(u: Units = current) {
  const s = sys(u);
  return { speed: s.speed.label, length: s.length.label, long: s.long.label, vertical: s.vertical.label, temp: u.temp === "F" ? "°F" : "°C" };
}

/** A speed (m/s) in the chosen unit. */
export const toSpeed = (ms: number, u: Units = current) => ms / sys(u).speed.si;
/** A depth, height or short distance (m) in the chosen unit. */
export const toLength = (m: number, u: Units = current) => m / sys(u).length.si;
/** A long distance (m) in the chosen unit. */
export const toLong = (m: number, u: Units = current) => m / sys(u).long.si;
/** A vertical current (m/s) in the chosen unit. */
export const toVertical = (ms: number, u: Units = current) => ms / sys(u).vertical.si;
/** A temperature (degrees C) in the chosen unit. */
export const toTemp = (c: number, u: Units = current) => (u.temp === "F" ? (c * 9) / 5 + 32 : c);
/** A temperature (degrees F or C, as chosen) back to degrees C. */
export const fromTemp = (v: number, u: Units = current) => (u.temp === "F" ? ((v - 32) * 5) / 9 : v);
/** A length in the chosen unit back to meters. */
export const fromLength = (v: number, u: Units = current) => v * sys(u).length.si;

/** A value and its unit, or "--" when there is no value. */
const withUnit = (v: number, digits: number, label: string) => (Number.isFinite(v) ? `${v.toFixed(digits)} ${label}` : "--");

/** "0.29 m/s", "0.56 kn". */
export const speedText = (ms: number, digits = 2, u: Units = current) => withUnit(toSpeed(ms, u), digits, sys(u).speed.label);
/** "42 m", "138 ft". */
export const lengthText = (m: number, digits = 0, u: Units = current) => withUnit(toLength(m, u), digits, sys(u).length.label);
/** "2.4 km", "1.3 nmi". */
export const longText = (m: number, digits = 1, u: Units = current) => withUnit(toLong(m, u), digits, sys(u).long.label);
/** A vertical current's size: "0.05 cm/s", "1.8 ft/h". */
export const verticalText = (ms: number, u: Units = current) => withUnit(Math.abs(toVertical(ms, u)), sys(u).verticalDigits, sys(u).vertical.label);
/** A signed vertical current, up positive: "-0.05 cm/s". */
export const verticalSigned = (ms: number, u: Units = current) => withUnit(toVertical(ms, u), sys(u).verticalDigits, sys(u).vertical.label);
/** Decimals for a vertical current in the chosen unit. */
export const verticalDigits = (u: Units = current) => sys(u).verticalDigits;
/** "21.7 °C", "71.1 °F". */
export const tempText = (c: number, digits = 1, u: Units = current) => withUnit(toTemp(c, u), digits, u.temp === "F" ? "°F" : "°C");
/** A temperature gradient (degrees C per m) in the chosen units: "0.21 °C/m", "0.12 °F/ft". */
export const gradientText = (cPerM: number, digits = 2, u: Units = current) =>
  withUnit(cPerM * (u.temp === "F" ? 1.8 : 1) * sys(u).length.si, digits, `${u.temp === "F" ? "°F" : "°C"}/${sys(u).length.label}`);

/** Round tick values over [lo, hi] in display units: about `count` steps of 1, 2 or 5 times a power of 10. */
export function rangeTicks(lo: number, hi: number, count = 4): number[] {
  const span = hi - lo;
  if (!(span > 0)) return [lo];
  const p = 10 ** Math.floor(Math.log10(span / count));
  const step = [1, 2, 5, 10].map((k) => k * p).reduce((a, b) => (Math.abs(span / b - count) < Math.abs(span / a - count) ? b : a));
  const out: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

/** Round tick values over [0, max] in display units. */
export const niceTicks = (max: number, count = 4): number[] => (max > 0 ? rangeTicks(0, max, count) : [0]);

/** Whether lengths and speeds, or temperatures, show in SI (as the data are). */
export const speedIsSI = (u: Units = current) => u.speed === "m/s";
export const tempIsSI = (u: Units = current) => u.temp === "C";
/** A speed in the chosen unit back to m/s. */
export const fromSpeed = (v: number, u: Units = current) => v * sys(u).speed.si;
