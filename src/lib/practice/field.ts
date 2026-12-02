/**
 * BIOBUZZ field geometry for the practice sim.
 *
 * Coordinates are in inches on a 144" x 144" field (the real FTC field is
 * 12' square), origin at the top-left. This layout is a playable approximation
 * of the described field (2 central HIVES, 4 FLOWERS set in from the walls,
 * GARDEN strips, and a LOADING ZONE), not a CAD-exact replica.
 */

export const FIELD = 144; // inches per side
export const TILE = 24; // a foam tile is 2 ft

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

/** The two central hives you shoot into. */
export const HIVES: Circle[] = [
  { x: FIELD / 2 - 15, y: FIELD / 2, r: 9 },
  { x: FIELD / 2 + 15, y: FIELD / 2, r: 9 },
];

/** Elements launched into a cell tip the hive once this many have gone in. */
export const TIP_THRESHOLD = 5;

/** Four flowers, one off each wall, set two tiles in from a corner. */
export const FLOWERS: Circle[] = [
  { x: 2 * TILE, y: 14, r: 11 }, // top
  { x: FIELD - 14, y: 2 * TILE, r: 11 }, // right
  { x: FIELD - 2 * TILE, y: FIELD - 14, r: 11 }, // bottom
  { x: 14, y: FIELD - 2 * TILE, r: 11 }, // left
];

/** Garden strips along two sides for 1-point placements. */
export const GARDENS: Rect[] = [
  { x: FIELD / 2 - 30, y: 30, w: 60, h: 14 }, // upper
  { x: FIELD / 2 - 30, y: FIELD - 44, w: 60, h: 14 }, // lower
];

/** Loading zone: reload to capacity here, and PARK here at the buzzer. */
export const LOADING_ZONE: Rect = { x: 8, y: FIELD - 44, w: 40, h: 36 };

/** The starting wall the robot LEAVEs from (bottom wall) during auto. */
export const START_WALL_Y = FIELD - 10;

/** Robot footprint, inches (18" sizing cube, a touch of expansion). */
export const ROBOT_SIZE = 18;
export const ROBOT_RADIUS = ROBOT_SIZE / 2;

/** Game-piece radius, inches (POLLEN ~2.8", NECTAR a bit bigger). */
export const PIECE_RADIUS = 2.2;

/** Scatter of field pieces at the start of a run. */
export interface SpawnPoint {
  x: number;
  y: number;
  kind: "pollen" | "nectar";
}

export const FIELD_PIECES: SpawnPoint[] = [
  { x: 36, y: 48, kind: "pollen" },
  { x: 54, y: 30, kind: "pollen" },
  { x: 90, y: 30, kind: "nectar" },
  { x: 108, y: 48, kind: "pollen" },
  { x: 118, y: 72, kind: "pollen" },
  { x: 108, y: 96, kind: "nectar" },
  { x: 90, y: 112, kind: "pollen" },
  { x: 54, y: 112, kind: "pollen" },
  { x: 36, y: 96, kind: "nectar" },
  { x: 26, y: 72, kind: "pollen" },
  { x: 72, y: 50, kind: "pollen" },
  { x: 72, y: 94, kind: "nectar" },
];

export function inRect(x: number, y: number, r: Rect): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}
