/**
 * BIOBUZZ (2026-27) scoring model — ground truth from Appendix A of the spec,
 * sourced from the BIOBUZZ Competition Manual (v1 / TU11).
 *
 * All point values and RP thresholds live here so the /scoring reference table
 * and the interactive calculator share one source of truth.
 */

export type EventTier = "championship" | "regional" | "other";

/** RP thresholds (Table 10-3). Championship values are TBA. */
export interface RpThresholds {
  /** Combined LEAVE + PARK points needed for SWARM RP. */
  swarm: number | null;
  /** TIPS needed for POLLINATOR 1 RP. */
  pollinator1: number | null;
  /** TIPS needed for POLLINATOR 2 RP. */
  pollinator2: number | null;
}

export const RP_THRESHOLDS: Record<EventTier, RpThresholds> = {
  championship: { swarm: null, pollinator1: null, pollinator2: null }, // TBA in Team Updates
  regional: { swarm: 16, pollinator1: 4, pollinator2: 7 },
  other: { swarm: 16, pollinator1: 4, pollinator2: 7 },
};

export const DEFAULT_THRESHOLDS = RP_THRESHOLDS.regional;

/** Point values (Table 10-2). */
export const POINTS = {
  autoLeave: 3, // robot no longer touching field wall by end of AUTO
  autoPark: 5, // robot at least partially in LOADING ZONE
  teleopPark: 5,
  hiveTip: 20, // AUTO or TELEOP, per TIP
  cellElement: 2, // POLLEN/NECTAR remaining in CELL (teleop assessment)
  bottomNectarBonus: 5, // per FLOWER, lowest NECTAR in scoring volume
  flowerElement: 2, // per element in an OWNED flower (incl. opponent's)
  gardenElement: 1, // per element in GARDEN
  winRp: 3,
  tieRp: 1,
  minorFoul: 5, // credited to OPPONENT
  majorFoul: 20, // credited to OPPONENT
} as const;

/**
 * Scoring reference rows for the /scoring table.
 */
export interface ScoringRow {
  achievement: string;
  auto: string;
  teleop: string;
  rp: string;
  note?: string;
}

export const SCORING_TABLE: ScoringRow[] = [
  {
    achievement: "LEAVE",
    auto: "3",
    teleop: "—",
    rp: "—",
    note: "Robot no longer touching the field wall by the end of AUTO.",
  },
  {
    achievement: "PARK",
    auto: "5",
    teleop: "5",
    rp: "—",
    note: "Robot at least partially in the LOADING ZONE. Same robot can earn both AUTO and TELEOP PARK.",
  },
  {
    achievement: "HIVE TIP",
    auto: "20",
    teleop: "20",
    rp: "—",
    note: "HIVE pivots to its other stable state. A TIP completed before TELEOP starts is assessed as AUTO. Each TIP unlocks +1 NECTAR.",
  },
  {
    achievement: "POLLEN / NECTAR in CELL",
    auto: "—",
    teleop: "2 each",
    rp: "—",
    note: "Elements left in the upward-facing CELL at match end.",
  },
  {
    achievement: "Bottom NECTAR Bonus (per FLOWER)",
    auto: "—",
    teleop: "5",
    rp: "—",
    note: "Alliance with the LOWEST NECTAR in the scoring volume.",
  },
  {
    achievement: "POLLEN / NECTAR in owned FLOWER",
    auto: "—",
    teleop: "2 each",
    rp: "—",
    note: "Alliance with the HIGHEST NECTAR OWNS the flower and scores every element in the volume — including the opponent's. NECTAR into flowers only in the last 60s.",
  },
  {
    achievement: "POLLEN / NECTAR in GARDEN",
    auto: "—",
    teleop: "1 each",
    rp: "—",
  },
  {
    achievement: "SWARM",
    auto: "—",
    teleop: "—",
    rp: "+1",
    note: "Combined LEAVE + PARK points ≥ threshold (16 at Regional / other events).",
  },
  {
    achievement: "POLLINATOR 1",
    auto: "—",
    teleop: "—",
    rp: "+1",
    note: "TIPS ≥ threshold (4 at Regional / other events).",
  },
  {
    achievement: "POLLINATOR 2",
    auto: "—",
    teleop: "—",
    rp: "+1",
    note: "TIPS ≥ threshold (7 at Regional / other events).",
  },
  {
    achievement: "WIN",
    auto: "—",
    teleop: "—",
    rp: "+3",
    note: "More match points than the opponent. No threshold.",
  },
  {
    achievement: "TIE",
    auto: "—",
    teleop: "—",
    rp: "+1",
    note: "Equal match points.",
  },
];

/** Inputs for the interactive match calculator — one alliance. */
export interface AllianceScoringInput {
  autoLeaveCount: number; // 0-2 robots
  autoParkCount: number; // 0-2 robots
  autoTips: number;
  teleopParkCount: number; // 0-2 robots
  teleopTips: number;
  cellElements: number;
  flowerElements: number; // elements in owned flowers
  bottomNectarFlowers: number; // flowers where this alliance has the bonus (0-4)
  gardenElements: number;
  minorFoulsCommitted: number; // credited to the OPPONENT
  majorFoulsCommitted: number;
}

export interface AllianceScoreResult {
  autoPoints: number;
  teleopPoints: number;
  /** Points scored by own actions, excluding foul credit from the opponent. */
  ownPoints: number;
  /** Foul points credited by the OTHER alliance's fouls. */
  foulCredit: number;
  /** Final posted total = ownPoints + foulCredit. */
  totalPoints: number;
  /** SWARM qualifying value (combined LEAVE + PARK points). */
  swarmValue: number;
  /** Total TIPS (auto + teleop). */
  totalTips: number;
}

export function scoreAlliance(a: AllianceScoringInput): Omit<AllianceScoreResult, "foulCredit" | "totalPoints"> {
  const autoLeave = a.autoLeaveCount * POINTS.autoLeave;
  const autoPark = a.autoParkCount * POINTS.autoPark;
  const autoTipPts = a.autoTips * POINTS.hiveTip;
  const autoPoints = autoLeave + autoPark + autoTipPts;

  const teleopPark = a.teleopParkCount * POINTS.teleopPark;
  const teleopTipPts = a.teleopTips * POINTS.hiveTip;
  const cell = a.cellElements * POINTS.cellElement;
  const flower = a.flowerElements * POINTS.flowerElement;
  const bottom = a.bottomNectarFlowers * POINTS.bottomNectarBonus;
  const garden = a.gardenElements * POINTS.gardenElement;
  const teleopPoints = teleopPark + teleopTipPts + cell + flower + bottom + garden;

  const ownPoints = autoPoints + teleopPoints;
  const swarmValue = autoLeave + autoPark + teleopPark;
  const totalTips = a.autoTips + a.teleopTips;

  return { autoPoints, teleopPoints, ownPoints, swarmValue, totalTips };
}

export interface MatchCalcResult {
  red: AllianceScoreResult;
  blue: AllianceScoreResult;
  redRp: RpBreakdown;
  blueRp: RpBreakdown;
  outcome: "red" | "blue" | "tie";
}

export interface RpBreakdown {
  swarm: boolean;
  pollinator1: boolean;
  pollinator2: boolean;
  win: boolean;
  tie: boolean;
  /** Ranking points from win/tie (3/1/0). */
  resultRp: number;
  /** Bonus RP from SWARM + POLLINATOR achievements. */
  bonusRp: number;
  total: number;
}

export function rpForAlliance(
  score: Pick<AllianceScoreResult, "swarmValue" | "totalTips" | "totalPoints">,
  oppTotal: number,
  thresholds: RpThresholds,
): RpBreakdown {
  const swarm = thresholds.swarm != null && score.swarmValue >= thresholds.swarm;
  const pollinator1 = thresholds.pollinator1 != null && score.totalTips >= thresholds.pollinator1;
  const pollinator2 = thresholds.pollinator2 != null && score.totalTips >= thresholds.pollinator2;
  const win = score.totalPoints > oppTotal;
  const tie = score.totalPoints === oppTotal;
  const resultRp = win ? POINTS.winRp : tie ? POINTS.tieRp : 0;
  const bonusRp = (swarm ? 1 : 0) + (pollinator1 ? 1 : 0) + (pollinator2 ? 1 : 0);
  return { swarm, pollinator1, pollinator2, win, tie, resultRp, bonusRp, total: resultRp + bonusRp };
}

export function calculateMatch(
  redIn: AllianceScoringInput,
  blueIn: AllianceScoringInput,
  thresholds: RpThresholds = DEFAULT_THRESHOLDS,
): MatchCalcResult {
  const redCore = scoreAlliance(redIn);
  const blueCore = scoreAlliance(blueIn);

  // Fouls are credited to the OPPONENT, not deducted from the offender.
  const redFoulCredit =
    blueIn.minorFoulsCommitted * POINTS.minorFoul + blueIn.majorFoulsCommitted * POINTS.majorFoul;
  const blueFoulCredit =
    redIn.minorFoulsCommitted * POINTS.minorFoul + redIn.majorFoulsCommitted * POINTS.majorFoul;

  const red: AllianceScoreResult = {
    ...redCore,
    foulCredit: redFoulCredit,
    totalPoints: redCore.ownPoints + redFoulCredit,
  };
  const blue: AllianceScoreResult = {
    ...blueCore,
    foulCredit: blueFoulCredit,
    totalPoints: blueCore.ownPoints + blueFoulCredit,
  };

  const redRp = rpForAlliance(red, blue.totalPoints, thresholds);
  const blueRp = rpForAlliance(blue, red.totalPoints, thresholds);

  const outcome: "red" | "blue" | "tie" =
    red.totalPoints > blue.totalPoints ? "red" : blue.totalPoints > red.totalPoints ? "blue" : "tie";

  return { red, blue, redRp, blueRp, outcome };
}
