/**
 * Server-side data loaders. Pages import from here so fetching, caching, and
 * cross-source joins live in one place. React cache() dedupes within a request.
 */
import { cache } from "react";
import {
  getTeam,
  getQuickStats,
  getTeamEvents,
  getEvent,
  getEventMatches,
  getEventTeams,
  type Match,
  type TeamEvent,
  type FtcEvent,
} from "./ftcscout";
import {
  TEAM_NUMBER,
  FIRST_LEAGUE_CODE,
  FIRST_REGION_CODE,
  EVENT_CODES,
} from "./constants";
import {
  computeOpr,
  type OprResult,
} from "./opr";
import {
  toObservations,
  toObservationsNp,
  observationsFrom,
  teamMatches,
  type TeamMatchView,
} from "./matches";
import { getLeagueMembers } from "./first";
import type { OprLookup, TeamComponentOpr } from "./predict";

export const getOurTeam = cache(() => getTeam(TEAM_NUMBER));
export const getOurQuickStats = cache(() => getQuickStats(TEAM_NUMBER));
export const getOurEvents = cache(() => getTeamEvents(TEAM_NUMBER));

/** Event codes the team is participating in this season. */
export const getOurEventCodes = cache(async (): Promise<string[]> => {
  const events = await getOurEvents();
  return (events ?? []).map((e) => e.eventCode);
});

/** All matches across every event the team attends, flattened. */
export const getAllTeamMatches = cache(async (): Promise<Match[]> => {
  const codes = await getOurEventCodes();
  const lists = await Promise.all(codes.map((c) => getEventMatches(c)));
  return lists.flatMap((l) => l ?? []);
});

/** Team-centric match views, newest first. */
export const getOurMatchViews = cache(async (): Promise<TeamMatchView[]> => {
  const matches = await getAllTeamMatches();
  const views = teamMatches(matches, TEAM_NUMBER);
  return views.sort((a, b) => {
    const ta = a.scheduledStartTime ? Date.parse(a.scheduledStartTime) : 0;
    const tb = b.scheduledStartTime ? Date.parse(b.scheduledStartTime) : 0;
    return tb - ta;
  });
});

export interface OprScope {
  all: OprResult;
  np: OprResult;
}

/**
 * Compute our own OPR scoped to a set of matches (plus NP-OPR). The caller
 * decides the scope (all events, league-only, last-N) by passing filtered
 * matches.
 */
export function oprForMatches(matches: Match[]): OprScope {
  return {
    all: computeOpr(toObservations(matches)),
    np: computeOpr(toObservationsNp(matches)),
  };
}

/**
 * Build a per-team component-OPR lookup (auto/teleop/endgame/total) plus mean
 * SWARM and TIPS contributions, for the prediction model. Computed from the
 * union of all matches at the team's events so partners/opponents are covered.
 */
export const getComponentOprLookup = cache(async (): Promise<OprLookup> => {
  const codes = await getOurEventCodes();
  const lists = await Promise.all(codes.map((c) => getEventMatches(c)));
  const matches = lists.flatMap((l) => l ?? []);

  const build = (pick: (s: any) => number) =>
    computeOpr(
      matches.flatMap((m) => {
        if (!m.hasBeenPlayed || !m.scores) return [];
        const out = [];
        for (const alliance of ["Red", "Blue"] as const) {
          const rows = m.teams.filter((t) => t.alliance === alliance);
          if (rows.some((r) => r.surrogate || r.dq)) continue;
          const teams = rows.filter((r) => !r.noShow).map((r) => r.teamNumber);
          if (!teams.length) continue;
          const score = alliance === "Red" ? m.scores.red : m.scores.blue;
          const opp = alliance === "Red" ? m.scores.blue : m.scores.red;
          out.push({ teams, score: pick(score), opponentScore: pick(opp) });
        }
        return out;
      }),
    ).opr;

  const auto = build((s) => s.autoPoints ?? 0);
  const teleop = build((s) => s.dcPoints ?? 0);
  const endgame = build((s) => s.dcParkPoints ?? 0);
  const total = build((s) => s.totalPoints ?? 0);
  const swarm = build((s) => (s.autoLeavePoints ?? 0) + (s.autoParkPoints ?? 0) + (s.dcParkPoints ?? 0));
  const tips = build((s) => s.tips ?? 0);

  const lookup: OprLookup = new Map();
  const allTeams = new Set<number>([
    ...auto.keys(),
    ...teleop.keys(),
    ...total.keys(),
  ]);
  for (const t of allTeams) {
    const entry: TeamComponentOpr = {
      auto: auto.get(t) ?? 0,
      teleop: teleop.get(t) ?? 0,
      endgame: endgame.get(t) ?? 0,
      total: total.get(t) ?? 0,
      swarmContribution: swarm.get(t) ?? 0,
      tipsContribution: tips.get(t) ?? 0,
    };
    lookup.set(t, entry);
  }
  return lookup;
});

export const getEventMeta = cache((code: string) => getEvent(code));
export const getEventMatchList = cache((code: string) => getEventMatches(code));
export const getEventTeamList = cache((code: string) => getEventTeams(code));

/* ----------------------------------------------------- League-wide analytics */

/**
 * The Peninsula League's meet event codes this season. Team 8381 is a full
 * league member, so its league-tagged events ARE the league's meet events —
 * this avoids fetching all 15 members' schedules. Falls back to Meet 1.
 */
export const getLeagueEventCodes = cache(async (): Promise<string[]> => {
  const events = await getOurEvents();
  const metas = await Promise.all((events ?? []).map((e) => getEvent(e.eventCode)));
  const codes = (events ?? [])
    .filter(
      (_, i) =>
        metas[i]?.leagueCode === FIRST_LEAGUE_CODE &&
        metas[i]?.regionCode === FIRST_REGION_CODE,
    )
    .map((e) => e.eventCode);
  return codes.length ? codes : [EVENT_CODES.meet1];
});

/** All matches across every Peninsula League meet, flattened. */
export const getLeagueMatches = cache(async (): Promise<Match[]> => {
  const codes = await getLeagueEventCodes();
  const lists = await Promise.all(codes.map((c) => getEventMatches(c)));
  return lists.flatMap((l) => l ?? []);
});

export interface LeagueTeamStat {
  team: number;
  /** Total OPR (least-squares over league matches). */
  opr: number;
  /** OPR excluding fouls. */
  npOpr: number;
  auto: number;
  teleop: number;
  endgame: number;
  /**
   * Penalty OPR (committed): a team's least-squares contribution to the penalty
   * points its alliance commits. Penalties are sparse, so this is low-confidence.
   */
  penaltyCommitted: number;
  /** Penalty points a team's alliance tends to be GIVEN by opponents' fouls. */
  penaltyDrawn: number;
  wins: number;
  losses: number;
  ties: number;
  played: number;
}

/**
 * Compute OPR components (including penalty OPR) for every team that appears in
 * the league meets, plus win/loss records. One least-squares solve per quantity
 * over the same participation matrix.
 */
export const getLeagueTeamStats = cache(async (): Promise<Map<number, LeagueTeamStat>> => {
  const [matches, members] = await Promise.all([getLeagueMatches(), getLeagueMembers()]);

  const total = computeOpr(toObservations(matches)).opr;
  const np = computeOpr(toObservationsNp(matches)).opr;
  const auto = computeOpr(observationsFrom(matches, (s) => s.autoPoints ?? 0)).opr;
  const teleop = computeOpr(observationsFrom(matches, (s) => s.dcPoints ?? 0)).opr;
  const endgame = computeOpr(observationsFrom(matches, (s) => s.dcParkPoints ?? 0)).opr;
  const penCommitted = computeOpr(
    observationsFrom(matches, (s) => s.penaltyPointsCommitted ?? 0),
  ).opr;
  const penDrawn = computeOpr(observationsFrom(matches, (s) => s.penaltyPointsByOpp ?? 0)).opr;

  // Build the team set: everyone in the solve plus every league member.
  const teams = new Set<number>(total.keys());
  if (members.ok) for (const m of members.data.members) teams.add(m);

  const stats = new Map<number, LeagueTeamStat>();
  for (const team of teams) {
    const views = teamMatches(matches, team).filter((v) => v.played && !v.surrogate && !v.dq);
    const wins = views.filter((v) => v.result === "win").length;
    const losses = views.filter((v) => v.result === "loss").length;
    const ties = views.filter((v) => v.result === "tie").length;
    stats.set(team, {
      team,
      opr: total.get(team) ?? 0,
      npOpr: np.get(team) ?? 0,
      auto: auto.get(team) ?? 0,
      teleop: teleop.get(team) ?? 0,
      endgame: endgame.get(team) ?? 0,
      penaltyCommitted: penCommitted.get(team) ?? 0,
      penaltyDrawn: penDrawn.get(team) ?? 0,
      wins,
      losses,
      ties,
      played: views.length,
    });
  }
  return stats;
});

export type { Match, TeamEvent, FtcEvent };
