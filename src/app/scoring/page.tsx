import { PageHeader, Card, SectionTitle, Callout, InfoTip } from "@/components/ui";
import MatchCalculator from "@/components/MatchCalculator";
import { SCORING_TABLE } from "@/lib/scoring";
import { SEASON_PRESENTER } from "@/lib/constants";

export const revalidate = 86400;
export const metadata = { title: "Scoring" };

export default function ScoringPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="BIOBUZZ scoring"
        subtitle={`${SEASON_PRESENTER} — every scoring action, with an interactive calculator`}
      />

      <Card>
        <SectionTitle tip="30s AUTO → 8s transition (no powered movement) → 2:00 TELEOP. A HIVE TIP completed before TELEOP is assessed as AUTO.">
          Point values (Table 10-2)
        </SectionTitle>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="text-[10px] uppercase tracking-wide text-[var(--text-faint)]">
                <th className="pb-2 text-left font-medium">Achievement</th>
                <th className="pb-2 text-right font-medium">Auto</th>
                <th className="pb-2 text-right font-medium">Teleop</th>
                <th className="pb-2 text-right font-medium">RP</th>
              </tr>
            </thead>
            <tbody>
              {SCORING_TABLE.map((r) => (
                <tr key={r.achievement} className="border-t align-top">
                  <td className="py-2 text-left">
                    <span className="inline-flex items-center gap-1 font-medium">
                      {r.achievement}
                      {r.note && <InfoTip text={r.note} />}
                    </span>
                  </td>
                  <td className="py-2 text-right tnum">{r.auto}</td>
                  <td className="py-2 text-right tnum">{r.teleop}</td>
                  <td className="py-2 text-right tnum font-semibold text-[var(--accent)]">{r.rp}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Callout title="RP thresholds (Table 10-3)">
          SWARM: 16 points (LEAVE+PARK) · POLLINATOR 1: 4 TIPS · POLLINATOR 2: 7 TIPS — at Regional
          and all other events. FIRST Championship values are <strong className="text-[var(--text)]">TBA</strong> in
          Team Updates. Premier Events may set their own.
        </Callout>
        <Callout title="Fouls credit the opponent" tone="warn">
          Minor foul = 5 pts, Major foul = 20 pts, <strong className="text-[var(--text)]">added to the other alliance</strong> (not
          deducted). A posted score can include points nobody earned — which is exactly why NP-OPR
          (excluding fouls) matters. A red card = disqualification (0 points, 0 RP).
        </Callout>
      </div>

      <Card>
        <SectionTitle tip="Enter what happened for each alliance; get match points, foul credit, and RP for both. Thresholds are editable.">
          Interactive match calculator
        </SectionTitle>
        <MatchCalculator />
      </Card>

      <Card elevated={false}>
        <SectionTitle>Mechanics worth knowing</SectionTitle>
        <ul className="space-y-1.5 text-sm text-[var(--text-dim)]">
          <li>• Each HIVE TIP earns 20 points and unlocks +1 NECTAR; all remaining NECTAR releases at 1:00.</li>
          <li>• Owned FLOWER (highest NECTAR) scores every element in the volume — including the opponent&apos;s. Max single flower ≈ 21.</li>
          <li>• NECTAR may only be scored into FLOWERS in the last 60 seconds (G410); POLLEN has no such restriction.</li>
          <li>• The same robot can earn both AUTO PARK and TELEOP PARK.</li>
          <li>• Scoring is done by human volunteers — expect occasional corrections after an event posts.</li>
        </ul>
      </Card>
    </div>
  );
}
