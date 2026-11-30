/**
 * The moon over a place: its elevation and the lit fraction of its disc, from low-precision formulas (the main
 * periodic terms of its longitude and latitude, after the U.S. Naval Observatory's and Meeus's short series). Good to
 * about a degree in position, a few minutes in rise and set times, and a percent or two in lit fraction: enough to
 * say whether the moon is up and how bright, not for navigation.
 */

const D2R = Math.PI / 180;

/** Moonrise and moonset as almanacs give them: the moon's center this far from the horizon (degrees), after
 * refraction and its radius, measured from the observer (parallax applied). */
export const MOONRISE_DEG = -0.833;

/** Days since 2000-01-01 12:00 UTC. */
const daysJ2000 = (unixS: number) => unixS / 86400 - 10957.5;

/** The moon's geocentric ecliptic longitude and latitude (radians) and the sun's ecliptic longitude (radians). */
function ecliptic(d: number): { lon: number; lat: number; sunLon: number } {
  const L = 218.316 + 13.176396 * d; // mean longitude
  const M = (134.963 + 13.064993 * d) * D2R; // moon's mean anomaly
  const Ms = (357.529 + 0.98560028 * d) * D2R; // sun's mean anomaly
  const D = (297.85 + 12.190749 * d) * D2R; // mean elongation from the sun
  const F = (93.272 + 13.22935 * d) * D2R; // argument of latitude
  const lon =
    L +
    6.289 * Math.sin(M) +
    1.274 * Math.sin(2 * D - M) + // evection
    0.658 * Math.sin(2 * D) + // variation
    0.214 * Math.sin(2 * M) -
    0.186 * Math.sin(Ms) - // annual equation
    0.114 * Math.sin(2 * F);
  const lat = 5.128 * Math.sin(F) + 0.281 * Math.sin(M + F) + 0.278 * Math.sin(M - F) + 0.173 * Math.sin(2 * D - F);
  const q = 280.459 + 0.98564736 * d;
  const sunLon = q + 1.915 * Math.sin(Ms) + 0.02 * Math.sin(2 * Ms);
  return { lon: lon * D2R, lat: lat * D2R, sunLon: sunLon * D2R };
}

/** The moon's elevation (degrees, from the observer, without refraction) at a place and time (Unix seconds). */
export function moonElevation(lat: number, lon: number, unixS: number): number {
  const d = daysJ2000(unixS);
  const m = ecliptic(d);
  const e = (23.439 - 0.00000036 * d) * D2R; // obliquity
  const ra = Math.atan2(Math.sin(m.lon) * Math.cos(e) - Math.tan(m.lat) * Math.sin(e), Math.cos(m.lon));
  const dec = Math.asin(Math.sin(m.lat) * Math.cos(e) + Math.cos(m.lat) * Math.sin(e) * Math.sin(m.lon));
  const gmst = (280.46061837 + 360.98564736629 * d) * D2R; // sidereal time at Greenwich
  const h = gmst + lon * D2R - ra; // hour angle
  const phi = lat * D2R;
  const sinAlt = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(h);
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  // Seen from the surface rather than Earth's center, the moon sits lower by its horizontal parallax (about 0.95
  // degrees) times the cosine of its elevation.
  return alt / D2R - 0.9507 * Math.cos(alt);
}

/** The lit fraction of the moon's disc (0 new to 1 full) at a time (Unix seconds). */
export function moonLitFraction(unixS: number): number {
  return moonPhase(unixS).lit;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * The moon's phase on each night of a deployment, at local midnight (by solar time at `lon`), for nights whose
 * evening or morning the deployment covers (midnight within 6 hours of its span). At most `max` nights, evenly
 * spaced, for a long deployment. Empty without both ends.
 */
export function nightPhases(
  t0: number | null,
  t1: number | null,
  lon: number | null,
  max = 12,
): { t: number; lit: number; waxing: boolean; title: string }[] {
  if (t0 == null || t1 == null || !(t1 >= t0)) return [];
  const shift = -((lon ?? 0) / 15) * 3600; // local solar midnight falls this many seconds after 00:00 UTC
  const first = Math.ceil((t0 - 6 * 3600 - shift) / 86400) * 86400 + shift;
  const nights: number[] = [];
  for (let m = first; m <= t1 + 6 * 3600; m += 86400) nights.push(m);
  const picked = nights.length <= max ? nights : Array.from({ length: max }, (_, k) => nights[Math.round((k * (nights.length - 1)) / (max - 1))]!);
  return picked.map((m) => {
    const p = moonPhase(m);
    const evening = new Date((m - shift - 12 * 3600) * 1000); // the night's evening, as a local calendar date
    const date = `${MONTHS[evening.getUTCMonth()]} ${evening.getUTCDate()}`;
    return { t: m, ...p, title: `Night of ${date}: moon ${Math.round(p.lit * 100)}% lit, ${p.waxing ? "waxing" : "waning"}` };
  });
}

/** The moon's phase: lit fraction (0 new to 1 full) and whether it is waxing (new toward full). */
export function moonPhase(unixS: number): { lit: number; waxing: boolean } {
  const m = ecliptic(daysJ2000(unixS));
  const cosElong = Math.cos(m.lat) * Math.cos(m.lon - m.sunLon); // the moon's angle from the sun, seen from Earth
  // Waxing while the moon is east of the sun (0 to 180 degrees ahead in ecliptic longitude).
  return { lit: (1 - cosElong) / 2, waxing: Math.sin(m.lon - m.sunLon) > 0 };
}
