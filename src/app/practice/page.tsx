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
        17.47 by 15.91 inches and 17.48 tall to the top of the camera, auto-aiming under-shooter at a 65-degree exit angle, and a mecanum
        drive calibrated off our own odometry: 48 inches a second forward at our 0.6 straight cap, 54
        sideways at our 0.8 strafe cap (so we are quicker sideways than forwards), 265 degrees a
        second of yaw, up to speed in 0.78 seconds and stopped in 0.3. Drive with real momentum, intake POLLEN and NECTAR, lob into the HIVE for tips, and
        drop into flowers and the garden. The CELL mouth is the only opening and it leans 30 degrees
        off vertical, so you can only score from the end of the FIELD it faces. It starts facing YOUR
        ALLIANCE wall, so you can shoot it straight off the starting TILE, and every TIP swings it
        round to face the opponent and sends you the length of the FIELD. A CELL goes over on TORQUE,
        not count: each ball&apos;s real weight times how far out from the pivot it settled, so a lob
        that drops on the outer lip tips it sooner than one that lands by the hinge. That is why some
        loads are reliable (8 POLLEN, or 7 POLLEN and a NECTAR, or 3 and 3) and some are a coin flip
        (6 POLLEN and a NECTAR). The 3 NECTAR a CELL starts staged with have settled deep in the tub
        near the pivot, so they push with less leverage than a fresh lob: our first TIP takes 4 more
        POLLEN, and the empty CELL that swings up next takes a full 8. The first 30 seconds run our
        real two-tip AUTO, twelve lobs in three fours, the routine we ran in League Meet 2 quals 8,
        and every one of those lands so you take over from the same FIELD every run. It runs flat
        out rather than to the real robot&apos;s clock, so both TIPS are in by about 15 seconds and
        it parks early. Then it&apos;s yours, at the 98 percent we shoot POLLEN at now. Keyboard, controller and touch all work.
      </Callout>
      <RequireLogin blurb="Driver practice is team-only. Enter the team password.">
        <PracticeSim />
      </RequireLogin>
    </div>
  );
}
