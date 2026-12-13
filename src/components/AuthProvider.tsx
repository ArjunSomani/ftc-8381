"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { checkPassword, readAuth, writeAuth, resolveRosterName } from "@/lib/auth";

export type LoginResult = { ok: true } | { ok: false; reason: "name" | "password" };

interface AuthContextValue {
  /** Logged-in member name, or null when signed out. */
  name: string | null;
  /** True once we have read persisted auth (avoids a flash of the lock screen). */
  ready: boolean;
  /** Attempt login; returns ok, or the reason it failed. */
  login: (name: string, password: string) => LoginResult;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [name, setName] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const existing = readAuth();
    // Re-check stored logins against the current roster so an old or renamed
    // entry can't bypass the allowlist.
    const canonical = existing ? resolveRosterName(existing.name) : null;
    if (canonical) {
      setName(canonical);
      if (canonical !== existing!.name) writeAuth({ name: canonical });
    } else if (existing) {
      writeAuth(null);
    }
    setReady(true);
  }, []);

  const login = useCallback((candidateName: string, password: string): LoginResult => {
    const canonical = resolveRosterName(candidateName);
    if (!canonical) return { ok: false, reason: "name" };
    if (!checkPassword(password)) return { ok: false, reason: "password" };
    writeAuth({ name: canonical });
    setName(canonical);
    return { ok: true };
  }, []);

  const logout = useCallback(() => {
    writeAuth(null);
    setName(null);
  }, []);

  return <AuthContext.Provider value={{ name, ready, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
