import type { CacheClient } from "../../rs3-formats/src/client.ts";
import { inShape, WORLD_MAP_INDEX, worldMapPng, worldMapShapes, type MapTileShape } from "../../rs3-formats/src/worldMap.ts";
import type { WorldMapPlaces } from "../../rs3-render/src/world/protocol.ts";
import { scaledByCard } from "./cardScaling.ts";
import { canvasOf } from "../../rs3-ui/src/canvas.ts";
import type { Pictures } from "../../rs3-ui/src/hud/pictures.ts";
import { MapPart, type WorldMap } from "../../rs3-ui/src/hud/worldMapCommands.ts";

const SQUARE = 64, TILES = 4;
const WALL_COLOUR = "#ccc", DOOR_COLOUR = "#c00";
/** Numbers for each wall and mark (WorldMapPlaces). */
const NUMBERS = 5;
/** How far a mark may reach out of its square, in tiles. */
const REACH = 8;
/** Pixels of square pictures that are kept, and the time in a frame for new ones. */
const KEPT_PIXELS = 48_000_000, BAKE_MS = 8;

type Square = { shapes: MapTileShape[]; walls: number[]; marks: number[] };
/** `missing`: marks whose sprites had not loaded; `look`: for which size and settings it is. */
type Baked = { canvas: HTMLCanvasElement; look: string; missing: number[] };
const numberOf = (x: number, y: number) => (Math.floor(x / SQUARE) << 12) | Math.floor(y / SQUARE);

/**
 * The ground of a world map with its walls, doors, trees and rocks (docs/formats/mapicons.md section 9), drawn for each size a tile can
 * have: a square of 64 tiles is a picture, made when it is first seen.
 */
export class WorldMapGround {
  private readonly map: WorldMap;
  private readonly pictures: Pictures;
  /** where the picture of the tiles starts */
  private readonly origin: { x: number; y: number };
  private tiles?: { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D };
  private readonly squares = new Map<number, Square>();
  private places?: WorldMapPlaces;
  /** the last picture of each square */
  private readonly baked = new Map<number, Baked>();
  private pixels = 0;
  /** goes up when the locs come */
  private version = 0;
  private readonly scaledSprites = new Map<string, HTMLCanvasElement>();

  constructor(cache: CacheClient, map: WorldMap, pictures: Pictures, ready: () => void) {
    this.map = map; this.pictures = pictures;
    const { x, y } = map.bounds, { id } = map;
    this.origin = { x, y };
    cache.file(WORLD_MAP_INDEX, TILES, id).then(async (file) => {
      if (!file) return;
      const image = await createImageBitmap(new Blob([worldMapPng(file).slice()], { type: "image/png" })), tiles = canvasOf(image.width, image.height, true);
      tiles.g.drawImage(image, 0, 0);
      image.close();
      for (const shape of worldMapShapes(file, tiles.canvas.width)) this.square(x + shape.x, y + shape.y).shapes.push(shape);
      this.tiles = tiles;
      ready();
    }).catch((error: Error) => console.error(`world map ${id}: ${error.message}`));
  }

  private square(x: number, y: number) {
    const key = numberOf(x, y);
    let square = this.squares.get(key);
    if (!square) this.squares.set(key, square = { shapes: [], walls: [], marks: [] });
    return square;
  }

  /** The locs came; what was drawn without them is drawn again. */
  setPlaces(places: WorldMapPlaces) {
    this.places = places;
    for (const kind of ["walls", "marks"] as const) for (let i = 0; i < places[kind].length; i += NUMBERS) this.square(places[kind][i], places[kind][i + 1])[kind].push(i);
    this.version++;
  }
  forget() { this.baked.clear(); this.scaledSprites.clear(); this.pixels = 0; }

  /** Draws the map with its tile (0, 0) at a point of the screen. True when there is more to draw another time. */
  draw(g: CanvasRenderingContext2D, left: number, bottom: number, view: { x: number; y: number; width: number; height: number }, small: CanvasImageSource | undefined) {
    const { map, origin, tiles } = this, chunk = map.pixelsPerChunk, size = chunk * 8, { bounds } = map;
    const square = (at: number) => Math.floor(at / size), until = performance.now() + BAKE_MS;
    g.imageSmoothingEnabled = true;
    if (small) g.drawImage(small, left + (bounds.x / SQUARE) * size, bottom - ((bounds.y + bounds.height) / SQUARE) * size, (bounds.width / SQUARE) * size, (bounds.height / SQUARE) * size);
    if (!tiles) return false;
    const look = `${chunk},${this.version},${map.disabledTypes.has(MapPart.Walls)},${map.disabledTypes.has(MapPart.Scenes)}`;
    let more = false;
    for (let sx = Math.max(origin.x / SQUARE, square(view.x - left)); sx <= Math.min(origin.x / SQUARE + tiles.canvas.width / SQUARE - 1, square(view.x + view.width - left)); sx++)
      for (let sy = Math.max(origin.y / SQUARE, square(bottom - view.y - view.height)); sy <= Math.min(origin.y / SQUARE + tiles.canvas.height / SQUARE - 1, square(bottom - view.y)); sy++) {
        const key = numberOf(sx * SQUARE, sy * SQUARE);
        let picture = this.baked.get(key);
        // what there is stretches along while the map zooms, and until there is time for a new one
        const isRight = picture?.look === look && !picture.missing.some((sprite) => this.pictures.sprite(sprite));
        if (!isRight && (!picture || !map.isZooming) && performance.now() < until) picture = this.bake(sx, sy, chunk, look); else more ||= !isRight;
        if (!picture) continue;
        this.baked.delete(key); this.baked.set(key, picture); // last in line to be forgotten
        g.drawImage(picture.canvas, left + sx * size, bottom - (sy + 1) * size, size, size);
      }
    return more;
  }

  private bake(sx: number, sy: number, chunk: number, look: string): Baked {
    const { map, places } = this, size = chunk * 8, { canvas, g } = canvasOf(size, size), key = numberOf(sx * SQUARE, sy * SQUARE);
    this.paintTiles(g, sx, sy, size);
    const missing: number[] = [], marks: Int32Array[] = [];
    if (places) {
      if (!map.disabledTypes.has(MapPart.Walls)) for (const i of this.squares.get(numberOf(sx * SQUARE, sy * SQUARE))?.walls ?? []) this.paintWall(g, places.walls.subarray(i, i + NUMBERS), sx, sy, chunk);
      if (!map.disabledTypes.has(MapPart.Scenes)) for (let x = sx - 1; x <= sx + 1; x++) for (let y = sy - 1; y <= sy + 1; y++) for (const i of this.squares.get(numberOf(x * SQUARE, y * SQUARE))?.marks ?? []) {
        marks.push(places.marks.subarray(i, i + NUMBERS));
      }
      for (const mark of marks.sort((a, b) => a[1] - b[1] || a[0] - b[0])) if (!this.paintMark(g, mark, sx, sy, chunk)) missing.push(mark[2]);
    }
    const before = this.baked.get(key), made = { canvas, look, missing: [...new Set(missing)] };
    this.pixels += size * size - (before ? before.canvas.width * before.canvas.height : 0);
    this.baked.delete(key); this.baked.set(key, made);
    for (const [old, { canvas: { width, height } }] of this.baked) {
      if (this.pixels <= KEPT_PIXELS || old === key) break;
      this.baked.delete(old); this.pixels -= width * height;
    }
    return made;
  }

  /** The client makes the tiles 8, 4, 2 or 1 pixels large and then scales them. */
  private paintTiles(g: CanvasRenderingContext2D, sx: number, sy: number, size: number) {
    const scale = size / SQUARE, detail = scale > 4 ? 8 : scale > 3 ? 4 : scale > 2 ? 2 : 1, width = SQUARE * detail;
    const west = sx * SQUARE - this.origin.x, south = sy * SQUARE - this.origin.y;
    const plain = this.tiles!.g.getImageData(west, south, SQUARE, SQUARE), from = new Uint32Array(plain.data.buffer); // its first row is the south
    const large = new ImageData(width, width), to = new Uint32Array(large.data.buffer);
    for (let y = 0; y < width; y++) {
      const row = (SQUARE - 1 - Math.floor(y / detail)) * SQUARE;
      for (let x = 0; x < width; x++) to[y * width + x] = from[row + Math.floor(x / detail)] | 0xff000000;
    }
    for (const { x, y, under, colour, blend, shape, rotation } of this.squares.get(numberOf(sx * SQUARE, sy * SQUARE))?.shapes ?? []) {
      const left = (x - west) * detail, top = (SQUARE - 1 - (y - south)) * detail;
      for (let i = 0; i < detail; i++) for (let j = 0; j < detail; j++) {
        const argb = inShape(shape, rotation, i, j, detail) ? colour : under, share = blend ? (argb >>> 24) / 255 : 1, at = ((top + j) * width + left + i) * 4;
        for (let c = 0; c < 3; c++) large.data[at + c] = ((argb >> (16 - c * 8)) & 255) * share + large.data[at + c] * (1 - share);
      }
    }
    if (width === size) { g.putImageData(large, 0, 0); return; }
    const { canvas, g: drawn } = canvasOf(width, width);
    drawn.putImageData(large, 0, 0);
    g.imageSmoothingEnabled = true;
    g.drawImage(canvas, 0, 0, size, size);
  }

  private paintWall(g: CanvasRenderingContext2D, [x, y, shape, rotation, opens]: Int32Array, sx: number, sy: number, chunk: number) {
    const size = chunk * 8, at = (tile: number) => (tile * chunk) >> 3;
    const west = at(x - sx * SQUARE), east = at(x - sx * SQUARE + 1), north = size - at(y - sy * SQUARE + 1), south = size - at(y - sy * SQUARE);
    g.fillStyle = opens ? DOOR_COLOUR : WALL_COLOUR;
    if (shape === 9) {
      const steps = Math.max(1, east - west);
      for (let i = 0; i <= steps; i++) g.fillRect(west + i, rotation & 1 ? north + i : south - i, 1, 1);
      return;
    }
    for (const side of shape === 2 ? [rotation, (rotation + 1) & 3] : [rotation]) {
      if (side & 1) g.fillRect(west, side === 1 ? north : south, east - west + 1, 1);
      else g.fillRect(side === 0 ? west : east, north, 1, south - north + 1);
    }
  }

  /** False when its sprite has still to load. */
  private paintMark(g: CanvasRenderingContext2D, [x, y, sprite, width, height]: Int32Array, sx: number, sy: number, chunk: number) {
    const size = chunk * 8, column = x - sx * SQUARE, row = y - sy * SQUARE;
    if (column < -REACH || column >= SQUARE + REACH || row < -REACH || row >= SQUARE + REACH) return true;
    const image = this.pictures.sprite(sprite);
    if (!image) return false;
    const w = width ? (chunk * width) >> 3 : Math.max(3, Math.floor(((image.width * chunk) >> 3) / 4)), h = width ? (chunk * height) >> 3 : Math.max(3, Math.floor(((image.height * chunk) >> 3) / 4));
    g.drawImage(this.scaled(sprite, image, w, h), ((column * chunk) >> 3) - 1, size - (h >> 1) - (((chunk * (row + 1)) >> 3) + (width ? Math.floor(h * 0.35) : 0)) + 2);
    return true;
  }

  private scaled(sprite: number, image: HTMLCanvasElement, width: number, height: number) {
    const key = `${sprite},${width},${height}`, before = this.scaledSprites.get(key);
    if (before) return before;
    const { canvas, g } = canvasOf(width + 1, height + 1);
    g.putImageData(new ImageData(scaledByCard(image.getContext("2d")!.getImageData(0, 0, image.width, image.height), width, height), width + 1), 0, 0);
    this.scaledSprites.set(key, canvas);
    return canvas;
  }
}
