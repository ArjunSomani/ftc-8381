import { describe, expect, it } from "vitest";
import { ROBOT, proboscisOut, proboscisTarget } from "./robot-model";
import { buildTeamBot } from "./profile";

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
    expect(ROBOT.turret.ringHeight).toBeLessThan(ROBOT.height);
    expect(ROBOT.plate.top).toBeLessThan(ROBOT.height);
  });

  it("shoots with a single transverse flywheel stack, not a pair", () => {
    // The CAD top view has one shaft carrying three 61 mm discs, with the
    // motor and timing pulley beside them, not a pair straddling a throat.
    expect(ROBOT.shooter.discs).toBe(3);
    // 61 mm, within a 32nd of an inch
    expect(ROBOT.shooter.flywheelDiameter).toBeCloseTo(61 / 25.4, 1);
    expect(ROBOT.shooter.stackWidth).toBeGreaterThan(ROBOT.shooter.flywheelWidth * 2);
    expect(ROBOT.shooter.stackWidth).toBeLessThan(1);
    // on the aim line, so the element leaves where the turret is pointing
    expect(ROBOT.shooter.stackOffset).toBe(0);
    // The nip has to take a 2.8 in POLLEN, squeezed: wider than half a ball
    // so it is not jammed, narrower than a whole one so it is gripped.
    expect(ROBOT.shooter.hoodGap).toBeGreaterThan(2.8 / 2);
    expect(ROBOT.shooter.hoodGap).toBeLessThan(2.8);
    // and the wheel plus the nip must still leave the shooter inside the cube
    expect(ROBOT.shooter.axleHeight + ROBOT.shooter.flywheelDiameter / 2).toBeLessThan(18);
  });

  it("closes the back of the ball chamber with the two perforated panels", () => {
    const BP = ROBOT.backPanel;
    expect(BP.top).toBeGreaterThan(BP.bottom);
    // measured off the rear elevation: 11.0 in across the pair, 9.2 in tall
    expect(BP.width * 2 + BP.gap).toBeCloseTo(11.0, 1);
    expect(BP.top - BP.bottom).toBeCloseTo(9.2, 1);
    // and they have to fit between the side plates
    expect(BP.width * 2 + BP.gap).toBeLessThan(ROBOT.width);
  });

  it("stands the ball channel behind the intake tiers", () => {
    const IW = ROBOT.intakeWall;
    // the wall is behind the rollers, so the bands press an element on to it
    expect(IW.inset).toBeGreaterThan(0.5);
    expect(IW.inset).toBeLessThan(ROBOT.length / 4);
    // and it runs from the TILE up past the top tier into the hopper
    expect(IW.bottom).toBeLessThan(ROBOT.intake.firstHeight);
    expect(IW.top).toBeGreaterThan(
      ROBOT.intake.firstHeight + (ROBOT.intake.tiers - 1) * ROBOT.intake.pitch,
    );
    expect(IW.width).toBeLessThan(ROBOT.width);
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
    // The notch in the bottom of the front plate is the clearance cut for the
    // slide, so its floor has to sit at or below the rail.
    const notchFloor = ROBOT.plate.bottom + ROBOT.plate.notchHeight;
    expect(notchFloor).toBeLessThanOrEqual(P.z - P.height / 2 + 0.05);
    // and it only runs along the front of the plate, not its whole length
    expect(ROBOT.plate.notchLength).toBeGreaterThan(1);
    expect(ROBOT.plate.notchLength).toBeLessThan(ROBOT.length / 4);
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
});
