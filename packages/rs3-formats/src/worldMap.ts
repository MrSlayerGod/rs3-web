import { ByteReader, UnknownFormatError } from "./bytes.ts";

export const WORLD_MAP_INDEX = 23, WORLD_MAP_LOCATIONS = 41, WORLD_MAP_LABELS = 42;

type Bounds = { x: number; y: number; right: number; top: number };
type Area = { plane: number; source: Bounds; display: Bounds };
export type WorldMapConfig = ReturnType<typeof decodeWorldMap>;

export function decodeWorldMap(bytes: Uint8Array) {
  const reader = new ByteReader(bytes);
  const name = reader.cstring(), title = reader.cstring(), origin = reader.u32(), background = reader.u32();
  const listed = reader.u8() === 1, zoom = reader.u8();
  reader.skip(1);
  const bounds = (): Bounds => ({ x: reader.u16(), y: reader.u16(), right: reader.u16(), top: reader.u16() });
  const areas: Area[] = Array.from({ length: reader.u8() }, () => ({ plane: reader.u8(), source: bounds(), display: bounds() }));
  return { name, title, origin, background, /** found by `mapOf` */ listed, zoom, areas };
}

const covers = ({ source }: Area, x: number, y: number) => x >= source.x && x <= source.right && y >= source.y && y <= source.top;

/** The map a place is on, whatever its floor: the first of those listed for that, by number (docs/formats/mapicons.md section 9). */
export function mapOf(maps: Iterable<[id: number, map: WorldMapConfig]>, x: number, y: number) {
  for (const [id, { listed, areas }] of maps) if (listed && areas.some((area) => covers(area, x, y))) return id;
  return -1;
}

/** Where a map shows a tile. An area also has what is above its floor. */
export function displayTile(map: WorldMapConfig, tile: number) {
  const plane = tile >>> 28, x = (tile >>> 14) & 0x3fff, y = tile & 0x3fff;
  const area = map.areas.find((a) => a.plane <= plane && covers(a, x, y));
  return area && { x: x - area.source.x + area.display.x, y: y - area.source.y + area.display.y };
}

export function worldMapPng(bytes: Uint8Array) {
  const reader = new ByteReader(bytes);
  return reader.bytes(reader.u32());
}

/** A tile of two colours (ARGB): `colour` in the shape, `under` beside it. `blend`: their alpha counts, over the tile's own colour. */
export interface MapTileShape { x: number; y: number; under: number; colour: number; blend: boolean; shape: number; rotation: number }

/** What follows the picture: the tiles that are not of one colour. The picture is `width` tiles wide, its first row is the south. */
export function* worldMapShapes(bytes: Uint8Array, width: number): Generator<MapTileShape> {
  const reader = new ByteReader(bytes);
  reader.skip(reader.u32());
  while (reader.remaining) {
    const tile = reader.u32(), under = reader.u32(), colour = reader.u32(), blend = reader.u8() === 1, shape = reader.u8();
    yield { x: tile % width, y: Math.floor(tile / width), under, colour, blend, shape: (shape & 63) - 1, rotation: shape >> 6 };
  }
}

/** x from the west, y from the north, m the last of either, h half the size. */
type Inside = (x: number, y: number, m: number, h: number) => boolean;
/** The client's own masks by shape and rotation, with how they round. */
const SHAPES: Inside[][] = [
  [(x, y) => x <= y, (x, y, m) => x <= m - y, (x, y) => x >= y, (x, y, m) => x >= m - y],
  [(x, y, m) => x <= (m - y) >> 1, (x, y) => x >= 2 * y, (x, y, m) => m - x <= y >> 1, (x, y, m) => m - x >= 2 * (m - y)],
  [(x, y, m) => m - x <= (m - y) >> 1, (x, y, m) => x >= 2 * (m - y), (x, y) => x <= y >> 1, (x, y, m) => m - x >= 2 * y],
  [(x, y, m) => x >= (m - y) >> 1, (x, y) => x <= 2 * y, (x, y, m) => m - x >= y >> 1, (x, y, m) => m - x <= 2 * (m - y)],
  [(x, y, m) => m - x >= (m - y) >> 1, (x, y, m) => x <= 2 * (m - y), (x, y) => x >= y >> 1, (x, y, m) => m - x <= 2 * y],
  [(x, _, __, h) => x <= h, (_, y, __, h) => y <= h, (x, _, __, h) => x >= h, (_, y, __, h) => y >= h],
  [(x, y, _, h) => x <= y - h, (x, y, m, h) => x <= m - y - h, (x, y, m, h) => m - x <= m - y - h, (x, y, m, h) => m - x <= y - h],
  [(x, y, _, h) => x >= y - h, (x, y, m, h) => x >= m - y - h, (x, y, m, h) => m - x >= m - y - h, (x, y, m, h) => m - x >= y - h],
];
/** Whether a small square of a tile, `x` from the west and `y` from the north of `size` each way, is in its shape. */
export const inShape = (shape: number, rotation: number, x: number, y: number, size: number) => SHAPES[shape][rotation](x, y, size - 1, size >> 1);

/** Index 42, file 0 of each map. Locations are packed source coordinates. */
export function decodeWorldMapLabels(bytes: Uint8Array) {
  const reader = new ByteReader(bytes);
  const labels = Array.from({ length: reader.u16() }, () => ({ tile: reader.i32(), element: reader.u16(), flags: reader.u8() }));
  if (reader.remaining) throw new UnknownFormatError("worldmap labels", `${reader.remaining} trailing bytes`);
  return labels;
}

/** Index 41, file 0 of each map. Locs are already in display coordinates. Its floors are for other uses: the picture has their colours. */
export function* worldMapLocations(bytes: Uint8Array) {
  const reader = new ByteReader(bytes);
  for (let count = reader.u8(); count > 0; count--) reader.varU16(); // underlay palette
  for (let count = reader.u8(); count > 0; count--) reader.varU16(); // overlay palette
  while (reader.remaining) {
    const mode = reader.u8();
    if (mode > 1) throw new UnknownFormatError("worldmap area", `unknown block mode ${mode} at ${reader.pos - 1}`);
    const size = mode ? 8 : 64;
    let startX = reader.u8() * 64, startY = reader.u8() * 64;
    if (mode) { startX += reader.u8() * 8; startY += reader.u8() * 8; }
    reader.skip(mode ? 1 : 8);
    for (let x = startX; x < startX + size; x++) for (let y = startY; y < startY + size; y++) {
      const flags = reader.u8();
      if (!(flags & 1)) {
        const palette = flags >>> 2;
        if (palette === 62) continue; // empty tile
        if (palette === 63) reader.varU16(); // explicit floor id
        if (flags & 2) reader.varU16(); // also has an underlay
        continue;
      }
      const layers = ((flags >>> 1) & 3) + 1;
      for (let plane = 0; plane < layers; plane++) {
        reader.varU16(); // underlay
        if (flags & 8) { reader.varU16(); reader.u8(); } // overlay and shape
        if (flags & 16) for (let count = reader.u8(); count > 0; count--) {
          const loc = reader.varU32();
          const placed = reader.u8();
          yield { x, y, loc, type: placed & 63, rotation: placed >> 6 };
        }
      }
    }
  }
}
