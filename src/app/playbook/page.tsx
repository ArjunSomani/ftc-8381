import { getOurEvents, getEventMeta } from "@/lib/loaders";
import { getLeagueMembers } from "@/lib/first";
import { PageHeader, Card, Callout, SectionTitle, Badge, InfoTip } from "@/components/ui";
import SectionTabs from "@/components/SectionTabs";
import AdvancementSimulator from "@/components/AdvancementSimulator";
import AwardChecklist from "@/components/AwardChecklist";
import MatchCalculator from "@/components/MatchCalculator";
import { ADVANCEMENT_TIEBREAKERS } from "@/lib/advancement";
import { SLOT_CONFIG } from "@/config/slots";
import { CHAMPIONSHIP, SEASON_PRESENTER } from "@/lib/constants";
import { SCORING_TABLE } from "@/lib/scoring";
import {
  AWARDS,
  NON_ADVANCEMENT_AWARDS,
  CATEGORY_LABEL,
  CATEGORY_NOTE,
  type AwardCategory,
} from "@/lib/awards";

export const revalidate = 3600;
export const metadata = { title: "Playbook" };

/** Is this event one of the "entry-level" events that count for advancement? */
function classifyEvent(type: string | null | undefined): { entryLevel: boolean; label: string } {
  const t = (type ?? "").toLowerCase();
  if (t.includes("meet")) return { entryLevel: false, label: "League meet. No awards, nobody advances." };
  if (t.includes("championship")) return { entryLevel: false, label: "Regional Championship. Advances teams to Worlds." };
  if (t.includes("tournament") || t.includes("qualif") || t.includes("league"))
    return { entryLevel: true, label: "Entry-level event. This one counts for advancement." };
  return { entryLevel: false, label: type ?? "Event" };
}

// Our estimate of the points needed to advance from the LT (unofficial; scales with slots).
const ESTIMATED_CUTOFF = 18;
const AWARD_ORDER: AwardCategory[] = ["Inspire", "MCI", "Team Attributes", "Think", "Standalone"];

export default async function PlaybookPage() {
  const events = await getOurEvents();
  const metas = await Promise.all((events ?? []).map((e) => getEventMeta(e.eventCode)));
  const members = await getLeagueMembers();
  const leagueSize = members.ok ? members.data.members.length : 15;

  const classified = (events ?? []).map((e, i) => ({
    event: e,
    meta: metas[i],
    ...classifyEvent(metas[i]?.type),
  }));
  const entryLevelUsed = classified.filter((c) => c.entryLevel).length;

  // --- SCORING ---------------------------------------------------------------
  const scoring = (
    <div className="space-y-6">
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

  // --- AWARDS ----------------------------------------------------------------
  const awards = (
    <div className="space-y-6">
      <Callout title="What the awards are worth">
        Inspire is the big one: <strong className="text-[var(--text)]">60 / 30 / 15</strong> points for
        1st, 2nd, 3rd. Nothing else comes close. Every other Team Judged Award is worth{" "}
        <strong className="text-[var(--text)]">12 / 6 / 3</strong>.
      </Callout>

      {AWARD_ORDER.map((cat) => {
        const list = AWARDS.filter((a) => a.category === cat);
        if (list.length === 0) return null;
        return (
          <div key={cat}>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold">{CATEGORY_LABEL[cat]}</h2>
              <span className="text-xs text-[var(--text-faint)]">{CATEGORY_NOTE[cat]}</span>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {list.map((a) => (
                <Card key={a.name}>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold">{a.name}</h3>
                    <div className="flex shrink-0 gap-1">
                      {a.optional && <Badge>optional</Badge>}
                      <Badge tone="accent">
                        {a.points[0]}/{a.points[1]}/{a.points[2]}
                      </Badge>
                    </div>
                  </div>
                  <p className="mt-1.5 text-sm text-[var(--text-dim)]">{a.criteria}</p>
                  <AwardChecklist award={a} />
                </Card>
              ))}
            </div>
          </div>
        );
      })}

      <Card elevated={false}>
        <SectionTitle tip="These don't give team advancement points, which matters when you're working out the simulator math.">
          Not Team Judged Awards (no advancement points)
        </SectionTitle>
        <ul className="space-y-2 text-sm">
          {NON_ADVANCEMENT_AWARDS.map((a) => (
            <li key={a.name}>
              <span className="font-semibold text-[var(--text)]">{a.name}</span>
              <span className="text-[var(--text-dim)]">: {a.note}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Callout>
        Award counts available at an event scale with the number of participating teams (Table 6-1).
        At smaller events only one MCI award (Innovate, Control, <em>or</em> Design) may be given.
      </Callout>
    </div>
  );

  // --- ADVANCEMENT -----------------------------------------------------------
  const advancement = (
    <div className="space-y-6">
      <Card>
        <SectionTitle tip="Advancement points come from four sources (Table 4-1). Teams are ranked by total advancement points at each event; the top teams not already advanced take the slots.">
          The four point categories
        </SectionTitle>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { t: "Qualification", d: "Normal distribution by qual rank: 16 at rank 1 down to 2, via the InvERF formula." },
            { t: "Alliance selection", d: "Lead #N → 21−N. Drafted (accepted) #N → 21−N. Not picked → 0." },
            { t: "Playoff", d: "1st: 40 · 2nd: 20 · 3rd: 10 · 4th: 5." },
            { t: "Judged awards", d: "Inspire 60/30/15. All other eligible awards 12/6/3. Dean's List & some outreach don't count." },
          ].map((c) => (
            <div key={c.t} className="rounded-lg border p-3" style={{ background: "var(--bg-sunken)" }}>
              <div className="text-sm font-semibold text-[var(--accent)]">{c.t}</div>
              <p className="mt-1 text-xs text-[var(--text-dim)]">{c.d}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <SectionTitle tip="Teams advance only from their first three chronological entry-level events (QTs and LTs). Later events are allowed but advancement-irrelevant. League meets are NOT entry-level events.">
          The three-event rule
        </SectionTitle>
        <div className="mb-3 flex items-center gap-2">
          <span className="stat-figure text-2xl text-[var(--accent)]">{entryLevelUsed}</span>
          <span className="text-sm text-[var(--text-dim)]">of 3 entry-level events used</span>
        </div>
        {classified.length > 0 ? (
          <div className="space-y-2">
            {classified.map((c) => (
              <div
                key={c.event.eventCode}
                className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm"
                style={{ background: "var(--bg-sunken)" }}
              >
                <div>
                  <span className="font-medium">{c.meta?.name ?? c.event.eventCode}</span>
                  <div className="text-xs text-[var(--text-faint)]">{c.label}</div>
                </div>
                {c.entryLevel ? <Badge tone="accent">counts</Badge> : <Badge>no advancement</Badge>}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-[var(--text-faint)]">No events on the schedule yet.</p>
        )}
        <Callout>
          Because we&apos;re a league team, everything comes down to the{" "}
          <strong className="text-[var(--text)]">League Tournament</strong>, and every league team is
          in it. The meets only set your seed (your best 10 matches carry over). They don&apos;t hand
          out awards or advance anyone.
        </Callout>
      </Card>

      <Card>
        <SectionTitle tip="Drag the sliders and the qualification points recompute as you go. Add in alliance selection, a playoff finish, and awards to see the full total.">
          Advancement simulator
        </SectionTitle>
        <AdvancementSimulator defaultTeamCount={leagueSize} cutoff={ESTIMATED_CUTOFF} cutoffLabel="estimated LT" />
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <SectionTitle>Slot allocation</SectionTitle>
          {!SLOT_CONFIG.official && (
            <div className="mb-3">
              <Badge tone="warn">unofficial · set manually</Badge>
            </div>
          )}
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-[var(--text-dim)]">League tournament slots</span>
              <span className="tnum font-semibold">{SLOT_CONFIG.leagueTournamentSlots}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-dim)]">NorCal total slots</span>
              <span className="tnum font-semibold">{SLOT_CONFIG.norcalTotalSlots}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-dim)]">Reserved FIRST Championship</span>
              <span className="tnum font-semibold">{SLOT_CONFIG.reservedChampionshipSlots}</span>
            </div>
          </div>
          <p className="mt-3 text-[11px] text-[var(--text-faint)]">{SLOT_CONFIG.note}</p>
          <p className="mt-2 text-[11px] text-[var(--text-faint)]">
            FIRST Championship 2027: {CHAMPIONSHIP.city}, {CHAMPIONSHIP.dates}.
          </p>
        </Card>

        <Card>
          <SectionTitle tip="When advancement points tie, these break it, in order.">
            Tiebreakers (Table 4-2)
          </SectionTitle>
          <ol className="space-y-1 text-sm text-[var(--text-dim)]">
            {ADVANCEMENT_TIEBREAKERS.map((t, i) => (
              <li key={i} className="flex gap-2">
                <span className="tnum text-[var(--text-faint)]">{i + 1}.</span>
                <span>{t}</span>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Playbook"
        subtitle={`Scoring, judged awards and advancement for ${SEASON_PRESENTER}`}
      />
      <SectionTabs
        sections={[
          { id: "scoring", label: "Scoring", content: scoring },
          { id: "awards", label: "Awards", content: awards },
          { id: "advancement", label: "Advancement", content: advancement },
        ]}
      />
    </div>
  );
}
