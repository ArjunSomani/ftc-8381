import { describe, it, expect } from "vitest";
import { createGame, step, type Input } from "./engine";
import { HIVES, TIP_THRESHOLD } from "./field";
import type { BotSpec } from "./bots";

const bot: BotSpec = {
  id: "t",
  name: "Test",
  tier: "Mid",
  blurb: "",
  drive: { maxSpeed: 60, accel: 170, drag: 3.6, turnSpeed: 240 },
  intake: { level: 3, range: 9, cooldown: 0.4, capacity: 10 },
  shooter: { level: 4, range: 80, spread: 0, cooldown: 0.05, projectileSpeed: 220 },
  color: "#fff",
};

const NOOP: Input = { fwd: 0, strafe: 0, turn: 0, aimHeading: null, shoot: false, deposit: false };

describe("piece physics", () => {
  it("knocks a piece with the robot's non-intake side and sends it rolling", () => {
    const g = createGame(bot);
    g.phase = "teleop";
    g.time = 40;
    g.robot.x = 72;
    g.robot.y = 72;
    g.robot.heading = 0; // facing +x, so its back/side face other directions
    g.held = Array(10).fill("pollen"); // full, so the front cannot intake either
    // a piece sitting against the robot's LEFT side (behind the intake cone)
    const p = { x: 72, y: 72 - 10, kind: "pollen" as const, vx: 0, vy: 0, z: 0, vz: 0 };
    g.pieces = [p];
    // give the robot some motion so the knock imparts speed
    g.robot.vy = -40;
    for (let i = 0; i < 10; i++) step(g, NOOP, 1 / 60);
    // the piece should have been pushed out of the chassis and be moving
    expect(Math.hypot(p.vx, p.vy) > 1 || p.y < 72 - 10).toBe(true);
    const d = Math.hypot(p.x - g.robot.x, p.y - g.robot.y);
    expect(d).toBeGreaterThan(8); // no longer overlapping the robot center
  });

  it("spills falling pieces when the hive tips", () => {
    const g = createGame(bot);
    g.phase = "teleop";
    g.time = 40;
    // park the robot far away so it does not re-collect the spill
    g.robot.x = 20;
    g.robot.y = 20;
    g.pieces = [];
    // fill the own cell to the tip threshold by launching from point blank
    const c = HIVES[0];
    g.robot.x = c.x;
    g.robot.y = c.y + 12;
    g.robot.heading = -Math.PI / 2;
    g.held = Array(10).fill("pollen");
    const SHOOT: Input = { ...NOOP, aimHeading: -Math.PI / 2, shoot: true };
    let sawAirborne = false;
    for (let i = 0; i < 300 && g.score.teleopTips < 1; i++) {
      step(g, SHOOT, 1 / 60);
      if (g.pieces.some((pp) => pp.z > 2)) sawAirborne = true;
    }
    expect(g.score.teleopTips).toBeGreaterThanOrEqual(1);
    // right after a tip there should be pieces in the air (falling out of the cell)
    expect(sawAirborne || g.pieces.some((pp) => pp.z > 0)).toBe(true);
    // and there should be roughly a cell's worth of spilled pieces on the field
    expect(g.pieces.length).toBeGreaterThanOrEqual(TIP_THRESHOLD - 2);
  });

  it("transfers momentum from a rolling piece to a resting one", () => {
    const g = createGame(bot);
    g.phase = "teleop";
    g.time = 40;
    g.robot.x = 20; // keep the robot clear of the pieces
    g.robot.y = 120;
    // a mover heading +x straight at a resting ball just ahead of it, on open
    // floor (y = 20 is clear of the centre hives, A-frame legs and flowers)
    const mover = { x: 40, y: 20, kind: "pollen" as const, vx: 50, vy: 0, z: 0, vz: 0 };
    const rest = { x: 46, y: 20, kind: "pollen" as const, vx: 0, vy: 0, z: 0, vz: 0 };
    g.pieces = [mover, rest];
    for (let i = 0; i < 20; i++) step(g, NOOP, 1 / 60);
    // the struck ball must have been driven forward...
    expect(rest.vx).toBeGreaterThan(5);
    expect(rest.x).toBeGreaterThan(46);
    // ...and the mover must have given up speed in the collision.
    expect(mover.vx).toBeLessThan(50);
  });

  it("sucks a front piece into the intake rather than bouncing it off", () => {
    const g = createGame(bot);
    g.phase = "teleop";
    g.time = 40;
    g.robot.x = 72;
    g.robot.y = 20; // open floor, clear of the centre hives
    g.robot.heading = 0; // facing +x
    g.held = [];
    g.intakeTimer = 0;
    // a ball just beyond the chassis rim, in front, inside the suction range
    const p = { x: 72 + 14, y: 20, kind: "pollen" as const, vx: 0, vy: 0, z: 0, vz: 0 };
    g.pieces = [p];
    for (let i = 0; i < 60 && g.held.length === 0; i++) step(g, NOOP, 1 / 60);
    expect(g.held.length).toBe(1);
    expect(g.pieces.length).toBe(0);
  });
});
