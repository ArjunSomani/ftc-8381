/**
 * Scouting data model (BIOBUZZ 2026-27).
 *
 * Two record kinds: MATCH scouting (one row per team per match, the volatile
 * performance data) and PIT scouting (one profile per team). Everything is
 * plain JSON so it round-trips through localStorage now and a Postgres/Supabase
 * table later without changing the shape.
 */

export type Alliance = "red" | "blue";

export const DRIVETRAINS = ["mecanum", "tank", "swerve", "other", "unknown"] as const;
export type Drivetrain = (typeof DRIVETRAINS)[number];

/**
 * Which event an entry was gathered at. Scouting goes stale fast: a team that
 * could not shoot at LM1 is often a different robot by LM3, so every entry is
 * stamped with the meet it came from and the views can be filtered down to one.
 */
export const MEETS = ["LM1", "LM2", "LM3", "LT", "Pre-Norcal", "Norcal"] as const;
export type Meet = (typeof MEETS)[number];
export const DEFAULT_MEET: Meet = "LM1";

/** Long labels for the meet codes, for anywhere a code alone is cryptic. */
export const MEET_LABELS: Record<Meet, string> = {
  LM1: "League Meet 1",
  LM2: "League Meet 2",
  LM3: "League Meet 3",
  LT: "League Tournament",
  "Pre-Norcal": "Pre-NorCal",
  Norcal: "NorCal Regional",
};

/** Which game element a robot primarily collects / scores. */
export const COLLECTS = ["pollen", "nectar", "both"] as const;
export type Collects = (typeof COLLECTS)[number];

/** One team's performance in one match, as seen by one scout. */
export interface MatchEntry {
  id: string;
  scout: string;
  /** Which event this was scouted at. */
  meet: Meet;
  team: number;
  /** Qualification match number. */
  match: number;
  alliance: Alliance;
  // Autonomous
  autoLeave: boolean;
  autoPark: boolean;
  autoTips: number; // HIVE tips during auto (0-3 typical)
  // Tele-op (counts the scout can realistically track)
  teleopTips: number;
  flowers: number; // elements placed into FLOWERS
  garden: number; // elements placed into the GARDEN
  teleopPark: boolean;
  // Qualitative
  defense: boolean; // played defense
  brokeDown: boolean; // disabled / died during the match
  driving: number; // 1-5 driver skill, 0 = not rated
  notes: string;
  ts: number; // created-at (ms)
}

/** A team's robot profile, gathered once from the pits. */
export interface PitEntry {
  id: string;
  scout: string;
  /** Which event this profile was gathered at. */
  meet: Meet;
  team: number;
  drivetrain: Drivetrain;
  // Core mechanisms (free text, from the pit interview). Required in the form.
  collects: Collects; // pollen / nectar / both
  intakeMech: string; // how they intake
  shootingMech: string; // how they shoot / score into the HIVE
  flowerMech: string; // flower extraction and placement mechanism
  // Additional capabilities
  canHiveTips: boolean;
  canFlowers: boolean;
  canGarden: boolean;
  autoDesc: string; // current auto(s)
  defenseCap: string; // defense capabilities
  meshNotes: string; // would they mesh well with our bot?
  reliability: number; // 1-5, 0 = not rated
  notes: string; // additional notes
  ts: number;
}

/** Everything the scouting store holds. */
export interface ScoutingData {
  matches: MatchEntry[];
  pits: PitEntry[];
  /** Team numbers in alliance-selection pick order. */
  picklist: number[];
}

export const EMPTY_DATA: ScoutingData = { matches: [], pits: [], picklist: [] };

/** A league team shown in the picker (number + optional name). */
export interface ScoutTeam {
  team: number;
  name?: string | null;
}
