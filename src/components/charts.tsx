/**
 * Hand-rolled SVG charts — server-renderable so primary stat pages work with
 * JavaScript disabled. Kept deliberately small; no charting library on the
 * critical path.
 */

export function Sparkline({
  values,
  width = 160,
  height = 40,
  stroke = "var(--accent)",
  fill = true,
}: {
  values: number[];
  width?: number;
  height?: number;
  stroke?: string;
  fill?: boolean;
}) {
  if (values.length === 0)
    return <div className="text-xs text-[var(--text-faint)]">No data yet</div>;
  const pad = 3;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const n = values.length;
  const x = (i: number) => (n === 1 ? width / 2 : pad + (i / (n - 1)) * (width - 2 * pad));
  const y = (v: number) => pad + (1 - (v - min) / span) * (height - 2 * pad);
  const pts = values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  const area = `${pad},${height - pad} ${pts} ${width - pad},${height - pad}`;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
      {fill && <polygon points={area} fill={stroke} opacity={0.12} />}
      <polyline points={pts} fill="none" stroke={stroke} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {values.map((v, i) => (
        <circle key={i} cx={x(i)} cy={y(v)} r={n <= 12 ? 2.5 : 0} fill={stroke} />
      ))}
    </svg>
  );
}

export interface Bar {
  label: string;
  value: number;
  max?: number;
  tone?: "accent" | "good" | "bad" | "dim";
  sub?: string;
}

export function BarSet({ bars, showValue = true }: { bars: Bar[]; showValue?: boolean }) {
  const globalMax = Math.max(...bars.map((b) => b.max ?? b.value), 1);
  const color = (t?: Bar["tone"]) =>
    t === "good"
      ? "var(--good)"
      : t === "bad"
        ? "var(--bad)"
        : t === "dim"
          ? "var(--text-faint)"
          : "var(--accent)";
  return (
    <div className="space-y-2.5">
      {bars.map((b) => {
        const max = b.max ?? globalMax;
        const w = Math.max(0, Math.min(100, (b.value / max) * 100));
        return (
          <div key={b.label}>
            <div className="mb-1 flex items-baseline justify-between text-xs">
              <span className="text-[var(--text-dim)]">{b.label}</span>
              {showValue && (
                <span className="tnum font-semibold" style={{ color: color(b.tone) }}>
                  {b.value.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                  {b.sub && <span className="ml-1 font-normal text-[var(--text-faint)]">{b.sub}</span>}
                </span>
              )}
            </div>
            <div className="h-2 overflow-hidden rounded-full" style={{ background: "var(--bg-sunken)" }}>
              <div
                className="h-full rounded-full"
                style={{ width: `${w}%`, background: color(b.tone) }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** A horizontal marker showing where a value sits on a 0–100 percentile axis. */
export function PercentileBar({ percentile }: { percentile: number }) {
  const p = Math.max(0, Math.min(100, percentile));
  return (
    <div className="relative h-2 rounded-full" style={{ background: "var(--bg-sunken)" }}>
      <div
        className="h-full rounded-full"
        style={{
          width: `${p}%`,
          background: "linear-gradient(90deg, var(--bad), var(--warn), var(--good))",
        }}
      />
      <div
        className="absolute top-1/2 h-3.5 w-1 -translate-y-1/2 rounded-full"
        style={{ left: `calc(${p}% - 2px)`, background: "var(--text)" }}
      />
    </div>
  );
}

/** Multi-point line chart for OPR-over-time (one point per event). */
export function TrendChart({
  points,
  width = 520,
  height = 160,
}: {
  points: { label: string; value: number }[];
  width?: number;
  height?: number;
}) {
  if (points.length === 0)
    return <div className="text-sm text-[var(--text-faint)]">No events played yet.</div>;
  const padX = 36;
  const padY = 20;
  const vals = points.map((p) => p.value);
  const min = Math.min(...vals, 0);
  const max = Math.max(...vals) * 1.1 || 1;
  const span = max - min || 1;
  const n = points.length;
  const x = (i: number) => (n === 1 ? width / 2 : padX + (i / (n - 1)) * (width - padX - 12));
  const y = (v: number) => padY + (1 - (v - min) / span) * (height - 2 * padY);
  const line = points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ");
  const ticks = [min, min + span / 2, max];

  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} className="max-w-full">
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={padX} x2={width - 12} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={1} />
          <text x={4} y={y(t) + 3} fontSize={10} fill="var(--text-faint)" className="tnum">
            {t.toFixed(0)}
          </text>
        </g>
      ))}
      <polyline points={line} fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeLinejoin="round" />
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(p.value)} r={3.5} fill="var(--accent)" />
          <text x={x(i)} y={height - 4} fontSize={10} fill="var(--text-faint)" textAnchor="middle">
            {p.label}
          </text>
        </g>
      ))}
    </svg>
  );
}
