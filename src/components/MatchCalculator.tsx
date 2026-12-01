"use client";

import { useMemo, useState } from "react";
import {
  calculateMatch,
  DEFAULT_THRESHOLDS,
  type AllianceScoringInput,
  type RpThresholds,
} from "@/lib/scoring";

const BLANK: AllianceScoringInput = {
  autoLeaveCount: 0,
  autoParkCount: 0,
  autoTips: 0,
  teleopParkCount: 0,
  teleopTips: 0,
  cellElements: 0,
  flowerElements: 0,
  bottomNectarFlowers: 0,
  gardenElements: 0,
  minorFoulsCommitted: 0,
  majorFoulsCommitted: 0,
};

const FIELDS: { key: keyof AllianceScoringInput; label: string; max?: number }[] = [
  { key: "autoLeaveCount", label: "Auto LEAVE (robots)", max: 2 },
  { key: "autoParkCount", label: "Auto PARK (robots)", max: 2 },
  { key: "autoTips", label: "Auto HIVE TIPS" },
  { key: "teleopParkCount", label: "Teleop PARK (robots)", max: 2 },
  { key: "teleopTips", label: "Teleop HIVE TIPS" },
  { key: "cellElements", label: "Elements in CELL" },
  { key: "flowerElements", label: "Elements in owned FLOWERS" },
  { key: "bottomNectarFlowers", label: "Bottom-NECTAR flowers", max: 4 },
  { key: "gardenElements", label: "Elements in GARDEN" },
  { key: "minorFoulsCommitted", label: "Minor fouls committed" },
  { key: "majorFoulsCommitted", label: "Major fouls committed" },
];

function AllianceInputs({
  title,
  color,
  state,
  set,
}: {
  title: string;
  color: string;
  state: AllianceScoringInput;
  set: (s: AllianceScoringInput) => void;
}) {
  return (
    <div>
      <div className="mb-2 text-sm font-bold" style={{ color }}>
        {title}
      </div>
      <div className="space-y-1.5">
        {FIELDS.map((f) => (
          <label key={f.key} className="flex items-center justify-between gap-2 text-xs">
            <span className="text-[var(--text-dim)]">{f.label}</span>
            <input
              type="number"
              min={0}
              max={f.max}
              value={state[f.key]}
              onChange={(e) =>
                set({ ...state, [f.key]: Math.max(0, Number(e.target.value) || 0) })
              }
              className="w-16 rounded-md border bg-[var(--bg-sunken)] px-2 py-1 text-right text-sm tnum"
            />
          </label>
        ))}
      </div>
    </div>
  );
}

export default function MatchCalculator() {
  const [red, setRed] = useState<AllianceScoringInput>({ ...BLANK });
  const [blue, setBlue] = useState<AllianceScoringInput>({ ...BLANK });
  const [th, setTh] = useState<RpThresholds>({ ...DEFAULT_THRESHOLDS });

  const result = useMemo(() => calculateMatch(red, blue, th), [red, blue, th]);

  const Out = ({
    label,
    color,
    side,
  }: {
    label: string;
    color: string;
    side: "red" | "blue";
  }) => {
    const s = result[side];
    const rp = side === "red" ? result.redRp : result.blueRp;
    const won = result.outcome === side;
    return (
      <div className="rounded-lg border p-3" style={{ background: "var(--bg-sunken)" }}>
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold" style={{ color }}>
            {label}
          </span>
          <span className="stat-figure text-2xl">{s.totalPoints}</span>
        </div>
        <div className="mt-1 space-y-0.5 text-xs text-[var(--text-dim)]">
          <div className="flex justify-between">
            <span>Auto</span>
            <span className="tnum">{s.autoPoints}</span>
          </div>
          <div className="flex justify-between">
            <span>Teleop</span>
            <span className="tnum">{s.teleopPoints}</span>
          </div>
          <div className="flex justify-between">
            <span>Foul credit (from opp.)</span>
            <span className="tnum">+{s.foulCredit}</span>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          {won && <Chip ok>WIN +3</Chip>}
          {result.outcome === "tie" && <Chip ok>TIE +1</Chip>}
          <Chip ok={rp.swarm}>SWARM {rp.swarm ? "+1" : "✕"}</Chip>
          <Chip ok={rp.pollinator1}>POLL 1 {rp.pollinator1 ? "+1" : "✕"}</Chip>
          <Chip ok={rp.pollinator2}>POLL 2 {rp.pollinator2 ? "+1" : "✕"}</Chip>
        </div>
        <div className="mt-2 text-right text-sm font-semibold text-[var(--accent)]">
          {rp.total} RP
        </div>
      </div>
    );
  };

  const thInput = (key: keyof RpThresholds, label: string) => (
    <label className="flex items-center justify-between gap-2 text-xs">
      <span className="text-[var(--text-dim)]">{label}</span>
      <input
        type="number"
        min={0}
        value={th[key] ?? ""}
        placeholder="TBA"
        onChange={(e) =>
          setTh({ ...th, [key]: e.target.value === "" ? null : Number(e.target.value) })
        }
        className="w-16 rounded-md border bg-[var(--bg-sunken)] px-2 py-1 text-right text-sm tnum"
      />
    </label>
  );

  return (
    <div className="space-y-5">
      <div className="grid gap-6 sm:grid-cols-2">
        <AllianceInputs title="RED" color="var(--bad)" state={red} set={setRed} />
        <AllianceInputs title="BLUE" color="var(--accent)" state={blue} set={setBlue} />
      </div>

      <div className="rounded-lg border p-3" style={{ background: "var(--bg-sunken)" }}>
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-faint)]">
          RP thresholds (edit these). Premier Events set their own, and Worlds values are still TBA.
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          {thInput("swarm", "SWARM (LEAVE+PARK pts)")}
          {thInput("pollinator1", "POLLINATOR 1 (TIPS)")}
          {thInput("pollinator2", "POLLINATOR 2 (TIPS)")}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Out label="RED" color="var(--bad)" side="red" />
        <Out label="BLUE" color="var(--accent)" side="blue" />
      </div>
    </div>
  );
}

function Chip({ children, ok }: { children: React.ReactNode; ok?: boolean }) {
  return (
    <span
      className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
      style={{
        background: ok ? "color-mix(in srgb, var(--good) 18%, transparent)" : "var(--bg-elev)",
        color: ok ? "var(--good)" : "var(--text-faint)",
      }}
    >
      {children}
    </span>
  );
}
