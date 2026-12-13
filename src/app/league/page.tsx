import { getLeagueRankings } from "@/lib/first";
import { getLeagueTeamStats } from "@/lib/loaders";
import TeamLink from "@/components/TeamLink";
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

  // During the meet phase the EMS divides RP by a fixed number of counted
  // matches (matchesCounted), so a team that has played fewer than that shows a
  // deflated average. Once every counted match has been played,
  // matchesCounted === matchesPlayed and the "normalized" figure already equals
  // the true per-match pace, so the extra explanation and the projected column
  // only make sense while some counted matches are still unplayed.
  const midMeet =
    rankings.ok && rankings.data.rankings.some((r) => r.matchesPlayed < r.matchesCounted);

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
      <PageHeader title={LEAGUE_NAME} subtitle="Official league standings">
        <Freshness at={Date.now()} live />
      </PageHeader>

      {midMeet && (
        <Callout tone="warn" title="Why the RP numbers look low">
          During the meets, league RP is divided by {LEAGUE_MEET_DIVISOR} counted matches, even before
          every team has played that many, so a team with games still to play shows a deflated average
          (unplayed matches count as zero). The <em>Avg RP</em> column is the official normalized figure
          the scoreboard shows; <em>Projected</em> is the current pace (RP per match played), i.e. where
          the average lands if that pace holds over all {LEAGUE_MEET_DIVISOR} counted matches. Once
          everyone has played all counted matches, the two are the same.
        </Callout>
      )}

      {rankings.ok ? (
        <Card>
          <SectionTitle
            right={<Badge tone="accent">official · FIRST API</Badge>}
            tip={
              midMeet
                ? `Avg RP = total RP / ${LEAGUE_MEET_DIVISOR} counted matches (the official figure). Projected = current RP per match played, where the average lands if that pace holds.`
                : "Avg RP is the official average ranking points per match, as the event scoreboard shows it."
            }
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
                  <th className="pb-2 text-right font-medium">Avg RP</th>
                  {midMeet && <th className="pb-2 text-right font-medium">Projected RP</th>}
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
                        <TeamLink team={r.teamNumber} name={r.teamName} bold className="hover:text-[var(--accent)]" />
                      </td>
                      <td className="py-2 text-right tnum text-[var(--text-dim)]">
                        {r.wins}–{r.losses}–{r.ties}
                      </td>
                      <td className="py-2 text-right tnum text-[var(--text-faint)]">
                        {r.matchesPlayed}
                      </td>
                      <td className="py-2 text-right tnum font-semibold">{fmt(r.sortOrder1, 2)}</td>
                      {midMeet && (
                        <td className="py-2 text-right tnum text-[var(--text-dim)]">
                          {fmt(perMatch, 2)}
                        </td>
                      )}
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
            Sorted by average RP, then average match points (excl. fouls), then tiebreakers.
            {midMeet
              ? ` RP is divided by the EMS "matchesCounted" = ${LEAGUE_MEET_DIVISOR} during the meet phase.`
              : " Every counted match has been played, so the average RP is the true per-match figure."}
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
            tip="FTCScout's OPR for every team, from the league meets. NP-OPR drops foul points. Sorted by OPR instead of RP, so the order isn't the same as the standings above. Tap a team for their page."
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
                        <TeamLink team={s.team} name={nameOf.get(s.team)} bold className="hover:text-[var(--accent)]" />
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
            {analytics.length} teams, from FTCScout&apos;s league-meet OPR. OPR is roughly the points a
            team adds to its alliance each match.
          </p>
        </Card>
      )}

      {/* Penalty OPR */}
      {analytics.length > 0 && (
        <Card>
          <SectionTitle
            right={<Badge tone={anyPenalties ? "accent" : "good"}>{anyPenalties ? "FTCScout OPR" : "clean league"}</Badge>}
            tip="FTCScout's penalty OPR estimates how many penalty points a team tends to hand its alliance. Penalties are rare, so with this few matches the numbers are noisy. Use it as a flag, not proof."
          >
            Penalty OPR
          </SectionTitle>
          {anyPenalties ? (
            <>
              <p className="mb-3 text-sm text-[var(--text-dim)]">
                Roughly how many penalty points each team hands its alliance. Fouls go to the other
                side, so a higher number is worse. The league sits around{" "}
                <span className="tnum font-semibold text-[var(--text)]">{fmt(leagueAvgPenalty)}</span> pts a match.
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {penaltyRanked
                  .filter((s) => Math.abs(s.penaltyCommitted) > 0.05)
                  .slice(0, 8)
                  .map((s) => {
                    const hot = s.penaltyCommitted > leagueAvgPenalty + 1;
                    return (
                      <div
                        key={s.team}
                        className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm"
                        style={{ background: "var(--bg-sunken)", borderColor: hot ? "var(--bad)" : "var(--border)" }}
                      >
                        <TeamLink team={s.team} name={nameOf.get(s.team)} bold className="hover:text-[var(--accent)]" />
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
              No real penalties across the league yet. Everyone sits near zero. If fouls start
              showing up, the penalty-prone teams will land here.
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
          <SectionTitle>At the league tournament</SectionTitle>
          <p className="text-sm text-[var(--text-dim)]">
            Your final standing comes from your{" "}
            <strong className="text-[var(--text)]">best {LEAGUE_TOP_N_MEET_MATCHES} meet matches</strong>{" "}
            plus <strong className="text-[var(--text)]">all {LEAGUE_TOURNAMENT_MATCHES} tournament matches</strong>,
            divided by <strong className="text-[var(--text)]">{LEAGUE_FINAL_DIVISOR}</strong> ({LEAGUE_TOP_N_MEET_MATCHES}{" "}
            from the meets, {LEAGUE_TOURNAMENT_MATCHES} from the tournament). So the divisor goes from{" "}
            {LEAGUE_MEET_DIVISOR} to {LEAGUE_FINAL_DIVISOR} once the tournament is in the books. It
            doesn&apos;t stay at {LEAGUE_MEET_DIVISOR}, which is the part people miss.
          </p>
        </Card>
        <Card elevated={false}>
          <SectionTitle>Things that catch people out</SectionTitle>
          <ul className="space-y-1.5 text-sm text-[var(--text-dim)]">
            <li>• Meets don&apos;t award anything. No playoffs, no awards, nobody advances from a meet.</li>
            <li>• Every league team is in the league tournament. You don&apos;t qualify for it, you&apos;re in it.</li>
            <li>• Your top {LEAGUE_TOP_N_MEET_MATCHES} meet matches carry into your tournament seed.</li>
            <li>• One league per team. You can&apos;t hop into another league&apos;s events.</li>
            <li>• Surrogate matches don&apos;t count toward rankings.</li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
