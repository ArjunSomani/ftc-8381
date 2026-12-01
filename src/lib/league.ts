/**
 * League-play ranking math (the part most FTC sites get wrong).
 *
 * Two phases:
 *
 *  1. MEET PHASE - average RP is (sum of RP across meet matches) / 10, ALWAYS
 *     divided by 10 no matter how many matches were actually played. The
 *     official scoreboard shows this normalized figure, so we match it.
 *
 *  2. LEAGUE TOURNAMENT (final standings) - each team's ranking combines their
 *     BEST 10 meet matches with ALL league-tournament matches. With 5 tournament
 *     matches the divisor becomes 15 (10 best meets + 5 tourney). The divisor
 *     flips from 10 to 15 once the tournament is played.
 *
 * Wherever the official API reports `matchesCounted`, that IS the divisor the
 * EMS used (10 during meets, 15 at the tournament). We prefer it for display and
 * only compute/project ourselves when it is unavailable.
 */
import {
  LEAGUE_MEET_DIVISOR,
  LEAGUE_TOP_N_MEET_MATCHES,
  LEAGUE_FINAL_DIVISOR,
} from "./constants";

export type LeaguePhase = "meet" | "tournament";

/** Normalized average RP during the meet phase: total RP ÷ 10 (constant). */
export function meetPhaseAverageRp(totalRp: number, divisor = LEAGUE_MEET_DIVISOR): number {
  return totalRp / divisor;
}

/** Project a full meet-season figure: current RP/match × 10. */
export function projectedMeetSeasonRp(totalRp: number, matchesPlayed: number): number {
  if (matchesPlayed <= 0) return 0;
  const perMatch = totalRp / matchesPlayed;
  return perMatch * LEAGUE_MEET_DIVISOR;
}

/** Sum of the best N per-match RP values (defaults to the best 10 meets). */
export function bestNRpSum(perMatchRp: number[], n = LEAGUE_TOP_N_MEET_MATCHES): number {
  return [...perMatchRp]
    .sort((a, b) => b - a)
    .slice(0, n)
    .reduce((a, b) => a + b, 0);
}

/**
 * Final league-tournament average RP:
 *   (best-10 meet RP sum + all tournament RP sum) / (10 + tournamentMatches)
 *
 * @param meetPerMatchRp  per-match RP from the meets (best 10 are selected)
 * @param tournamentPerMatchRp  per-match RP from the league tournament (all count)
 */
export function finalStandingAverageRp(
  meetPerMatchRp: number[],
  tournamentPerMatchRp: number[],
): { averageRp: number; divisor: number; bestMeetRp: number; tournamentRp: number } {
  const bestMeetRp = bestNRpSum(meetPerMatchRp, LEAGUE_TOP_N_MEET_MATCHES);
  const tournamentRp = tournamentPerMatchRp.reduce((a, b) => a + b, 0);
  // Divisor = 10 best meet matches + the number of tournament matches played.
  const divisor = LEAGUE_TOP_N_MEET_MATCHES + tournamentPerMatchRp.length || LEAGUE_FINAL_DIVISOR;
  return {
    averageRp: (bestMeetRp + tournamentRp) / divisor,
    divisor,
    bestMeetRp,
    tournamentRp,
  };
}

/**
 * The divisor the EMS is actually using. Prefer the API's `matchesCounted`
 * (10 during meets, 15 at the tournament); fall back to the phase default.
 */
export function effectiveDivisor(matchesCounted: number | undefined, phase: LeaguePhase): number {
  if (matchesCounted && matchesCounted > 0) return matchesCounted;
  return phase === "tournament" ? LEAGUE_FINAL_DIVISOR : LEAGUE_MEET_DIVISOR;
}
