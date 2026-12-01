import Link from "next/link";
import { getTeam, getQuickStats, getTeamEvents, type QuickStats } from "@/lib/ftcscout";
import { getOurQuickStats, getOurEvents, getAllTeamMatches } from "@/lib/loaders";
import { TEAM_NUMBER } from "@/lib/constants";
import { getLeagueMembers } from "@/lib/first";
import { PageHeader, Card, Callout, SectionTitle, Badge } from "@/components/ui";
import { fmt, fmtInt, signed } from "@/lib/format";

export const revalidate = 3600;
export const metadata = { title: "Compare" };

function recordOf(events: Awaited<ReturnType<typeof getTeamEvents>>) {
  return (events ?? []).reduce(
    (a, e) => ({
      w: a.w + (e.stats?.wins ?? 0),
      l: a.l + (e.stats?.losses ?? 0),
      t: a.t + (e.stats?.ties ?? 0),
      tips: a.tips + (e.stats?.avg?.tips ?? 0) * (e.stats?.qualMatchesPlayed ?? 0),
      played: a.played + (e.stats?.qualMatchesPlayed ?? 0),
    }),
    { w: 0, l: 0, t: 0, tips: 0, played: 0 },
  );
}

/** Matches-weighted penalty OPR (committed) from a team's event participations. */
function penaltyOprOf(events: Awaited<ReturnType<typeof getTeamEvents>>): number | null {
  let wsum = 0;
  let weight = 0;
  for (const e of events ?? []) {
    const pen = e.stats?.opr?.penaltyPointsCommitted;
    const played = e.stats?.qualMatchesPlayed ?? 0;
    if (pen == null || played <= 0) continue;
    wsum += pen * played;
    weight += played;
  }
  return weight > 0 ? wsum / weight : null;
}

function Row({
  label,
  a,
  b,
  higherBetter = true,
}: {
  label: string;
  a: number | null;
  b: number | null;
  higherBetter?: boolean;
}) {
  const aWin = a != null && b != null && (higherBetter ? a > b : a < b);
  const bWin = a != null && b != null && (higherBetter ? b > a : b < a);
  return (
    <tr className="border-t">
      <td className="py-2 text-right tnum" style={{ fontWeight: aWin ? 700 : 400, color: aWin ? "var(--good)" : "var(--text)" }}>
        {a == null ? "–" : fmt(a)}
      </td>
      <td className="px-3 py-2 text-center text-xs text-[var(--text-faint)]">{label}</td>
      <td className="py-2 text-left tnum" style={{ fontWeight: bWin ? 700 : 400, color: bWin ? "var(--good)" : "var(--text)" }}>
        {b == null ? "–" : fmt(b)}
      </td>
    </tr>
  );
}

export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<{ team?: string }>;
}) {
  const sp = await searchParams;
  const otherNum = sp.team ? parseInt(sp.team, 10) : null;

  const [ourQs, ourEvents] = await Promise.all([getOurQuickStats(), getOurEvents()]);
  const ourRec = recordOf(ourEvents);
  const ourPen = penaltyOprOf(ourEvents);

  let otherQs: QuickStats | null = null;
  let otherTeam = null;
  let otherRec = null;
  let otherPen: number | null = null;
  let headToHead: { matchId: number; eventCode: string; sameAlliance: boolean; ourTotal: number; theirTotal: number; weWon: boolean }[] = [];
  let inLeague = false;

  if (otherNum && otherNum !== TEAM_NUMBER) {
    const [t, qs, ev, members] = await Promise.all([
      getTeam(otherNum),
      getQuickStats(otherNum),
      getTeamEvents(otherNum),
      getLeagueMembers(),
    ]);
    otherTeam = t;
    otherQs = qs;
    otherRec = recordOf(ev);
    otherPen = penaltyOprOf(ev);
    inLeague = members.ok && members.data.members.includes(otherNum);

    if (inLeague) {
      const matches = await getAllTeamMatches();
      for (const m of matches) {
        if (!m.hasBeenPlayed || !m.scores) continue;
        const us = m.teams.find((x) => x.teamNumber === TEAM_NUMBER);
        const them = m.teams.find((x) => x.teamNumber === otherNum);
        if (!us || !them) continue;
        const sameAlliance = us.alliance === them.alliance;
        const ourScore = us.alliance === "Red" ? m.scores.red : m.scores.blue;
        const oppScore = us.alliance === "Red" ? m.scores.blue : m.scores.red;
        headToHead.push({
          matchId: m.id,
          eventCode: m.eventCode,
          sameAlliance,
          ourTotal: ourScore.totalPoints ?? 0,
          theirTotal: oppScore.totalPoints ?? 0,
          weWon: (ourScore.totalPoints ?? 0) > (oppScore.totalPoints ?? 0),
        });
      }
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Head-to-head" subtitle={`Compare any team against ${TEAM_NUMBER}`} />

      <Card>
        <form action="/compare" method="get" className="flex flex-wrap items-center gap-2">
          <input
            name="team"
            type="number"
            defaultValue={otherNum ?? ""}
            placeholder="Enter a team number…"
            className="w-48 rounded-md border bg-[var(--bg-sunken)] px-3 py-2 text-sm tnum"
          />
          <button
            type="submit"
            className="rounded-md px-4 py-2 text-sm font-semibold"
            style={{ background: "var(--accent)", color: "var(--on-accent)" }}
          >
            Compare
          </button>
          {otherNum === TEAM_NUMBER && (
            <span className="text-xs text-[var(--warn)]">That&apos;s us. Pick a different team.</span>
          )}
        </form>
      </Card>

      {otherQs && otherNum && otherNum !== TEAM_NUMBER ? (
        <>
          <Card>
            <div className="mb-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-center">
              <div>
                <div className="stat-figure text-2xl text-[var(--accent)]">{TEAM_NUMBER}</div>
                <div className="text-xs text-[var(--text-faint)]">us</div>
              </div>
              <div className="text-xs text-[var(--text-faint)]">vs</div>
              <div>
                <Link href={`/team/${otherNum}`} className="stat-figure text-2xl hover:text-[var(--accent)]">
                  {otherNum}
                </Link>
                <div className="text-xs text-[var(--text-faint)]">
                  {otherTeam?.city ?? ""} {inLeague && <Badge tone="accent">league rival</Badge>}
                </div>
              </div>
            </div>
            <table className="w-full text-sm">
              <tbody>
                <Row label="Total OPR" a={ourQs?.tot.value ?? null} b={otherQs.tot.value} />
                <Row label="Auto OPR" a={ourQs?.auto.value ?? null} b={otherQs.auto.value} />
                <Row label="Teleop OPR" a={ourQs?.dc.value ?? null} b={otherQs.dc.value} />
                <Row label="Endgame OPR" a={ourQs?.eg.value ?? null} b={otherQs.eg.value} />
                <Row label="World rank (OPR)" a={ourQs?.tot.rank ?? null} b={otherQs.tot.rank} higherBetter={false} />
                <Row label="Wins" a={ourRec.w} b={otherRec?.w ?? null} />
                <Row label="Losses" a={ourRec.l} b={otherRec?.l ?? null} higherBetter={false} />
                <Row
                  label="Avg TIPS/match"
                  a={ourRec.played ? ourRec.tips / ourRec.played : null}
                  b={otherRec?.played ? otherRec.tips / otherRec.played : null}
                />
                <Row label="Penalty OPR (lower=cleaner)" a={ourPen} b={otherPen} higherBetter={false} />
              </tbody>
            </table>
          </Card>

          {inLeague && (
            <Card>
              <SectionTitle>Head-to-head history</SectionTitle>
              {headToHead.length > 0 ? (
                <div className="space-y-2">
                  {headToHead.map((h) => (
                    <div
                      key={`${h.eventCode}-${h.matchId}`}
                      className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm"
                      style={{ background: "var(--bg-sunken)" }}
                    >
                      <span>
                        {h.eventCode} · Match {h.matchId}{" "}
                        {h.sameAlliance ? (
                          <Badge tone="good">alliance partners</Badge>
                        ) : (
                          <Badge tone="bad">opponents</Badge>
                        )}
                      </span>
                      <span className="tnum">
                        {h.sameAlliance ? (
                          <span className="text-[var(--good)]">{fmtInt(h.ourTotal)} together</span>
                        ) : (
                          <span>
                            <span style={{ color: h.weWon ? "var(--good)" : "var(--text-dim)" }}>
                              {fmtInt(h.ourTotal)}
                            </span>{" "}
                            – {fmtInt(h.theirTotal)}
                          </span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-[var(--text-faint)]">
                  No shared matches yet this season.
                </p>
              )}
            </Card>
          )}
        </>
      ) : otherNum && otherNum !== TEAM_NUMBER ? (
        <Callout tone="warn">
          No FTCScout data found for team {otherNum} this season. Check the number.
        </Callout>
      ) : (
        <Callout>Enter a team number above to see a side-by-side comparison.</Callout>
      )}
    </div>
  );
}
