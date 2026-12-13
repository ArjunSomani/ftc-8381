"use client";

import type { ReactNode } from "react";
import { Card, SectionTitle } from "@/components/ui";
import { useAuth } from "./AuthProvider";
import LoginForm from "./LoginForm";

// Gate any member-only content. Shows a lock screen with a login form until the
// visitor is signed in, then renders the children. Used as a full-page gate
// (scouting, telemetry, practice) and inline (the match-page telemetry embed).
export default function RequireLogin({
  children,
  title = "Team members only",
  blurb = "Log in with your name and the team password to view this.",
}: {
  children: ReactNode;
  title?: string;
  blurb?: string;
}) {
  const { name, ready } = useAuth();

  if (!ready) {
    return <div className="py-10 text-center text-sm text-[var(--text-faint)]">Loading…</div>;
  }

  if (!name) {
    return (
      <Card className="mx-auto max-w-sm">
        <SectionTitle>{title}</SectionTitle>
        <p className="mb-3 flex items-center gap-2 text-sm text-[var(--text-dim)]">
          <span aria-hidden>🔒</span>
          {blurb}
        </p>
        <LoginForm />
      </Card>
    );
  }

  return <>{children}</>;
}
