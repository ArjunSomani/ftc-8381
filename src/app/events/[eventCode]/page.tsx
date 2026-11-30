import Link from "next/link";
import { notFound } from "next/navigation";
import { getEventMeta, getEventTeamList, getEventMatchList } from "@/lib/loaders";
import { getEventRankings, getEventAwards, getEventAlliances } from "@/lib/first";
import { TEAM_NUMBER } from "@/lib/constants";
import { PageHeader, Card, Callout, SectionTitle, Badge } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { teamMatches } from "@/lib/matches";
import MatchRow from "@/components/MatchRow";

export const revalidate = 60;

export async function generateMetadata({ params }: { params: Promise<{ eventCode: string }> }) {
  const { eventCode } = await params;
  const meta = await getEventMeta(eventCode);
  return { title: meta?.name ?? eventCode };
}

export default async function EventPage({ params }: { params: Promise<{ eventCode: string }> }) {
  const { eventCode } = await params;
  const [meta, teams, matches, rankings, awards, alliances] = await Promise.all([
    getEventMeta(eventCode),
    getEventTeamList(eventCode),
    getEventMatchList(eventCode),
    getEventRankings(eventCode),
    getEventAwards(eventCode),
    getEventAlliances(eventCode),
  ]);
  if (!meta) notFound();

  const ourViews = teamMatches(matches ?? [], TEAM_NUMBER).sort((a, b) => a.matchId - b.matchId);
  const sortedTeams = (teams ?? [])
    .slice()
    .sort((a, b) => (a.stats?.rank ?? 999) - (b.stats?.rank ?? 999));

  return (
    <div className="space-y-5">
      <div>
        <Link href="/events" className="text-xs font-semibold text-[var(--accent)]">
          ← All events
        </Link>
      </div>
      <PageHeader
        title={meta.name}
        subtitle={
          <>
            {fmtDate(meta.start)} · {meta.venue}
            {meta.city ? `, ${meta.city}` : ""} · {meta.type}
            {meta.ongoing && <Badge tone="good"> live</Badge>}
          </>
        }
      />

      {/* Our matches at this event */}
      <Card>
        <SectionTitle
          right={
            <Link href={`/matches?event=${eventCode}`} className="text-xs font-semibold text-[var(--accent)]">
              Filter log →
            </Link>
          }
        >
          Team {TEAM_NUMBER} at this event
        </SectionTitle>
        {ourViews.length > 0 ? (
          <div className="space-y-2">
            {ourViews.map((v) => (
              <MatchRow key={v.matchId} view={v} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-[var(--text-faint)]">No matches for {TEAM_NUMBER} here yet.</p>
        )}
      </Card>

      {/* Rankings */}
      <Card>
        <SectionTitle right={rankings.ok ? <Badge tone="accent">official</Badge> : undefined}>
          Rankings
        </SectionTitle>
        {sortedTeams.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-sm">
              <thead>
                <tr className="text-[10px] uppercase tracking-wide text-[var(--text-faint)]">
                  <th className="pb-2 text-left font-medium">#</th>
                  <th className="pb-2 text-left font-medium">Team</th>
                  <th className="pb-2 text-right font-medium">RP</th>
                  <th className="pb-2 text-right font-medium">W–L–T</th>
                </tr>
              </thead>
              <tbody>
                {sortedTeams.map((t) => {
                  const isUs = t.teamNumber === TEAM_NUMBER;
                  return (
                    <tr key={t.teamNumber} className="border-t" style={isUs ? { background: "var(--accent-soft)" } : undefined}>
                      <td className="py-1.5 text-left tnum font-semibold">{t.stats?.rank ?? "—"}</td>
                      <td className="py-1.5 text-left">
                        <span className={`tnum ${isUs ? "font-bold text-[var(--accent)]" : ""}`}>
                          {t.teamNumber}
                        </span>
                      </td>
                      <td className="py-1.5 text-right tnum">{t.stats?.rp?.toFixed(1) ?? "—"}</td>
                      <td className="py-1.5 text-right tnum text-[var(--text-dim)]">
                        {t.stats?.wins ?? 0}–{t.stats?.losses ?? 0}–{t.stats?.ties ?? 0}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-[var(--text-faint)]">Rankings not available yet.</p>
        )}
      </Card>

      {/* Alliances + awards (official API) */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <SectionTitle right={alliances.ok ? <Badge tone="accent">official</Badge> : undefined}>
            Playoff alliances
          </SectionTitle>
          {alliances.ok && alliances.data.alliances && alliances.data.alliances.length > 0 ? (
            <div className="space-y-1.5 text-sm">
              {alliances.data.alliances.map((a) => (
                <div key={a.number} className="flex justify-between rounded-md border px-2.5 py-1.5" style={{ background: "var(--bg-sunken)" }}>
                  <span className="font-semibold">Alliance {a.number}</span>
                  <span className="tnum text-[var(--text-dim)]">
                    {[a.captain, a.round1, a.round2].filter(Boolean).join(" · ")}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[var(--text-faint)]">
              {alliances.ok || alliances.reason !== "no-credentials"
                ? "No alliance selection (meets have no playoffs)."
                : "Requires FIRST API key."}
            </p>
          )}
        </Card>
        <Card>
          <SectionTitle right={awards.ok ? <Badge tone="accent">official</Badge> : undefined}>
            Awards
          </SectionTitle>
          {awards.ok && awards.data.awards && awards.data.awards.length > 0 ? (
            <div className="space-y-1 text-sm">
              {awards.data.awards.map((a, i) => (
                <div key={i} className="flex justify-between">
                  <span className="text-[var(--text-dim)]">{a.name ?? a.fullName}</span>
                  <span className="tnum">{a.teamNumber ?? a.person ?? ""}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[var(--text-faint)]">
              {awards.ok || awards.reason !== "no-credentials"
                ? "No awards (meets award nothing)."
                : "Requires FIRST API key."}
            </p>
          )}
        </Card>
      </div>

      {meta.type?.toLowerCase().includes("meet") && (
        <Callout>
          This is a league meet — no playoffs, no awards, and no team advances. Your top 10 meet
          matches carry forward into league-tournament seeding.
        </Callout>
      )}
    </div>
  );
}
