/**
 * Driver practice simulation engine.
 *
 * Pure-ish state + step functions so the scoring and physics can be unit tested
 * away from the canvas. The component owns a mutable GameState and calls step()
 * each animation frame. Units: inches, seconds, degrees.
 */
import { botRadius, type BotSpec } from "./bots";
import {
  FIELD,
  HIVES,
  FLOWERS,
  GARDENS,
  LOADING_ZONE,
  FIELD_PIECES,
  TIP_THRESHOLD,
  START_X,
  START_Y,
  START_WALL_X,
  AFRAME_LEGS,
  upCell,
  FLOWER_START_POLLEN,
  inRect,
  dist,
  type SpawnPoint,
} from "./field";
import { DEFAULT_THRESHOLDS } from "../scoring";

export const AUTO_SECONDS = 30;
export const TELEOP_SECONDS = 120;
export const MATCH_SECONDS = AUTO_SECONDS + TELEOP_SECONDS; // 150 (2:30)

/** Point values (BIOBUZZ Table 10-2). */
export const PTS = {
  leave: 3,
  park: 5,
  tip: 20,
  cell: 2,
  flower: 2,
  bottomNectar: 5,
  garden: 1,
} as const;

/**
 * SWARM is an alliance total (two robots) in the real game, so a solo driver
 * can't reach 16 from LEAVE+PARK alone. We use a solo-friendly bar so the goal
 * still means something in practice. POLLINATOR thresholds (TIPS) are solo-fair.
 */
export const SOLO_SWARM = 10;

/** Tip animation length (s) and a cap on loose field pieces for clutter/perf. */
export const TIP_ANIM = 0.5;
export const MAX_FIELD_PIECES = 42;

export type Phase = "pre" | "auto" | "teleop" | "done";
export type PieceKind = "pollen" | "nectar";

export interface Piece {
  x: number;
  y: number;
  kind: PieceKind;
}

export interface Projectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: PieceKind;
  /** Remaining life in seconds (range / speed). */
  ttl: number;
  /** Life at spawn, for arc height in 3D. */
  maxTtl: number;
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
  autoTips: number; // count
  autoCells: number; // count
  teleopTips: number; // count
  teleopCells: number; // count
  flowerElements: number;
  bottomNectar: number; // count of bonuses
  garden: number;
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
  time: number; // seconds elapsed (0..MATCH_SECONDS)
  robot: { x: number; y: number; heading: number; vx: number; vy: number };
  held: PieceKind[];
  pieces: Piece[];
  projectiles: Projectile[];
  /** Per-hive accumulation toward the next tip. */
  hiveFill: number[];
  /** Which bi-stable state each hive is tilted to (0/1), toggles on every TIP. */
  hiveFlip: number[];
  /** Tip animation timer per hive (counts down). */
  hiveAnim: number[];
  /** Flowers that have already paid the bottom-NECTAR bonus. */
  flowerBottomDone: boolean[];
  /** POLLEN remaining in each flower (proboscis can extract these). */
  flowerPollen: number[];
  leaveLogged: boolean;
  intakeTimer: number;
  shootTimer: number;
  reloadKind: PieceKind;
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

export function createGame(bot: BotSpec): GameState {
  return {
    bot,
    phase: "pre",
    time: 0,
    robot: { x: START_X, y: START_Y, heading: 0, vx: 0, vy: 0 },
    // Robots start the match pre-loaded with 4 POLLEN (manual 10.3.1).
    held: Array(Math.min(4, bot.intake.capacity)).fill("pollen") as PieceKind[],
    pieces: FIELD_PIECES.map((p: SpawnPoint) => ({ ...p })),
    projectiles: [],
    hiveFill: HIVES.map(() => 0),
    hiveFlip: HIVES.map(() => 0),
    hiveAnim: HIVES.map(() => 0),
    flowerBottomDone: FLOWERS.map(() => false),
    flowerPollen: FLOWERS.map(() => FLOWER_START_POLLEN),
    leaveLogged: false,
    intakeTimer: 0,
    shootTimer: 0,
    reloadKind: "pollen",
    score: {
      autoLeave: 0,
      autoPark: 0,
      autoTips: 0,
      autoCells: 0,
      teleopTips: 0,
      teleopCells: 0,
      flowerElements: 0,
      bottomNectar: 0,
      garden: 0,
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

export function totalScore(s: Score): { auto: number; teleop: number; total: number; tips: number } {
  const auto =
    s.autoLeave + s.autoPark + s.autoTips * PTS.tip + s.autoCells * PTS.cell;
  const teleop =
    s.teleopTips * PTS.tip +
    s.teleopCells * PTS.cell +
    s.flowerElements * PTS.flower +
    s.bottomNectar * PTS.bottomNectar +
    s.garden * PTS.garden +
    s.teleopPark;
  return { auto, teleop, total: auto + teleop, tips: s.autoTips + s.teleopTips };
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

function addFlash(s: GameState, x: number, y: number, text: string, color: string) {
  s.flashes.push({ x, y, text, color, ttl: 1.1 });
  if (s.flashes.length > 24) s.flashes.shift();
}

function parkedInLoadingZone(s: GameState): boolean {
  return inRect(s.robot.x, s.robot.y, LOADING_ZONE);
}

/** A loose piece drops onto the field (missed shot / tip spill), capped. */
function dropPiece(s: GameState, x: number, y: number, kind: PieceKind): void {
  const cx = Math.max(6, Math.min(FIELD - 6, x));
  const cy = Math.max(6, Math.min(FIELD - 6, y));
  // Nudge it out of a hive footprint so it stays collectible.
  let px = cx;
  let py = cy;
  for (const h of HIVES) {
    const d = dist(px, py, h.x, h.y);
    if (d < h.r + 4 && d > 0.001) {
      px += ((px - h.x) / d) * (h.r + 5 - d);
      py += ((py - h.y) / d) * (h.r + 5 - d);
    }
  }
  s.pieces.push({ x: px, y: py, kind });
  while (s.pieces.length > MAX_FIELD_PIECES) s.pieces.shift();
}

/** When a hive tips, its elements spill back out around it. */
function spill(s: GameState, hx: number, hy: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 16 + Math.random() * 8;
    dropPiece(s, hx + Math.cos(a) * r, hy + Math.sin(a) * r, Math.random() < 0.7 ? "pollen" : "nectar");
  }
}

/** Nearest hive within shooter range and within the turret's rear arc. */
function findTurretTarget(
  s: GameState,
): { index: number; angle: number; dist: number } | null {
  const b = s.bot;
  if (!b.turret) return null;
  const r = s.robot;
  const back = r.heading + Math.PI;
  const halfArc = ((b.turret.arcDeg / 2) * Math.PI) / 180;
  let best: { index: number; angle: number; dist: number } | null = null;
  for (let i = 0; i < HIVES.length; i++) {
    const c = upCell(HIVES[i], s.hiveFlip[i]);
    const d = dist(r.x, r.y, c.x, c.y);
    if (d > b.shooter.range) continue;
    const ang = Math.atan2(c.y - r.y, c.x - r.x);
    let diff = ang - back;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    if (Math.abs(diff) <= halfArc && (!best || d < best.dist)) {
      best = { index: i, angle: ang, dist: d };
    }
  }
  return best;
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

  // ---- Movement (holonomic with momentum)
  const mag = Math.hypot(input.fwd, input.strafe);
  let fwd = input.fwd;
  let strafe = input.strafe;
  if (mag > 1) {
    fwd /= mag;
    strafe /= mag;
  }
  // Field-oriented drive: fwd = up the screen, strafe = right. Aiming is a
  // separate rotation, so moving and aiming are decoupled (field-centric drive).
  const ax = strafe * b.drive.accel;
  const ay = -fwd * b.drive.accel;
  r.vx += ax * dt;
  r.vy += ay * dt;
  // Friction tuned so full thrust settles at maxSpeed.
  const k = b.drive.accel / b.drive.maxSpeed;
  const f = Math.max(0, 1 - k * dt);
  r.vx *= f;
  r.vy *= f;
  // Hard stop at very low speed with no input (kills creep).
  if (mag < 0.01 && Math.hypot(r.vx, r.vy) < 1.5) {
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

  // ---- Walls
  r.x = Math.max(rad, Math.min(FIELD - rad, r.x));
  r.y = Math.max(rad, Math.min(FIELD - rad, r.y));
  if (r.x <= rad || r.x >= FIELD - rad) r.vx = 0;
  if (r.y <= rad || r.y >= FIELD - rad) r.vy = 0;

  // ---- A-frame legs block the floor (the hives themselves are overhead).
  for (const leg of AFRAME_LEGS) {
    const d = dist(r.x, r.y, leg.x, leg.y);
    const minD = leg.r + rad * 0.9;
    if (d < minD && d > 0.001) {
      const push = minD - d;
      r.x += ((r.x - leg.x) / d) * push;
      r.y += ((r.y - leg.y) / d) * push;
    }
  }

  // ---- LEAVE (auto only)
  if (s.phase === "auto" && !s.leaveLogged && r.x > START_WALL_X + 18) {
    s.leaveLogged = true;
    s.score.autoLeave = PTS.leave;
    addFlash(s, r.x, r.y, "LEAVE +3", "#2dd4bf");
  }

  // ---- Timers
  s.intakeTimer = Math.max(0, s.intakeTimer - dt);
  s.shootTimer = Math.max(0, s.shootTimer - dt);

  // ---- Intake: field pieces, then loading-zone reload
  if (s.intakeTimer <= 0 && s.held.length < b.intake.capacity) {
    let picked = -1;
    let best = b.intake.range;
    for (let i = 0; i < s.pieces.length; i++) {
      const p = s.pieces[i];
      const d = dist(r.x, r.y, p.x, p.y);
      if (d <= best) {
        best = d;
        picked = i;
      }
    }
    if (picked >= 0) {
      s.held.push(s.pieces[picked].kind);
      s.pieces.splice(picked, 1);
      s.intakeTimer = b.intake.cooldown;
    } else if (inRect(r.x, r.y, LOADING_ZONE)) {
      s.held.push(s.reloadKind);
      s.reloadKind = s.reloadKind === "pollen" ? "nectar" : "pollen";
      s.intakeTimer = b.intake.cooldown;
    } else {
      // Proboscis: pull POLLEN out of a flower you're up against (if any left).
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

  // ---- Shooting
  if (input.shoot && s.shootTimer <= 0 && s.held.length > 0 && b.shooter.level > 0) {
    const speed = b.shooter.projectileSpeed;
    if (b.turret) {
      // Auto-aim turret: only fires with a hive locked; result by make-rate.
      const tgt = findTurretTarget(s);
      if (tgt) {
        const kind = s.held.pop()!;
        const make = kind === "pollen" ? b.turret.makePollen : b.turret.makeNectar;
        const hitR = Math.atan2(HIVES[tgt.index].r, tgt.dist); // angular size of the cell
        const ang =
          Math.random() < make
            ? tgt.angle + (Math.random() - 0.5) * hitR // inside the cell -> scores
            : tgt.angle + (Math.random() < 0.5 ? -1 : 1) * (hitR * 2.4 + 0.02); // misses
        s.projectiles.push({
          x: r.x + Math.cos(s.turretAngle) * rad,
          y: r.y + Math.sin(s.turretAngle) * rad,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          kind,
          ttl: (tgt.dist + 12) / speed,
          maxTtl: (tgt.dist + 12) / speed,
        });
        s.shootTimer = b.shooter.cooldown;
        s.justShot = true;
      }
    } else {
      const kind = s.held.pop()!;
      const spread = ((Math.random() - 0.5) * b.shooter.spread * 2 * Math.PI) / 180;
      const ang = r.heading + spread;
      s.projectiles.push({
        x: r.x + Math.cos(r.heading) * rad,
        y: r.y + Math.sin(r.heading) * rad,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        kind,
        ttl: b.shooter.range / speed,
        maxTtl: b.shooter.range / speed,
      });
      s.shootTimer = b.shooter.cooldown;
      s.justShot = true;
    }
  }

  // ---- Deposit into a flower or garden
  if (input.deposit && s.held.length > 0) {
    let fi = -1;
    for (let i = 0; i < FLOWERS.length; i++) {
      if (dist(r.x, r.y, FLOWERS[i].x, FLOWERS[i].y) <= FLOWERS[i].r + rad) fi = i;
    }
    if (fi >= 0) {
      const n = s.held.length;
      s.score.flowerElements += n;
      const hasNectar = s.held.includes("nectar");
      if (hasNectar && !s.flowerBottomDone[fi]) {
        s.flowerBottomDone[fi] = true;
        s.score.bottomNectar += 1;
        addFlash(s, FLOWERS[fi].x, FLOWERS[fi].y, `FLOWER +${n * PTS.flower + PTS.bottomNectar}`, "#5296ff");
      } else {
        addFlash(s, FLOWERS[fi].x, FLOWERS[fi].y, `FLOWER +${n * PTS.flower}`, "#5296ff");
      }
      s.held = [];
      s.justScored = true;
    } else if (GARDENS.some((g) => inRect(r.x, r.y, g))) {
      const n = s.held.length;
      s.score.garden += n;
      addFlash(s, r.x, r.y, `GARDEN +${n}`, "#5296ff");
      s.held = [];
      s.justScored = true;
    }
  }

  // ---- Projectiles
  for (let i = s.projectiles.length - 1; i >= 0; i--) {
    const p = s.projectiles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.ttl -= dt;
    let scored = false;
    for (let hi = 0; hi < HIVES.length; hi++) {
      const c = upCell(HIVES[hi], s.hiveFlip[hi]);
      if (dist(p.x, p.y, c.x, c.y) <= c.r) {
        // Into the upward CELL: worth 2 while it stays there.
        if (s.phase === "auto") s.score.autoCells += 1;
        else s.score.teleopCells += 1;
        s.hiveFill[hi] += 1;
        s.justScored = true;
        if (s.hiveFill[hi] >= TIP_THRESHOLD) {
          // TIP: the hive pivots (+20). The elements that caused it leave the up
          // cell (so they stop scoring the 2 each) and spill back onto the field.
          if (s.phase === "auto") {
            s.score.autoTips += 1;
            s.score.autoCells = Math.max(0, s.score.autoCells - TIP_THRESHOLD);
          } else {
            s.score.teleopTips += 1;
            s.score.teleopCells = Math.max(0, s.score.teleopCells - TIP_THRESHOLD);
          }
          s.hiveFill[hi] = 0;
          s.hiveFlip[hi] ^= 1;
          s.hiveAnim[hi] = TIP_ANIM;
          spill(s, c.x, c.y, TIP_THRESHOLD);
          addFlash(s, c.x, c.y - 6, "HIVE TIP +20", "#2dd4bf");
        } else {
          addFlash(s, c.x, c.y, "+2", "#97a2b8");
        }
        scored = true;
        break;
      }
    }
    if (scored) {
      s.projectiles.splice(i, 1);
      continue;
    }
    // Missed or fell short: the piece drops onto the field to be re-collected.
    if (p.ttl <= 0) {
      dropPiece(s, p.x, p.y, p.kind);
      s.projectiles.splice(i, 1);
    } else if (p.x < 0 || p.x > FIELD || p.y < 0 || p.y > FIELD) {
      // bounced off the wall back onto the field
      dropPiece(s, Math.max(8, Math.min(FIELD - 8, p.x)), Math.max(8, Math.min(FIELD - 8, p.y)), p.kind);
      s.projectiles.splice(i, 1);
    }
  }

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
  const hive = HIVES[0];

  // Field-centric drive toward a target point (fwd = up = -y).
  const driveTo = (tx: number, ty: number) => {
    const dx = tx - r.x;
    const dy = ty - r.y;
    const d = Math.hypot(dx, dy) || 1;
    return { strafe: dx / d, fwd: -dy / d };
  };
  const aimAt = (tx: number, ty: number) => Math.atan2(ty - r.y, tx - r.x);
  // A turret bot points its BACK at the hive so auto-aim can lock; a fixed
  // shooter points its front at the hive.
  const shootHeading = s.bot.turret
    ? Math.atan2(r.y - hive.y, r.x - hive.x)
    : aimAt(hive.x, hive.y);

  // Phase 1: leave the left wall, line up near the hives, then shoot.
  const shootSpot = { x: hive.x - 30, y: hive.y };
  if (t < 22 && canShoot) {
    const d = dist(r.x, r.y, shootSpot.x, shootSpot.y);
    if (d > 6 && t < 10) {
      const mv = driveTo(shootSpot.x, shootSpot.y);
      return { ...NO_INPUT, ...mv, aimHeading: shootHeading };
    }
    return { ...NO_INPUT, aimHeading: shootHeading, shoot: true };
  }
  if (t < 8 && !canShoot) {
    // No shooter: just drive off the wall for LEAVE.
    return { ...NO_INPUT, strafe: 1 };
  }
  // Final phase: return to the loading zone and park.
  const px = LOADING_ZONE.x + LOADING_ZONE.w / 2;
  const py = LOADING_ZONE.y + LOADING_ZONE.h / 2;
  if (dist(r.x, r.y, px, py) > 4) {
    return { ...NO_INPUT, ...driveTo(px, py) };
  }
  return NO_INPUT;
}
