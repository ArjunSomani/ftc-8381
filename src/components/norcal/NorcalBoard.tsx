"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Card, SectionTitle, Badge } from "@/components/ui";
import TeamLink from "@/components/TeamLink";
import { TEAM_NUMBER } from "@/lib/constants";
import type { NorcalLeaderboard, NorcalTeamStat } from "@/lib/norcal";

type SortKey = "norcalRank" | "team" | "opr" | "auto" | "teleop" | "endgame" | "worldRank";

// Columns where a higher value is better, so the first click sorts descending.
const HIGH_GOOD: Record<SortKey, boolean> = {
  norcalRank: false,
  team: false,
  opr: true,
  auto: true,
  teleop: true,
  endgame: true,
  worldRank: false,
};

export default function NorcalBoard({ board }: { board: NorcalLeaderboard }) {
  const [sort, setSort] = useState<SortKey>("norcalRank");
  const [q, setQ] = useState("");

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    const filtered = term
      ? board.teams.filter(
          (t) => String(t.team).includes(term) || (t.name ?? "").toLowerCase().includes(term),
        )
      : board.teams;
    const dir = HIGH_GOOD[sort] ? -1 : 1;
    return [...filtered].sort((a, b) => {
      const av = a[sort] as number;
      const bv = b[sort] as number;
      return (av - bv) * dir;
    });
  }, [board.teams, sort, q]);

  const us = board.teams.find((t) => t.team === TEAM_NUMBER);

  const Th = ({ k, children, className = "" }: { k: SortKey; children: ReactNode; className?: string }) => (
    <th
      className={`cursor-pointer select-none px-2 py-1.5 text-left font-semibold ${className}`}
      onClick={() => setSort(k)}
    >
      {children}
      {sort === k ? " ↓" : ""}
    </th>
  );

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <SectionTitle tip="Season-long Offensive Power Rating (FTCScout) for every NorCal team that has played in 2026-27, ranked within the region. OPR estimates the points a team adds to its alliance.">
          NorCal OPR leaderboard
        </SectionTitle>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Filter team or name…"
          className="w-48 rounded-md border bg-[var(--bg)] px-2 py-1 text-sm"
        />
      </div>

      {us && (
        <div
          className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border px-3 py-2 text-sm"
          style={{ background: "var(--accent-soft)", borderColor: "var(--accent)" }}
        >
          <span className="font-semibold text-[var(--accent)]">Team {TEAM_NUMBER}</span>
          <span>
            NorCal <strong className="tnum">#{us.norcalRank}</strong> of {board.teams.length}
          </span>
          <span className="text-[var(--text-dim)]">OPR <strong className="tnum">{us.opr.toFixed(1)}</strong></span>
          <span className="text-[var(--text-faint)]">world #{us.worldRank}</span>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs text-[var(--text-faint)]">
            <tr className="border-b">
              <Th k="norcalRank" className="tnum">#</Th>
              <Th k="team">Team</Th>
              <Th k="opr" className="tnum">OPR</Th>
              <Th k="auto" className="tnum">Auto</Th>
              <Th k="teleop" className="tnum">Tele</Th>
              <Th k="endgame" className="tnum">End</Th>
              <Th k="worldRank" className="tnum">World</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t: NorcalTeamStat) => {
              const isUs = t.team === TEAM_NUMBER;
              return (
                <tr
                  key={t.team}
                  className="border-b border-[var(--border,rgba(255,255,255,0.06))]"
                  style={isUs ? { background: "var(--accent-soft)" } : undefined}
                >
                  <td className="px-2 py-1.5">
                    {t.norcalRank <= 3 ? (
                      <Badge tone="accent">{t.norcalRank}</Badge>
                    ) : (
                      <span className="tnum text-[var(--text-dim)]">{t.norcalRank}</span>
                    )}
                  </td>
                  <td className="px-2 py-1.5">
                    <TeamLink team={t.team} name={t.name} />
                  </td>
                  <td className="tnum px-2 py-1.5 font-semibold">{t.opr.toFixed(1)}</td>
                  <td className="tnum px-2 py-1.5 text-[var(--text-dim)]">{t.auto.toFixed(1)}</td>
                  <td className="tnum px-2 py-1.5 text-[var(--text-dim)]">{t.teleop.toFixed(1)}</td>
                  <td className="tnum px-2 py-1.5 text-[var(--text-dim)]">{t.endgame.toFixed(1)}</td>
                  <td className="tnum px-2 py-1.5 text-[var(--text-faint)]">{t.worldRank}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {rows.length === 0 && (
        <p className="mt-3 text-sm text-[var(--text-faint)]">No NorCal team matches that filter.</p>
      )}

      <p className="mt-3 text-[11px] text-[var(--text-faint)]">
        {board.teams.length} NorCal teams with 2026-27 stats. OPR is FTCScout&apos;s metric, split into
        auto / tele-op / endgame. Tap a column to sort. Snapshot as of{" "}
        {new Date(board.generatedAt).toLocaleDateString(undefined, {
          year: "numeric",
          month: "short",
          day: "numeric",
        })}
        .
      </p>
    </Card>
  );
}
