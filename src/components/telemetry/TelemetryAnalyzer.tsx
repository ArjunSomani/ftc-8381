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
  loadSegmentCsv,
  type PreloadedMatch,
  type Segment,
  type Alliance,
} from "@/lib/telemetry/matches";
import { isUnlocked, setUnlocked, TEAM_PASSWORD } from "@/lib/scouting/store";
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

export default function TelemetryAnalyzer({ fixedMatchId }: { fixedMatchId?: number }) {
  const [unlocked, setUnlockedState] = useState(false);
  useEffect(() => setUnlockedState(isUnlocked()), []);

  if (!unlocked) return <Gate onUnlock={() => setUnlockedState(true)} />;
  return <Analyzer fixedMatchId={fixedMatchId} />;
}

function Gate({ onUnlock }: { onUnlock: () => void }) {
  const [pass, setPass] = useState("");
  const [err, setErr] = useState("");
  return (
    <Card className="mx-auto max-w-sm">
      <SectionTitle>Team telemetry</SectionTitle>
      <p className="mb-3 text-sm text-[var(--text-dim)]">
        Robot telemetry is team-only. Enter the team password to open the analyzer.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (pass.trim().toLowerCase() !== TEAM_PASSWORD) {
            setErr("Wrong password.");
            return;
          }
          setUnlocked(true);
          onUnlock();
        }}
        className="space-y-2"
      >
        <input
          type="password"
          value={pass}
          onChange={(e) => setPass(e.target.value)}
          placeholder="Team password"
          className="w-full rounded-md border bg-[var(--bg)] px-3 py-2 text-sm"
        />
        {err && <p className="text-xs text-[var(--bad,#ef6f6c)]">{err}</p>}
        <button
          type="submit"
          className="w-full rounded-md px-3 py-2 text-sm font-semibold"
          style={{ background: "var(--accent)", color: "var(--on-accent,#fff)" }}
        >
          Unlock
        </button>
      </form>
      <p className="mt-3 text-[11px] text-[var(--text-faint)]">
        Same password as scouting. This gate runs in your browser; it keeps casual visitors out, not determined ones.
      </p>
    </Card>
  );
}

function Analyzer({ fixedMatchId }: { fixedMatchId?: number }) {
  const matches = PRELOADED_MATCHES;
  const initialMatch = fixedMatchId != null ? matches.find((m) => m.matchId === fixedMatchId) ?? matches[0] : matches[0];

  const [matchN, setMatchN] = useState(initialMatch?.matchN ?? 1);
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

  const match = matches.find((m) => m.matchN === matchN) ?? matches[0];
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
    const entry = segment === "auto" ? match?.auto : match?.teleop;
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
  }, [matchN, segment, uploadName, match, alliance, applyData]);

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
          {fixedMatchId == null && (
            <label className="flex items-center gap-2 text-sm">
              <span className="text-[var(--text-faint)]">Match</span>
              <select
                className="rounded-md border bg-[var(--bg)] px-2 py-1.5 text-sm"
                value={matchN}
                disabled={!!uploadName}
                onChange={(e) => setMatchN(Number(e.target.value))}
              >
                {matches.map((m) => (
                  <option key={m.matchN} value={m.matchN}>
                    {m.label} ({m.alliance})
                  </option>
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
              {match?.label} &middot; {segment} &middot; {match?.eventName} &middot;{" "}
              {alliance} alliance{data ? ` · ${data.points.length} samples` : ""}
            </>
          )}
          {data?.loggedAlliance && <> &middot; logged side: {data.loggedAlliance}</>}
          {loading && <> &middot; loading…</>}
        </div>
        {error && <p className="mt-2 text-sm text-[var(--bad)]">{error}</p>}
      </Card>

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
