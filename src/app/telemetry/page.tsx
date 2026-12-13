import { PageHeader, Callout } from "@/components/ui";
import TelemetryAnalyzer from "@/components/telemetry/TelemetryAnalyzer";
import RequireLogin from "@/components/RequireLogin";

export const metadata = { title: "Telemetry" };

export default async function TelemetryPage({
  searchParams,
}: {
  searchParams: Promise<{ event?: string; match?: string }>;
}) {
  const sp = await searchParams;
  const initialEventCode = sp.event;
  const initialMatchId = sp.match != null ? Number(sp.match) : undefined;
  const hasPreselect =
    initialEventCode != null && initialMatchId != null && Number.isFinite(initialMatchId);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Telemetry analyzer"
        subtitle="Review 8381's logged robot telemetry: pose, turret aim, shooter, intake, and field path"
      />
      <Callout title="Team only">
        This reads 8381&apos;s own match telemetry. Every meet we&apos;ve played is preloaded (pick a match
        below, or drop in a CSV to review it on this device only). Hover any graph for a linked cursor, drag
        to pan, scroll to zoom, and click to lock a moment across every panel and the field path.
      </Callout>
      <RequireLogin blurb="Robot telemetry is team-only. Log in with your name and the team password.">
        <TelemetryAnalyzer
          initialEventCode={hasPreselect ? initialEventCode : undefined}
          initialMatchId={hasPreselect ? initialMatchId : undefined}
        />
      </RequireLogin>
    </div>
  );
}
