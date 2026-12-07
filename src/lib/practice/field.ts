/**
 * BIOBUZZ field geometry, built to the official Competition Manual (Section 9,
 * TU12) rather than eyeballed. Scaled onto the real 144" x 144" field (36
 * interlocking 24" foam tiles). Key manual figures used:
 *   - Fig 9-2  field zones (red alliance LEFT, blue RIGHT)
 *   - Fig 9-3  LOADING ZONE (11" deep x 23") and GARDEN (23" x 2" tape line)
 *   - Fig 9-9/9-10 HIVE structure (two hives 25.5" center-to-center, cells
 *                  18.84" apart, frame 49.46" x 38.95")
 *   - Fig 9-12 FLOWER (small floor footprint; ~2.8" pollen hole, 4" top opening)
 *
 * Still a 2D top-down (the real hives are elevated and tilt in 3D), but the
 * footprints, zones, and proportions now match the manual.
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
 * has two CELLS 18.84" apart along the y axis; the up-facing one is the target
 * (see upCell). r is the cell's floor footprint (opening ~20" x 14").
 */
export const HIVES: Circle[] = [
  { x: 72 - 12.75, y: 72, r: 9 }, // red hive
  { x: 72 + 12.75, y: 72, r: 9 }, // blue hive
];
export const HIVE_CELL_OFFSET = 9.4; // half of 18.84"
export const TIP_THRESHOLD = 5;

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
 * in from a corner). Small floor footprint. Each starts staged with 4 POLLEN.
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
 * the bottom wall; blue top-right along the top wall.
 */
export const RED_GARDEN: Rect = { x: 1, y: FIELD - 3, w: 23, h: 3 };
export const BLUE_GARDEN: Rect = { x: FIELD - 24, y: 0, w: 23, h: 3 };
export const GARDENS: Rect[] = [RED_GARDEN, BLUE_GARDEN];

/**
 * LOADING ZONE: 11" deep x 23", against the alliance wall at a corner. Red is
 * top-left against the LEFT wall; blue is bottom-right against the RIGHT wall.
 * PARK = being at least partially in your loading zone.
 */
export const LOADING_ZONE: Rect = { x: 0, y: 1, w: 11, h: 23 };
export const BLUE_LOADING_ZONE: Rect = { x: FIELD - 11, y: FIELD - 24, w: 11, h: 23 };

/** Red starts against the LEFT wall and LEAVEs by driving off it (+x). */
export const START_WALL_X = 12;
export const START_X = 18;
export const START_Y = 40;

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
 * Loose field pieces to collect at the start. Flowers (16 pollen) and the
 * loading zone (unlimited) are the main supply; these seed the open field plus
 * the gardens, with NECTAR near the alliance walls (manual staging, Fig 10-2).
 */
export const FIELD_PIECES: SpawnPoint[] = [
  { x: 14, y: FIELD - 10, kind: "pollen" }, // red garden
  { x: 22, y: FIELD - 10, kind: "pollen" },
  { x: FIELD - 14, y: 10, kind: "pollen" }, // blue garden
  { x: FIELD - 22, y: 10, kind: "pollen" },
  { x: 40, y: 72, kind: "nectar" }, // near red alliance wall
  { x: FIELD - 40, y: 72, kind: "nectar" }, // near blue alliance wall
  { x: 60, y: 44, kind: "pollen" },
  { x: 84, y: 100, kind: "pollen" },
  { x: 50, y: 100, kind: "pollen" },
  { x: 94, y: 44, kind: "nectar" },
  { x: 36, y: 36, kind: "pollen" },
  { x: FIELD - 36, y: FIELD - 36, kind: "pollen" },
];

export function inRect(x: number, y: number, r: Rect): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}
