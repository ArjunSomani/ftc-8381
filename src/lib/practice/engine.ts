/**
 * Driver practice simulation engine.
 *
 * Pure-ish state + step functions so the scoring and physics can be unit tested
 * away from the canvas. The component owns a mutable GameState and calls step()
 * each animation frame. Units: inches, seconds, degrees.
 *
 * The sim is a single-robot RED-driver practice: you score your own (red) HIVE,
 * the red GARDEN, and the FLOWERS. The blue HIVE/GARDEN are shown for realism but
 * belong to the (absent) opponent. Scoring follows BIOBUZZ Table 10-2 and the
 * Section 10.3 staging exactly.
 */
import { botRadius, DEFAULT_EXIT_ANGLE, type BotSpec } from "./bots";
import { TURRET_AXIS_BEHIND, muzzleLead, muzzleReach } from "./robot-model";
import {
  FIELD,
  HIVES,
  OWN_HIVE,
  FLOWERS,
  RED_GARDEN,
  BLUE_GARDEN_PIECES,
  LOADING_ZONE,
  FIELD_PIECES,
  GARDEN_PIECES,
  TIP_TORQUE,
  cellLoad,
  landingArm,
  STAGED_ARM,
  HIVE_UP_SIDE0,
  onMouthSide,
  START_X,
  START_Y,
  START_HEADING,
  LEAVE_CLEAR,
  AFRAME_LEGS,
  upCell,
  cellMouth,
  downMouth,
  insideMouth,
  type CellMouth,
  CELL_OPEN_W,
  CELL_OPEN_SLOPE,
  CELL_OPEN_Z,
  CELL_DEPTH,
  MUZZLE_HEIGHT,
  FLOWER_START_POLLEN,
  GARDEN_START_POLLEN,
  ALLIANCE_NECTAR,
  ROBOT_PRELOAD_POLLEN,
  POLLEN_RADIUS,
  NECTAR_RADIUS,
  inRect,
  type Rect,
  dist,
  type SpawnPoint,
} from "./field";
import { DEFAULT_THRESHOLDS } from "../scoring";

export const AUTO_SECONDS = 30;
export const TELEOP_SECONDS = 120;
export const MATCH_SECONDS = AUTO_SECONDS + TELEOP_SECONDS; // 150 (2:30)

/** FLOWER scoring + full NECTAR release both unlock at 1:00 remaining (G410). */
export const FLOWER_UNLOCK = MATCH_SECONDS - 60; // 90s elapsed

/** NECTAR staged in each up CELL at the start (Fig 10-2). */
export const HIVE_START_NECTAR = 3;

/** Point values (BIOBUZZ Table 10-2). */
export const PTS = {
  leave: 3, // AUTO only
  park: 5, // AUTO and TELEOP
  tip: 20, // AUTO and TELEOP
  cell: 2, // TELEOP (assessed at end of MATCH)
  flower: 2, // TELEOP (last 60s only)
  bottomNectar: 5, // TELEOP
  garden: 1, // TELEOP (assessed at end)
} as const;

/**
 * SWARM is an alliance total (two robots) in the real game, so a solo driver
 * can't reach 16 from LEAVE+PARK alone. We use a solo-friendly bar so the goal
 * still means something in practice. POLLINATOR thresholds (TIPS) are solo-fair.
 */
export const SOLO_SWARM = 10;

/** Tip animation length (s) and a cap on loose field pieces for clutter/perf. */
export const TIP_ANIM = 0.5;
export const MAX_FIELD_PIECES = 48;

export type Phase = "pre" | "auto" | "teleop" | "done";
export type PieceKind = "pollen" | "nectar";

/**
 * Which scripted autonomous to run. Real FTC autos are described as "preload +
 * N cycles": leave the line, score what you can, park. Here that is a choice of
 * how many HIVE TIPS to go for before parking:
 *   one-tip  -> leave, tip the hive once, park early (safe, repeatable)
 *   two-tip  -> leave, tip twice, then park (aggressive, needs a refill cycle)
 */

export interface Piece {
  x: number;
  y: number;
  kind: PieceKind;
  /** In-plane roll velocity, inches/second. */
  vx: number;
  vy: number;
  /** Height above the floor and vertical velocity (for hive spills falling). */
  z: number;
  vz: number;
}

/** Physics constants for the loose game pieces. */
export const GRAVITY = 386; // in/s^2 (~9.8 m/s^2)
const ROLL_DAMP = 1.9; // rolling friction (per second, exponential)
const WALL_RESTITUTION = 0.45; // energy kept bouncing off a wall
const FLOOR_RESTITUTION = 0.35; // bounce when a falling piece lands
const REST_SPEED = 2.2; // below this the piece is treated as settled
const AIR_DRAG = 0.22; // light drag on airborne pieces (per second, exponential)
/**
 * How much harder the chassis brakes with the sticks at rest than it does under
 * power, measured off our own odometry: 0.30 s from 40 in/s to a stop.
 */
const COAST_BRAKE = 1.8;
const BALL_RESTITUTION = 0.5; // bounciness of piece-on-piece contacts
const KNOCK_E = 0.35; // extra kick when the robot bumps a piece off its side
const MIN_SHOVE = 10; // in/s nudge even a near-still robot gives a touched piece
const SUCK_RANGE = 7; // extra reach of the front intake's pull-in zone
const SUCK_ACCEL = 150; // in/s^2 the intake draws a piece toward the mouth

export interface Projectile {
  x: number;
  y: number;
  /** Ground-track velocity, inches/second (the horizontal component). */
  vx: number;
  vy: number;
  /** Height above the floor and vertical velocity: a real ballistic arc. */
  z: number;
  vz: number;
  kind: PieceKind;
}

/**
 * Ground-track speed (in/s) that lands a shot at horizontal distance `d` in a
 * target whose rim is `dz` above the muzzle, fired at `angleRad` above level.
 *
 * From the arc z(t) = dz: with v_h the horizontal speed, t = d / v_h, so
 *   dz = d*tan(angle) - g*d^2 / (2*v_h^2)   =>   v_h = d * sqrt(g / (2*(d*tan - dz))).
 * Returns null when the target can't be reached at this angle (the arc would
 * still be climbing, or already past its apex, when it gets there) -- i.e. you
 * are too close for an undershooter to drop the ball in.
 */
export function solveLaunchSpeed(d: number, dz: number, angleRad: number): number | null {
  const denom = d * Math.tan(angleRad) - dz;
  if (denom <= 0.5) return null;
  return d * Math.sqrt(GRAVITY / (2 * denom));
}

export interface Flash {
  x: number;
  y: number;
  text: string;
  color: string;
  ttl: number;
}

export interface Score {
  autoLeave: number; // 0 or PTS.leave
  autoPark: number; // 0 or PTS.park
  autoTips: number; // count (x20)
  teleopTips: number; // count (x20)
  cellsRemaining: number; // elements left in the OWN up CELL at assessment (x2)
  flowerElements: number; // elements scored in FLOWERS (x2, last 60s)
  bottomNectar: number; // count of bottom-NECTAR bonuses (x5)
  garden: number; // elements in the RED GARDEN (x1)
  teleopPark: number; // 0 or PTS.park
}

export interface Input {
  /** Robot-frame drive, each component in [-1, 1]. */
  fwd: number;
  strafe: number;
  /** Turn rate in [-1, 1] (manual). */
  turn: number;
  /** Absolute heading to face, radians, or null to use manual turn only. */
  aimHeading: number | null;
  shoot: boolean;
  deposit: boolean;
  /**
   * Whether the front intake is live. Off while the shooter is being fed
   * from a standing pose, so a loose element rolling past does not get
   * scooped up mid-burst. Defaults to on.
   */
  intake?: boolean;
}

export const NO_INPUT: Input = {
  fwd: 0,
  strafe: 0,
  turn: 0,
  aimHeading: null,
  shoot: false,
  deposit: false,
};

export interface GameState {
  bot: BotSpec;
  phase: Phase;
  /** Which step of our scripted AUTO is running (see autoController). */
  autoStep: number;
  /** Match time the current AUTO step began, used to bail out of a jam. */
  autoStepAt: number;
  time: number; // seconds elapsed (0..MATCH_SECONDS)
  robot: { x: number; y: number; heading: number; vx: number; vy: number };
  held: PieceKind[];
  pieces: Piece[];
  projectiles: Projectile[];
  /** Contents of each HIVE's up-facing CELL (kinds), staged with 3 NECTAR. */
  hiveCell: PieceKind[][];
  /**
   * Lever arm of each element in `hiveCell`, from where it crossed the mouth.
   * A ball that settled against the outer lip has more leverage than one that
   * stopped near the hinge, which is what makes some loads borderline.
   */
  hiveCellArm: number[][];
  /** Contents of each HIVE's DOWN-facing CELL. Staged with 3 NECTAR at the start
   * and rotated up (keeping its elements) the next time the hive tips, so a
   * second tip only needs 3 more elements, not a full 6. */
  /**
   * Contents of each HIVE's DOWN-facing CELL. Always empty: the CELL mouth
   * leans 30 degrees past vertical when it is down, so nothing stays in it.
   * Kept so the renderers can show it, and so a TIP visibly empties the hive.
   */
  hiveDownCell: PieceKind[][];
  /** Which bi-stable state each hive is tilted to (0/1), toggles on every TIP. */
  hiveFlip: number[];
  /** Tip animation timer per hive (counts down). */
  hiveAnim: number[];
  /** Elements the robot has placed in each FLOWER's top scoring volume. Scoring
   * depends on OWNERSHIP: an element only scores if the alliance owns the flower
   * (its NECTAR is the top-most of its color), so pollen placed with no NECTAR
   * in the flower earns nothing until a NECTAR is added. */
  flowerStore: { pollen: number; nectar: number }[];
  /** POLLEN remaining in each flower bottom (proboscis can extract these). */
  flowerPollen: number[];
  /** NECTAR the human player has entered through the LOADING ZONE so far. */
  nectarEntered: number;
  /**
   * Seconds until the human player can put the next NECTAR down. A DRIVE TEAM
   * member has to pick one up off the ALLIANCE AREA floor and lean over the
   * wall, so they do not appear instantly or all at once.
   */
  nectarFeedTimer: number;
  leaveLogged: boolean;
  intakeTimer: number;
  shootTimer: number;
  /**
   * How close the flywheel is to its running speed, 0 to 1. Measured off our
   * own logs: from rest it reaches 90 percent in about 0.74 s, and once it is
   * up an element passing through costs it only about 9 percent, because the
   * steel stack on the motor shaft carries far more energy than a foam ball
   * takes away. That small dip is also why our shot counter under-reports.
   */
  flywheel: number;
  score: Score;
  flashes: Flash[];
  /** Transient one-frame signals for sound/feedback hooks. */
  justShot: boolean;
  justScored: boolean;
  /** Optional loaded top-down sprite for the chassis. */
  spriteImg: HTMLImageElement | null;
  /** Absolute turret heading (radians) for rendering the barrel. */
  turretAngle: number;
  /** Whether the turret currently has a hive locked. */
  turretLocked: boolean;
  /**
   * How far the proboscis is out, 0 stowed to 1 fully extended. The lead-screw
   * slide only reaches while we are drawing POLLEN out of a FLOWER; it has to
   * be tucked in to drive, so it runs back in as soon as we pull away.
   */
  proboscis: number;
}

export function createGame(bot: BotSpec): GameState {
  return {
    bot,
    phase: "pre",
    autoStep: 0,
    autoStepAt: 0,
    time: 0,
    robot: { x: START_X, y: START_Y, heading: START_HEADING, vx: 0, vy: 0 },
    // Robots start the MATCH pre-loaded with 4 POLLEN (manual 10.3.4).
    held: Array(Math.min(ROBOT_PRELOAD_POLLEN, bot.intake.capacity)).fill("pollen") as PieceKind[],
    pieces: [...FIELD_PIECES, ...GARDEN_PIECES, ...BLUE_GARDEN_PIECES].map((p: SpawnPoint) => ({
      ...p,
      vx: 0,
      vy: 0,
      z: 0,
      vz: 0,
    })),
    projectiles: [],
    // 3 NECTAR staged in each up CELL (Fig 10-2).
    hiveCell: HIVES.map(() => Array(HIVE_START_NECTAR).fill("nectar") as PieceKind[]),
    hiveCellArm: HIVES.map(() => Array(HIVE_START_NECTAR).fill(STAGED_ARM) as number[]),
    // Fig 10-2 stages 3 NECTAR in each UPWARD-facing CELL only (6 total). The
    // down-facing CELL starts empty, so the second TIP needs a full load.
    hiveDownCell: HIVES.map(() => [] as PieceKind[]),
    hiveFlip: HIVES.map(() => 0),
    hiveAnim: HIVES.map(() => 0),
    flowerStore: FLOWERS.map(() => ({ pollen: 0, nectar: 0 })),
    flowerPollen: FLOWERS.map(() => FLOWER_START_POLLEN),
    nectarEntered: 0,
    nectarFeedTimer: 0,
    leaveLogged: false,
    intakeTimer: 0,
    shootTimer: 0,
    flywheel: 0,
    score: {
      autoLeave: 0,
      autoPark: 0,
      autoTips: 0,
      teleopTips: 0,
      // The 3 staged NECTAR already sit in the own up CELL (2 pts each at end).
      cellsRemaining: HIVE_START_NECTAR,
      flowerElements: 0,
      bottomNectar: 0,
      // 4 POLLEN staged in the red GARDEN already score 1 each.
      garden: GARDEN_START_POLLEN,
      teleopPark: 0,
    },
    flashes: [],
    justShot: false,
    justScored: false,
    spriteImg: null,
    turretAngle: 0,
    turretLocked: false,
    proboscis: 0,
  };
}

export function totalScore(
  s: Score,
  final = false,
): { auto: number; teleop: number; total: number; tips: number; projected: number } {
  // Scoring is assessed per the manual's timing (Section 10.4.2):
  //  - LEAVE and AUTO PARK at the end of AUTO, HIVE TIPS throughout -> these are
  //    banked live as they happen.
  //  - POLLEN/NECTAR remaining in a CELL, FLOWER elements, the bottom-NECTAR
  //    bonus, GARDEN elements, and TELEOP PARK are all assessed only at the END
  //    of the match. So they do NOT count toward the running score during play;
  //    they are folded in only once the match is `final` (phase === "done").
  const auto = s.autoLeave + s.autoPark + s.autoTips * PTS.tip;
  const teleopLive = s.teleopTips * PTS.tip;
  const endgame =
    s.cellsRemaining * PTS.cell +
    s.flowerElements * PTS.flower +
    s.bottomNectar * PTS.bottomNectar +
    s.garden * PTS.garden +
    s.teleopPark;
  const teleop = teleopLive + (final ? endgame : 0);
  // `projected` is the score if the buzzer sounded now (live points + the
  // end-of-match tally), shown to the driver as feedback without banking it.
  const projected = auto + teleopLive + endgame;
  return { auto, teleop, total: auto + teleop, tips: s.autoTips + s.teleopTips, projected };
}

export interface RpState {
  swarm: boolean;
  pollinator1: boolean;
  pollinator2: boolean;
  swarmValue: number;
  tips: number;
}

export function rpState(s: Score): RpState {
  const swarmValue = s.autoLeave + s.autoPark + s.teleopPark;
  const tips = s.autoTips + s.teleopTips;
  return {
    swarm: swarmValue >= SOLO_SWARM,
    pollinator1: DEFAULT_THRESHOLDS.pollinator1 != null && tips >= DEFAULT_THRESHOLDS.pollinator1,
    pollinator2: DEFAULT_THRESHOLDS.pollinator2 != null && tips >= DEFAULT_THRESHOLDS.pollinator2,
    swarmValue,
    tips,
  };
}

/** How many of the 5 ALLIANCE NECTAR may be entered now: 1 per TIP, all in last 60s. */
export function nectarAvailable(s: GameState): number {
  if (s.time >= FLOWER_UNLOCK) return ALLIANCE_NECTAR;
  return Math.min(ALLIANCE_NECTAR, s.score.autoTips + s.score.teleopTips);
}

/** Seconds for the proboscis lead screw to run fully out, or fully in. */
export const PROBOSCIS_TRAVEL = 0.35;

/** How long a DRIVE TEAM member takes to enter the next NECTAR, in seconds. */
export const NECTAR_FEED_DELAY = 1.6;

/**
 * Where the human player can put a NECTAR down in our LOADING ZONE. G427 wants
 * it to touch the TILE before it touches a ROBOT, so a spot under the chassis
 * is no good, and dropping one onto another is no good either. They reach over
 * the perimeter wall, so the candidates run along the wall first and only step
 * further into the zone if the ROBOT is sitting on the near edge. Returns null
 * when the ROBOT is covering the whole zone, in which case they wait.
 */
function nectarDropSpot(s: GameState): { x: number; y: number } | null {
  const z = LOADING_ZONE;
  const { ex, ey } = footprintExtents(s);
  for (let col = 0; col < 3; col++) {
    const x = z.x + NECTAR_RADIUS + 1 + col * (NECTAR_RADIUS * 2 + 1);
    for (let row = 0; row < 5; row++) {
      const y = z.y + NECTAR_RADIUS + 1 + (row * (z.h - NECTAR_RADIUS * 2 - 2)) / 4;
      // clear of the chassis footprint (plus the ball's own radius)
      if (
        Math.abs(x - s.robot.x) < ex + NECTAR_RADIUS &&
        Math.abs(y - s.robot.y) < ey + NECTAR_RADIUS
      ) {
        continue;
      }
      // clear of every other loose element
      let blocked = false;
      for (const q of s.pieces) {
        if (dist(q.x, q.y, x, y) < NECTAR_RADIUS + pieceRadius(q) + 0.5) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return { x, y };
    }
  }
  return null;
}

/**
 * Is the human player holding a NECTAR they are allowed to enter but have
 * nowhere to put it, because the ROBOT is parked across the LOADING ZONE? Worth
 * telling the driver, since camping your own LOADING ZONE stalls your own feed.
 */
export function nectarFeedBlocked(s: GameState): boolean {
  return (
    s.phase === "teleop" &&
    s.nectarEntered < nectarAvailable(s) &&
    nectarDropSpot(s) === null
  );
}

/**
 * Recompute FLOWER scoring from what has been placed. Per the FLOWER Owner rule
 * (Section 10.5.2), an alliance only earns points for a FLOWER it owns, i.e. one
 * holding a NECTAR of its color; then every POLLEN and NECTAR in that flower
 * scores. The bottom-NECTAR bonus is paid once per owned flower. (Solo red
 * practice: a red NECTAR makes us both top-most and bottom-most of our color.)
 */
function recomputeFlowerScore(s: GameState): void {
  let elems = 0;
  let bonus = 0;
  for (const f of s.flowerStore) {
    if (f.nectar > 0) {
      elems += f.pollen + f.nectar;
      bonus += 1;
    }
  }
  s.score.flowerElements = elems;
  s.score.bottomNectar = bonus;
}

function addFlash(s: GameState, x: number, y: number, text: string, color: string) {
  s.flashes.push({ x, y, text, color, ttl: 1.1 });
  if (s.flashes.length > 24) s.flashes.shift();
}

/**
 * Is the chassis at least partly over `z`? The footprint is a box rotated to
 * the heading; its axis-aligned span is a close, slightly generous stand-in.
 * `pad` widens the test by that many inches, for reaching into a zone rather
 * than standing in it.
 */
function footprintExtents(s: GameState, pad = 0): { ex: number; ey: number } {
  const { hw, hh } = botHalf(s.bot);
  const h = s.robot.heading;
  const ca = Math.abs(Math.cos(h));
  const sa = Math.abs(Math.sin(h));
  return { ex: hw * ca + hh * sa + pad, ey: hw * sa + hh * ca + pad };
}

function footprintOver(s: GameState, z: Rect, pad = 0): boolean {
  const { ex, ey } = footprintExtents(s, pad);
  return (
    s.robot.x + ex > z.x &&
    s.robot.x - ex < z.x + z.w &&
    s.robot.y + ey > z.y &&
    s.robot.y - ey < z.y + z.h
  );
}

function parkedInLoadingZone(s: GameState): boolean {
  // PARK needs the ROBOT "at least partially in the LOADING ZONE" (Section
  // 10.4.4), so test the chassis footprint against the zone, not just its
  // centre.
  return footprintOver(s, LOADING_ZONE);
}

type RobotState = GameState["robot"];

/** The robot's footprint half-extents (inches), default 18" sizing cube. */
function botHalf(b: BotSpec): { hw: number; hh: number } {
  return { hw: (b.footprint?.w ?? 18) / 2, hh: (b.footprint?.h ?? 18) / 2 };
}

/**
 * Resolve the robot (an oriented box, hw x hh, rotated to its heading) against a
 * solid circular post at (cx, cy, radius R): push the box out of the post and
 * kill the velocity component driving into it. Returns true if they touched.
 */
function solveBoxCircle(
  r: RobotState,
  hw: number,
  hh: number,
  cx: number,
  cy: number,
  R: number,
): boolean {
  const cos = Math.cos(r.heading);
  const sin = Math.sin(r.heading);
  // Post centre in the box's local frame (x along heading, y to its left).
  const dx = cx - r.x;
  const dy = cy - r.y;
  const lx = dx * cos + dy * sin;
  const ly = -dx * sin + dy * cos;
  // Closest point on the box to the post centre (local frame).
  const qx = Math.max(-hw, Math.min(hw, lx));
  const qy = Math.max(-hh, Math.min(hh, ly));
  let nlx = lx - qx;
  let nly = ly - qy;
  let d = Math.hypot(nlx, nly);
  if (d > 0.0001) {
    if (d >= R) return false; // no overlap
    nlx /= d;
    nly /= d;
  } else {
    // Post centre is inside the box: push out along the shallowest face.
    const penX = hw - Math.abs(lx);
    const penY = hh - Math.abs(ly);
    if (penX < penY) {
      nlx = lx >= 0 ? 1 : -1;
      nly = 0;
      d = -penX;
    } else {
      nlx = 0;
      nly = ly >= 0 ? 1 : -1;
      d = -penY;
    }
  }
  const pen = R - d; // how deep the post is inside the box
  // Local outward normal (from post toward the box) is -(nlx, nly).
  const wnx = -(nlx * cos - nly * sin);
  const wny = -(nlx * sin + nly * cos);
  r.x += wnx * pen;
  r.y += wny * pen;
  const vn = r.vx * wnx + r.vy * wny;
  if (vn < 0) {
    r.vx -= vn * wnx;
    r.vy -= vn * wny;
  }
  return true;
}

const pieceRadius = (p: Piece): number => (p.kind === "pollen" ? POLLEN_RADIUS : NECTAR_RADIUS);
/** Relative mass of a piece: foam balls are ~uniform density, so mass ~ r^3. */
const pieceMass = (p: Piece): number => {
  const r = pieceRadius(p);
  return r * r * r;
};

/** The height a HIVE cell sits above the floor, so spilled pieces fall from it.
 *  Matches the cell rim so a tip's contents fall from where they actually sat. */
export const HIVE_DROP_HEIGHT = CELL_OPEN_Z;
/** Front intake arc half-angle: pieces in this cone off the nose are collected. */
const INTAKE_CONE = 1.0; // radians (~57 deg each side)

/** A loose piece enters play (missed shot / tip spill), with roll + height. */
function dropPiece(
  s: GameState,
  x: number,
  y: number,
  kind: PieceKind,
  vx = 0,
  vy = 0,
  z = 0,
  vz = 0,
): void {
  const px = Math.max(3, Math.min(FIELD - 3, x));
  const py = Math.max(3, Math.min(FIELD - 3, y));
  s.pieces.push({ x: px, y: py, kind, vx, vy, z, vz });
  while (s.pieces.length > MAX_FIELD_PIECES) s.pieces.shift();
}

/**
 * When a hive tips, the elements that were in the up cell fall out: they drop
 * from the cell height and scatter outward, then roll and settle on the floor.
 */
function spill(s: GameState, hx: number, hy: number, contents: PieceKind[]): void {
  for (const kind of contents) {
    const a = Math.random() * Math.PI * 2;
    const sp = 16 + Math.random() * 26; // outward roll speed
    dropPiece(
      s,
      hx + Math.cos(a) * 6,
      hy + Math.sin(a) * 6,
      kind,
      Math.cos(a) * sp,
      Math.sin(a) * sp,
      HIVE_DROP_HEIGHT,
      12 + Math.random() * 26, // a little upward pop before gravity takes over
    );
  }
}

/** Push a floor piece out of a circular obstacle and reflect its velocity. */
function deflectPiece(p: Piece, cx: number, cy: number, minD: number): void {
  const dx = p.x - cx;
  const dy = p.y - cy;
  const d = Math.hypot(dx, dy);
  if (d >= minD || d < 0.001) return;
  const nx = dx / d;
  const ny = dy / d;
  p.x = cx + nx * minD;
  p.y = cy + ny * minD;
  const vn = p.vx * nx + p.vy * ny;
  if (vn < 0) {
    p.vx -= (1 + WALL_RESTITUTION) * vn * nx;
    p.vy -= (1 + WALL_RESTITUTION) * vn * ny;
  }
}

/** One motion sub-step: gravity, roll/air friction, wall and obstacle bounces. */
function integratePieces(s: GameState, h: number): void {
  for (let i = 0; i < s.pieces.length; i++) {
    const p = s.pieces[i];
    const pr = pieceRadius(p);
    const airborne = p.z > 0.5 || p.vz !== 0;

    // Vertical flight (hive spills / shot arcs) with a floor bounce.
    if (airborne) {
      p.vz -= GRAVITY * h;
      p.z += p.vz * h;
      if (p.z <= 0) {
        p.z = 0;
        p.vz = Math.abs(p.vz) > REST_SPEED * 2 ? -p.vz * FLOOR_RESTITUTION : 0;
      }
    }

    // In-plane motion. A piece in the air keeps its speed (only light air
    // drag); one on the floor loses speed to rolling friction and settles.
    p.x += p.vx * h;
    p.y += p.vy * h;
    const onFloor = p.z < 0.5 && Math.abs(p.vz) < REST_SPEED * 2;
    const damp = Math.exp(-(onFloor ? ROLL_DAMP : AIR_DRAG) * h);
    p.vx *= damp;
    p.vy *= damp;
    if (onFloor && Math.hypot(p.vx, p.vy) < REST_SPEED) {
      p.vx = 0;
      p.vy = 0;
    }

    // Walls.
    if (p.x < pr) {
      p.x = pr;
      p.vx = Math.abs(p.vx) * WALL_RESTITUTION;
    } else if (p.x > FIELD - pr) {
      p.x = FIELD - pr;
      p.vx = -Math.abs(p.vx) * WALL_RESTITUTION;
    }
    if (p.y < pr) {
      p.y = pr;
      p.vy = Math.abs(p.vy) * WALL_RESTITUTION;
    } else if (p.y > FIELD - pr) {
      p.y = FIELD - pr;
      p.vy = -Math.abs(p.vy) * WALL_RESTITUTION;
    }

    // Obstacles deflect pieces rolling on the floor (hives are overhead, so a
    // still-airborne spill passes over them).
    if (p.z < 6) {
      for (const leg of AFRAME_LEGS) deflectPiece(p, leg.x, leg.y, leg.r + pr);
      for (const fl of FLOWERS) deflectPiece(p, fl.x, fl.y, fl.r + pr);
      if (p.z < 4) for (const h2 of HIVES) deflectPiece(p, h2.x, h2.y, h2.r + pr);
    }
  }
}

/** Piece-on-piece contacts: separate the overlap and trade momentum along it. */
function collidePieces(s: GameState): void {
  for (let i = 0; i < s.pieces.length; i++) {
    for (let j = i + 1; j < s.pieces.length; j++) {
      const a = s.pieces[i];
      const b = s.pieces[j];
      if (Math.abs(a.z - b.z) > 3) continue; // not at the same level
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = pieceRadius(a) + pieceRadius(b);
      if (d >= min || d < 0.001) continue;
      const nx = dx / d;
      const ny = dy / d;
      // Mass scales with volume (r^3), so a 3.6" NECTAR is ~2x a 2.8" POLLEN.
      const ma = pieceMass(a);
      const mb = pieceMass(b);
      // Separate along the normal, pushing the lighter piece farther.
      const overlap = min - d;
      a.x -= nx * overlap * (mb / (ma + mb));
      a.y -= ny * overlap * (mb / (ma + mb));
      b.x += nx * overlap * (ma / (ma + mb));
      b.y += ny * overlap * (ma / (ma + mb));
      // Trade momentum along the contact normal (mass-weighted elastic impulse).
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (vn < 0) {
        const imp = (-(1 + BALL_RESTITUTION) * vn) / (1 / ma + 1 / mb);
        a.vx -= (imp / ma) * nx;
        a.vy -= (imp / ma) * ny;
        b.vx += (imp / mb) * nx;
        b.vy += (imp / mb) * ny;
      }
    }
  }
}

/**
 * The robot's effect on loose pieces each frame: the front cone draws pieces in
 * and collects them; every other side knocks a piece away, transferring the
 * robot's speed along the contact normal so a hard bump sends it flying.
 */
function robotPieces(s: GameState, dt: number, intakeLive: boolean): void {
  const r = s.robot;
  const rad = botRadius(s.bot);
  const cap = s.bot.intake.capacity;
  let intakeIdx = -1;
  let intakeBest = Infinity;

  for (let i = 0; i < s.pieces.length; i++) {
    const p = s.pieces[i];
    if (p.z > 8) continue; // airborne, passes over the chassis
    const pr = pieceRadius(p);
    const dx = p.x - r.x;
    const dy = p.y - r.y;
    const d = Math.hypot(dx, dy) || 0.001;
    const reach = rad + pr;
    let ang = Math.atan2(dy, dx) - r.heading;
    while (ang > Math.PI) ang -= 2 * Math.PI;
    while (ang < -Math.PI) ang += 2 * Math.PI;
    const inFront = Math.abs(ang) < INTAKE_CONE;
    const canTake = inFront && s.held.length < cap && intakeLive;

    // Front-cone suction: draw a nearby piece toward the intake mouth so the
    // intake is forgiving, like real rollers pulling a ball in.
    if (canTake && d < reach + SUCK_RANGE) {
      const mx = r.x + Math.cos(r.heading) * reach;
      const my = r.y + Math.sin(r.heading) * reach;
      const tx = mx - p.x;
      const ty = my - p.y;
      const td = Math.hypot(tx, ty) || 0.001;
      p.vx += (tx / td) * SUCK_ACCEL * dt;
      p.vy += (ty / td) * SUCK_ACCEL * dt;
    }

    if (d >= reach) continue;

    if (canTake) {
      if (s.intakeTimer <= 0 && d < intakeBest) {
        intakeBest = d;
        intakeIdx = i;
      }
    } else {
      // Knock it out of the chassis. Push it to the rim, then give it the
      // robot's approach speed along the normal plus a small guaranteed shove,
      // so a fast hit launches it and a gentle nudge barely moves it.
      const nx = dx / d;
      const ny = dy / d;
      p.x = r.x + nx * reach;
      p.y = r.y + ny * reach;
      const vrn = r.vx * nx + r.vy * ny; // robot speed toward the piece
      const vpn = p.vx * nx + p.vy * ny; // piece speed already along normal
      const target = Math.max(vpn, vrn * (1 + KNOCK_E), MIN_SHOVE);
      const add = target - vpn;
      p.vx += add * nx;
      p.vy += add * ny;
    }
  }

  if (intakeIdx >= 0) {
    s.held.push(s.pieces[intakeIdx].kind);
    s.pieces.splice(intakeIdx, 1);
    s.intakeTimer = s.bot.intake.cooldown;
  }
}

/**
 * Integrate the loose pieces for one frame. Motion and contacts are sub-stepped
 * so a fast piece (a hive spill, a knocked ball) cannot tunnel through an
 * obstacle or another piece; the robot interaction runs once per frame.
 */
function stepPieces(s: GameState, dt: number, intakeLive: boolean): void {
  let maxV = 0;
  for (const p of s.pieces) maxV = Math.max(maxV, Math.hypot(p.vx, p.vy));
  // Keep each sub-step's travel under ~1.2 in so nothing skips a collision.
  const sub = Math.min(5, Math.max(1, Math.ceil((maxV * dt) / 1.2)));
  const h = dt / sub;
  for (let k = 0; k < sub; k++) {
    integratePieces(s, h);
    collidePieces(s);
  }
  robotPieces(s, dt, intakeLive);
}

/** The OWN hive within shooter range and within the turret's rear arc. */
/**
 * Where to put the ball. Aim a couple of inches below the middle of the mouth,
 * inside the full-width (pre-gable) part of the pentagon: that is the biggest
 * target, and the arc still clears the bottom lip on the way in. It lands at a
 * plan offset of ~14" from the pivot axis, which is right where our own robot's
 * AimX/AimY telemetry puts it (Meet 1 used 17.5", Meet 2 used 15.5").
 */
export function cellAimPoint(m: CellMouth): { x: number; y: number; z: number } {
  const v = -2;
  return {
    x: m.cx + m.ax * m.th * v,
    y: m.cy + m.ay * m.th * v,
    z: m.cz + m.tz * v,
  };
}

/**
 * Flywheel behaviour, all of it read off our own logs rather than chosen.
 * Rest to 90 percent of running speed takes a median 0.74 s over 17 spin-ups,
 * and a first order rise reaches 90 percent at 2.303 time constants.
 */
const FLYWHEEL_TAU = 0.74 / Math.log(10);
/** The speed the control loop will let a shot go at. */
export const FLYWHEEL_READY = 0.9;
/** What one element costs it: a median 9 percent across 71 sustained runs. */
const FLYWHEEL_SHOT_DIP = 0.09;

/** A bot's exit angle in radians. */
function exitOf(b: BotSpec): number {
  return ((b.shooter.exitAngleDeg ?? DEFAULT_EXIT_ANGLE) * Math.PI) / 180;
}

function findTurretTarget(
  s: GameState,
): { index: number; angle: number; dist: number } | null {
  const b = s.bot;
  if (!b.turret) return null;
  const r = s.robot;
  const back = r.heading + Math.PI;
  const halfArc = ((b.turret.arcDeg / 2) * Math.PI) / 180;
  const m = cellMouth(OWN_HIVE, s.hiveFlip[OWN_HIVE]);
  const aim = cellAimPoint(m);
  // You cannot score from behind or from the sides: the mouth leans 30 degrees
  // off vertical and every other face of the CELL is solid, so the shot has to
  // come from the half of the FIELD the up CELL is facing.
  if (!onMouthSide(m, HIVES[OWN_HIVE], r.x, r.y)) return null;
  const dCentre = dist(r.x, r.y, aim.x, aim.y);
  const ang0 = Math.atan2(aim.y - r.y, aim.x - r.x);
  // Every range here is solved from the MUZZLE, which sits inside the frame
  // behind centre, not from the robot's middle.
  const d = dCentre - muzzleLead(r.heading, ang0, exitOf(b));
  if (d > b.shooter.range) return null;
  // Too close and the lob is still climbing steeply when it reaches the plane,
  // so it slaps the outside of the gable instead of dropping in.
  const exit = exitOf(b);
  if (d < minLobRange(aim.z - MUZZLE_HEIGHT, exit)) return null;
  const ang = ang0;
  let diff = ang - back;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  if (Math.abs(diff) <= halfArc) return { index: OWN_HIVE, angle: ang, dist: d };
  return null;
}

/** A launched element lands in the OWN up CELL: score it and maybe tip the hive. */
function landInCell(s: GameState, kind: PieceKind, arm = 1): void {
  const cell = s.hiveCell[OWN_HIVE];
  const arms = s.hiveCellArm[OWN_HIVE];
  cell.push(kind);
  arms.push(arm);
  s.justScored = true;
  const c = upCell(HIVES[OWN_HIVE], s.hiveFlip[OWN_HIVE]);
  // The CELL goes over on TORQUE, not count: each element's weight times how far
  // out from the pivot it settled. The 3 staged NECTAR count too. See field.ts
  // for the combinations this is fitted to.
  if (cellLoad(cell, arms) >= TIP_TORQUE) {
    // TIP: the hive pivots (+20). The up cell's contents spill onto the field
    // and the empty down cell rotates up facing the other half of the field.
    if (s.phase === "auto") s.score.autoTips += 1;
    else s.score.teleopTips += 1;
    spill(s, c.x, c.y, cell);
    // The HIVE turns half a turn: the empty down CELL comes up facing the OTHER
    // half of the FIELD, and the CELL that just spilled is now pointing down.
    s.hiveCell[OWN_HIVE] = [];
    s.hiveCellArm[OWN_HIVE] = [];
    s.hiveDownCell[OWN_HIVE] = [];
    s.hiveFlip[OWN_HIVE] ^= 1;
    s.hiveAnim[OWN_HIVE] = TIP_ANIM;
    addFlash(s, c.x, c.y - 6, "HIVE TIP +20", "#2dd4bf");
  } else {
    // A ball in the cell is worth 2 ONLY if it is still there at the buzzer
    // (a tip spills the cell), so this is a placement, not banked points.
    const pct = Math.round((cellLoad(cell, arms) / TIP_TORQUE) * 100);
    // Shots land faster than a flash fades, so refresh the running total in
    // place instead of stacking a second unreadable label over the first.
    const live = s.flashes.find((f) => f.text.startsWith("CELL "));
    if (live) {
      live.text = `CELL ${pct}% to TIP`;
      live.x = c.x;
      // above the A-FRAME, so the running total does not sit over the CELLS
      live.y = c.y - 11;
      live.ttl = 1.1;
    } else {
      addFlash(s, c.x, c.y - 11, `CELL ${pct}% to TIP`, "#97a2b8");
    }
  }
  // Count of elements in the own up CELL. Assessed for points at the buzzer.
  s.score.cellsRemaining = s.hiveCell[OWN_HIVE].length;
}

/**
 * A CELL is a closed tub with exactly ONE open face: the 20" x 14" pentagon
 * mouth, tilted 30 degrees off vertical (manual Fig 9-10 / 9-11). The other
 * faces are solid clear polycarbonate plus the AprilTag-bearing bottom, so a
 * ball can only score by passing through the mouth, and only from the side the
 * mouth faces. Anything else strikes the structure and bounces away.
 *
 * These helpers work in the mouth's own frame:
 *   u = across the mouth (field x), v = up the slope, w = out of the opening.
 */
interface CellLocal {
  u: number;
  v: number;
  w: number;
}
function cellLocal(m: CellMouth, x: number, y: number, z: number): CellLocal {
  const dh = (x - m.cx) * m.ax + (y - m.cy) * m.ay; // outward along the tip axis
  const du = (x - m.cx) * m.bx + (y - m.cy) * m.by; // across the mouth
  const dz = z - m.cz;
  return { u: du, v: dh * m.th + dz * m.tz, w: dh * m.nh + dz * m.nz };
}

const MOUTH_HALF_U = CELL_OPEN_W / 2; // 10"
const MOUTH_HALF_V = CELL_OPEN_SLOPE / 2; // 7"

/**
 * Did this step's segment pass inward through the mouth? Solves the plane
 * crossing exactly (so a fast ball cannot tunnel through the opening) and then
 * tests the pentagon outline at the crossing point.
 */
function crossedMouth(m: CellMouth, prev: CellLocal, now: CellLocal): number | null {
  if (prev.w <= 0 || now.w > 0) return null;
  const f = prev.w / (prev.w - now.w);
  const u = prev.u + (now.u - prev.u) * f;
  const v = prev.v + (now.v - prev.v) * f;
  return insideMouth(u, v) ? v : null;
}

/**
 * Strike the solid body of a CELL and bounce off it. Returns true if the ball
 * hit the structure this step. A ball lined up with the mouth and still in
 * front of it is on its way in and passes untouched.
 */
function hitCellBody(p: Projectile, m: CellMouth, radius: number): boolean {
  const l = cellLocal(m, p.x, p.y, p.z);
  if (l.w > 0 && insideMouth(l.u, l.v)) return false; // flying into the mouth
  const hu = MOUTH_HALF_U + radius;
  const hv = MOUTH_HALF_V + radius;
  const hw = CELL_DEPTH / 2 + radius;
  const wc = -CELL_DEPTH / 2; // the tub spans w from -CELL_DEPTH to 0
  const dw = l.w - wc;
  if (Math.abs(l.u) > hu || Math.abs(l.v) > hv || Math.abs(dw) > hw) return false;

  const E = 0.42;
  const penU = hu - Math.abs(l.u);
  const penV = hv - Math.abs(l.v);
  const penW = hw - Math.abs(dw);
  if (penU <= penV && penU <= penW) {
    // struck an end wall (across the mouth, along the pivot axis)
    const sgn = Math.sign(l.u || 1);
    const over = (hu - Math.abs(l.u)) * sgn;
    p.x += m.bx * over;
    p.y += m.by * over;
    const vb = p.vx * m.bx + p.vy * m.by;
    if (vb * sgn < 0) {
      p.vx -= (1 + E) * vb * m.bx;
      p.vy -= (1 + E) * vb * m.by;
    }
    p.vz *= 0.85;
    return true;
  }
  // The other two faces live in the tilted plane, so reflect along their axis.
  // Each has a horizontal component along (ax, ay) and a vertical one.
  const [fh, fz, pen, sgn] =
    penV <= penW
      ? [m.th, m.tz, penV, Math.sign(l.v || 1)]
      : [m.nh, m.nz, penW, Math.sign(dw || 1)];
  p.x += m.ax * fh * sgn * pen;
  p.y += m.ay * fh * sgn * pen;
  p.z += fz * sgn * pen;
  const vh = p.vx * m.ax + p.vy * m.ay;
  const vn = vh * fh + p.vz * fz;
  if (vn * sgn < 0) {
    const kick = (1 + E) * vn;
    p.vx -= kick * fh * m.ax;
    p.vy -= kick * fh * m.ay;
    p.vz -= kick * fz;
  }
  const vb2 = p.vx * m.bx + p.vy * m.by;
  p.vx -= vb2 * m.bx * 0.15;
  p.vy -= vb2 * m.by * 0.15;
  return true;
}

/** Every CELL body on the FIELD: both hives, both of their cells. */
function allCellBodies(s: GameState): CellMouth[] {
  return [
    cellMouth(0, s.hiveFlip[0]),
    downMouth(0, s.hiveFlip[0]),
    cellMouth(1, s.hiveFlip[1]),
    downMouth(1, s.hiveFlip[1]),
  ];
}

/**
 * Shortest horizontal range at which a lob can still enter the mouth. The ball
 * must be travelling INTO the opening when it crosses the plane, and the plane
 * leans 30 degrees off vertical, so a ball still climbing more steeply than 60
 * degrees bounces off the outside of the gable instead of dropping in. For a
 * launch angle L and a rise dz, the arrival angle is atan(2*dz/d - tan L), so
 * the ball enters once d >= 2*dz / (tan 60 + tan L).
 */
export function minLobRange(dz: number, exitRad: number): number {
  const TAN60 = Math.sqrt(3);
  return (2 * dz) / (TAN60 + Math.tan(exitRad));
}

/** Advance the simulation by dt seconds under the given input. */
export function step(s: GameState, input: Input, dt: number): void {
  s.justShot = false;
  s.justScored = false;
  if (s.phase === "pre" || s.phase === "done") return;

  // ---- Clock + phase transitions
  const prevTime = s.time;
  s.time = Math.min(MATCH_SECONDS, s.time + dt);

  if (prevTime < AUTO_SECONDS && s.time >= AUTO_SECONDS) {
    // End of auto: assess AUTO PARK.
    if (parkedInLoadingZone(s)) {
      s.score.autoPark = PTS.park;
      addFlash(s, s.robot.x, s.robot.y, "AUTO PARK +5", "#2dd4bf");
    }
    s.phase = "teleop";
  }

  // GARDEN points are assessed at the buzzer from what is actually in the zone
  // (Section 10.5.3), so count the tape rather than tracking a running total:
  // an element knocked back off the line stops counting, as it should.
  s.score.garden = s.pieces.reduce(
    (n, q) => (q.z < 4 && inRect(q.x, q.y, RED_GARDEN) ? n + 1 : n),
    0,
  );

  const r = s.robot;
  const b = s.bot;
  const rad = botRadius(b);

  // ---- Movement (holonomic with momentum). Mecanum rollers are only about
  // 85% as efficient sideways as forwards, but we cap the strafe stick at 0.8
  // against 0.6 on straight, so our robot measures FASTER sideways than
  // forwards: 54 in/s against 48. That ratio comes from the drive spec.
  const STRAFE_FACTOR = b.drive.strafeFactor ?? 0.86;
  const mag = Math.hypot(input.fwd, input.strafe);
  let fwd = input.fwd;
  let strafe = input.strafe;
  if (mag > 1) {
    fwd /= mag;
    strafe /= mag;
  }
  // Robot-centric (robot-oriented) drive, like the real 8381 robot: "forward"
  // pushes along the robot's heading and "strafe" pushes to its right, so the
  // controls rotate with the chassis. The turret aims independently of heading.
  const ch = Math.cos(r.heading);
  const sh = Math.sin(r.heading);
  const driveF = fwd * b.drive.accel;
  const driveS = strafe * b.drive.accel * STRAFE_FACTOR;
  const ax = driveF * ch - driveS * sh;
  const ay = driveF * sh + driveS * ch;
  // Friction tuned so full thrust settles at maxSpeed; more drag when coasting
  // (no input) so the robot brakes rather than drifting forever. The real
  // chassis comes down from 40 in/s to a standstill in 0.30 s, which is about
  // 1.8 times the driving-friction rate.
  const coasting = mag < 0.05;
  const k = (b.drive.accel / b.drive.maxSpeed) * (coasting ? COAST_BRAKE : 1);
  const f = Math.max(0, 1 - k * dt);
  // Bleed first, then push. Pushing first makes the speed the robot settles at
  // depend on the frame rate (it came out 3 in/s under the measured 48 at
  // 60 fps); this way full thrust settles on exactly maxSpeed at any dt.
  r.vx = r.vx * f + ax * dt;
  r.vy = r.vy * f + ay * dt;
  // Hard stop at very low speed with no input (kills creep).
  if (coasting && Math.hypot(r.vx, r.vy) < 1.5) {
    r.vx = 0;
    r.vy = 0;
  }
  r.x += r.vx * dt;
  r.y += r.vy * dt;

  // Turn: aim toward a heading if given, else manual turn.
  const turnRate = (b.drive.turnSpeed * Math.PI) / 180;
  if (input.aimHeading != null) {
    let diff = input.aimHeading - r.heading;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    const maxStep = turnRate * dt;
    r.heading += Math.max(-maxStep, Math.min(maxStep, diff));
  } else {
    r.heading += input.turn * turnRate * dt;
  }

  // ---- Walls: the robot is a rotated box, so clamp by the box's real extent
  // along each axis. This keeps the corners inside the perimeter wall too (a
  // circle hitbox let an angled chassis poke through).
  const { hw, hh } = botHalf(b);
  const ca = Math.abs(Math.cos(r.heading));
  const sa = Math.abs(Math.sin(r.heading));
  const ex = hw * ca + hh * sa; // half-width of the box projected on world x
  const ey = hw * sa + hh * ca; // half-height projected on world y
  if (r.x < ex) {
    r.x = ex;
    if (r.vx < 0) r.vx = 0;
  } else if (r.x > FIELD - ex) {
    r.x = FIELD - ex;
    if (r.vx > 0) r.vx = 0;
  }
  if (r.y < ey) {
    r.y = ey;
    if (r.vy < 0) r.vy = 0;
  } else if (r.y > FIELD - ey) {
    r.y = FIELD - ey;
    if (r.vy > 0) r.vy = 0;
  }

  // ---- Solid field posts: the four A-frame legs and the four flower poles.
  // (The hive bodies ride overhead on the A-frame, so they are not floor
  // obstacles.) Resolved as oriented-box-vs-circle so the chassis stops flush
  // against a post instead of sinking into it.
  for (const leg of AFRAME_LEGS) solveBoxCircle(r, hw, hh, leg.x, leg.y, leg.r);
  for (const fl of FLOWERS) solveBoxCircle(r, hw, hh, fl.x, fl.y, fl.r);

  // ---- LEAVE (auto only): robot has left its starting position on the
  // ALLIANCE wall. Measured as distance travelled from the start pose rather
  // than depth into the FIELD, because our real AUTO banks LEAVE by running
  // ALONG our own wall to the GARDEN (odometry: y moves 10.8" to 15.0" while x
  // moves 54"), and that is plainly no longer the starting position.
  if (s.phase === "auto" && !s.leaveLogged && dist(r.x, r.y, START_X, START_Y) > LEAVE_CLEAR) {
    s.leaveLogged = true;
    s.score.autoLeave = PTS.leave;
    addFlash(s, r.x, r.y, "LEAVE +3", "#2dd4bf");
  }

  // ---- Timers
  s.intakeTimer = Math.max(0, s.intakeTimer - dt);
  s.shootTimer = Math.max(0, s.shootTimer - dt);
  // The flywheel is commanded up the moment the match is live and stays there,
  // the way ours does: the logs show it rising within a fifth of a second of
  // the start and then only one or two spin-ups across a whole match.
  s.flywheel += (1 - s.flywheel) * (1 - Math.exp(-dt / FLYWHEEL_TAU));

  // ---- The human player puts the unlocked NECTAR into the LOADING ZONE.
  // G427 is specific about how it gets there: a DRIVE TEAM member enters it by
  // hand "such that NECTAR contacts the TILE within the LOADING ZONE before
  // contacting a ROBOT or a FIELD element". So it does NOT go straight into the
  // hopper: it lands on the floor of our own LOADING ZONE as a loose element and
  // the ROBOT has to go and collect it with its intake like anything else.
  // Entering is a TELEOP job, since the DRIVE TEAM is hands off through AUTO; an
  // allowance earned by an AUTO TIP simply carries over to the start of TELEOP.
  if (s.phase === "teleop") {
    if (s.nectarFeedTimer > 0) s.nectarFeedTimer -= dt;
    else if (s.nectarEntered < nectarAvailable(s) && s.pieces.length < MAX_FIELD_PIECES) {
      const spot = nectarDropSpot(s);
      if (spot) {
        s.pieces.push({ x: spot.x, y: spot.y, kind: "nectar", vx: 0, vy: 0, z: 0, vz: 0 });
        s.nectarEntered += 1;
        s.nectarFeedTimer = NECTAR_FEED_DELAY;
        addFlash(s, spot.x, spot.y, `NECTAR in (${s.nectarEntered}/${ALLIANCE_NECTAR})`, "#ef6f6c");
      }
    }
  }

  // ---- Intake from a FLOWER (proboscis). Loose pieces on the floor, the fed
  // NECTAR among them, are collected by the robot's front in stepPieces (and
  // knocked away by its other sides).
  const atFlower = FLOWERS.findIndex(
    (fl, i) => s.flowerPollen[i] > 0 && dist(r.x, r.y, fl.x, fl.y) <= fl.r + rad + 2,
  );
  if (s.intakeTimer <= 0 && s.held.length < b.intake.capacity && atFlower >= 0) {
    s.flowerPollen[atFlower] -= 1;
    s.held.push("pollen");
    s.intakeTimer = b.intake.cooldown;
  }

  // The proboscis is only out while it is working a FLOWER. The lead screw is
  // not instant, so it runs out and back over about a third of a second.
  const wantProb = atFlower >= 0 && s.held.length < b.intake.capacity ? 1 : 0;
  const probRate = dt / PROBOSCIS_TRAVEL;
  s.proboscis = wantProb > s.proboscis
    ? Math.min(1, s.proboscis + probRate)
    : Math.max(0, s.proboscis - probRate);

  // ---- Turret tracking (for rendering + auto-aim), updated every frame.
  if (b.turret) {
    const tgt = findTurretTarget(s);
    s.turretLocked = tgt != null;
    s.turretAngle = tgt ? tgt.angle : r.heading + Math.PI;
  } else {
    s.turretLocked = false;
    s.turretAngle = r.heading;
  }

  // ---- Shooting (a real ballistic lob: an undershooter fires up at a fixed
  // exit angle and the ball arcs over and drops into the raised CELL).
  if (
    input.shoot &&
    s.shootTimer <= 0 &&
    s.held.length > 0 &&
    b.shooter.level > 0 &&
    // nothing leaves until the wheel is up: ours takes about three quarters
    // of a second from rest, which is the pause before the first shot
    s.flywheel >= FLYWHEEL_READY
  ) {
    const exit = ((b.shooter.exitAngleDeg ?? DEFAULT_EXIT_ANGLE) * Math.PI) / 180;
    const tanExit = Math.tan(exit);
    const ownM = cellMouth(OWN_HIVE, s.hiveFlip[OWN_HIVE]);
    const aimPt = cellAimPoint(ownM);
    const dzRim = aimPt.z - MUZZLE_HEIGHT;
    // The ball leaves the lip, which stands a measured reach past the turret
    // axis, and that axis itself sits behind the robot's centre. Ranging is
    // solved from there, so the arc drops into the CELL instead of overshooting.
    const reach = muzzleReach(exit);
    const mx =
      r.x - Math.cos(r.heading) * TURRET_AXIS_BEHIND + Math.cos(s.turretAngle) * reach;
    const my =
      r.y - Math.sin(r.heading) * TURRET_AXIS_BEHIND + Math.sin(s.turretAngle) * reach;
    const fire = (azimuth: number, groundSpeed: number, kind: PieceKind) => {
      s.projectiles.push({
        x: mx,
        y: my,
        z: MUZZLE_HEIGHT,
        vx: Math.cos(azimuth) * groundSpeed,
        vy: Math.sin(azimuth) * groundSpeed,
        vz: groundSpeed * tanExit, // undershooter: most of the energy goes up
        kind,
      });
      s.shootTimer = b.shooter.cooldown;
      // the element costs the wheel a little speed on its way through
      s.flywheel = Math.max(0, s.flywheel - FLYWHEEL_SHOT_DIP);
      s.justShot = true;
    };
    const dMuzzle = dist(mx, my, aimPt.x, aimPt.y);
    const azToCell = Math.atan2(aimPt.y - my, aimPt.x - mx);
    const solved = solveLaunchSpeed(dMuzzle, dzRim, exit);
    if (b.turret) {
      // Auto-aim turret: only fires with the hive locked; result by make-rate.
      const tgt = findTurretTarget(s);
      if (tgt) {
        const kind = s.held.pop()!;
        const make = kind === "pollen" ? b.turret.makePollen : b.turret.makeNectar;
        const base = solved ?? b.shooter.projectileSpeed;
        // angular half-size of the mouth as seen from the muzzle
        const hitR = Math.atan2(CELL_OPEN_W * 0.3, dMuzzle);
        // In AUTO the routine is scripted and we want the same two TIPS every
        // run, so a driver can practise the same teleop start over and over
        // rather than inheriting a different FIELD each time. Lobs land.
        const sure = s.phase === "auto";
        if (solved != null && (sure || Math.random() < make)) {
          // A make: tiny azimuth and speed jitter, still inside the CELL. In
          // AUTO there is no jitter at all, so the twelve scripted lobs land
          // twelve times out of twelve and both TIPS are a certainty.
          const jitterAz = sure ? 0 : (Math.random() - 0.5) * hitR;
          const jitterSp = sure ? 0 : (Math.random() - 0.5) * 0.03;
          fire(azToCell + jitterAz, base * (1 + jitterSp), kind);
        } else {
          // a miss: throw it wide or badly over/short so it never enters the cell
          const wide = Math.random() < 0.5;
          const azimuth = wide ? azToCell + (Math.random() < 0.5 ? -1 : 1) * (hitR * 2.6 + 0.03) : azToCell;
          const spd = wide ? base : base * (Math.random() < 0.5 ? 0.82 : 1.2);
          fire(azimuth, spd, kind);
        }
      }
    } else {
      // Fixed shooter: a modern undershooter ranges its flywheel to the hive
      // automatically (spin up more for a farther shot), so the driver's job is
      // to AIM -- point the robot at the hive. The ball lobs the solved distance
      // in whatever direction the robot faces (plus the shooter's aim spread),
      // so facing the hive scores and facing away lobs the right range but wide.
      const kind = s.held.pop()!;
      const spread = ((Math.random() - 0.5) * b.shooter.spread * 2 * Math.PI) / 180;
      // clamp the ranged speed to what the flywheel can actually do
      const groundSpeed = Math.min(b.shooter.projectileSpeed, solved ?? b.shooter.projectileSpeed);
      fire(r.heading + spread, groundSpeed, kind);
    }
  }

  // ---- Deposit into a FLOWER (last 60s only) or the red GARDEN
  if (input.deposit && s.held.length > 0) {
    let fi = -1;
    for (let i = 0; i < FLOWERS.length; i++) {
      if (dist(r.x, r.y, FLOWERS[i].x, FLOWERS[i].y) <= FLOWERS[i].r + rad) fi = i;
    }
    if (fi >= 0) {
      if (s.time < FLOWER_UNLOCK) {
        addFlash(s, FLOWERS[fi].x, FLOWERS[fi].y, "FLOWERS @ 1:00", "#97a2b8");
      } else {
        const store = s.flowerStore[fi];
        const ownedBefore = store.nectar > 0;
        for (const kind of s.held) {
          if (kind === "pollen") store.pollen += 1;
          else store.nectar += 1;
        }
        recomputeFlowerScore(s);
        // Ownership (a NECTAR of our color) is what makes a FLOWER's elements
        // score; placing the first NECTAR also claims the bottom-NECTAR bonus.
        const claimed = !ownedBefore && store.nectar > 0;
        const total = store.pollen + store.nectar;
        if (store.nectar > 0) {
          addFlash(
            s,
            FLOWERS[fi].x,
            FLOWERS[fi].y,
            claimed ? `FLOWER owned (${total}) +bottom` : `FLOWER ${total}`,
            "#5296ff",
          );
        } else {
          // No NECTAR yet: pollen sits in the flower but scores nothing until
          // the alliance owns it.
          addFlash(s, FLOWERS[fi].x, FLOWERS[fi].y, `FLOWER ${total} (unowned)`, "#97a2b8");
        }
        s.held = [];
        s.justScored = true;
      }
    } else if (footprintOver(s, RED_GARDEN)) {
      // The GARDEN is a 2" tape line against the wall, so a ROBOT can never
      // have its CENTRE inside it: it drives up to the tape and places the
      // elements over the line. Test the chassis footprint instead.
      const n = s.held.length;
      // Placed elements become real pieces sitting on the tape, so they can be
      // knocked back off it like any other loose element and the GARDEN count
      // keeps telling the truth.
      for (let k = 0; k < n; k++) {
        const kind = s.held[k];
        const px = Math.min(
          RED_GARDEN.x + RED_GARDEN.w - POLLEN_RADIUS,
          Math.max(RED_GARDEN.x + POLLEN_RADIUS, r.x + (k - (n - 1) / 2) * POLLEN_RADIUS * 2),
        );
        s.pieces.push({
          x: px,
          y: RED_GARDEN.y + RED_GARDEN.h / 2,
          kind,
          vx: 0,
          vy: 0,
          z: 0,
          vz: 0,
        });
      }
      addFlash(s, r.x, r.y, `GARDEN +${n}`, "#5296ff");
      s.held = [];
      s.justScored = true;
    }
  }

  // ---- Projectiles: integrate the real arc (gravity on z), then test whether
  // the ball passes through the OWN up CELL's tilted mouth. Everything else on
  // the HIVE structure is solid and bounces the ball away with no score.
  const ownMouth = cellMouth(OWN_HIVE, s.hiveFlip[OWN_HIVE]);
  const bodies = allCellBodies(s);
  for (let i = s.projectiles.length - 1; i >= 0; i--) {
    const p = s.projectiles[i];
    const before = cellLocal(ownMouth, p.x, p.y, p.z);
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vz -= GRAVITY * dt;
    const after = cellLocal(ownMouth, p.x, p.y, p.z);
    const through = crossedMouth(ownMouth, before, after);
    if (through !== null) {
      landInCell(s, p.kind, landingArm(through));
      s.projectiles.splice(i, 1);
      continue;
    }
    const radius = p.kind === "nectar" ? NECTAR_RADIUS : POLLEN_RADIUS;
    let struck = false;
    for (const body of bodies) {
      if (hitCellBody(p, body, radius)) {
        struck = true;
        break;
      }
    }
    if (struck) continue;
    if (p.z <= 0) {
      // Fell to the floor without scoring: it lands carrying its ground speed,
      // so it rolls out instead of teleporting to a stop.
      dropPiece(s, p.x, p.y, p.kind, p.vx * 0.35, p.vy * 0.35, 0, 0);
      s.projectiles.splice(i, 1);
    } else if (p.x < 0 || p.x > FIELD || p.y < 0 || p.y > FIELD) {
      // bounced off a perimeter wall back onto the field
      dropPiece(s, p.x, p.y, p.kind, -p.vx * 0.3, -p.vy * 0.3, Math.max(0, p.z), p.vz * 0.4);
      s.projectiles.splice(i, 1);
    }
  }

  // ---- Loose-piece physics (falling spills, rolling, robot knock + intake)
  stepPieces(s, dt, input.intake !== false);

  // ---- Tip animations
  for (let i = 0; i < s.hiveAnim.length; i++) s.hiveAnim[i] = Math.max(0, s.hiveAnim[i] - dt);

  // ---- Flashes fade
  for (let i = s.flashes.length - 1; i >= 0; i--) {
    s.flashes[i].ttl -= dt;
    s.flashes[i].y -= dt * 10;
    if (s.flashes[i].ttl <= 0) s.flashes.splice(i, 1);
  }

  // ---- End of match: assess TELEOP PARK
  if (s.time >= MATCH_SECONDS && s.phase === "teleop") {
    if (parkedInLoadingZone(s)) {
      s.score.teleopPark = PTS.park;
      addFlash(s, r.x, r.y, "PARK +5", "#2dd4bf");
    }
    s.phase = "done";
  }
}

/**
 * Everything on the FIELD a driving ROBOT has to go around: the four A-FRAME
 * legs and the four wall FLOWERS.
 */
const OBSTACLES = [...AFRAME_LEGS, ...FLOWERS];

/**
 * Scripted autonomous controller. Produces inputs for the 30s auto so the driver
 * watches a realistic opening before taking over. Behaviour scales with the
 * bot's shooter level.
 */
export function autoController(s: GameState): Input {
  const r = s.robot;
  const t = s.time;
  const canShoot = s.bot.shooter.level > 0;
  const hive = HIVES[OWN_HIVE];

  // Robot-centric drive toward a target point: project the world direction onto
  // the robot's heading (forward) and its right, matching the robot-oriented
  // drive in step().
  // `goingFor` lets the caller name the thing it is driving AT, so the obstacle
  // avoidance below does not fight its own target: a FLOWER is both something to
  // steer around and something to drive into, depending on why you are there.
  const driveTo = (tx: number, ty: number, goingFor = -1) => {
    const dx = tx - r.x;
    const dy = ty - r.y;
    const d = Math.hypot(dx, dy) || 1;
    let vx = dx / d;
    let vy = dy / d;
    // Steer around the posts instead of grinding into them. Anything in the way
    // gets a sideways (tangential) nudge, so the robot slides past rather than
    // stalling nose-on against it. FLOWER poles matter as much as the A-FRAME
    // legs here: a wall FLOWER leaves less than a robot-width of gap to the
    // wall beside it, so the only way past is around the inside.
    const reach = botRadius(s.bot) + 10;
    for (const leg of OBSTACLES) {
      if (goingFor >= 0 && dist(leg.x, leg.y, tx, ty) <= goingFor) continue;
      const ax = r.x - leg.x;
      const ay = r.y - leg.y;
      const ld = Math.hypot(ax, ay);
      const lim = leg.r + reach;
      if (ld >= lim || ld < 0.001) continue;
      const ux = ax / ld;
      const uy = ay / ld;
      // how far off the straight line to the target the leg sits
      const along = -(ux * vx + uy * vy); // >0 when the leg is ahead of us
      if (along <= 0) continue;
      let tx2 = ux + vx * (ux * vx + uy * vy) * -1;
      let ty2 = uy + vy * (ux * vx + uy * vy) * -1;
      const tn = Math.hypot(tx2, ty2);
      if (tn < 0.05) {
        // dead ahead: break the tie by going left of the post
        tx2 = -vy;
        ty2 = vx;
      } else {
        tx2 /= tn;
        ty2 /= tn;
      }
      const push = ((lim - ld) / lim) * along * 2.2;
      vx += tx2 * push;
      vy += ty2 * push;
    }
    const n = Math.hypot(vx, vy) || 1;
    vx /= n;
    vy /= n;
    const ch = Math.cos(r.heading);
    const sh = Math.sin(r.heading);
    return { fwd: vx * ch + vy * sh, strafe: -vx * sh + vy * ch };
  };
  const aimAt = (tx: number, ty: number) => Math.atan2(ty - r.y, tx - r.x);

  // Park on the CORNER of the LOADING ZONE rather than sitting in the middle of
  // it: the chassis overlaps the corner, which is all PARK asks for, and the
  // zone stays clear for the human player.
  const PARK_SPOT = { x: 14.3, y: 19.4 };

  // ---- Geometry of the shot we are trying to take.
  //
  // The up CELL's mouth faces one half of the FIELD and every TIP swings it to
  // the other half (the two CELLS sit 180 degrees apart on the pivot, Fig 9-10),
  // so the shot has to come from the side it currently faces.
  const mouth = cellMouth(OWN_HIVE, s.hiveFlip[OWN_HIVE]);
  const aim = cellAimPoint(mouth);
  const exit = ((s.bot.shooter.exitAngleDeg ?? DEFAULT_EXIT_ANGLE) * Math.PI) / 180;
  // Stand off far enough that the lob is past its minimum range with margin,
  // but inside the shooter's reach. Measured from the AIM POINT, and we shoot
  // with our back to the CELL, which puts the muzzle this much nearer it.
  const minRange = minLobRange(aim.z - MUZZLE_HEIGHT, exit) + TURRET_AXIS_BEHIND + muzzleReach(exit);

  // A turret bot points its BACK at the cell so auto-aim can lock; a fixed
  // shooter points its front at it.
  const shootHeading = s.bot.turret
    ? Math.atan2(r.y - aim.y, r.x - aim.x)
    : aimAt(aim.x, aim.y);
  const cap = s.bot.intake.capacity;

  /**
   * ---------------------------------------------------------------------
   * OUR AUTO. This is not a generic routine: it is the one our robot runs,
   * taken from the team's own AUTO drawing and cross-checked against the
   * odometry in all ten of our league AUTO logs. The drawing is the blue-side
   * version; the sim is the red driver, so the whole thing is rotated 180
   * degrees (NOT mirrored, because a mirror would put the FLOWER on a wall
   * that has none). Step by step:
   *
   *   0 VOLLEY A  Sit on the starting TILE and shoot all 4 pre-loaded POLLEN
   *               into our own CELL. It starts facing our ALLIANCE, so the
   *               shot is on before we have moved, and the 4th takes it over:
   *               the 3 staged NECTAR have settled deep in the tub where they
   *               carry less leverage, so 3 POLLEN is not quite enough.
   *   1 GARDEN    Run along our own wall to the GARDEN and scoop its 4 POLLEN.
   *   2 CROSS     The TIP swung the mouth to the far end of the FIELD, so cross
   *               with those 4, hugging the side wall clear of the A-FRAME.
   *   3 VOLLEY B  Shoot all 4 from up against the end wall, right beside the
   *               FLOWER on that wall, on the LOADING ZONE side of it.
   *   4 FLOWER    Come off the wall, square up in front of the FLOWER, and
   *               extend the proboscis for its 4 POLLEN.
   *   5 VOLLEY C  Back to the same spot beside the FLOWER and shoot those 4.
   *               That is 8 into a fresh CELL, and the 8th tips it.
   *   6 PARK      Tuck onto the CORNER of the LOADING ZONE, far enough out that
   *               only a bit of the chassis is in the zone.
   *
   * Twelve lobs in all, in three fours. (Not from the log's shot counter: the
   * new shooter carries so much flywheel inertia that a shot often does not dip
   * the speed enough to register, so that column undercounts. The state machine
   * and the odometry in the same log are sound, and the timings below are
   * theirs.) From League Meet 2 quals 8:
   *
   *   0.0 - 3.5   sit on the TILE, flywheel to 1500, lobs from 1.56 s
   *   3.5 - 6.8   run for the GARDEN, still firing, then scoop it
   *   6.8 - 11.0  cross the FIELD and settle beside the FLOWER
   *  11.0 - 14.0  burst of 4
   *  14.0 - 19.6  out to the FLOWER, proboscis, and back to the spot
   *  19.6 - 22.6  burst of 4, the second TIP
   *  22.6 - 30.0  park on the corner of the LOADING ZONE
   *
   * STEP_BY below is that schedule, used as a CEILING rather than a cadence:
   * a step hands on the moment its work is done, and its slot only exists to
   * stop one stuck ball eating the whole period. Our AUTO lobs all land, so in
   * practice the routine finishes well inside those marks and parks early,
   * which is what we want for driver practice: the teleop handover comes as
   * soon as the robot is done, not on the real robot's clock.
   *
   * Steps 2 onward read the CELL's CURRENT facing rather than assuming the
   * first TIP landed, so a missed volley degrades into "shoot from this end"
   * instead of driving to the wrong end of the FIELD.
   */

  // The latest each step may run to, in match seconds (see above). A step that
  // finishes early moves straight on.
  const STEP_BY = [3.5, 6.8, 11.0, 14.0, 19.6, 22.6];
  // The flywheel needs about a second and a half to come up to 1500 rpm before
  // the first lob of the match is worth taking.
  const SPIN_UP = 1.5;

  // The places we shoot from, straight off the team's drawing (rotated 180 for
  // red). Near: the starting TILE itself. Far: hard against the end wall right
  // beside the FLOWER on it, on the LOADING ZONE side, which is 53" from the
  // mouth. The odometry has us at 50.4" there, so this is the same shot.
  const FAR_FLOWER = 0; // FLOWERS[0] is the one on the far end wall, at (48, 7)
  const NEAR_SHOOT = { x: START_X, y: START_Y - 6 };
  const FAR_SHOOT = { x: 34, y: 9 };
  // Square up in front of that FLOWER to reach it with the proboscis.
  const FLOWER_SPOT = { x: FLOWERS[FAR_FLOWER].x, y: FLOWERS[FAR_FLOWER].y + 12 };
  const facingUs = mouth.side === HIVE_UP_SIDE0[OWN_HIVE];
  const spot = facingUs ? NEAR_SHOOT : FAR_SHOOT;
  // The lane we cross in: hug the side wall, clear of the A-FRAME legs and of
  // the FLOWER on that wall.
  const LANE_X = 20;
  const LANE_Y = 66;
  // Where we square up before taking the GARDEN: out in the FIELD opposite the
  // pile, far enough off the wall to be nose-on to it.
  const GARDEN_APPROACH = 22;
  const GARDEN_LANE = 13;

  // The nearest GARDEN POLLEN. The tape is only 2" deep, so the moment the
  // intake draws one off the line it stops being "in the GARDEN"; look a little
  // way around the strip instead, or we would drive off with three of the four.
  const GARDEN_REACH = 14;
  let gi = -1;
  let gbest = Infinity;
  for (let i = 0; i < s.pieces.length; i++) {
    const q = s.pieces[i];
    const nearTape =
      q.x > RED_GARDEN.x - GARDEN_REACH &&
      q.x < RED_GARDEN.x + RED_GARDEN.w + GARDEN_REACH &&
      q.y > RED_GARDEN.y - GARDEN_REACH;
    if (!nearTape) continue;
    const d = dist(r.x, r.y, q.x, q.y);
    if (d < gbest) {
      gbest = d;
      gi = i;
    }
  }

  const dHere = dist(r.x, r.y, aim.x, aim.y);
  // Shoot only from a settled pose well clear of the pivot line. A lob thrown
  // while crossing the FIELD at full tilt, or from a foot past the centreline,
  // is a wasted element: the mouth is edge-on from there. Our real AUTO holds
  // a spot for a three-second burst, so hold one here too.
  const pastLine = (r.x - hive.x) * mouth.ax + (r.y - hive.y) * mouth.ay;
  const settled = Math.hypot(r.vx, r.vy) < s.bot.drive.maxSpeed * 0.3;
  // Clearing the preload we fire on the move, the way the log shows: the last
  // of the four leave while we are already running for the GARDEN. Crossing the
  // FIELD we do not, because the mouth is edge-on from out there.
  const mayShootMoving = s.autoStep <= 1;
  const shotOn =
    canShoot &&
    t >= SPIN_UP &&
    pastLine > 18 &&
    (settled || mayShootMoving) &&
    dHere >= minRange + 4 &&
    dHere <= s.bot.shooter.range;

  const goShoot = (): Input => {
    // Get on the drawn spot BEFORE firing, every time. Shooting from wherever
    // we happen to be standing is how elements get wasted: a pose only a few
    // inches inside the lob's minimum range throws an arc so steep it clips the
    // gable and bounces off, and from the FLOWER, where we have just reloaded,
    // that is exactly the range we are at. The team's routine says it plainly:
    // go BACK to the shooting position beside the FLOWER, then shoot.
    if (dist(r.x, r.y, spot.x, spot.y) > 4) {
      return { ...NO_INPUT, ...driveTo(spot.x, spot.y), aimHeading: shootHeading };
    }
    // Intake off while we stand and feed: the routine is three bursts of four,
    // and hoovering up a element that happens to roll past would make it four
    // and a spare, firing a thirteenth lob the real routine never fires.
    if (shotOn) return { ...NO_INPUT, aimHeading: shootHeading, shoot: true, intake: false };
    return { ...NO_INPUT, aimHeading: shootHeading, intake: false };
  };
  const goPark = (): Input => {
    if (dist(r.x, r.y, PARK_SPOT.x, PARK_SPOT.y) > 3) return { ...NO_INPUT, ...driveTo(PARK_SPOT.x, PARK_SPOT.y) };
    return NO_INPUT;
  };

  const PARK_STEP = 6;

  // After the second TIP the mouth has swung back to face our own end, and the
  // LOADING ZONE is diagonally opposite that, so carrying on would mean driving
  // the length of the FIELD to shoot and the length of it again to park. A
  // third TIP needs a full eight elements, which is two more cycles, so this is
  // where the routine stops: ours is a two-tip AUTO. While the mouth still
  // faces the end we are already on we keep feeding it, because elements
  // sitting in a CELL at the buzzer are worth 2 each.

  // PARK is assessed at the buzzer, so wind down early enough to drive home.
  // The real routine starts parking at 28.1 s, but from further out than that
  // we need longer, so take whichever deadline comes first. Half of top speed
  // allows for acceleration and steering around the A-FRAME.
  const returnTime =
    dist(r.x, r.y, PARK_SPOT.x, PARK_SPOT.y) / Math.max(1, s.bot.drive.maxSpeed * 0.45) + 2.0;
  if (t >= AUTO_SECONDS - returnTime) s.autoStep = PARK_STEP;
  if (s.score.autoTips >= 2 && mouth.side === HIVE_UP_SIDE0[OWN_HIVE]) {
    s.autoStep = PARK_STEP;
  }

  // A bot with no shooter can still bank LEAVE, so give it that and park.
  if (!canShoot && s.autoStep < PARK_STEP) {
    if (!s.leaveLogged) return { ...NO_INPUT, ...driveTo(START_X - 20, START_Y - 4) };
    s.autoStep = PARK_STEP;
  }

  // Advance the script, remembering when, so a jam can be detected.
  const toStep = (n: number) => {
    s.autoStep = n;
    s.autoStepAt = t;
  };
  // Each step gets the slot the real routine took for it. Overrun it and we
  // move on rather than letting one stuck ball eat the whole period.
  if (s.autoStep < PARK_STEP && t >= STEP_BY[s.autoStep]) {
    // A step that overruns its slot hands on whatever it managed: a reload
    // gives the next volley a part load, a volley moves along either way.
    toStep(s.autoStep + 1);
  }
  // If a reload has made no progress for 7 seconds we are hung up on something.
  // Shoot whatever we have and get home rather than grinding against a post.
  if ((s.autoStep === 1 || s.autoStep === 4) && t - s.autoStepAt > 7) {
    toStep(s.held.length > 0 ? 5 : PARK_STEP);
  }

  // Each case either returns this frame's input or advances the script. A step
  // that finishes part way through a frame has to re-enter the switch rather
  // than drop out of it, or we would run the PARK branch below with a hopper
  // still full and throw a lob away. Now that steps hand on as soon as they are
  // done, a whole chain of them can retire in one frame, so the loop covers
  // every step plus the fall-through to PARK.
  for (let guard = 0; guard <= PARK_STEP + 1; guard++) {
  switch (s.autoStep) {
    // 0: shoot all four pre-loaded POLLEN from the starting TILE. The CELL is
    // facing us, so the shot is on before we have moved, and the 4th tips it.
    case 0:
      if (s.held.length === 0) {
        toStep(1);
        break;
      }
      return goShoot();

    // 1: run to the GARDEN and take its four POLLEN, still firing anything
    // left over from the preload on the way.
    case 1: {
      if (s.held.length >= cap || gi < 0) {
        toStep(2);
        break;
      }
      const pile = s.pieces[gi];
      // The four sit touching in the corner, so come at them FROM THE FIELD
      // and face the wall. Running along the wall puts them off the robot's
      // shoulder, outside the intake's cone, and the chassis scatters them
      // instead of collecting them. Square up first, then creep in.
      const squared = r.y > FIELD - GARDEN_APPROACH && r.x < GARDEN_LANE + 10;
      if (!squared) {
        return {
          ...NO_INPUT,
          ...driveTo(GARDEN_LANE, FIELD - GARDEN_APPROACH),
          aimHeading: Math.PI / 2,
        };
      }
      return {
        ...NO_INPUT,
        ...driveTo(pile.x, pile.y, 10),
        aimHeading: aimAt(pile.x, pile.y),
      };
    }

    // 2: cross to the end the CELL mouth now faces, hugging the side wall.
    case 2: {
      if (dist(r.x, r.y, spot.x, spot.y) <= 4) {
        toStep(3);
        break;
      }
      const crossing = !facingUs && r.y > 100;
      return crossing
        ? { ...NO_INPUT, ...driveTo(LANE_X, LANE_Y) }
        : { ...NO_INPUT, ...driveTo(spot.x, spot.y), aimHeading: shootHeading };
    }

    // 3: volley B. Four into the fresh CELL from up against the end wall.
    case 3:
      if (s.held.length === 0) {
        toStep(4);
        break;
      }
      return goShoot();

    // 4: come off the wall, square up in front of the FLOWER on this end and
    // extend the proboscis for its four POLLEN. One FLOWER, one trip: the
    // routine does not go scavenging for loose balls.
    case 4:
      if (s.held.length >= cap || s.flowerPollen[FAR_FLOWER] <= 0) {
        toStep(5);
        break;
      }
      return {
        ...NO_INPUT,
        ...driveTo(FLOWER_SPOT.x, FLOWER_SPOT.y, 1),
        aimHeading: aimAt(FLOWERS[FAR_FLOWER].x, FLOWERS[FAR_FLOWER].y),
      };

    // 5: volley C. Back to the same spot beside the FLOWER and shoot those
    // four. That is eight into a fresh CELL, and the 8th takes it over.
    case 5:
      if (s.held.length === 0) {
        toStep(PARK_STEP);
        break;
      }
      return goShoot();

    default:
      guard = PARK_STEP + 1; // PARK_STEP: fall out to the park branch below
  }
  }

  // 6: park on the CORNER of the LOADING ZONE, which is diagonally opposite
  // where we started, so this is the last thing we do. Anything still in the
  // hopper goes if the shot is on.
  if (s.held.length > 0 && shotOn) return goShoot();
  return goPark();
}
