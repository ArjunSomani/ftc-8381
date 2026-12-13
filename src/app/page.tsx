import Link from "next/link";
import {
  getOurTeam,
  getOurQuickStats,
  getOurEvents,
  getOurMatchViews,
} from "@/lib/loaders";
import { getLeagueRankings } from "@/lib/first";
import { TEAM_NUMBER, LEAGUE_NAME, LOCATION, SEASON_PRESENTER } from "@/lib/constants";
import { Card, Stat, Badge, NavCard, Callout, SectionTitle } from "@/components/ui";
import { Sparkline, BarSet, PercentileBar } from "@/components/charts";
import Countdown from "@/components/Countdown";
import Freshness from "@/components/Freshness";
import { fmt, fmtInt, percentile, ordinal } from "@/lib/format";
import MatchRow from "@/components/MatchRow";

export const revalidate = 60;

export default async function Dashboard() {
  const [team, qs, events, views, leagueRankings] = await Promise.all([
    getOurTeam(),
    getOurQuickStats(),
    getOurEvents(),
    getOurMatchViews(),
    getLeagueRankings(),
  ]);

  // Aggregate record across all events (respecting what the API counts).
  const record = (events ?? []).reduce(
    (a, e) => ({
      w: a.w + (e.stats?.wins ?? 0),
      l: a.l + (e.stats?.losses ?? 0),
      t: a.t + (e.stats?.ties ?? 0),
      rp: a.rp + (e.stats?.rp ?? 0) * (e.stats?.qualMatchesPlayed ?? 0),
      played: a.played + (e.stats?.qualMatchesPlayed ?? 0),
    }),
    { w: 0, l: 0, t: 0, rp: 0, played: 0 },
  );
  const rpPerMatch = record.played > 0 ? record.rp / record.played : 0;

  // League rank (official). Fall back to best event rank if no FIRST creds.
  const ourLeague = leagueRankings.ok
    ? leagueRankings.data.rankings.find((r) => r.teamNumber === TEAM_NUMBER)
    : undefined;
  const leagueSize = leagueRankings.ok ? leagueRankings.data.rankings.length : null;
  const bestEventRank = Math.min(
    ...(events ?? []).map((e) => e.stats?.rank ?? Infinity),
    Infinity,
  );

  // OPR components for the glance-able bar set.
  const oprBars = qs
    ? [
        { label: "Auto", value: qs.auto.value, tone: "accent" as const, sub: `#${qs.auto.rank}` },
        { label: "Teleop", value: qs.dc.value, tone: "accent" as const, sub: `#${qs.dc.rank}` },
        {
          label: "Endgame",
          value: qs.eg.value,
          tone: "bad" as const,
          sub: `#${qs.eg.rank}`,
        },
      ]
    : [];

  // OPR trend: one point per event (event-scoped total OPR).
  const trend = (events ?? [])
    .slice()
    .map((e) => e.stats?.opr?.totalPoints ?? 0)
    .filter((v) => v > 0);

  // Last three played, newest first.
  const played = views.filter((v) => v.played);
  const lastThree = played.slice(0, 3);

  // Next upcoming match (soonest).
  const upcoming = views
    .filter((v) => !v.played)
    .sort((a, b) => {
      const ta = a.scheduledStartTime ? Date.parse(a.scheduledStartTime) : Infinity;
      const tb = b.scheduledStartTime ? Date.parse(b.scheduledStartTime) : Infinity;
      return ta - tb;
    });
  const next = upcoming[0];

  const worldCount = qs?.count ?? null;
  const oprPct = qs && worldCount ? percentile(qs.tot.rank, worldCount) : null;

  // Advancement one-liner.
  const advLine =
    ourLeague && leagueSize
      ? `We're ${ordinal(ourLeague.rank)} of ${leagueSize} in the ${LEAGUE_NAME}. Everyone makes the League Tournament, so that's where advancement is actually decided.`
      : bestEventRank !== Infinity
        ? `Best event finish so far: ${ordinal(bestEventRank)}. League standings need a FIRST API key.`
        : "No matches yet. Standings show up once we start playing.";

  return (
    <div className="space-y-6">
      {/* Hero / above-the-fold */}
      <div className="hero-surface hex-bg relative overflow-hidden rounded-2xl border p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--text-faint)]">
              FIRST Tech Challenge
            </div>
            <div className="mt-0.5 flex items-baseline gap-2.5">
              <h1 className="stat-figure gradient-text accent-glow text-4xl tracking-tight sm:text-5xl">
                Team {TEAM_NUMBER}
              </h1>
              {team?.name && team.name !== "M" && (
                <span className="text-lg font-medium text-[var(--text-dim)]">{team.name}</span>
              )}
            </div>
            <p className="mt-1.5 text-sm text-[var(--text-dim)]">
              {LOCATION} · {LEAGUE_NAME} · {SEASON_PRESENTER}
            </p>
          </div>
          <Freshness at={Date.now()} live />
        </div>

        {/* Headline stats - no scroll needed */}
        <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <Stat
            label="League rank"
            value={ourLeague ? `${ordinal(ourLeague.rank)}` : bestEventRank !== Infinity ? ordinal(bestEventRank) : "–"}
            sub={leagueSize ? `of ${leagueSize} teams` : "event rank"}
            tone="accent"
            big
            tip="Rank within the NorCal Peninsula League by average ranking points. See the League page for the 10-match normalization."
          />
          <Stat
            label="Season OPR"
            value={qs ? fmt(qs.tot.value) : "–"}
            sub={qs && worldCount ? `#${fmtInt(qs.tot.rank)} / ${fmtInt(worldCount)} worldwide` : undefined}
            big
            tip="Offensive Power Rating: a least-squares estimate of the points this team contributes to its alliance per match. Higher is better."
          />
          <Stat
            label="Record"
            value={`${record.w}–${record.l}–${record.t}`}
            sub="W–L–T"
            tone={record.l === 0 && record.w > 0 ? "good" : "default"}
            big
          />
          <Stat
            label="RP / match"
            value={fmt(rpPerMatch, 1)}
            sub={`${record.played} qual matches`}
            big
            tip="Ranking points per qualification match. The League page shows the official figure, which is always divided by 10."
          />
          <Stat
            label="World percentile"
            value={oprPct != null ? `${Math.round(oprPct)}` : "–"}
            sub="by total OPR"
            big
            tone={oprPct != null && oprPct >= 90 ? "good" : "default"}
          />
        </div>

        {/* Next match + advancement */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border p-4" style={{ background: "var(--bg-sunken)" }}>
            <SectionTitle>Next match</SectionTitle>
            {next ? (
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm">
                    <Badge tone={next.alliance === "Red" ? "bad" : "accent"}>{next.alliance}</Badge>{" "}
                    <span className="text-[var(--text-dim)]">with</span>{" "}
                    <span className="font-semibold tnum">{next.partners.join(", ") || "TBD"}</span>
                  </div>
                  <div className="mt-1 text-xs text-[var(--text-faint)]">
                    vs <span className="tnum">{next.opponents.join(", ")}</span> · {next.level} {next.matchId}
                  </div>
                </div>
                <div className="text-right">
                  {next.scheduledStartTime ? (
                    <Countdown iso={next.scheduledStartTime} />
                  ) : (
                    <span className="text-xs text-[var(--text-faint)]">time TBD</span>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-sm text-[var(--text-faint)]">
                No upcoming matches scheduled. Check back when the next event posts its schedule.
              </p>
            )}
          </div>
          <div className="rounded-xl border p-4" style={{ background: "var(--bg-sunken)" }}>
            <SectionTitle tip="Teams advance only from their first three chronological entry-level events. See the Playbook for the full picture.">
              Advancement status
            </SectionTitle>
            <p className="text-sm text-[var(--text-dim)]">{advLine}</p>
            <Link href="/playbook#advancement" className="mt-2 inline-block text-xs font-semibold text-[var(--accent)]">
              Open advancement tracker →
            </Link>
          </div>
        </div>
      </div>

      {/* Below the fold */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <SectionTitle tip="OPR estimated within each event, one point per event. Trends up as the robot improves.">
            OPR trend
          </SectionTitle>
          {trend.length > 0 ? (
            <div className="flex items-end justify-between gap-4">
              <Sparkline values={trend} width={200} height={56} />
              <div className="text-right">
                <div className="stat-figure text-2xl">{fmt(trend[trend.length - 1])}</div>
                <div className="text-[11px] text-[var(--text-faint)]">latest event OPR</div>
              </div>
            </div>
          ) : (
            <p className="text-sm text-[var(--text-faint)]">Trend appears after the first event.</p>
          )}
        </Card>

        <Card>
          <SectionTitle tip="OPR split into auto, teleop, and endgame. Endgame is where we're thinnest right now.">
            OPR components
          </SectionTitle>
          {oprBars.length > 0 ? (
            <>
              <BarSet bars={oprBars} />
              {qs && qs.eg.rank > (worldCount ?? 1) * 0.5 && (
                <p className="mt-3 text-xs text-[var(--text-faint)]">
                  Endgame is our lowest piece, at #{fmtInt(qs.eg.rank)}. The quickest points back are
                  PARK and LEAVE, which also feed the SWARM bonus.
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-[var(--text-faint)]">OPR components load once stats are available.</p>
          )}
        </Card>

        <Card>
          <SectionTitle tip="Where this team's total OPR sits among all teams worldwide this season.">
            World standing
          </SectionTitle>
          {qs && oprPct != null ? (
            <div className="space-y-3">
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-[var(--text-dim)]">Total OPR</span>
                <span className="stat-figure text-xl">{fmt(qs.tot.value)}</span>
              </div>
              <PercentileBar percentile={oprPct} />
              <p className="text-xs text-[var(--text-faint)]">
                {Math.round(oprPct)}th percentile · #{fmtInt(qs.tot.rank)} of {fmtInt(worldCount!)}
              </p>
            </div>
          ) : (
            <p className="text-sm text-[var(--text-faint)]">Awaiting season stats.</p>
          )}
        </Card>
      </div>

      {/* Last three matches */}
      <Card>
        <SectionTitle right={<Link href="/matches" className="text-xs font-semibold text-[var(--accent)]">All matches →</Link>}>
          Last matches
        </SectionTitle>
        {lastThree.length > 0 ? (
          <div className="space-y-2">
            {lastThree.map((v) => (
              <MatchRow key={`${v.eventCode}-${v.matchId}`} view={v} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-[var(--text-faint)]">No matches played yet this season.</p>
        )}
      </Card>

      {!leagueRankings.ok && leagueRankings.reason === "no-credentials" && (
        <Callout tone="warn" title="Some features need FIRST API credentials">
          League standings, alliance selections and awards come from the official FIRST API. Add{" "}
          <code>FIRST_API_USERNAME</code> and <code>FIRST_API_TOKEN</code> to enable them. Everything
          else runs on FTCScout data with no key.
        </Callout>
      )}

      {/* Quick nav */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <NavCard href="/playbook#advancement" title="Advancement" desc="Points, simulator, and the three-event rule." />
        <NavCard href="/league" title="League standings" desc="Peninsula League, official rankings." />
        <NavCard href="/stats" title="Deep stats" desc="OPR, NP-OPR, CCWM, consistency." />
      </div>
    </div>
  );
}
