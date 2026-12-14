import { describe, it, expect } from "vitest";
import { createGame, step, NO_INPUT, type Input, type GameState } from "./engine";
import { buildTeamBot } from "./profile";

/**
 * These pin the drive model to what our own odometry says the robot does. The
 * numbers come from every frame across all twenty League Meet 1 and 2 logs
 * where a drive command sat at its cap long enough for the chassis to be up to
 * speed: 48 in/s forward under our 0.6 straight cap, 54 in/s sideways under our
 * 0.8 strafe cap, 265 deg/s of yaw, 0.78 s from a stop to about full speed and
 * 0.30 s to brake from 40 in/s to a crawl.
 */
describe("the drive matches our measured robot", () => {
  const DT = 1 / 60;

  /** A game part way through TELEOP with the robot parked mid-FIELD. */
  function open(): GameState {
    const g = createGame(buildTeamBot());
    g.phase = "teleop";
    g.time = 40;
    g.robot.x = 72;
    g.robot.y = 72;
    return g;
  }

  /** Top speed under a held stick, with the robot pinned clear of the walls. */
  function topSpeed(inp: Partial<Input>): number {
    const g = open();
    let peak = 0;
    for (let i = 0; i < 3 / DT; i++) {
      step(g, { ...NO_INPUT, ...inp }, DT);
      g.robot.x = 72;
      g.robot.y = 72;
      peak = Math.max(peak, Math.hypot(g.robot.vx, g.robot.vy));
    }
    return peak;
  }

  it("tops out at the 48 in/s we measured driving forward", () => {
    expect(topSpeed({ fwd: 1 })).toBeCloseTo(48, 0);
  });

  it("strafes FASTER than it drives, because our strafe cap is higher", () => {
    // 0.8 on strafe against 0.6 on straight more than makes up for mecanum
    // rollers being about 85% as efficient sideways: we measured 54 in/s.
    const fwd = topSpeed({ fwd: 1 });
    const side = topSpeed({ strafe: 1 });
    expect(side).toBeCloseTo(54, 0);
    expect(side).toBeGreaterThan(fwd);
  });

  it("gets to about full speed in the 0.78 s we measured", () => {
    const g = open();
    const target = 0.95 * buildTeamBot().drive.maxSpeed;
    let t = 0;
    while (Math.hypot(g.robot.vx, g.robot.vy) < target && t < 3) {
      step(g, { ...NO_INPUT, fwd: 1 }, DT);
      g.robot.x = 72;
      g.robot.y = 72;
      t += DT;
    }
    expect(t).toBeGreaterThan(0.6);
    expect(t).toBeLessThan(0.95);
  });

  it("brakes from 40 in/s to a crawl in the 0.30 s we measured", () => {
    const g = open();
    while (Math.hypot(g.robot.vx, g.robot.vy) < 40) {
      step(g, { ...NO_INPUT, fwd: 1 }, DT);
      g.robot.x = 72;
      g.robot.y = 72;
    }
    let t = 0;
    while (Math.hypot(g.robot.vx, g.robot.vy) > 5 && t < 2) {
      step(g, NO_INPUT, DT);
      t += DT;
    }
    expect(t).toBeGreaterThan(0.2);
    expect(t).toBeLessThan(0.45);
  });

  it("spins 180 degrees in the 0.68 s our 265 deg/s yaw gives", () => {
    const g = open();
    const h0 = g.robot.heading;
    let t = 0;
    while (Math.abs(g.robot.heading - h0) < Math.PI && t < 3) {
      step(g, { ...NO_INPUT, turn: 1 }, DT);
      t += DT;
    }
    expect(t).toBeCloseTo(0.68, 1);
  });

  it("settles on the same top speed whatever the frame rate", () => {
    // Bleeding speed before adding thrust is what makes this true. The other
    // way round, the speed it settles at drops by k*dt, which at 60 fps came
    // out three inches a second under the measured 48.
    const at = (dt: number) => {
      const g = open();
      for (let i = 0; i < 4 / dt; i++) {
        step(g, { ...NO_INPUT, fwd: 1 }, dt);
        g.robot.x = 72;
        g.robot.y = 72;
      }
      return Math.hypot(g.robot.vx, g.robot.vy);
    };
    expect(at(1 / 30)).toBeCloseTo(at(1 / 120), 1);
  });
});
