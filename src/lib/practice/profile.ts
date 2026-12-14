/**
 * "Your Robot" profile: build a sim bot from real-world measurements of your
 * actual robot, persist it, and keep a measurement guide so the numbers are
 * easy to capture at practice.
 *
 * CAD gives you the shape (footprint + a top-down image). Everything about how
 * the robot performs comes from testing it, so those inputs are in real units.
 */
import type { BotSpec } from "./bots";

export interface ProfileInputs {
  name: string;
  /** Footprint in inches (FTC starts at 18" max, a little expansion is fine). */
  footprintW: number;
  footprintL: number;
  /** Flat-out speed, feet/second (measure over a known distance). */
  topSpeedFps: number;
  /** Seconds to reach roughly full speed from a stop. */
  timeToFullSpeed: number;
  /** Seconds to spin 180 degrees in place. */
  turn180Time: number;
  /** Seconds to grab and store one game piece (intake cycle). */
  intakeCycle: number;
  /** How many pieces it can hold. */
  capacity: number;
  /** Does it have a shooter, or only place pieces? */
  hasShooter: boolean;
  /** Reliable shooting range to the hive, feet. */
  shooterRangeFt: number;
  /** POLLEN make rate at that range, percent. */
  accuracyPct: number;
  /** NECTAR make rate, percent (nectar is usually a bit worse). */
  nectarAccuracyPct: number;
  /** Shots per second. */
  fireRate: number;
  /** Auto-aiming turret (shooter aims itself at the hive, like 8381's). */
  hasTurret: boolean;
  /** Turret swing, total degrees off the robot's rear (8381 is ~90). */
  turretArcDeg: number;
}

/**
 * Pre-filled with team 8381's real robot: mecanum drive, 3-tier rubber-band
 * intake (POLLEN + NECTAR), dual-flywheel under-shooter on a ~90-degree
 * auto-aiming turret, scoring only into the hives. Tweak with real measurements.
 */
export const DEFAULT_PROFILE: ProfileInputs = {
  name: "Team 8381",
  footprintW: 16.2,
  footprintL: 17.6,
  topSpeedFps: 5,
  timeToFullSpeed: 0.5,
  turn180Time: 0.8,
  intakeCycle: 0.5,
  capacity: 4,
  hasShooter: true,
  shooterRangeFt: 12,
  accuracyPct: 90,
  nectarAccuracyPct: 70,
  fireRate: 2.1,
  hasTurret: true,
  turretArcDeg: 90,
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * We drive the real robot at 80% of its flat-out speed for control, so the
 * practice bot is capped the same way. Change this if you run a different cap.
 */
export const SPEED_SCALE = 0.8;

/**
 * The canonical practice robot: team 8381's real machine. The sim is locked to
 * this one bot (no roster, no builder), with the measured footprint and the
 * 80% speed cap applied.
 */
export function buildTeamBot(sprite?: string): BotSpec {
  const bot = buildProfileBot(DEFAULT_PROFILE, sprite);
  return {
    ...bot,
    name: "Team 8381",
    blurb: "Our robot: mecanum drive at 80% speed, auto-aiming under-shooter turret.",
    drive: { ...bot.drive, maxSpeed: Math.round(bot.drive.maxSpeed * SPEED_SCALE) },
    footprint: { w: 16.2, h: 17.6 },
  };
}

/** Turn real measurements into a sim BotSpec. */
export function buildProfileBot(p: ProfileInputs, sprite?: string): BotSpec {
  const maxSpeed = clamp(p.topSpeedFps * 12, 24, 96); // in/s
  // With our friction model the velocity time-constant is maxSpeed/accel, and a
  // robot reaches ~full speed in about 3 time-constants.
  const accel = clamp((3 * maxSpeed) / Math.max(0.15, p.timeToFullSpeed), 60, 600);
  const turnSpeed = clamp(180 / Math.max(0.2, p.turn180Time), 60, 540);
  const w = clamp(p.footprintW, 10, 19);
  const h = clamp(p.footprintL, 10, 19);

  const hasShooter = p.hasShooter && p.shooterRangeFt > 0;
  const range = clamp(p.shooterRangeFt * 12, 12, 140);
  // 100% -> ~1.2deg spread, 50% -> ~14deg.
  const spread = clamp(((100 - p.accuracyPct) / 50) * 12.8 + 1.2, 1, 18);
  const shotCooldown = clamp(1 / Math.max(0.2, p.fireRate), 0.25, 2.5);

  // Rough 0-5 levels just for the stat bars in the menu.
  const intakeLevel = clamp(Math.round(((1.2 / Math.max(0.3, p.intakeCycle)) + p.capacity / 8) * 2.2), 1, 5);
  const shooterLevel = hasShooter
    ? clamp(Math.round(((range / 12 / 10) + p.accuracyPct / 100) / 2 * 5), 1, 5)
    : 0;

  return {
    id: "profile",
    name: p.name || "Your Robot",
    tier: "Specialist",
    blurb: "Your real robot, tuned to measured numbers.",
    drive: { maxSpeed, accel, drag: 3.6, turnSpeed },
    intake: {
      level: intakeLevel,
      range: w / 2 + 4,
      cooldown: clamp(p.intakeCycle, 0.15, 4),
      capacity: clamp(Math.round(p.capacity), 1, 10),
    },
    shooter: hasShooter
      ? {
          level: shooterLevel,
          range,
          spread,
          cooldown: shotCooldown,
          projectileSpeed: clamp(range * 2.2, 150, 340),
        }
      : { level: 0, range: 0, spread: 0, cooldown: 0, projectileSpeed: 0 },
    turret:
      hasShooter && p.hasTurret
        ? {
            arcDeg: clamp(p.turretArcDeg, 20, 360),
            makePollen: clamp(p.accuracyPct / 100, 0.1, 1),
            makeNectar: clamp(p.nectarAccuracyPct / 100, 0.1, 1),
          }
        : undefined,
    color: "#5296ff",
    footprint: { w, h },
    sprite,
  };
}

/** What to measure, shown next to the inputs so the numbers are easy to get. */
export const MEASUREMENTS: { field: keyof ProfileInputs; how: string }[] = [
  { field: "footprintW", how: "Measure the chassis width and length with a tape (inches). FTC starts at 18\" max." },
  { field: "topSpeedFps", how: "Drive flat-out across a known distance and time it. Speed = distance / time (ft/s)." },
  { field: "timeToFullSpeed", how: "From a dead stop, time how long until it stops speeding up (usually 0.3-1.0s)." },
  { field: "turn180Time", how: "Time a 180-degree spin in place. Point-turns are quicker than you'd guess." },
  { field: "intakeCycle", how: "Time from touching a piece to having it secured and ready. Average a few." },
  { field: "shooterRangeFt", how: "The farthest distance you still reliably score from, in feet." },
  { field: "accuracyPct", how: "At that range, out of 10 shots, how many score? That's your percent." },
  { field: "fireRate", how: "Shots per second when feeding continuously (e.g. 2 shots in 1.4s is ~1.4)." },
];

const KEY = "ftc8381-practice-profile";

export interface SavedProfile {
  inputs: ProfileInputs;
  sprite?: string;
}

export function loadProfile(): SavedProfile | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return { inputs: { ...DEFAULT_PROFILE, ...parsed.inputs }, sprite: parsed.sprite };
  } catch {
    return null;
  }
}

export function saveProfile(inputs: ProfileInputs, sprite?: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ inputs, sprite }));
  } catch {
    // storage blocked / full; the in-memory profile still works for this session.
  }
}
