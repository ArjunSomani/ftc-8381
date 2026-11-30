"use client";

import { useEffect, useState } from "react";
import { freshness } from "@/lib/format";

/**
 * "Updated X ago" indicator. Hydrates on the client so the relative time is
 * accurate without caching a stale string in the server render.
 */
export default function Freshness({ at, live = false }: { at: number; live?: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((t) => t + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-faint)]">
      <span
        className={`h-1.5 w-1.5 rounded-full ${live ? "live-dot" : ""}`}
        style={{ background: live ? "var(--good)" : "var(--text-faint)" }}
      />
      updated {freshness(at)}
    </span>
  );
}
