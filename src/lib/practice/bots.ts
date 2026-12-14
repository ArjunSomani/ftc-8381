/**
 * Bot roster and custom-builder for the driver practice simulator.
 *
 * Stats are in field units (inches) and seconds so they map straight onto the
 * physics step. Levels run 0 (none) to 5 (elite). A "variety of possible bots
 * with various intakes and shooters of different levels" is the whole point, so
 * the roster spreads across tiers and a couple of specialists.
 */

export type Tier = "Rookie" | "Starter" | "Mid" | "Competitive" | "Elite" | "Specialist";

export interface DriveSpec {
  /** Top speed, inches/second. A real FTC bot is ~60-70 in/s flat out. */
  maxSpeed: number;
  /**
   * Top STRAFE speed as a fraction of `maxSpeed`. Mecanum rollers are about
   * 85% as efficient sideways as they are forward, so this is usually below 1,
   * but a bot that caps its strafe stick higher than its straight stick (ours
   * runs 0.8 against 0.6) comes out faster sideways than forwards. Defaults to
   * 0.86 when a bot does not say.
   */
  strafeFactor?: number;
  /** Acceleration, inches/second^2. Lower = more momentum / harder to control. */
  accel: number;
  /** How fast friction bleeds speed when you let off, 1/second. */
  drag: number;
  /** Turn rate, degrees/second. */
  turnSpeed: number;
}

export interface IntakeSpec {
  level: number; // 0-5
  /** How far from the robot center a piece gets sucked in, inches. */
  range: number;
  /** Seconds between picking up one piece and the next. */
  cooldown: number;
  /** Max pieces the robot can hold. */
  capacity: number;
}

export interface ShooterSpec {
  level: number; // 0-5 (0 = no shooter, can only place in flowers/garden)
  /** Effective shooting range to the hive, inches. */
  range: number;
  /** Aim spread, degrees (lower = more accurate). */
  spread: number;
  /** Seconds between shots. */
  cooldown: number;
  /**
   * Ground-track projectile speed, inches/second: the horizontal component of
   * the shot. The real exit speed off the flywheel is larger (projectileSpeed /
   * cos(exitAngle)), since an undershooter sends most of its energy upward.
   */
  projectileSpeed: number;
  /**
   * Launcher exit angle above horizontal, degrees. An "undershooter" lobs the
   * ball up and over so it drops into the raised cell; 8381 runs ~65 degrees.
   * Defaults to 65 when omitted.
   */
  exitAngleDeg?: number;
}

/** Default launcher exit angle (undershooter) when a bot doesn't specify one. */
export const DEFAULT_EXIT_ANGLE = 65;

export interface BotSpec {
  id: string;
  name: string;
  tier: Tier;
  blurb: string;
  drive: DriveSpec;
  intake: IntakeSpec;
  shooter: ShooterSpec;
  /** Accent color for the chassis. */
  color: string;
  /** Real footprint in inches (w across the field x, h along y). Defaults to 18x18. */
  footprint?: { w: number; h: number };
  /** Optional top-down sprite (data URL) drawn as the chassis. */
  sprite?: string;
  /**
   * Auto-aiming turret (like 8381's). When present, the shooter locks onto the
   * best hive within range and within `arcDeg` of the robot's rear, and shots
   * score by make-rate instead of manual aim. Robot heading no longer matters
   * for shooting, only for keeping a hive in the turret's window.
   */
  turret?: { arcDeg: number; makePollen: number; makeNectar: number };
}

/** Default chassis half-size when a bot has no explicit footprint (18" cube). */
export const DEFAULT_RADIUS = 9;

/** Effective collision radius from a bot's footprint. */
export function botRadius(bot: BotSpec): number {
  if (!bot.footprint) return DEFAULT_RADIUS;
  return (bot.footprint.w + bot.footprint.h) / 4;
}

export const ROSTER: BotSpec[] = [
  {
    id: "pushbot",
    name: "Rookie Push Bot",
    tier: "Rookie",
    blurb: "No shooter. Slow but steady. Score by placing pieces in flowers and the garden.",
    drive: { maxSpeed: 42, accel: 110, drag: 3.2, turnSpeed: 180 },
    intake: { level: 1, range: 7, cooldown: 0.6, capacity: 2 },
    shooter: { level: 0, range: 0, spread: 0, cooldown: 0, projectileSpeed: 0 },
    color: "#8b9bb4",
  },
  {
    id: "starter",
    name: "Starter Bot",
    tier: "Starter",
    blurb: "A short-range lobber and a small intake. A solid first build.",
    drive: { maxSpeed: 52, accel: 140, drag: 3.4, turnSpeed: 210 },
    intake: { level: 2, range: 8, cooldown: 0.45, capacity: 3 },
    shooter: { level: 2, range: 48, spread: 9, cooldown: 0.9, projectileSpeed: 150 },
    color: "#5aa9e6",
  },
  {
    id: "mid",
    name: "League Workhorse",
    tier: "Mid",
    blurb: "Balanced all around. Decent shooter, roomy intake, quick enough to cycle.",
    drive: { maxSpeed: 60, accel: 170, drag: 3.6, turnSpeed: 240 },
    intake: { level: 3, range: 9, cooldown: 0.38, capacity: 4 },
    shooter: { level: 3, range: 66, spread: 6.5, cooldown: 0.7, projectileSpeed: 185 },
    color: "#2dd4bf",
  },
  {
    id: "comp",
    name: "Competitor",
    tier: "Competitive",
    blurb: "Fast and accurate. Long shots land, and it cycles in a hurry.",
    drive: { maxSpeed: 66, accel: 200, drag: 3.8, turnSpeed: 270 },
    intake: { level: 4, range: 10, cooldown: 0.3, capacity: 5 },
    shooter: { level: 4, range: 84, spread: 4, cooldown: 0.5, projectileSpeed: 220 },
    color: "#5296ff",
  },
  {
    id: "elite",
    name: "Elite Bot",
    tier: "Elite",
    blurb: "Top of the roster. Rips across the field and drops shots from anywhere.",
    drive: { maxSpeed: 74, accel: 240, drag: 4.0, turnSpeed: 310 },
    intake: { level: 5, range: 11, cooldown: 0.24, capacity: 6 },
    shooter: { level: 5, range: 108, spread: 2.5, cooldown: 0.38, projectileSpeed: 260 },
    color: "#f2b705",
  },
  {
    id: "intake",
    name: "Intake Specialist",
    tier: "Specialist",
    blurb: "A vacuum with wheels. Huge pickup range and capacity, but a weak lob.",
    drive: { maxSpeed: 58, accel: 165, drag: 3.6, turnSpeed: 230 },
    intake: { level: 5, range: 14, cooldown: 0.18, capacity: 8 },
    shooter: { level: 2, range: 44, spread: 10, cooldown: 1.0, projectileSpeed: 145 },
    color: "#7bd389",
  },
  {
    id: "sharpshooter",
    name: "Sharpshooter",
    tier: "Specialist",
    blurb: "Dead-eye from downtown, but only carries a couple pieces at a time.",
    drive: { maxSpeed: 62, accel: 180, drag: 3.7, turnSpeed: 250 },
    intake: { level: 2, range: 8, cooldown: 0.5, capacity: 2 },
    shooter: { level: 5, range: 120, spread: 1.6, cooldown: 0.32, projectileSpeed: 280 },
    color: "#ef6f6c",
  },
];

export function getBot(id: string): BotSpec | undefined {
  return ROSTER.find((b) => b.id === id);
}

/** Levels the custom builder exposes (1-5). */
export interface CustomLevels {
  driveSpeed: number; // 1-5
  intake: number; // 1-5
  shooter: number; // 0-5 (0 = no shooter)
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Build a bot from 1-5 slider levels, interpolating across sensible ranges. */
export function buildCustomBot(levels: CustomLevels): BotSpec {
  const d = (levels.driveSpeed - 1) / 4; // 0..1
  const i = (levels.intake - 1) / 4;
  const sLevel = levels.shooter;
  const s = sLevel <= 0 ? 0 : (sLevel - 1) / 4;

  return {
    id: "custom",
    name: "Your Build",
    tier: "Specialist",
    blurb: "A bot you tuned yourself. Adjust the sliders and run it.",
    drive: {
      maxSpeed: lerp(42, 74, d),
      accel: lerp(110, 240, d),
      drag: lerp(3.2, 4.0, d),
      turnSpeed: lerp(180, 310, d),
    },
    intake: {
      level: levels.intake,
      range: lerp(7, 13, i),
      cooldown: lerp(0.6, 0.22, i),
      capacity: Math.round(lerp(2, 7, i)),
    },
    shooter:
      sLevel <= 0
        ? { level: 0, range: 0, spread: 0, cooldown: 0, projectileSpeed: 0 }
        : {
            level: sLevel,
            range: lerp(44, 115, s),
            spread: lerp(10, 2, s),
            cooldown: lerp(1.0, 0.36, s),
            projectileSpeed: lerp(145, 270, s),
          },
    color: "#5296ff",
  };
}

/** A 0-5 level as a short label. */
export function levelLabel(level: number): string {
  return ["none", "basic", "fair", "good", "strong", "elite"][Math.max(0, Math.min(5, Math.round(level)))];
}
