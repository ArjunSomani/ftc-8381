"use client";

import { useEffect, useState } from "react";

type Mode = "light" | "dark" | "system";

export default function ThemeToggle() {
  const [mode, setMode] = useState<Mode>("system");

  useEffect(() => {
    const saved = (localStorage.getItem("theme") as Mode) || "system";
    setMode(saved);
  }, []);

  function apply(next: Mode) {
    setMode(next);
    try {
      localStorage.setItem("theme", next);
    } catch {}
    const root = document.documentElement;
    if (next === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", next);
  }

  const cycle = () => apply(mode === "dark" ? "light" : mode === "light" ? "system" : "dark");

  const label = mode === "dark" ? "Dark" : mode === "light" ? "Light" : "Auto";
  const icon = mode === "dark" ? "◑" : mode === "light" ? "○" : "◐";

  return (
    <button
      onClick={cycle}
      className="flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium text-[var(--text-dim)] transition-colors hover:text-[var(--text)]"
      style={{ background: "var(--bg-elev)" }}
      title={`Theme: ${label} (click to change)`}
      aria-label={`Theme: ${label}`}
    >
      <span className="text-sm">{icon}</span>
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}
