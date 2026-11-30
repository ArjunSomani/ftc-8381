import Link from "next/link";
import { getOurMatchViews, getOurEvents } from "@/lib/loaders";
import { PageHeader, Card, Callout } from "@/components/ui";
import MatchRow from "@/components/MatchRow";
import Freshness from "@/components/Freshness";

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
            ? { background: "var(--accent)", color: "#1c1810", borderColor: "var(--accent)" }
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
          Surrogate matches are flagged and excluded from all ranking aggregates and OPR — they do
          not count toward standings.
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
