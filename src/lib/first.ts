/**
 * Official FIRST Tech Challenge API client (source of truth).
 *
 * v2.0 base: https://ftc-api.firstinspires.org/v2.0/{season}/...   season = 2026
 * Auth: HTTP Basic (username + token), SERVER-SIDE ONLY. The token must never
 * reach the client; this module is imported only by server components / route
 * handlers.
 *
 * The site must work with NO FIRST credentials (FTCScout-only). Every function
 * here returns a discriminated result so callers can render a clear
 * "requires FIRST API key" state instead of crashing.
 */
import { z } from "zod";
import { SEASON, FIRST_REGION_CODE, FIRST_LEAGUE_CODE } from "./constants";
import { REVALIDATE } from "./ftcscout";

const V2 = "https://ftc-api.firstinspires.org/v2.0";

export type FirstResult<T> =
  | { ok: true; data: T }
  | { ok: false; reason: "no-credentials" | "error" | "not-found"; message?: string };

export function hasFirstCredentials(): boolean {
  return Boolean(process.env.FIRST_API_USERNAME && process.env.FIRST_API_TOKEN);
}

function authHeader(): string {
  const user = process.env.FIRST_API_USERNAME ?? "";
  const token = process.env.FIRST_API_TOKEN ?? "";
  return "Basic " + Buffer.from(`${user}:${token}`).toString("base64");
}

async function firstGet<T>(
  path: string,
  schema: z.ZodType<T>,
  revalidate: number,
): Promise<FirstResult<T>> {
  if (!hasFirstCredentials()) return { ok: false, reason: "no-credentials" };
  const url = `${V2}/${SEASON}/${path}`;
  try {
    const res = await fetch(url, {
      next: { revalidate },
      headers: { Authorization: authHeader(), Accept: "application/json" },
    });
    if (res.status === 404) return { ok: false, reason: "not-found" };
    if (!res.ok) return { ok: false, reason: "error", message: `HTTP ${res.status}` };
    const json = await res.json();
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      console.error(`FIRST schema mismatch for ${url}:`, parsed.error.issues.slice(0, 3));
      return { ok: false, reason: "error", message: "schema" };
    }
    return { ok: true, data: parsed.data };
  } catch (e) {
    console.error(`FIRST fetch failed for ${url}:`, e);
    return { ok: false, reason: "error", message: String(e) };
  }
}

/* ---------------------------------------------------------------- Schemas */

export const LeagueRankingSchema = z
  .object({
    rank: z.number(),
    teamNumber: z.number(),
    displayTeamNumber: z.string().optional(),
    teamName: z.string().nullable().optional(),
    sortOrder1: z.number(), // average RP (÷ matchesCounted)
    sortOrder2: z.number(), // avg match points excl. fouls
    sortOrder3: z.number(),
    sortOrder4: z.number(),
    sortOrder5: z.number(),
    sortOrder6: z.number(),
    wins: z.number(),
    losses: z.number(),
    ties: z.number(),
    dq: z.number().optional(),
    matchesPlayed: z.number(),
    matchesCounted: z.number(),
  })
  .passthrough();
export type LeagueRanking = z.infer<typeof LeagueRankingSchema>;

export const LeagueRankingsSchema = z.object({ rankings: z.array(LeagueRankingSchema) });

export const LeagueMembersSchema = z.object({ members: z.array(z.number()) });

export const LeagueSchema = z
  .object({
    regionCode: z.string(),
    code: z.string(),
    name: z.string().nullable().optional(),
    parentLeagueCode: z.string().nullable().optional(),
    parentLeagueName: z.string().nullable().optional(),
    location: z.string().nullable().optional(),
  })
  .passthrough();
export const LeaguesSchema = z.object({ leagues: z.array(LeagueSchema) });
export type League = z.infer<typeof LeagueSchema>;

export const EventRankingSchema = z
  .object({
    rank: z.number(),
    teamNumber: z.number(),
    sortOrder1: z.number().optional(),
    sortOrder2: z.number().optional(),
    wins: z.number().optional(),
    losses: z.number().optional(),
    ties: z.number().optional(),
    matchesPlayed: z.number().optional(),
    qualAverage: z.number().optional(),
  })
  .passthrough();
export const EventRankingsSchema = z.object({ rankings: z.array(EventRankingSchema).nullable() });
export type EventRanking = z.infer<typeof EventRankingSchema>;

export const AwardSchema = z
  .object({
    awardId: z.number().optional(),
    teamNumber: z.number().nullable().optional(),
    name: z.string().optional(),
    series: z.number().optional(),
    person: z.string().nullable().optional(),
    fullName: z.string().optional(),
  })
  .passthrough();
export const AwardsSchema = z.object({ awards: z.array(AwardSchema).nullable() });
export type Award = z.infer<typeof AwardSchema>;

export const AllianceSelectionSchema = z
  .object({
    number: z.number().optional(),
    captain: z.number().nullable().optional(),
    round1: z.number().nullable().optional(),
    round2: z.number().nullable().optional(),
    name: z.string().nullable().optional(),
  })
  .passthrough();
export const AlliancesSchema = z.object({ alliances: z.array(AllianceSelectionSchema).nullable() });

export const FirstEventSchema = z
  .object({
    code: z.string(),
    name: z.string().optional(),
    type: z.union([z.string(), z.number()]).optional(),
    dateStart: z.string().nullable().optional(),
    dateEnd: z.string().nullable().optional(),
    regionCode: z.string().nullable().optional(),
    leagueCode: z.string().nullable().optional(),
    venue: z.string().nullable().optional(),
    city: z.string().nullable().optional(),
    stateprov: z.string().nullable().optional(),
  })
  .passthrough();
export const FirstEventsSchema = z.object({
  events: z.array(FirstEventSchema).nullable(),
  eventCount: z.number().optional(),
});

/* -------------------------------------------------------------- Fetchers */

export function getLeagueRankings(region = FIRST_REGION_CODE, league = FIRST_LEAGUE_CODE) {
  return firstGet(`leagues/rankings/${region}/${league}`, LeagueRankingsSchema, REVALIDATE.live);
}

export function getLeagueMembers(region = FIRST_REGION_CODE, league = FIRST_LEAGUE_CODE) {
  return firstGet(`leagues/members/${region}/${league}`, LeagueMembersSchema, REVALIDATE.static);
}

export function getLeagues(region = FIRST_REGION_CODE) {
  return firstGet(`leagues?regionCode=${region}`, LeaguesSchema, REVALIDATE.static);
}

export function getEventRankings(eventCode: string) {
  return firstGet(`rankings/${eventCode}`, EventRankingsSchema, REVALIDATE.live);
}

export function getEventAwards(eventCode: string) {
  return firstGet(`awards/${eventCode}`, AwardsSchema, REVALIDATE.season);
}

export function getEventAlliances(eventCode: string) {
  return firstGet(`alliances/${eventCode}`, AlliancesSchema, REVALIDATE.live);
}

export function getTeamEventsFirst(team: number) {
  return firstGet(`events?teamNumber=${team}`, FirstEventsSchema, REVALIDATE.static);
}

/**
 * Resolve the league that contains a team, without hardcoding a guess.
 * Returns the matching League (with parentLeagueCode) or null.
 */
export async function resolveLeagueForTeam(
  team: number,
  region = FIRST_REGION_CODE,
): Promise<FirstResult<{ league: League; isChild: boolean }>> {
  const leagues = await getLeagues(region);
  if (!leagues.ok) return leagues;
  for (const league of leagues.data.leagues) {
    const members = await getLeagueMembers(region, league.code);
    if (members.ok && members.data.members.includes(team)) {
      return {
        ok: true,
        data: { league, isChild: Boolean(league.parentLeagueCode) },
      };
    }
  }
  return { ok: false, reason: "not-found" };
}
