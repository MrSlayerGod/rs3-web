/** In tiles; the middle of a tile is at .5. */
export interface Point { x: number; y: number; plane: number }

/** The player, and which way the camera looks, in radians clockwise from north. */
export interface Listener extends Point { heading: number }

/** Where a sound comes from: at full volume up to `fullRange` tiles away, silent from `range` on. */
export interface Place { point: Point; range: number; fullRange?: number }

/** From here on the direction of a sound is heard fully; closer by it moves towards the middle. */
const FULL_DIRECTION_TILES = 8;

/** 0 to 1. Nothing is heard of another floor. */
export function loudness(listener: Listener, { point: { x, y, plane }, range, fullRange = 0 }: Place): number {
  if (plane !== listener.plane) return 0;
  const distance = Math.hypot(x - listener.x, y - listener.y);
  if (distance <= fullRange) return 1;
  return distance >= range ? 0 : 1 - (distance - fullRange) / (range - fullRange);
}

/** -1 (left) to 1 (right). */
export function panning(listener: Listener, { x, y }: Point): number {
  const dx = x - listener.x, dy = y - listener.y, distance = Math.hypot(dx, dy);
  if (distance === 0) return 0;
  const side = Math.sin(Math.atan2(dx, dy) - listener.heading);
  const width = 0.5 + 0.5 * Math.min(distance / FULL_DIRECTION_TILES, 1);
  const right = 0.5 + (width * Math.asin(Math.max(-1, Math.min(1, side)))) / Math.PI;
  return Math.max(-1, Math.min(1, Math.sqrt(2 * right) - Math.sqrt(2 * (1 - right))));
}
