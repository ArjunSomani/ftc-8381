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
import {
  FIELD,
  HIVES,
  OWN_HIVE,
  FLOWERS,
  RED_GARDEN,
  LOADING_ZONE,
  FIELD_PIECES,
  TIP_THRESHOLD,
  START_X,
  START_Y,
  LEAVE_CLEAR,
  AFRAME_LEGS,
  upCell,
  HIVE_RIM_HEIGHT,
  CELL_OPEN_HALF_W,
  CELL_OPEN_HALF_L,
  CELL_DEPTH,
  MUZZLE_HEIGHT,
  FLOWER_START_POLLEN,
  GARDEN_START_POLLEN,
  ALLIANCE_NECTAR,
  ROBOT_PRELOAD_POLLEN,
  POLLEN_RADIUS,
  NECTAR_RADIUS,
  inRect,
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
export type AutoPlan = "one-tip" | "two-tip";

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
  /** The scripted auto to run during the 30s autonomous period. */
  autoPlan: AutoPlan;
  time: number; // seconds elapsed (0..MATCH_SECONDS)
  robot: { x: number; y: number; heading: number; vx: number; vy: number };
  held: PieceKind[];
  pieces: Piece[];
  projectiles: Projectile[];
  /** Contents of each HIVE's up-facing CELL (kinds), staged with 3 NECTAR. */
  hiveCell: PieceKind[][];
  /** Contents of each HIVE's DOWN-facing CELL. Staged with 3 NECTAR at the start
   * and rotated up (keeping its elements) the next time the hive tips, so a
   * second tip only needs 3 more elements, not a full 6. */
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
  leaveLogged: boolean;
  intakeTimer: number;
  shootTimer: number;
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
}

export function createGame(bot: BotSpec, autoPlan: AutoPlan = "two-tip"): GameState {
  return {
    bot,
    phase: "pre",
    autoPlan,
    time: 0,
    robot: { x: START_X, y: START_Y, heading: 0, vx: 0, vy: 0 },
    // Robots start the MATCH pre-loaded with 4 POLLEN (manual 10.3.4).
    held: Array(Math.min(ROBOT_PRELOAD_POLLEN, bot.intake.capacity)).fill("pollen") as PieceKind[],
    pieces: FIELD_PIECES.map((p: SpawnPoint) => ({ ...p, vx: 0, vy: 0, z: 0, vz: 0 })),
    projectiles: [],
    // 3 NECTAR staged in each up CELL (Fig 10-2).
    hiveCell: HIVES.map(() => Array(HIVE_START_NECTAR).fill("nectar") as PieceKind[]),
    hiveDownCell: HIVES.map(() => Array(HIVE_START_NECTAR).fill("nectar") as PieceKind[]),
    hiveFlip: HIVES.map(() => 0),
    hiveAnim: HIVES.map(() => 0),
    flowerStore: FLOWERS.map(() => ({ pollen: 0, nectar: 0 })),
    flowerPollen: FLOWERS.map(() => FLOWER_START_POLLEN),
    nectarEntered: 0,
    leaveLogged: false,
    intakeTimer: 0,
    shootTimer: 0,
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

function parkedInLoadingZone(s: GameState): boolean {
  // PARK needs the ROBOT "at least partially in the LOADING ZONE" (Section
  // 10.4.4), so test the chassis footprint against the zone, not just its
  // centre. The footprint is a box rotated to the heading; its axis-aligned
  // span is a close, slightly generous stand-in for "partially in".
  const { hw, hh } = botHalf(s.bot);
  const h = s.robot.heading;
  const ca = Math.abs(Math.cos(h));
  const sa = Math.abs(Math.sin(h));
  const ex = hw * ca + hh * sa;
  const ey = hw * sa + hh * ca;
  const z = LOADING_ZONE;
  return (
    s.robot.x + ex > z.x &&
    s.robot.x - ex < z.x + z.w &&
    s.robot.y + ey > z.y &&
    s.robot.y - ey < z.y + z.h
  );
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
export const HIVE_DROP_HEIGHT = HIVE_RIM_HEIGHT;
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
function robotPieces(s: GameState, dt: number): void {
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
    const canTake = inFront && s.held.length < cap;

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
function stepPieces(s: GameState, dt: number): void {
  let maxV = 0;
  for (const p of s.pieces) maxV = Math.max(maxV, Math.hypot(p.vx, p.vy));
  // Keep each sub-step's travel under ~1.2 in so nothing skips a collision.
  const sub = Math.min(5, Math.max(1, Math.ceil((maxV * dt) / 1.2)));
  const h = dt / sub;
  for (let k = 0; k < sub; k++) {
    integratePieces(s, h);
    collidePieces(s);
  }
  robotPieces(s, dt);
}

/** The OWN hive within shooter range and within the turret's rear arc. */
function findTurretTarget(
  s: GameState,
): { index: number; angle: number; dist: number } | null {
  const b = s.bot;
  if (!b.turret) return null;
  const r = s.robot;
  const back = r.heading + Math.PI;
  const halfArc = ((b.turret.arcDeg / 2) * Math.PI) / 180;
  const c = upCell(HIVES[OWN_HIVE], s.hiveFlip[OWN_HIVE]);
  const d = dist(r.x, r.y, c.x, c.y);
  if (d > b.shooter.range) return null;
  const ang = Math.atan2(c.y - r.y, c.x - r.x);
  let diff = ang - back;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  if (Math.abs(diff) <= halfArc) return { index: OWN_HIVE, angle: ang, dist: d };
  return null;
}

/** A launched element lands in the OWN up CELL: score it and maybe tip the hive. */
function landInCell(s: GameState, kind: PieceKind): void {
  const cell = s.hiveCell[OWN_HIVE];
  cell.push(kind);
  s.justScored = true;
  const c = upCell(HIVES[OWN_HIVE], s.hiveFlip[OWN_HIVE]);
  if (cell.length >= TIP_THRESHOLD) {
    // TIP: the hive pivots (+20). The up cell's contents spill onto the field,
    // and the OTHER (down) cell rotates up KEEPING its staged elements, so a
    // second tip only needs to top that cell back up to the threshold.
    if (s.phase === "auto") s.score.autoTips += 1;
    else s.score.teleopTips += 1;
    spill(s, c.x, c.y, cell);
    s.hiveCell[OWN_HIVE] = s.hiveDownCell[OWN_HIVE]; // the staged cell rotates up
    s.hiveDownCell[OWN_HIVE] = []; // the spilled cell is now empty and facing down
    s.hiveFlip[OWN_HIVE] ^= 1;
    s.hiveAnim[OWN_HIVE] = TIP_ANIM;
    addFlash(s, c.x, c.y - 6, "HIVE TIP +20", "#2dd4bf");
  } else {
    // A ball in the cell is worth 2 ONLY if it is still there at the buzzer
    // (a tip spills the cell), so this is a placement, not banked points.
    addFlash(s, c.x, c.y, `CELL ${cell.length}/${TIP_THRESHOLD}`, "#97a2b8");
  }
  // Count of elements in the own up CELL. Assessed for points at the buzzer.
  s.score.cellsRemaining = s.hiveCell[OWN_HIVE].length;
}

/**
 * A shot that reaches a HIVE but is not dropping through the up CELL's opening
 * strikes the structure. Reflect it off the up-cell box (walls / closed top)
 * and push it clear, so a side hit bounces away instead of scoring. Returns
 * true if the projectile struck the structure this step.
 */
function bounceOffHive(p: Projectile, cx: number, cy: number): boolean {
  const halfW = CELL_OPEN_HALF_W + 1; // outer wall sits just beyond the opening
  const halfL = CELL_OPEN_HALF_L + 2;
  // A proper lob clears the rim and drops through the opening; only a ball that
  // arrives BELOW the rim lip is striking a wall, so the collidable top sits a
  // couple inches under the rim. Higher balls pass over and are scored (or sail
  // past) by the opening test.
  const top = HIVE_RIM_HEIGHT - 2;
  const bot = HIVE_RIM_HEIGHT - CELL_DEPTH - 4;
  const dx = p.x - cx;
  const dy = p.y - cy;
  if (Math.abs(dx) > halfW || Math.abs(dy) > halfL || p.z > top || p.z < bot) return false;
  // Inside the cell box but not through the opening: reflect on the axis of
  // least penetration (standard AABB resolution) and damp with restitution.
  const E = 0.42;
  const penX = halfW - Math.abs(dx);
  const penY = halfL - Math.abs(dy);
  const penTop = top - p.z;
  if (penTop <= penX && penTop <= penY) {
    p.z = top; // struck the rim / closed top from above
    p.vz = Math.abs(p.vz) * E;
  } else if (penX <= penY) {
    p.x = cx + Math.sign(dx || 1) * halfW; // struck a side wall (x)
    p.vx = Math.abs(p.vx) * E * Math.sign(dx || 1);
    p.vz *= 0.85;
  } else {
    p.y = cy + Math.sign(dy || 1) * halfL; // struck a side wall (y)
    p.vy = Math.abs(p.vy) * E * Math.sign(dy || 1);
    p.vz *= 0.85;
  }
  return true;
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

  const r = s.robot;
  const b = s.bot;
  const rad = botRadius(b);

  // ---- Movement (holonomic with momentum). Mecanum strafes a bit slower than
  // it drives forward, so lateral thrust is scaled down for a realistic feel.
  const STRAFE_FACTOR = 0.86;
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
  r.vx += ax * dt;
  r.vy += ay * dt;
  // Friction tuned so full thrust settles at maxSpeed; a touch more drag when
  // coasting (no input) so the robot brakes rather than drifting forever.
  const coasting = mag < 0.05;
  const k = (b.drive.accel / b.drive.maxSpeed) * (coasting ? 1.5 : 1);
  const f = Math.max(0, 1 - k * dt);
  r.vx *= f;
  r.vy *= f;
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
    const maxStep = turnRate * dt * 1.6;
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

  // ---- LEAVE (auto only): robot no longer contacting the alliance wall.
  if (s.phase === "auto" && !s.leaveLogged && r.x > START_X + LEAVE_CLEAR) {
    s.leaveLogged = true;
    s.score.autoLeave = PTS.leave;
    addFlash(s, r.x, r.y, "LEAVE +3", "#2dd4bf");
  }

  // ---- Timers
  s.intakeTimer = Math.max(0, s.intakeTimer - dt);
  s.shootTimer = Math.max(0, s.shootTimer - dt);

  // ---- Intake from fixed sources: NECTAR from the loading zone (gated by tips)
  // and POLLEN extracted from a flower (proboscis). Loose pieces on the floor are
  // collected by the robot's front in stepPieces (and knocked by its other sides).
  if (s.intakeTimer <= 0 && s.held.length < b.intake.capacity) {
    if (inRect(r.x, r.y, LOADING_ZONE) && s.nectarEntered < nectarAvailable(s)) {
      // Human player feeds the next available NECTAR through the loading zone.
      s.held.push("nectar");
      s.nectarEntered += 1;
      s.intakeTimer = b.intake.cooldown;
    } else {
      const fi = FLOWERS.findIndex(
        (fl, i) => s.flowerPollen[i] > 0 && dist(r.x, r.y, fl.x, fl.y) <= fl.r + rad + 2,
      );
      if (fi >= 0) {
        s.flowerPollen[fi] -= 1;
        s.held.push("pollen");
        s.intakeTimer = b.intake.cooldown;
      }
    }
  }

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
  if (input.shoot && s.shootTimer <= 0 && s.held.length > 0 && b.shooter.level > 0) {
    const exit = ((b.shooter.exitAngleDeg ?? DEFAULT_EXIT_ANGLE) * Math.PI) / 180;
    const tanExit = Math.tan(exit);
    const dzRim = HIVE_RIM_HEIGHT - MUZZLE_HEIGHT;
    // The ball leaves the muzzle, which sits a radius out from center in the
    // firing direction. Ranging is solved from the muzzle (not the center), so
    // the arc drops exactly into the cell instead of overshooting by a radius.
    const mx = r.x + Math.cos(s.turretAngle) * rad;
    const my = r.y + Math.sin(s.turretAngle) * rad;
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
      s.justShot = true;
    };
    const c = upCell(HIVES[OWN_HIVE], s.hiveFlip[OWN_HIVE]);
    const dMuzzle = dist(mx, my, c.x, c.y);
    const azToCell = Math.atan2(c.y - my, c.x - mx);
    const solved = solveLaunchSpeed(dMuzzle, dzRim, exit);
    if (b.turret) {
      // Auto-aim turret: only fires with the hive locked; result by make-rate.
      const tgt = findTurretTarget(s);
      if (tgt) {
        const kind = s.held.pop()!;
        const make = kind === "pollen" ? b.turret.makePollen : b.turret.makeNectar;
        const base = solved ?? b.shooter.projectileSpeed;
        const hitR = Math.atan2(HIVES[tgt.index].r * 0.8, dMuzzle); // angular half-size
        if (solved != null && Math.random() < make) {
          // a make: tiny azimuth + speed jitter, still inside the cell
          fire(azToCell + (Math.random() - 0.5) * hitR, base * (1 + (Math.random() - 0.5) * 0.03), kind);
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
    } else if (inRect(r.x, r.y, RED_GARDEN)) {
      const n = s.held.length;
      s.score.garden += n;
      addFlash(s, r.x, r.y, `GARDEN +${n}`, "#5296ff");
      s.held = [];
      s.justScored = true;
    }
  }

  // ---- Projectiles: integrate the real arc (gravity on z), then test whether
  // the ball drops into the OWN up CELL on the way down.
  for (let i = s.projectiles.length - 1; i >= 0; i--) {
    const p = s.projectiles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vz -= GRAVITY * dt;
    // The OWN up cell scores only when the ball is DESCENDING through the
    // rectangular opening (20" x 14") near the rim height. A ball that reaches
    // the cell but is outside that rectangle hits the walls/rim and bounces.
    const c = upCell(HIVES[OWN_HIVE], s.hiveFlip[OWN_HIVE]);
    const inOpening =
      Math.abs(p.x - c.x) <= CELL_OPEN_HALF_W && Math.abs(p.y - c.y) <= CELL_OPEN_HALF_L;
    if (
      inOpening &&
      p.vz < 0 &&
      p.z <= HIVE_RIM_HEIGHT + 2 &&
      p.z >= HIVE_RIM_HEIGHT - CELL_DEPTH
    ) {
      landInCell(s, p.kind);
      s.projectiles.splice(i, 1);
      continue;
    }
    // Strike the OWN or BLUE hive structure (walls / rim / body) -> bounce off,
    // no score. Checked after the opening test so a clean drop still counts.
    const ownCell = c;
    const blueCell = upCell(HIVES[1 - OWN_HIVE], s.hiveFlip[1 - OWN_HIVE]);
    if (bounceOffHive(p, ownCell.x, ownCell.y) || bounceOffHive(p, blueCell.x, blueCell.y)) {
      continue;
    }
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
  stepPieces(s, dt);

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
  const driveTo = (tx: number, ty: number) => {
    const dx = tx - r.x;
    const dy = ty - r.y;
    const d = Math.hypot(dx, dy) || 1;
    const vx = dx / d;
    const vy = dy / d;
    const ch = Math.cos(r.heading);
    const sh = Math.sin(r.heading);
    return { fwd: vx * ch + vy * sh, strafe: -vx * sh + vy * ch };
  };
  const aimAt = (tx: number, ty: number) => Math.atan2(ty - r.y, tx - r.x);
  // A turret bot points its BACK at the hive so auto-aim can lock; a fixed
  // shooter points its front at the hive.
  const shootHeading = s.bot.turret
    ? Math.atan2(r.y - hive.y, r.x - hive.x)
    : aimAt(hive.x, hive.y);

  const parkX = LOADING_ZONE.x + LOADING_ZONE.w / 2;
  const parkY = LOADING_ZONE.y + LOADING_ZONE.h / 2;
  // Shoot from a standoff on the alliance side of the hive, far enough that the
  // 65-degree lob clears the rim and drops in. The muzzle sits ~a robot-radius
  // toward the hive, so the standoff is measured to keep the MUZZLE comfortably
  // past the lob's minimum range (otherwise the arc arrives still climbing).
  const shootSpot = { x: hive.x - 36, y: hive.y };
  const cap = s.bot.intake.capacity;

  // How many TIPS this auto is going for. This mirrors our real autos from the
  // Meet 1/2 telemetry: leave the wall, run shoot-from-flower cycles into the
  // hive, and PARK last. The conservative "one-tip" plan scores its guaranteed
  // tip and tucks into the loading zone early (safe, repeatable); the aggressive
  // "two-tip" plan keeps cycling pollen into the hive for the whole period and
  // only parks in the final wind-down.
  const targetTips = s.autoPlan === "one-tip" ? 1 : 2;
  const tipsDone = s.score.autoTips;

  // PARK: one-tip tucks away as soon as its tip is banked; both plans always
  // park at the end (the engine assesses AUTO PARK at the buzzer). The wind-down
  // is based on how long it would take to drive back to the zone from here, plus
  // a buffer, so a bot cycling far out still gets home in time.
  // Use ~half of top speed as the effective pace to allow for acceleration,
  // deceleration, and steering around the hive/flowers on the way home.
  const returnTime = dist(r.x, r.y, parkX, parkY) / Math.max(1, s.bot.drive.maxSpeed * 0.5) + 2;
  const windDown = t >= AUTO_SECONDS - returnTime;
  const safeEarlyPark = s.autoPlan === "one-tip" && tipsDone >= targetTips;
  if (windDown || safeEarlyPark) {
    if (dist(r.x, r.y, parkX, parkY) > 3) return { ...NO_INPUT, ...driveTo(parkX, parkY) };
    return NO_INPUT;
  }

  // LEAVE first: drive clear of the launch line so the 3-point LEAVE is banked
  // before anything else (the real auto always leaves the wall first), then the
  // shoot/refill cycle can settle back at its standoff.
  if (!s.leaveLogged) {
    return { ...NO_INPUT, ...driveTo(START_X + LEAVE_CLEAR + 10, START_Y) };
  }

  // No shooter: leave the wall, then hold near the shoot spot until park.
  if (!canShoot) {
    if (dist(r.x, r.y, shootSpot.x, shootSpot.y) > 6) {
      return { ...NO_INPUT, ...driveTo(shootSpot.x, shootSpot.y) };
    }
    return NO_INPUT;
  }

  // Nearest FLOWER that still has POLLEN to extract.
  let fi = -1;
  let fbest = Infinity;
  for (let i = 0; i < FLOWERS.length; i++) {
    if (s.flowerPollen[i] <= 0) continue;
    const d = dist(r.x, r.y, FLOWERS[i].x, FLOWERS[i].y);
    if (d < fbest) {
      fbest = d;
      fi = i;
    }
  }
  const atFlower = fi >= 0 && fbest <= FLOWERS[fi].r + botRadius(s.bot) + 2;
  const full = s.held.length >= cap;

  // Top up fully at a flower before heading back (an "eat from flower" burst,
  // like the telemetry), rather than ferrying one ball at a time. Keep eating
  // while parked up against the flower until full or it runs dry.
  const refilling = !full && fi >= 0 && (s.held.length === 0 || atFlower);

  if (s.held.length > 0 && !refilling) {
    // Have ammo and not topping up: get to the shoot spot and fire (turret auto-aims).
    if (dist(r.x, r.y, shootSpot.x, shootSpot.y) > 7) {
      return { ...NO_INPUT, ...driveTo(shootSpot.x, shootSpot.y), aimHeading: shootHeading };
    }
    return { ...NO_INPUT, aimHeading: shootHeading, shoot: true };
  }

  if (fi >= 0) {
    // Drive to (and sit against) the flower so the proboscis extracts POLLEN.
    return { ...NO_INPUT, ...driveTo(FLOWERS[fi].x, FLOWERS[fi].y) };
  }

  // No pollen left to collect: shoot whatever is held, else hold position.
  if (s.held.length > 0) {
    if (dist(r.x, r.y, shootSpot.x, shootSpot.y) > 7) {
      return { ...NO_INPUT, ...driveTo(shootSpot.x, shootSpot.y), aimHeading: shootHeading };
    }
    return { ...NO_INPUT, aimHeading: shootHeading, shoot: true };
  }
  return NO_INPUT;
}
