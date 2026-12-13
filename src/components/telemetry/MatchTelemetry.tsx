"use client";

import { useState } from "react";
import { Card, SectionTitle } from "@/components/ui";
import RequireLogin from "@/components/RequireLogin";
import TelemetryAnalyzer from "./TelemetryAnalyzer";

// Shown on a match detail page only for matches that have preloaded telemetry.
// Collapsed by default so the ~0.8 MB segment is not fetched until requested.
export default function MatchTelemetry({
  eventCode,
  matchId,
}: {
  eventCode: string;
  matchId: number;
}) {
  const [open, setOpen] = useState(false);
  const deepLink = `/telemetry?event=${encodeURIComponent(eventCode)}&match=${matchId}`;
  return (
    <Card>
      <SectionTitle
        right={
          <div className="flex items-center gap-2">
            <a
              href={deepLink}
              className="rounded-md border px-3 py-1 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--bg-sunken)]"
            >
              Open in analyzer ↗
            </a>
            <button
              onClick={() => setOpen((o) => !o)}
              className="rounded-md border px-3 py-1 text-xs font-semibold hover:bg-[var(--bg-sunken)]"
            >
              {open ? "Hide" : "Show"}
            </button>
          </div>
        }
      >
        8381 telemetry · team only
      </SectionTitle>
      {open ? (
        <RequireLogin blurb="Robot telemetry is team-only. Log in with your name and the team password.">
          <TelemetryAnalyzer fixedEventCode={eventCode} fixedMatchId={matchId} />
        </RequireLogin>
      ) : (
        <p className="text-sm text-[var(--text-dim)]">
          This match has 8381&apos;s logged robot telemetry (pose, turret aim, shooter, intake, field path).
          It needs the team password. Expand it here, or open this match in the full{" "}
          <a href={deepLink} className="text-[var(--accent)] underline">
            telemetry analyzer
          </a>{" "}
          to compare across matches.
        </p>
      )}
    </Card>
  );
}
