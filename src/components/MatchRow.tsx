import Link from "next/link";
import type { TeamMatchView } from "@/lib/matches";
import { Badge } from "./ui";
import TeamLink from "./TeamLink";
import { fmtInt } from "@/lib/format";

/** Compute RP earned by our alliance in this match from the score flags. */
function ourRp(v: TeamMatchView): { total: number } {
  const s = v.ourScore;
  if (!s || !v.played) return { total: 0 };
  let total = 0;
  if (v.result === "win") total += 3;
  else if (v.result === "tie") total += 1;
  if (s.swarmRp) total += 1;
  if (s.pollinator1Rp) total += 1;
  if (s.pollinator2Rp) total += 1;
  return { total };
}

/** A comma-separated list of clickable team numbers. */
function TeamList({ teams }: { teams: number[] }) {
  if (teams.length === 0) return <span className="text-[var(--text-faint)]">–</span>;
  return (
    <>
      {teams.map((t, i) => (
        <span key={t}>
          {i > 0 && <span className="text-[var(--text-faint)]">, </span>}
          <TeamLink team={t} className="hover:text-[var(--accent)]" />
        </span>
      ))}
    </>
  );
}

export default function MatchRow({ view: v }: { view: TeamMatchView }) {
  const rp = ourRp(v);
  const resultTone =
    v.result === "win" ? "good" : v.result === "loss" ? "bad" : v.result === "tie" ? "warn" : "default";
  const resultLabel =
    v.result === "win" ? "W" : v.result === "loss" ? "L" : v.result === "tie" ? "T" : "–";

  const href = `/matches/${v.eventCode}/${v.matchId}`;

  return (
    <div
      className="flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors hover:border-[var(--accent)]"
      style={{ background: "var(--bg-sunken)" }}
    >
      {/* Result chip → match detail */}
      <Link
        href={href}
        aria-label={`Match ${v.matchId} detail`}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-sm font-bold"
        style={{
          background:
            resultTone === "good"
              ? "color-mix(in srgb, var(--good) 20%, transparent)"
              : resultTone === "bad"
                ? "color-mix(in srgb, var(--bad) 20%, transparent)"
                : "var(--bg-elev)",
          color:
            resultTone === "good" ? "var(--good)" : resultTone === "bad" ? "var(--bad)" : "var(--text-dim)",
        }}
      >
        {resultLabel}
      </Link>

      {/* Match + teams */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-sm">
          <Link href={href} className="font-semibold hover:text-[var(--accent)]">
            {v.level} {v.matchId}
          </Link>
          <Badge tone={v.alliance === "Red" ? "bad" : "accent"}>{v.alliance}</Badge>
          {v.surrogate && <Badge tone="warn">surrogate</Badge>}
          {v.dq && <Badge tone="bad">DQ</Badge>}
        </div>
        <div className="mt-0.5 truncate text-xs text-[var(--text-faint)]">
          w/ <TeamList teams={v.partners} /> · vs <TeamList teams={v.opponents} />
        </div>
      </div>

      {/* Score → match detail */}
      <Link href={href} className="shrink-0 text-right">
        {v.played ? (
          <>
            <div className="tnum text-base font-bold">
              <span style={{ color: v.result === "win" ? "var(--good)" : "var(--text)" }}>
                {fmtInt(v.ourTotal)}
              </span>
              <span className="mx-1 text-[var(--text-faint)]">–</span>
              <span className="text-[var(--text-dim)]">{fmtInt(v.oppTotal)}</span>
            </div>
            <div className="mt-0.5 flex items-center justify-end gap-1">
              <span className="tnum text-[11px] font-semibold text-[var(--accent)]">+{rp.total} RP</span>
            </div>
          </>
        ) : (
          <span className="text-xs text-[var(--text-faint)]">upcoming</span>
        )}
      </Link>
    </div>
  );
}
