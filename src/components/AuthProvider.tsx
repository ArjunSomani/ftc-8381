"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { checkPassword, readAuthed, writeAuthed } from "@/lib/auth";

export type LoginResult = { ok: true } | { ok: false; reason: "password" };

interface AuthContextValue {
  /** True when the team password has been entered on this device. */
  authed: boolean;
  /** True once we have read persisted auth (avoids a flash of the lock screen). */
  ready: boolean;
  /** Attempt login with the team password; returns ok, or the reason it failed. */
  login: (password: string) => LoginResult;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [authed, setAuthed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setAuthed(readAuthed());
    setReady(true);
  }, []);

  const login = useCallback((password: string): LoginResult => {
    if (!checkPassword(password)) return { ok: false, reason: "password" };
    writeAuthed(true);
    setAuthed(true);
    return { ok: true };
  }, []);

  const logout = useCallback(() => {
    writeAuthed(false);
    setAuthed(false);
  }, []);

  return <AuthContext.Provider value={{ authed, ready, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
