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
import { TEAM_NUMBER } from "./constants";
import {
  computeOpr,
  type OprResult,
} from "./opr";
import {
  toObservations,
  toObservationsNp,
  teamMatches,
  type TeamMatchView,
} from "./matches";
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

export type { Match, TeamEvent, FtcEvent };
