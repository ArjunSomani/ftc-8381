"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { checkPassword, readAuth, writeAuth } from "@/lib/auth";

interface AuthContextValue {
  /** Logged-in member name, or null when signed out. */
  name: string | null;
  /** True once we have read persisted auth (avoids a flash of the lock screen). */
  ready: boolean;
  /** Attempt login; returns true on success. */
  login: (name: string, password: string) => boolean;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [name, setName] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const existing = readAuth();
    if (existing) setName(existing.name);
    setReady(true);
  }, []);

  const login = useCallback((candidateName: string, password: string) => {
    const trimmed = candidateName.trim();
    if (!trimmed || !checkPassword(password)) return false;
    writeAuth({ name: trimmed });
    setName(trimmed);
    return true;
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
