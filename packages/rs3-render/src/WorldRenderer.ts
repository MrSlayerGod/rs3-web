import { TILE_UNITS } from "../../rs3-formats/src/units.ts";

export interface CameraState {
  /** focus point in tile units (fractional), plane 0..3 */
  focusX: number; focusY: number; plane: number;
  /** yaw 0..2047 (0 = north, increasing anticlockwise), pitch 128..383, zoom in tile units */
  yaw: number; pitch: number; zoom: number;
}
/** The camera aims this many tiles above the feet, along its own upright, so the point tilts with it. */
const AIM = 400 / TILE_UNITS;
/** How far behind the focus and how high above its ground the camera stands, in tiles. */
export function cameraStand(pitch: number, zoom: number) {
  const angle = (pitch / 2048) * Math.PI * 2, sin = Math.sin(angle), cos = Math.cos(angle);
  return { behind: cos * zoom - sin * AIM, height: sin * zoom + cos * AIM };
}
export interface TileHit { x: number; y: number; plane: number }

export interface SquareLoadStats {
  square: [number, number];
  fetchMs: number; decodeMs: number; uploadMs: number;
  groups: number; bytes: number;
  /** per cache index: [groups, bytes] fetched for this square */
  byIndex?: Record<string, number[]>;
  triangles: number; drawCalls: number;
  notes: string[];
}
