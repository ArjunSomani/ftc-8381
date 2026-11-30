/**
 * Match prediction model (§5 of the spec). Honest about its limits.
 *
 * Predicted alliance score = sum of the two teams' component OPRs (auto + teleop
 * + endgame), which models e.g. two strong-auto teams correctly. Win probability
 * comes from a logistic on the score differential whose scale is calibrated from
 * actual BIOBUZZ match results (the stdev of alliance score margins), not an
 * assumed constant.
 *
 * We also model the RP outcomes (SWARM / POLLINATOR 1 / POLLINATOR 2), which are
 * the actionable levers for ranking.
 */
import type { Match } from "./ftcscout";
import type { Alliance } from "./matches";
import type { RpThresholds } from "./scoring";

export interface TeamComponentOpr {
  auto: number;
  teleop: number;
  endgame: number; // dcParkPoints OPR (park) as endgame proxy
  total: number;
  /** Mean LEAVE+PARK points this team contributes (for SWARM modelling). */
  swarmContribution?: number;
  /** Mean TIPS this team contributes (for POLLINATOR modelling). */
  tipsContribution?: number;
}

export type OprLookup = Map<number, TeamComponentOpr>;

const DEFAULT_SCALE = 25; // fallback logistic scale if we can't calibrate

/**
 * Calibrate the logistic scale from completed matches: use the standard
 * deviation of (winner - loser) margins. A larger spread => softer probabilities.
 */
export function calibrateScale(matches: Match[]): number {
  const margins: number[] = [];
  for (const m of matches) {
    if (!m.hasBeenPlayed || !m.scores) continue;
    const r = m.scores.red.totalPoints ?? 0;
    const b = m.scores.blue.totalPoints ?? 0;
    margins.push(Math.abs(r - b));
  }
  if (margins.length < 3) return DEFAULT_SCALE;
  const mean = margins.reduce((a, c) => a + c, 0) / margins.length;
  const variance = margins.reduce((a, c) => a + (c - mean) ** 2, 0) / margins.length;
  const sd = Math.sqrt(variance);
  // Scale the logistic so that a 1-sigma margin maps to ~73% win prob.
  return Math.max(10, sd || DEFAULT_SCALE);
}

export function predictedScore(teams: number[], opr: OprLookup): number {
  return teams.reduce((acc, t) => acc + (opr.get(t)?.total ?? 0), 0);
}

export function logisticWinProb(diff: number, scale: number): number {
  return 1 / (1 + Math.exp(-diff / scale));
}

export interface AlliancePrediction {
  score: number;
  swarmProb: number;
  pollinator1Prob: number;
  pollinator2Prob: number;
}

export interface MatchPrediction {
  red: AlliancePrediction;
  blue: AlliancePrediction;
  redWinProb: number;
}

/** Logistic approximation to a Normal CDF for threshold probabilities. */
function thresholdProb(mean: number, threshold: number, spread: number): number {
  // P(X >= threshold) for X ~ Normal(mean, spread), via logistic approx.
  const z = (mean - threshold) / (spread * 0.5513);
  return 1 / (1 + Math.exp(-z * 1.702));
}

export function predictAlliance(
  teams: number[],
  opr: OprLookup,
  thresholds: RpThresholds,
): AlliancePrediction {
  const score = predictedScore(teams, opr);
  const swarmMean = teams.reduce((a, t) => a + (opr.get(t)?.swarmContribution ?? 0), 0);
  const tipsMean = teams.reduce((a, t) => a + (opr.get(t)?.tipsContribution ?? 0), 0);
  // Spread assumptions scaled to the game's typical variance.
  const swarmProb = thresholds.swarm != null ? thresholdProb(swarmMean, thresholds.swarm, 4) : 0;
  const pollinator1Prob =
    thresholds.pollinator1 != null ? thresholdProb(tipsMean, thresholds.pollinator1, 1.2) : 0;
  const pollinator2Prob =
    thresholds.pollinator2 != null ? thresholdProb(tipsMean, thresholds.pollinator2, 1.2) : 0;
  return { score, swarmProb, pollinator1Prob, pollinator2Prob };
}

export function predictMatch(
  redTeams: number[],
  blueTeams: number[],
  opr: OprLookup,
  scale: number,
  thresholds: RpThresholds,
): MatchPrediction {
  const red = predictAlliance(redTeams, opr, thresholds);
  const blue = predictAlliance(blueTeams, opr, thresholds);
  const redWinProb = logisticWinProb(red.score - blue.score, scale);
  return { red, blue, redWinProb };
}

export interface BacktestResult {
  n: number;
  correct: number;
  accuracy: number;
  /** Brier score (lower is better; 0.25 = coin flip). */
  brier: number;
  /** Mean absolute error of predicted alliance score. */
  scoreMae: number;
}

/** Backtest the model on already-played matches. */
export function backtest(
  matches: Match[],
  opr: OprLookup,
  scale: number,
): BacktestResult {
  let n = 0;
  let correct = 0;
  let brierSum = 0;
  let errSum = 0;
  let errCount = 0;
  for (const m of matches) {
    if (!m.hasBeenPlayed || !m.scores) continue;
    const redTeams = m.teams.filter((t) => t.alliance === "Red").map((t) => t.teamNumber);
    const blueTeams = m.teams.filter((t) => t.alliance === "Blue").map((t) => t.teamNumber);
    const predRed = predictedScore(redTeams, opr);
    const predBlue = predictedScore(blueTeams, opr);
    const p = logisticWinProb(predRed - predBlue, scale);
    const actualRed = m.scores.red.totalPoints ?? 0;
    const actualBlue = m.scores.blue.totalPoints ?? 0;
    if (actualRed === actualBlue) continue; // skip ties for accuracy
    const redWon = actualRed > actualBlue ? 1 : 0;
    n++;
    if ((p >= 0.5 ? 1 : 0) === redWon) correct++;
    brierSum += (p - redWon) ** 2;
    errSum += Math.abs(predRed - actualRed) + Math.abs(predBlue - actualBlue);
    errCount += 2;
  }
  return {
    n,
    correct,
    accuracy: n ? correct / n : 0,
    brier: n ? brierSum / n : 0,
    scoreMae: errCount ? errSum / errCount : 0,
  };
}
