import { getOurEvents, getEventMeta, getEventTeamList } from "@/lib/loaders";
import { getLeagueMembers } from "@/lib/first";
import { PageHeader, Card, Callout, SectionTitle, Badge } from "@/components/ui";
import AdvancementSimulator from "@/components/AdvancementSimulator";
import { ADVANCEMENT_TIEBREAKERS } from "@/lib/advancement";
import { SLOT_CONFIG } from "@/config/slots";
import { CHAMPIONSHIP } from "@/lib/constants";

export const revalidate = 3600;
export const metadata = { title: "Advancement" };

/** Is this event one of the "entry-level" events that count for advancement? */
function classifyEvent(type: string | null | undefined): {
  entryLevel: boolean;
  label: string;
} {
  const t = (type ?? "").toLowerCase();
  if (t.includes("meet"))
    return { entryLevel: false, label: "League meet. No awards, nobody advances." };
  if (t.includes("championship"))
    return { entryLevel: false, label: "Regional Championship. Advances teams to Worlds." };
  if (t.includes("tournament") || t.includes("qualif") || t.includes("league"))
    return { entryLevel: true, label: "Entry-level event. This one counts for advancement." };
  return { entryLevel: false, label: type ?? "Event" };
}

// Our estimate of the points needed to advance from the LT (unofficial; scales with slots).
const ESTIMATED_CUTOFF = 18;

export default async function AdvancementPage() {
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

  // Default N for the simulator: the league-tournament field (all league teams).
  const defaultN = leagueSize;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Advancement tracker"
        subtitle="How many teams advance, where our points come from, and what it would take"
      />

      {/* Four categories */}
      <Card>
        <SectionTitle tip="Advancement points come from four sources (Table 4-1). Teams are ranked by total advancement points at each event; the top teams not already advanced take the slots.">
          The four point categories
        </SectionTitle>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              t: "Qualification",
              d: "Normal distribution by qual rank: 16 at rank 1 down to 2, via the InvERF formula.",
            },
            {
              t: "Alliance selection",
              d: "Lead #N → 21−N. Drafted (accepted) #N → 21−N. Not picked → 0.",
            },
            { t: "Playoff", d: "1st: 40 · 2nd: 20 · 3rd: 10 · 4th: 5." },
            {
              t: "Judged awards",
              d: "Inspire 60/30/15. All other eligible awards 12/6/3. Dean's List & some outreach don't count.",
            },
          ].map((c) => (
            <div key={c.t} className="rounded-lg border p-3" style={{ background: "var(--bg-sunken)" }}>
              <div className="text-sm font-semibold text-[var(--accent)]">{c.t}</div>
              <p className="mt-1 text-xs text-[var(--text-dim)]">{c.d}</p>
            </div>
          ))}
        </div>
      </Card>

      {/* Three-event rule */}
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
                {c.entryLevel ? (
                  <Badge tone="accent">counts</Badge>
                ) : (
                  <Badge>no advancement</Badge>
                )}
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

      {/* Simulator */}
      <Card>
        <SectionTitle tip="Drag the sliders and the qualification points recompute as you go. Add in alliance selection, a playoff finish, and awards to see the full total.">
          Advancement simulator
        </SectionTitle>
        <AdvancementSimulator
          defaultTeamCount={defaultN}
          cutoff={ESTIMATED_CUTOFF}
          cutoffLabel="estimated LT"
        />
      </Card>

      {/* Slots + tiebreakers */}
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
}
