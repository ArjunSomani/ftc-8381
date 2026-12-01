import Link from "next/link";
import { getOurEvents, getEventMeta } from "@/lib/loaders";
import { PageHeader, Card, Badge, Callout } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { EVENT_CODES, CHAMPIONSHIP } from "@/lib/constants";

export const revalidate = 86400;
export const metadata = { title: "Events" };

export default async function EventsPage() {
  const events = await getOurEvents();
  const metas = await Promise.all((events ?? []).map((e) => getEventMeta(e.eventCode)));

  const rows = (events ?? []).map((e, i) => ({ e, meta: metas[i] }));
  // Sort by start date ascending.
  rows.sort((a, b) => (a.meta?.start ?? "").localeCompare(b.meta?.start ?? ""));

  const known = new Set(rows.map((r) => r.e.eventCode));

  return (
    <div className="space-y-5">
      <PageHeader title="Season schedule" subtitle="Events played and upcoming" />

      {rows.length > 0 ? (
        <div className="space-y-3">
          {rows.map(({ e, meta }) => {
            const played = meta?.finished || (e.stats?.qualMatchesPlayed ?? 0) > 0;
            return (
              <Link
                key={e.eventCode}
                href={`/events/${e.eventCode}`}
                className="block rounded-xl border p-4 transition-colors hover:border-[var(--accent)]"
                style={{ background: "var(--bg-elev)" }}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{meta?.name ?? e.eventCode}</span>
                      {meta?.ongoing ? (
                        <Badge tone="good">live</Badge>
                      ) : played ? (
                        <Badge>complete</Badge>
                      ) : (
                        <Badge tone="accent">upcoming</Badge>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-[var(--text-faint)]">
                      {fmtDate(meta?.start)} · {meta?.venue ?? ""}
                      {meta?.city ? `, ${meta.city}` : ""} · {meta?.type ?? ""}
                    </div>
                  </div>
                  {played && e.stats && (
                    <div className="text-right text-sm">
                      <div className="tnum font-semibold">
                        Rank {e.stats.rank ?? "–"}
                      </div>
                      <div className="text-xs text-[var(--text-faint)]">
                        {e.stats.wins}–{e.stats.losses}–{e.stats.ties}
                      </div>
                    </div>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <Callout tone="warn">No events registered yet for this season.</Callout>
      )}

      {!known.has(EVENT_CODES.norcalChampionship) && (
        <Callout>
          Still out on the horizon: the{" "}
          <strong className="text-[var(--text)]">NorCal Regional Championship</strong>{" "}
          (<code>{EVENT_CODES.norcalChampionship}</code>), where teams punch their ticket to Worlds in{" "}
          {CHAMPIONSHIP.city}, {CHAMPIONSHIP.dates}.
        </Callout>
      )}
    </div>
  );
}
