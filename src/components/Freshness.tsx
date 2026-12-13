"use client";

import { useEffect, useState } from "react";
import { freshness } from "@/lib/format";

/**
 * "Updated X ago" indicator. Hydrates on the client so the relative time is
 * accurate without caching a stale string in the server render.
 */
export default function Freshness({ at, live = false }: { at: number; live?: boolean }) {
  // The page is ISR-cached, so `at` and any string we compute at render time are
  // baked into HTML that a client may load minutes later. Computing the relative
  // time during SSR / the first client render would therefore mismatch and throw
  // a hydration error, so we only show it after mount (where it is also kept live).
  const [mounted, setMounted] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    setMounted(true);
    const id = setInterval(() => tick((t) => t + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-faint)]">
      <span
        className={`h-1.5 w-1.5 rounded-full ${live ? "live-dot" : ""}`}
        style={{ background: live ? "var(--good)" : "var(--text-faint)" }}
      />
      {mounted ? `updated ${freshness(at)}` : "updated"}
    </span>
  );
}
