/**
 * BIOBUZZ field geometry, built to the official Competition Manual (Section 9 +
 * 10, TU12) rather than eyeballed. Scaled onto the real 144" x 144" field (36
 * interlocking 24" foam tiles). Key manual figures used:
 *   - Fig 9-2  field zones (red alliance LEFT, blue RIGHT)
 *   - Fig 9-3  LOADING ZONE (23" wide x 11" deep, against the alliance wall one
 *              tile in from the corner) and GARDEN (23" x 2" tape line, corner)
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
 * The two HIVES (red + blue), 25.5" center-to-center, in the field center. Each
 * has two CELLS 18.8" apart along the y axis (manual 9.6.2); the up-facing one
 * is the target (see upCell). r is a rough footprint radius used for rolling-
 * piece deflection; the scoring OPENING is the rectangle defined below, not this
 * circle.
 *
 * HIVES[0] is the RED hive (the player's own, since the sim is the red driver);
 * HIVES[1] is the blue (opponent) hive, shown for realism but not scored.
 */
export const HIVES: Circle[] = [
  { x: 72 - 12.75, y: 72, r: 9 }, // red hive (own)
  { x: 72 + 12.75, y: 72, r: 9 }, // blue hive (opponent)
];
export const OWN_HIVE = 0; // the red driver scores their own hive only
export const HIVE_CELL_OFFSET = 9.4; // half of 18.8" (manual 9.6.2)

/**
 * HIVE Structure dimensions, straight from the Competition Manual (Section 9.6
 * and Figures 9-9, 9-10, 9-11):
 *   - Frame 49.46" wide x 38.95" deep at the base.
 *   - Pivot axis 43.95" above the TILES, bottom of the HIVE 30.6".
 *   - Each CELL is a closed tub with ONE open face. That opening is 20" wide,
 *     14" along its slope and 12" deep, and it is a house/pentagon outline:
 *     straight sides up to 7.61", then a gable to the apex at 14" (Fig 9-11).
 *   - The opening is tilted 30 degrees off vertical (Fig 9-10), so its outward
 *     normal points up and outward at 30 degrees above horizontal. Its bottom
 *     lip sits 53.5" above the TILES and its top lip 65.6".
 * Every other face of the CELL is solid (clear polycarbonate walls plus the
 * AprilTag-bearing bottom), so a shot can only score through the mouth and only
 * from the side the mouth faces. Shots at the back or sides bounce off.
 */
export const FRAME_WIDTH = 49.46;
export const FRAME_DEPTH = 38.95;
export const HIVE_PIVOT_HEIGHT = 43.95;
export const HIVE_BOTTOM_HEIGHT = 30.6;

/** Opening outline, inches (Fig 9-11). */
export const CELL_OPEN_W = 20; // across the hive-to-hive axis
export const CELL_OPEN_SLOPE = 14; // bottom lip to apex, measured in the tilted plane
export const CELL_SHOULDER = 7.61; // straight-sided height before the gable starts
export const CELL_DEPTH = 12; // how far the tub extends behind the opening

/** Opening lips above the TILES, and their horizontal offset from the pivot axis. */
export const CELL_LIP_LOW_Z = 53.5;
export const CELL_LIP_HIGH_Z = 65.6;
export const CELL_LIP_LOW_OFF = 16.54; // 9.55" above the pivot on the 30-degree arm
export const CELL_LIP_HIGH_OFF = 9.54; // 16.54 - 14*cos(30 deg)

/** Opening-plane angles. The plane is 60 degrees off horizontal; its normal 30. */
export const CELL_TILT_SIN = 0.8660254; // sin(60 deg): vertical rise per slope inch
export const CELL_TILT_COS = 0.5; // cos(60 deg): horizontal run per slope inch

/** Centre of the opening: midway between the two lips. */
export const CELL_OPEN_OFF = (CELL_LIP_LOW_OFF + CELL_LIP_HIGH_OFF) / 2; // 13.04"
export const CELL_OPEN_Z = (CELL_LIP_LOW_Z + CELL_LIP_HIGH_Z) / 2; // 59.55"

/**
 * Which way the up-facing CELL of a HIVE points, along the y axis.
 * Fig 10-2 stages the RED hive with its up CELL toward +y and the BLUE hive
 * toward -y (they are tipped opposite ways). Each TIP swaps the sides, so the
 * ROBOT has to cross the FIELD to keep scoring: that is the whole shape of a
 * two-tip AUTO.
 */
export const HIVE_UP_SIDE0 = [1, -1];
export function upSide(hiveIndex: number, flip: number): number {
  return HIVE_UP_SIDE0[hiveIndex] * (flip === 0 ? 1 : -1);
}

/** The full frame of a CELL mouth: where it is and which way it faces. */
export interface CellMouth {
  /** Centre of the opening in field space. */
  cx: number;
  cy: number;
  cz: number;
  /** +1 if the mouth faces +y, -1 if -y. */
  side: number;
  /** Outward unit normal, (y, z) components (x is always 0). */
  ny: number;
  nz: number;
  /** Up-slope unit vector inside the plane, (y, z) components. */
  ty: number;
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
    // normal: 30 degrees above horizontal, pointing outward
    ny: side * CELL_TILT_SIN,
    nz: CELL_TILT_COS,
    // up the slope: perpendicular to the normal, leaning back over the tub
    ty: -side * CELL_TILT_COS,
    tz: CELL_TILT_SIN,
  };
}

/**
 * Is a point in the mouth plane inside the pentagon opening? `u` is the offset
 * across the mouth (field x) and `v` the offset up the slope from the centre,
 * both in inches.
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
    cx: up.cx,
    cy: 2 * h.y - up.cy,
    cz: 2 * HIVE_PIVOT_HEIGHT - up.cz,
    side: -up.side,
    ny: -up.ny,
    nz: -up.nz,
    ty: -up.ty,
    tz: -up.tz,
  };
}

/**
 * The HIVE rocks between two stable states 60 degrees apart: the arm through
 * both CELLS sits 30 degrees above horizontal on one side or the other. A TIP
 * swings it across, so the up CELL's mouth ends up facing the OTHER half of the
 * FIELD and the ROBOT has to drive over there to keep scoring.
 */
export const HIVE_TIP_SWING = Math.PI / 3;

/** Height of a shooter's muzzle above the floor, inches (where a shot starts). */
export const MUZZLE_HEIGHT = 10;

/**
 * A HIVE TIP is a weight-driven overbalance of the up-facing CELL. Each CELL is
 * staged with 3 NECTAR (Fig 10-2) and holds ~6 elements before it pivots, so a
 * tip takes 3 more launches. After a tip the other CELL rotates up, bringing its
 * own 3 staged NECTAR with it, and now faces the opposite side of the FIELD.
 */
export const TIP_THRESHOLD = 6;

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
 * GARDEN is a 23" x 2" tape LINE in a corner (not a zone). Red bottom-left along
 * the bottom wall; blue top-right along the top wall. Each starts with 4 POLLEN
 * laid in a line from the corner (Fig 10-2), already worth GARDEN points.
 */
export const RED_GARDEN: Rect = { x: 1, y: FIELD - 3, w: 23, h: 3 };
export const BLUE_GARDEN: Rect = { x: FIELD - 24, y: 0, w: 23, h: 3 };
export const GARDENS: Rect[] = [RED_GARDEN, BLUE_GARDEN];
export const GARDEN_START_POLLEN = 4;

/**
 * LOADING ZONE: 23" wide x 11" deep, against the alliance wall, ONE TILE in from
 * the corner (Fig 9-3), not in the corner itself. Red is on the LEFT wall in the
 * second tile from the top (y 24..47); blue is 180-degree symmetric on the RIGHT
 * wall (y 97..120). PARK = being at least partially in your LOADING ZONE.
 */
export const LOADING_ZONE: Rect = { x: 0, y: 24, w: 11, h: 23 };
export const BLUE_LOADING_ZONE: Rect = { x: FIELD - 11, y: 97, w: 11, h: 23 };

/** 5 NECTAR wait in each ALLIANCE AREA; 1 enters per HIVE TIP, all in last 60s. */
export const ALLIANCE_NECTAR = 5;

/** POLLEN pre-loaded in the ROBOT at the start (Fig 10-2 / rule 10.3.4). */
export const ROBOT_PRELOAD_POLLEN = 4;

/** Red starts against the LEFT wall and LEAVEs by driving off it (+x). */
export const START_X = 10; // robot center just off the left wall (contacting it)
export const START_Y = 72; // centered on the red alliance wall
export const LEAVE_CLEAR = 12; // inches off the wall that counts as LEAVE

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

export function inRect(x: number, y: number, r: Rect): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}
