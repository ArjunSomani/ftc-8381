import { describe, it, expect } from "vitest";
import {
  createGame,
  step,
  totalScore,
  rpState,
  autoController,
  HIVE_START_NECTAR,
  type PieceKind,
  solveLaunchSpeed,
  PTS,
  SOLO_SWARM,
  AUTO_SECONDS,
  GRAVITY,
  minLobRange,
  NO_INPUT,
  FLYWHEEL_READY,
  type GameState,
  nectarAvailable,
  nectarFeedBlocked,
  NECTAR_FEED_DELAY,
  FLOWER_UNLOCK,
  type Input,
  type Score,
} from "./engine";
import {
  HIVES,
  FLOWERS,
  TIP_TORQUE,
  PIECE_WEIGHT,
  STAGED_ARM,
  cellLoad,
  landingArm,
  FIELD,
  inRect,
  RED_GARDEN,
  POLLEN_RADIUS,
  BLUE_GARDEN,
  GARDEN_START_POLLEN,
  PIECE_MASS,
  MUZZLE_HEIGHT,
  cellMouth,
  cellPose,
  hiveRock,
  CELL_OPEN_Z,
  CELL_TILT_SIN,
  CELL_TILT_COS,
  HIVE_PIVOT_HEIGHT,
  insideMouth,
  CELL_OPEN_W,
  OWN_HIVE,
  CELL_OPEN_SLOPE,
  CELL_OPEN_OFF,
  mouthOut,
  onMouthSide,
  START_X,
  START_Y,
  CELL_SHOULDER,
  LOADING_ZONE,
  ALLIANCE_NECTAR,
  NECTAR_RADIUS,
} from "./field";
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

/**
 * Run the clock with no input until the flywheel is up. Nothing leaves the
 * shooter before then, the way it does not on the real robot, and these tests
 * are about where the shot goes rather than how long the wheel takes.
 */
function spinUp(g: GameState): void {
  for (let i = 0; i < 200 && g.flywheel < FLYWHEEL_READY; i++) step(g, NO_INPUT, 0.02);
}

describe("step: shooting the hive scores cells and tips", () => {
  it("lands cells and converts to a tip after the threshold", () => {
    const g = createGame(testBot);
    g.phase = "teleop";
    g.time = 40;
    // The CELL mouth only opens toward one half of the FIELD, so line up on
    // that side and lob from a realistic distance.
    const m = cellMouth(0, g.hiveFlip[0]);
    g.robot.x = m.cx;
    g.robot.y = m.cy + m.side * 40;
    // No turret on this bot, so the shot leaves the FRONT: point it at the cell.
    const at = Math.atan2(m.cy - g.robot.y, m.cx - g.robot.x);
    g.robot.heading = at;
    g.held = Array(10).fill("pollen");
    spinUp(g);

    const AIM: Input = {
      fwd: 0, strafe: 0, turn: 0, aimHeading: at, shoot: true, deposit: false,
    };
    const HOLD: Input = { ...AIM, shoot: false };
    for (let n = 0; n < 10 && g.held.length > 0; n++) {
      step(g, AIM, 0.02);
      for (let i = 0; i < 200 && g.projectiles.length > 0; i++) step(g, HOLD, 0.02);
    }

    // 3 staged NECTAR already weigh 6.4 POLLEN, so about 6 more POLLEN tip the
    // CELL; the rest of the magazine lands in the fresh CELL that rotates up.
    expect(g.score.teleopTips).toBeGreaterThanOrEqual(1);
    // ...and the TIP swung the mouth to face the other half of the FIELD, so
    // the rest of the magazine correctly stops scoring from here.
    expect(cellMouth(0, g.hiveFlip[0]).side).toBe(-m.side);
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
    const m = cellMouth(0, g.hiveFlip[0]);
    g.robot.x = m.cx;
    g.robot.y = m.cy + m.side * 40;
    // back toward the cell: the turret looks out of the robot's rear
    g.robot.heading = Math.atan2(g.robot.y - m.cy, g.robot.x - m.cx);
    g.held = Array(8).fill("pollen");
    spinUp(g);
    // Feed one ball at a time and let each lob land before the next, the way a
    // shooter is actually fed (a 65-degree lob has a ~0.5s flight, so firing a
    // whole magazine into the air at once would just orphan shots on a tip).
    const HOLD: Input = { ...SHOOT_ANY, shoot: false };
    for (let n = 0; n < 8 && g.held.length > 0; n++) {
      step(g, SHOOT_ANY, 0.02);
      for (let i = 0; i < 200 && g.projectiles.length > 0; i++) step(g, HOLD, 0.02);
    }
    // Note the lock is only expected while the mouth still faces us: a TIP
    // swings it to the other half of the FIELD and the turret correctly drops
    // the target until the robot drives round.
    // 3 staged NECTAR already weigh 6.4 POLLEN, so about 6 more POLLEN tip the
    // CELL; the rest of the magazine lands in the fresh CELL that rotates up.
    expect(g.score.teleopTips).toBeGreaterThanOrEqual(1);
    // ...and the TIP swung the mouth to face the other half of the FIELD, so
    // the rest of the magazine correctly stops scoring from here.
    expect(cellMouth(0, g.hiveFlip[0]).side).toBe(-m.side);
  });

  it("does not fire when the hive is in front (outside the rear arc)", () => {
    const g = createGame(turretBot);
    g.phase = "teleop";
    g.time = 40;
    const m = cellMouth(0, g.hiveFlip[0]);
    g.robot.x = m.cx;
    g.robot.y = m.cy + m.side * 40;
    // facing the cell, so its BACK points away and the turret cannot see it
    g.robot.heading = Math.atan2(m.cy - g.robot.y, m.cx - g.robot.x);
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
  const AIM_Z = 57.82; // a shade below the mouth centre, where the engine aims

  it("solveLaunchSpeed returns null when too close for the arc to drop in", () => {
    const exit = (65 * Math.PI) / 180;
    const dz = AIM_Z - MUZZLE_HEIGHT;
    // directly under the hive: an undershooter can't reach the cell from here
    expect(solveLaunchSpeed(3, dz, exit)).toBeNull();
    // at a normal shooting range it solves to a finite, positive ground speed
    const v = solveLaunchSpeed(41, dz, exit);
    expect(v).not.toBeNull();
    expect(v!).toBeGreaterThan(0);
  });

  it("satisfies the projectile arc equation (passes through the mouth height)", () => {
    const exit = (65 * Math.PI) / 180;
    const dz = AIM_Z - MUZZLE_HEIGHT;
    const d = 50;
    const vh = solveLaunchSpeed(d, dz, exit)!;
    const t = d / vh;
    const vz = vh * Math.tan(exit);
    const height = MUZZLE_HEIGHT + vz * t - 0.5 * GRAVITY * t * t;
    expect(height).toBeCloseTo(AIM_Z, 3);
  });

  it("knows the shortest range at which a lob can still enter the tilted mouth", () => {
    const exit = (65 * Math.PI) / 180;
    const dz = AIM_Z - MUZZLE_HEIGHT;
    const dMin = minLobRange(dz, exit);
    // the mouth leans 30 degrees off vertical, so the ball has to arrive at
    // less than 60 degrees of climb: that puts the floor in the mid-20s of
    // inches for our 65-degree shooter.
    expect(dMin).toBeGreaterThan(20);
    expect(dMin).toBeLessThan(30);
    // at exactly that range the arrival angle is 60 degrees from horizontal
    const vh = solveLaunchSpeed(dMin, dz, exit)!;
    const t = dMin / vh;
    const vzAt = vh * Math.tan(exit) - GRAVITY * t;
    expect(Math.atan2(vzAt, vh) * (180 / Math.PI)).toBeCloseTo(60, 4);
  });

  it("holds the first shot until the flywheel is up, to our measured 0.74s", () => {
    const spinBot: BotSpec = {
      ...testBot,
      turret: { arcDeg: 90, makePollen: 1, makeNectar: 1 },
    };
    const SHOOT_ANY: Input = { ...NO_INPUT, shoot: true };
    const g = createGame(spinBot);
    g.phase = "teleop";
    g.time = 40;
    const m = cellMouth(0, g.hiveFlip[0]);
    g.robot.x = m.cx;
    g.robot.y = m.cy + m.side * 40;
    g.robot.heading = Math.atan2(g.robot.y - m.cy, g.robot.x - m.cx);
    g.held = Array(4).fill("pollen");

    // holding the trigger from rest, nothing leaves for the first half second
    let t = 0;
    let firstShot = -1;
    for (let i = 0; i < 200; i++) {
      step(g, SHOOT_ANY, 0.01);
      t += 0.01;
      if (firstShot < 0 && g.projectiles.length > 0) firstShot = t;
    }
    expect(firstShot).toBeGreaterThan(0.5);
    expect(firstShot).toBeLessThan(1.1);
  });

  it("barely dents the wheel when an element goes through", () => {
    const spinBot: BotSpec = {
      ...testBot,
      turret: { arcDeg: 90, makePollen: 1, makeNectar: 1 },
    };
    const g = createGame(spinBot);
    g.phase = "teleop";
    g.time = 40;
    for (let i = 0; i < 400 && g.flywheel < 0.999; i++) step(g, NO_INPUT, 0.02);
    const before = g.flywheel;
    g.flywheel = Math.max(0, g.flywheel - 0.09);
    // a 9 percent dip off a running wheel still leaves it clear to fire again,
    // which is exactly why counting shots off the speed trace under-reports
    expect(before - g.flywheel).toBeCloseTo(0.09, 6);
    expect(g.flywheel).toBeGreaterThan(FLYWHEEL_READY);
  });

  it("fires a true lob: the shot climbs high and drops through the mouth", () => {
    const turretBot: BotSpec = {
      ...testBot,
      turret: { arcDeg: 90, makePollen: 1, makeNectar: 1 },
    };
    const g = createGame(turretBot);
    g.phase = "teleop";
    g.time = 40;
    const m = cellMouth(0, g.hiveFlip[0]);
    g.robot.x = m.cx;
    g.robot.y = m.cy + m.side * 45;
    // back toward the cell: the turret looks out of the robot's rear
    g.robot.heading = Math.atan2(g.robot.y - m.cy, g.robot.x - m.cx);
    g.held = ["pollen"];
    spinUp(g);
    const SHOOT_ANY: Input = { ...NO_INPUT, shoot: true };
    const HOLD: Input = { ...NO_INPUT };
    step(g, SHOOT_ANY, 0.02);
    let apex = 0;
    for (let i = 0; i < 200 && g.projectiles.length > 0; i++) {
      step(g, HOLD, 0.02);
      for (const p of g.projectiles) apex = Math.max(apex, p.z);
    }
    // the manual puts the bottom lip of the mouth 53.5" up, so a scoring shot
    // has to climb well past that, not fire flat
    expect(apex).toBeGreaterThan(53.5);
    expect(g.score.cellsRemaining).toBeGreaterThan(3);
  });

  it("will not score from behind the cell: the other faces are solid", () => {
    const turretBot: BotSpec = {
      ...testBot,
      turret: { arcDeg: 180, makePollen: 1, makeNectar: 1 },
    };
    const g = createGame(turretBot);
    g.phase = "teleop";
    g.time = 40;
    const m = cellMouth(0, g.hiveFlip[0]);
    // stand on the WRONG half of the field: the mouth faces away from us
    g.robot.x = m.cx;
    g.robot.y = HIVES[0].y - m.side * 40;
    // back toward the cell: the turret looks out of the robot's rear
    g.robot.heading = Math.atan2(g.robot.y - m.cy, g.robot.x - m.cx);
    g.held = Array(8).fill("pollen");
    const before = g.score.cellsRemaining;
    for (let i = 0; i < 300; i++) step(g, { ...NO_INPUT, shoot: true }, 0.02);
    expect(g.turretLocked).toBe(false);
    expect(g.score.cellsRemaining).toBe(before);
    expect(g.score.teleopTips).toBe(0);
  });
});

describe("CELL mouth outline (manual Fig 9-11)", () => {
  it("is 20 inches wide below the shoulder and tapers to a point at the apex", () => {
    const half = CELL_OPEN_W / 2;
    const bottom = -CELL_OPEN_SLOPE / 2;
    // full width anywhere in the straight-sided part
    expect(insideMouth(half - 0.01, bottom + 1)).toBe(true);
    expect(insideMouth(half + 0.01, bottom + 1)).toBe(false);
    expect(insideMouth(half - 0.01, bottom + CELL_SHOULDER - 0.01)).toBe(true);
    // the gable narrows: a corner that fits low does not fit high up
    const nearApex = bottom + CELL_OPEN_SLOPE - 1;
    expect(insideMouth(half - 0.01, nearApex)).toBe(false);
    expect(insideMouth(0, nearApex)).toBe(true);
    // nothing outside the slope range
    expect(insideMouth(0, bottom - 0.01)).toBe(false);
    expect(insideMouth(0, bottom + CELL_OPEN_SLOPE + 0.01)).toBe(false);
  });
});

describe("HIVE tip swaps which half of the field can score", () => {
  it("moves the mouth to the opposite side and empties the cell", () => {
    const g = createGame(testBot);
    const before = cellMouth(0, g.hiveFlip[0]);
    expect(g.hiveCell[0].length).toBe(3); // 3 staged NECTAR, Fig 10-2
    expect(g.hiveDownCell[0].length).toBe(0); // the down cell holds nothing
    g.hiveFlip[0] = g.hiveFlip[0] === 0 ? 1 : 0;
    const after = cellMouth(0, g.hiveFlip[0]);
    expect(Math.sign(after.side)).toBe(-Math.sign(before.side));
    expect(Math.sign(after.cy - HIVES[0].y)).toBe(-Math.sign(before.cy - HIVES[0].y));
    expect(after.cz).toBeCloseTo(before.cz, 6); // same height, other side
  });
});

describe("our real two-tip AUTO", () => {
  const run = (seed: number) => {
    seedRandom(seed);
    const g = createGame(buildProfileBot(DEFAULT_PROFILE));
    g.phase = "auto";
    for (let i = 0; i < (AUTO_SECONDS + 1) / 0.02 && g.phase === "auto"; i++) {
      step(g, autoController(g), 0.02);
    }
    return g;
  };

  it("runs the drawn sequence: two TIPS, LEAVE and PARK", () => {
    // The team's own AUTO drawing: the preloads tip the staged CELL, then the
    // GARDEN's 4 and a FLOWER's 4 tip the fresh one, then park.
    const g = run(1);
    expect(g.score.autoTips).toBe(2);
    expect(g.score.autoLeave).toBe(PTS.leave);
    expect(g.score.autoPark).toBe(PTS.park);
  });

  it("stops at two TIPS, because that is the routine we actually run", () => {
    for (const seed of [1, 3, 5, 7, 11, 13]) {
      expect(run(seed).score.autoTips).toBeLessThanOrEqual(2);
    }
  });

  it("keeps the flywheel down for the first 1.5 s, as the odometry shows", () => {
    // League Meet 2 quals 8: the first lob of the match leaves at t = 1.56 s,
    // after the shooter has come up to about 1500 rpm. Nothing goes before that.
    seedRandom(1);
    const g = createGame(buildProfileBot(DEFAULT_PROFILE));
    g.phase = "auto";
    const preload = g.held.length;
    for (let i = 0; i < 1.4 / 0.02; i++) step(g, autoController(g), 0.02);
    expect(g.held.length).toBe(preload);
    for (let i = 0; i < 2 / 0.02; i++) step(g, autoController(g), 0.02);
    expect(g.held.length).toBeLessThan(preload);
  });

  it("tips the staged CELL in the first few seconds, like the real routine", () => {
    // Real first TIP lands around 3.5 s: three POLLEN onto the three staged
    // NECTAR, shot from the starting TILE before the robot has gone anywhere.
    for (const seed of [2, 3, 4]) {
      seedRandom(seed);
      const g = createGame(buildProfileBot(DEFAULT_PROFILE));
      g.phase = "auto";
      for (let i = 0; i < 6 / 0.02; i++) step(g, autoController(g), 0.02);
      expect(g.score.autoTips).toBeGreaterThanOrEqual(1);
    }
  });

  it("crosses the FIELD after the first TIP, because the mouth swaps ends", () => {
    const g = run(3);
    // It must have shot from BOTH ends: it starts on its own wall and the
    // second volley has to come from the opposite end of the FIELD.
    expect(g.hiveFlip[OWN_HIVE]).toBe(0); // two tips returns the HIVE to its start state
    expect(g.robot.y).toBeLessThan(FIELD / 2 + 20); // finishes up at the far end
  });

  it("scoops the GARDEN tape on the way past", () => {
    const g = run(5);
    const left = g.pieces.filter((p) => inRect(p.x, p.y, RED_GARDEN)).length;
    // It takes what it needs and moves on, so one may be left on the tape once
    // the CELL is already loaded enough to go over.
    expect(left).toBeLessThanOrEqual(1);
    expect(g.score.garden).toBeLessThan(GARDEN_START_POLLEN);
  });
});

describe("what it takes to TIP a CELL", () => {
  // Straight off the team's own table. A CELL goes over on torque, not count, so
  // where a ball settles decides the marginal loads: "reliable" means it goes
  // over wherever the balls land, "borderline" means placement decides, and
  // "never" means it will not go over even with every ball out on the lip.
  const RELIABLE: Array<[pollen: number, nectar: number]> = [
    [8, 0],
    [7, 1],
    [5, 2],
    [3, 3],
    [2, 4],
    [0, 5],
  ];
  const BORDERLINE: Array<[pollen: number, nectar: number]> = [
    [6, 1],
    [4, 2],
    [1, 4],
  ];
  const NEVER: Array<[pollen: number, nectar: number]> = [
    [7, 0],
    [5, 1],
    [3, 2],
    [0, 4],
  ];
  const cell = (pollen: number, nectar: number) =>
    [...Array<PieceKind>(pollen).fill("pollen"), ...Array<PieceKind>(nectar).fill("nectar")];
  // Arms for a whole CELL loaded at one extreme: every ball out on the lip
  // (most leverage) or every ball tucked up by the hinge (least).
  const allOut = (n: number) => Array<number>(n).fill(landingArm(-CELL_OPEN_SLOPE / 2));
  const allIn = (n: number) => Array<number>(n).fill(landingArm(CELL_OPEN_SLOPE / 2));

  it.each(RELIABLE)("goes over on %i POLLEN + %i NECTAR wherever they land", (p, n) => {
    const c = cell(p, n);
    expect(cellLoad(c, allIn(c.length))).toBeGreaterThanOrEqual(TIP_TORQUE);
  });

  it.each(BORDERLINE)("is borderline on %i POLLEN + %i NECTAR", (p, n) => {
    const c = cell(p, n);
    expect(cellLoad(c, allIn(c.length))).toBeLessThan(TIP_TORQUE);
    expect(cellLoad(c, allOut(c.length))).toBeGreaterThanOrEqual(TIP_TORQUE);
  });

  it.each(NEVER)("will not go over on %i POLLEN + %i NECTAR", (p, n) => {
    const c = cell(p, n);
    expect(cellLoad(c, allOut(c.length))).toBeLessThan(TIP_TORQUE);
  });

  it("uses the published element weights", () => {
    expect(PIECE_WEIGHT.pollen).toBeCloseTo(0.055, 10);
    expect(PIECE_WEIGHT.nectar).toBeCloseTo(0.091, 10);
  });

  it("gives a ball on the outer lip more leverage than one by the hinge", () => {
    expect(landingArm(-CELL_OPEN_SLOPE / 2)).toBeGreaterThan(1);
    expect(landingArm(CELL_OPEN_SLOPE / 2)).toBeLessThan(1);
    expect(landingArm(0)).toBeCloseTo(1, 10);
  });

  it("stages 3 NECTAR in the up CELL only, so the fresh one needs a full load", () => {
    const g = createGame(testBot);
    expect(g.hiveCell[OWN_HIVE]).toHaveLength(HIVE_START_NECTAR);
    expect(g.hiveCellArm[OWN_HIVE]).toHaveLength(HIVE_START_NECTAR);
    expect(g.hiveDownCell[OWN_HIVE]).toHaveLength(0);
  });

  it("needs 4 more POLLEN on the staged NECTAR, which is what our AUTO does", () => {
    const g = createGame(testBot);
    g.phase = "teleop";
    g.time = 40;
    step(g, NO_INPUT, 0.02);
    expect(g.score.teleopTips).toBe(0);
    expect(g.hiveFlip[OWN_HIVE]).toBe(0);
    // The staged NECTAR have settled deep in the tub, close to the pivot, so
    // they carry less leverage than a freshly lobbed ball. Three POLLEN leaves
    // it short however they land; the fourth takes it over however they land.
    const stagedArms = Array<number>(HIVE_START_NECTAR).fill(STAGED_ARM);
    // cell() lays the POLLEN out first and the NECTAR after it, so the arms
    // have to be in that same order to line up element for element.
    const withStaged = (p: number, arm: number) => [
      ...Array<number>(p).fill(arm),
      ...stagedArms,
    ];
    const three = cell(3, HIVE_START_NECTAR);
    const four = cell(4, HIVE_START_NECTAR);
    expect(cellLoad(three, withStaged(3, landingArm(-CELL_OPEN_SLOPE / 2)))).toBeLessThan(
      TIP_TORQUE,
    );
    expect(
      cellLoad(four, withStaged(4, landingArm(CELL_OPEN_SLOPE / 2))),
    ).toBeGreaterThanOrEqual(TIP_TORQUE);
  });

  it("takes a full 8 POLLEN in the fresh CELL, which is our AUTO's two fours", () => {
    const seven = cell(7, 0);
    const eight = cell(8, 0);
    expect(cellLoad(seven, allOut(seven.length))).toBeLessThan(TIP_TORQUE);
    expect(cellLoad(eight, allIn(eight.length))).toBeGreaterThanOrEqual(TIP_TORQUE);
  });
});

describe("HIVE geometry matches the Competition Manual", () => {
  it("puts the CELL mouth lips exactly where Figure 9-10 does", () => {
    const m = cellMouth(0, 0);
    const half = CELL_OPEN_SLOPE / 2;
    // the two ends of the 14" opening, measured down and up the slope
    const lowZ = m.cz - half * m.tz;
    const highZ = m.cz + half * m.tz;
    const lowOut = mouthOut(m, m.cx - m.ax * half * m.th, m.cy - m.ay * half * m.th);
    const highOut = mouthOut(m, m.cx + m.ax * half * m.th, m.cy + m.ay * half * m.th);
    expect(lowZ).toBeCloseTo(53.5, 1); // "Bottom of HIVE Opening above TILES"
    expect(highZ).toBeCloseTo(65.6, 1); // "Top of HIVE Opening above TILES"
    // Derived from Fig 9-9's arm, not assumed: the lips land 19.28" and 12.28"
    // from the pivot axis, which is what reproduces those two heights.
    expect(CELL_OPEN_OFF + lowOut).toBeCloseTo(19.28, 1);
    expect(CELL_OPEN_OFF + highOut).toBeCloseTo(12.28, 1);
    // and the mouth centre is where our own robot aims (15.5" at Meet 2)
    expect(CELL_OPEN_OFF).toBeCloseTo(15.775, 2);
    // the mouth plane leans 30 degrees off vertical, so its normal is 30
    // degrees above horizontal, pointing up and out of the HIVE
    expect(Math.atan2(m.nz, m.nh) * (180 / Math.PI)).toBeCloseTo(30, 4);
    expect(Math.hypot(m.nh, m.nz)).toBeCloseTo(1, 7);
    expect(m.nh * m.th + m.nz * m.tz).toBeCloseTo(0, 7); // orthonormal frame
  });

  it("stands the two HIVES 25.5 inches apart on the FIELD centre", () => {
    // The HIVES sit side by side ALONG the ALLIANCE walls (which are the top and
    // bottom walls), so they are offset in x and their CELLS tip in y. Our own
    // odometry agrees: the aim point holds a fixed coordinate along the
    // hive-to-hive axis while the other coordinate flips on a TIP.
    expect(HIVES[1].x - HIVES[0].x).toBeCloseTo(25.5, 6);
    expect((HIVES[0].x + HIVES[1].x) / 2).toBeCloseTo(72, 6);
    expect(HIVES[0].y).toBeCloseTo(72, 6);
    expect(HIVES[1].y).toBeCloseTo(72, 6);
  });

  it("starts each CELL mouth facing its own ALLIANCE, and swaps it on a TIP", () => {
    // Red's wall is y = 144, so red's CELL starts facing +y and blue's -y. That
    // is why our real auto can empty its preload from the starting TILE without
    // moving, and why it has to cross the FIELD after the first TIP.
    expect(cellMouth(0, 0).side).toBe(1);
    expect(cellMouth(1, 0).side).toBe(-1);
    expect(cellMouth(0, 1).side).toBe(-1);
    // the start pose is on the half its own mouth faces
    expect(onMouthSide(cellMouth(0, 0), HIVES[0], START_X, START_Y)).toBe(true);
    expect(onMouthSide(cellMouth(0, 1), HIVES[0], START_X, START_Y)).toBe(false);
  });
});

describe("the GARDENS are built to the manual", () => {
  it("is a 23 by 2 inch tape line flush into a corner, one per ALLIANCE", () => {
    expect(RED_GARDEN.w).toBe(23);
    expect(RED_GARDEN.h).toBe(2);
    expect(BLUE_GARDEN.w).toBe(23);
    expect(BLUE_GARDEN.h).toBe(2);
    // Opposite corners of the FIELD: ours against the bottom-left, blue's
    // against the top-right (Figure 10-2).
    expect(RED_GARDEN.x).toBe(0);
    expect(RED_GARDEN.y + RED_GARDEN.h).toBe(FIELD);
    expect(BLUE_GARDEN.x + BLUE_GARDEN.w).toBe(FIELD);
    expect(BLUE_GARDEN.y).toBe(0);
  });

  it("stages 4 POLLEN in each, in a line from the ALLIANCE AREA corner", () => {
    const g = createGame(buildProfileBot(DEFAULT_PROFILE));
    const inGarden = (r: typeof RED_GARDEN) =>
      g.pieces.filter((p) => p.kind === "pollen" && inRect(p.x, p.y, r));
    expect(inGarden(RED_GARDEN)).toHaveLength(GARDEN_START_POLLEN);
    expect(inGarden(BLUE_GARDEN)).toHaveLength(GARDEN_START_POLLEN);
    // They touch, out from the corner nearest that ALLIANCE AREA: ours is past
    // the left-hand wall, blue's past the right-hand one.
    const red = inGarden(RED_GARDEN).map((p) => p.x).sort((a, b) => a - b);
    expect(red[0]).toBeCloseTo(POLLEN_RADIUS, 2);
    expect(red[1] - red[0]).toBeCloseTo(POLLEN_RADIUS * 2, 2);
    const blue = inGarden(BLUE_GARDEN).map((p) => p.x).sort((a, b) => b - a);
    expect(blue[0]).toBeCloseTo(FIELD - POLLEN_RADIUS, 2);
  });

  it("scores the 4 on our tape, and stops scoring one taken off it", () => {
    const g = createGame(buildProfileBot(DEFAULT_PROFILE));
    g.phase = "teleop";
    g.time = 40;
    expect(g.score.garden).toBe(GARDEN_START_POLLEN);
    // Knock one off the line: the GARDEN is assessed from what is in the zone,
    // so the tally has to drop.
    const taken = g.pieces.findIndex((p) => inRect(p.x, p.y, RED_GARDEN));
    g.pieces[taken].y = 100;
    step(g, NO_INPUT, 1 / 60);
    expect(g.score.garden).toBe(GARDEN_START_POLLEN - 1);
  });
});

describe("the two CELLS of a HIVE are a mirrored pair, not a 180-degree pair", () => {
  // The HIVE's own frame: [across the pivot axis, up, along the tip axis].
  // Rocking the HIVE turns it about the across axis, which in three.js maps
  // (up, tip) -> (u cos - t sin, u sin + t cos).
  const rock = (v: readonly [number, number, number], a: number): [number, number, number] => [
    v[0],
    v[1] * Math.cos(a) - v[2] * Math.sin(a),
    v[1] * Math.sin(a) + v[2] * Math.cos(a),
  ];

  for (const side of [1, -1]) {
    it(`puts the up CELL's mouth where the physics aims, facing ${side > 0 ? "+y" : "-y"}`, () => {
      // The CELL built with sgn = +1 is the up one at rest; the other comes up
      // once the HIVE has rocked.
      const pose = cellPose(side);
      const a = hiveRock(side);
      const o = rock(pose.o, a);
      const t = rock(pose.t, a);
      const n = rock(pose.n, a);
      // Mouth centre: half the slope up from the bottom lip.
      const cx = o[0] + (CELL_OPEN_SLOPE / 2) * t[0];
      const up = o[1] + (CELL_OPEN_SLOPE / 2) * t[1];
      const tip = o[2] + (CELL_OPEN_SLOPE / 2) * t[2];

      expect(cx).toBeCloseTo(0, 6);
      expect(up + HIVE_PIVOT_HEIGHT).toBeCloseTo(CELL_OPEN_Z, 4);
      expect(tip).toBeCloseTo(side * CELL_OPEN_OFF, 4);
      // Outward normal: 30 degrees above horizontal, pointing at the ALLIANCE
      // whose half of the FIELD the mouth faces.
      expect(n[1]).toBeCloseTo(CELL_TILT_COS, 4);
      expect(n[2]).toBeCloseTo(side * CELL_TILT_SIN, 4);
    });

    it(`hangs the other CELL below the pivot, mouth down, facing ${side > 0 ? "-y" : "+y"}`, () => {
      const pose = cellPose(-side);
      const a = hiveRock(side);
      const o = rock(pose.o, a);
      const t = rock(pose.t, a);
      const n = rock(pose.n, a);
      const up = o[1] + (CELL_OPEN_SLOPE / 2) * t[1];
      expect(up).toBeLessThan(0);
      expect(n[1]).toBeCloseTo(-CELL_TILT_COS, 4);
      expect(n[2]).toBeCloseTo(-side * CELL_TILT_SIN, 4);
    });
  }

  it("keeps both CELL frames right-handed, so neither is built inside out", () => {
    for (const sgn of [-1, 1]) {
      const { n, t, x } = cellPose(sgn);
      const cross: [number, number, number] = [
        t[1] * n[2] - t[2] * n[1],
        t[2] * n[0] - t[0] * n[2],
        t[0] * n[1] - t[1] * n[0],
      ];
      expect(cross[0]).toBeCloseTo(x[0], 6);
      expect(cross[1]).toBeCloseTo(x[1], 6);
      expect(cross[2]).toBeCloseTo(x[2], 6);
    }
  });
});

describe("the human player enters NECTAR onto the LOADING ZONE tile (G427)", () => {
  const DT = 1 / 60;
  const bot = buildProfileBot(DEFAULT_PROFILE);
  const inZone = (g: ReturnType<typeof createGame>) =>
    g.pieces.filter((p) => p.kind === "nectar" && inRect(p.x, p.y, LOADING_ZONE));

  function teleopWithTips(tips: number) {
    const g = createGame(bot);
    g.phase = "teleop";
    g.time = AUTO_SECONDS;
    g.score.autoTips = tips;
    return g;
  }

  it("enters nothing during AUTO, however many TIPS are banked", () => {
    const g = createGame(bot);
    g.phase = "auto";
    g.score.autoTips = 2;
    for (let i = 0; i < 60 * 10; i++) step(g, NO_INPUT, DT);
    expect(g.nectarEntered).toBe(0);
    expect(inZone(g)).toHaveLength(0);
  });

  it("puts it on the tile as a loose element, not straight into the hopper", () => {
    const g = teleopWithTips(1);
    g.robot.x = 72;
    g.robot.y = 100;
    expect(nectarAvailable(g)).toBe(1);
    for (let i = 0; i < 60 * 3; i++) step(g, NO_INPUT, DT);
    expect(g.nectarEntered).toBe(1);
    // nothing was teleported aboard: the hopper still holds only the 4 preload
    expect(g.held.filter((k) => k === "nectar")).toHaveLength(0);
    const loose = inZone(g);
    expect(loose).toHaveLength(1);
    expect(loose[0].z).toBe(0); // it contacted the TILE, per G427.C
  });

  it("releases every remaining NECTAR once the last minute opens", () => {
    const g = teleopWithTips(0);
    g.robot.x = 72;
    g.robot.y = 100;
    g.time = FLOWER_UNLOCK;
    for (let i = 0; i < Math.ceil((NECTAR_FEED_DELAY * ALLIANCE_NECTAR + 2) / DT); i++) {
      step(g, NO_INPUT, DT);
    }
    expect(g.nectarEntered).toBe(ALLIANCE_NECTAR);
    expect(inZone(g)).toHaveLength(ALLIANCE_NECTAR);
  });

  it("feeds one at a time rather than dumping them all in one frame", () => {
    const g = teleopWithTips(0);
    g.robot.x = 72;
    g.robot.y = 100;
    g.time = FLOWER_UNLOCK;
    step(g, NO_INPUT, DT);
    expect(g.nectarEntered).toBe(1);
    // still only one a moment later, the human is still reaching for the next
    for (let i = 0; i < Math.floor((NECTAR_FEED_DELAY * 0.5) / DT); i++) step(g, NO_INPUT, DT);
    expect(g.nectarEntered).toBe(1);
  });

  it("cannot put one down under a ROBOT camping the LOADING ZONE, and says so", () => {
    const g = teleopWithTips(1);
    g.robot.x = LOADING_ZONE.x + LOADING_ZONE.w / 2;
    g.robot.y = LOADING_ZONE.y + LOADING_ZONE.h / 2;
    g.robot.heading = 0;
    for (let i = 0; i < 60 * 4; i++) step(g, NO_INPUT, DT);
    expect(g.nectarEntered).toBe(0);
    expect(nectarFeedBlocked(g)).toBe(true);
    // clear out and the human can finally put it down
    g.robot.x = 72;
    g.robot.y = 100;
    for (let i = 0; i < 60 * 2; i++) step(g, NO_INPUT, DT);
    expect(g.nectarEntered).toBe(1);
    expect(nectarFeedBlocked(g)).toBe(false);
  });

  it("never stacks one on top of another already waiting", () => {
    const g = teleopWithTips(0);
    g.robot.x = 72;
    g.robot.y = 100;
    g.time = FLOWER_UNLOCK;
    for (let i = 0; i < Math.ceil((NECTAR_FEED_DELAY * ALLIANCE_NECTAR + 2) / DT); i++) {
      step(g, NO_INPUT, DT);
    }
    const loose = inZone(g);
    for (let i = 0; i < loose.length; i++) {
      for (let j = i + 1; j < loose.length; j++) {
        const d = Math.hypot(loose[i].x - loose[j].x, loose[i].y - loose[j].y);
        expect(d).toBeGreaterThan(NECTAR_RADIUS * 2);
      }
    }
  });
});
