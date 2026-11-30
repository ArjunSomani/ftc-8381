import type { MatchScore } from "@/lib/ftcscout";
import { DEFAULT_THRESHOLDS, type RpThresholds } from "@/lib/scoring";
import { fmtInt } from "@/lib/format";

/** SWARM qualifying value = combined LEAVE + PARK (auto park + teleop park). */
function swarmValue(s: MatchScore): number {
  return (s.autoLeavePoints ?? 0) + (s.autoParkPoints ?? 0) + (s.dcParkPoints ?? 0);
}

interface Row {
  label: string;
  auto?: number | string;
  teleop?: number | string;
  tip?: string;
  strong?: boolean;
}

function buildRows(s: MatchScore): Row[] {
  return [
    {
      label: "LEAVE",
      auto: s.autoLeavePoints ?? 0,
      teleop: "—",
    },
    {
      label: "PARK",
      auto: s.autoParkPoints ?? 0,
      teleop: s.dcParkPoints ?? 0,
    },
    {
      label: `HIVE TIPS`,
      auto: `${s.autoHiveTips ?? 0} · ${fmtInt(s.autoHivePoints ?? 0)}`,
      teleop: `${s.dcHiveTips ?? 0} · ${fmtInt(s.dcHivePoints ?? 0)}`,
      tip: "TIPS × 20, plus elements left in the CELL (2 each). A TIP completed before TELEOP counts as AUTO.",
    },
    {
      label: "FLOWER",
      auto: "—",
      teleop: s.dcFlowerPoints ?? 0,
      tip: "Owned flowers score every element in the scoring volume, including the opponent's. NECTAR only in the last 60s.",
    },
    {
      label: "GARDEN",
      auto: "—",
      teleop: s.dcGardenPoints ?? 0,
    },
    {
      label: "Subtotal",
      auto: s.autoPoints ?? 0,
      teleop: s.dcPoints ?? 0,
      strong: true,
    },
  ];
}

function RpCheck({
  label,
  got,
  need,
  unit,
  achieved,
}: {
  label: string;
  got: number;
  need: number | null;
  unit: string;
  achieved: boolean;
}) {
  const missBy = need != null ? need - got : 0;
  return (
    <div className="flex items-center justify-between rounded-md border px-2.5 py-1.5 text-xs" style={{ background: "var(--bg-sunken)" }}>
      <span className="flex items-center gap-1.5">
        <span
          className="grid h-4 w-4 place-items-center rounded-full text-[9px] font-bold"
          style={{
            background: achieved ? "color-mix(in srgb, var(--good) 25%, transparent)" : "color-mix(in srgb, var(--bad) 18%, transparent)",
            color: achieved ? "var(--good)" : "var(--bad)",
          }}
        >
          {achieved ? "✓" : "✕"}
        </span>
        {label}
      </span>
      <span className="tnum text-[var(--text-dim)]">
        {need == null ? (
          <span className="text-[var(--text-faint)]">TBA threshold</span>
        ) : achieved ? (
          <span className="text-[var(--good)]">
            {got} of {need} {unit}
          </span>
        ) : (
          <span>
            {got} of {need} {unit} · <span className="text-[var(--bad)]">missed by {missBy}</span>
          </span>
        )}
      </span>
    </div>
  );
}

function AllianceColumn({
  score,
  alliance,
  thresholds,
}: {
  score: MatchScore;
  alliance: "Red" | "Blue";
  thresholds: RpThresholds;
}) {
  const rows = buildRows(score);
  const accent = alliance === "Red" ? "var(--bad)" : "var(--accent)";
  const sv = swarmValue(score);
  const tips = score.tips ?? 0;
  const foul = score.penaltyPointsByOpp ?? 0;

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-sm font-bold" style={{ color: accent }}>
          {alliance}
        </span>
        <span className="stat-figure text-2xl">{fmtInt(score.totalPoints ?? 0)}</span>
      </div>

      <table className="w-full text-sm">
        <thead>
          <tr className="text-[10px] uppercase tracking-wide text-[var(--text-faint)]">
            <th className="pb-1 text-left font-medium">Element</th>
            <th className="pb-1 text-right font-medium">Auto</th>
            <th className="pb-1 text-right font-medium">Teleop</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className={r.strong ? "border-t font-semibold" : ""}>
              <td className="py-1 text-left text-[var(--text-dim)]">{r.label}</td>
              <td className="py-1 text-right tnum">{r.auto}</td>
              <td className="py-1 text-right tnum">{r.teleop}</td>
            </tr>
          ))}
          {foul > 0 && (
            <tr className="text-[var(--text-faint)]">
              <td className="py-1 text-left">Foul credit (from opp.)</td>
              <td className="py-1 text-right tnum">—</td>
              <td className="py-1 text-right tnum">+{fmtInt(foul)}</td>
            </tr>
          )}
          <tr className="border-t font-bold">
            <td className="py-1 text-left">Total</td>
            <td colSpan={2} className="py-1 text-right tnum">
              {fmtInt(score.totalPoints ?? 0)}
              {foul > 0 && (
                <span className="ml-1 text-[10px] font-normal text-[var(--text-faint)]">
                  ({fmtInt(score.totalPointsNp ?? 0)} np)
                </span>
              )}
            </td>
          </tr>
        </tbody>
      </table>

      <div className="mt-3 space-y-1.5">
        <RpCheck
          label="SWARM"
          got={sv}
          need={thresholds.swarm}
          unit="pts"
          achieved={Boolean(score.swarmRp)}
        />
        <RpCheck
          label="POLLINATOR 1"
          got={tips}
          need={thresholds.pollinator1}
          unit="TIPS"
          achieved={Boolean(score.pollinator1Rp)}
        />
        <RpCheck
          label="POLLINATOR 2"
          got={tips}
          need={thresholds.pollinator2}
          unit="TIPS"
          achieved={Boolean(score.pollinator2Rp)}
        />
      </div>
    </div>
  );
}

export default function ScoreBreakdown({
  red,
  blue,
  thresholds = DEFAULT_THRESHOLDS,
}: {
  red: MatchScore;
  blue: MatchScore;
  thresholds?: RpThresholds;
}) {
  return (
    <div className="grid gap-6 sm:grid-cols-2">
      <AllianceColumn score={red} alliance="Red" thresholds={thresholds} />
      <AllianceColumn score={blue} alliance="Blue" thresholds={thresholds} />
    </div>
  );
}
