import Link from "next/link";
import type { ReactNode } from "react";
import InfoTip from "./InfoTip";

export function Card({
  children,
  className = "",
  elevated = true,
}: {
  children: ReactNode;
  className?: string;
  elevated?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border p-4 sm:p-5 ${className}`}
      style={{
        background: elevated ? "var(--bg-elev)" : "var(--bg-sunken)",
        boxShadow: elevated ? "var(--shadow-sm)" : undefined,
      }}
    >
      {children}
    </div>
  );
}

export function SectionTitle({
  children,
  tip,
  right,
}: {
  children: ReactNode;
  tip?: string;
  right?: ReactNode;
}) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-faint)]">
        {children}
        {tip && <InfoTip text={tip} />}
      </h2>
      {right}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  eyebrow,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  eyebrow?: string;
  children?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        {eyebrow ? (
          <div className="eyebrow mb-1.5">{eyebrow}</div>
        ) : (
          <div className="accent-rule mb-2.5" aria-hidden />
        )}
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-[var(--text-dim)]">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

export function Stat({
  label,
  value,
  sub,
  tone = "default",
  tip,
  big = false,
}: {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "default" | "good" | "bad" | "accent";
  tip?: string;
  big?: boolean;
}) {
  const color =
    tone === "good"
      ? "var(--good)"
      : tone === "bad"
        ? "var(--bad)"
        : tone === "accent"
          ? "var(--accent)"
          : "var(--text)";
  return (
    <div>
      <div className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-[var(--text-faint)]">
        {label}
        {tip && <InfoTip text={tip} />}
      </div>
      <div
        className={`stat-figure ${big ? "text-4xl sm:text-5xl" : "text-2xl sm:text-3xl"}`}
        style={{ color }}
      >
        {value}
      </div>
      {sub && <div className="mt-0.5 text-xs text-[var(--text-dim)]">{sub}</div>}
    </div>
  );
}

export function Badge({
  children,
  tone = "default",
}: {
  children: ReactNode;
  tone?: "default" | "good" | "bad" | "warn" | "accent";
}) {
  const styles: Record<string, { bg: string; fg: string }> = {
    default: { bg: "var(--bg-sunken)", fg: "var(--text-dim)" },
    good: { bg: "color-mix(in srgb, var(--good) 16%, transparent)", fg: "var(--good)" },
    bad: { bg: "color-mix(in srgb, var(--bad) 16%, transparent)", fg: "var(--bad)" },
    warn: { bg: "color-mix(in srgb, var(--warn) 16%, transparent)", fg: "var(--warn)" },
    accent: { bg: "var(--accent-soft)", fg: "var(--accent)" },
  };
  const s = styles[tone];
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tnum"
      style={{ background: s.bg, color: s.fg }}
    >
      {children}
    </span>
  );
}

export function Callout({
  children,
  tone = "default",
  title,
}: {
  children: ReactNode;
  tone?: "default" | "warn" | "good";
  title?: string;
}) {
  const c =
    tone === "warn" ? "var(--warn)" : tone === "good" ? "var(--good)" : "var(--accent)";
  const bg =
    tone === "default"
      ? "var(--bg-sunken)"
      : `color-mix(in srgb, ${c} 9%, var(--bg-elev))`;
  return (
    <div
      className="rounded-xl border-l-[3px] px-4 py-3 text-sm text-[var(--text-dim)]"
      style={{ background: bg, borderLeftColor: c, boxShadow: "var(--shadow-sm)" }}
    >
      {title && <div className="mb-1 font-semibold text-[var(--text)]">{title}</div>}
      {children}
    </div>
  );
}

export function NavCard({
  href,
  title,
  desc,
}: {
  href: string;
  title: string;
  desc: string;
}) {
  return (
    <Link
      href={href}
      className="group lift relative overflow-hidden rounded-xl border p-4 hover:border-[var(--accent)]"
      style={{ background: "var(--bg-elev)", boxShadow: "var(--shadow-sm)" }}
    >
      {/* accent edge that lights up on hover */}
      <span
        aria-hidden
        className="absolute inset-x-0 top-0 h-0.5 origin-left scale-x-0 transition-transform duration-200 group-hover:scale-x-100"
        style={{ background: "linear-gradient(90deg, var(--accent), var(--honey-bright))" }}
      />
      <div className="flex items-center justify-between">
        <span className="font-semibold">{title}</span>
        <span className="text-[var(--text-faint)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent)]">
          →
        </span>
      </div>
      <p className="mt-1 text-sm text-[var(--text-dim)]">{desc}</p>
    </Link>
  );
}

export { InfoTip };
