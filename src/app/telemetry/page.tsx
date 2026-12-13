import { PageHeader, Callout } from "@/components/ui";
import TelemetryAnalyzer from "@/components/telemetry/TelemetryAnalyzer";
import RequireLogin from "@/components/RequireLogin";

export const metadata = { title: "Telemetry" };

export default function TelemetryPage() {
  return (
    <div className="space-y-5">
      <PageHeader
        title="Telemetry analyzer"
        subtitle="Review 8381's logged robot telemetry: pose, turret aim, shooter, intake, and field path"
      />
      <Callout title="Team only">
        This reads 8381&apos;s own match telemetry. Meet 1&apos;s five matches are preloaded (pick one below, or
        drop in a CSV to review it on this device only). Hover any graph for a linked cursor, drag to pan,
        scroll to zoom, and click to lock a moment across every panel and the field path.
      </Callout>
      <RequireLogin blurb="Robot telemetry is team-only. Log in with your name and the team password.">
        <TelemetryAnalyzer />
      </RequireLogin>
    </div>
  );
}
