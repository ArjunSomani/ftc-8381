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
 * HIVE Structure dimensions, straight from the Competition Manual (Section 9.6):
 *   - Frame 49.46" wide x 38.95" deep at the base.
 *   - Pivot axis 43.95" above the TILES.
 *   - Each CELL opening is ~20" wide x 14" tall x 12" deep.
 * The CELL opening half-extents below are for the up-facing cell's mouth, which
 * lies in a horizontal plane (20" along the hive's x, 14" along y). A shot only
 * scores by dropping through this rectangle; anything that strikes the cell
 * walls or body bounces off (see the engine's projectile step).
 */
export const FRAME_WIDTH = 49.46;
export const FRAME_DEPTH = 38.95;
export const HIVE_PIVOT_HEIGHT = 43.95;
export const CELL_OPEN_HALF_W = 10; // 20" opening width (along x)
export const CELL_OPEN_HALF_L = 7; // 14" opening length (along y, cell-offset axis)
export const CELL_DEPTH = 12; // how deep the cell box is below its opening

/**
 * Height of the up-facing CELL opening above the floor, inches. The cell sits
 * below the 43.95" pivot and well off the floor, so a shot must arc up and drop
 * in through the opening; a launcher firing flat cannot score. Used by the
 * ballistics in the engine and by the 3D render for cell height.
 */
export const HIVE_RIM_HEIGHT = 34;

/** Height of a shooter's muzzle above the floor, inches (where a shot starts). */
export const MUZZLE_HEIGHT = 10;

/**
 * A HIVE TIP is a weight-driven overbalance of the up-facing CELL, not a fixed
 * count, but the up CELL realistically holds ~6 elements before it pivots. Each
 * CELL is staged with 3 NECTAR (Fig 10-2), so the first tip needs only a few
 * launches and later tips (starting from an empty up CELL) need the full count.
 */
export const TIP_THRESHOLD = 6;

/** The up-facing cell of a hive for the current bi-stable state (flip 0/1). */
export function upCell(hive: Circle, flip: number): Circle {
  return { x: hive.x, y: hive.y + (flip === 0 ? -HIVE_CELL_OFFSET : HIVE_CELL_OFFSET), r: hive.r };
}
export function downCell(hive: Circle, flip: number): Circle {
  return { x: hive.x, y: hive.y + (flip === 0 ? HIVE_CELL_OFFSET : -HIVE_CELL_OFFSET), r: hive.r };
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
