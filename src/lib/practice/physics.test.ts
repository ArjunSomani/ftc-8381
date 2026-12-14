import { describe, it, expect } from "vitest";
import { createGame, step, type Input } from "./engine";
import { HIVES, FLOWERS, cellMouth } from "./field";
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
    // fill the own cell to the tip threshold by lobbing from a realistic
    // standoff (a point-blank shot can't arc down into the raised cell)
    // Line up on the half of the FIELD the CELL mouth actually faces: it is
    // the only opening, so a shot from anywhere else bounces off.
    const m = cellMouth(0, g.hiveFlip[0]);
    g.robot.x = m.cx + m.side * 40;
    g.robot.y = m.cy;
    // No turret on this bot, so the shot leaves the FRONT: point it at the cell.
    const face = Math.atan2(m.cy - g.robot.y, m.cx - g.robot.x);
    g.robot.heading = face;
    g.held = Array(10).fill("pollen");
    const SHOOT: Input = { ...NOOP, aimHeading: face, shoot: true };
    const HOLD: Input = { ...NOOP, aimHeading: face, shoot: false };
    let sawAirborne = false;
    // Hold the trigger and let the shooter's own cooldown pace the burst, the
    // way a real one is fed. Give it 15 simulated seconds to land the ~6 POLLEN
    // that overbalance a CELL already holding 3 staged NECTAR.
    for (let i = 0; i < 15 * 60 && g.score.teleopTips < 1; i++) {
      step(g, g.held.length > 0 ? SHOOT : HOLD, 1 / 60);
      if (g.pieces.some((pp) => pp.z > 2)) sawAirborne = true;
    }
    expect(g.score.teleopTips).toBeGreaterThanOrEqual(1);
    // right after a tip there should be pieces in the air (falling out of the cell)
    expect(sawAirborne || g.pieces.some((pp) => pp.z > 0)).toBe(true);
    // and there should be roughly a cell's worth of spilled pieces on the field
    expect(g.pieces.length).toBeGreaterThanOrEqual(4);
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

  it("moves a light POLLEN more than a heavy NECTAR on an equal hit", () => {
    // A NECTAR (3.6") has ~2x the mass of a POLLEN (2.8"), so the same strike
    // should fling a struck POLLEN farther than a struck NECTAR.
    const strike = (moverKind: "pollen" | "nectar", restKind: "pollen" | "nectar") => {
      const g = createGame(bot);
      g.phase = "teleop";
      g.time = 40;
      g.robot.x = 20;
      g.robot.y = 120;
      const mover = { x: 40, y: 20, kind: moverKind, vx: 50, vy: 0, z: 0, vz: 0 };
      const rest = { x: 46, y: 20, kind: restKind, vx: 0, vy: 0, z: 0, vz: 0 };
      g.pieces = [mover, rest];
      for (let i = 0; i < 6; i++) step(g, NOOP, 1 / 60);
      return Math.abs(rest.vx);
    };
    const struckPollen = strike("nectar", "pollen"); // heavy hits light
    const struckNectar = strike("pollen", "nectar"); // light hits heavy
    expect(struckPollen).toBeGreaterThan(struckNectar + 5);
  });

  it("cannot drive the chassis through a flower pole", () => {
    const g = createGame(bot);
    g.phase = "teleop";
    g.time = 40;
    const pole = FLOWERS[3]; // (7, 96), out in the open near the left wall
    // start just inside the field, heading straight at the pole, and slam it
    g.robot.x = 40;
    g.robot.y = pole.y;
    g.robot.heading = Math.PI; // facing -x, toward the pole
    const DRIVE: Input = { ...NOOP, fwd: 1 };
    for (let i = 0; i < 180; i++) step(g, DRIVE, 1 / 60);
    // the 18" chassis (half 9) plus the pole radius must keep the centre clear;
    // it must never have crossed to the far side of the pole.
    const clear = 9 + pole.r;
    expect(g.robot.x).toBeGreaterThan(pole.x + clear - 0.5);
  });

  it("keeps a rotated chassis inside the perimeter wall (no corner poke-through)", () => {
    const g = createGame(bot);
    g.phase = "teleop";
    g.time = 40;
    g.robot.x = 100;
    g.robot.y = 100;
    g.robot.heading = Math.PI / 4; // 45deg, so the corners reach farthest
    const DRIVE: Input = { ...NOOP, fwd: 1, strafe: 1 }; // drive toward +x/+y corner
    for (let i = 0; i < 240; i++) step(g, DRIVE, 1 / 60);
    // At 45deg the box half-extent on each axis is 9*cos45 + 9*sin45 ~= 12.73,
    // so the centre must stop that far from the wall, not at a 9" circle radius.
    const ext = 9 * Math.SQRT1_2 + 9 * Math.SQRT1_2;
    expect(g.robot.x).toBeLessThanOrEqual(144 - ext + 0.5);
    expect(g.robot.y).toBeLessThanOrEqual(144 - ext + 0.5);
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
