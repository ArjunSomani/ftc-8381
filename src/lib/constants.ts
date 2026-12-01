/**
 * Ground-truth identifiers and configuration for FTC team 8381,
 * NorCal Peninsula League, BIOBUZZ 2026-27 season.
 *
 * Season-parameter traps worth repeating (see README):
 *   - FTCScout season:   2026
 *   - FIRST v2.0 season: 2026  (kickoff year)
 *   - FIRST v3 cmpYear:  2027  (championship year, off-by-one on purpose)
 */

export const TEAM_NUMBER = 8381;

/** FTCScout + FIRST v2.0 season parameter (kickoff year). */
export const SEASON = 2026;
/** FIRST v3 championship year (cmpYear). Off-by-one from v2.0 on purpose. */
export const CMP_YEAR = 2027;

/** Human-facing season label. */
export const SEASON_LABEL = "BIOBUZZ 2026–27";
export const SEASON_PRESENTER = "BIOBUZZ presented by RTX";

/**
 * Region / league identifiers.
 * 8381's FIRST homeRegion resolves to USCANO (NorCal), league code "PN".
 * These are confirmed via the API at build/runtime but kept here as the
 * cache-fallback / display defaults. See resolveLeague() in first.ts.
 */
export const FIRST_REGION_CODE = "USCANO";
export const FIRST_LEAGUE_CODE = "PN";
export const LEAGUE_NAME = "NorCal Peninsula League";
/** The umbrella region shown to users (NorCal). */
export const REGION_NAME = "NorCal";
/** FTCScout stores a coarser region code. */
export const FTCSCOUT_REGION = "CA";

/** Known event codes for the season. */
export const EVENT_CODES = {
  meet1: "USCANOPNM1",
  norcalChampionship: "USCANOCMP",
} as const;

export const LOCATION = "San Mateo, CA, USA";
export const ROOKIE_YEAR = 2014;

/** FIRST Championship 2027. */
export const CHAMPIONSHIP = {
  city: "Houston, TX",
  dates: "April 28 – May 1, 2027",
};

/**
 * League-play ranking normalization. This is THE thing most FTC sites get wrong.
 *
 * MEET PHASE: ranking RP is averaged over a CONSTANT 10 matches, regardless of
 * how many have actually been played (unplayed count as zero). A team 5 matches
 * in with 22 RP shows as 2.20, not 4.40.
 *
 * LEAGUE TOURNAMENT (final standings): each team's ranking combines their
 * BEST 10 meet matches with ALL of their league-tournament matches. Our LT has
 * 5 tournament matches, so the final standings are averaged over 15 matches
 * (10 best meet matches + 5 tournament matches) - i.e. 10/15 come from the
 * meets and 5/15 from the tournament. The divisor flips from 10 to 15 once the
 * tournament is played; it does NOT stay at 10.
 */
export const LEAGUE_MEET_DIVISOR = 10;

/** Best-N meet matches that carry forward into the league-tournament ranking. */
export const LEAGUE_TOP_N_MEET_MATCHES = 10;

/** Matches played at our league tournament (combined with the best-10 meets). */
export const LEAGUE_TOURNAMENT_MATCHES = 5;

/** Final league-tournament divisor: best-10 meet matches + tournament matches. */
export const LEAGUE_FINAL_DIVISOR = LEAGUE_TOP_N_MEET_MATCHES + LEAGUE_TOURNAMENT_MATCHES; // 15

/** @deprecated use LEAGUE_MEET_DIVISOR - kept for clarity during the meet phase. */
export const LEAGUE_MATCH_DIVISOR = LEAGUE_MEET_DIVISOR;
