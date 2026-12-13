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
        A practice field for drivers, in a driver-station 3D view or top-down 2D. Drive with real
        momentum, intake POLLEN and NECTAR, lob into the HIVE for tips, and drop into flowers and the
        garden. The CELL mouth is the only opening and it leans 30 degrees off vertical, so you have
        to shoot from the half of the FIELD it faces, and every TIP swings it to the other half. Auto
        runs itself for the first 30 seconds, then it&apos;s yours. Keyboard, controller and touch
        all work.
      </Callout>
      <RequireLogin blurb="Driver practice is team-only. Enter the team password.">
        <PracticeSim />
      </RequireLogin>
    </div>
  );
}
