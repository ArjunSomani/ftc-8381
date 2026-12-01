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
        subtitle={`Every way to score in ${SEASON_PRESENTER}, plus a calculator to play with`}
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
          At Regional and regular events: SWARM needs 16 points of LEAVE+PARK, POLLINATOR 1 needs 4
          TIPS, POLLINATOR 2 needs 7. Worlds values are still{" "}
          <strong className="text-[var(--text)]">TBA</strong> in Team Updates, and Premier Events can
          set their own.
        </Callout>
        <Callout title="Fouls go to the other alliance" tone="warn">
          A minor foul hands the other alliance 5 points, a major foul 20. It&apos;s added to their
          score, not taken off yours, so a final score can include points nobody actually earned.
          That&apos;s the whole reason NP-OPR (which ignores fouls) is worth tracking. A red card is a
          DQ: 0 points, 0 RP.
        </Callout>
      </div>

      <Card>
        <SectionTitle tip="Enter what happened for each alliance; get match points, foul credit, and RP for both. Thresholds are editable.">
          Interactive match calculator
        </SectionTitle>
        <MatchCalculator />
      </Card>

      <Card elevated={false}>
        <SectionTitle>Good to know</SectionTitle>
        <ul className="space-y-1.5 text-sm text-[var(--text-dim)]">
          <li>• Each HIVE TIP is 20 points and frees up one more NECTAR; the rest of the NECTAR drops at 1:00.</li>
          <li>• Whoever owns a FLOWER (most NECTAR) scores every element in it, your opponent&apos;s included. A single flower tops out around 21.</li>
          <li>• NECTAR only counts in FLOWERS during the last 60 seconds (G410). POLLEN can go in any time.</li>
          <li>• One robot can earn both AUTO PARK and TELEOP PARK.</li>
          <li>• Humans do the scoring, so numbers sometimes get corrected after an event posts.</li>
        </ul>
      </Card>
    </div>
  );
}
