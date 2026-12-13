"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "./AuthProvider";
import LoginForm from "./LoginForm";

export default function LoginButton() {
  const { authed, ready, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  if (!ready) return null;

  if (authed) {
    return (
      <button
        onClick={logout}
        className="rounded-md border px-2.5 py-1.5 text-sm"
        style={{ background: "var(--bg-elev)" }}
      >
        Log out
      </button>
    );
  }

  return (
    <div className="relative" ref={wrapRef}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="rounded-md px-2.5 py-1.5 text-sm font-semibold"
        style={{ background: "var(--accent)", color: "var(--on-accent)" }}
      >
        Log in
      </button>
      {open && (
        <div
          className="absolute right-0 z-40 mt-2 w-64 rounded-xl border p-3 shadow-lg"
          style={{ background: "var(--bg-elev)" }}
        >
          <p className="mb-2 text-xs text-[var(--text-dim)]">Team login unlocks scouting, telemetry, and practice.</p>
          <LoginForm compact onSuccess={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}
