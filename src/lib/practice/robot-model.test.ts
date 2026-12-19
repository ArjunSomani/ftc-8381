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
