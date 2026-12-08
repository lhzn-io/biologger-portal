/**
 * Saved moments: a point on a track page (its link keeps the cursor, settings and camera) with a title and a note,
 * kept by the published viewer's Worker (deploy/cloudflare/worker/moments.ts) under the visitor's Cloudflare Access
 * email. Private until shared, with named people or with everyone who can open the viewer. The hub has no Worker,
 * so moments exist only on the published viewer.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isPublished } from "./mode";

/** The share that opens a moment to everyone who can open the viewer. */
export const EVERYONE = "*";
export const MAX_TITLE = 120;
export const MAX_NOTE = 4000;

export interface Moment {
  id: string;
  owner: string;
  deployment_id: string;
  run_id: string;
  /** Cursor time, Unix seconds. */
  t: number;
  /** The track page's path and query. */
  path: string;
  title: string;
  note: string;
  created_utc: string;
  updated_utc: string;
  /** Own moments only: who else sees it (emails, or `*`). */
  shares?: string[];
}

export type MomentScope = "mine" | "shared";

export interface NewMoment {
  deployment_id: string;
  run_id: string;
  t: number;
  path: string;
  title: string;
  note: string;
}

export interface MomentEdit {
  title?: string;
  note?: string;
  shares?: string[];
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { Accept: "application/json", "Content-Type": "application/json", ...init?.headers } });
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      // not JSON: keep the status line
    }
    throw new Error(detail);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** Moments are kept only on the published viewer. */
export const momentsAvailable = (): boolean => isPublished();

export function useMoments(scope: MomentScope, deployment?: string) {
  return useQuery({
    queryKey: ["moments", scope, deployment ?? ""],
    queryFn: async () => {
      const q = new URLSearchParams({ scope, ...(deployment ? { deployment } : {}) });
      return (await call<{ moments: Moment[] }>(`/api/moments?${q}`)).moments;
    },
    enabled: momentsAvailable(),
  });
}

export function useMomentActions() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["moments"] });
  return {
    create: useMutation({ mutationFn: (m: NewMoment) => call<Moment>("/api/moments", { method: "POST", body: JSON.stringify(m) }), onSuccess: refresh }),
    edit: useMutation({
      mutationFn: ({ id, edit }: { id: string; edit: MomentEdit }) => call<Moment>(`/api/moments/${id}`, { method: "PATCH", body: JSON.stringify(edit) }),
      onSuccess: refresh,
    }),
    remove: useMutation({ mutationFn: (id: string) => call<void>(`/api/moments/${id}`, { method: "DELETE" }), onSuccess: refresh }),
  };
}

/** The visitor's own address and everyone who has signed in to the published viewer, for the share box. */
export function usePeople() {
  return useQuery({
    queryKey: ["people"],
    queryFn: () => call<{ me: string; people: string[] }>("/api/people"),
    enabled: momentsAvailable(),
    staleTime: 10 * 60_000,
  });
}

/**
 * The share box after `text` is typed into it: each finished address (followed by a comma, semicolon, space, or
 * `done`) joins `chips` once, lower case; the visitor's own address is left out and reported. `rest` is what stays
 * in the box.
 */
export function addAddresses(chips: string[], text: string, me: string | undefined, done = false): { chips: string[]; rest: string; self: boolean } {
  const parts = text.split(/[\s,;]+/);
  const rest = done ? "" : (parts.pop() ?? "");
  const out = [...chips];
  let self = false;
  for (const p of parts) {
    const e = p.trim().toLowerCase();
    if (!e) continue;
    if (me && e === me) self = true;
    else if (!out.includes(e)) out.push(e);
  }
  return { chips: out, rest, self };
}

/** The moment's time as on the readout: `2025-08-28 09:20:00` (UTC). */
export const momentTime = (t: number): string => new Date(t * 1000).toISOString().slice(0, 19).replace("T", " ");

/** A title for a moment not yet named: deployment, UTC time to the minute and depth. */
export function defaultTitle(deployment: string, t: number, depthM: number | null): string {
  const d = depthM != null && Number.isFinite(depthM) ? `, ${Math.round(depthM)} m` : "";
  return `${deployment}, ${momentTime(t).slice(0, 16)} UTC${d}`;
}

/** Emails typed into the share box: split on commas, semicolons and spaces, empty pieces dropped. */
export function splitEmails(text: string): string[] {
  return text
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** The share box's text for a share list, and whether it includes everyone. */
export function sharesText(shares: string[] | undefined): { emails: string; everyone: boolean } {
  const s = shares ?? [];
  return { emails: s.filter((e) => e !== EVERYONE).join(", "), everyone: s.includes(EVERYONE) };
}

/** Mail clients and browsers cut long mailto links; past this the readout numbers are left out. */
const MAILTO_MAX = 1900;

/**
 * A mailto link for the moment: to the people it is shared with (none when only shared with everyone), the title as
 * the subject, and the note, the link and, when they fit, the readout numbers (`details`) in the body.
 */
export function momentMailto(m: Pick<Moment, "title" | "note" | "path" | "shares" | "t" | "deployment_id">, origin: string, details?: string): string {
  const to = (m.shares ?? []).filter((e) => e !== EVERYONE).join(",");
  const head = [...(m.note ? [m.note, ""] : []), `${m.deployment_id}, ${momentTime(m.t)} UTC`, `${origin}${m.path}`];
  const tail = ["", "The link opens the moment in the WHOI-MPG biologger portal (sign-in required)."];
  const enc = (lines: string[]) => `mailto:${encodeURIComponent(to).replace(/%40/g, "@").replace(/%2C/g, ",")}?subject=${encodeURIComponent(m.title)}&body=${encodeURIComponent(lines.join("\n"))}`;
  const full = enc([...head, ...(details ? ["", details] : []), ...tail]);
  return full.length <= MAILTO_MAX || !details ? full : enc([...head, ...tail]);
}
