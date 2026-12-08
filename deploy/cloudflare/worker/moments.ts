/**
 * Saved moments: what a create or edit request may hold and the rows it becomes. A moment is a point on a track
 * page (its path keeps the cursor, settings and camera) with a title and a note, owned by the Access email that
 * saved it and seen by the people it is shared with. Pure functions, so they can be tested without a Worker.
 */

export const MAX_MOMENT_BODY = 8192;
export const MAX_TITLE = 120;
export const MAX_NOTE = 4000;
export const MAX_PATH = 1024;
export const MAX_SHARES = 20;
/** The share that opens a moment to everyone who can open the viewer. */
export const EVERYONE = "*";

const ID = /^[A-Za-z0-9._-]{1,128}$/;
const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const LATEST_T = 4102444800; // 2100-01-01

export interface MomentRow {
  id: string;
  owner: string;
  deployment_id: string;
  run_id: string;
  t: number;
  path: string;
  title: string;
  note: string;
  created_utc: string;
  updated_utc: string;
}

export interface MomentEdit {
  title?: string;
  note?: string;
  /** The full list of shares, replacing the old one. */
  shares?: string[];
}

export const isoSeconds = (d: Date): string => d.toISOString().replace(/\.\d{3}Z$/, "Z");

const record = (body: unknown): Record<string, unknown> | null =>
  typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : null;

function title(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t.length >= 1 && t.length <= MAX_TITLE ? t : null;
}

function note(v: unknown): string | null {
  return typeof v === "string" && v.length <= MAX_NOTE ? v.trim() : null;
}

/** The share list as stored: lower case, without repeats or the owner; null when any entry is not an email or `*`. */
export function parseShares(v: unknown, owner: string): string[] | null {
  if (!Array.isArray(v) || v.length > MAX_SHARES + 1) return null;
  const out = new Set<string>();
  for (const s of v) {
    if (typeof s !== "string") return null;
    const e = s.trim().toLowerCase();
    if (e !== EVERYONE && (e.length > 254 || !EMAIL.test(e))) return null;
    if (e !== owner) out.add(e);
  }
  return [...out];
}

/** The row for a new moment, or "bad" when the body is not one the viewer sends. */
export function parseCreate(body: unknown, owner: string, now: Date, id: string): MomentRow | "bad" {
  const b = record(body);
  if (!b) return "bad";
  const dep = b.deployment_id;
  const run = b.run_id;
  if (typeof dep !== "string" || !ID.test(dep) || typeof run !== "string" || !ID.test(run)) return "bad";
  if (typeof b.t !== "number" || !Number.isFinite(b.t) || b.t < 0 || b.t > LATEST_T) return "bad";
  const path = b.path;
  if (typeof path !== "string" || path.length > MAX_PATH || !path.startsWith(`/deployments/${encodeURIComponent(dep)}/track/`)) return "bad";
  const t = title(b.title);
  const n = note(b.note ?? "");
  if (t === null || n === null) return "bad";
  const at = isoSeconds(now);
  return { id, owner, deployment_id: dep, run_id: run, t: b.t, path, title: t, note: n, created_utc: at, updated_utc: at };
}

/** The fields an edit changes, or "bad". An edit names at least one of title, note and shares. */
export function parseEdit(body: unknown, owner: string): MomentEdit | "bad" {
  const b = record(body);
  if (!b) return "bad";
  const out: MomentEdit = {};
  for (const k of Object.keys(b)) if (!["title", "note", "shares"].includes(k)) return "bad";
  if (b.title !== undefined) {
    const t = title(b.title);
    if (t === null) return "bad";
    out.title = t;
  }
  if (b.note !== undefined) {
    const n = note(b.note);
    if (n === null) return "bad";
    out.note = n;
  }
  if (b.shares !== undefined) {
    const s = parseShares(b.shares, owner);
    if (s === null) return "bad";
    out.shares = s;
  }
  return Object.keys(out).length ? out : "bad";
}

/** Whether `email` may open a moment: its owner, or named in its shares, or the moment is shared with everyone. */
export function canSee(row: Pick<MomentRow, "owner">, shares: string[], email: string): boolean {
  return row.owner === email || shares.includes(email) || shares.includes(EVERYONE);
}

/**
 * A parsed share list with aliases replaced by the sign-in address they stand for (`aliases`: alias to sign-in), then
 * without repeats or the owner, so a share with one of the owner's own other addresses is dropped too.
 */
export function resolveShares(shares: string[], aliases: ReadonlyMap<string, string>, owner: string): string[] {
  return [...new Set(shares.map((s) => aliases.get(s) ?? s))].filter((s) => s !== owner);
}

/** The people list for the share box: sign-ins seen, sorted, without aliases and without `*`. */
export function peopleList(emails: Iterable<string>, aliases: ReadonlyMap<string, string>): string[] {
  const out = new Set<string>();
  for (const e of emails) {
    const v = (aliases.get(e) ?? e).trim().toLowerCase();
    if (v && v !== EVERYONE && EMAIL.test(v)) out.add(v);
  }
  return [...out].sort();
}

/** The id in /api/moments/<id>, or null. */
export function momentId(pathname: string): string | null {
  const m = /^\/api\/moments\/([0-9a-f-]{36})$/.exec(pathname);
  return m ? m[1]! : null;
}
