"use client";

import { useEffect, useState } from "react";

export default function Countdown({ iso }: { iso: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  if (now == null) return <span className="tnum text-[var(--text-faint)]">—</span>;
  const target = Date.parse(iso);
  const diff = target - now;
  if (Number.isNaN(target)) return null;

  if (diff <= 0) return <span className="tnum font-semibold text-[var(--good)]">now / in progress</span>;

  const d = Math.floor(diff / 86400000);
  const h = Math.floor((diff % 86400000) / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  const parts = d > 0 ? `${d}d ${h}h ${m}m` : h > 0 ? `${h}h ${m}m ${s}s` : `${m}m ${s}s`;
  return <span className="tnum font-semibold text-[var(--accent)]">{parts}</span>;
}
