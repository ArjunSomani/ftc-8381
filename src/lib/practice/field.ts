/**
 * BIOBUZZ field geometry, laid out to match the official manual's Figure 10-1
 * (3D field) and Figure 10-2 (top-down SCORING ELEMENT staging), scaled onto a
 * 144" (12 ft) square, 6x6 foam tiles.
 *
 * Real layout the figures show:
 *   - RED alliance on the LEFT wall, BLUE on the RIGHT (we drive the red robot).
 *   - Two HIVES elevated in the CENTER on an A-frame; robots drive UNDER them,
 *     so the hives don't block the floor but the A-frame legs do.
 *   - Four FLOWERS in a pinwheel, each ~2 tiles in from a corner on its wall.
 *   - Red GARDEN in the bottom-left corner, blue GARDEN in the top-right.
 *   - Each alliance has a LOADING ZONE against its own wall (reload + PARK).
 *
 * Exact inch coordinates aren't printed in the manual (they live in the
 * figures), so these are measured off the figures and kept to scale.
 */

export const FIELD = 144; // inches per side (12 ft)
export const TILE = 24; // 2 ft foam tile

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

/** The two central hive CELLS you LAUNCH into. Elevated, so robots drive under. */
export const HIVES: Circle[] = [
  { x: 60, y: 72, r: 8 },
  { x: 84, y: 72, r: 8 },
];

/** Elements launched into a cell TIP the hive once this many have gone in. */
export const TIP_THRESHOLD = 5;

/** A-frame legs on the floor around the hive tower. These DO block the robot. */
export const AFRAME_LEGS: Circle[] = [
  { x: 52, y: 58, r: 2.4 },
  { x: 92, y: 58, r: 2.4 },
  { x: 52, y: 86, r: 2.4 },
  { x: 92, y: 86, r: 2.4 },
];

/** Four FLOWERS in a pinwheel, each about two tiles in from a corner. */
export const FLOWERS: Circle[] = [
  { x: 54, y: 16, r: 9 }, // top wall, toward the left
  { x: 128, y: 54, r: 9 }, // right wall, toward the top
  { x: 90, y: 128, r: 9 }, // bottom wall, toward the right
  { x: 16, y: 104, r: 9 }, // left wall, toward the bottom
];

/** Gardens in opposite corners (red near the red/left alliance). */
export const RED_GARDEN: Rect = { x: 22, y: 118, w: 42, h: 20 };
export const BLUE_GARDEN: Rect = { x: 80, y: 6, w: 42, h: 20 };
export const GARDENS: Rect[] = [RED_GARDEN, BLUE_GARDEN];

/** Red loading zone against the LEFT wall: reload to capacity and PARK here. */
export const LOADING_ZONE: Rect = { x: 6, y: 26, w: 26, h: 40 };
/** Blue loading zone (right wall) drawn for context; a solo run uses red's. */
export const BLUE_LOADING_ZONE: Rect = { x: FIELD - 32, y: 78, w: 26, h: 40 };

/** Red starts against the left wall and LEAVEs by driving off it (+x). */
export const START_WALL_X = 12;
export const START_X = 20;
export const START_Y = 46;

/** Robot footprint, inches (18" sizing cube). */
export const ROBOT_SIZE = 18;
export const ROBOT_RADIUS = ROBOT_SIZE / 2;

/** Game-piece radius, inches (POLLEN ~2.8", NECTAR a bit bigger). */
export const PIECE_RADIUS = 2.4;

export interface SpawnPoint {
  x: number;
  y: number;
  kind: "pollen" | "nectar";
}

/**
 * Field pieces to pick up, staged roughly as the manual does: POLLEN around the
 * flowers and gardens, NECTAR near the alliance areas and the hive cells.
 * (The robot also starts pre-loaded with POLLEN, and the loading zone refills.)
 */
export const FIELD_PIECES: SpawnPoint[] = [
  // around the four flowers
  { x: 46, y: 30, kind: "pollen" },
  { x: 64, y: 28, kind: "pollen" },
  { x: 116, y: 46, kind: "pollen" },
  { x: 118, y: 64, kind: "pollen" },
  { x: 80, y: 116, kind: "pollen" },
  { x: 100, y: 114, kind: "pollen" },
  { x: 30, y: 94, kind: "pollen" },
  { x: 30, y: 112, kind: "pollen" },
  // gardens
  { x: 40, y: 124, kind: "pollen" },
  { x: 96, y: 18, kind: "pollen" },
  // nectar near alliance areas + center
  { x: 40, y: 72, kind: "nectar" },
  { x: 104, y: 72, kind: "nectar" },
  { x: 72, y: 50, kind: "nectar" },
  { x: 72, y: 96, kind: "nectar" },
  { x: 60, y: 90, kind: "pollen" },
  { x: 84, y: 54, kind: "pollen" },
];

export function inRect(x: number, y: number, r: Rect): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}
