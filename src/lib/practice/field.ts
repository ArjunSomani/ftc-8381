import { muzzleHeight } from "./robot-model";
/**
 * BIOBUZZ field geometry, built to the official Competition Manual (Section 9 +
 * 10, TU12) rather than eyeballed. Scaled onto the real 144" x 144" field (36
 * interlocking 24" foam tiles). Key manual figures used:
 *   - Fig 9-2  field zones. Robots start against the TOP and BOTTOM walls; each
 *              alliance's LOADING ZONE is on a SIDE wall diagonally opposite.
 *   - Fig 9-3  LOADING ZONE (23" wide x 11" deep, against a side wall one tile
 *              in from the corner) and GARDEN (23" x 2" tape line, corner)
 *   - Fig 9-9/9-10 HIVE structure (two hives 25.5" center-to-center, cells
 *                  18.84" apart, frame 49.46" x 38.95")
 *   - Fig 9-12 FLOWER (small floor footprint; ~2.8" pollen hole, 4" top opening)
 *   - Fig 10-2 SCORING ELEMENT staging (pollen + nectar start positions)
 */

export const FIELD = 144; // inches per side (12 ft, 6x6 tiles)
export const TILE = 24;

export interface Circle {
  x: number;
  y: number;
  r: number;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The two HIVES (red + blue), 25.5" center-to-center in the FIELD center.
 *
 * Orientation is fixed by the real field layout and confirmed twice over. Our
 * own odometry across both league meets puts the aim point at a FIXED coordinate
 * along the hive-to-hive axis (58") while the aim coordinate along the OTHER
 * axis flips between 55" and 86" as the HIVE tips, with the ROBOT starting
 * 10.8" off its ALLIANCE wall and parking at the far end. Our team's own AUTO
 * drawing shows the same thing: the two HIVES sit side by side left-to-right,
 * each HIVE's CELLS tip toward the TOP or BOTTOM wall, and robots start against
 * those top/bottom walls. So:
 *   - ALLIANCE (starting) walls are y = 0 (blue) and y = 144 (red),
 *   - the HIVES are offset along x and the CELLS tip along y,
 *   - at the start your CELL mouth faces YOU, so you can shoot it from the
 *     starting TILE, and every TIP swings it to face the opponent, forcing you
 *     to drive the length of the FIELD to keep scoring.
 * HIVES[0] is the RED hive (the player's own, since the sim is the red driver);
 * HIVES[1] is the blue (opponent) hive, drawn for realism but not scored. r is a
 * rough footprint radius used for rolling-piece deflection; the scoring OPENING
 * is the pentagon defined below, not this circle.
 */
export const HIVES: Circle[] = [
  { x: 72 - 12.75, y: 72, r: 9 }, // red hive (own)
  { x: 72 + 12.75, y: 72, r: 9 }, // blue hive (opponent)
];
export const OWN_HIVE = 0; // the red driver scores their own hive only
export const HIVE_CELL_OFFSET = 9.42; // half of 18.84" (manual Fig 9-9)

/**
 * HIVE Structure dimensions, straight from the Competition Manual (Section 9.6
 * and Figures 9-9, 9-10, 9-11):
 *   - Frame 49.46" wide x 38.95" deep at the base.
 *   - Pivot axis 43.95" above the TILES, bottom of the HIVE 30.6".
 *   - Fig 9-9 lays the HIVE flat and dimensions it: 18.84" between the two
 *     CELLS, 12.04" of CELL depth each, 42.91" overall. So a CELL's mouth plane
 *     sits 18.84/2 + 12.04 = 21.46" out along the arm from the pivot.
 *   - Each CELL is a closed tub with ONE open face. That opening is 20" wide,
 *     14" along its slope and 12" deep, and it is a house/pentagon outline:
 *     straight sides up to 7.61", then a gable to the apex at 14" (Fig 9-11).
 *   - The arm sits 30 degrees above horizontal (Fig 9-10) and the opening is
 *     tilted 30 degrees off vertical, so its outward normal points up and out
 *     at 30 degrees above horizontal.
 * Every other face of the CELL is solid (clear polycarbonate walls plus the
 * AprilTag-bearing bottom), so a shot can only score through the mouth and only
 * from the side the mouth faces. Shots at the back or sides bounce off.
 */
export const FRAME_WIDTH = 49.46; // along the pivot axis = field x (parallel to the alliance walls)
export const FRAME_DEPTH = 38.95; // across it = field y (the tip axis)
export const HIVE_PIVOT_HEIGHT = 43.95;
export const HIVE_BOTTOM_HEIGHT = 30.6;

/** Opening outline, inches (Fig 9-11). */
export const CELL_OPEN_W = 20; // across the mouth, along the pivot axis (field x)
export const CELL_OPEN_SLOPE = 14; // bottom lip to apex, measured in the tilted plane
export const CELL_SHOULDER = 7.61; // straight-sided height before the gable starts
export const CELL_DEPTH = 12.04; // how far the tub extends behind the opening (Fig 9-9)

/** Opening-plane angles. The plane is 60 degrees off horizontal; its normal 30. */
export const CELL_TILT_SIN = 0.8660254; // sin(60 deg)
export const CELL_TILT_COS = 0.5; // cos(60 deg)

/**
 * Where the mouth sits, derived from the arm rather than assumed. The mouth
 * plane is ARM_REACH out along a 30-degree arm, offset ARM_RISE perpendicular to
 * it (the arm meets the tub just above its bottom lip, as Fig 9-9 shows). Those
 * two numbers reproduce BOTH lip heights the manual prints (53.5" and 65.6")
 * and put the mouth centre 15.78" off the pivot axis, which is what our own
 * robot aims at (15.5" measured at Meet 2).
 */
export const HIVE_ARM_REACH = HIVE_CELL_OFFSET + CELL_DEPTH; // 21.46"
/**
 * How far the mouth centre sits off the arm, perpendicular to it. This offset
 * is why the two CELLS of a HIVE are MIRROR images of each other rather than
 * one rotated 180 degrees about the pivot: Figure 9-9 lays a HIVE out flat and
 * both CELLS sit on the SAME side of the arm, which only a mirrored pair does.
 * It matters, because a mirror-symmetric body rotates into its own mirror
 * image: one 60-degree rock then puts the second CELL exactly where the first
 * was, facing the other ALLIANCE. Build the pair by rotating one 180 degrees
 * instead and the rock leaves it about 10" low and 6" too far out, which reads
 * as one HIVE hanging upside down. So the offset is SHARED by both CELLS, in
 * one absolute direction, rather than flipped along with them.
 */
export const HIVE_ARM_RISE = 5.62;
const ARM_REACH = HIVE_ARM_REACH;
const ARM_RISE = HIVE_ARM_RISE;
export const CELL_OPEN_OFF =
  ARM_REACH * CELL_TILT_SIN - ARM_RISE * CELL_TILT_COS; // 15.776"
export const CELL_OPEN_Z =
  HIVE_PIVOT_HEIGHT + ARM_REACH * CELL_TILT_COS + ARM_RISE * CELL_TILT_SIN; // 59.55"

/** Opening lips above the TILES, and their offset from the pivot axis. */
export const CELL_LIP_LOW_OFF = CELL_OPEN_OFF + (CELL_OPEN_SLOPE / 2) * CELL_TILT_COS; // 19.28"
export const CELL_LIP_HIGH_OFF = CELL_OPEN_OFF - (CELL_OPEN_SLOPE / 2) * CELL_TILT_COS; // 12.28"
export const CELL_LIP_LOW_Z = CELL_OPEN_Z - (CELL_OPEN_SLOPE / 2) * CELL_TILT_SIN; // 53.5"
export const CELL_LIP_HIGH_Z = CELL_OPEN_Z + (CELL_OPEN_SLOPE / 2) * CELL_TILT_SIN; // 65.6"

/**
 * Which way the up-facing CELL of a HIVE points along the tip axis (field y).
 * Red's CELL starts facing red (+y, toward the red ALLIANCE wall at y = 144) and
 * blue's starts facing blue (-y), so each ALLIANCE can shoot its own HIVE from
 * its own starting TILE. Each TIP swaps it.
 */
export const HIVE_UP_SIDE0 = [1, -1];
export function upSide(hiveIndex: number, flip: number): number {
  return HIVE_UP_SIDE0[hiveIndex] * (flip === 0 ? 1 : -1);
}

/**
 * The full frame of a CELL mouth: where it is and which way it faces. Written
 * axis-agnostically so the geometry does not care which way the HIVE tips:
 * (ax, ay) is the outward horizontal direction along the tip axis and (bx, by)
 * runs across the mouth along the pivot axis.
 */
export interface CellMouth {
  /** Centre of the opening in field space. */
  cx: number;
  cy: number;
  cz: number;
  /** +1 / -1 along the tip axis. */
  side: number;
  /** Outward horizontal unit vector along the tip axis. */
  ax: number;
  ay: number;
  /** Horizontal unit vector across the mouth (the pivot axis). */
  bx: number;
  by: number;
  /** Outward normal, as (horizontal along a, vertical) components. */
  nh: number;
  nz: number;
  /** Up-slope unit vector inside the plane, same components. */
  th: number;
  tz: number;
}

export function cellMouth(hiveIndex: number, flip: number): CellMouth {
  const h = HIVES[hiveIndex];
  const side = upSide(hiveIndex, flip);
  return {
    cx: h.x,
    cy: h.y + side * CELL_OPEN_OFF,
    cz: CELL_OPEN_Z,
    side,
    ax: 0,
    ay: side,
    bx: 1,
    by: 0,
    // normal: 30 degrees above horizontal, pointing outward
    nh: CELL_TILT_SIN,
    nz: CELL_TILT_COS,
    // up the slope: perpendicular to the normal, leaning back over the tub
    th: -CELL_TILT_COS,
    tz: CELL_TILT_SIN,
  };
}

/** How far a point is outward from the mouth centre along the tip axis. */
export function mouthOut(m: CellMouth, x: number, y: number): number {
  return (x - m.cx) * m.ax + (y - m.cy) * m.ay;
}

/** Is the ROBOT on the half of the FIELD this mouth faces? */
export function onMouthSide(m: CellMouth, hive: Circle, x: number, y: number): boolean {
  return (x - hive.x) * m.ax + (y - hive.y) * m.ay > 0;
}

/**
 * Is a point in the mouth plane inside the pentagon opening? `u` is the offset
 * across the mouth and `v` the offset up the slope from the centre, in inches.
 */
export function insideMouth(u: number, v: number): boolean {
  const s = v + CELL_OPEN_SLOPE / 2; // 0 at the bottom lip, 14 at the apex
  if (s < 0 || s > CELL_OPEN_SLOPE) return false;
  const half =
    s <= CELL_SHOULDER
      ? CELL_OPEN_W / 2
      : (CELL_OPEN_W / 2) * ((CELL_OPEN_SLOPE - s) / (CELL_OPEN_SLOPE - CELL_SHOULDER));
  return Math.abs(u) <= half;
}

/**
 * The down-facing CELL: the same tub reflected through the pivot, so its mouth
 * points down and outward on the opposite side. Nothing can be scored in it,
 * but it is solid and a stray lob can hit it.
 */
export function downMouth(hiveIndex: number, flip: number): CellMouth {
  const up = cellMouth(hiveIndex, flip);
  const h = HIVES[hiveIndex];
  return {
    cx: 2 * h.x - up.cx,
    cy: 2 * h.y - up.cy,
    cz: 2 * HIVE_PIVOT_HEIGHT - up.cz,
    side: -up.side,
    ax: -up.ax,
    ay: -up.ay,
    bx: up.bx,
    by: up.by,
    nh: -up.nh,
    nz: -up.nz,
    th: -up.th,
    tz: -up.tz,
  };
}

/**
 * The HIVE rocks between two stable states 60 degrees apart: the arm through
 * both CELLS sits 30 degrees above horizontal on one side or the other (Fig
 * 9-10, confirmed by measuring the pinwheel: the two CELLS are exactly 180
 * degrees apart about the pivot and the arms sit at +/-30.2 degrees). A TIP
 * swings it across, so the up CELL's mouth ends up facing the OTHER half of the
 * FIELD and the ROBOT has to drive over there to keep scoring.
 */
export const HIVE_TIP_SWING = Math.PI / 3;

/** A point or direction in the HIVE's own frame: across, up, along the tip axis. */
export type HiveVec = [number, number, number];

/**
 * The pose of one CELL in its HIVE's frame, relative to the pivot, before the
 * HIVE is rocked. `sgn` picks which end of the arm the CELL hangs off.
 *   o = middle of the bottom lip, where the tub's own frame starts
 *   n = outward normal of the mouth, t = up the slope, x = across the mouth
 * The pair is MIRRORED rather than rotated 180 degrees (see HIVE_ARM_RISE), so
 * only the arm and the normal take the sign; the slope is shared.
 */
export function cellPose(sgn: number): { o: HiveVec; n: HiveVec; t: HiveVec; x: HiveVec } {
  const n: HiveVec = [0, CELL_TILT_COS * sgn, CELL_TILT_SIN * sgn];
  const t: HiveVec = [0, CELL_TILT_SIN, -CELL_TILT_COS];
  const reach = sgn * HIVE_ARM_REACH;
  const off = HIVE_ARM_RISE - CELL_OPEN_SLOPE / 2;
  return {
    o: [0, reach * CELL_TILT_COS + off * t[1], reach * CELL_TILT_SIN + off * t[2]],
    n,
    t,
    x: [sgn, 0, 0],
  };
}

/**
 * How far the HIVE is rocked when its up CELL faces `side` along the tip axis.
 * The CELL built with sgn = +1 is the up one at rest, so the other state is one
 * HIVE_TIP_SWING round the pivot.
 */
export function hiveRock(side: number): number {
  return side === 1 ? 0 : HIVE_TIP_SWING;
}


/**
 * Height of the muzzle above the TILE, inches: where a shot starts. It is not
 * a round number chosen for the sim, it is the tip of our own lip, taken from
 * the measured cowl floor and the 65 degree exit the lip turns the element to.
 */
export const MUZZLE_HEIGHT = muzzleHeight((65 * Math.PI) / 180);

/**
 * A HIVE TIP is a weight-driven overbalance, so what matters is the MASS in the
 * up-facing CELL, not the element count. Foam spheres are near enough uniform
 * density, so mass goes as the cube of the diameter: a 3.6" NECTAR weighs about
 * 2.12x a 2.8" POLLEN. Masses below are in POLLEN-equivalents.
 */
export const PIECE_MASS = { pollen: 1, nectar: (3.6 / 2.8) ** 3 } as const;

/**
 * What it takes to overbalance a CELL. The game elements have real published
 * weights, and the CELL is a damped bi-stable basket on a pivot, so what puts
 * it over is TORQUE, not a count: weight times how far out from the pivot the
 * ball came to rest. A ball that settles against the outer lip has more
 * leverage than one that stops near the hinge, which is why the team's own
 * table has combinations that go over "sometimes" rather than always.
 *
 * Each element contributes weight x arm, where arm runs over
 * 1 +/- ARM_SPREAD depending on where it crossed the mouth, and the CELL goes
 * over at TIP_TORQUE. Those three numbers reproduce every row the team scouted:
 *
 *   reliable:    8P | 7P+1N | 5P+2N | 3P+3N | 2P+4N | 5N
 *   borderline:  6P+1N | 4P+2N | 1P+4N      (placement decides)
 *   never:       7P | 5P+1N | 2P+3N | 4N
 *
 * It also matches what our robot actually did at League Meet 2: 3 POLLEN onto
 * the 3 staged NECTAR for the first tip, then 7 POLLEN and 1 NECTAR for the
 * second. (PIECE_MASS above is the volume ratio and is still used, but for
 * ball-on-ball and robot-on-ball collisions, where size is what matters.)
 */
export const PIECE_WEIGHT = { pollen: 0.055, nectar: 0.091 } as const;
export const TIP_TORQUE = 0.4161;
export const ARM_SPREAD = 0.05;

/**
 * Lever arm of the NECTAR the field crew stages in a CELL before the match.
 * Those have been sitting in the tub long enough to settle into its deepest
 * corner, which is tucked in behind the mouth and close to the pivot, so they
 * press down with noticeably less leverage than a ball that has just been
 * lobbed onto the top of the pile. That is why our first TIP of the match takes
 * 4 POLLEN on top of the 3 staged NECTAR, while a CELL filled from scratch goes
 * over on 3 NECTAR and 3 POLLEN, which is what the team's table says.
 */
export const STAGED_ARM = 0.82;

/**
 * Lever arm for a ball that crossed the mouth `v` inches off its centre line.
 * `v` runs from -7 at the bottom lip, which is the corner furthest out from the
 * pivot, to +7 at the apex, which overhangs the hinge. Out at the lip a ball has
 * the most leverage, so the arm is longest there.
 */
export function landingArm(v: number): number {
  const out = Math.max(-1, Math.min(1, v / (CELL_OPEN_SLOPE / 2)));
  return 1 - ARM_SPREAD * out;
}

/** Torque a CELL is carrying. At or above TIP_TORQUE it goes over. */
export function cellLoad(
  cell: readonly ("pollen" | "nectar")[],
  arms?: readonly number[],
): number {
  let u = 0;
  for (let i = 0; i < cell.length; i++) {
    u += PIECE_WEIGHT[cell[i]] * (arms?.[i] ?? 1);
  }
  return u;
}

/** Mass currently sitting in a CELL, in POLLEN-equivalents. */
export function cellMass(cell: readonly ("pollen" | "nectar")[]): number {
  let m = 0;
  for (const k of cell) m += PIECE_MASS[k];
  return m;
}

/** The up-facing cell of a hive for the current bi-stable state (flip 0/1). */
export function upCell(hive: Circle, flip: number): Circle {
  const i = HIVES.indexOf(hive);
  const side = upSide(i < 0 ? 0 : i, flip);
  return { x: hive.x, y: hive.y + side * CELL_OPEN_OFF, r: hive.r };
}
export function downCell(hive: Circle, flip: number): Circle {
  const i = HIVES.indexOf(hive);
  const side = -upSide(i < 0 ? 0 : i, flip);
  return { x: hive.x, y: hive.y + side * CELL_OPEN_OFF, r: hive.r };
}

/** A-frame legs splay to the frame base corners (49.46" x 38.95"), on the floor. */
export const AFRAME_LEGS: Circle[] = [
  { x: 72 - 24.7, y: 72 - 19.5, r: 2.3 },
  { x: 72 + 24.7, y: 72 - 19.5, r: 2.3 },
  { x: 72 - 24.7, y: 72 + 19.5, r: 2.3 },
  { x: 72 + 24.7, y: 72 + 19.5, r: 2.3 },
];

/**
 * Four FLOWERS attached to the perimeter walls in a pinwheel (one per wall, set
 * in from a corner). Small floor footprint. Each starts staged with 4 POLLEN
 * (Fig 10-2), held in the bottom and extractable by a proboscis.
 */
export const FLOWERS: Circle[] = [
  { x: 48, y: 7, r: 4 }, // top wall
  { x: FIELD - 7, y: 48, r: 4 }, // right wall
  { x: 96, y: FIELD - 7, r: 4 }, // bottom wall
  { x: 7, y: 96, r: 4 }, // left wall
];
export const FLOWER_START_POLLEN = 4;

/**
 * GARDEN: "an approximately 23 in. by 2 in. wide and infinitely tall volume
 * defined by the outside edge of blue or red tape in opposite corners of the
 * FIELD" (Section 9.3, Figure 9-3). It is two runs of 1" tape laid in the
 * corner, flush to the perimeter, one TILE wide. The two GARDENS are in
 * opposite corners: ours bottom-left, next to the red ALLIANCE AREA out past
 * the left-hand wall; blue's top-right (Figure 10-2).
 */
export const GARDEN_DEPTH = 2;
export const GARDEN_LENGTH = 23;
export const RED_GARDEN: Rect = { x: 0, y: FIELD - GARDEN_DEPTH, w: GARDEN_LENGTH, h: GARDEN_DEPTH };
export const BLUE_GARDEN: Rect = {
  x: FIELD - GARDEN_LENGTH,
  y: 0,
  w: GARDEN_LENGTH,
  h: GARDEN_DEPTH,
};
export const GARDENS: Rect[] = [RED_GARDEN, BLUE_GARDEN];
export const GARDEN_START_POLLEN = 4;

/**
 * LOADING ZONE: 23" wide x 11" deep, against a SIDE wall, ONE TILE in from the
 * corner (Fig 9-3), not in the corner itself. Red is on the LEFT wall in the
 * second tile from the top (y 24..47); blue is 180-degree symmetric on the RIGHT
 * wall (y 97..120). Note this is DIAGONALLY OPPOSITE where that alliance starts,
 * which is why both our AUTOs cross the whole FIELD before parking.
 * PARK = being at least partially in your LOADING ZONE.
 */
export const LOADING_ZONE: Rect = { x: 0, y: 24, w: 11, h: 23 };
export const BLUE_LOADING_ZONE: Rect = { x: FIELD - 11, y: 97, w: 11, h: 23 };

/**
 * Where the DRIVE TEAM stands: a 97" x 54" box of ALLIANCE-coloured tape on the
 * floor OUTSIDE the FIELD, against the side wall, with that ALLIANCE's LOADING
 * ZONE at one end of it (manual 9.5, Figures 9-2 and 9-6). Red's is on the
 * left-hand wall and blue's on the right, so each ALLIANCE stands on the same
 * wall as its own LOADING ZONE, NOT at either end of the FIELD.
 */
export const ALLIANCE_AREA_W = 97; // along the wall
export const ALLIANCE_AREA_D = 54; // out from the wall
export const RED_ALLIANCE_AREA: Rect = {
  x: -ALLIANCE_AREA_D,
  y: LOADING_ZONE.y,
  w: ALLIANCE_AREA_D,
  h: ALLIANCE_AREA_W,
};
export const BLUE_ALLIANCE_AREA: Rect = {
  x: FIELD,
  y: BLUE_LOADING_ZONE.y + BLUE_LOADING_ZONE.h - ALLIANCE_AREA_W,
  w: ALLIANCE_AREA_D,
  h: ALLIANCE_AREA_W,
};

/** 5 NECTAR wait in each ALLIANCE AREA; 1 enters per HIVE TIP, all in last 60s. */
export const ALLIANCE_NECTAR = 5;

/** POLLEN pre-loaded in the ROBOT at the start (Fig 10-2 / rule 10.3.4). */
export const ROBOT_PRELOAD_POLLEN = 4;

/**
 * Red starts against its ALLIANCE wall (the BOTTOM, y = 144) and LEAVEs by
 * driving off it (-y). The x is taken straight off our own AUTO drawing: the
 * robot lines up about 9" to the hive side of FIELD centre so it can lob into
 * its own CELL without moving. (The drawing is the blue-side mirror of this,
 * rotated 180 degrees, exactly as the team runs it.)
 */
export const START_X = 62.6;
export const START_Y = 135; // robot center flush against the bottom wall
export const START_HEADING = -Math.PI / 2; // nose pointed downfield (-y)
export const LEAVE_CLEAR = 12; // inches off your own wall that counts as LEAVE

/** Robot footprint, inches (18" sizing cube). */
export const ROBOT_SIZE = 18;
export const ROBOT_RADIUS = ROBOT_SIZE / 2;

/** Piece radii, inches: POLLEN 2.8", NECTAR 3.6". */
export const POLLEN_RADIUS = 1.4;
export const NECTAR_RADIUS = 1.8;
export const PIECE_RADIUS = POLLEN_RADIUS; // back-compat

export interface SpawnPoint {
  x: number;
  y: number;
  kind: "pollen" | "nectar";
}

/**
 * Loose field pieces at the start. Per Fig 10-2 there are NONE: all 40 POLLEN are
 * staged inside the FLOWERS (16), the two GARDENS (8), and pre-loaded in the
 * ROBOTS (16); all NECTAR is staged in the CELLS (6) and ALLIANCE AREAS (10). The
 * open TILES start clear; loose pieces appear only from missed shots and tips.
 */
export const FIELD_PIECES: SpawnPoint[] = [];

/**
 * The GARDEN's 4 POLLEN, laid in a line along the tape from the corner (Fig
 * 10-2). They sit there worth 1 GARDEN point each, but they are loose elements
 * on the floor, so a ROBOT can scoop them up and launch them into a CELL where
 * they are worth 2 each and count toward a TIP. Our own AUTO does exactly that
 * as its second move, which is why they have to be real pieces and not just a
 * starting score.
 */
function gardenLine(g: Rect, fromRight: boolean): SpawnPoint[] {
  // "POLLEN in the GARDEN is placed in a line starting in the corner closest
  // to the ALLIANCE AREA and contacting the audience or rear perimeter wall"
  // (Section 10.3.1), so they touch each other out from that corner rather
  // than being spread along the tape. Red's ALLIANCE AREA is past the
  // left-hand wall and blue's past the right-hand one.
  const step = POLLEN_RADIUS * 2;
  return Array.from({ length: GARDEN_START_POLLEN }, (_, i) => ({
    x: fromRight
      ? g.x + g.w - POLLEN_RADIUS - i * step
      : g.x + POLLEN_RADIUS + i * step,
    y: g.y + g.h / 2,
    kind: "pollen" as const,
  }));
}

export const GARDEN_PIECES: SpawnPoint[] = gardenLine(RED_GARDEN, false);

/**
 * Blue's four. They are no use to us and score nothing for our ALLIANCE, but
 * the manual stages them, so the FIELD a driver practises on should have them
 * sitting there like the real one does.
 */
export const BLUE_GARDEN_PIECES: SpawnPoint[] = gardenLine(BLUE_GARDEN, true);

export function inRect(x: number, y: number, r: Rect): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}
