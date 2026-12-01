import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { GuideLink } from "../components/GuideLink";
import MomentForm from "../components/MomentForm";
import { Button, ErrorNote, Loading, Panel } from "../components/ui";
import { EVERYONE, momentMailto, momentTime, useMomentActions, useMoments, type Moment, type MomentScope } from "../lib/moments";
import { logVisit } from "../lib/visits";

const TABS: { scope: MomentScope; label: string }[] = [
  { scope: "mine", label: "Saved Moments" },
  { scope: "shared", label: "Shared With Me" },
];

/** Who else sees one of your moments, in a few words. */
function sharedWith(shares: string[] | undefined): string {
  const s = shares ?? [];
  const people = s.filter((e) => e !== EVERYONE);
  if (s.includes(EVERYONE)) return people.length ? `everyone with access, and ${people.join(", ")} by name` : "everyone with access";
  return people.length ? `shared with ${people.join(", ")}` : "private";
}

/** Saved moments: the visitor's own, and those others shared with them. */
export default function Moments() {
  const [params, setParams] = useSearchParams();
  const scope: MomentScope = params.get("tab") === "shared" ? "shared" : "mine";
  const dep = params.get("deployment") ?? "";
  const list = useMoments(scope);
  const deployments = useMemo(() => [...new Set((list.data ?? []).map((m) => m.deployment_id))].sort(), [list.data]);
  const shown = (list.data ?? []).filter((m) => !dep || m.deployment_id === dep);
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    if (k === "tab") next.delete("deployment");
    setParams(next, { replace: true });
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center gap-4">
        <h1 className="text-xl">Moments</h1>
        <div className="flex gap-1 rounded border border-line p-0.5 text-sm" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.scope}
              type="button"
              role="tab"
              aria-selected={scope === t.scope}
              className={`rounded px-3 py-1 ${scope === t.scope ? "bg-accent text-white" : "text-muted hover:text-ink"}`}
              onClick={() => set("tab", t.scope === "shared" ? "shared" : "")}
            >
              {t.label}
            </button>
          ))}
        </div>
        {deployments.length > 1 && (
          <label className="flex items-center gap-2 text-sm text-muted">
            Deployment
            <select className="rounded border border-line bg-surface px-1" value={dep} onChange={(e) => set("deployment", e.target.value)}>
              <option value="">all</option>
              {deployments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>
      {list.isPending ? (
        <Loading what="moments" />
      ) : list.error ? (
        <ErrorNote error={list.error} />
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted">
          {scope === "mine"
            ? "No saved moments yet. On a track page, move the cursor to a point worth keeping and press Save moment under the readout."
            : "Nothing shared with you yet. Moments appear here when someone shares one with your email or with everyone."}
        </p>
      ) : (
        <ul className="space-y-3">
          {shown.map((m) => (
            <MomentRow key={m.id} m={m} own={scope === "mine"} />
          ))}
        </ul>
      )}
      <p className="text-xs text-muted">
        Moments and their notes are kept by this viewer under your sign-in email until you delete them, and only the
        people you share one with can see it. <GuideLink to="viewer.html#saved-moments" />
      </p>
    </div>
  );
}

function MomentRow({ m, own }: { m: Moment; own: boolean }) {
  const [editing, setEditing] = useState(false);
  const { remove } = useMomentActions();
  if (editing) return <li><MomentForm moment={m} onDone={() => setEditing(false)} /></li>;
  return (
    <li>
      <Panel>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <Link to={m.path} className="font-semibold text-accent hover:underline">
            {m.title}
          </Link>
          <span className="font-mono text-xs text-muted">
            {m.deployment_id}, {momentTime(m.t)} UTC
          </span>
          <span className="text-xs text-muted">{own ? sharedWith(m.shares) : `from ${m.owner}`}</span>
        </div>
        {m.note && <p className="mt-2 whitespace-pre-line text-sm">{m.note}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Link to={m.path} className="rounded border border-line px-3 py-1.5 text-sm text-ink hover:border-accent hover:text-accent">
            Open
          </Link>
          <a
            className="rounded border border-line px-3 py-1.5 text-sm text-ink hover:border-accent hover:text-accent"
            href={momentMailto(own ? m : { ...m, shares: [m.owner] }, location.origin)}
            onClick={() => logVisit("action", "moment_email")}
          >
            Email
          </a>
          {own && (
            <>
              <Button kind="plain" onClick={() => setEditing(true)}>
                Edit
              </Button>
              <Button
                kind="plain"
                disabled={remove.isPending}
                onClick={() => {
                  if (confirm(`Delete "${m.title}"? This cannot be undone.`)) remove.mutate(m.id);
                }}
              >
                Delete
              </Button>
            </>
          )}
          {remove.error && <span className="text-xs text-bad">{remove.error.message}</span>}
        </div>
      </Panel>
    </li>
  );
}
