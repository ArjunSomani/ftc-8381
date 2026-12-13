"use client";

import { useState } from "react";
import { useAuth } from "./AuthProvider";
import { TEAM_ROSTER } from "@/lib/auth";

export default function LoginForm({ onSuccess, compact }: { onSuccess?: () => void; compact?: boolean }) {
  const { login } = useAuth();
  const [name, setName] = useState("");
  const [pass, setPass] = useState("");
  const [err, setErr] = useState("");

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) {
          setErr("Enter your name.");
          return;
        }
        const res = login(name, pass);
        if (!res.ok) {
          setErr(res.reason === "name" ? "That name isn't on the team roster." : "Wrong password.");
          return;
        }
        setErr("");
        onSuccess?.();
      }}
      className="space-y-2"
    >
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Your full name"
        list="team-roster"
        className="w-full rounded-md border bg-[var(--bg)] px-3 py-2 text-sm"
        autoComplete="name"
      />
      <datalist id="team-roster">
        {TEAM_ROSTER.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <input
        type="password"
        value={pass}
        onChange={(e) => setPass(e.target.value)}
        placeholder="Team password"
        className="w-full rounded-md border bg-[var(--bg)] px-3 py-2 text-sm"
        autoComplete="current-password"
      />
      {err && <p className="text-xs text-[var(--bad,#ef6f6c)]">{err}</p>}
      <button
        type="submit"
        className="w-full rounded-md px-3 py-2 text-sm font-semibold"
        style={{ background: "var(--accent)", color: "var(--on-accent,#fff)" }}
      >
        Log in
      </button>
      {!compact && (
        <p className="text-[11px] text-[var(--text-faint)]">
          Team members only. This unlocks scouting, telemetry, and driver practice on this device.
        </p>
      )}
    </form>
  );
}
