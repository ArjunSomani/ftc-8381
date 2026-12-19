"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Card, SectionTitle } from "@/components/ui";
import {
  importTelemetry,
  formatSeconds,
  type TelemetryData,
  type NumericSignalKey,
} from "@/lib/telemetry/core";
import { deriveSeries, type Derived } from "@/lib/telemetry/analyze";
import {
  PRELOADED_MATCHES,
  PRELOADED_EVENTS,
  preloadedMatchById,
  loadSegmentCsv,
  type PreloadedMatch,
  type Segment,
  type Alliance,
} from "@/lib/telemetry/matches";
import TimeChart, { type SeriesSpec, type TimeView } from "./TimeChart";
import FieldPath from "./FieldPath";
import ActivityPanel from "./ActivityPanel";

interface PanelSpec {
  id: string;
  title: string;
  note?: string;
  leftUnit?: string;
  rightUnit?: string;
  series: SeriesSpec[];
  shots?: boolean;
}

const MIN_WINDOW = 0.5;

export default function TelemetryAnalyzer({
  fixedEventCode,
  fixedMatchId,
  initialEventCode,
  initialMatchId,
}: {
  // When set, the match picker is hidden and locked to this match (used by the
  // per-match embed).
  fixedEventCode?: string;
  fixedMatchId?: number;
  // When set, preselects a match but still lets the user change it (deep-link
  // from the match page into the full analyzer).
  initialEventCode?: string;
  initialMatchId?: number;
}) {
  const matches = PRELOADED_MATCHES;
  const fixed =
    fixedMatchId != null && fixedEventCode != null
      ? preloadedMatchById(fixedEventCode, fixedMatchId)
      : undefined;
  const preselect =
    initialMatchId != null && initialEventCode != null
      ? preloadedMatchById(initialEventCode, initialMatchId)
      : undefined;
  // Nothing is chosen to begin with: the analyzer opens blank and waits for a
  // match to be picked or a CSV to be dropped in. A deep link from a match
  // page, or the per-match embed, is what preselects one.
  const initialMatch = fixed ?? preselect;

  const [selectedId, setSelectedId] = useState(initialMatch?.id ?? "");
  const [segment, setSegment] = useState<Segment>("teleop");
  const [data, setData] = useState<TelemetryData | null>(null);
  const [derived, setDerived] = useState<Derived | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [uploadName, setUploadName] = useState<string | null>(null);

  const [view, setView] = useState<TimeView>({ start: 0, end: 30 });
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [lockedIndex, setLockedIndex] = useState<number | null>(null);
  const [unwrap, setUnwrap] = useState(true);
  const [stateBands, setStateBands] = useState(true);
  const [hidden, setHidden] = useState<Set<string>>(new Set());

  const match = matches.find((m) => m.id === selectedId);
  const alliance: Alliance = match?.alliance ?? "red";
  const reqRef = useRef(0);

  const applyData = useCallback(
    (parsed: TelemetryData, all: Alliance) => {
      setData(parsed);
      setDerived(deriveSeries(parsed, all));
      setView({ start: parsed.startTime, end: parsed.endTime });
      setHoverIndex(null);
      setLockedIndex(null);
      setError("");
    },
    [],
  );

  // Load a preloaded segment whenever the selection changes (unless viewing an upload).
  useEffect(() => {
    if (uploadName) return;
    if (!match) {
      setData(null);
      setDerived(null);
      setError("");
      return;
    }
    const entry = segment === "auto" ? match.auto : match.teleop;
    if (!entry) {
      setError(`No ${segment} telemetry for this match.`);
      setData(null);
      setDerived(null);
      return;
    }
    const token = ++reqRef.current;
    setLoading(true);
    loadSegmentCsv(entry.slug)
      .then((csv) => {
        if (token !== reqRef.current) return;
        applyData(importTelemetry(csv), alliance);
      })
      .catch((e: unknown) => {
        if (token !== reqRef.current) return;
        setError(e instanceof Error ? e.message : "Failed to load telemetry.");
      })
      .finally(() => {
        if (token === reqRef.current) setLoading(false);
      });
  }, [selectedId, segment, uploadName, match, alliance, applyData]);

  const onUpload = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = importTelemetry(String(reader.result || ""));
          setUploadName(file.name);
          applyData(parsed, parsed.loggedAlliance ?? "red");
        } catch (e) {
          setError(e instanceof Error ? e.message : "Could not parse that CSV.");
        }
      };
      reader.readAsText(file);
    },
    [applyData],
  );

  const clearUpload = useCallback(() => {
    // Clearing uploadName re-runs the loader effect for the current selection.
    setUploadName(null);
  }, []);

  const points = data?.points ?? [];
  const bounds = useMemo(
    () => ({ min: data?.startTime ?? 0, max: data?.endTime ?? 30 }),
    [data?.startTime, data?.endTime],
  );
  const effIndex = hoverIndex ?? lockedIndex;
  const cursorTime = effIndex != null && points[effIndex] ? points[effIndex].time : null;

  const col = useCallback((key: NumericSignalKey) => points.map((p) => p[key]), [points]);

  const panels = useMemo<PanelSpec[]>(() => {
    if (!data || !derived) return [];
    const a = data.available;
    const theta = unwrap ? derived.thetaUnwrapped : col("theta");
    const fieldH = unwrap ? derived.fieldHeadingUnwrapped : col("fieldHeading");
    const turret = unwrap ? derived.turretAngleUnwrapped : col("turretAngle");
    const list: PanelSpec[] = [];

    if (a.straight || a.strafe || a.turn) {
      list.push({
        id: "drive",
        title: "Drive commands",
        leftUnit: "cmd",
        series: [
          { key: "drive:straight", label: "Straight", color: "accent", values: col("straight") },
          { key: "drive:strafe", label: "Strafe", color: "good", values: col("strafe") },
          { key: "drive:turn", label: "Turn", color: "warn", values: col("turn") },
        ],
      });
    }
    if (a.x || a.y || a.theta) {
      list.push({
        id: "pose",
        title: "Robot pose",
        note: "Pinpoint solid, transformed Field pose dashed",
        leftUnit: "in",
        rightUnit: "deg",
        series: [
          { key: "pose:x", label: "X", color: "accent", values: col("x") },
          { key: "pose:y", label: "Y", color: "good", values: col("y") },
          { key: "pose:fx", label: "Field X", color: "accent", values: col("fieldX"), dashed: true },
          { key: "pose:fy", label: "Field Y", color: "good", values: col("fieldY"), dashed: true },
          { key: "pose:theta", label: "θ", color: "warn", values: theta, axis: "right" },
          { key: "pose:fh", label: "Field heading", color: "bad", values: fieldH, axis: "right", dashed: true },
        ],
      });
    }
    if (a.xVelocity || a.yVelocity || a.angularVelocity || a.current) {
      list.push({
        id: "motion",
        title: "Velocity + current",
        leftUnit: "vel",
        rightUnit: "A",
        series: [
          { key: "motion:xv", label: "X vel", color: "accent", values: col("xVelocity") },
          { key: "motion:yv", label: "Y vel", color: "good", values: col("yVelocity") },
          { key: "motion:av", label: "ω", color: "warn", values: col("angularVelocity") },
          { key: "motion:cur", label: "Current", color: "bad", values: col("current"), axis: "right" },
        ],
      });
    }
    if (a.loopTime) {
      list.push({
        id: "loop",
        title: "Loop timing",
        note: "samples + 0.25 s average",
        leftUnit: "ms",
        series: [
          { key: "loop:ms", label: "Loop", color: "accent", values: col("loopTime") },
          { key: "loop:avg", label: "0.25 s avg", color: "bad", values: derived.loopAverage },
        ],
      });
    }
    if (a.turretAngle || a.aimX || a.aimY) {
      list.push({
        id: "aim",
        title: "Turret aiming",
        note: "logged telemetry only, dashed target coordinates",
        leftUnit: "deg",
        rightUnit: "aim",
        shots: true,
        series: [
          { key: "aim:turret", label: "Turret", color: "accent", values: turret },
          { key: "aim:err", label: "Error", color: "bad", values: col("turretAngleError") },
          { key: "aim:ax", label: "Aim X", color: "good", values: col("aimX"), axis: "right", dashed: true },
          { key: "aim:ay", label: "Aim Y", color: "warn", values: col("aimY"), axis: "right", dashed: true },
        ],
      });
    }
    if (a.flywheelVelocity || a.turretAngle) {
      list.push({
        id: "shooter",
        title: "Turret + shooter",
        note: "flywheel on right axis, shot markers",
        leftUnit: "deg",
        rightUnit: "count/s",
        shots: true,
        series: [
          { key: "shooter:turret", label: "Turret", color: "accent", values: turret },
          { key: "shooter:err", label: "Error", color: "bad", values: col("turretAngleError") },
          { key: "shooter:fw", label: "FW vel", color: "good", values: col("flywheelVelocity"), axis: "right" },
        ],
      });
    }
    if (a.upSensorVoltage || a.upTime) {
      list.push({
        id: "up",
        title: "Up sensor + debounce",
        leftUnit: "V",
        rightUnit: "s",
        series: [
          { key: "up:v", label: "Up sensor", color: "accent", values: col("upSensorVoltage") },
          { key: "up:t", label: "Up debounce", color: "warn", values: col("upTime"), axis: "right" },
        ],
      });
    }
    if (a.intakeVelocity || a.intakeCommand || a.proboscisCommand || a.shutterCommand) {
      list.push({
        id: "intake",
        title: "Intake + feeding",
        note: "intake shown sign-inverted",
        leftUnit: "count/s",
        rightUnit: "cmd / µs",
        series: [
          { key: "intake:vel", label: "Intake vel", color: "accent", values: derived.intakeVelocityInverted },
          { key: "intake:cmd", label: "Intake cmd", color: "good", values: derived.intakeCommandInverted, axis: "right" },
          { key: "intake:pro", label: "Proboscis", color: "warn", values: col("proboscisCommand"), axis: "right", step: true },
          { key: "intake:shut", label: "Shutter", color: "bad", values: col("shutterCommand"), axis: "right", step: true },
        ],
      });
    }

    // Drop series that have no finite data, then drop empty panels.
    return list
      .map((p) => ({ ...p, series: p.series.filter((s) => s.values.some((v) => Number.isFinite(v))) }))
      .filter((p) => p.series.length > 0);
  }, [data, derived, unwrap, col]);

  const toggleSeries = useCallback((key: string) => {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const windowSpan = view.end - view.start;

  return (
    <div className="space-y-4">
      {/* Source controls */}
      <Card elevated={false}>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          {fixed == null && (
            <label className="flex items-center gap-2 text-sm">
              <span className="text-[var(--text-faint)]">Match</span>
              <select
                className="rounded-md border bg-[var(--bg)] px-2 py-1.5 text-sm"
                value={selectedId}
                disabled={!!uploadName}
                onChange={(e) => setSelectedId(e.target.value)}
              >
                <option value="">Select match…</option>
                {PRELOADED_EVENTS.map((ev) => (
                  <optgroup key={ev.eventCode} label={ev.eventName}>
                    {ev.matches.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} ({m.alliance})
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          )}
          <SegmentToggle segment={segment} setSegment={setSegment} disabled={!!uploadName} match={match} />
          <div className="flex items-center gap-2">
            <label className="cursor-pointer rounded-md border px-3 py-1.5 text-sm hover:bg-[var(--bg-sunken)]">
              Upload CSV
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onUpload(f);
                  e.target.value = "";
                }}
              />
            </label>
            {uploadName && (
              <button onClick={clearUpload} className="rounded-md border px-3 py-1.5 text-sm hover:bg-[var(--bg-sunken)]">
                Clear upload
              </button>
            )}
          </div>
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={unwrap} onChange={(e) => setUnwrap(e.target.checked)} /> Unwrap angles
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={stateBands} onChange={(e) => setStateBands(e.target.checked)} /> State bands
          </label>
          <button
            onClick={() => data && setView({ start: data.startTime, end: data.endTime })}
            className="rounded-md border px-3 py-1.5 text-sm hover:bg-[var(--bg-sunken)]"
          >
            Reset view
          </button>
        </div>
        <div className="mt-2 text-xs text-[var(--text-faint)]">
          {uploadName ? (
            <>Showing uploaded file <strong>{uploadName}</strong> (this device only, not saved).</>
          ) : (
            <>
              {match ? (
                <>
                  {match.label} &middot; {segment} &middot; {match.eventName} &middot;{" "}
                  {alliance} alliance{data ? ` \u00b7 ${data.points.length} samples` : ""}
                </>
              ) : (
                <>Pick a match, or upload a telemetry CSV from this device.</>
              )}
            </>
          )}
          {data?.loggedAlliance && <> &middot; logged side: {data.loggedAlliance}</>}
          {loading && <> &middot; loading…</>}
        </div>
        {error && <p className="mt-2 text-sm text-[var(--bad)]">{error}</p>}
      </Card>

      {/* Nothing picked yet. */}
      {!match && !uploadName && !loading && (
        <Card elevated={false}>
          <p className="text-sm text-[var(--text-faint)]">
            Pick a match above to load its telemetry, or upload a CSV straight off
            the robot. Nothing loads until you choose, so the panels below stay
            empty to begin with.
          </p>
        </Card>
      )}

      {/* Time window controls */}
      {data && (
        <Card elevated={false}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              <div className="mb-1 flex justify-between text-[var(--text-faint)]">
                <span>Window</span>
                <span className="font-mono">{formatSeconds(windowSpan)}</span>
              </div>
              <input
                type="range"
                min={MIN_WINDOW}
                max={Math.max(MIN_WINDOW, data.endTime - data.startTime)}
                step={0.1}
                value={windowSpan}
                onChange={(e) => {
                  const span = Number(e.target.value);
                  const center = view.start + windowSpan / 2;
                  let start = center - span / 2;
                  start = Math.max(data.startTime, Math.min(data.endTime - span, start));
                  setView({ start, end: start + span });
                }}
                className="w-full"
              />
            </label>
            <label className="text-sm">
              <div className="mb-1 flex justify-between text-[var(--text-faint)]">
                <span>Start time</span>
                <span className="font-mono">{formatSeconds(view.start)}</span>
              </div>
              <input
                type="range"
                min={data.startTime}
                max={Math.max(data.startTime, data.endTime - windowSpan)}
                step={0.05}
                value={view.start}
                onChange={(e) => {
                  const start = Number(e.target.value);
                  setView({ start, end: start + windowSpan });
                }}
                className="w-full"
              />
            </label>
          </div>
          <div className="mt-2 text-xs text-[var(--text-faint)]">
            Drag any graph to pan, scroll to zoom, click to lock the cursor.
            {lockedIndex != null && (
              <>
                {" "}Locked at <strong>{formatSeconds(points[lockedIndex]?.time ?? null)}</strong>{" "}
                <button className="underline" onClick={() => setLockedIndex(null)}>
                  unlock
                </button>
              </>
            )}
            {effIndex != null && points[effIndex]?.state && <> &middot; state: {points[effIndex].state}</>}
          </div>
        </Card>
      )}

      {/* Panels */}
      {data && derived && (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Field path spans full width first for prominence */}
          <Card className="lg:col-span-2">
            <SectionTitle right={<span className="text-xs text-[var(--text-faint)]">141 × 141 in · {alliance} frame</span>}>
              Field path
            </SectionTitle>
            <div className="grid gap-4 md:grid-cols-[minmax(0,420px)_1fr] md:items-start">
              <FieldPath path={derived.fieldPath} view={view} cursorTime={cursorTime} shots={derived.shotEvents} />
              <ActivityPanel
                points={points}
                activity={derived.activity}
                view={view}
                cursorIndex={effIndex}
                onCursor={(i) => setHoverIndex(i)}
                onLock={(i) => setLockedIndex(i)}
              />
            </div>
          </Card>

          {panels.map((panel) => (
            <Card key={panel.id}>
              <SectionTitle right={panel.note ? <span className="text-xs text-[var(--text-faint)]">{panel.note}</span> : undefined}>
                {panel.title}
              </SectionTitle>
              <Legend
                panel={panel}
                hidden={hidden}
                effIndex={effIndex}
                onToggle={toggleSeries}
              />
              <TimeChart
                points={points}
                series={panel.series.map((s) => ({ ...s, hidden: hidden.has(s.key) }))}
                view={view}
                bounds={bounds}
                minWindow={MIN_WINDOW}
                cursorIndex={effIndex}
                stateBands={stateBands}
                shots={panel.shots ? derived.shotEvents : undefined}
                leftUnit={panel.leftUnit}
                rightUnit={panel.rightUnit}
                onCursor={(i) => setHoverIndex(i)}
                onLock={(i) => setLockedIndex(i)}
                onView={setView}
              />
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function SegmentToggle({
  segment,
  setSegment,
  disabled,
  match,
}: {
  segment: Segment;
  setSegment: (s: Segment) => void;
  disabled: boolean;
  match?: PreloadedMatch;
}) {
  return (
    <div className="inline-flex overflow-hidden rounded-md border text-sm">
      {(["auto", "teleop"] as Segment[]).map((s) => (
        <button
          key={s}
          disabled={disabled || (s === "auto" ? !match?.auto : !match?.teleop)}
          onClick={() => setSegment(s)}
          className="px-3 py-1.5 capitalize disabled:opacity-40"
          style={segment === s ? { background: "var(--accent)", color: "var(--on-accent,#fff)" } : undefined}
        >
          {s}
        </button>
      ))}
    </div>
  );
}

function Legend({
  panel,
  hidden,
  effIndex,
  onToggle,
}: {
  panel: PanelSpec;
  hidden: Set<string>;
  effIndex: number | null;
  onToggle: (key: string) => void;
}) {
  return (
    <div className="mb-2 flex flex-wrap gap-x-3 gap-y-1">
      {panel.series.map((s) => {
        const off = hidden.has(s.key);
        const v = effIndex != null ? s.values[effIndex] : null;
        return (
          <button
            key={s.key}
            onClick={() => onToggle(s.key)}
            className="flex items-center gap-1.5 text-xs"
            style={{ opacity: off ? 0.4 : 1 }}
          >
            <span
              style={{
                width: 14,
                height: 0,
                borderTop: `2px ${s.dashed ? "dashed" : "solid"} var(--${s.color})`,
                display: "inline-block",
              }}
            />
            <span className="text-[var(--text-dim)]">{s.label}</span>
            <span className="font-mono text-[var(--text)]">{Number.isFinite(v) ? (v as number).toFixed(1) : "–"}</span>
          </button>
        );
      })}
    </div>
  );
}
