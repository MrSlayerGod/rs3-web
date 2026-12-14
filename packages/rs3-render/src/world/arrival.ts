/** Tiles around the player whose squares have to be there too, and how long those are waited for once the player's own is. */
const NEAR = 28, PATIENCE_MS = 4000;
/** Who is so many tiles from where they were a frame ago did not walk there. */
const JUMP = 8;

/**
 * Whether there is enough of the world to show after a teleport. Where one lands can be at the edge of a square: with that one
 * alone there would be a hole beside the player. Who walks never waits for it: what comes into sight then is far off.
 */
export class Arrival {
  private last: { x: number; y: number } | null = null;
  private waiting = true;
  /** when the player's own square was there */
  private since: number | null = null;

  /** Asked every frame. `isSeen` and `isMissing` are asked about squares by "x,y"; what is missing is not waited for. */
  ask(x: number, y: number, now: number, isSeen: (key: string) => boolean, isMissing: (key: string) => boolean): boolean {
    const { last } = this, key = (x: number, y: number) => `${Math.floor(x / 64)},${Math.floor(y / 64)}`;
    this.last = { x, y };
    if (!last || Math.max(Math.abs(x - last.x), Math.abs(y - last.y)) > JUMP) { this.waiting = true; this.since = null; }
    if (!isSeen(key(x, y))) { this.waiting = true; this.since = null; return false; }
    if (!this.waiting) return true;
    this.since ??= now;
    const around = new Set([-NEAR, 0, NEAR].flatMap((dx) => [-NEAR, 0, NEAR].map((dy) => key(x + dx, y + dy))));
    this.waiting = now - this.since < PATIENCE_MS && [...around].some((square) => !isSeen(square) && !isMissing(square));
    return !this.waiting;
  }
}
