import Link from "next/link";
import { notFound } from "next/navigation";
import { getTeam, getQuickStats } from "@/lib/ftcscout";
import { getLeagueTeamStats, getLeagueMatches } from "@/lib/loaders";
import { getLeagueMembers } from "@/lib/first";
import { TEAM_NUMBER, LEAGUE_NAME } from "@/lib/constants";
import { PageHeader, Card, Stat, SectionTitle, Badge, Callout } from "@/components/ui";
import { BarSet } from "@/components/charts";
import MatchRow from "@/components/MatchRow";
import { teamMatches, consistency } from "@/lib/matches";
import { fmt, fmtInt, percentile, signed } from "@/lib/format";

export const revalidate = 300;

export async function generateMetadata({ params }: { params: Promise<{ team: string }> }) {
  const { team } = await params;
  return { title: `Team ${team}` };
}

export default async function TeamPage({ params }: { params: Promise<{ team: string }> }) {
  const { team: teamParam } = await params;
  const team = parseInt(teamParam, 10);
  if (!Number.isFinite(team)) notFound();

  const [meta, qs, statsMap, leagueMatches, members] = await Promise.all([
    getTeam(team),
    getQuickStats(team),
    getLeagueTeamStats(),
    getLeagueMatches(),
    getLeagueMembers(),
  ]);

  if (!meta && !qs) notFound();

  const stat = statsMap.get(team);
  const inLeague = members.ok ? members.data.members.includes(team) : Boolean(stat);
  const isUs = team === TEAM_NUMBER;

  const views = teamMatches(leagueMatches, team)
    .filter((v) => v.played)
    .sort((a, b) => a.matchId - b.matchId);
  const cons = consistency(views);
  const worldCount = qs?.count ?? null;

  const penTone =
    stat && stat.penaltyCommitted > 1 ? "bad" : stat && stat.penaltyCommitted < -0.5 ? "good" : "default";

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 text-xs font-semibold text-[var(--accent)]">
        <Link href="/league">← League</Link>
        {!isUs && <Link href={`/compare?team=${team}`}>Compare vs {TEAM_NUMBER} →</Link>}
      </div>

      <PageHeader
        title={`Team ${team}`}
        subtitle={
          <>
            {meta?.name && meta.name !== "M" ? `${meta.name} · ` : ""}
            {meta?.city ? `${meta.city}, ${meta.state ?? ""}` : ""}
            {inLeague && (
              <>
                {" · "}
                <Badge tone="accent">{LEAGUE_NAME}</Badge>
              </>
            )}
            {isUs && (
              <>
                {" "}
                <Badge tone="good">this is us</Badge>
              </>
            )}
          </>
        }
      />

      {/* Season OPR (FTCScout) */}
      {qs ? (
        <Card>
          <SectionTitle right={<Badge tone="accent">FTCScout · season</Badge>}>
            Season OPR
          </SectionTitle>
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-4">
            {[
              ["Total", qs.tot],
              ["Auto", qs.auto],
              ["Teleop", qs.dc],
              ["Endgame", qs.eg],
            ].map(([label, v]) => {
              const sv = v as { value: number; rank: number };
              return (
                <Stat
                  key={label as string}
                  label={label as string}
                  value={fmt(sv.value)}
                  sub={worldCount ? `#${fmtInt(sv.rank)} · ${Math.round(percentile(sv.rank, worldCount))}th pct` : undefined}
                  tone={label === "Endgame" ? "bad" : "accent"}
                />
              );
            })}
          </div>
        </Card>
      ) : (
        <Callout tone="warn">No FTCScout season stats found for team {team}.</Callout>
      )}

      {/* League profile */}
      {stat && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <SectionTitle right={<Badge tone="accent">FTCScout OPR</Badge>} tip="OPR within the Peninsula League meets.">
              League profile
            </SectionTitle>
            <div className="mb-4 grid grid-cols-3 gap-4">
              <Stat label="League OPR" value={fmt(stat.opr)} tone="accent" />
              <Stat label="NP-OPR" value={fmt(stat.npOpr)} />
              <Stat label="Record" value={`${stat.wins}–${stat.losses}–${stat.ties}`} sub={`${stat.played} matches`} />
            </div>
            <BarSet
              bars={[
                { label: "Auto OPR", value: stat.auto, tone: "accent" },
                { label: "Teleop OPR", value: stat.teleop, tone: "accent" },
                { label: "Endgame OPR", value: stat.endgame, tone: stat.endgame < 4 ? "bad" : "accent" },
              ]}
            />
          </Card>

          <Card>
            <SectionTitle tip="FTCScout's penalty OPR: how many penalty points this team tends to hand its alliance (higher is worse). Penalties are rare, so don't read too much into it.">
              Penalty & consistency
            </SectionTitle>
            <div className="grid grid-cols-2 gap-4">
              <Stat
                label="Penalty OPR"
                value={signed(stat.penaltyCommitted)}
                sub="pts/match committed"
                tone={penTone}
              />
              <Stat label="Penalties drawn" value={fmt(stat.penaltyDrawn)} sub="pts/match from opp." />
              <Stat label="Floor (10th)" value={fmt(cons.floor, 0)} tone="bad" />
              <Stat label="Ceiling (90th)" value={fmt(cons.ceiling, 0)} tone="good" />
            </div>
            <p className="mt-3 text-[11px] text-[var(--text-faint)]">
              This team {stat.penaltyCommitted > 1 ? "picks up more flags than most" : stat.penaltyCommitted < -0.5 ? "stays cleaner than most" : "is about average on fouls"}.
              With this few matches, don&apos;t lean on it too hard.
            </p>
          </Card>
        </div>
      )}

      {/* League matches */}
      {views.length > 0 && (
        <Card>
          <SectionTitle>League matches</SectionTitle>
          <div className="space-y-2">
            {views.map((v) => (
              <MatchRow key={`${v.eventCode}-${v.matchId}`} view={v} />
            ))}
          </div>
        </Card>
      )}

      {!inLeague && !qs && (
        <Callout tone="warn">
          Team {team} isn&apos;t in the {LEAGUE_NAME} and has no FTCScout data this season.
        </Callout>
      )}
    </div>
  );
}
