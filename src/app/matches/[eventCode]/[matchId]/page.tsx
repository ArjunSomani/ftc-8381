import Link from "next/link";
import { notFound } from "next/navigation";
import { getEventMatchList, getEventMeta } from "@/lib/loaders";
import { PageHeader, Card, Badge, Callout, SectionTitle } from "@/components/ui";
import ScoreBreakdown from "@/components/ScoreBreakdown";
import MatchTelemetry from "@/components/telemetry/MatchTelemetry";
import TeamLink from "@/components/TeamLink";
import { preloadedMatchById } from "@/lib/telemetry/matches";
import { TEAM_NUMBER } from "@/lib/constants";
import { fmtDate, fmtTime } from "@/lib/format";
import { viewForTeam } from "@/lib/matches";

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ eventCode: string; matchId: string }>;
}) {
  const { eventCode, matchId } = await params;
  return { title: `${eventCode} · Match ${matchId}` };
}

export default async function MatchDetail({
  params,
}: {
  params: Promise<{ eventCode: string; matchId: string }>;
}) {
  const { eventCode, matchId } = await params;
  const id = Number(matchId);
  const [matches, event] = await Promise.all([
    getEventMatchList(eventCode),
    getEventMeta(eventCode),
  ]);
  const match = matches?.find((m) => m.id === id);
  if (!match) notFound();

  const telemetryMatch = preloadedMatchById(eventCode, id);

  const ourView = viewForTeam(match, TEAM_NUMBER);
  const red = match.scores?.red;
  const blue = match.scores?.blue;

  const redTeams = match.teams.filter((t) => t.alliance === "Red");
  const blueTeams = match.teams.filter((t) => t.alliance === "Blue");

  const teamList = (ts: typeof redTeams) =>
    ts.map((t) => (
      <span key={t.teamNumber} className="inline-flex items-baseline">
        <TeamLink team={t.teamNumber} className="hover:text-[var(--accent)]" />
        {(t.surrogate || t.dq) && (
          <span className="text-[var(--text-faint)]">
            {t.surrogate ? "*" : ""}
            {t.dq ? " (DQ)" : ""}
          </span>
        )}
      </span>
    ));

  return (
    <div className="space-y-5">
      <div>
        <Link href="/matches" className="text-xs font-semibold text-[var(--accent)]">
          ← All matches
        </Link>
      </div>
      <PageHeader
        title={`${match.tournamentLevel ?? "Match"} ${match.id}`}
        subtitle={
          <>
            {event?.name ?? eventCode}
            {match.scheduledStartTime && (
              <>
                {" · "}
                {fmtDate(match.scheduledStartTime)} {fmtTime(match.scheduledStartTime, event?.timezone ?? undefined)}
              </>
            )}
          </>
        }
      />

      {/* Scoreline */}
      <Card>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
          <div className="text-right">
            <div className="text-xs font-semibold" style={{ color: "var(--bad)" }}>
              RED
            </div>
            <div className="mt-1 flex flex-wrap justify-end gap-x-2 text-sm">{teamList(redTeams)}</div>
          </div>
          <div className="text-center">
            {match.hasBeenPlayed && red && blue ? (
              <div className="stat-figure text-3xl">
                <span style={{ color: (red.totalPoints ?? 0) >= (blue.totalPoints ?? 0) ? "var(--text)" : "var(--text-faint)" }}>
                  {red.totalPoints ?? 0}
                </span>
                <span className="mx-1.5 text-[var(--text-faint)]">–</span>
                <span style={{ color: (blue.totalPoints ?? 0) > (red.totalPoints ?? 0) ? "var(--text)" : "var(--text-faint)" }}>
                  {blue.totalPoints ?? 0}
                </span>
              </div>
            ) : (
              <Badge>upcoming</Badge>
            )}
          </div>
          <div className="text-left">
            <div className="text-xs font-semibold" style={{ color: "var(--accent)" }}>
              BLUE
            </div>
            <div className="mt-1 flex flex-wrap gap-x-2 text-sm">{teamList(blueTeams)}</div>
          </div>
        </div>

        {ourView && match.hasBeenPlayed && (
          <div className="mt-4 border-t pt-3 text-center text-sm">
            Team {TEAM_NUMBER} ({ourView.alliance}):{" "}
            <span
              className="font-bold"
              style={{
                color:
                  ourView.result === "win"
                    ? "var(--good)"
                    : ourView.result === "loss"
                      ? "var(--bad)"
                      : "var(--warn)",
              }}
            >
              {ourView.result === "win" ? "WIN" : ourView.result === "loss" ? "LOSS" : "TIE"}
            </span>
          </div>
        )}
      </Card>

      {/* Element-by-element breakdown */}
      {red && blue ? (
        <Card>
          <SectionTitle tip="Every BIOBUZZ scoring element, split into AUTO and TELEOP. The RP checks show the threshold each alliance hit or missed.">
            Score breakdown
          </SectionTitle>
          <ScoreBreakdown red={red} blue={blue} />
        </Card>
      ) : (
        <Callout tone="warn">
          This match has not been scored yet. The full element-by-element breakdown appears once
          results post.
        </Callout>
      )}

      {telemetryMatch && <MatchTelemetry eventCode={eventCode} matchId={id} />}

      {event?.liveStreamURL && (
        <a
          href={event.liveStreamURL}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent)]"
        >
          ▶ Watch the match stream
        </a>
      )}

      {redTeams.concat(blueTeams).some((t) => t.surrogate) && (
        <Callout>* surrogate appearance. Doesn&apos;t count toward rankings.</Callout>
      )}
    </div>
  );
}
