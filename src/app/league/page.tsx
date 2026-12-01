import Link from "next/link";
import { getLeagueRankings } from "@/lib/first";
import { getLeagueTeamStats } from "@/lib/loaders";
import {
  TEAM_NUMBER,
  LEAGUE_NAME,
  LEAGUE_MEET_DIVISOR,
  LEAGUE_TOP_N_MEET_MATCHES,
  LEAGUE_TOURNAMENT_MATCHES,
  LEAGUE_FINAL_DIVISOR,
} from "@/lib/constants";
import { PageHeader, Card, Callout, SectionTitle, Badge } from "@/components/ui";
import Freshness from "@/components/Freshness";
import { fmt, signed } from "@/lib/format";

export const revalidate = 60;
export const metadata = { title: "League" };

export default async function LeaguePage() {
  const [rankings, statsMap] = await Promise.all([getLeagueRankings(), getLeagueTeamStats()]);

  // Team-name lookup from the official rankings (when available).
  const nameOf = new Map<number, string>();
  if (rankings.ok) for (const r of rankings.data.rankings) if (r.teamName) nameOf.set(r.teamNumber, r.teamName);

  // Full-league analytics rows, sorted by total OPR.
  const analytics = Array.from(statsMap.values())
    .filter((s) => s.played > 0 || s.opr !== 0)
    .sort((a, b) => b.opr - a.opr);

  // Penalty watch: most penalty-prone by committed penalty OPR.
  const penaltyRanked = analytics
    .slice()
    .sort((a, b) => b.penaltyCommitted - a.penaltyCommitted);
  const anyPenalties = penaltyRanked.some((s) => Math.abs(s.penaltyCommitted) > 0.05);
  const leagueAvgPenalty =
    analytics.length > 0
      ? analytics.reduce((a, s) => a + s.penaltyCommitted, 0) / analytics.length
      : 0;

  return (
    <div className="space-y-5">
      <PageHeader title={LEAGUE_NAME} subtitle="Official league standings, correctly normalized">
        <Freshness at={Date.now()} live />
      </PageHeader>

      <Callout tone="warn" title="How league ranking points work (read this)">
        League ranking RP is averaged over a <strong className="text-[var(--text)]">constant {LEAGUE_MEET_DIVISOR} matches</strong>,
        no matter how many have actually been played — unplayed matches count as zero. A team 5
        matches in with 22 RP shows as <strong className="text-[var(--text)]">2.20</strong>, not 4.40.
        The <em>Normalized</em> column matches the official scoreboard; the <em>Projected</em> column
        is the pace-adjusted figure (current RP/match), clearly a projection.
      </Callout>

      {rankings.ok ? (
        <Card>
          <SectionTitle
            right={<Badge tone="accent">official · FIRST API</Badge>}
            tip="Normalized = total RP ÷ 10 (the official figure). Projected = your current RP/match, i.e. where the normalized figure lands if this pace holds over all 10 counted matches."
          >
            Standings
          </SectionTitle>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="text-[10px] uppercase tracking-wide text-[var(--text-faint)]">
                  <th className="pb-2 text-left font-medium">#</th>
                  <th className="pb-2 text-left font-medium">Team</th>
                  <th className="pb-2 text-right font-medium">W–L–T</th>
                  <th className="pb-2 text-right font-medium">Played</th>
                  <th className="pb-2 text-right font-medium">
                    Normalized RP
                  </th>
                  <th className="pb-2 text-right font-medium">Projected RP</th>
                  <th className="pb-2 text-right font-medium">Avg pts</th>
                </tr>
              </thead>
              <tbody>
                {rankings.data.rankings.map((r) => {
                  const isUs = r.teamNumber === TEAM_NUMBER;
                  const totalRp = r.sortOrder1 * r.matchesCounted;
                  const perMatch = r.matchesPlayed > 0 ? totalRp / r.matchesPlayed : 0;
                  return (
                    <tr
                      key={r.teamNumber}
                      className="border-t"
                      style={isUs ? { background: "var(--accent-soft)" } : undefined}
                    >
                      <td className="py-2 text-left tnum font-semibold">{r.rank}</td>
                      <td className="py-2 text-left">
                        <span className={`tnum ${isUs ? "font-bold text-[var(--accent)]" : "font-medium"}`}>
                          {r.teamNumber}
                        </span>
                        {r.teamName && (
                          <span className="ml-2 text-xs text-[var(--text-faint)]">{r.teamName}</span>
                        )}
                      </td>
                      <td className="py-2 text-right tnum text-[var(--text-dim)]">
                        {r.wins}–{r.losses}–{r.ties}
                      </td>
                      <td className="py-2 text-right tnum text-[var(--text-faint)]">
                        {r.matchesPlayed}
                      </td>
                      <td className="py-2 text-right tnum font-semibold">{fmt(r.sortOrder1, 2)}</td>
                      <td className="py-2 text-right tnum text-[var(--text-dim)]">
                        {fmt(perMatch, 2)}
                      </td>
                      <td className="py-2 text-right tnum text-[var(--text-faint)]">
                        {fmt(r.sortOrder2, 1)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[11px] text-[var(--text-faint)]">
            Sorted by average RP, then average match points (excl. fouls), then tiebreakers. The
            divisor the EMS uses is shown as &ldquo;matchesCounted&rdquo; = {LEAGUE_MEET_DIVISOR} during
            the meet phase.
          </p>
        </Card>
      ) : rankings.reason === "no-credentials" ? (
        <Callout tone="warn" title="Requires FIRST API key">
          League standings come only from the official FIRST API. Add <code>FIRST_API_USERNAME</code>{" "}
          and <code>FIRST_API_TOKEN</code> to show them. FTCScout does not expose a clean league-
          rankings equivalent.
        </Callout>
      ) : (
        <Callout tone="warn">Could not load league rankings ({rankings.message ?? rankings.reason}).</Callout>
      )}

      {/* Full-league analytics: computed OPR components */}
      {analytics.length > 0 && (
        <Card>
          <SectionTitle
            right={<Badge tone="accent">FTCScout OPR</Badge>}
            tip="FTCScout's per-event OPR for every league team, scoped to the league meets. NP-OPR excludes foul points. Sorted by total OPR — a different lens than the RP standings above. Tap a row for the team's drill-down."
          >
            Full-league analytics
          </SectionTitle>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-[10px] uppercase tracking-wide text-[var(--text-faint)]">
                  <th className="pb-2 text-left font-medium">#</th>
                  <th className="pb-2 text-left font-medium">Team</th>
                  <th className="pb-2 text-right font-medium">OPR</th>
                  <th className="pb-2 text-right font-medium">NP-OPR</th>
                  <th className="pb-2 text-right font-medium">Auto</th>
                  <th className="pb-2 text-right font-medium">Teleop</th>
                  <th className="pb-2 text-right font-medium">Endgame</th>
                  <th className="pb-2 text-right font-medium">Pen. OPR</th>
                  <th className="pb-2 text-right font-medium">W–L–T</th>
                </tr>
              </thead>
              <tbody>
                {analytics.map((s, i) => {
                  const isUs = s.team === TEAM_NUMBER;
                  const penTone =
                    s.penaltyCommitted > leagueAvgPenalty + 1
                      ? "var(--bad)"
                      : s.penaltyCommitted < 0.05
                        ? "var(--text-faint)"
                        : "var(--text-dim)";
                  return (
                    <tr
                      key={s.team}
                      className="border-t"
                      style={isUs ? { background: "var(--accent-soft)" } : undefined}
                    >
                      <td className="py-2 text-left tnum text-[var(--text-faint)]">{i + 1}</td>
                      <td className="py-2 text-left">
                        <Link href={`/team/${s.team}`} className="group inline-flex items-baseline gap-2">
                          <span className={`tnum underline-offset-2 group-hover:underline ${isUs ? "font-bold text-[var(--accent)]" : "font-medium"}`}>
                            {s.team}
                          </span>
                          {nameOf.get(s.team) && (
                            <span className="text-xs text-[var(--text-faint)]">{nameOf.get(s.team)}</span>
                          )}
                        </Link>
                      </td>
                      <td className="py-2 text-right tnum font-semibold">{fmt(s.opr)}</td>
                      <td className="py-2 text-right tnum text-[var(--text-dim)]">{fmt(s.npOpr)}</td>
                      <td className="py-2 text-right tnum">{fmt(s.auto)}</td>
                      <td className="py-2 text-right tnum">{fmt(s.teleop)}</td>
                      <td className="py-2 text-right tnum">{fmt(s.endgame)}</td>
                      <td className="py-2 text-right tnum" style={{ color: penTone }}>
                        {s.penaltyCommitted >= 0 ? fmt(s.penaltyCommitted) : signed(s.penaltyCommitted)}
                      </td>
                      <td className="py-2 text-right tnum text-[var(--text-dim)]">
                        {s.wins}–{s.losses}–{s.ties}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[11px] text-[var(--text-faint)]">
            {analytics.length} teams across the league meets, from FTCScout&apos;s per-event OPR. OPR =
            points a team adds to its alliance per match.
          </p>
        </Card>
      )}

      {/* Penalty OPR — the specific ask */}
      {analytics.length > 0 && (
        <Card>
          <SectionTitle
            right={<Badge tone={anyPenalties ? "accent" : "good"}>{anyPenalties ? "FTCScout OPR" : "clean league"}</Badge>}
            tip="FTCScout's penalty OPR: a least-squares estimate of the penalty points each team causes its alliance to commit. Penalties are rare, so with few matches these values are noisy — read them as a flag, not a verdict."
          >
            Penalty OPR — who costs their alliance points
          </SectionTitle>
          {anyPenalties ? (
            <>
              <p className="mb-3 text-sm text-[var(--text-dim)]">
                Least-squares estimate of the penalty points each team causes its alliance to commit
                (fouls are credited to the opponent, so higher = worse). League average{" "}
                <span className="tnum font-semibold text-[var(--text)]">{fmt(leagueAvgPenalty)}</span> pts/match.
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {penaltyRanked
                  .filter((s) => Math.abs(s.penaltyCommitted) > 0.05)
                  .slice(0, 8)
                  .map((s) => {
                    const isUs = s.team === TEAM_NUMBER;
                    const hot = s.penaltyCommitted > leagueAvgPenalty + 1;
                    return (
                      <div
                        key={s.team}
                        className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm"
                        style={{ background: "var(--bg-sunken)", borderColor: hot ? "var(--bad)" : "var(--border)" }}
                      >
                        <span className={`tnum ${isUs ? "font-bold text-[var(--accent)]" : "font-medium"}`}>
                          {s.team}
                          {nameOf.get(s.team) && (
                            <span className="ml-2 text-xs font-normal text-[var(--text-faint)]">
                              {nameOf.get(s.team)}
                            </span>
                          )}
                        </span>
                        <span className="tnum font-semibold" style={{ color: hot ? "var(--bad)" : "var(--text-dim)" }}>
                          {fmt(s.penaltyCommitted)} pts/match
                        </span>
                      </div>
                    );
                  })}
              </div>
            </>
          ) : (
            <p className="text-sm text-[var(--text-dim)]">
              No meaningful penalties committed across the league so far — a clean league. Penalty OPR
              is ~0 for every team. Values will populate here if fouls start appearing.
            </p>
          )}
          <p className="mt-3 text-[11px] text-[var(--text-faint)]">
            Source: FTCScout&apos;s <code>penaltyPointsCommitted</code> OPR. With this few matches,
            treat small non-zero values as noise.
          </p>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Card elevated={false}>
          <SectionTitle>The league tournament</SectionTitle>
          <p className="text-sm text-[var(--text-dim)]">
            Final standings combine each team&apos;s{" "}
            <strong className="text-[var(--text)]">best {LEAGUE_TOP_N_MEET_MATCHES} meet matches</strong>{" "}
            with <strong className="text-[var(--text)]">all {LEAGUE_TOURNAMENT_MATCHES} league-tournament matches</strong> —
            averaged over <strong className="text-[var(--text)]">{LEAGUE_FINAL_DIVISOR}</strong> (so{" "}
            {LEAGUE_TOP_N_MEET_MATCHES}/{LEAGUE_FINAL_DIVISOR} come from the meets and{" "}
            {LEAGUE_TOURNAMENT_MATCHES}/{LEAGUE_FINAL_DIVISOR} from the tournament). The divisor flips
            from {LEAGUE_MEET_DIVISOR} to {LEAGUE_FINAL_DIVISOR} once the tournament is played — it does
            not stay at {LEAGUE_MEET_DIVISOR}.
          </p>
        </Card>
        <Card elevated={false}>
          <SectionTitle>League-play rules that trip people up</SectionTitle>
          <ul className="space-y-1.5 text-sm text-[var(--text-dim)]">
            <li>• Meets award nothing — no playoffs, no awards, and no team advances from a meet.</li>
            <li>• All league teams qualify for the league tournament.</li>
            <li>• Top {LEAGUE_TOP_N_MEET_MATCHES} meet matches carry forward into LT seeding.</li>
            <li>• One league per team per season — no attending other leagues&apos; events.</li>
            <li>• Surrogate matches don&apos;t count toward rankings.</li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
