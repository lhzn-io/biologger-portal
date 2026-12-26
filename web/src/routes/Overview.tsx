import { lazy, Suspense, useMemo, useState, type CSSProperties } from "react";
import { Link, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Badge, ErrorNote, Loading } from "../components/ui";
import { bytes, duration, TRACK_COLORS } from "../lib/format";
import { isPublished } from "../lib/mode";
import { useDeployments, useTracks } from "../lib/queries";
import { trackHref } from "../lib/runLinks";
import { overviewArea, overviewTracks } from "../lib/shownTracks";
import { VARIANT_DOCS, variantLabel, variantsIn } from "../lib/variants";
import { MoonGlyph } from "../components/MoonGlyph";
import { VariantLink } from "../components/VariantLink";
import { loadDemFrom } from "../viewer/dem";
import { nightPhases } from "../viewer/moon";

const OverviewMap = lazy(() => import("../viewer/OverviewMap"));

/** The table swatch of a track not yet reviewed, as faint as its line on the map. */
const FADED_OPACITY = 0.4;

/** Width over height of a lon/lat box as drawn (equirectangular at its mid latitude). */
function aspectOf(west: number, south: number, east: number, north: number): number {
  const mid = ((south + north) / 2) * (Math.PI / 180);
  const a = ((east - west) * Math.cos(mid)) / Math.max(1e-6, north - south);
  return Math.min(2, Math.max(0.5, a));
}

const day = (s: number | null) => (s == null ? "--" : new Date(s * 1000).toISOString().slice(0, 10));

/**
 * The Moon column: each night's phase for a deployment of a day or less, else the first and last nights with the
 * count between them (every night's phase is on the track page's timeline).
 */
function MoonCell({ t0, t1, lon }: { t0: number | null; t1: number | null; lon: number | null }) {
  const nights = nightPhases(t0, t1, lon);
  if (t0 == null || t1 == null || t1 - t0 <= 86400 || nights.length < 2) {
    return (
      <>
        {nights.map((n) => (
          <MoonGlyph key={n.t} lit={n.lit} waxing={n.waxing} title={n.title} />
        ))}
      </>
    );
  }
  const first = nights[0]!;
  const last = nights[nights.length - 1]!;
  const count = Math.round((last.t - first.t) / 86400) + 1;
  return (
    <span className="inline-flex items-center gap-1" title={`${count} nights`}>
      <MoonGlyph lit={first.lit} waxing={first.waxing} title={first.title} />
      <span className="text-xs text-muted">-</span>
      <MoonGlyph lit={last.lit} waxing={last.waxing} title={last.title} />
    </span>
  );
}

/** Landing page: one track per deployment on one map (left), and the deployments with those tracks (right). */
export default function Overview() {
  const deps = useDeployments();
  const tracks = useTracks();
  const [hover, setHover] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const showUnreviewed = params.get("unreviewed") === "1";
  // A deployment can have many runs; the overview shows its reviewed one. Deployments with none reviewed yet are
  // drawn (their most recent run, faded) only on request, after the reviewed ones so those keep their colors.
  const split = useMemo(() => overviewTracks(tracks.data ?? []), [tracks.data]);
  const list = useMemo(
    () => (showUnreviewed ? [...split.reviewed, ...split.unreviewed] : split.reviewed),
    [split, showUnreviewed],
  );
  const faded = useMemo(() => list.map((t) => !t.published), [list]);
  const toggleUnreviewed = (on: boolean) =>
    setParams(
      (p) => {
        if (on) p.set("unreviewed", "1");
        else p.delete("unreviewed");
        return p;
      },
      { replace: true },
    );
  const variants = useMemo(() => variantsIn(tracks.data ?? []), [tracks.data]);
  const colors = useMemo(() => list.map((_, k) => TRACK_COLORS[k % TRACK_COLORS.length]!), [list]);
  const hrefs = useMemo(() => list.map((t) => trackHref(tracks.data ?? [], t)), [list, tracks.data]);
  const dem = useQuery({
    queryKey: ["dem", "overview"],
    queryFn: () => loadDemFrom("/api/terrain/overview"),
    enabled: list.length > 0,
    staleTime: Infinity,
    retry: 0,
  });

  // The map's box takes the shape of the area the map shows (lib/shownTracks.ts overviewArea), so the relief fills it.
  const area = useMemo(() => overviewArea(list, dem.data?.meta.bounds ?? null), [dem.data, list]);
  const aspect = area ? aspectOf(...area) : 1;

  if (deps.isLoading) return <Loading what="the catalog" />;
  if (deps.error) return <ErrorNote error={deps.error} />;
  const rows = [...(deps.data ?? [])].sort((a, b) => (a.time_start_utc ?? 0) - (b.time_start_utc ?? 0));
  const files = rows.reduce((n, d) => n + d.file_count, 0);
  const size = rows.reduce((n, d) => n + d.total_bytes, 0);
  const species = new Set(rows.map((d) => d.species).filter(Boolean));
  const trackOf = (id: string) => {
    const j = list.findIndex((t) => t.deployment_id === id);
    return j >= 0 ? { track: list[j]!, color: colors[j]!, href: hrefs[j]! } : null;
  };

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      {/* The box keeps the map's aspect and fits the viewport: as wide as the column allows (all of it on a narrow
          screen, 45% beside the table), but no wider than the viewport's height below the header times the aspect,
          so a tall area does not run off the screen. */}
      <div
        className="mx-auto w-[min(100%,calc((100vh_-_6.5rem)*var(--map-aspect)))] flex-none overflow-hidden rounded-lg border border-line bg-panel lg:sticky lg:top-4 lg:mx-0 lg:w-[min(45%,calc((100vh_-_6.5rem)*var(--map-aspect)))]"
        style={{ aspectRatio: String(aspect), "--map-aspect": String(aspect) } as CSSProperties}
      >
        {list.length === 0 ? (
          <p className="p-4 text-sm text-muted">No track bundles yet.</p>
        ) : dem.isLoading ? (
          <p className="p-4 text-sm text-muted">
            {isPublished() ? "Loading topobathymetry..." : "Fetching topobathymetry (the first view can take up to a minute)..."}
          </p>
        ) : (
          <Suspense fallback={<p className="p-4 text-sm text-muted">Loading the map...</p>}>
            <OverviewMap tracks={list} colors={colors} hrefs={hrefs} faded={faded} area={area} dem={dem.data ?? null} highlight={hover} onHover={setHover} />
          </Suspense>
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-3">
        <dl className="flex flex-wrap gap-x-6 gap-y-1 rounded-lg border border-line bg-panel px-4 py-2 text-sm">
          {[
            ["Deployments", String(rows.length)],
            ["Species", String(species.size)],
            ["Tracks", String(list.length)],
            ["Files cataloged", String(files)],
            ["Data cataloged", bytes(size)],
          ].map(([label, value]) => (
            <div key={label} className="flex items-baseline gap-2">
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="font-mono">{value}</dd>
            </div>
          ))}
        </dl>
        {split.unreviewed.length > 0 && (
          <label className="flex items-center gap-2 text-sm" title="Their most recent run, drawn faint">
            <input type="checkbox" checked={showUnreviewed} onChange={(e) => toggleUnreviewed(e.target.checked)} />
            Show deployments not yet reviewed ({split.unreviewed.length}), faded
          </label>
        )}
        {dem.error && <p className="text-xs text-muted">Map shown without relief: {dem.error.message}</p>}

        <section className="overflow-x-auto rounded-lg border border-line bg-panel">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="w-6 py-2 pl-3" aria-label="Track color" />
                <th className="py-2 pr-4 font-normal">Deployment</th>
                <th className="py-2 pr-4 font-normal">Species</th>
                <th className="py-2 pr-4 font-normal">Release (UTC)</th>
                <th className="py-2 pr-4 font-normal">Duration</th>
                <th className="py-2 pr-4 font-normal" title="The moon's phase each night of the deployment">
                  Moon
                </th>
                <th className="py-2 pr-4 font-normal">Track</th>
                <th className="py-2 pr-3 font-normal">Validation</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => {
                const t = trackOf(d.id);
                const pending = !t && split.unreviewed.some((u) => u.deployment_id === d.id);
                const lit = hover === d.id;
                return (
                  <tr
                    key={d.id}
                    className={`border-t border-line ${lit ? "bg-surface" : ""}`}
                    onMouseEnter={() => t && setHover(d.id)}
                    onMouseLeave={() => t && setHover(null)}
                  >
                    <td className="py-1.5 pl-3">
                      {t && (
                        <i
                          className="inline-block h-1 w-4 align-middle"
                          style={{ background: t.color, opacity: t.track.published ? 1 : FADED_OPACITY }}
                        />
                      )}
                    </td>
                    <td className="pr-4 font-mono whitespace-nowrap">
                      <Link to={`/deployments/${encodeURIComponent(d.id)}`} className="text-accent hover:underline">
                        {d.id}
                      </Link>
                    </td>
                    <td className="pr-4 whitespace-nowrap italic" title={d.common_name || undefined}>
                      {d.species || "--"}
                    </td>
                    <td className="pr-4 font-mono whitespace-nowrap">{day(d.time_start_utc)}</td>
                    <td className="pr-4 whitespace-nowrap">{duration(d.time_start_utc, d.time_end_utc)}</td>
                    <td className="pr-4 whitespace-nowrap">
                      <MoonCell t0={d.time_start_utc} t1={d.time_end_utc} lon={d.start_lon} />
                    </td>
                    <td className="pr-4 whitespace-nowrap">
                      {t ? (
                        <Link
                          to={t.href}
                          className="text-accent hover:underline"
                          title={`${t.track.count?.toLocaleString()} samples at ${t.track.rate_hz} Hz, run ${t.track.run_id}`}
                        >
                          {variantLabel(t.track.run_id)}
                        </Link>
                      ) : pending ? (
                        <span className="text-muted" title="No reviewed track yet; tick the box above the table to draw its latest run">
                          not reviewed
                        </span>
                      ) : (
                        <span className="text-muted">--</span>
                      )}
                      {t && <VariantLink runId={t.track.run_id} />}
                      {t && !t.track.published && <span className="ml-1 text-xs text-muted">not reviewed</span>}
                    </td>
                    <td className="pr-3">{d.last_validation ? <Badge tone={d.last_validation}>{d.last_validation}</Badge> : "--"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {variants.length > 0 && (
          <section className="rounded-lg border border-line bg-panel px-4 py-3 text-sm">
            <h2 className="text-xs text-muted">
              Track variants: the methods each run includes (
              <a href={VARIANT_DOCS} className="text-accent hover:underline">
                side by side
              </a>
              )
            </h2>
            <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-[max-content_1fr]">
              {variants.map((v) => (
                <div key={v.key} className="contents">
                  <dt className="font-mono">
                    <a href={v.href} className="text-accent hover:underline">
                      {v.name}
                    </a>
                  </dt>
                  <dd className="text-muted">{v.summary}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>
    </div>
  );
}
