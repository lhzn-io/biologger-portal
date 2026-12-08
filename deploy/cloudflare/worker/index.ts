/**
 * The published viewer's Worker. Static files are served by Workers static assets without running this code;
 * only /api/* and /assets/* come here (wrangler.toml run_worker_first). /assets/* is passed to the static assets,
 * except that a file the upload does not hold is an uncached 404 instead of the app's start page (assets.ts).
 *
 *   POST /api/visit         a page view or action beacon from the viewer, logged with the visitor's Access email
 *   GET  /api/admin/visits  the log, for the hub; behind its own Access application (service token only)
 *   GET  /api/moments       the visitor's saved moments (?scope=mine) or those shared with them (?scope=shared),
 *                           optionally for one deployment (&deployment=)
 *   POST /api/moments       save a moment
 *   PATCH, DELETE /api/moments/<id>   edit (title, note, shares) or delete one; its owner only
 *   GET  /api/people        the visitor's own address and everyone who has signed in, for the share box
 *
 * The daily cron deletes visit rows older than RETENTION_DAYS; moments stay until their owner deletes them.
 */
import { guardAsset } from "./assets";
import { canSee, EVERYONE, isoSeconds, MAX_MOMENT_BODY, momentId, parseCreate, parseEdit, peopleList, resolveShares, type MomentRow } from "./moments";
import { MAX_BODY, parseVisit, RETENTION_DAYS, retentionCutoff, verifyAccessToken, type AccessCerts } from "./visits";

interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  run(): Promise<unknown>;
  all<T>(): Promise<{ results: T[] }>;
  first<T>(): Promise<T | null>;
}
interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  /** The viewer's database: the visit log and saved moments (migrations/). */
  VISITS: { prepare(sql: string): D1Statement; batch(statements: D1Statement[]): Promise<unknown> };
  /** <team>.cloudflareaccess.com */
  ACCESS_TEAM_DOMAIN: string;
  /** The audience tag of the Access application on /api/admin/*; empty keeps the admin read closed. */
  ADMIN_AUD: string;
}

const PAGE = 1000;
const MOMENTS_PAGE = 500;
let certCache: { at: number; certs: AccessCerts } | null = null;

async function accessCerts(team: string): Promise<AccessCerts> {
  if (certCache && Date.now() - certCache.at < 3600_000) return certCache.certs;
  const r = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error(`Access certs: HTTP ${r.status}`);
  certCache = { at: Date.now(), certs: (await r.json()) as AccessCerts };
  return certCache.certs;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** The visitor's Access email, lower case, or null when the request did not come through Access. */
const accessEmail = (request: Request): string | null =>
  request.headers.get("cf-access-authenticated-user-email")?.trim().toLowerCase().slice(0, 254) || null;

/** The request's JSON body, or the response that refuses it (too large, or not JSON). */
async function readBody(request: Request, max: number): Promise<{ body: unknown } | Response> {
  const text = await request.text();
  if (text.length > max) return new Response(null, { status: 413 });
  try {
    return { body: JSON.parse(text) as unknown };
  } catch {
    return new Response(null, { status: 400 });
  }
}

async function logVisit(request: Request, env: Env): Promise<Response> {
  const read = await readBody(request, MAX_BODY);
  if (read instanceof Response) return read;
  const country = (request as Request & { cf?: { country?: string } }).cf?.country ?? null;
  const row = parseVisit(read.body, request.headers.get("cf-access-authenticated-user-email"), country, new Date());
  if (row === "bad") return new Response(null, { status: 400 });
  if (row !== "skip") {
    await env.VISITS.prepare("INSERT INTO visits (at_utc, email, country, kind, path, action, detail) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(row.at_utc, row.email, row.country, row.kind, row.path, row.action, row.detail)
      .run();
  }
  return new Response(null, { status: 204 });
}

async function readVisits(request: Request, env: Env): Promise<Response> {
  if (!env.ADMIN_AUD || !env.ACCESS_TEAM_DOMAIN) return json({ detail: "the admin read is not configured" }, 503);
  const token = request.headers.get("cf-access-jwt-assertion") ?? "";
  if (!(await verifyAccessToken(token, env.ADMIN_AUD, env.ACCESS_TEAM_DOMAIN, await accessCerts(env.ACCESS_TEAM_DOMAIN), new Date()))) {
    return json({ detail: "forbidden" }, 403);
  }
  const url = new URL(request.url);
  const after = Math.max(0, Math.floor(Number(url.searchParams.get("after_id")) || 0));
  const limit = Math.min(PAGE, Math.max(1, Math.floor(Number(url.searchParams.get("limit")) || PAGE)));
  const { results } = await env.VISITS.prepare(
    "SELECT id, at_utc, email, country, kind, path, action, detail FROM visits WHERE id > ? ORDER BY id LIMIT ?",
  )
    .bind(after, limit)
    .all<{ id: number }>();
  return json({ visits: results, retention_days: RETENTION_DAYS });
}

const MOMENT_COLUMNS = "m.id, m.owner, m.deployment_id, m.run_id, m.t, m.path, m.title, m.note, m.created_utc, m.updated_utc";

/** Alias to sign-in address, for these addresses (all aliases when none are given). */
async function aliasesFor(env: Env, emails?: string[]): Promise<Map<string, string>> {
  if (emails && !emails.length) return new Map();
  const sql = emails ? `SELECT alias, email FROM email_aliases WHERE alias IN (${emails.map(() => "?").join(", ")})` : "SELECT alias, email FROM email_aliases";
  const { results } = await env.VISITS.prepare(sql)
    .bind(...(emails ?? []))
    .all<{ alias: string; email: string }>();
  return new Map(results.map((r) => [r.alias, r.email]));
}

/** Everyone who has signed in (the visit log's retention window, and moment owners), and the visitor. */
async function people(env: Env, email: string): Promise<Response> {
  const seen = await env.VISITS.prepare("SELECT DISTINCT email FROM visits WHERE email IS NOT NULL UNION SELECT DISTINCT owner FROM moments").all<{
    email: string;
  }>();
  const aliases = await aliasesFor(env);
  return json({ me: email, people: peopleList([email, ...seen.results.map((r) => r.email)], aliases) });
}

async function sharesOf(env: Env, id: string): Promise<string[]> {
  const { results } = await env.VISITS.prepare("SELECT email FROM moment_shares WHERE moment_id = ? ORDER BY email")
    .bind(id)
    .all<{ email: string }>();
  return results.map((r) => r.email);
}

/** Own moments carry their share list; moments shared with the visitor carry their owner. */
async function listMoments(request: Request, env: Env, email: string): Promise<Response> {
  const url = new URL(request.url);
  const scope = url.searchParams.get("scope") ?? "mine";
  const dep = url.searchParams.get("deployment");
  const depClause = dep ? " AND m.deployment_id = ?" : "";
  const depArgs = dep ? [dep] : [];
  if (scope === "mine") {
    const { results } = await env.VISITS.prepare(`SELECT ${MOMENT_COLUMNS} FROM moments m WHERE m.owner = ?${depClause} ORDER BY m.t LIMIT ?`)
      .bind(email, ...depArgs, MOMENTS_PAGE)
      .all<MomentRow>();
    const shares = await env.VISITS.prepare(
      "SELECT s.moment_id, s.email FROM moment_shares s JOIN moments m ON m.id = s.moment_id WHERE m.owner = ? ORDER BY s.email",
    )
      .bind(email)
      .all<{ moment_id: string; email: string }>();
    const by = new Map<string, string[]>();
    for (const s of shares.results) by.set(s.moment_id, [...(by.get(s.moment_id) ?? []), s.email]);
    return json({ moments: results.map((m) => ({ ...m, shares: by.get(m.id) ?? [] })) });
  }
  if (scope === "shared") {
    const { results } = await env.VISITS.prepare(
      `SELECT ${MOMENT_COLUMNS} FROM moments m WHERE m.owner != ?${depClause}
         AND EXISTS (SELECT 1 FROM moment_shares s WHERE s.moment_id = m.id
           AND (s.email IN (?, ?) OR s.email IN (SELECT alias FROM email_aliases WHERE email = ?)))
       ORDER BY m.t LIMIT ?`,
    )
      .bind(email, ...depArgs, email, EVERYONE, email, MOMENTS_PAGE)
      .all<MomentRow>();
    return json({ moments: results });
  }
  return json({ detail: "scope is mine or shared" }, 400);
}

async function createMoment(request: Request, env: Env, email: string): Promise<Response> {
  const read = await readBody(request, MAX_MOMENT_BODY);
  if (read instanceof Response) return read;
  const row = parseCreate(read.body, email, new Date(), crypto.randomUUID());
  if (row === "bad") return json({ detail: "not a moment" }, 400);
  await env.VISITS.prepare(
    "INSERT INTO moments (id, owner, deployment_id, run_id, t, path, title, note, created_utc, updated_utc) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(row.id, row.owner, row.deployment_id, row.run_id, row.t, row.path, row.title, row.note, row.created_utc, row.updated_utc)
    .run();
  return json({ ...row, shares: [] }, 201);
}

/** Edit or delete: 404 for a moment the visitor cannot see (ids are not confirmed), 403 for one they only see. */
async function changeMoment(request: Request, env: Env, email: string, id: string): Promise<Response> {
  const row = await env.VISITS.prepare(`SELECT ${MOMENT_COLUMNS} FROM moments m WHERE m.id = ?`).bind(id).first<MomentRow>();
  const shares = row ? await sharesOf(env, id) : [];
  if (!row || !canSee(row, shares, email)) return json({ detail: "no such moment" }, 404);
  if (row.owner !== email) return json({ detail: "only the moment's owner can change it" }, 403);
  if (request.method === "DELETE") {
    await env.VISITS.batch([
      env.VISITS.prepare("DELETE FROM moment_shares WHERE moment_id = ?").bind(id),
      env.VISITS.prepare("DELETE FROM moments WHERE id = ?").bind(id),
    ]);
    return new Response(null, { status: 204 });
  }
  const read = await readBody(request, MAX_MOMENT_BODY);
  if (read instanceof Response) return read;
  const edit = parseEdit(read.body, email);
  if (edit === "bad") return json({ detail: "not a moment edit" }, 400);
  if (edit.shares) edit.shares = resolveShares(edit.shares, await aliasesFor(env, edit.shares), email);
  const next: MomentRow = { ...row, title: edit.title ?? row.title, note: edit.note ?? row.note, updated_utc: isoSeconds(new Date()) };
  const statements = [
    env.VISITS.prepare("UPDATE moments SET title = ?, note = ?, updated_utc = ? WHERE id = ?").bind(next.title, next.note, next.updated_utc, id),
  ];
  if (edit.shares) {
    statements.push(env.VISITS.prepare("DELETE FROM moment_shares WHERE moment_id = ?").bind(id));
    for (const s of edit.shares) statements.push(env.VISITS.prepare("INSERT INTO moment_shares (moment_id, email) VALUES (?, ?)").bind(id, s));
  }
  await env.VISITS.batch(statements);
  return json({ ...next, shares: edit.shares ?? shares });
}

async function moments(request: Request, env: Env, pathname: string): Promise<Response> {
  const email = accessEmail(request);
  if (!email) return json({ detail: "moments need a Cloudflare Access sign-in" }, 401);
  if (pathname === "/api/moments") {
    if (request.method === "GET") return listMoments(request, env, email);
    if (request.method === "POST") return createMoment(request, env, email);
    return new Response(null, { status: 405 });
  }
  const id = momentId(pathname);
  if (!id) return new Response(null, { status: 404 });
  if (request.method === "PATCH" || request.method === "DELETE") return changeMoment(request, env, email, id);
  return new Response(null, { status: 405 });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/visit") return request.method === "POST" ? logVisit(request, env) : new Response(null, { status: 405 });
    if (pathname === "/api/admin/visits") return request.method === "GET" ? readVisits(request, env) : new Response(null, { status: 405 });
    if (pathname === "/api/moments" || pathname.startsWith("/api/moments/")) return moments(request, env, pathname);
    if (pathname === "/api/people") {
      if (request.method !== "GET") return new Response(null, { status: 405 });
      const email = accessEmail(request);
      return email ? people(env, email) : json({ detail: "the people list needs a Cloudflare Access sign-in" }, 401);
    }
    if (pathname.startsWith("/api/")) return new Response(null, { status: 404 });
    const served = await env.ASSETS.fetch(request);
    return guardAsset(pathname, served);
  },

  async scheduled(_event: unknown, env: Env): Promise<void> {
    await env.VISITS.prepare("DELETE FROM visits WHERE at_utc < ?").bind(retentionCutoff(new Date())).run();
  },
};
