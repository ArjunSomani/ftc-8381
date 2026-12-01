import {
  getOurQuickStats,
  getOurEvents,
  getAllTeamMatches,
  getOurMatchViews,
  getComponentOprLookup,
  oprForMatches,
} from "@/lib/loaders";
import { TEAM_NUMBER, SEASON } from "@/lib/constants";
import { PageHeader, Card, Stat, SectionTitle, Callout, Badge } from "@/components/ui";
import { BarSet, PercentileBar, TrendChart } from "@/components/charts";
import { fmt, fmtInt, percentile, signed, pct } from "@/lib/format";
import { consistency, isQual } from "@/lib/matches";
import { backtest, calibrateScale } from "@/lib/predict";
import { DEFAULT_THRESHOLDS } from "@/lib/scoring";
import type { Match } from "@/lib/ftcscout";

export const revalidate = 3600;
export const metadata = { title: "Stats" };

function ourOpr(matches: Match[]) {
  const { all, np } = oprForMatches(matches);
  return {
    opr: all.opr.get(TEAM_NUMBER) ?? null,
    npOpr: np.opr.get(TEAM_NUMBER) ?? null,
    dpr: all.dpr.get(TEAM_NUMBER) ?? null,
    ccwm: all.ccwm.get(TEAM_NUMBER) ?? null,
    n: all.observations,
  };
}

export default async function StatsPage() {
  const [qs, events, allMatches, views, oprLookup] = await Promise.all([
    getOurQuickStats(),
    getOurEvents(),
    getAllTeamMatches(),
    getOurMatchViews(),
    getComponentOprLookup(),
  ]);

  // Prediction model backtest on all played matches at our events.
  const scale = calibrateScale(allMatches);
  const bt = backtest(allMatches, oprLookup, scale);

  // Scopes for our own OPR computation.
  const leagueMatches = allMatches.filter(
    (m) => isQual(m), // all current entry-level events are league meets (quals)
  );
  const playedViews = views.filter((v) => v.played && !v.surrogate);
  const lastNIds = new Set(playedViews.slice(0, 5).map((v) => `${v.eventCode}-${v.matchId}`));
  const lastNMatches = allMatches.filter((m) => lastNIds.has(`${m.eventCode}-${m.id}`));

  const scopes = [
    { key: "All matches", data: ourOpr(allMatches) },
    { key: "League only", data: ourOpr(leagueMatches) },
    { key: "Last 5", data: ourOpr(lastNMatches) },
  ];

  const worldCount = qs?.count ?? null;

  // Per-element averages, summed/averaged across events.
  const totalPlayed = events?.reduce((a, e) => a + (e.stats?.qualMatchesPlayed ?? 0), 0) ?? 0;
  const sumAvg = (pick: (b: NonNullable<NonNullable<typeof events>[number]["stats"]>["avg"]) => number) =>
    (events ?? []).reduce((a, e) => {
      const n = e.stats?.qualMatchesPlayed ?? 0;
      return a + pick(e.stats?.avg) * n;
    }, 0) / (totalPlayed || 1);

  const avgTips = sumAvg((b) => b?.tips ?? 0);
  const avgAutoHive = sumAvg((b) => b?.autoHivePoints ?? 0);
  const avgDcHive = sumAvg((b) => b?.dcHivePoints ?? 0);
  const avgFlower = sumAvg((b) => b?.dcFlowerPoints ?? 0);
  const avgGarden = sumAvg((b) => b?.dcGardenPoints ?? 0);
  const avgAutoLeave = sumAvg((b) => b?.autoLeavePoints ?? 0);
  const avgAutoPark = sumAvg((b) => b?.autoParkPoints ?? 0);
  const avgDcPark = sumAvg((b) => b?.dcParkPoints ?? 0);

  const cons = consistency(playedViews);

  // OPR over time: one point per event.
  const trend = (events ?? [])
    .map((e) => ({ label: e.eventCode.replace(/^USCANO/, ""), value: e.stats?.opr?.totalPoints ?? 0 }))
    .filter((p) => p.value > 0);

  const fourOpr = qs
    ? [
        { label: "Total OPR", value: qs.tot.value, rank: qs.tot.rank, tone: "accent" as const },
        { label: "Auto OPR", value: qs.auto.value, rank: qs.auto.rank, tone: "accent" as const },
        { label: "Teleop OPR", value: qs.dc.value, rank: qs.dc.rank, tone: "accent" as const },
        { label: "Endgame OPR", value: qs.eg.value, rank: qs.eg.rank, tone: "bad" as const },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Statistical deep dive"
        subtitle={`Season ${SEASON} · OPR components, our own least-squares ratings, and consistency`}
      />

      <Callout>
        <strong className="text-[var(--text)]">New to OPR?</strong> It&apos;s an estimate of how many
        points a team adds to its alliance in a match, worked out by fitting every alliance&apos;s
        score back to the two teams that scored it. Handy as a single number, but don&apos;t lean on
        it too hard: it assumes contributions just add up, and it&apos;s jumpy when there aren&apos;t
        many matches to go on.
      </Callout>

      {/* FTCScout's four OPRs */}
      <Card>
        <SectionTitle
          right={<Badge tone="accent">FTCScout</Badge>}
          tip="FTCScout's season-best OPR, split four ways, with worldwide rank."
        >
          Season OPR
        </SectionTitle>
        {qs ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {fourOpr.map((o) => (
              <div key={o.label}>
                <Stat
                  label={o.label}
                  value={fmt(o.value)}
                  tone={o.tone}
                  sub={worldCount ? `#${fmtInt(o.rank)} of ${fmtInt(worldCount)}` : undefined}
                />
                {worldCount && (
                  <div className="mt-2">
                    <PercentileBar percentile={percentile(o.rank, worldCount)} />
                    <div className="mt-1 text-[10px] text-[var(--text-faint)]">
                      {Math.round(percentile(o.rank, worldCount))}th pct worldwide
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-[var(--text-faint)]">Stats unavailable.</p>
        )}
      </Card>

      {/* Our own computed OPR, scoped */}
      <Card>
        <SectionTitle
          right={<Badge>computed here</Badge>}
          tip="We solve OPR ourselves so we can scope it. NP-OPR drops foul points. CCWM is how much you tip the winning margin. DPR is a rough defense read, which doesn't mean much in a 2v2 game."
        >
          Our own OPR, by scope
        </SectionTitle>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[460px] text-sm">
            <thead>
              <tr className="text-[10px] uppercase tracking-wide text-[var(--text-faint)]">
                <th className="pb-2 text-left font-medium">Scope</th>
                <th className="pb-2 text-right font-medium">OPR</th>
                <th className="pb-2 text-right font-medium">NP-OPR</th>
                <th className="pb-2 text-right font-medium">DPR</th>
                <th className="pb-2 text-right font-medium">CCWM</th>
                <th className="pb-2 text-right font-medium">obs</th>
              </tr>
            </thead>
            <tbody>
              {scopes.map((s) => (
                <tr key={s.key} className="border-t">
                  <td className="py-2 text-left font-medium">{s.key}</td>
                  <td className="py-2 text-right tnum font-semibold">{fmt(s.data.opr)}</td>
                  <td className="py-2 text-right tnum">{fmt(s.data.npOpr)}</td>
                  <td className="py-2 text-right tnum text-[var(--text-dim)]">{fmt(s.data.dpr)}</td>
                  <td className="py-2 text-right tnum">{signed(s.data.ccwm)}</td>
                  <td className="py-2 text-right tnum text-[var(--text-faint)]">{s.data.n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-[var(--text-faint)]">
          Our all-matches number should land close to FTCScout&apos;s {qs ? fmt(qs.tot.value) : "–"}.
          Small gaps are just scope and a bit of smoothing.
        </p>
      </Card>

      {/* OPR over time + consistency */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <SectionTitle tip="Event-scoped total OPR, one point per event.">OPR over time</SectionTitle>
          <TrendChart points={trend} />
        </Card>
        <Card>
          <SectionTitle tip="Floor and ceiling are the 10th and 90th percentile match scores. For planning they tell you more than the average: they're the bad night and the good night.">
            Consistency
          </SectionTitle>
          <div className="grid grid-cols-2 gap-4">
            <Stat label="Mean score" value={fmt(cons.mean, 0)} sub={`${cons.n} matches`} />
            <Stat label="Std. dev" value={fmt(cons.stdev, 1)} sub="match-to-match" />
            <Stat label="Floor (10th)" value={fmt(cons.floor, 0)} tone="bad" />
            <Stat label="Ceiling (90th)" value={fmt(cons.ceiling, 0)} tone="good" />
          </div>
        </Card>
      </div>

      {/* Prediction model backtest */}
      <Card>
        <SectionTitle tip="We predict an alliance's score by adding up its teams' component OPRs, then turn the gap into a win chance with a curve tuned on real BIOBUZZ margins. The numbers below are how it did on matches that already happened.">
          How good is the prediction model?
        </SectionTitle>
        {bt.n > 0 ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat
              label="Accuracy"
              value={pct(bt.accuracy * 100, 0)}
              sub={`${bt.correct}/${bt.n} winners`}
              tone={bt.accuracy >= 0.7 ? "good" : "default"}
            />
            <Stat label="Brier score" value={fmt(bt.brier, 3)} sub="lower is better · 0.25 = coin flip" />
            <Stat label="Score MAE" value={fmt(bt.scoreMae, 1)} sub="pts per alliance" />
            <Stat label="Logistic scale" value={fmt(scale, 1)} sub="calibrated from margins" />
          </div>
        ) : (
          <p className="text-sm text-[var(--text-faint)]">
            Not enough completed matches to backtest yet.
          </p>
        )}
        <p className="mt-3 text-[11px] text-[var(--text-faint)]">
          Our endgame OPR is only around the {qs ? Math.round(percentile(qs.eg.rank, qs.count)) : "21"}th
          percentile, so SWARM (LEAVE + PARK ≥ {DEFAULT_THRESHOLDS.swarm}) is the RP we should chase.
          It&apos;s worth as much as a win, and it&apos;s the number the model watches.
        </p>
      </Card>

      {/* Per-element averages */}
      <Card>
        <SectionTitle tip="Average per qualification match, across all events.">
          Per-element averages
        </SectionTitle>
        <div className="grid gap-6 sm:grid-cols-2">
          <BarSet
            bars={[
              { label: "TIPS / match", value: avgTips, max: 8, tone: "accent" },
              { label: "Auto HIVE pts", value: avgAutoHive, tone: "accent" },
              { label: "Teleop HIVE pts", value: avgDcHive, tone: "accent" },
              { label: "FLOWER pts", value: avgFlower, tone: "dim" },
              { label: "GARDEN pts", value: avgGarden, tone: "dim" },
            ]}
          />
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-faint)]">
              LEAVE / PARK consistency
            </div>
            <BarSet
              bars={[
                { label: "Auto LEAVE pts", value: avgAutoLeave, max: 6, tone: "good" },
                { label: "Auto PARK pts", value: avgAutoPark, max: 10, tone: "good" },
                { label: "Teleop PARK pts", value: avgDcPark, max: 10, tone: "good" },
              ]}
            />
            <p className="mt-3 text-[11px] text-[var(--text-faint)]">
              LEAVE and PARK together are what earn SWARM (16 points). Since our endgame is thin,
              nailing PARK every match is the cheapest RP we can grab.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
