"use client";

import { useMemo, useState } from "react";
import { qualificationPhasePoints } from "@/lib/inverf";
import {
  allianceSelectionPoints,
  playoffPoints,
  type AllianceSelectionResult,
} from "@/lib/advancement";

/** Eligible non-Inspire award placements the user can toggle. */
const OTHER_AWARD_POINTS = { 1: 12, 2: 6, 3: 3 } as const;
const INSPIRE_POINTS = { 0: 0, 1: 60, 2: 30, 3: 15 } as const;

type PlayoffPlace = 0 | 1 | 2 | 3 | 4;
type SelKind = AllianceSelectionResult["kind"];

export default function AdvancementSimulator({
  defaultTeamCount,
  cutoff,
  cutoffLabel,
}: {
  defaultTeamCount: number;
  cutoff: number;
  cutoffLabel: string;
}) {
  const [teamCount, setTeamCount] = useState(defaultTeamCount);
  const [rank, setRank] = useState(Math.max(1, Math.round(defaultTeamCount / 3)));
  const [selKind, setSelKind] = useState<SelKind>("lead");
  const [selNumber, setSelNumber] = useState(2);
  const [playoff, setPlayoff] = useState<PlayoffPlace>(2);
  const [inspire, setInspire] = useState<0 | 1 | 2 | 3>(0);
  const [otherAwards, setOtherAwards] = useState<number[]>([]); // list of places (1/2/3)

  const safeRank = Math.min(rank, teamCount);

  const qual = useMemo(
    () => qualificationPhasePoints(safeRank, teamCount),
    [safeRank, teamCount],
  );
  const selection = useMemo(
    () => allianceSelectionPoints({ kind: selKind, number: selNumber }),
    [selKind, selNumber],
  );
  const playoffPts = playoffPoints(playoff === 0 ? null : playoff);
  const inspirePts = INSPIRE_POINTS[inspire];
  const otherPts = otherAwards.reduce((a, p) => a + OTHER_AWARD_POINTS[p as 1 | 2 | 3], 0);
  const awardPts = inspirePts + otherPts;

  const total = qual + selection + playoffPts + awardPts;
  const clears = total >= cutoff;

  const addOther = () => setOtherAwards((o) => [...o, 1]);
  const setOther = (i: number, place: number) =>
    setOtherAwards((o) => o.map((p, j) => (j === i ? place : p)));
  const removeOther = (i: number) => setOtherAwards((o) => o.filter((_, j) => j !== i));

  const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div>
      <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--text-faint)]">
        {label}
      </label>
      {children}
    </div>
  );

  const inputCls =
    "w-full rounded-md border bg-[var(--bg-sunken)] px-2.5 py-1.5 text-sm text-[var(--text)]";

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      {/* Inputs */}
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={`Teams in qualification (N = ${teamCount})`}>
            <input
              type="range"
              min={4}
              max={60}
              value={teamCount}
              onChange={(e) => setTeamCount(Number(e.target.value))}
              className="w-full accent-[var(--accent)]"
            />
          </Field>
          <Field label={`Projected qual rank (R = ${safeRank})`}>
            <input
              type="range"
              min={1}
              max={teamCount}
              value={safeRank}
              onChange={(e) => setRank(Number(e.target.value))}
              className="w-full accent-[var(--accent)]"
            />
          </Field>
        </div>

        <div className="rounded-lg border p-3" style={{ background: "var(--bg-sunken)" }}>
          <div className="flex items-center justify-between text-sm">
            <span className="text-[var(--text-dim)]">
              Qualification points at R={safeRank} / N={teamCount}
            </span>
            <span className="stat-figure text-xl text-[var(--accent)]">{qual}</span>
          </div>
          <div className="mt-1 text-[11px] text-[var(--text-faint)]">
            InvERF normal distribution: 16 at rank 1, 2 at the bottom.
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Alliance selection">
            <select
              value={selKind}
              onChange={(e) => setSelKind(e.target.value as SelKind)}
              className={inputCls}
            >
              <option value="lead">Alliance lead (captain)</option>
              <option value="drafted">Drafted (accepted a pick)</option>
              <option value="not-picked">Not picked</option>
            </select>
          </Field>
          {selKind !== "not-picked" && (
            <Field label={selKind === "lead" ? "Lead number" : "Acceptance (draft) number"}>
              <input
                type="number"
                min={1}
                max={20}
                value={selNumber}
                onChange={(e) => setSelNumber(Math.max(1, Number(e.target.value)))}
                className={inputCls}
              />
            </Field>
          )}
        </div>

        <Field label="Playoff finish">
          <select
            value={playoff}
            onChange={(e) => setPlayoff(Number(e.target.value) as PlayoffPlace)}
            className={inputCls}
          >
            <option value={0}>Did not reach playoffs</option>
            <option value={1}>Won the event (40 pts)</option>
            <option value={2}>Finalist (20 pts)</option>
            <option value={3}>3rd place (10 pts)</option>
            <option value={4}>4th place (5 pts)</option>
          </select>
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Inspire Award">
            <select
              value={inspire}
              onChange={(e) => setInspire(Number(e.target.value) as 0 | 1 | 2 | 3)}
              className={inputCls}
            >
              <option value={0}>None</option>
              <option value={1}>Inspire 1st (60 pts)</option>
              <option value={2}>Inspire 2nd (30 pts)</option>
              <option value={3}>Inspire 3rd (15 pts)</option>
            </select>
          </Field>
          <Field label="Other eligible awards">
            <div className="space-y-1.5">
              {otherAwards.map((place, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <select
                    value={place}
                    onChange={(e) => setOther(i, Number(e.target.value))}
                    className={inputCls}
                  >
                    <option value={1}>1st (12 pts)</option>
                    <option value={2}>2nd (6 pts)</option>
                    <option value={3}>3rd (3 pts)</option>
                  </select>
                  <button
                    onClick={() => removeOther(i)}
                    className="rounded-md border px-2 py-1 text-xs text-[var(--text-faint)]"
                  >
                    ✕
                  </button>
                </div>
              ))}
              <button
                onClick={addOther}
                className="rounded-md border px-2.5 py-1 text-xs font-medium text-[var(--accent)]"
              >
                + add award
              </button>
            </div>
          </Field>
        </div>
      </div>

      {/* Output */}
      <div className="lg:sticky lg:top-20 lg:self-start">
        <div
          className="rounded-xl border p-4"
          style={{
            background: "var(--bg-sunken)",
            borderColor: clears ? "var(--good)" : "var(--border)",
          }}
        >
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--text-faint)]">
            Projected advancement points
          </div>
          <div className="stat-figure mt-1 text-5xl" style={{ color: clears ? "var(--good)" : "var(--accent)" }}>
            {total}
          </div>

          <div className="mt-3 space-y-1 text-sm">
            {[
              ["Qualification", qual],
              ["Alliance selection", selection],
              ["Playoff", playoffPts],
              ["Judged awards", awardPts],
            ].map(([l, v]) => (
              <div key={l as string} className="flex justify-between">
                <span className="text-[var(--text-dim)]">{l}</span>
                <span className="tnum font-semibold">{v}</span>
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-lg border-l-4 px-3 py-2 text-sm" style={{ borderLeftColor: clears ? "var(--good)" : "var(--warn)", background: "var(--bg-elev)" }}>
            {clears ? (
              <span className="font-semibold text-[var(--good)]">
                Clears the {cutoffLabel} cutoff of {cutoff} ✓
              </span>
            ) : (
              <span>
                <span className="font-semibold text-[var(--warn)]">
                  {cutoff - total} short
                </span>{" "}
                of the {cutoffLabel} cutoff ({cutoff}).
              </span>
            )}
          </div>
          <p className="mt-2 text-[10px] text-[var(--text-faint)]">
            The cutoff is our own estimate from the slot config, not an official line. Close calls
            come down to the Table 4-2 tiebreakers.
          </p>
        </div>
      </div>
    </div>
  );
}
