import Link from "next/link";
import { getOurMatchViews, getOurEvents, getComponentOprLookup, getAllTeamMatches } from "@/lib/loaders";
import { PageHeader, Card, Callout, SectionTitle } from "@/components/ui";
import MatchRow from "@/components/MatchRow";
import Freshness from "@/components/Freshness";
import { predictMatch, calibrateScale } from "@/lib/predict";
import { DEFAULT_THRESHOLDS } from "@/lib/scoring";
import { TEAM_NUMBER } from "@/lib/constants";
import { pct } from "@/lib/format";

export const revalidate = 60;
export const metadata = { title: "Matches" };

type Search = { event?: string; result?: string };

export default async function MatchesPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const sp = await searchParams;
  const [views, events] = await Promise.all([getOurMatchViews(), getOurEvents()]);

  const eventCodes = Array.from(new Set(views.map((v) => v.eventCode)));
  const filtered = views.filter((v) => {
    if (sp.event && v.eventCode !== sp.event) return false;
    if (sp.result === "win" && v.result !== "win") return false;
    if (sp.result === "loss" && v.result !== "loss") return false;
    if (sp.result === "upcoming" && v.played) return false;
    return true;
  });

  const played = filtered.filter((v) => v.played);
  const wins = played.filter((v) => v.result === "win").length;
  const surrogates = views.filter((v) => v.surrogate).length;

  // Predictions for upcoming scheduled matches.
  const upcomingViews = views
    .filter((v) => !v.played)
    .sort((a, b) => {
      const ta = a.scheduledStartTime ? Date.parse(a.scheduledStartTime) : Infinity;
      const tb = b.scheduledStartTime ? Date.parse(b.scheduledStartTime) : Infinity;
      return ta - tb;
    })
    .slice(0, 6);
  let predictions: {
    view: (typeof upcomingViews)[number];
    ourWinProb: number;
    swarm: number;
    poll1: number;
  }[] = [];
  if (upcomingViews.length > 0) {
    const [lookup, allMatches] = await Promise.all([
      getComponentOprLookup(),
      getAllTeamMatches(),
    ]);
    const scale = calibrateScale(allMatches);
    predictions = upcomingViews.map((v) => {
      const ourTeams = v.alliance === "Red" ? [TEAM_NUMBER, ...v.partners] : v.opponents;
      const redTeams = v.alliance === "Red" ? [TEAM_NUMBER, ...v.partners] : v.opponents;
      const blueTeams = v.alliance === "Blue" ? [TEAM_NUMBER, ...v.partners] : v.opponents;
      const p = predictMatch(redTeams, blueTeams, lookup, scale, DEFAULT_THRESHOLDS);
      const ours = v.alliance === "Red" ? p.red : p.blue;
      const ourWinProb = v.alliance === "Red" ? p.redWinProb : 1 - p.redWinProb;
      void ourTeams;
      return { view: v, ourWinProb, swarm: ours.swarmProb, poll1: ours.pollinator1Prob };
    });
  }

  const chip = (label: string, params: Search, active: boolean) => {
    const q = new URLSearchParams();
    if (params.event) q.set("event", params.event);
    if (params.result) q.set("result", params.result);
    const href = q.toString() ? `/matches?${q}` : "/matches";
    return (
      <Link
        key={label + JSON.stringify(params)}
        href={href}
        className="rounded-full border px-3 py-1 text-xs font-medium transition-colors"
        style={
          active
            ? { background: "var(--accent)", color: "var(--on-accent)", borderColor: "var(--accent)" }
            : { background: "var(--bg-elev)", color: "var(--text-dim)" }
        }
      >
        {label}
      </Link>
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Match log"
        subtitle={`${played.length} played · ${wins} wins${surrogates ? ` · ${surrogates} surrogate` : ""}`}
      >
        <Freshness at={Date.now()} live />
      </PageHeader>

      {/* Filters */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-faint)]">
            Event
          </span>
          {chip("All", { result: sp.result }, !sp.event)}
          {eventCodes.map((c) =>
            chip(c, { event: c, result: sp.result }, sp.event === c),
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-faint)]">
            Result
          </span>
          {chip("All", { event: sp.event }, !sp.result)}
          {chip("Wins", { event: sp.event, result: "win" }, sp.result === "win")}
          {chip("Losses", { event: sp.event, result: "loss" }, sp.result === "loss")}
          {chip("Upcoming", { event: sp.event, result: "upcoming" }, sp.result === "upcoming")}
        </div>
      </div>

      {predictions.length > 0 && !sp.result && (
        <Card>
          <SectionTitle tip="Win chance comes from the OPR gap between the two alliances; SWARM and POLLINATOR 1 from our side's expected LEAVE+PARK and TIPS. They're just estimates. The Stats page shows how the model has done so far.">
            Match predictions
          </SectionTitle>
          <div className="space-y-2">
            {predictions.map((p) => (
              <div
                key={`${p.view.eventCode}-${p.view.matchId}`}
                className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm"
                style={{ background: "var(--bg-sunken)" }}
              >
                <div className="min-w-0">
                  <span className="font-semibold">
                    {p.view.level} {p.view.matchId}
                  </span>
                  <span className="ml-2 text-xs text-[var(--text-faint)]">
                    vs <span className="tnum">{p.view.opponents.join(", ")}</span>
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-3 text-xs">
                  <span className="tnum">
                    Win{" "}
                    <span
                      className="font-bold"
                      style={{ color: p.ourWinProb >= 0.5 ? "var(--good)" : "var(--bad)" }}
                    >
                      {pct(p.ourWinProb * 100, 0)}
                    </span>
                  </span>
                  <span className="tnum text-[var(--text-dim)]">SWARM {pct(p.swarm * 100, 0)}</span>
                  <span className="tnum text-[var(--text-dim)]">POLL 1 {pct(p.poll1 * 100, 0)}</span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {filtered.length > 0 ? (
        <div className="space-y-2">
          {filtered.map((v) => (
            <MatchRow key={`${v.eventCode}-${v.matchId}`} view={v} />
          ))}
        </div>
      ) : (
        <Card>
          <p className="text-sm text-[var(--text-faint)]">No matches match these filters.</p>
        </Card>
      )}

      {surrogates > 0 && (
        <Callout>
          Surrogate matches are marked as such and left out of every stat here. They don&apos;t count
          toward the standings.
        </Callout>
      )}

      {views.length === 0 && (
        <Callout tone="warn">
          No matches found yet. They appear here once an event posts its schedule and results.
        </Callout>
      )}
    </div>
  );
}
