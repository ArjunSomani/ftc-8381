"use client";

import { useEffect, useState, type ReactNode } from "react";

export interface TabSection {
  id: string;
  label: string;
  content: ReactNode;
}

/**
 * Tabbed container. All panels are rendered (so server-fetched content is in the
 * HTML and there is no layout shift); inactive ones are hidden. The active tab
 * syncs with the URL hash so sections can be deep-linked (e.g. /playbook#awards),
 * but the first render always matches the server (first tab) to avoid a
 * hydration mismatch, then adjusts to the hash after mount.
 */
export default function SectionTabs({ sections }: { sections: TabSection[] }) {
  const [active, setActive] = useState(sections[0]?.id);

  useEffect(() => {
    const fromHash = () => {
      const h = window.location.hash.replace(/^#/, "");
      if (h && sections.some((s) => s.id === h)) setActive(h);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, [sections]);

  const select = (id: string) => {
    setActive(id);
    if (typeof history !== "undefined") history.replaceState(null, "", `#${id}`);
  };

  return (
    <div className="space-y-5">
      <div
        role="tablist"
        aria-label="Sections"
        className="flex flex-wrap gap-1 rounded-xl border p-1"
        style={{ background: "var(--bg-elev)" }}
      >
        {sections.map((s) => {
          const on = s.id === active;
          return (
            <button
              key={s.id}
              role="tab"
              aria-selected={on}
              onClick={() => select(s.id)}
              className="rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors"
              style={
                on
                  ? { background: "var(--accent)", color: "var(--on-accent,#fff)" }
                  : { color: "var(--text-dim)" }
              }
            >
              {s.label}
            </button>
          );
        })}
      </div>

      {sections.map((s) => (
        <div key={s.id} role="tabpanel" hidden={s.id !== active}>
          {s.content}
        </div>
      ))}
    </div>
  );
}
