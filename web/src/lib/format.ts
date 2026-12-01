/** Formatting shared by the pages. Times are shown in UTC, the lab's sheets' convention. */

export function utc(seconds: number | null | undefined): string {
  if (seconds == null) return "--";
  return new Date(seconds * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

/** A deployment's length: "9h 21m" under a day, "8d 0h 35m" from a day on. */
export function duration(start: number | null, end: number | null): string {
  if (start == null || end == null || end < start) return "--";
  const minutes = Math.round((end - start) / 60);
  const mm = String(minutes % 60).padStart(2, "0");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${mm}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h ${mm}m`;
}

export function bytes(n: number | null | undefined): string {
  if (n == null) return "--";
  const units = ["B", "kB", "MB", "GB", "TB"];
  let value = n;
  let i = 0;
  while (value >= 1000 && i < units.length - 1) {
    value /= 1000;
    i++;
  }
  return `${value < 10 && i > 0 ? value.toFixed(1) : Math.round(value)} ${units[i]}`;
}

export function coord(lat: number | null, lon: number | null): string {
  if (lat == null || lon == null) return "--";
  return `${Math.abs(lat).toFixed(4)} ${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(4)} ${lon >= 0 ? "E" : "W"}`;
}

export const KIND_LABELS: Record<string, string> = {
  standard: "Standard",
  accel_rotate: "Accel rotate",
  standard_rot_sep: "Rot sep",
  mag_heading: "Mag heading",
  raw: "Raw",
  video: "Video",
  track: "Track",
  cache: "Cache",
  metadata_sheet: "Sheet",
  doc: "Doc",
  other: "Other",
};

/** Track colors on the overview map, in the order of /api/tracks (the list under the map uses the same). */
export const TRACK_COLORS = ["#fbbf24", "#3b9cff", "#34d399", "#f472b6", "#a78bfa", "#f87171", "#22d3ee"];
