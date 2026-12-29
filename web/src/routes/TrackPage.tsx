import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEEP_M } from "../viewer/arrowLayer";
import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { GuideLink } from "../components/GuideLink";
import { OceanModelsLink } from "../components/OceanModelsLink";
import { Button, ErrorNote, Loading, Panel } from "../components/ui";
import CollectPanel from "../collect/CollectPanel";
import { mapText, readoutText } from "../collect/texts";
import MomentForm from "../components/MomentForm";
import { defaultTitle, momentsAvailable, momentTime, useMoments } from "../lib/moments";
import { useDeployment, useTracks } from "../lib/queries";
import { resolveRun } from "../lib/runLinks";
import { isNotFound } from "../lib/api";
import NotFound from "./NotFound";
import Charts from "../viewer/Charts";
import { convergenceNote, currentConvergence } from "../viewer/compare";
import { depthScale, loadDem, type DepthScale } from "../viewer/dem";
import { Credits, Legend } from "../viewer/Legend";
import { upText } from "../viewer/current";
import { accelDigits, accelUnit, fmt, moonText, readoutAt } from "../viewer/readout";
import Scene3D, { type SceneView } from "../viewer/Scene3D";
import SceneControls from "../viewer/SceneControls";
import { logVisit } from "../lib/visits";
import { odbaScale } from "../viewer/activity";
import { currentScale } from "../viewer/current";
import { advance, BACK_S, DEFAULT_SPEED, parseSpeed, rewind, SPEED_STEPS, speedLabel, stepSpeed } from "../viewer/playback";
import { DEFAULT_CHART_PICK, DEFAULT_PLAY_CAMERA, DEFAULT_TRACK_COLOR, PLAY_CAMERAS, readPageLink, writePageLink, type ChartPick, type CurrentDisplay, type LineReach, type PlayCamera, type TrackColor } from "../viewer/link";
import { CURRENT_FIELD_SCHEMA, loadCurrentField } from "../viewer/currentField";
import type { InspectorCamera, InspectorFrame } from "../viewer/inspector";
import InspectorChrome from "../viewer/InspectorChrome";
import { INSET, insetBox } from "../viewer/inspectorView";
import StudioStrip from "../viewer/StudioStrip";
import { temperatureScale } from "../viewer/temperature";
import { layerDepths, thermoclines } from "../viewer/thermocline";
import { indexAt, loadTrack, timeOf } from "../viewer/track";
import { lengthText, speedText as currentSpeedText, tempText, useUnits } from "../lib/units";
import { describeMethods, methodsText } from "../viewer/methods";

/** Back held: the first repeat after this long (ms), then one every BACK_REPEAT_MS. */
const BACK_HOLD_MS = 400;
const BACK_REPEAT_MS = 250;

const PLAY_CAMERA_LABELS: Record<PlayCamera, string> = { free: "Free", chase: "Chase", orbit: "Orbit" };

export default function TrackPage() {
  useUnits();
  const params = useParams();
  const depId = decodeURIComponent(params.id ?? "");
  const linked = decodeURIComponent(params.run ?? "");
  const tracks = useTracks();
  // The metadata sheet's package and notes, for the methods section.
  const deployment = useDeployment(depId);
  // The link names a run or gives its exact id (lib/runLinks.ts), so it outlives a re-export; the run list says
  // which run it opens, and opens one for any deployment that has a track. Without the run list the link is tried as
  // an exact id.
  const resolved = useMemo(() => (tracks.data ? resolveRun(tracks.data, depId, linked) : null), [tracks.data, depId, linked]);
  const runId = resolved?.row.run_id ?? (tracks.isError ? linked : "");
  const track = useQuery({ queryKey: ["track", depId, runId], queryFn: () => loadTrack(depId, runId), staleTime: Infinity, enabled: runId !== "" });
  // The DEM crop can take up to a minute the first time topobathykit builds it; the track shows meanwhile.
  const dem = useQuery({ queryKey: ["dem", depId, runId], queryFn: () => loadDem(depId, runId), staleTime: Infinity, retry: 1, enabled: runId !== "" });
  // A shared link (see viewer/link.ts) sets the opening state; the camera in it is vantagekit's.
  const [initial] = useState(() => readPageLink(location.search));
  // Null until the viewer moves the cursor: until then it sits at the link's time, or the start. Playback moves it
  // between samples (a fractional index), so slow playback is smooth; the readout and charts use the sample at or
  // before it.
  const [cursorSet, setCursor] = useState<number | null>(null);
  const [exag, setExag] = useState(initial.exaggeration ?? 5);
  const [playing, setPlaying] = useState(false);
  // Playback speed in seconds of track per second, and the text being typed into the speed box (null when idle).
  const [speed, setSpeed] = useState(initial.speed ?? DEFAULT_SPEED);
  const [speedText, setSpeedText] = useState<string | null>(null);
  const [follow, setFollow] = useState(initial.follow ?? false);
  const [playCam, setPlayCam] = useState<PlayCamera>(initial.play ?? DEFAULT_PLAY_CAMERA);
  const [pick, setPick] = useState<ChartPick>(initial.pick ?? DEFAULT_CHART_PICK);
  const [trackColor, setTrackColor] = useState<TrackColor>(initial.color ?? DEFAULT_TRACK_COLOR);
  // How the 3D view shows the current; null is the default: streamlines where the bundle has the model's own cells
  // (current_field), else arrows where it has a current (both read against any track coloring).
  const [flowSet, setFlow] = useState<CurrentDisplay | null>(initial.flow ?? null);
  // The streamlines' marks move unless the link or the viewer holds them, or the system asks for reduced motion.
  const [animSet, setAnim] = useState(initial.anim ?? true);
  const [reachSet, setReach] = useState<LineReach>(initial.reach ?? 0);
  const reducedMotion = useReducedMotion();
  // The 3D view's hover readout; null is the default (on).
  const [hoverSet, setHover] = useState<boolean | null>(initial.hover ?? null);
  // Arrows tilted by the vertical current; null is the default (on).
  const [tiltSet, setTilt] = useState<boolean | null>(initial.tilt ?? null);
  // Thermocline disks in the 3D view (off unless chosen), and the temperature scale's middle (null: halfway).
  const [thermo, setThermo] = useState(initial.thermo ?? false);
  const [tempMid, setTempMid] = useState<number | null>(initial.tmid ?? null);
  // The charts' time window (Unix seconds), or null for the whole track.
  const [win, setWin] = useState<[number, number] | null>(initial.win ?? null);
  // The pass whose profile is open on the temperature section (its start, Unix seconds), or null.
  const [pass, setPass] = useState<number | null>(initial.pass ?? null);
  const [basis, setBasis] = useState<DepthScale["basis"]>(initial.basis ?? "species");
  // The physics inspector inset: shown unless the viewer or a shared link turns it off.
  const [phys, setPhys] = useState<InspectorFrame | null>(initial.phys === "off" ? null : (initial.phys ?? "heading"));
  const [physScale, setPhysScale] = useState(1);
  const [physGravity, setPhysGravity] = useState(false);
  const [physCamera, setPhysCamera] = useState<InspectorCamera>("side");
  const [physPair, setPhysPair] = useState(false);
  const [physLarge, setPhysLarge] = useState(false);
  const [physSlip, setPhysSlip] = useState(false);
  // The inset moves its own camera too (a drag frees it, a double-click returns to Side); the buttons follow.
  const onPhysCamera = useCallback((c: InspectorCamera) => setPhysCamera(c), []);
  const inspector = useMemo(
    () =>
      phys
        ? {
            // Always drawn locked to the heading: a north-up inset only moved N, and compass directions read on the map.
            frame: "heading" as const,
            scale: physScale,
            gravity: physGravity,
            camera: physCamera,
            pair: physPair,
            large: physLarge,
            slip: physSlip,
            onCamera: onPhysCamera,
          }
        : null,
    [phys, physScale, physGravity, physCamera, physPair, physLarge, physSlip, onPhysCamera],
  );
  const onInspector = useCallback((f: InspectorFrame | null) => {
    logVisit("action", "inspector", { frame: f ?? "off" });
    setPhys(f);
  }, []);
  const view = useRef<SceneView | null>(null);
  // Saved moments (published viewer only): the form under the readout, and this deployment's moments on the
  // studio timeline, the visitor's own and those shared with them.
  const [momentOpen, setMomentOpen] = useState(false);
  const mine = useMoments("mine", depId);
  const sharedWithMe = useMoments("shared", depId);
  const momentMarks = useMemo(
    () => [...(mine.data ?? []), ...(sharedWithMe.data ?? [])].map((m) => ({ id: m.id, t: m.t, title: m.title, own: (mine.data ?? []).includes(m) })),
    [mine.data, sharedWithMe.data],
  );
  // Studio: the 3D view fills the browser window. Full screen: the browser's own full screen, of the 3D view alone.
  const [studio, setStudio] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const sceneBox = useRef<HTMLDivElement>(null);
  const onCursor = useCallback((i: number) => setCursor(i), []);
  // A click on a chart moves the cursor and, as the viewer chose, leaves the 3D camera, turns it in place to face
  // the animal at that time, or brings it to the animal at the distance and angle the viewer had.
  const onPick = useCallback(
    (i: number) => {
      if (pick === "look") view.current?.lookAt(i);
      else if (pick === "center") view.current?.centerOn(i);
    },
    [pick],
  );

  const tr = track.data;
  // The model's own cells around the track, when the bundle has them; the track shows meanwhile.
  const fieldRef = tr?.manifest.current_field?.schema === CURRENT_FIELD_SCHEMA ? tr.manifest.current_field : null;
  const field = useQuery({
    queryKey: ["current_field", depId, runId],
    queryFn: () => loadCurrentField(`/tracks/${encodeURIComponent(depId)}/${encodeURIComponent(runId)}`, fieldRef!),
    staleTime: Infinity,
    retry: 1,
    enabled: fieldRef != null,
  });
  const pos = cursorSet ?? (tr && initial.time != null ? indexAt(tr, initial.time) : 0);
  const cursor = Math.floor(pos);
  // The URL follows the view: the camera is written as it settles, the rest here once changes pause (playback
  // writes when it stops), so the address bar can be copied to share this moment and view.
  const linkWrite = useRef<((p: URLSearchParams) => void) | null>(null);
  // A link to one chart as it is shown: the address bar brought up to date (camera, cursor, window, open pass), then
  // the chart's anchor, which the page scrolls to when the link opens.
  const linkTo = useCallback((anchor: string) => {
    view.current?.writeLink();
    return `${location.origin}${location.pathname}${location.search}#${anchor}`;
  }, []);
  useEffect(() => {
    if (!tr) return;
    const state = { time: timeOf(tr, cursor), exaggeration: exag, basis, follow, play: playCam, pick, color: trackColor, speed, phys: phys ?? ("off" as const), flow: flowSet, anim: animSet, reach: reachSet, hover: hoverSet, tilt: tiltSet, thermo, tmid: tempMid, win, pass };
    linkWrite.current = (p) => writePageLink(p, state);
    const id = setTimeout(() => view.current?.writeLink(), 400);
    return () => clearTimeout(id);
  }, [tr, cursor, exag, basis, follow, playCam, pick, trackColor, speed, phys, flowSet, animSet, reachSet, hoverSet, tiltSet, thermo, tempMid, win, pass]);
  // While the track plays, Chase and Orbit hold the view on the animal: Chase from behind, turning with it, Orbit
  // at the angle the viewer sets with the mouse. Pausing leaves the camera where it is, back under the viewer's own
  // Follow setting.
  const following = follow || (playing && playCam !== "free");
  const chasing = playing && playCam === "chase";
  // Orbit opens out to show the track one second of playback either side of the animal.
  const approach = (mode: PlayCamera, atSpeed: number, force: boolean) => {
    if (mode !== "free" && tr) view.current?.approach(mode, atSpeed * tr.manifest.rate_hz, force);
  };
  // Animal depth colors: by default one scale for every track of the species (deepest of them, rounded up),
  // so a color means the same depth on each of their pages; "this track only" fits the track itself.
  const trackList = tracks.data;
  const scales = useMemo(() => {
    let deepest = 0;
    for (const d of tr?.depth ?? []) if (d > deepest) deepest = d;
    const list = trackList ?? [];
    const species = list.find((t) => t.deployment_id === depId && t.run_id === runId)?.species || undefined;
    const peers = species ? list.filter((t) => t.species === species) : [];
    const speciesDeepest = Math.max(deepest, ...peers.map((t) => t.bounds.depth_m?.[1] ?? 0));
    return {
      species,
      track: depthScale(deepest, "track"),
      ofSpecies: peers.length ? depthScale(speciesDeepest, "species") : null,
    };
  }, [tr, trackList, depId, runId]);
  const species = scales.species;
  const scale = basis === "species" && scales.ofSpecies ? scales.ofSpecies : scales.track;
  // Track colors: by depth, or by ODBA or the applied current when the viewer picks one and the bundle has it.
  const activity = useMemo(() => (tr ? odbaScale(tr) : null), [tr]);
  const flow = useMemo(() => (tr ? currentScale(tr) : null), [tr]);
  const thermal = useMemo(() => (tr ? temperatureScale(tr) : null), [tr]);
  const byOdba = trackColor === "odba" && activity != null;
  const byCurrent = trackColor === "current" && flow != null;
  const byTemp = trackColor === "temperature" && thermal != null;
  const colorBy: TrackColor = byOdba ? "odba" : byCurrent ? "current" : byTemp ? "temperature" : "depth";
  const colorMax = byOdba ? activity.max : byCurrent ? flow.max : byTemp ? thermal.hi : scale.max;
  const colorMin = byTemp ? thermal.lo : 0;
  // The current as drawn: lines once the field has loaded (arrows instead if it cannot), else arrows, or nothing.
  const hasField = fieldRef != null && !field.isError;
  const display: CurrentDisplay = flowSet === "lines" && !hasField ? "arrows" : (flowSet ?? (hasField ? "lines" : "arrows"));
  const lines = display === "lines" && field.data != null;
  const arrows = display === "arrows" && flow != null;
  const marksMove = animSet && !reducedMotion;
  const hasThermocline = useMemo(() => (tr ? thermoclines(tr).some((x) => x.layers.length > 0) : false), [tr]);
  // The chosen middle applies inside the scale's ends; outside them the scale is linear.
  const colorMid = byTemp && tempMid != null && tempMid > thermal.lo && tempMid < thermal.hi ? tempMid : null;
  useEffect(() => {
    if (!tr || !playing) return;
    let last = performance.now();
    let frame = 0;
    const step = (now: number) => {
      // at most a quarter second per frame, so a tab left in the background does not jump ahead when it returns
      const dt = Math.min((now - last) / 1000, 0.25);
      last = now;
      setCursor((prev) => {
        const next = advance(prev ?? 0, dt, speed, tr.manifest.rate_hz); // Play and Speed set the cursor first
        if (next >= tr.count - 1) {
          setPlaying(false);
          return tr.count - 1;
        }
        return next;
      });
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [tr, playing, speed]);
  // Back: BACK_S of track per press, playing or paused. Held, it repeats; J does the same from the keyboard.
  const back = useCallback(() => {
    if (!tr) return;
    setCursor((prev) => rewind(prev ?? (initial.time != null ? indexAt(tr, initial.time) : 0), BACK_S, (i) => timeOf(tr, i), tr.count));
  }, [tr, initial.time]);
  const backHold = useRef<number | null>(null);
  const stopBack = useCallback(() => {
    if (backHold.current != null) window.clearTimeout(backHold.current);
    backHold.current = null;
  }, []);
  const startBack = useCallback(() => {
    stopBack();
    back();
    logVisit("action", "back");
    const again = (ms: number) => {
      backHold.current = window.setTimeout(() => {
        back();
        again(BACK_REPEAT_MS);
      }, ms);
    };
    again(BACK_HOLD_MS);
  }, [back, stopBack]);
  useEffect(() => stopBack, [stopBack]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "j" && e.key !== "J") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      e.preventDefault();
      back();
      if (!e.repeat) logVisit("action", "back");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back]);
  useEffect(() => {
    const onChange = () => setFullscreen(!!sceneBox.current && document.fullscreenElement === sceneBox.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  useEffect(() => {
    if (!studio) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setStudio(false);
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden"; // no page scroll behind the studio view
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [studio]);

  const lost = (
    <NotFound
      title="Track not found"
      note={`${depId} has no tracks here, so the link to ${linked} cannot open one.`}
      links={[{ to: `/deployments/${encodeURIComponent(depId)}`, label: depId }]}
    />
  );
  if (tracks.data && !resolved) return lost;
  if (track.isPending) return <Loading what="the track" />;
  if (isNotFound(track.error)) return lost;
  if (track.error || !tr) return <ErrorNote error={track.error} />;
  const r = readoutAt(tr, dem.data ?? null, cursor);
  const key = `track:${depId}:${runId}`;
  const m = tr.manifest;
  const unsettled = convergenceNote(currentConvergence(tr));
  const methods = describeMethods(tr, deployment.data?.fields);
  // A new speed applies at once, playing or paused; while playing, Orbit reframes for it.
  const applySpeed = (next: number) => {
    setSpeedText(null);
    if (next === speed) return;
    setCursor(pos);
    if (playing) approach(playCam, next, playCam === "orbit");
    logVisit("action", "speed", { speed: next });
    setSpeed(next);
  };
  const commitSpeed = () => {
    if (speedText == null) return;
    const v = parseSpeed(speedText);
    if (v == null) setSpeedText(null);
    else applySpeed(v);
  };
  const speedBad = speedText != null && parseSpeed(speedText) == null;
  const stepButton = "rounded border border-line px-1.5 font-mono text-ink hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-40";
  // Play, speed and camera: under the 3D view and, in studio or full screen, inside it.
  const playbar = (
    <>
          <button
            type="button"
            className="rounded border border-line px-3 py-1.5 text-sm text-ink select-none hover:border-accent hover:text-accent"
            onPointerDown={(e) => {
              if (e.button === 0) startBack();
            }}
            onPointerUp={stopBack}
            onPointerLeave={stopBack}
            onPointerCancel={stopBack}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                back();
                if (!e.repeat) logVisit("action", "back");
              }
            }}
            aria-label={`Back ${BACK_S} seconds of track`}
            title={`Back ${BACK_S} s of track; hold to keep going (J)`}
          >
            −{BACK_S}s
          </button>
          <Button kind="plain" onClick={() => {
            setCursor(pos);
            if (!playing) {
              approach(playCam, speed, false);
              logVisit("action", "play", { speed, camera: playCam });
            }
            setPlaying(!playing);
          }}>
            {playing ? "Pause" : "Play"}
          </Button>
          <span className="flex items-center gap-1 text-muted" title="Seconds of track per second (1x is real time): type 0.1 to 86400, or step with the buttons or arrow keys">
            Speed
            <button type="button" className={stepButton} aria-label="Slower" disabled={speed <= SPEED_STEPS[0]!} onClick={() => applySpeed(stepSpeed(speed, -1))}>
              -
            </button>
            <input
              type="text"
              inputMode="decimal"
              aria-label="Playback speed, seconds of track per second"
              className={`w-14 rounded border bg-surface px-1 text-right font-mono text-ink ${speedBad ? "border-bad" : "border-line"}`}
              value={speedText ?? speedLabel(speed)}
              onChange={(e) => setSpeedText(e.target.value)}
              onBlur={commitSpeed}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  commitSpeed();
                  e.currentTarget.blur();
                } else if (e.key === "Escape") {
                  setSpeedText(null);
                  e.currentTarget.blur();
                } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                  e.preventDefault();
                  applySpeed(stepSpeed(speed, e.key === "ArrowUp" ? 1 : -1));
                }
              }}
            />
            x
            <button type="button" className={stepButton} aria-label="Faster" disabled={speed >= SPEED_STEPS[SPEED_STEPS.length - 1]!} onClick={() => applySpeed(stepSpeed(speed, 1))}>
              +
            </button>
          </span>
          <label className="flex items-center gap-1 text-muted" title="While playing: Chase follows from behind; Orbit keeps your angle (drag, or A/D, W/S, Q/E)">
            Camera
            <select className="rounded border border-line bg-surface px-1" value={playCam} onChange={(e) => {
              const next = e.target.value as PlayCamera;
              setPlayCam(next);
              logVisit("action", "camera", { camera: next });
              if (playing) approach(next, speed, true);
            }}>
              {PLAY_CAMERAS.map((c) => (
                <option key={c} value={c}>
                  {PLAY_CAMERA_LABELS[c]}
                </option>
              ))}
            </select>
          </label>
    </>
  );

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-baseline gap-x-4">
        <h1 className="font-mono text-xl">
          <Link to={`/deployments/${encodeURIComponent(depId)}`} className="text-accent hover:underline">
            {depId}
          </Link>
        </h1>
        <span className="text-sm text-muted">
          {m.track_model_used} track, {m.count.toLocaleString()} samples at {m.rate_hz} Hz, run {m.run_id}
          {m.provenance.sim_git_dirty ? " (uncommitted simulator changes)" : ""}
          {resolved?.replaced &&
            (resolved.gone
              ? `; the link was to ${linked}, which is no longer here, so this is the deployment's ` +
                (resolved.row.published ? "reviewed track" : resolved.row.shared ? "shared run" : "most recent run")
              : `, replacing ${linked}`)}
        </span>
        {methods.cautions.length > 0 && (
          <p className="basis-full text-sm text-warn" role="note">
            {methods.cautions.length === 1 ? "One caution" : `${methods.cautions.length} cautions`} about this
            reconstruction:{" "}
            <a
              href="#how-made"
              className="underline"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById("how-made")?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              how this track was made
            </a>
            .
          </p>
        )}
        {unsettled && (
          <p className="basis-full text-sm text-warn" role="note">
            {unsettled}. <GuideLink to="currents.html#how-the-current-enters-a-track" />
          </p>
        )}
      </header>

      <CollectPanel id={`${key}:readout`} title={`Cursor readout, ${depId}`} text={() => readoutText(tr, dem.data ?? null, cursor)}>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 font-mono text-xs md:grid-cols-5">
          <Item label="Time (UTC)" value={r.time_utc} />
          <Item label="Position" value={`${fmt(r.lat, 5)}, ${fmt(r.lon, 5)}`} />
          {/* One style throughout: whole meters (feet) and degrees, speeds to 0.01, m/s^2 to 0.1 (g to 0.01), as the inspector. */}
          <Item label="Depth" value={lengthText(r.depth_m)} />
          {r.temperature_c != null && <Item label="Water temperature" value={tempText(r.temperature_c)} />}
          {r.light != null && <Item label="Light level (tag units)" value={fmt(r.light, 0)} />}
          {hasThermocline && (
            <Item
              label="Thermoclines (from the tag)"
              value={([0, 1] as const).map((k) => layerDepths(tr, k)[cursor]!).filter(Number.isFinite).map((d) => lengthText(d)).join(", ") || "--"}
            />
          )}
          {r.moon && <Item label="Moon" value={moonText(r.moon)} />}
          <Item label="Seafloor (DEM)" value={r.seafloor_depth_m == null ? "--" : lengthText(r.seafloor_depth_m)} />
          <Item label="Above seafloor" value={r.above_seafloor_m == null ? "--" : lengthText(r.above_seafloor_m)} />
          <Item label={tr.headingSource === "tag" ? "Heading" : "Heading (fix bearing; no magnetometer)"} value={`${fmt(((r.heading_deg % 360) + 360) % 360, 0)}°`} />
          <Item label="Pitch" value={`${fmt(r.pitch_deg, 0)}°`} />
          <Item label="Roll" value={`${fmt(r.roll_deg, 0)}°`} />
          <Item label={`VeDBA (${accelUnit(tr.units.vedba)})`} value={fmt(r.vedba, accelDigits(tr.units.vedba))} />
          {r.odba != null && (
            <Item label={`ODBA (${accelUnit(tr.units.odba || tr.units.vedba)})`} value={fmt(r.odba, accelDigits(tr.units.odba || tr.units.vedba))} />
          )}
          {r.current != null && (
            <Item
              label="Ocean current (model)"
              value={Number.isFinite(r.current.speed_m_s) ? `${currentSpeedText(r.current.speed_m_s)} toward ${fmt(r.current.toward_deg, 0)}°` : "no value"}
            />
          )}
          {r.current?.up_m_s != null && (
            <Item label="Vertical current (model)" value={Number.isFinite(r.current.up_m_s) ? upText(r.current.up_m_s) : "no value"} />
          )}
          <Item label="From start fix" value={`${lengthText(r.north_m)} N, ${lengthText(r.east_m)} E`} />
        </dl>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          {momentsAvailable() && (
            <Button kind="plain" onClick={() => setMomentOpen(!momentOpen)}>
              Save moment
            </Button>
          )}
          <OceanModelsLink timeS={timeOf(tr, r.index)} lat={r.lat} lon={r.lon} depthM={r.depth_m} />
          {dem.isLoading && <span className="text-xs text-muted">Loading terrain (up to a minute the first time)...</span>}
          {dem.error && <span className="text-xs text-bad">No terrain: {dem.error.message}</span>}
          {dem.data && (
            <span className="text-xs text-muted">
              Terrain: {dem.data.terrain.dataset}, {dem.data.meta.width} x {dem.data.meta.height} cells
            </span>
          )}
        </div>
        {momentOpen && (
          <div className="mt-3">
            <MomentForm
              key={`${depId}:${runId}`}
              suggestedTitle={defaultTitle(depId, timeOf(tr, cursor), r.depth_m)}
              at={`${momentTime(timeOf(tr, cursor))} UTC${Number.isFinite(r.depth_m) ? `, ${lengthText(r.depth_m)}` : ""}`}
              draft={() => {
                view.current?.writeLink(); // the address bar gets the camera and cursor as they are now
                return { deployment_id: depId, run_id: runId, t: timeOf(tr, cursor), path: location.pathname + location.search };
              }}
              details={() => readoutText(tr, dem.data ?? null, cursor)}
              onDone={() => setMomentOpen(false)}
            />
          </div>
        )}
      </CollectPanel>

      <CollectPanel id={`${key}:scene`} title={`3D view, ${depId}`} text={() => mapText(tr, dem.data ?? null, exag, scale, species, byOdba ? activity : null, byCurrent ? flow : null)}>
        <div ref={sceneBox} className={studio ? "fixed inset-0 z-[100] bg-[#0b1220]" : "relative h-[36rem] bg-[#0b1220]"}>
          <Scene3D track={tr} dem={dem.data ?? null} cursor={pos} exaggeration={exag} colorBy={colorBy} colorMax={colorMax} colorMin={colorMin} follow={following} chase={chasing} species={species} viewRef={view} linkWrite={linkWrite} inspector={inspector} onSeek={onCursor} currentArrows={arrows} currentField={field.data ?? null} streamlines={lines} marksMove={marksMove} lineReach={reachSet} arrowTilt={tiltSet ?? true} hover={hoverSet ?? true} colorMid={colorMid} thermoclines={thermo && hasThermocline} isotherm={tempMid} />
          <Legend depth={colorBy === "depth" ? scale : null} activity={byOdba ? activity : null} current={byCurrent ? flow : null} temperature={byTemp ? thermal : null} temperatureMid={colorMid} arrows={arrows ? flow : null} lines={lines && field.data ? { model: tr.current?.model ?? field.data.model, moving: marksMove, reach: reachSet } : null} arrowTilt={tr.current?.up && (tiltSet ?? true) ? exag : null} currentTable={r.seafloor_depth_m != null && r.seafloor_depth_m > DEEP_M ? "light" : "dark"} species={species} />
          <SceneControls
            onFocus={() => view.current?.focusAnimal()}
            studio={studio}
            onStudio={() => {
              logVisit("action", "studio", { on: !studio });
              setStudio(!studio);
            }}
            fullscreen={fullscreen}
            onFullscreen={() => {
              logVisit("action", "fullscreen", { on: !document.fullscreenElement });
              if (document.fullscreenElement) void document.exitFullscreen();
              else void sceneBox.current?.requestFullscreen();
            }}
            onHome={() => {
              setFollow(false);
              if (playing) setPlayCam("free");
              view.current?.home();
            }}
            exaggeration={exag}
            onExaggeration={setExag}
            follow={follow}
            onFollow={(on) => {
              setFollow(on);
              if (on) view.current?.focusAnimal();
            }}
            basis={basis}
            onBasis={setBasis}
            pick={pick}
            onPick={(p) => {
              logVisit("action", "chart_pick", { pick: p });
              setPick(p);
            }}
            trackColor={trackColor}
            onTrackColor={(c) => {
              logVisit("action", "track_color", { color: c });
              setTrackColor(c);
            }}
            hasOdba={activity != null}
            hasCurrent={flow != null}
            hasTemperature={thermal != null}
            display={display}
            onDisplay={(d) => {
              logVisit("action", "current_display", { flow: d });
              setFlow(d);
            }}
            hasField={hasField}
            anim={animSet}
            onAnim={(on) => {
              logVisit("action", "current_anim", { on });
              setAnim(on);
            }}
            reducedMotion={reducedMotion}
            reach={reachSet}
            onReach={(r) => {
              logVisit("action", "current_reach", { reach: r });
              setReach(r);
            }}
            tilt={tiltSet ?? true}
            onTilt={(on) => {
              logVisit("action", "arrow_tilt", { on });
              setTilt(on);
            }}
            hasVertical={tr.current?.up != null}
            hover={hoverSet ?? true}
            onHover={(on) => {
              logVisit("action", "hover_readout", { on });
              setHover(on);
            }}
            thermo={thermo}
            onThermo={(on) => {
              logVisit("action", "thermoclines", { on });
              setThermo(on);
            }}
            hasThermocline={hasThermocline}
            tempRange={thermal ? [thermal.lo, thermal.hi] : null}
            tempMid={tempMid}
            onTempMid={(mid) => {
              if ((mid == null) !== (tempMid == null)) logVisit("action", "temperature_mid", { on: mid != null });
              setTempMid(mid);
            }}
            speciesScale={scales.ofSpecies}
            trackScale={scales.track}
            species={species}
            inspector={phys}
            onInspector={onInspector}
            inspectorScale={physScale}
            onInspectorScale={setPhysScale}
          />
          {phys && (
            <InspectorChrome
              gravity={physGravity}
              onGravity={setPhysGravity}
              hasAccel={tr.accel != null}
              camera={physCamera}
              onCamera={(c) => {
                logVisit("action", "inspector", { camera: c });
                setPhysCamera(c);
              }}
              pair={physPair}
              onPair={(on) => {
                logVisit("action", "inspector", { pair: on });
                setPhysPair(on);
              }}
              large={physLarge}
              onLarge={setPhysLarge}
              slip={physSlip}
              onSlip={(on) => {
                logVisit("action", "inspector", { slip: on });
                setPhysSlip(on);
              }}
              onClose={() => onInspector(null)}
            />
          )}
          <Credits donors={[tr.current?.model]} />
          {(studio || fullscreen) && (
            <StudioStrip track={tr} dem={dem.data ?? null} cursor={pos} onCursor={onCursor} moments={momentMarks} right={inspector ? insetBox(inspector).width + INSET.right + 8 : 8} />
          )}
          {(studio || fullscreen) && (
            <div className="absolute bottom-2 left-2 flex flex-wrap items-center gap-3 rounded border border-line bg-panel/90 px-2 py-1 text-sm">
              {playbar}
              <span className="font-mono text-xs text-muted">{r.time_utc} UTC</span>
            </div>
          )}
        </div>
        {!studio && !fullscreen && <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">{playbar}</div>}
      </CollectPanel>

      <Panel title="Along the track">
        <Charts track={tr} dem={dem.data ?? null} cursor={cursor} onCursor={onCursor} onPick={onPick} collectKey={key} win={win} onWin={setWin} pass={pass} onPass={setPass} linkTo={linkTo} />
      </Panel>

      <div id="how-made" className="scroll-mt-4">
        <MethodsPanel id={`${key}:methods`} depId={depId} runId={m.run_id} commit={m.provenance.sim_git_commit} methods={methods} />
      </div>
      <p className="text-xs text-muted">
        Reconstructed between the fixes ({m.track_model_used}), not observed. <GuideLink to="viewer.html#track-pages" />
      </p>
    </div>
  );
}

/** How the track was made: the run's steps, what the numbers say to be careful about, and the metadata sheet's notes. */
function MethodsPanel({ id, depId, runId, commit, methods }: { id: string; depId: string; runId: string; commit: string; methods: ReturnType<typeof describeMethods> }) {
  return (
    <CollectPanel id={id} title="How this track was made" text={() => methodsText(depId, runId, methods)}>
      <div className="space-y-3 text-sm">
        {methods.cautions.length > 0 && (
          <ul className="list-disc space-y-1 rounded border border-warn/40 bg-warn/5 py-2 pl-6 pr-3 text-warn" role="note" aria-label="Cautions">
            {methods.cautions.map((c) => (
              <li key={c.text}>
                {c.text} <GuideLink to={c.guide} />
              </li>
            ))}
          </ul>
        )}
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
          {methods.steps.map((s) => (
            <MethodRow key={s.label} label={s.label} text={s.text} guide={s.guide} />
          ))}
        </dl>
        {methods.sheet.length > 0 && (
          <div>
            <h3 className="mb-1 text-xs font-semibold text-muted">From the deployment's metadata sheet</h3>
            <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
              {methods.sheet.map((s) => (
                <MethodRow key={s.label} label={s.label} text={s.text} />
              ))}
            </dl>
          </div>
        )}
        <p className="text-xs text-muted">
          Made from run {runId}'s export record (biologger-sim {commit.slice(0, 7)}) and the deployment's metadata sheet. <GuideLink to="viewer.html#how-this-track-was-made" />
        </p>
      </div>
    </CollectPanel>
  );
}

function MethodRow({ label, text, guide }: { label: string; text: string; guide?: string }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd>
        {text}
        {guide && (
          <>
            {" "}
            <GuideLink to={guide} />
          </>
        )}
      </dd>
    </>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** Whether the system asks for reduced motion (prefers-reduced-motion), kept current. */
function useReducedMotion(): boolean {
  const query = "(prefers-reduced-motion: reduce)";
  const [on, setOn] = useState(() => typeof matchMedia === "function" && matchMedia(query).matches);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const mq = matchMedia(query);
    const onChange = () => setOn(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return on;
}
