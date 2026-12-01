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
  /** Total OPR (FTCScout, league-event scoped). */
  opr: number;
  /** OPR excluding fouls (FTCScout totalPointsNp OPR). */
  npOpr: number;
  auto: number;
  teleop: number;
  endgame: number;
  /**
   * Penalty OPR (committed): FTCScout's least-squares estimate of the penalty
   * points a team causes its alliance to commit. Penalties are sparse, so with
   * few matches this is low-confidence.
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
 * Full-league per-team OPR, sourced from FTCScout's authoritative per-event OPR
 * block (stats.opr.*) across the league meets, matches-weighted when a team
 * played more than one league event. Records summed from the same stats.
 */
export const getLeagueTeamStats = cache(async (): Promise<Map<number, LeagueTeamStat>> => {
  const [codes, members] = await Promise.all([getLeagueEventCodes(), getLeagueMembers()]);
  const teamLists = await Promise.all(codes.map((c) => getEventTeams(c)));

  const COMP = {
    opr: "totalPoints",
    npOpr: "totalPointsNp",
    auto: "autoPoints",
    teleop: "dcPoints",
    endgame: "dcParkPoints",
    penaltyCommitted: "penaltyPointsCommitted",
    penaltyDrawn: "penaltyPointsByOpp",
  } as const;

  interface Acc {
    wsum: Record<string, number>;
    weight: number;
    wins: number;
    losses: number;
    ties: number;
    played: number;
  }
  const acc = new Map<number, Acc>();
  const ensure = (team: number): Acc => {
    let a = acc.get(team);
    if (!a) {
      a = { wsum: {}, weight: 0, wins: 0, losses: 0, ties: 0, played: 0 };
      acc.set(team, a);
    }
    return a;
  };

  for (const list of teamLists) {
    for (const te of list ?? []) {
      const st = te.stats;
      if (!st) continue;
      const opr = (st.opr ?? {}) as Record<string, number | undefined>;
      const played = st.qualMatchesPlayed ?? 0;
      const w = Math.max(played, 0);
      const a = ensure(te.teamNumber);
      for (const key of Object.values(COMP)) a.wsum[key] = (a.wsum[key] ?? 0) + (opr[key] ?? 0) * w;
      a.weight += w;
      a.wins += st.wins ?? 0;
      a.losses += st.losses ?? 0;
      a.ties += st.ties ?? 0;
      a.played += played;
    }
  }

  // Include every league member even if they somehow have no stats yet.
  if (members.ok) for (const m of members.data.members) ensure(m);

  const stats = new Map<number, LeagueTeamStat>();
  for (const [team, a] of acc) {
    const d = a.weight || 1;
    stats.set(team, {
      team,
      opr: (a.wsum[COMP.opr] ?? 0) / d,
      npOpr: (a.wsum[COMP.npOpr] ?? 0) / d,
      auto: (a.wsum[COMP.auto] ?? 0) / d,
      teleop: (a.wsum[COMP.teleop] ?? 0) / d,
      endgame: (a.wsum[COMP.endgame] ?? 0) / d,
      penaltyCommitted: (a.wsum[COMP.penaltyCommitted] ?? 0) / d,
      penaltyDrawn: (a.wsum[COMP.penaltyDrawn] ?? 0) / d,
      wins: a.wins,
      losses: a.losses,
      ties: a.ties,
      played: a.played,
    });
  }
  return stats;
});

export type { Match, TeamEvent, FtcEvent };
