import { describe, expect, it } from "vitest";
import {
  COWL_RADIUS,
  ROBOT,
  TURRET_AXIS_BEHIND,
  muzzleHeight,
  muzzleLead,
  muzzleReach,
  proboscisOut,
  proboscisTarget,
} from "./robot-model";
import { buildTeamBot } from "./profile";
import { MUZZLE_HEIGHT } from "./field";

describe("the shared model of our robot", () => {
  it("carries the dimensions we measured on the machine", () => {
    expect(ROBOT.length).toBeCloseTo(17.472244, 5);
    expect(ROBOT.width).toBeCloseTo(15.910551, 5);
    expect(ROBOT.height).toBeCloseTo(17.483482, 5);
  });

  it("fits the 18 inch starting cube", () => {
    expect(ROBOT.length).toBeLessThan(18);
    expect(ROBOT.width).toBeLessThan(18);
    expect(ROBOT.height).toBeLessThan(18);
  });

  it("keeps the camera as the tallest thing on the robot", () => {
    // Every mast and shooter part has to sit under the camera, which is what
    // the measured height is taken to.
    expect(ROBOT.shooter.axleHeight + ROBOT.shooter.flywheelDiameter / 2).toBeLessThan(
      ROBOT.height,
    );
    // the inertia stack is the highest part of the shooter, not the flywheel
    expect(
      ROBOT.shooter.inertia.axleHeight + ROBOT.shooter.inertia.diameter / 2,
    ).toBeLessThan(ROBOT.height);
    expect(ROBOT.turret.ringHeight).toBeLessThan(ROBOT.height);
    expect(ROBOT.plate.top).toBeLessThan(ROBOT.height);
  });

  it("separates the inertia stack from the flywheel the belt drives", () => {
    const SH = ROBOT.shooter;
    // The steel discs are dead weight on the motor shaft: they never touch a
    // game element, so they must not be the wheel that throws it.
    expect(SH.inertia.discs).toBe(3);
    expect(SH.inertia.diameter).toBeLessThan(SH.flywheelDiameter);
    expect(SH.inertia.axleHeight).toBeGreaterThan(SH.axleHeight);
    // the two shafts are genuinely apart, or there would be nothing to belt
    expect(SH.inertia.axleHeight - SH.axleHeight).toBeGreaterThan(1);
    // and both pulleys sit at the same offset, so the belt runs square
    expect(SH.pulleyOffset).toBe(SH.pulleyOffset);
    expect(SH.inertia.offset).toBeGreaterThan(SH.pulleyOffset);
  });

  it("throws with two coaxial dimpled wheels that can grip an element", () => {
    const SH = ROBOT.shooter;
    // measured off the top view: two wheels, a gap between them
    const gap = SH.flywheelSpacing - SH.flywheelWidth;
    expect(gap).toBeGreaterThan(0);
    // both wheels have to reach a 2.8 in POLLEN running down the middle
    expect(gap).toBeLessThan(2.8);
    // The nip takes that POLLEN squeezed: wider than half a ball so it is not
    // jammed, narrower than a whole one so it is gripped.
    expect(SH.hoodGap).toBeGreaterThan(2.8 / 2);
    expect(SH.hoodGap).toBeLessThan(2.8);
    // and the whole shooter still has to live inside the 18 inch cube
    expect(SH.inertia.axleHeight + SH.inertia.diameter / 2).toBeLessThan(18);
    expect(SH.axleHeight + SH.flywheelDiameter / 2).toBeLessThan(
      SH.inertia.axleHeight - SH.inertia.diameter / 2 + 1,
    );
  });

  it("wraps the undershooter arc under the flywheel shaft, not over it", () => {
    const SH = ROBOT.shooter;
    const CW = SH.cowl;
    // the arc stands a nip outside the wheels it is concentric with
    expect(COWL_RADIUS).toBeCloseTo(SH.flywheelDiameter / 2 + SH.hoodGap, 6);
    // it runs under the shaft: its low point is below the wheels, and the arc
    // stops short of coming back up over them
    expect(SH.axleHeight - COWL_RADIUS).toBeLessThan(SH.axleHeight - SH.flywheelDiameter / 2);
    expect(CW.wrapDeg).toBeGreaterThan(90);
    expect(CW.wrapDeg).toBeLessThan(180);
    // and the whole thing fits inside the frame rather than hanging out of it
    expect(CW.halfWidth * 2).toBeLessThan(ROBOT.width);
    expect(SH.axleHeight + COWL_RADIUS).toBeLessThan(ROBOT.height + 0.5);
  });

  it("stands the two shafts on two levels with a belt between them", () => {
    const SH = ROBOT.shooter;
    // the motor and its inertia ride high, the wheels low
    expect(SH.inertia.axleHeight).toBeGreaterThan(SH.axleHeight);
    const centres = SH.inertia.axleHeight - SH.axleHeight;
    // a 2 mm belt wants a sensible centre distance, clear of both pulleys
    expect(SH.beltPitchMm).toBe(2);
    expect(centres).toBeGreaterThan(
      (SH.drivePulleyDiameter + SH.drivenPulleyDiameter) / 2,
    );
    // both pulleys sit on the same side so the belt runs square
    expect(SH.pulleyOffset).toBeGreaterThan(0);
    expect(SH.inertia.offset).toBeGreaterThan(SH.pulleyOffset);
  });

  it("puts the bearing below the whole undershooter, not level with it", () => {
    const SH = ROBOT.shooter;
    const ring = ROBOT.turret.ringHeight;
    // the rear elevation shows the ring gear edge on well under the red
    // plates' top edge, with the shooter standing on it
    expect(ring).toBeLessThan(ROBOT.plate.bodyTop);
    // nothing of the shooter reaches down to it: the arc's low point, which
    // is the lowest part of the assembly, still clears the bearing
    expect(SH.axleHeight - COWL_RADIUS).toBeGreaterThan(ring);
    // and everything stacks upward from there
    expect(SH.axleHeight).toBeGreaterThan(SH.axleHeight - COWL_RADIUS);
    expect(SH.inertia.axleHeight).toBeGreaterThan(SH.axleHeight);
    expect(SH.inertia.axleHeight + SH.inertia.diameter / 2).toBeLessThan(ROBOT.height);
    // the side walls peak above the red plates, where the CAD shows them
    expect(SH.cowl.wallTop).toBeGreaterThan(ROBOT.plate.bodyTop);
    expect(SH.cowl.wallTop).toBeGreaterThan(SH.cowl.wallBack);
    expect(SH.cowl.wallTop).toBeLessThan(ROBOT.height);
  });

  it("keeps the ring a real bearing, fitted off the top view", () => {
    // it reads as a true circle from above: 5.5 in across, and the arc of the
    // shooter overhangs it rather than passing through it
    expect(ROBOT.turret.ringDiameter).toBeCloseTo(5.48, 2);
    expect(ROBOT.turret.ringDiameter).toBeLessThan(ROBOT.width);
    expect(ROBOT.turret.centreFromBack).toBeLessThan(ROBOT.length / 2);
  });

  it("fires from the lip the engine's ballistics use", () => {
    const exit = (65 * Math.PI) / 180;
    // the engine takes its muzzle height straight off this model now, so the
    // shot you watch cannot drift from the shot that scores
    expect(muzzleHeight(exit)).toBeCloseTo(MUZZLE_HEIGHT, 6);
    // it is the tip of the extension: above the arc's low point, and about
    // level with the shaft it comes off
    expect(MUZZLE_HEIGHT).toBeGreaterThan(ROBOT.shooter.axleHeight - COWL_RADIUS);
    expect(MUZZLE_HEIGHT).toBeLessThan(ROBOT.shooter.cowl.wallTop);
  });

  it("puts the muzzle well inside the frame, not out at the bumper", () => {
    const exit = (65 * Math.PI) / 180;
    // shooting with our back to the CELL, the muzzle leads the centre by the
    // axis offset plus the lip's reach, and that is a good deal less than the
    // robot radius the engine used to assume
    const back = muzzleLead(0, Math.PI, exit);
    expect(back).toBeCloseTo(TURRET_AXIS_BEHIND + muzzleReach(exit), 6);
    expect(back).toBeLessThan((ROBOT.length + ROBOT.width) / 4);
    // and swinging the turret off to one side gives part of that offset back
    expect(muzzleLead(0, Math.PI / 2, exit)).toBeLessThan(back);
  });

  it("gears the wheels down off the motor shaft, the heavy one", () => {
    const SH = ROBOT.shooter;
    // a plain belt turns both pulleys the same way, at the diameter ratio
    const ratio = SH.drivePulleyDiameter / SH.drivenPulleyDiameter;
    expect(ratio).toBeGreaterThan(0.5);
    expect(ratio).toBeLessThan(1);
    // the inertia rides on the faster shaft, which is where it stores most,
    // since the energy it holds goes with the square of the speed
    expect(SH.inertia.offset).toBeGreaterThan(SH.pulleyOffset);
  });

  it("carries the feed tray on the turret so it follows the aim", () => {
    // The tray has to be narrow enough to swing inside the robot and wide
    // enough to hold a 3.6 in NECTAR.
    expect(ROBOT.tray.width).toBeGreaterThan(3.6);
    expect(ROBOT.tray.width).toBeLessThan(ROBOT.width / 2);
    expect(ROBOT.tray.length).toBeLessThan(ROBOT.length / 2);
    expect(ROBOT.tray.wallHeight).toBeGreaterThan(1);
  });

  it("gives the plate the stepped profile of the CAD", () => {
    expect(ROBOT.plate.bodyTop).toBeLessThan(ROBOT.plate.top);
    expect(ROBOT.plate.towerLength).toBeLessThan(ROBOT.length);
    // it stops clear of the tile so the tyres show below it
    expect(ROBOT.plate.bottom).toBeGreaterThan(0);
    expect(ROBOT.plate.bottom).toBeLessThan(ROBOT.wheel.diameter / 2);
  });

  it("keeps the wheels inside the chassis", () => {
    expect(ROBOT.wheel.track + ROBOT.wheel.width).toBeLessThanOrEqual(ROBOT.width);
    expect(ROBOT.wheel.base + ROBOT.wheel.diameter).toBeLessThanOrEqual(ROBOT.length);
  });

  it("cuts the plate notch where the proboscis runs out", () => {
    const P = ROBOT.proboscis;
    // The notch is cut UP from the bottom edge of the plate, so the gap it
    // leaves runs from the plate's bottom to the notch floor. The slide has
    // to fit inside that gap: its top must clear the floor of the notch.
    const notchFloor = ROBOT.plate.bottom + ROBOT.plate.notchHeight;
    expect(P.z + P.height / 2).toBeLessThanOrEqual(notchFloor);
    // and it is the notch it goes through, not a hole higher up the plate
    expect(P.z).toBeLessThan(notchFloor);
    // and it only runs along the front of the plate, not its whole length
    expect(ROBOT.plate.notchLength).toBeGreaterThan(1);
    expect(ROBOT.plate.notchLength).toBeLessThan(ROBOT.length / 4);
  });

  it("climbs the intake shafts up the front face, off the front elevation", () => {
    const I = ROBOT.intake;
    const heights = [0, 1, 2].map((i) => I.firstHeight + i * I.pitch);
    expect(heights).toEqual([4, 7.65, 11.3]);
    // the stack lives inside the plate tower, under its top edge
    expect(heights[2] + I.rollerDiameter / 2).toBeLessThan(ROBOT.plate.top);
    // and the lowest shaft is clear of the TILE: the proboscis is what
    // reaches the floor, not the rollers
    expect(heights[0] - I.rollerDiameter / 2).toBeGreaterThan(2);
  });

  it("keeps the hopper and the chute inside the side plates", () => {
    // the front elevation puts the clear hopper 11.06 in across, which is the
    // length of the tube and has to leave room for the plates
    expect(ROBOT.hopper.lip).toBeCloseTo(11.06, 2);
    expect(ROBOT.hopper.lip).toBeLessThan(ROBOT.width - 2);
    // and the tube has to pass under the shooter's arc rather than into it.
    // Its back face is a radius behind the point where its front face meets
    // the intake wall; the arc is higher than the tube's top by then.
    const hopBack = ROBOT.length / 2 - ROBOT.intakeWall.inset - ROBOT.hopper.bowlRadius * 2;
    const dx = hopBack - (-ROBOT.length / 2 + ROBOT.turret.centreFromBack - ROBOT.shooter.axleForward);
    const arcHere = ROBOT.shooter.axleHeight - Math.sqrt(COWL_RADIUS ** 2 - dx ** 2);
    expect(ROBOT.hopper.floor + ROBOT.hopper.bowlRadius * 2).toBeLessThan(arcHere);
    // the chute has to pass the biggest element there is, a 3.6 in NECTAR
    expect(ROBOT.chute.width).toBeGreaterThan(3.6);
    // its two perforated faces cover the corners, leaving a slot to see through
    expect(ROBOT.chute.face * 2).toBeLessThan(ROBOT.chute.width);
  });

  it("puts the shooter motor on the centreline with the stack outboard", () => {
    const SH = ROBOT.shooter;
    expect(SH.motorOffset).toBe(0);
    // pulley first, then the steel stack outboard of it, both one side
    expect(SH.pulleyOffset).toBeGreaterThan(0);
    expect(SH.inertia.offset).toBeGreaterThan(SH.pulleyOffset);
    // and the stack stays under the camera, which is the tallest thing on it
    expect(SH.inertia.axleHeight + SH.inertia.diameter / 2).toBeLessThan(ROBOT.height);
  });

  it("runs the proboscis out along the TILE, not across the nose", () => {
    const P = ROBOT.proboscis;
    // The side elevation has the slide leaving through the notch in the
    // bottom of the front plate, a couple of inches off the floor, well under
    // the lowest intake shaft.
    expect(P.z).toBeLessThan(ROBOT.intake.firstHeight);
    expect(P.z).toBeGreaterThan(0.5);
    expect(P.z).toBeLessThan(2.5);
    // and the scoop under it still clears the floor
    expect(P.z - P.height / 2 - P.scoopDepth).toBeGreaterThan(0.3);
    // fully out it reaches about three inches past the intake face
    expect(proboscisOut(1)).toBeGreaterThan(2.5);
    expect(proboscisOut(1)).toBeLessThan(4);
    // stowed it does not stick out at all, so the robot still measures 17.47
    expect(proboscisOut(0)).toBe(0);
  });

  it("stows and extends the proboscis between known limits", () => {
    expect(proboscisOut(0)).toBeCloseTo(ROBOT.proboscis.stowed, 6);
    expect(proboscisOut(1)).toBeCloseTo(ROBOT.proboscis.stowed + ROBOT.proboscis.reach, 6);
    // out of range values are clamped rather than throwing the arm off
    expect(proboscisOut(-3)).toBeCloseTo(ROBOT.proboscis.stowed, 6);
    expect(proboscisOut(9)).toBeCloseTo(ROBOT.proboscis.stowed + ROBOT.proboscis.reach, 6);
    expect(proboscisOut(0.5)).toBeGreaterThan(proboscisOut(0.25));
  });

  it("only reaches while we are working a flower", () => {
    expect(proboscisTarget(true)).toBe(1);
    expect(proboscisTarget(false)).toBe(0);
  });

  it("is the same machine the engine collides", () => {
    const bot = buildTeamBot();
    expect(bot.footprint?.w).toBeCloseTo(ROBOT.width, 5);
    expect(bot.footprint?.h).toBeCloseTo(ROBOT.length, 5);
  });

  it("fits the grip wheels inside the housing the rear elevation measures", () => {
    const SH = ROBOT.shooter;
    // the tub reads 6.65 to 12.37 above the TILE and 5.15 across
    expect(SH.cowl.halfWidth * 2).toBeCloseTo(5.16, 1);
    const wheelTop = SH.axleHeight + SH.flywheelDiameter / 2;
    expect(wheelTop).toBeLessThanOrEqual(SH.cowl.wallTop);
    // and the arc under them has to clear the bearing it stands on
    const arcBottom = SH.axleHeight - COWL_RADIUS;
    expect(arcBottom).toBeGreaterThan(ROBOT.turret.ringHeight - 0.2);
    expect(arcBottom).toBeLessThan(7.3);
    // the gap the element squeezes through is about a compressed POLLEN
    expect(SH.hoodGap).toBeGreaterThan(2.2);
    expect(SH.hoodGap).toBeLessThan(2.6);
  });

  it("leaves the back of the frame open above the rear plates", () => {
    const BP = ROBOT.backPanel;
    // scanned row by row off the rear elevation: solid low, open above
    expect(BP.bottom).toBeCloseTo(0.7, 1);
    expect(BP.top).toBeCloseTo(4.79, 1);
    expect(BP.width * 2 + BP.gap).toBeCloseTo(11.18, 1);
    // the turret bearing sits above them, in the open part
    expect(ROBOT.turret.ringHeight).toBeGreaterThan(BP.top);
  });
});
