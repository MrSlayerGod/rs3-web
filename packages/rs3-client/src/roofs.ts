import type { RegionCollision } from "../../rs3-collision/src/regionCollision.ts";

type Place = { x: number; y: number };
/** So far around the player roofs are opened, in tiles. */
const REACH = 64;
const AROUND = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => [dx, dy]));

/**
 * Finds the roofs that are in the way, as the live game does with its setting "Remove roofs: selectively": those over the player and over the
 * ground between the camera and the player. The whole building is opened, which is all the roofed ground that hangs together.
 */
export class Roofs {
  private readonly regions = new Map<string, Uint8Array[] | null>();
  private readonly load: (rx: number, ry: number) => Promise<RegionCollision | null>;
  private known = "";
  private tiles: Place[] = [];
  constructor(load: (rx: number, ry: number) => Promise<RegionCollision | null>) { this.load = load; }

  /** The tiles to show without what is above the player's floor; the same list as long as nothing changes. */
  open(player: Place & { plane: number }, camera: Place): Place[] {
    const [px, py, cx, cy] = [player.x, player.y, camera.x, camera.y].map(Math.floor), { plane } = player;
    const loaded = [...this.regions.values()].filter(Boolean).length, now = [px, py, plane, cx, cy, loaded].join();
    if (now === this.known) return this.tiles;
    this.known = now;
    const found = new Map<string, Place>(), from: Place[] = [];
    const add = (x: number, y: number) => {
      const key = `${x},${y}`;
      if (found.has(key) || Math.max(Math.abs(x - px), Math.abs(y - py)) > REACH || !this.over(x, y, plane)) return;
      found.set(key, { x, y });
      from.push({ x, y });
    };
    add(px, py);
    for (const { x, y } of line({ x: cx, y: cy }, { x: px, y: py })) for (const [dx, dy] of AROUND) add(x + dx, y + dy);
    for (let t; (t = from.pop());) { add(t.x + 1, t.y); add(t.x - 1, t.y); add(t.x, t.y + 1); add(t.x, t.y - 1); }
    const wide = new Map<string, Place>(); // a tile more all around, for the eaves
    for (const { x, y } of found.values()) for (const [dx, dy] of AROUND) wide.set(`${x + dx},${y + dy}`, { x: x + dx, y: y + dy });
    return (this.tiles = [...wide.values()]);
  }

  private over(x: number, y: number, plane: number): boolean {
    const rx = x >> 6, ry = y >> 6, key = `${rx},${ry}`;
    if (!this.regions.has(key)) {
      this.regions.set(key, null);
      this.load(rx, ry).then((r) => { if (r) this.regions.set(key, r.roofed); });
    }
    return this.regions.get(key)?.[plane][(x & 63) * 64 + (y & 63)] === 1;
  }
}

/** The tiles a line goes over. */
function* line(from: Place, to: Place): Generator<Place> {
  const dx = Math.abs(to.x - from.x), dy = -Math.abs(to.y - from.y), sx = Math.sign(to.x - from.x), sy = Math.sign(to.y - from.y);
  let { x, y } = from, error = dx + dy;
  for (;;) {
    yield { x, y };
    if (x === to.x && y === to.y) return;
    const twice = 2 * error;
    if (twice >= dy) { error += dy; x += sx; }
    if (twice <= dx) { error += dx; y += sy; }
  }
}
