/**
 * "Your Robot" profile: build a sim bot from real-world measurements of your
 * actual robot, persist it, and keep a measurement guide so the numbers are
 * easy to capture at practice.
 *
 * CAD gives you the shape (footprint + a top-down image). Everything about how
 * the robot performs comes from testing it, so those inputs are in real units.
 */
import type { BotSpec } from "./bots";
import { ROBOT } from "./robot-model";

export interface ProfileInputs {
  name: string;
  /** Footprint in inches (FTC starts at 18" max, a little expansion is fine). */
  footprintW: number;
  footprintL: number;
  /** Top FORWARD speed as we actually drive it, feet/second. */
  topSpeedFps: number;
  /** Top STRAFE speed as we actually drive it, feet/second. */
  strafeTopFps: number;
  /** Seconds from a stop to roughly full speed (about 95% of it). */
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
  // Measured on the robot: 15.910551" across and 17.472244" from the intake
  // face to the back. These were 16.2 x 17.6 before, which was close, but the
  // chassis collides as its real oriented box, so the difference shows up in
  // how tight a gap it fits through and in how much of it is in the zone.
  footprintW: 15.910551,
  footprintL: 17.472244,
  // Measured off our own odometry across all twenty League Meet 1 and 2 logs,
  // on the frames where the drive command sat at its cap long enough for the
  // chassis to be up to speed (see MEASUREMENTS for the method). Forward tops
  // out at 48 in/s under our 0.6 straight cap and strafe at 54 in/s under our
  // 0.8 strafe cap, so with our settings the robot is quicker sideways than
  // forwards, which is worth feeling in practice.
  topSpeedFps: 4.0, // 48 in/s
  strafeTopFps: 4.5, // 54 in/s
  // 0.36 s to three quarters of top speed puts the velocity time constant at
  // 0.26 s, so about 95% of it inside 0.78 s.
  timeToFullSpeed: 0.78,
  // Sustained yaw tops out at 265 deg/s, which the heading trace agrees with.
  turn180Time: 0.68,
  // 4 POLLEN out of the GARDEN takes 1.25 s (0.31 s each) and 4 out of a
  // FLOWER takes 2.03 s through the proboscis (0.51 s each); call it 0.42.
  intakeCycle: 0.42,
  capacity: 4,
  hasShooter: true,
  shooterRangeFt: 12,
  accuracyPct: 98,
  nectarAccuracyPct: 70,
  fireRate: 2.1,
  hasTurret: true,
  turretArcDeg: 90,
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * The stick caps we actually drive with. These are already baked into the
 * measured speeds above, so they are here to be shown in the UI rather than
 * multiplied in again.
 */
export const STRAIGHT_CAP = 0.6;
export const STRAFE_CAP = 0.8;

/**
 * The canonical practice robot: team 8381's real machine. The sim is locked to
 * this one bot (no roster, no builder), with the measured footprint.
 */
export function buildTeamBot(sprite?: string): BotSpec {
  const bot = buildProfileBot(DEFAULT_PROFILE, sprite);
  return {
    ...bot,
    name: "Team 8381",
    blurb: "Our robot: mecanum drive at our own stick caps, auto-aiming under-shooter turret.",
    footprint: { w: ROBOT.width, h: ROBOT.length },
  };
}

/** Turn real measurements into a sim BotSpec. */
export function buildProfileBot(p: ProfileInputs, sprite?: string): BotSpec {
  const maxSpeed = clamp(p.topSpeedFps * 12, 24, 96); // in/s
  // With our friction model the velocity time-constant is maxSpeed/accel, and a
  // robot reaches ~full speed in about 3 time-constants.
  const accel = clamp((3 * maxSpeed) / Math.max(0.15, p.timeToFullSpeed), 60, 600);
  const turnSpeed = clamp(180 / Math.max(0.2, p.turn180Time), 60, 540);
  const strafeFactor = clamp(p.strafeTopFps / Math.max(0.5, p.topSpeedFps), 0.4, 1.4);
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
    drive: { maxSpeed, accel, drag: 3.6, turnSpeed, strafeFactor },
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
  { field: "topSpeedFps", how: "Hold the straight stick at your cap down a long run and read the odometry once the speed stops climbing (ft/s). Ours is 48 in/s at a 0.6 cap." },
  { field: "strafeTopFps", how: "Same run sideways, at your strafe cap. Ours is 54 in/s at 0.8, so we strafe faster than we drive." },
  { field: "timeToFullSpeed", how: "From a dead stop, time how long until it stops speeding up (usually 0.3-1.0s)." },
  { field: "turn180Time", how: "Time a 180-degree spin in place, or divide 180 by the yaw rate the logs settle at. Ours settles at 265 deg/s." },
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
