/**
 * Helpers that turn FTCScout match data into team-centric views and into the
 * observation lists the OPR solver and the prediction backtest consume.
 *
 * Respects surrogate / no-show / DQ flags in every aggregate.
 */
import type { Match, MatchScore, MatchTeam } from "./ftcscout";
import type { AllianceObservation } from "./opr";

export type { MatchScore };

export type Alliance = "Red" | "Blue";

export interface TeamMatchView {
  match: Match;
  eventCode: string;
  matchId: number;
  level: string;
  played: boolean;
  alliance: Alliance;
  /** Partner team numbers (same alliance, excluding us). */
  partners: number[];
  opponents: number[];
  ourScore?: MatchScore;
  oppScore?: MatchScore;
  ourTotal: number;
  oppTotal: number;
  result: "win" | "loss" | "tie" | "upcoming";
  /** This team's row flags in this match. */
  surrogate: boolean;
  noShow: boolean;
  dq: boolean;
  scheduledStartTime: string | null | undefined;
}

function allianceTeams(m: Match, alliance: Alliance): MatchTeam[] {
  return m.teams.filter((t) => t.alliance === alliance);
}

export function isQual(m: Match): boolean {
  return (m.tournamentLevel ?? "").toLowerCase().startsWith("qual");
}

/** Build a team-centric view of a single match, if the team is in it. */
export function viewForTeam(m: Match, team: number): TeamMatchView | null {
  const row = m.teams.find((t) => t.teamNumber === team);
  if (!row) return null;
  const alliance = row.alliance as Alliance;
  const oppAlliance: Alliance = alliance === "Red" ? "Blue" : "Red";
  const partners = allianceTeams(m, alliance)
    .map((t) => t.teamNumber)
    .filter((n) => n !== team);
  const opponents = allianceTeams(m, oppAlliance).map((t) => t.teamNumber);

  const ourScore = alliance === "Red" ? m.scores?.red : m.scores?.blue;
  const oppScore = alliance === "Red" ? m.scores?.blue : m.scores?.red;
  const ourTotal = ourScore?.totalPoints ?? 0;
  const oppTotal = oppScore?.totalPoints ?? 0;
  const played = Boolean(m.hasBeenPlayed && m.scores);

  let result: TeamMatchView["result"] = "upcoming";
  if (played) {
    result = ourTotal > oppTotal ? "win" : oppTotal > ourTotal ? "loss" : "tie";
  }

  return {
    match: m,
    eventCode: m.eventCode,
    matchId: m.id,
    level: m.tournamentLevel ?? "",
    played,
    alliance,
    partners,
    opponents,
    ourScore,
    oppScore,
    ourTotal,
    oppTotal,
    result,
    surrogate: Boolean(row.surrogate),
    noShow: Boolean(row.noShow),
    dq: Boolean(row.dq),
    scheduledStartTime: m.scheduledStartTime,
  };
}

export function teamMatches(matches: Match[], team: number): TeamMatchView[] {
  return matches
    .map((m) => viewForTeam(m, team))
    .filter((v): v is TeamMatchView => v != null);
}

/**
 * Build alliance observations for OPR from a set of matches.
 * Excludes surrogate appearances and un-played matches. A DQ'd alliance is a
 * forfeit (0 points) and is skipped to avoid polluting the fit.
 */
export function toObservations(matches: Match[]): AllianceObservation[] {
  const obs: AllianceObservation[] = [];
  for (const m of matches) {
    if (!m.hasBeenPlayed || !m.scores) continue;
    for (const alliance of ["Red", "Blue"] as Alliance[]) {
      const rows = allianceTeams(m, alliance);
      // Skip if any robot on the alliance is a surrogate or the alliance DQ'd -
      // surrogate matches don't count toward rankings/ratings.
      if (rows.some((r) => r.surrogate || r.dq)) continue;
      const teams = rows.filter((r) => !r.noShow).map((r) => r.teamNumber);
      if (teams.length === 0) continue;
      const score = alliance === "Red" ? m.scores.red : m.scores.blue;
      const opp = alliance === "Red" ? m.scores.blue : m.scores.red;
      obs.push({
        teams,
        score: score.totalPoints ?? 0,
        opponentScore: opp.totalPoints ?? 0,
      });
    }
  }
  return obs;
}

/**
 * Build alliance observations from any per-alliance score picker (for computing
 * OPR on an arbitrary quantity: penalty points, auto points, TIPS, etc.).
 * Shares the surrogate/DQ exclusion rules with toObservations.
 */
export function observationsFrom(
  matches: Match[],
  pick: (s: MatchScore) => number,
): AllianceObservation[] {
  const obs: AllianceObservation[] = [];
  for (const m of matches) {
    if (!m.hasBeenPlayed || !m.scores) continue;
    for (const alliance of ["Red", "Blue"] as Alliance[]) {
      const rows = m.teams.filter((t) => t.alliance === alliance);
      if (rows.some((r) => r.surrogate || r.dq)) continue;
      const teams = rows.filter((r) => !r.noShow).map((r) => r.teamNumber);
      if (teams.length === 0) continue;
      const score = alliance === "Red" ? m.scores.red : m.scores.blue;
      const opp = alliance === "Red" ? m.scores.blue : m.scores.red;
      obs.push({ teams, score: pick(score), opponentScore: pick(opp) });
    }
  }
  return obs;
}

/** Same as toObservations but using points excluding fouls (for NP-OPR). */
export function toObservationsNp(matches: Match[]): AllianceObservation[] {
  const obs: AllianceObservation[] = [];
  for (const m of matches) {
    if (!m.hasBeenPlayed || !m.scores) continue;
    for (const alliance of ["Red", "Blue"] as Alliance[]) {
      const rows = allianceTeams(m, alliance);
      if (rows.some((r) => r.surrogate || r.dq)) continue;
      const teams = rows.filter((r) => !r.noShow).map((r) => r.teamNumber);
      if (teams.length === 0) continue;
      const score = alliance === "Red" ? m.scores.red : m.scores.blue;
      const opp = alliance === "Red" ? m.scores.blue : m.scores.red;
      obs.push({
        teams,
        score: score.totalPointsNp ?? score.totalPoints ?? 0,
        opponentScore: opp.totalPointsNp ?? opp.totalPoints ?? 0,
      });
    }
  }
  return obs;
}

export interface Consistency {
  mean: number;
  stdev: number;
  floor: number; // 10th percentile
  ceiling: number; // 90th percentile
  n: number;
}

/** Score consistency for a team across its counted (non-surrogate) matches. */
export function consistency(views: TeamMatchView[]): Consistency {
  const scores = views
    .filter((v) => v.played && !v.surrogate && !v.dq)
    .map((v) => v.ourTotal)
    .sort((a, b) => a - b);
  const n = scores.length;
  if (n === 0) return { mean: 0, stdev: 0, floor: 0, ceiling: 0, n: 0 };
  const mean = scores.reduce((a, b) => a + b, 0) / n;
  const variance = scores.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
  const stdev = Math.sqrt(variance);
  const q = (p: number) => {
    if (n === 1) return scores[0];
    const idx = p * (n - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    return scores[lo] + (scores[hi] - scores[lo]) * (idx - lo);
  };
  return { mean, stdev, floor: q(0.1), ceiling: q(0.9), n };
}
