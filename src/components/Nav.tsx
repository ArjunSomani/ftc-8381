"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import ThemeToggle from "./ThemeToggle";
import LoginButton from "./LoginButton";
import { TEAM_NUMBER } from "@/lib/constants";

const LINKS: { href: string; label: string }[] = [
  { href: "/", label: "Dashboard" },
  { href: "/matches", label: "Matches" },
  { href: "/stats", label: "Stats" },
  { href: "/league", label: "League" },
  { href: "/norcal", label: "NorCal" },
  { href: "/playbook", label: "Playbook" },
  { href: "/scouting", label: "Scouting" },
  { href: "/telemetry", label: "Telemetry" },
  { href: "/practice", label: "Practice" },
];

export default function Nav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <header
      className="sticky top-0 z-30 border-b backdrop-blur"
      style={{ background: "color-mix(in srgb, var(--bg) 85%, transparent)" }}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2.5 shrink-0" onClick={() => setOpen(false)}>
          <span
            className="grid h-8 w-8 place-items-center rounded-lg text-sm font-bold shadow-sm"
            style={{
              background: "linear-gradient(135deg, var(--accent-bright), var(--accent))",
              color: "var(--on-accent)",
              boxShadow: "0 2px 12px var(--glow)",
            }}
          >
            ⬡
          </span>
          <div className="leading-tight">
            <div className="text-sm font-bold tracking-tight">Team {TEAM_NUMBER}</div>
            <div className="text-[10px] uppercase tracking-wider text-[var(--text-faint)]">
              BIOBUZZ 2026–27
            </div>
          </div>
        </Link>

        <nav className="hidden items-center gap-0.5 lg:flex">
          {LINKS.map((l) => {
            const on = isActive(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                className="relative rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors hover:text-[var(--text)]"
                style={on ? { background: "var(--accent-soft)", color: "var(--accent)" } : { color: "var(--text-dim)" }}
              >
                {l.label}
                {on && (
                  <span
                    aria-hidden
                    className="absolute inset-x-2.5 -bottom-px h-0.5 rounded-full"
                    style={{ background: "linear-gradient(90deg, var(--accent), var(--honey-bright))" }}
                  />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <LoginButton />
          <ThemeToggle />
          <button
            className="rounded-md border px-2.5 py-1.5 text-sm lg:hidden"
            style={{ background: "var(--bg-elev)" }}
            onClick={() => setOpen((o) => !o)}
            aria-label="Menu"
          >
            {open ? "✕" : "☰"}
          </button>
        </div>
      </div>

      {open && (
        <nav className="grid grid-cols-2 gap-1 border-t px-4 py-3 lg:hidden">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              onClick={() => setOpen(false)}
              className="rounded-md px-3 py-2 text-sm font-medium"
              style={
                isActive(l.href)
                  ? { background: "var(--accent-soft)", color: "var(--accent)" }
                  : { color: "var(--text-dim)" }
              }
            >
              {l.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
