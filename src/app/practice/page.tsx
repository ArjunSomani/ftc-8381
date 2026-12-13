import { PageHeader, Callout } from "@/components/ui";
import PracticeSim from "@/components/practice/PracticeSim";
import RequireLogin from "@/components/RequireLogin";

export const metadata = { title: "Driver Practice" };

export default function PracticePage() {
  return (
    <div className="space-y-5">
      <PageHeader
        title="Driver practice"
        subtitle="Pick a bot and run a full 2:30 BIOBUZZ match against the clock"
      />
      <Callout>
        A top-down practice field for drivers. Drive with real momentum, intake POLLEN and NECTAR,
        shoot the HIVE for tips, and drop into flowers and the garden. Auto runs itself for the first
        30 seconds, then it&apos;s yours. Keyboard, controller and touch all work.
      </Callout>
      <RequireLogin blurb="Driver practice is team-only. Log in with your name and the team password.">
        <PracticeSim />
      </RequireLogin>
    </div>
  );
}
