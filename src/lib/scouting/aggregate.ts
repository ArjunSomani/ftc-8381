/**
 * Pure aggregation over scouting records: turn raw match rows into a per-team
 * summary the table and picklist read from. No I/O, so it is unit-tested.
 */
import type { MatchEntry } from "./types";

export interface TeamSummary {
  team: number;
  matchesScouted: number;
  avgAutoTips: number;
  avgTeleopTips: number;
  /** Combined auto + teleop HIVE tips per match. */
  avgTips: number;
  avgFlowers: number;
  avgGarden: number;
  leaveRate: number; // 0-1, share of matches the robot left in auto
  autoParkRate: number;
  parkRate: number; // teleop park
  defenseRate: number;
  brokeRate: number;
  /** Mean driver rating over matches that rated it (ignores 0 = unrated). */
  avgDriving: number;
  lastSeen: number; // newest entry ts, 0 if none
}

const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const rate = (xs: boolean[]): number => (xs.length ? xs.filter(Boolean).length / xs.length : 0);

/** Summarize all match entries for a single team. */
export function summarizeTeam(team: number, entries: MatchEntry[]): TeamSummary {
  const rows = entries.filter((e) => e.team === team);
  const rated = rows.map((r) => r.driving).filter((d) => d > 0);
  return {
    team,
    matchesScouted: rows.length,
    avgAutoTips: mean(rows.map((r) => r.autoTips)),
    avgTeleopTips: mean(rows.map((r) => r.teleopTips)),
    avgTips: mean(rows.map((r) => r.autoTips + r.teleopTips)),
    avgFlowers: mean(rows.map((r) => r.flowers)),
    avgGarden: mean(rows.map((r) => r.garden)),
    leaveRate: rate(rows.map((r) => r.autoLeave)),
    autoParkRate: rate(rows.map((r) => r.autoPark)),
    parkRate: rate(rows.map((r) => r.teleopPark)),
    defenseRate: rate(rows.map((r) => r.defense)),
    brokeRate: rate(rows.map((r) => r.brokeDown)),
    avgDriving: mean(rated),
    lastSeen: rows.reduce((m, r) => Math.max(m, r.ts), 0),
  };
}

/** Summaries for every team that appears in the match data, keyed by team. */
export function summarizeAll(entries: MatchEntry[]): Map<number, TeamSummary> {
  const teams = Array.from(new Set(entries.map((e) => e.team)));
  const out = new Map<number, TeamSummary>();
  for (const t of teams) out.set(t, summarizeTeam(t, entries));
  return out;
}

/**
 * A single 0-100 "scouting score" to rank teams by, blending the things that
 * win BIOBUZZ matches. It is a heuristic for sorting a picklist, not an official
 * metric: HIVE tips dominate (20 pts each in the game), with smaller credit for
 * flower/garden output and driver skill, and a penalty for breaking down.
 */
export function pickScore(s: TeamSummary): number {
  if (s.matchesScouted === 0) return 0;
  const raw =
    s.avgTips * 10 +
    s.avgFlowers * 1.5 +
    s.avgGarden * 0.5 +
    s.avgDriving * 2 +
    s.leaveRate * 2 +
    s.parkRate * 2 -
    s.brokeRate * 8;
  return Math.max(0, Math.round(raw * 10) / 10);
}
