import { DIRECTIONS } from "../../rs3-protocol/src/directions.ts";
import type { CollisionLoc, RegionCollision } from "./regionCollision.ts";

/**
 * What blocks a tile. Sides and corners run clockwise from north-west, one bit each; a wall is recorded on
 * both tiles it stands between, so a step only has to look at the tile it enters. Same meaning as the
 * classic client's flags (docs/formats/collision.md).
 */
const NW = 1, N = 2, NE = 4, E = 8, SE = 16, S = 32, SW = 64, W = 128;
const OBJECT = 0x100, DECORATION = 0x40000, FLOOR = 0x200000;
const BLOCKED = OBJECT | DECORATION | FLOOR;

const SIDES = [W, N, E, S], CORNERS = [NW, NE, SE, SW]; // by loc rotation
const OFFSET: Record<number, readonly [number, number]> = { [W]: [-1, 0], [N]: [0, 1], [E]: [1, 0], [S]: [0, -1], [NW]: [-1, 1], [NE]: [1, 1], [SE]: [1, -1], [SW]: [-1, -1] };
const opposite = (side: number) => (side < 16 ? side << 4 : side >> 4);

/** For each direction: the bits that stop a step from entering a tile, i.e. its near side (and corner). */
const ENTER_MASK = DIRECTIONS.map(([dx, dy]) =>
  BLOCKED | (dx < 0 ? E : dx > 0 ? W : 0) | (dy < 0 ? N : dy > 0 ? S : 0)
  | (dx && dy ? (dx < 0 ? (dy < 0 ? NE : SE) : (dy < 0 ? NW : SW)) : 0));

const REGION_TILES = 64 * 64;
/** A region has nine bits each way: the map has fewer, and copies of it lie beyond (rs3-formats/src/archive.ts, MAP_SQUARES). */
const BITS = 9, idOf = (regionX: number, regionY: number) => (regionX << BITS) | regionY, regionId = (x: number, y: number) => idOf(x >> 6, y >> 6);

/** The tile next to this one across side 0 west, 1 north, 2 east, 3 south: the sides a loc rotation counts. */
export const sideOffset = (side: number) => OFFSET[SIDES[side & 3]];

/** Width and height a loc covers on the map, turned as it is placed. */
export const footprint = (l: Pick<CollisionLoc, "rotation" | "sizeX" | "sizeY">): readonly [number, number] => (l.rotation & 1 ? [l.sizeY, l.sizeX] : [l.sizeX, l.sizeY]);

/** A loc with world coordinates. */
export type PlacedLoc = CollisionLoc;

/**
 * Walls, objects and blocked floor of the loaded regions, and the locs they come from. Tiles of other regions
 * cannot be entered. Coordinates are world tiles.
 */
export class WalkMap {
  /** flags per region, [plane * 4096 + x * 64 + y]; a region can have flags from a neighbour's walls before it is loaded */
  private readonly flags = new Map<number, Int32Array>();
  private readonly regions = new Map<number, { blocked: Uint8Array[]; water: Uint8Array; locs: PlacedLoc[] }>();

  has(x: number, y: number) { return this.regions.has(regionId(x, y)); }

  add(region: RegionCollision) {
    const id = idOf(region.regionX, region.regionY);
    if (this.regions.has(id)) return;
    const baseX = region.regionX * 64, baseY = region.regionY * 64;
    this.regions.set(id, { blocked: region.blocked, water: region.water, locs: region.locs.map((l) => ({ ...l, x: baseX + l.x, y: baseY + l.y })) });
    this.flagRegion(id);
  }

  /** The loc standing at a spot. */
  find({ id, x, y, level, type }: Pick<PlacedLoc, "id" | "x" | "y" | "level" | "type">): PlacedLoc | undefined {
    return this.regions.get(regionId(x, y))?.locs.find((l) => l.id === id && l.x === x && l.y === y && l.level === level && l.type === type);
  }

  /** Locs whose south-west tile is within `reach` tiles of one, on a plane. */
  near(x: number, y: number, plane: number, reach: number): PlacedLoc[] {
    const ids = new Set([[-reach, -reach], [-reach, reach], [reach, -reach], [reach, reach]].map(([dx, dy]) => regionId(x + dx, y + dy)));
    return [...ids].flatMap((id) => this.regions.get(id)?.locs.filter((l) => l.plane === plane && Math.abs(l.x - x) <= reach && Math.abs(l.y - y) <= reach) ?? []);
  }

  /** Take locs away (as found here) and put others down, e.g. a door that opens. */
  change(removed: readonly PlacedLoc[], added: readonly PlacedLoc[]) {
    const touched = new Set<number>();
    for (const l of [...removed, ...added]) for (const dx of [-1, l.sizeX + l.sizeY]) for (const dy of [-1, l.sizeX + l.sizeY]) touched.add(regionId(l.x + dx, l.y + dy));
    for (const l of removed) {
      const region = this.regions.get(regionId(l.x, l.y));
      if (region) region.locs = region.locs.filter((o) => o !== l);
    }
    for (const l of added) this.regions.get(regionId(l.x, l.y))?.locs.push(l);
    // locs can share a flag, so clearing one loc's bits could open another's wall: flag the touched regions anew
    for (const id of touched) this.flags.delete(id);
    const again = new Set([...touched].flatMap((id) => [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => id + (dx << BITS) + dy))));
    for (const id of again) this.flagRegion(id);
  }

  /** Whether someone on (x, y) can take one step in a direction (an index into DIRECTIONS). */
  canStep(x: number, y: number, plane: number, direction: number): boolean {
    const [dx, dy] = DIRECTIONS[direction];
    if (!this.open(x + dx, y + dy, plane, ENTER_MASK[direction])) return false;
    if (!dx || !dy) return true;
    // a diagonal step also needs both ways around the corner to be free
    return this.open(x + dx, y, plane, ENTER_MASK[dx < 0 ? 0 : 1]) && this.open(x, y + dy, plane, ENTER_MASK[dy < 0 ? 2 : 3]);
  }

  /** Whether one can swim on a tile of the ground floor: in water, not where one can stand over it, as under a bridge, and not through what stands in it. */
  canSwim(x: number, y: number) { return this.isWater(x, y) && !this.canStand(x, y, 0) && this.open(x, y, 0, OBJECT); }
  /** Whether the ground floor is water on a tile. */
  isWater(x: number, y: number) { return this.regions.get(regionId(x, y))?.water[(x & 63) * 64 + (y & 63)] === 1; }

  /** Whether someone can stand on a tile. */
  canStand(x: number, y: number, plane: number) { return this.open(x, y, plane, BLOCKED); }

  /** Whether a wall runs along a side of a tile (numbered as in sideOffset). */
  hasWall(x: number, y: number, plane: number, side: number) { return !this.open(x, y, plane, SIDES[side & 3]); }

  private open(x: number, y: number, plane: number, mask: number) {
    const id = regionId(x, y);
    return this.regions.has(id) && !((this.flags.get(id)?.[plane * REGION_TILES + (x & 63) * 64 + (y & 63)] ?? 0) & mask);
  }

  private flagRegion(id: number) {
    const region = this.regions.get(id);
    if (!region) return;
    const baseX = (id >> BITS) * 64, baseY = (id & ((1 << BITS) - 1)) * 64;
    region.blocked.forEach((tiles, plane) => tiles.forEach((b, i) => { if (b) this.flag(baseX + (i >> 6), baseY + (i & 63), plane, FLOOR); }));
    for (const l of region.locs) this.flagLoc(l);
  }

  private flagLoc(l: PlacedLoc) {
    if (l.type === 22) { if (l.clippedDecoration) this.flag(l.x, l.y, l.plane, DECORATION); return; }
    if (!l.solid) return;
    const wall = (side: number) => {
      const [dx, dy] = OFFSET[side];
      this.flag(l.x, l.y, l.plane, side);
      this.flag(l.x + dx, l.y + dy, l.plane, opposite(side));
    };
    if (l.type === 0) wall(SIDES[l.rotation]);
    else if (l.type === 1 || l.type === 3) wall(CORNERS[l.rotation]);
    else if (l.type === 2) { wall(SIDES[l.rotation]); wall(SIDES[(l.rotation + 1) & 3]); }
    else if (l.type >= 9 && l.type <= 11) {
      const [w, h] = footprint(l);
      for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < h; dy++) this.flag(l.x + dx, l.y + dy, l.plane, OBJECT);
    }
  }

  private flag(x: number, y: number, plane: number, bits: number) {
    const id = regionId(x, y);
    let f = this.flags.get(id);
    if (!f) this.flags.set(id, f = new Int32Array(4 * REGION_TILES));
    f[plane * REGION_TILES + (x & 63) * 64 + (y & 63)] |= bits;
  }
}
