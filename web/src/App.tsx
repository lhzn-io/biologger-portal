import { UnitsControl } from "./components/UnitsControl";
import { lazy, Suspense } from "react";
import { NavLink, Route, Routes } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { getJson, type Health } from "./lib/api";
import { CollectControls, useCollectTray } from "./collect/collect";
import { isPublished, type SnapshotInfo } from "./lib/mode";
import { useMe } from "./lib/queries";
import DeploymentPage from "./routes/DeploymentPage";
import Deployments from "./routes/Deployments";
import Matrix from "./routes/Matrix";
import Moments from "./routes/Moments";
import Overview from "./routes/Overview";
import NotFound from "./routes/NotFound";
import Placeholder from "./routes/Placeholder";
import Register from "./routes/Register";
import Runs from "./routes/Runs";
import Visitors from "./routes/Visitors";
import { useVisitLog } from "./lib/visits";

// The viewer pulls in three.js and MapLibre; load it only when a track is opened.
const TrackPage = lazy(() => import("./routes/TrackPage"));
const ComparePage = lazy(() => import("./routes/ComparePage"));

const NAV = [
  { to: "/", label: "Overview" },
  { to: "/deployments", label: "Deployments" },
  { to: "/matrix", label: "Files" },
  { to: "/moments", label: "Moments", publishedOnly: true },
  { to: "/register", label: "Register", hub: true, editor: true },
  { to: "/runs", label: "Runs", hub: true, editor: true },
  { to: "/visitors", label: "Visitors", hub: true, editor: true },
];

export default function App() {
  useCollectTray();
  useVisitLog();
  const published = isPublished();
  const editor = useMe().data?.editor ?? false;
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line bg-panel px-4 py-3">
        <span className="font-semibold">WHOI-MPG Biologger Portal</span>
        <nav className="flex gap-4 text-sm">
          {NAV.filter((n) => !(published && n.hub) && !(n.editor && !editor) && !(n.publishedOnly && !published)).map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.to === "/"}
              className={({ isActive }) => (isActive ? "text-accent" : "text-muted hover:text-ink")}
            >
              {n.label}
            </NavLink>
          ))}
          <a href="https://biologger-sim.docs.lhzn.io/" className="text-muted hover:text-ink" title="biologger-sim documentation: tracks, currents and the pipeline">
            Sim docs
          </a>
          <a href="/docs/guide/" className="text-muted hover:text-ink" title="The portal's user guide">
            Guide
          </a>
        </nav>
        <span className="ml-auto flex items-center gap-4">
          <UnitsControl />
          <CollectControls />
          {published ? <SnapshotStatus /> : <WhoAmI />}
          {!published && <ServerStatus />}
        </span>
      </header>
      <main className="flex-1 p-4">
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/deployments" element={<Deployments />} />
          <Route path="/deployments/:id" element={<DeploymentPage />} />
          <Route
            path="/deployments/:id/track/:run"
            element={
              <Suspense fallback={<p className="text-sm text-muted">Loading the viewer...</p>}>
                <TrackPage />
              </Suspense>
            }
          />
          <Route
            path="/deployments/:id/compare"
            element={
              <Suspense fallback={<p className="text-sm text-muted">Loading the viewer...</p>}>
                <ComparePage />
              </Suspense>
            }
          />
          <Route path="/matrix" element={<Matrix />} />
          <Route
            path="/moments"
            element={
              published ? <Moments /> : <Placeholder title="Moments" note="Saved moments are kept by the published viewer, not the hub." />
            }
          />
          <Route
            path="/register"
            element={
              published ? (
                <Placeholder title="Register" note="Registration, validation and metadata edits happen on the hub." />
              ) : (
                <Register />
              )
            }
          />
          <Route
            path="/runs"
            element={published || !editor ? <NotFound /> : <Runs />}
          />
          <Route
            path="/visitors"
            element={
              published || !editor ? <NotFound /> : <Visitors />
            }
          />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      {published && (
        <footer className="border-t border-line px-4 py-2 text-xs text-muted">
          Page views and a few actions (play, copy) are recorded with your sign-in email for the portal maintainers and
          deleted after 180 days. Saved moments stay until you delete them.
        </footer>
      )}
    </div>
  );
}

function WhoAmI() {
  const me = useMe().data;
  if (!me) return null;
  if (!me.editor && me.signin_url) {
    return (
      <span className="text-xs text-muted">
        read only.{" "}
        <a className="text-accent hover:underline" href={me.signin_url}>
          Editor sign-in
        </a>
      </span>
    );
  }
  return (
    <span className="text-xs text-muted">
      {me.email}
      {me.editor ? " (editor)" : " (read only)"}
    </span>
  );
}

/** The user guide's release notes, at a version's own section (docs/src/releases.rst labels each one v0.2.0 etc.). */
function releaseNotesHref(version: string | undefined): string {
  return version && /^\d+\.\d+\.\d+$/.test(version) ? `/docs/guide/releases.html#v${version.replaceAll(".", "-")}` : "/docs/guide/releases.html";
}

/** Published viewer: when the snapshot was taken (data/v1/snapshot.json, which /api/health resolves to). */
function SnapshotStatus() {
  const { data, isError } = useQuery({ queryKey: ["health"], queryFn: () => getJson<SnapshotInfo>("/api/health") });
  if (isError) return <span className="font-mono text-xs text-bad">snapshot unavailable</span>;
  if (!data) return null;
  return (
    <a
      href={releaseNotesHref(data.portal_version)}
      className="font-mono text-xs text-muted hover:text-ink"
      title={`portal ${data.portal_version}: release notes (content ${data.content_sha256.slice(0, 12)})`}
    >
      snapshot {data.published_utc.slice(0, 16).replace("T", " ")} UTC
    </a>
  );
}

function ServerStatus() {
  const { data, isError } = useQuery({ queryKey: ["health"], queryFn: () => getJson<Health>("/api/health") });
  if (data && !isError) {
    // The version links to what changed in it.
    return (
      <a href={releaseNotesHref(data.version)} className="font-mono text-xs text-ok hover:underline" title="Release notes for this version">
        server {data.version}
      </a>
    );
  }
  return <span className={`font-mono text-xs ${isError ? "text-bad" : "text-muted"}`}>{isError ? "server unreachable" : "connecting"}</span>;
}
