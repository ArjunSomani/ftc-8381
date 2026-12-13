"use client";

import { useState } from "react";
import { useAuth } from "./AuthProvider";

export default function LoginForm({ onSuccess, compact }: { onSuccess?: () => void; compact?: boolean }) {
  const { login } = useAuth();
  const [pass, setPass] = useState("");
  const [err, setErr] = useState("");

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!pass.trim()) {
          setErr("Enter the team password.");
          return;
        }
        const res = login(pass);
        if (!res.ok) {
          setErr("Wrong password.");
          return;
        }
        setErr("");
        onSuccess?.();
      }}
      className="space-y-2"
    >
      <input
        type="password"
        value={pass}
        onChange={(e) => setPass(e.target.value)}
        placeholder="Team password"
        className="w-full rounded-md border bg-[var(--bg)] px-3 py-2 text-sm"
        autoComplete="current-password"
        autoFocus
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
