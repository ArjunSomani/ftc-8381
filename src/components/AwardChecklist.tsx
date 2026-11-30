"use client";

import { useEffect, useState } from "react";
import type { AwardDef } from "@/lib/awards";

/** Per-item judging-prep checklist, persisted per-viewer in localStorage. */
export default function AwardChecklist({ award }: { award: AwardDef }) {
  const storeKey = `award-prep:${award.name}`;
  const [checked, setChecked] = useState<Record<number, boolean>>({});

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storeKey);
      if (raw) setChecked(JSON.parse(raw));
    } catch {}
  }, [storeKey]);

  const toggle = (i: number) => {
    setChecked((prev) => {
      const next = { ...prev, [i]: !prev[i] };
      try {
        localStorage.setItem(storeKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const done = award.checklist.filter((_, i) => checked[i]).length;

  return (
    <div className="mt-2">
      <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-faint)]">
        Judging prep · {done}/{award.checklist.length}
      </div>
      <ul className="space-y-1">
        {award.checklist.map((item, i) => (
          <li key={i}>
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={Boolean(checked[i])}
                onChange={() => toggle(i)}
                className="mt-0.5 accent-[var(--accent)]"
              />
              <span className={checked[i] ? "text-[var(--text-faint)] line-through" : "text-[var(--text-dim)]"}>
                {item}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
