import Link from "next/link";
import { PageHeader, Card, Callout, SectionTitle, Badge, Stat } from "@/components/ui";
import TeamLink from "@/components/TeamLink";
import NorcalBoard from "@/components/norcal/NorcalBoard";
import { getNorcalLeaderboard, ourNorcalStanding, getNorcalChampionship } from "@/lib/norcal";
import { REGION_NAME, TEAM_NUMBER } from "@/lib/constants";
import { fmtDate } from "@/lib/format";

export const revalidate = 3600;
export const metadata = { title: "NorCal" };

export default async function NorcalPage() {
  const board = getNorcalLeaderboard();
  const us = ourNorcalStanding();
  const champ = await getNorcalChampionship();

  const total = board.teams.length;
  const median = board.teams[Math.floor(total / 2)]?.opr ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={`${REGION_NAME} region`}
        title="NorCal"
        subtitle="Where 8381 stands across the whole region, and the road to the NorCal Regional Championship"
      />

      {/* At-a-glance */}
      <Card>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat
            label="Our NorCal rank"
            value={us ? `#${us.norcalRank}` : "-"}
            sub={us ? `of ${total} teams` : "no season stats yet"}
            tone="accent"
            big
          />
          <Stat label="Our OPR" value={us ? us.opr.toFixed(1) : "-"} sub={us ? `world #${us.worldRank}` : undefined} />
          <Stat label="NorCal teams ranked" value={total} sub="with 2026-27 stats" />
          <Stat label="Region median OPR" value={median.toFixed(1)} sub="midpoint team" />
        </div>
      </Card>

      {/* Region leaderboard (interactive) */}
      <NorcalBoard board={board} />

      {/* Championship */}
      <Card>
        <SectionTitle
          right={
            champ ? (
              champ.hasField ? (
                <Badge tone="good">results in</Badge>
              ) : champ.published ? (
                <Badge tone="warn">published</Badge>
              ) : (
                <Badge>scheduled</Badge>
              )
            ) : undefined
          }
        >
          NorCal Regional Championship
        </SectionTitle>

        {!champ ? (
          <p className="text-sm text-[var(--text-faint)]">
            Couldn&apos;t reach FTCScout for the championship details right now. This section fills in
            automatically once the feed is back.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat label="Event" value={champ.name} />
              <Stat label="Dates" value={`${fmtDate(champ.start)}`} sub={champ.end ? `to ${fmtDate(champ.end)}` : undefined} />
              <Stat label="Location" value={champ.city && champ.city !== "TBD" ? champ.city : "TBD"} sub={champ.venue ?? undefined} />
              <Stat label="Field" value={champ.hasField ? `${champ.standings.length} teams` : "not set"} />
            </div>

            {champ.hasField ? (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-[var(--text-faint)]">
                    <tr className="border-b">
                      <th className="px-2 py-1.5 text-left font-semibold">Rank</th>
                      <th className="px-2 py-1.5 text-left font-semibold">Team</th>
                      <th className="tnum px-2 py-1.5 text-left font-semibold">RP</th>
                      <th className="tnum px-2 py-1.5 text-left font-semibold">W-L-T</th>
                    </tr>
                  </thead>
                  <tbody>
                    {champ.standings.map((s) => (
                      <tr key={s.team} className="border-b border-[var(--border,rgba(255,255,255,0.06))]" style={s.team === TEAM_NUMBER ? { background: "var(--accent-soft)" } : undefined}>
                        <td className="tnum px-2 py-1.5">{s.rank ?? "-"}</td>
                        <td className="px-2 py-1.5"><TeamLink team={s.team} /></td>
                        <td className="tnum px-2 py-1.5">{s.rp != null ? s.rp.toFixed(2) : "-"}</td>
                        <td className="tnum px-2 py-1.5 text-[var(--text-dim)]">{s.wins}-{s.losses}-{s.ties}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Callout title="Field not set yet">
                The championship is scheduled for <strong>{fmtDate(champ.start)}</strong>
                {champ.end ? <> to <strong>{fmtDate(champ.end)}</strong></> : null}. The qualifying field
                and standings haven&apos;t been posted yet; this page will fill in the team list,
                rankings, and results automatically once they do. Until then, use the region leaderboard
                above to scout likely contenders, and the{" "}
                <Link href="/scouting" className="text-[var(--accent)] underline">
                  NorCal scouting tab
                </Link>{" "}
                to log notes on any team in the region.
              </Callout>
            )}

            {champ.liveStreamURL && (
              <a href={champ.liveStreamURL} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent)]">
                ▶ Watch the championship stream
              </a>
            )}
          </>
        )}
      </Card>

      <p className="text-[11px] text-[var(--text-faint)]">
        Leaderboard is a periodically refreshed snapshot from FTCScout (region USCANO); championship
        details are pulled live. OPR and rankings are FTCScout metrics, not official FIRST standings.
      </p>
    </div>
  );
}
