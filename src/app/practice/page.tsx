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
        A practice field for drivers, in a driver-station 3D view or top-down 2D, on our own robot:
        17.6 by 16.2 inches, mecanum at 80 percent, auto-aiming under-shooter at a 65-degree exit
        angle. Drive with real momentum, intake POLLEN and NECTAR, lob into the HIVE for tips, and
        drop into flowers and the garden. The CELL mouth is the only opening and it leans 30 degrees
        off vertical, so you can only score from the end of the FIELD it faces. It starts facing YOUR
        ALLIANCE wall, so you can shoot it straight off the starting TILE, and every TIP swings it
        round to face the opponent and sends you the length of the FIELD. A CELL goes over on weight
        rather than count: a NECTAR is worth 1.75 POLLEN, and 8 POLLEN does it. With the 3 NECTAR it
        starts staged with, 3 more POLLEN tips it the first time; the empty one that swings up next
        takes a full 8. The first 30 seconds run our real two-tip AUTO, then it&apos;s yours.
        Keyboard, controller and touch all work.
      </Callout>
      <RequireLogin blurb="Driver practice is team-only. Enter the team password.">
        <PracticeSim />
      </RequireLogin>
    </div>
  );
}
