"use client";

/**
 * The best-score board for driver practice: what to beat before you start,
 * and who is ahead. It reads the same pool of runs the sim writes to at the
 * buzzer, shared through Supabase when the project has the table and kept in
 * this browser when it has not.
 */

import { useCallback, useEffect, useState } from "react";
import {
  bests,
  clearLocalRuns,
  fetchRuns,
  isRemote,
  leaderboard,
  loadDriver,
  sameDriver,
  saveDriver,
  type PracticeRun,
} from "@/lib/practice/scores";

function when(ts: string): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function BestScores({
  driver,
  onDriver,
  reloadKey = 0,
}: {
  driver: string;
  onDriver: (name: string) => void;
  /** Bump this to pull the board again, e.g. after a run is recorded. */
  reloadKey?: number;
}) {
  const [runs, setRuns] = useState<PracticeRun[] | null>(null);
  const [shared, setShared] = useState(false);

  const load = useCallback(() => {
    let live = true;
    fetchRuns().then((r) => {
      if (!live) return;
      setRuns(r.runs);
      setShared(r.shared);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => load(), [load, reloadKey]);

  const board = runs ? leaderboard(runs) : [];
  const mine = bests(runs ?? [], driver);
  const team = bests(runs ?? []);
  const myRuns = (runs ?? []).filter((r) => sameDriver(r.driver, driver)).slice(0, 5);

  return (
    <div className="rounded-xl border p-4" style={{ background: "var(--bg-elev)" }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">Best scores</span>
        <span className="flex items-center gap-2 text-[10px] uppercase tracking-wide text-[var(--text-faint)]">
          <span
            className="inline-block h-1.5 w-1.5 rounded-full"
            style={{ background: shared ? "var(--good)" : "var(--text-faint)" }}
          />
          {shared ? "shared with the team" : "this device only"}
        </span>
      </div>

      <label className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-[var(--text-dim)]">Driving as</span>
        <input
          value={driver}
          onChange={(e) => {
            onDriver(e.target.value);
            saveDriver(e.target.value);
          }}
          placeholder="your name"
          className="min-w-0 flex-1 rounded-lg border px-2 py-1 text-xs"
          style={{ background: "var(--bg-sunken)", maxWidth: 200 }}
        />
        <span className="text-[10px] text-[var(--text-faint)]">
          so your runs land under your own name on the board
        </span>
      </label>

      {runs == null ? (
        <p className="mt-3 text-xs text-[var(--text-faint)]">Loading the board...</p>
      ) : runs.length === 0 ? (
        <p className="mt-3 text-xs text-[var(--text-dim)]">
          No runs recorded yet. Finish a 2:30 match and it lands here.
        </p>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Best label="Best total" mine={mine.total?.total} team={team.total?.total} />
            <Best label="Best auto" mine={mine.auto?.auto} team={team.auto?.auto} />
            <Best label="Best teleop" mine={mine.teleop?.teleop} team={team.teleop?.teleop} />
            <Best label="Most tips" mine={mine.tips?.tips} team={team.tips?.tips} />
          </div>

          <div className="mt-4">
            <div className="mb-1 text-[10px] uppercase tracking-wide text-[var(--text-faint)]">
              Leaderboard
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-[var(--text-faint)]">
                    <th className="py-1 pr-2 font-medium">#</th>
                    <th className="py-1 pr-2 font-medium">Driver</th>
                    <th className="py-1 pr-2 text-right font-medium">Total</th>
                    <th className="py-1 pr-2 text-right font-medium">Auto</th>
                    <th className="py-1 pr-2 text-right font-medium">Teleop</th>
                    <th className="py-1 pr-2 text-right font-medium">Tips</th>
                    <th className="py-1 pr-2 text-right font-medium">Runs</th>
                    <th className="py-1 text-right font-medium">Set</th>
                  </tr>
                </thead>
                <tbody>
                  {board.slice(0, 10).map((s, i) => {
                    const me = driver.trim() !== "" && sameDriver(s.driver, driver);
                    return (
                      <tr
                        key={s.driver || "(unnamed)"}
                        className="border-t"
                        style={me ? { background: "var(--bg-sunken)" } : undefined}
                      >
                        <td className="py-1 pr-2 tabular-nums text-[var(--text-faint)]">{i + 1}</td>
                        <td className="py-1 pr-2 font-medium">
                          {s.driver || <span className="text-[var(--text-faint)]">unnamed</span>}
                        </td>
                        <td className="py-1 pr-2 text-right tabular-nums font-semibold">
                          {s.best.total}
                        </td>
                        <td className="py-1 pr-2 text-right tabular-nums">{s.best.auto}</td>
                        <td className="py-1 pr-2 text-right tabular-nums">{s.best.teleop}</td>
                        <td className="py-1 pr-2 text-right tabular-nums">{s.best.tips}</td>
                        <td className="py-1 pr-2 text-right tabular-nums text-[var(--text-faint)]">
                          {s.runs}
                        </td>
                        <td className="py-1 text-right text-[var(--text-faint)]">
                          {when(s.best.ts)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {myRuns.length > 0 && (
            <div className="mt-4 border-t pt-3">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-wide text-[var(--text-faint)]">
                  Your last {myRuns.length} {myRuns.length === 1 ? "run" : "runs"}
                </span>
                <button
                  onClick={() => {
                    clearLocalRuns();
                    load();
                  }}
                  className="text-[10px] text-[var(--text-faint)] underline"
                >
                  Clear this device
                </button>
              </div>
              <ul className="space-y-0.5 text-[11px] text-[var(--text-dim)]">
                {myRuns.map((r) => (
                  <li key={r.id} className="flex justify-between gap-2">
                    <span>
                      {when(r.ts)} &middot; {r.tips} tips &middot; {r.rp}/3 RP
                      {r.parked ? " · parked" : ""}
                    </span>
                    <span className="tabular-nums font-medium text-[var(--text)]">{r.total}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {!isRemote() && (
        <p className="mt-3 text-[10px] text-[var(--text-faint)]">
          No Supabase project is configured, so runs stay on this device.
        </p>
      )}
    </div>
  );
}

function Best({ label, mine, team }: { label: string; mine?: number; team?: number }) {
  return (
    <div className="rounded-lg px-2 py-2" style={{ background: "var(--bg-sunken)" }}>
      <div className="tnum text-xl font-bold">{mine ?? "-"}</div>
      <div className="text-[10px] uppercase tracking-wide text-[var(--text-faint)]">{label}</div>
      {team != null && (mine == null || team > mine) && (
        <div className="mt-0.5 text-[10px] text-[var(--text-faint)]">team {team}</div>
      )}
    </div>
  );
}
