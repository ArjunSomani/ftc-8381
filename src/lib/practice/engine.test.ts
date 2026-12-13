import { describe, it, expect } from "vitest";
import {
  createGame,
  step,
  totalScore,
  rpState,
  autoController,
  solveLaunchSpeed,
  PTS,
  SOLO_SWARM,
  AUTO_SECONDS,
  GRAVITY,
  NO_INPUT,
  type Input,
  type Score,
} from "./engine";
import { HIVES, FLOWERS, TIP_THRESHOLD, HIVE_RIM_HEIGHT, MUZZLE_HEIGHT } from "./field";
import type { BotSpec } from "./bots";
import { buildProfileBot, DEFAULT_PROFILE } from "./profile";

/** Deterministic PRNG so make-rate driven tests are reproducible. */
function seedRandom(seed: number) {
  let a = seed >>> 0;
  Math.random = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const testBot: BotSpec = {
  id: "t",
  name: "Test",
  tier: "Mid",
  blurb: "",
  drive: { maxSpeed: 60, accel: 170, drag: 3.6, turnSpeed: 240 },
  intake: { level: 3, range: 9, cooldown: 0.4, capacity: 10 },
  // spread 0 => deterministic aim; long range; fast fire
  shooter: { level: 4, range: 80, spread: 0, cooldown: 0.05, projectileSpeed: 220 },
  color: "#fff",
};

const SHOOT: Input = { fwd: 0, strafe: 0, turn: 0, aimHeading: -Math.PI / 2, shoot: true, deposit: false };

describe("totalScore", () => {
  it("adds up auto and teleop by Table 10-2 (no CELL points in AUTO)", () => {
    const s: Score = {
      autoLeave: PTS.leave,
      autoPark: PTS.park,
      autoTips: 1,
      teleopTips: 2,
      cellsRemaining: 3,
      flowerElements: 4,
      bottomNectar: 1,
      garden: 5,
      teleopPark: PTS.park,
    };
    // End-of-match assessment (final = true): the full tally banks in.
    const f = totalScore(s, true);
    expect(f.auto).toBe(3 + 5 + 20); // 28, CELL contents do not score in AUTO
    expect(f.teleop).toBe(2 * 20 + 3 * 2 + 4 * 2 + 5 + 5 + 5); // 69
    expect(f.total).toBe(97);
    expect(f.tips).toBe(3);

    // During play (final = false): CELL / FLOWER / GARDEN / bottom-NECTAR /
    // TELEOP PARK are only assessed at the buzzer, so the banked teleop is just
    // the live HIVE TIPS, while `projected` still shows the if-buzzer-now total.
    const live = totalScore(s, false);
    expect(live.teleop).toBe(2 * 20); // only teleop tips are banked live
    expect(live.total).toBe(28 + 40); // auto + banked teleop tips
    expect(live.projected).toBe(97); // same as the final total
  });
});

describe("FLOWER ownership", () => {
  const FBOT = {
    id: "t",
    name: "T",
    tier: "Mid" as const,
    blurb: "",
    drive: { maxSpeed: 60, accel: 170, drag: 3.6, turnSpeed: 240 },
    intake: { level: 3, range: 9, cooldown: 0.4, capacity: 10 },
    shooter: { level: 4, range: 80, spread: 0, cooldown: 0.05, projectileSpeed: 220 },
    color: "#fff",
  };
  const DEPOSIT: Input = { ...NO_INPUT, deposit: true };

  it("scores FLOWER elements only once the alliance owns it (has a NECTAR)", () => {
    const g = createGame(FBOT);
    g.phase = "teleop";
    g.time = 100; // flowers unlocked (last 60s)
    const fl = FLOWERS[3]; // (7, 96), reachable from open floor
    g.robot.x = fl.x + 11;
    g.robot.y = fl.y;
    g.robot.vx = 0;
    g.robot.vy = 0;
    g.pieces = []; // no loose pieces for the intake to grab
    g.flowerPollen = g.flowerPollen.map(() => 0); // nothing to extract this frame

    // Drop 3 POLLEN with no NECTAR: placed, but the flower is unowned -> 0 pts.
    g.held = ["pollen", "pollen", "pollen"];
    step(g, DEPOSIT, 1 / 60);
    expect(g.flowerStore[3]).toEqual({ pollen: 3, nectar: 0 });
    expect(g.score.flowerElements).toBe(0);
    expect(g.score.bottomNectar).toBe(0);

    // Now add a NECTAR: we own the flower, so all 4 elements score + the bonus.
    g.robot.x = fl.x + 11; // deposit may have nudged nothing, but be explicit
    g.robot.y = fl.y;
    g.held = ["nectar"];
    step(g, DEPOSIT, 1 / 60);
    expect(g.flowerStore[3]).toEqual({ pollen: 3, nectar: 1 });
    expect(g.score.flowerElements).toBe(4); // 3 pollen + 1 nectar, all now owned
    expect(g.score.bottomNectar).toBe(1); // one bottom-NECTAR bonus
  });
});

describe("PARK footprint", () => {
  it("awards AUTO PARK when the chassis is only partially in the loading zone", () => {
    const g = createGame(FBOT_PARK);
    g.phase = "auto";
    g.time = 30 - 0.01; // just before the end of AUTO (AUTO_SECONDS = 30)
    // LOADING_ZONE spans x in [0,11]. Center at x=18 is OUTSIDE the zone, but
    // the 18" chassis (half 9) reaches x=9, overlapping the zone -> partial park.
    g.robot.x = 18;
    g.robot.y = 35; // vertically inside the zone band
    g.robot.heading = 0;
    g.held = [];
    step(g, NO_INPUT, 0.02); // cross into teleop, assessing AUTO PARK
    expect(g.phase).toBe("teleop");
    expect(g.score.autoPark).toBe(PTS.park);
  });
});

const FBOT_PARK = {
  id: "p",
  name: "P",
  tier: "Mid" as const,
  blurb: "",
  drive: { maxSpeed: 60, accel: 170, drag: 3.6, turnSpeed: 240 },
  intake: { level: 3, range: 9, cooldown: 0.4, capacity: 10 },
  shooter: { level: 4, range: 80, spread: 0, cooldown: 0.05, projectileSpeed: 220 },
  color: "#fff",
};

describe("rpState", () => {
  it("SWARM needs the solo threshold of LEAVE+PARK points", () => {
    const base: Score = {
      autoLeave: 3, autoPark: 5, autoTips: 0, teleopTips: 0,
      cellsRemaining: 0, flowerElements: 0, bottomNectar: 0, garden: 0, teleopPark: 0,
    };
    expect(rpState(base).swarmValue).toBe(8);
    expect(rpState(base).swarm).toBe(8 >= SOLO_SWARM);
    const parked = { ...base, teleopPark: 5 };
    expect(rpState(parked).swarmValue).toBe(13);
    expect(rpState(parked).swarm).toBe(true);
  });

  it("POLLINATOR 1/2 trip at 4 and 7 tips", () => {
    const mk = (tips: number): Score => ({
      autoLeave: 0, autoPark: 0, autoTips: tips, teleopTips: 0,
      cellsRemaining: 0, flowerElements: 0, bottomNectar: 0, garden: 0, teleopPark: 0,
    });
    expect(rpState(mk(3)).pollinator1).toBe(false);
    expect(rpState(mk(4)).pollinator1).toBe(true);
    expect(rpState(mk(6)).pollinator2).toBe(false);
    expect(rpState(mk(7)).pollinator2).toBe(true);
  });
});

describe("step: shooting the hive scores cells and tips", () => {
  it("lands cells and converts to a tip after the threshold", () => {
    const g = createGame(testBot);
    g.phase = "teleop";
    g.time = 40;
    // An undershooter must lob from a realistic distance (a point-blank shot
    // can't arc down into the raised cell), so stand off ~36" and face the hive.
    g.robot.x = HIVES[0].x - 36;
    g.robot.y = HIVES[0].y - 9.4; // lined up with the up cell
    g.robot.heading = 0; // facing +x, toward the hive
    g.held = Array(10).fill("pollen");

    // Aim at the hive (+x) and feed one lob at a time (see the turret test for why).
    const AIM: Input = { fwd: 0, strafe: 0, turn: 0, aimHeading: 0, shoot: true, deposit: false };
    const HOLD: Input = { ...AIM, shoot: false };
    for (let n = 0; n < 10 && g.held.length > 0; n++) {
      step(g, AIM, 0.02);
      for (let i = 0; i < 200 && g.projectiles.length > 0; i++) step(g, HOLD, 0.02);
    }

    expect(g.score.cellsRemaining + g.score.teleopTips * TIP_THRESHOLD).toBeGreaterThanOrEqual(5);
    expect(g.score.teleopTips).toBeGreaterThanOrEqual(1);
  });
});

describe("turret auto-aim", () => {
  const turretBot: BotSpec = {
    ...testBot,
    id: "turret",
    turret: { arcDeg: 90, makePollen: 1, makeNectar: 1 },
  };
  const SHOOT_ANY: Input = { fwd: 0, strafe: 0, turn: 0, aimHeading: null, shoot: true, deposit: false };

  it("fires and scores when a hive is behind the robot (in the turret arc)", () => {
    const g = createGame(turretBot);
    g.phase = "teleop";
    g.time = 40;
    g.robot.x = HIVES[0].x - 40;
    g.robot.y = HIVES[0].y;
    g.robot.heading = Math.PI; // facing away; the back points at the hive
    g.held = Array(8).fill("pollen");
    // Feed one ball at a time and let each lob land before the next, the way a
    // shooter is actually fed (a 65-degree lob has a ~0.5s flight, so firing a
    // whole magazine into the air at once would just orphan shots on a tip).
    const HOLD: Input = { ...SHOOT_ANY, shoot: false };
    for (let n = 0; n < 8 && g.held.length > 0; n++) {
      step(g, SHOOT_ANY, 0.02);
      for (let i = 0; i < 200 && g.projectiles.length > 0; i++) step(g, HOLD, 0.02);
    }
    expect(g.turretLocked).toBe(true);
    expect(g.score.cellsRemaining + g.score.teleopTips * TIP_THRESHOLD).toBeGreaterThanOrEqual(5);
  });

  it("does not fire when the hive is in front (outside the rear arc)", () => {
    const g = createGame(turretBot);
    g.phase = "teleop";
    g.time = 40;
    g.robot.x = HIVES[0].x - 40;
    g.robot.y = HIVES[0].y;
    g.robot.heading = 0; // facing the hive; its back points away from it
    g.held = Array(8).fill("pollen");
    for (let i = 0; i < 60; i++) step(g, SHOOT_ANY, 0.02);
    expect(g.turretLocked).toBe(false);
    expect(g.score.teleopTips).toBe(0);
    expect(g.held.length).toBe(8); // nothing fired, so nothing consumed
  });
});

describe("robot-centric drive", () => {
  const mk = () => {
    const g = createGame(testBot);
    g.phase = "teleop";
    g.time = 40;
    g.robot.x = 72;
    g.robot.y = 72;
    g.robot.vx = 0;
    g.robot.vy = 0;
    return g;
  };
  const DRIVE: Input = { fwd: 1, strafe: 0, turn: 0, aimHeading: null, shoot: false, deposit: false };

  it("drives along +x when heading is 0", () => {
    const g = mk();
    g.robot.heading = 0;
    for (let i = 0; i < 20; i++) step(g, DRIVE, 0.02);
    expect(g.robot.x - 72).toBeGreaterThan(5); // moved forward in +x
    expect(Math.abs(g.robot.y - 72)).toBeLessThan(1); // no lateral drift
  });

  it("drives along the heading, not up the field, when rotated", () => {
    const g = mk();
    g.robot.heading = Math.PI / 2; // facing +y
    for (let i = 0; i < 20; i++) step(g, DRIVE, 0.02);
    expect(g.robot.y - 72).toBeGreaterThan(5); // forward now goes +y
    expect(Math.abs(g.robot.x - 72)).toBeLessThan(1);
  });
});

describe("step: clock and phase", () => {
  it("transitions auto -> teleop -> done and ends at 2:30", () => {
    const g = createGame(testBot);
    g.phase = "auto";
    const noop: Input = { fwd: 0, strafe: 0, turn: 0, aimHeading: null, shoot: false, deposit: false };
    for (let i = 0; i < 160; i++) step(g, noop, 1);
    expect(g.phase).toBe("done");
    expect(g.time).toBe(150);
  });
});

describe("undershooter ballistics", () => {
  it("solveLaunchSpeed returns null when too close for the arc to drop in", () => {
    const exit = (65 * Math.PI) / 180;
    const dz = HIVE_RIM_HEIGHT - MUZZLE_HEIGHT;
    // directly under the hive: an undershooter can't drop a ball in from here
    expect(solveLaunchSpeed(3, dz, exit)).toBeNull();
    // at a normal shooting range it solves to a finite, positive ground speed
    const v = solveLaunchSpeed(41, dz, exit);
    expect(v).not.toBeNull();
    expect(v!).toBeGreaterThan(0);
  });

  it("satisfies the projectile arc equation (lands at rim height)", () => {
    const exit = (65 * Math.PI) / 180;
    const dz = HIVE_RIM_HEIGHT - MUZZLE_HEIGHT;
    const d = 50;
    const vh = solveLaunchSpeed(d, dz, exit)!;
    // reconstruct the height at the target from the solved speed
    const t = d / vh;
    const vz = vh * Math.tan(exit);
    const height = MUZZLE_HEIGHT + vz * t - 0.5 * GRAVITY * t * t;
    expect(height).toBeCloseTo(HIVE_RIM_HEIGHT, 3);
  });

  it("fires a true lob: the shot climbs above the rim before dropping in", () => {
    const turretBot: BotSpec = {
      ...testBot,
      turret: { arcDeg: 90, makePollen: 1, makeNectar: 1 },
    };
    const g = createGame(turretBot);
    g.phase = "teleop";
    g.time = 40;
    g.robot.x = HIVES[0].x - 45;
    g.robot.y = HIVES[0].y;
    g.robot.heading = Math.PI; // back toward the hive
    g.held = ["pollen"];
    const SHOOT_ANY: Input = { ...NO_INPUT, shoot: true };
    const HOLD: Input = { ...NO_INPUT };
    step(g, SHOOT_ANY, 0.02);
    let apex = 0;
    for (let i = 0; i < 200 && g.projectiles.length > 0; i++) {
      step(g, HOLD, 0.02);
      for (const p of g.projectiles) apex = Math.max(apex, p.z);
    }
    // a 65-degree undershooter must arc well above the cell rim, not fire flat
    expect(apex).toBeGreaterThan(HIVE_RIM_HEIGHT);
    // and the shot scored (reached the cell on the way down)
    expect(g.score.cellsRemaining).toBeGreaterThan(3);
  });
});

describe("selectable auto plans", () => {
  const run = (plan: "one-tip" | "two-tip", seed: number) => {
    seedRandom(seed);
    const g = createGame(buildProfileBot(DEFAULT_PROFILE), plan);
    g.phase = "auto";
    for (let i = 0; i < (AUTO_SECONDS + 1) / 0.02 && g.phase === "auto"; i++) {
      step(g, autoController(g), 0.02);
    }
    return g;
  };

  it("one-tip auto tips exactly once, then parks", () => {
    const g = run("one-tip", 1);
    expect(g.score.autoTips).toBe(1);
    expect(g.score.autoPark).toBe(PTS.park);
  });

  it("two-tip auto tips at least twice, then parks", () => {
    const g = run("two-tip", 1);
    expect(g.score.autoTips).toBeGreaterThanOrEqual(2);
    expect(g.score.autoPark).toBe(PTS.park);
  });

  it("two-tip scores more auto points than one-tip", () => {
    const one = run("one-tip", 7);
    const two = run("two-tip", 7);
    expect(two.score.autoTips).toBeGreaterThan(one.score.autoTips);
  });
});
