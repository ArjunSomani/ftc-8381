/**
 * FTCScout API client (primary data source - no auth required).
 *
 * REST base: https://api.ftcscout.org/rest/v1
 * All responses are validated with Zod and failures degrade gracefully
 * (callers receive null / empty rather than a thrown error that 500s a page).
 *
 * Caching: every fetch sets next.revalidate per the data's volatility.
 */
import { z } from "zod";
import { SEASON } from "./constants";

const REST = "https://api.ftcscout.org/rest/v1";

export const REVALIDATE = {
  live: 60, // in-progress event data
  season: 3600, // season aggregates, team metadata
  static: 86400, // event lists, league membership
} as const;

/** Cache tag on every FTCScout fetch, so one revalidateTag refreshes them all. */
export const FTCSCOUT_TAG = "ftcscout";

async function getJson<T>(
  url: string,
  schema: z.ZodType<T>,
  revalidate: number,
): Promise<T | null> {
  try {
    const res = await fetch(url, {
      // Tagged so a single revalidateTag("ftcscout") call flushes every cached
      // FTCScout response at once (used by the on-demand /api/revalidate route,
      // e.g. right after a competition posts results).
      next: { revalidate, tags: [FTCSCOUT_TAG] },
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const parsed = schema.safeParse(data);
    if (!parsed.success) {
      console.error(`FTCScout schema mismatch for ${url}:`, parsed.error.issues.slice(0, 3));
      return null;
    }
    return parsed.data;
  } catch (e) {
    console.error(`FTCScout fetch failed for ${url}:`, e);
    return null;
  }
}

/* ---------------------------------------------------------------- Schemas */

export const TeamSchema = z
  .object({
    number: z.number(),
    name: z.string().nullable().optional(),
    schoolName: z.string().nullable().optional(),
    sponsors: z.array(z.string()).optional(),
    country: z.string().nullable().optional(),
    state: z.string().nullable().optional(),
    city: z.string().nullable().optional(),
    rookieYear: z.number().nullable().optional(),
    website: z.string().nullable().optional(),
    createdAt: z.string().optional(),
    updatedAt: z.string().optional(),
  })
  .passthrough();
export type Team = z.infer<typeof TeamSchema>;

const StatRank = z.object({ value: z.number(), rank: z.number() });
export const QuickStatsSchema = z
  .object({
    season: z.number(),
    number: z.number(),
    tot: StatRank,
    auto: StatRank,
    dc: StatRank,
    eg: StatRank,
    count: z.number(),
  })
  .passthrough();
export type QuickStats = z.infer<typeof QuickStatsSchema>;

/** The per-event stat breakdown object (shared by tot/avg/opr/min/max/dev). */
const BreakdownSchema = z
  .object({
    autoLeavePoints: z.number().optional(),
    autoParkPoints: z.number().optional(),
    autoHivePoints: z.number().optional(),
    dcHivePoints: z.number().optional(),
    dcFlowerPoints: z.number().optional(),
    dcGardenPoints: z.number().optional(),
    dcParkPoints: z.number().optional(),
    tips: z.number().optional(),
    swarmRp: z.number().optional(),
    pollinator1Rp: z.number().optional(),
    pollinator2Rp: z.number().optional(),
    autoPoints: z.number().optional(),
    dcPoints: z.number().optional(),
    totalPointsNp: z.number().optional(),
    totalPoints: z.number().optional(),
    penaltyPointsCommitted: z.number().optional(),
    penaltyPointsByOpp: z.number().optional(),
  })
  .passthrough();
export type Breakdown = z.infer<typeof BreakdownSchema>;

export const TeamEventStatsSchema = z
  .object({
    rank: z.number().nullable().optional(),
    rp: z.number().nullable().optional(),
    tb1: z.number().nullable().optional(),
    tb2: z.number().nullable().optional(),
    wins: z.number().optional(),
    losses: z.number().optional(),
    ties: z.number().optional(),
    dqs: z.number().optional(),
    qualMatchesPlayed: z.number().optional(),
    tot: BreakdownSchema.optional(),
    avg: BreakdownSchema.optional(),
    opr: BreakdownSchema.optional(),
    min: BreakdownSchema.optional(),
    max: BreakdownSchema.optional(),
    dev: BreakdownSchema.optional(),
  })
  .passthrough();

export const TeamEventSchema = z
  .object({
    season: z.number(),
    eventCode: z.string(),
    teamNumber: z.number(),
    stats: TeamEventStatsSchema.nullable().optional(),
  })
  .passthrough();
export type TeamEvent = z.infer<typeof TeamEventSchema>;

export const EventSchema = z
  .object({
    season: z.number(),
    code: z.string(),
    name: z.string(),
    type: z.string().nullable().optional(),
    regionCode: z.string().nullable().optional(),
    leagueCode: z.string().nullable().optional(),
    venue: z.string().nullable().optional(),
    city: z.string().nullable().optional(),
    state: z.string().nullable().optional(),
    country: z.string().nullable().optional(),
    start: z.string().nullable().optional(),
    end: z.string().nullable().optional(),
    timezone: z.string().nullable().optional(),
    liveStreamURL: z.string().nullable().optional(),
    published: z.boolean().optional(),
    started: z.boolean().optional(),
    ongoing: z.boolean().optional(),
    finished: z.boolean().optional(),
  })
  .passthrough();
export type FtcEvent = z.infer<typeof EventSchema>;

export const MatchScoreSchema = z
  .object({
    alliance: z.string(),
    autoLeavePoints: z.number().optional(),
    autoParkPoints: z.number().optional(),
    autoHiveTips: z.number().optional(),
    autoHivePoints: z.number().optional(),
    dcHiveTips: z.number().optional(),
    dcHivePoints: z.number().optional(),
    dcFlowerPoints: z.number().optional(),
    dcGardenPoints: z.number().optional(),
    dcParkPoints: z.number().optional(),
    tips: z.number().optional(),
    swarmRp: z.boolean().optional(),
    pollinator1Rp: z.boolean().optional(),
    pollinator2Rp: z.boolean().optional(),
    autoPoints: z.number().optional(),
    dcPoints: z.number().optional(),
    penaltyPointsCommitted: z.number().optional(),
    penaltyPointsByOpp: z.number().optional(),
    totalPointsNp: z.number().optional(),
    totalPoints: z.number().optional(),
  })
  .passthrough();
export type MatchScore = z.infer<typeof MatchScoreSchema>;

export const MatchTeamSchema = z
  .object({
    alliance: z.string(),
    station: z.string().optional(),
    teamNumber: z.number(),
    allianceRole: z.string().nullable().optional(),
    surrogate: z.boolean().optional(),
    noShow: z.boolean().optional(),
    dq: z.boolean().optional(),
    onField: z.boolean().optional(),
  })
  .passthrough();
export type MatchTeam = z.infer<typeof MatchTeamSchema>;

export const MatchSchema = z
  .object({
    eventCode: z.string(),
    id: z.number(),
    hasBeenPlayed: z.boolean().optional(),
    scheduledStartTime: z.string().nullable().optional(),
    actualStartTime: z.string().nullable().optional(),
    tournamentLevel: z.string().optional(),
    series: z.number().optional(),
    scores: z
      .object({ red: MatchScoreSchema, blue: MatchScoreSchema })
      .passthrough()
      .nullable()
      .optional(),
    teams: z.array(MatchTeamSchema),
  })
  .passthrough();
export type Match = z.infer<typeof MatchSchema>;

/* -------------------------------------------------------------- Fetchers */

export function getTeam(team: number) {
  return getJson(`${REST}/teams/${team}`, TeamSchema, REVALIDATE.season);
}

export function getQuickStats(team: number, season = SEASON) {
  return getJson(
    `${REST}/teams/${team}/quick-stats?season=${season}`,
    QuickStatsSchema,
    REVALIDATE.season,
  );
}

export function getTeamEvents(team: number, season = SEASON) {
  return getJson(
    `${REST}/teams/${team}/events/${season}`,
    z.array(TeamEventSchema),
    REVALIDATE.season,
  );
}

export function getEvent(eventCode: string, season = SEASON) {
  return getJson(`${REST}/events/${season}/${eventCode}`, EventSchema, REVALIDATE.static);
}

export function getEventMatches(eventCode: string, season = SEASON) {
  return getJson(
    `${REST}/events/${season}/${eventCode}/matches`,
    z.array(MatchSchema),
    REVALIDATE.live,
  );
}

export function getEventTeams(eventCode: string, season = SEASON) {
  return getJson(
    `${REST}/events/${season}/${eventCode}/teams`,
    z.array(TeamEventSchema),
    REVALIDATE.static,
  );
}

/* ------------------------------------------------------------ Derivations */

/** Sum a team's RP across its event participations (raw, un-normalized). */
export function totalRawRp(events: TeamEvent[]): number {
  return events.reduce((acc, e) => {
    const rp = e.stats?.rp;
    const played = e.stats?.qualMatchesPlayed ?? 0;
    return acc + (rp ?? 0) * played;
  }, 0);
}
