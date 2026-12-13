"use client";

import { useState } from "react";
import { Card, SectionTitle } from "@/components/ui";
import RequireLogin from "@/components/RequireLogin";
import TelemetryAnalyzer from "./TelemetryAnalyzer";

// Shown on a match detail page only for matches that have preloaded telemetry.
// Collapsed by default so the ~0.8 MB segment is not fetched until requested.
export default function MatchTelemetry({ matchId }: { matchId: number }) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <SectionTitle
        right={
          <button
            onClick={() => setOpen((o) => !o)}
            className="rounded-md border px-3 py-1 text-xs font-semibold hover:bg-[var(--bg-sunken)]"
          >
            {open ? "Hide" : "Show"}
          </button>
        }
      >
        8381 telemetry · team only
      </SectionTitle>
      {open ? (
        <RequireLogin blurb="Robot telemetry is team-only. Log in with your name and the team password.">
          <TelemetryAnalyzer fixedMatchId={matchId} />
        </RequireLogin>
      ) : (
        <p className="text-sm text-[var(--text-dim)]">
          This match has 8381&apos;s logged robot telemetry (pose, turret aim, shooter, intake, field path).
          It needs the team password. Open the full{" "}
          <a href="/telemetry" className="text-[var(--accent)] underline">
            telemetry analyzer
          </a>{" "}
          to compare across matches.
        </p>
      )}
    </Card>
  );
}
