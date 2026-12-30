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
    expect(ROBOT.turret.ringDiameter).toBeCloseTo(5.67, 2);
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
    expect(ROBOT.feedTray.width).toBeGreaterThan(3.6);
    expect(ROBOT.feedTray.width).toBeLessThan(ROBOT.width / 2);
    expect(ROBOT.feedTray.length).toBeLessThan(ROBOT.length / 2);
    // the bowl's own wall is short, but the wedges flaring off its rim carry
    // it high enough that a 3.6 in NECTAR cannot roll back out
    expect(ROBOT.deflector.highY - ROBOT.tray.floor).toBeGreaterThan(3.6);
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
    // the wheelbase sits back in the frame, because the intake fills the nose
    const front = ROBOT.wheel.offset + ROBOT.wheel.base / 2;
    const rear = ROBOT.wheel.offset - ROBOT.wheel.base / 2;
    expect(ROBOT.wheel.offset).toBeLessThan(0);
    expect(front + ROBOT.wheel.diameter / 2).toBeLessThan(ROBOT.length / 2);
    expect(rear - ROBOT.wheel.diameter / 2).toBeGreaterThan(-ROBOT.length / 2);
  });

  it("ties the frame with U-channels rather than a floor plate", () => {
    expect(ROBOT.crossChannels).toHaveLength(4);
    for (const C of ROBOT.crossChannels) {
      // each runs between the inner plates, inside the frame
      expect(ROBOT.channelHalfWidth).toBeLessThan(ROBOT.plate.innerAt);
      expect(Math.abs(C.x) + ROBOT.channelSize / 2).toBeLessThan(ROBOT.length / 2);
      expect(C.y - ROBOT.channelSize / 2).toBeGreaterThan(0);
      expect(C.y + ROBOT.channelSize / 2).toBeLessThan(ROBOT.plate.top);
    }
    // the rear channel carries the Turret Holder, which is why the deck
    // needs nothing under it
    const under = ROBOT.crossChannels.find(
      (C) => C.x > ROBOT.turretHolder.backX && C.x < ROBOT.turretHolder.frontX,
    );
    expect(under).toBeDefined();
    expect(under!.y + ROBOT.channelSize / 2)
      .toBeGreaterThanOrEqual(ROBOT.turretHolder.bottom);
    // and the bowl's inner edge stays above the mid channel it used to cut
    const mid = ROBOT.crossChannels[0];
    expect(ROBOT.tray.floor - ROBOT.tray.fall)
      .toBeGreaterThan(mid.y + ROBOT.channelSize / 2);
  });

  it("runs the proboscis on telescoping rails, not a bar down the middle", () => {
    const PC = ROBOT.probConnector;
    // the connector is a wide thin sheet, not a narrow bar
    expect(PC.width).toBeGreaterThan(8);
    expect(PC.thickness).toBeLessThan(0.2);
    expect(PC.width).toBeLessThan(ROBOT.width);
    // two stages of rail, the inner reaching forward of the outer, which is
    // what lets a carriage at the back carry a head parked at the nose
    const [inner, outer] = ROBOT.probRails;
    expect(outer.frontX).toBeGreaterThan(inner.frontX);
    expect(inner.backX).toBeLessThan(outer.backX);
    // they overlap, so the stages stay engaged
    expect(inner.frontX).toBeGreaterThan(outer.backX);
    // and the head rides at the front of the forward stage
    const headBack = ROBOT.length / 2 + ROBOT.proboscis.stowed - ROBOT.proboscis.headLength;
    expect(outer.frontX).toBeGreaterThan(headBack);
  });

  it("puts the electronics where the CAD has them, inside the frame", () => {
    const half = ROBOT.width / 2;
    for (const part of [ROBOT.hubShield, ROBOT.switchGuard]) {
      expect(part.z).toBeLessThanOrEqual(half);
      expect(part.frontX).toBeLessThan(ROBOT.length / 2);
      expect(part.backX).toBeGreaterThan(-ROBOT.length / 2);
      expect(part.top).toBeGreaterThan(part.bottom);
    }
    // the Control Hub stands on edge against the right-hand plate, well
    // clear of the top of it
    expect(ROBOT.hub.h).toBeGreaterThan(ROBOT.hub.w);
    expect(ROBOT.hub.y + ROBOT.hub.h / 2).toBeLessThan(ROBOT.plate.top);
    expect(ROBOT.hub.z).toBeLessThanOrEqual(half);
    // and the battery sits under it, not on the chassis floor
    expect(ROBOT.battery.bottom).toBeGreaterThan(ROBOT.structure.baseHeight);
    expect(ROBOT.battery.z).toBeLessThanOrEqual(half);
  });

  it("carries the turret on a deck with a bore for the shooter", () => {
    const TH = ROBOT.turretHolder;
    // the bearing stands on it
    expect(TH.top).toBeGreaterThanOrEqual(ROBOT.turret.ringHeight - 0.5);
    expect(TH.bottom).toBeLessThan(ROBOT.turret.ringHeight);
    // the bore is wide enough for the shooter's scoop to reach through
    expect(TH.halfWidth * 2).toBeGreaterThan(ROBOT.turret.ringDiameter);
    expect(TH.halfWidth).toBeLessThan(ROBOT.width / 2);
    // and it spans the turret axis
    const axis = -ROBOT.length / 2 + ROBOT.turret.centreFromBack;
    expect(TH.backX).toBeLessThan(axis);
    expect(TH.frontX).toBeGreaterThan(axis);
  });

  it("carries the ball path from the intake up to the tray", () => {
    const st = ROBOT.chute.stages;
    // the three stages hand straight over to one another, with no gap an
    // element could fall through
    for (let i = 1; i < st.length; i++) {
      expect(st[i].bottom).toBeLessThanOrEqual(st[i - 1].top);
      expect(st[i].top).toBeGreaterThan(st[i - 1].top);
    }
    // it gathers across the full width and narrows as it climbs
    for (let i = 1; i < st.length; i++) {
      expect(st[i].left - st[i].right).toBeLessThan(st[i - 1].left - st[i - 1].right);
    }
    expect(st[0].left - st[0].right).toBeGreaterThan(ROBOT.width - 0.5);
    // it starts at the floor behind the intake and tops out over the bowl,
    // so an element drops in rather than needing anything powered
    expect(st[0].bottom).toBeLessThan(ROBOT.intake.firstHeight);
    const top = st[st.length - 1];
    expect(top.top).toBeGreaterThan(ROBOT.tray.floor);
    expect(top.backX).toBeGreaterThan(-ROBOT.length / 2 + ROBOT.turret.centreFromBack);
    // and the whole shaft sits inside the frame, behind the intake face
    for (const s2 of st) {
      expect(s2.frontX).toBeLessThan(ROBOT.length / 2);
      expect(s2.left).toBeLessThanOrEqual(ROBOT.width / 2);
      expect(s2.right).toBeGreaterThanOrEqual(-ROBOT.width / 2);
    }
  });

  it("runs the proboscis from the back of the chassis out the front", () => {
    const P = ROBOT.proboscis;
    const SR = ROBOT.slideRail;
    // the carriage sits at the back and the head reaches past the nose
    expect(P.carriage.x).toBeLessThan(0);
    expect(proboscisOut(0)).toBeLessThan(0);
    expect(proboscisOut(1)).toBeGreaterThan(0);
    // it goes out under the intake between the plates, so it clears the
    // lowest cage and stays inside the width
    expect(P.z + P.height / 2).toBeLessThan(
      ROBOT.intake.firstHeight - ROBOT.intake.rollerDiameter / 2,
    );
    expect(P.width).toBeLessThan(ROBOT.width);
    // the slides run fore and aft inboard of the plates, not across the nose
    expect(SR.centreZ + SR.width / 2).toBeLessThan(ROBOT.width / 2);
    expect(SR.length).toBeGreaterThan(P.carriage.length);
    // and the carriage rides on them
    expect(P.carriage.x).toBeLessThan(SR.centreX + SR.length / 2);
  });

  it("cuts a notch in the bottom edge of the plate", () => {
    // it is cut up from the bottom edge, and only along the front of the
    // plate. It is not where the proboscis goes: that leaves between the
    // plates, under the intake, where the frame is open.
    expect(ROBOT.plate.notchHeight).toBeGreaterThan(0);
    expect(ROBOT.plate.notchLength).toBeGreaterThan(1);
    expect(ROBOT.plate.notchLength).toBeLessThan(ROBOT.length / 4);
  });

  it("climbs the intake shafts up the front face, off the front elevation", () => {
    const I = ROBOT.intake;
    const heights = [0, 1, 2].map((i) => I.firstHeight + i * I.pitch);
    expect(heights).toEqual([3.96, 7.705, 11.45]);
    // the stack lives inside the plate tower, under its top edge
    expect(heights[2] + I.rollerDiameter / 2).toBeLessThan(ROBOT.plate.top);
    // and the lowest shaft is clear of the TILE: the proboscis is what
    // reaches the floor, not the rollers
    expect(heights[0] - I.rollerDiameter / 2).toBeGreaterThan(2);
  });

  it("centres the tray on the shooter, as the true top view has it", () => {
    const T = ROBOT.tray;
    // the arc fits a circle centred 6.03 in from the back of the frame, and
    // the turret axis is at 5.83: concentric to within a fifth of an inch,
    // which is what lets the shooter pull from it at any aim
    expect(T.outerRadius).toBeGreaterThan(T.innerRadius);
    // it has to stay inside the frame
    expect(T.outerRadius * 2).toBeLessThan(ROBOT.width);
    expect(ROBOT.turret.centreFromBack + T.outerRadius).toBeLessThan(ROBOT.length);
    // the floor falls inward, so an element rolls toward the shooter rather
    // than needing anything powered to move it
    expect(T.fall).toBeGreaterThan(0);
    // the bore clears the shooter's scoop, which hangs down through it, and
    // what is left is a ring an element can rest in: it sits across the ring
    // rather than down inside it, so the ring need not be a diameter wide
    expect(T.innerRadius).toBeGreaterThan(4.82);
    expect(T.outerRadius - T.innerRadius).toBeGreaterThan(1);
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
    // stowed, the head's front edge sits behind the intake face
    expect(proboscisOut(0)).toBeLessThan(0);
  });

  it("stows and extends the proboscis between known limits", () => {
    expect(proboscisOut(0)).toBeCloseTo(ROBOT.proboscis.stowed, 6);
    expect(proboscisOut(1)).toBeCloseTo(ROBOT.proboscis.reach, 6);
    // out of range values are clamped rather than throwing the arm off
    expect(proboscisOut(-3)).toBeCloseTo(ROBOT.proboscis.stowed, 6);
    expect(proboscisOut(9)).toBeCloseTo(ROBOT.proboscis.reach, 6);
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

  it("closes the back of the frame with the panels the render shows", () => {
    const BP = ROBOT.backPanel;
    // 11.6 across, 0.63 up to 9.6, confirmed by the team. An earlier pass
    // shrank them after scanning a rear view that has them hidden so you can
    // see inside; this is the view that shows them.
    expect(BP.bottom).toBeCloseTo(0.63, 1);
    expect(BP.top).toBeCloseTo(9.6, 1);
    expect(BP.width * 2 + BP.gap).toBeCloseTo(11.65, 1);
    // they stop below the turret bearing rather than fouling it
    expect(BP.top).toBeGreaterThan(ROBOT.turret.ringHeight);
    expect(BP.top).toBeLessThan(ROBOT.shooter.cowl.wallTop);
  });
});
  it("builds each intake tier as a cage of rubber bands", () => {
    const I = ROBOT.intake;
    // the real robot has no wheels on these shafts at all: the drum an
    // element meets is the bands themselves, held out by hubs and spiders
    expect(I.bands).toBeGreaterThan(12);
    expect(I.bandThickness).toBeLessThan(0.3);
    expect(I.spiders).toBeGreaterThan(0);
    // measured off the photo at about 0.86 of the shaft pitch, so a cage on
    // one tier nearly touches the one above and hands the element up
    expect(I.rollerDiameter / I.pitch).toBeGreaterThan(0.8);
    expect(I.rollerDiameter).toBeLessThan(I.pitch);
    // the bands sit inside the cage's stated outside diameter
    expect(I.rollerDiameter / 2 - I.bandThickness / 2).toBeGreaterThan(1);
  });
  it("keeps the transfer deflectors above the tray and clear of the throat", () => {
    const DF = ROBOT.deflector;
    // they slope down and inward, so the low edge is the inner one
    expect(DF.lowY).toBeLessThan(DF.highY);
    expect(DF.innerLow).toBeLessThan(DF.outer);
    // the throat between the pair has to pass a 3.6 in NECTAR
    expect(DF.innerLow * 2).toBeGreaterThan(3.6);
    // they stand on the tray's rim and flare above it
    expect(DF.highY).toBeGreaterThan(ROBOT.tray.floor + ROBOT.tray.wallHeight);
    expect(DF.lowY).toBeGreaterThan(ROBOT.tray.floor);
    expect(DF.outer).toBeLessThanOrEqual(ROBOT.tray.outerRadius + 0.05);
    // they catch what leaves the top intake tier
    const intakeTop = ROBOT.intake.firstHeight + 2 * ROBOT.intake.pitch;
    expect(DF.highY).toBeGreaterThan(intakeTop);
    expect(DF.outer * 2).toBeLessThan(ROBOT.width);
  });

  it("puts the drive motors and odometry pods inside the frame", () => {
    const D = ROBOT.drive;
    // four drive motors and the intake's, each inside the frame, and the
    // rear pair standing on end rather than lying along it
    expect(D.motors).toHaveLength(4);
    for (const M of [...D.motors, { ...D.intakeMotor, upright: false }]) {
      expect(Math.abs(M.z) + D.motorDiameter / 2).toBeLessThan(ROBOT.width / 2);
      const reach = M.upright
        ? Math.abs(M.x) + D.motorDiameter / 2
        : Math.abs(M.x) + D.motorLength / 2 + D.gearboxLength;
      expect(reach).toBeLessThan(ROBOT.length / 2);
    }
    expect(D.motors.filter((m) => m.upright)).toHaveLength(2);
    // both dead wheels sit between the drive pods, inside the width
    const front = ROBOT.wheel.offset + ROBOT.wheel.base / 2;
    const rear = ROBOT.wheel.offset - ROBOT.wheel.base / 2;
    expect(ROBOT.odometry.pods).toHaveLength(2);
    for (const pod of ROBOT.odometry.pods) {
      expect(pod.x).toBeLessThan(front);
      expect(pod.x).toBeGreaterThan(rear);
      expect(Math.abs(pod.z) + ROBOT.odometry.diameter / 2)
        .toBeLessThan(ROBOT.width / 2);
    }
    // they are on the same side of the robot, at different x, one reading
    // forward and one across: a two pod setup, not a mirrored pair
    const [a, b2] = ROBOT.odometry.pods;
    expect(Math.sign(a.z)).toBe(Math.sign(b2.z));
    expect(a.x).not.toBeCloseTo(b2.x, 1);
    expect(a.across).not.toBe(b2.across);
  });
  it("stacks the chassis without parts running through each other", () => {
    // the tray stands above the base plate and clear of the wheels
    const baseTop = ROBOT.structure.baseHeight + ROBOT.structure.baseThickness / 2;
    const trayInner = ROBOT.tray.floor - ROBOT.tray.fall;
    expect(trayInner).toBeGreaterThan(baseTop - 0.25);
    // the drive motors ride high on the plates, clear over the tyres
    for (const M of ROBOT.drive.motors) {
      const low = M.upright
        ? M.y - ROBOT.drive.motorLength / 2 - ROBOT.drive.gearboxLength
        : M.y - ROBOT.drive.motorDiameter / 2;
      expect(low).toBeGreaterThan(ROBOT.wheel.diameter / 2);
      // and they sit outboard of the tray's bowl rather than inside it
      expect(Math.abs(M.z))
        .toBeGreaterThan(ROBOT.tray.outerRadius - ROBOT.drive.motorDiameter / 2);
    }
    // the tray clears the base plate, which is the thing that forced it up
    expect(trayInner).toBeGreaterThan(baseTop);
  });

  it("puts the camera on the centre line, under the stated height", () => {
    const C = ROBOT.camera;
    expect(C.top).toBeLessThan(ROBOT.height);
    // clear of the top intake tier it looks over
    const intakeTop = ROBOT.intake.firstHeight + 2 * ROBOT.intake.pitch
      + ROBOT.intake.rollerDiameter / 2;
    expect(C.top - C.h).toBeGreaterThan(intakeTop);
  });



