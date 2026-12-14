import { ConfigGroup, Index } from "../../rs3-formats/src/archive.ts";
import type { CacheClient } from "../../rs3-formats/src/client.ts";
import { decodeMapElement, iconPercent, onMinimap, shownElement, type MapElement } from "../../rs3-formats/src/mapElement.ts";
import { NO_VARS, shownId, type GameVars } from "../../rs3-formats/src/morph.ts";
import { decodeSpriteFrames } from "../../rs3-formats/src/sprite.ts";
import { pictureOf } from "../../rs3-ui/src/canvas.ts";
import type { Rs3ThreeWorldRenderer } from "../../rs3-render/src/world/Rs3ThreeWorldRenderer.ts";
import type { MapPlacement } from "../../rs3-render/src/world/protocol.ts";
import type { Entities } from "./entities/entities.ts";
import { Npc } from "./entities/npc.ts";
import type { Rect } from "../../rs3-ui/src/layout.ts";

const SQUARE = 64, PIXELS_PER_TILE = 4, MOST_ZOOM = 7, ZOOM_PER_NOTCH = 1 / 5, ZOOM_MS = 200;
/** Pictures are drawn sharper than shown, so they stay clear on fine screens and when turned. */
const PICTURE_PX = SQUARE * PIXELS_PER_TILE * 2;
/** Yourself: a square of so many pixels. */
const OWN_DOT = 4;
/** Named "compass", "mapdots", "mapflag", "hint_mapmarkers" and "hint_mapedge" in the cache. */
const COMPASS_SPRITE = 169, DOT_SPRITE = 300, FLAG_SPRITE = 1222, HINT_SPRITE = 13, HINT_EDGE_SPRITE = 14;
/** Pictures of the dots. */
const ITEM_DOT = 0, NPC_DOT = 1, PLAYER_DOT = 2;
/** What the server can do to the map: the state in which it is all black. */
const BLACK = 2;
/** A hint outside the map is shown at its edge, so many pixels from it. */
const EDGE_PX = 14;
/** Icons are a little larger than their percentage says. */
const ICON_SCALE = 1.1;
const KEEP = 24;

/** Where the player is, in tiles, and which way the camera looks (radians, clockwise from north). */
export interface MapView { x: number; y: number; plane: number; heading: number }
interface Tile { x: number; y: number }
/** How much of the way from the middle to a point the edge of the map is, where hints stop; above 1 the point is on the map. */
export function edgeAt({ width, height }: Rect, right: number, down: number, round: boolean) {
  const x = width / 2 - EDGE_PX, y = height / 2 - EDGE_PX;
  return round ? Math.min(x, y) / Math.hypot(right, down) : Math.min(x / Math.abs(right), y / Math.abs(down));
}
/** Whether a point is in the round map. */
export const isInRound = ({ x, y, width, height }: Rect, px: number, py: number) => Math.hypot((px - x) / width - 0.5, (py - y) / height - 0.5) <= 0.5;

/** The map around the player: the world seen from above, turned with the camera, with the game's map icons. */
export class Minimap {
  private readonly world: Rs3ThreeWorldRenderer;
  private readonly cache: CacheClient;
  private readonly elements = new Map<number, MapElement>();
  private readonly pictures = new Map<string, HTMLCanvasElement>();
  private readonly outdated = new Set<string>();
  private readonly placements = new Map<string, MapPlacement[]>();
  private readonly sprites = new Map<number, HTMLCanvasElement | undefined>();
  private drawing = false;
  /** goes up when there is more to draw */
  revision = 0;

  private needle?: HTMLCanvasElement;
  private dots: HTMLCanvasElement[] = [];
  private hintMarks: HTMLCanvasElement[] = [];
  private hintEdges: HTMLCanvasElement[] = [];
  /** the player's variables, which some icons depend on */
  vars: GameVars = NO_VARS;
  /** who and what is around, for the dots and hints */
  entities: Entities | null = null;
  /** 0 shown, 1 not clickable, 2 black */
  private shown = 0;
  private flagImage?: HTMLCanvasElement;

  constructor(world: Rs3ThreeWorldRenderer, cache: CacheClient) {
    this.world = world; this.cache = cache;
    cache.groupFiles(Index.Configs, ConfigGroup.MapElements).then((files) => { for (const [id, data] of files) this.elements.set(id, decodeMapElement(data)); this.revision++; }).catch((e) => console.error("map elements:", e));
    const frames = async (sprite: number) => { const images = decodeSpriteFrames((await cache.file(Index.Sprites, sprite, 0))!).map(pictureOf); this.revision++; return images; };
    Promise.all([
      frames(COMPASS_SPRITE).then(([image]) => { this.needle = image; }),
      frames(DOT_SPRITE).then((images) => { this.dots = images; }),
      frames(FLAG_SPRITE).then(([image]) => { this.flagImage = image; }),
      frames(HINT_SPRITE).then((images) => { this.hintMarks = images; }),
      frames(HINT_EDGE_SPRITE).then((images) => { this.hintEdges = images; }),
    ]).catch((e) => console.error("minimap sprites:", e));
  }

  /** 1 to 7; it goes there from where it was in a moment */
  private zoomed = { from: 1, to: 1, since: -ZOOM_MS };
  get zoom() { const { from, to, since } = this.zoomed; return from + (to - from) * Math.min(1, (performance.now() - since) / ZOOM_MS); }
  wheel(notches: number) { this.zoomed = { from: this.zoom, to: Math.max(1, Math.min(MOST_ZOOM, this.zoomed.to - notches * ZOOM_PER_NOTCH)), since: performance.now() }; }
  private get pixelsPerTile() { return PIXELS_PER_TILE * this.zoom; }

  get state() { return this.shown; }
  set state(state: number) { this.shown = state; this.revision++; }

  /** What moves on the map, as text: it looks the same as long as this does. */
  get moving() {
    if (!this.entities) return "";
    const { flag } = this.entities.destination;
    return `${flag?.x},${flag?.y};` + [...this.entities.all].map(({ x, y, plane }) => `${x.toFixed(1)},${y.toFixed(1)},${plane}`).join() + this.entities.groundItems.tiles().map(({ x, y }) => `${x},${y}`) + this.entities.hints.map((h) => `${h.x},${h.y},${h.sprite}`);
  }

  /** A door opened: the pictures show locs, so take them again (and show the old ones until then). */
  refresh(sx: number, sy: number) { for (const key of this.pictures.keys()) if (key.startsWith(`${sx},${sy},`)) this.outdated.add(key); this.revision++; }

  draw(g: CanvasRenderingContext2D, box: Rect, view: MapView, round: boolean) {
    g.save();
    g.beginPath();
    if (round) g.ellipse(box.x + box.width / 2, box.y + box.height / 2, box.width / 2, box.height / 2, 0, 0, Math.PI * 2); else g.rect(box.x, box.y, box.width, box.height);
    g.clip();
    g.fillStyle = "#000"; g.fillRect(box.x, box.y, box.width, box.height);
    if (this.shown !== BLACK) this.drawWorld(g, box, view, round);
    g.restore();
  }

  private drawWorld(g: CanvasRenderingContext2D, box: Rect, view: MapView, round: boolean) {
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2, { zoom, pixelsPerTile } = this, reach = Math.hypot(box.width, box.height) / 2 / pixelsPerTile;
    const squares: [number, number][] = [];
    for (let sx = Math.floor((view.x - reach) / SQUARE); sx <= (view.x + reach) / SQUARE; sx++) for (let sy = Math.floor((view.y - reach) / SQUARE); sy <= (view.y + reach) / SQUARE; sy++) squares.push([sx, sy]);
    g.imageSmoothingEnabled = true;
    g.save();
    g.translate(cx, cy); g.rotate(-view.heading);
    const size = SQUARE * pixelsPerTile + 1; // a little over the next square, or black shines through where their soft edges meet
    for (const [sx, sy] of squares) {
      const picture = this.picture(sx, sy, view.plane);
      if (picture) g.drawImage(picture, (sx * SQUARE - view.x) * pixelsPerTile, (view.y - (sy + 1) * SQUARE) * pixelsPerTile, size, size);
    }
    g.restore();
    const cos = Math.cos(view.heading), sin = Math.sin(view.heading);
    const fromMiddle = (x: number, y: number) => {
      const east = (x - view.x) * pixelsPerTile, south = (view.y - y) * pixelsPerTile;
      return { right: east * cos + south * sin, down: south * cos - east * sin };
    };
    /** A picture at the middle of a tile; `ax`, `ay` say which of its pixels goes there. */
    const mark = (image: HTMLCanvasElement | undefined, tileX: number, tileY: number, scale = 1, ax = 0.5, ay = 0.5) => {
      if (!image) return;
      const { right, down } = fromMiddle(tileX + 0.5, tileY + 0.5), width = Math.floor(image.width * scale), height = Math.floor(image.height * scale);
      g.drawImage(image, Math.round(cx + right - width * ax), Math.round(cy + down - height * ay), width, height);
    };
    for (const [sx, sy] of squares) for (const { x, y, plane, element: placed } of this.placementsIn(sx, sy)) if (plane === view.plane) {
      const element = shownElement(typeof placed === "number" ? placed : shownId(placed, this.vars), (id) => this.elements.get(id), this.vars, onMinimap);
      if (element?.sprite !== undefined) mark(this.spriteOf(element.sprite), sx * SQUARE + x, sy * SQUARE + y, (iconPercent(element) / 100) * ICON_SCALE * (zoom + 1) / 2);
    }
    const here = <T extends Tile & { plane: number }>(things: Iterable<T>) => [...things].filter(({ plane }) => plane === view.plane);
    const { entities } = this, dot = 1 + (zoom - 1) / 3;
    if (entities) {
      for (const { x, y } of here(entities.groundItems.tiles())) mark(this.dots[ITEM_DOT], x, y, dot);
      for (const being of here(entities.all)) if (!(being instanceof Npc)) mark(this.dots[PLAYER_DOT], being.x - 0.5, being.y - 0.5, dot); else if (being.type?.drawMapDot) mark(this.dots[NPC_DOT], being.x - 0.5, being.y - 0.5, dot);
      for (const hint of entities.hints) {
        const { right, down } = fromMiddle(hint.x, hint.y), edge = edgeAt(box, right, down, round), image = this.hintEdges[hint.sprite];
        if (edge > 1) { if (hint.plane === view.plane) mark(this.hintMarks[hint.sprite], hint.x - 0.5, hint.y - 0.5); continue; }
        if (!image) continue;
        g.save();
        g.translate(cx + right * edge, cy + down * edge); g.rotate(Math.atan2(right, -down));
        g.drawImage(image, -image.width / 2, -image.height / 2);
        g.restore();
      }
    }
    const flag = entities?.destination.flag;
    if (flag) mark(this.flagImage, flag.x - 0.5, flag.y - 0.5, 1, 0.5, 1);
    const own = OWN_DOT * dot;
    g.fillStyle = "#fff"; g.fillRect(Math.round(cx - own / 2), Math.round(cy - own / 2), own, own);
  }

  drawCompass(g: CanvasRenderingContext2D, { x, y, width, height }: Rect, heading: number) {
    if (!this.needle) return;
    g.save();
    g.translate(x + width / 2, y + height / 2); g.rotate(-heading);
    g.drawImage(this.needle, -this.needle.width / 2, -this.needle.height / 2);
    g.restore();
  }

  /** The tile at a point of the map. */
  tileAt(box: Rect, x: number, y: number, view: MapView) {
    const { pixelsPerTile } = this, right = (x - box.x - box.width / 2) / pixelsPerTile, down = (y - box.y - box.height / 2) / pixelsPerTile, cos = Math.cos(view.heading), sin = Math.sin(view.heading);
    return { x: Math.floor(view.x + right * cos - down * sin), y: Math.floor(view.y - (right * sin + down * cos)) };
  }

  private picture(sx: number, sy: number, plane: number) {
    const key = `${sx},${sy},${plane}`, known = this.pictures.get(key);
    // one at a time: taking one costs the world part of a frame
    if ((!known || this.outdated.has(key)) && !this.drawing && this.world.isWhole(sx, sy)) {
      this.drawing = true;
      this.outdated.delete(key);
      this.world.renderMinimap(sx, sy, PICTURE_PX, plane).then((canvas) => {
        this.pictures.set(key, canvas);
        if (this.pictures.size > KEEP) this.pictures.delete(this.pictures.keys().next().value!);
        this.revision++;
      }).catch((e) => console.error("minimap:", e)).finally(() => { this.drawing = false; });
    }
    return known;
  }

  private placementsIn(sx: number, sy: number): MapPlacement[] {
    const key = `${sx},${sy}`, known = this.placements.get(key);
    if (known) return known;
    this.placements.set(key, []);
    this.world.mapIcons(sx, sy).then(({ placements }) => { this.placements.set(key, placements); this.revision++; }).catch((e) => console.error("map icons:", e));
    return [];
  }
  private spriteOf(id: number) {
    if (!this.sprites.has(id)) {
      this.sprites.set(id, undefined);
      this.cache.file(Index.Sprites, id, 0).then((data) => { if (data) this.sprites.set(id, pictureOf(decodeSpriteFrames(data)[0])); this.revision++; }).catch((e) => console.error("map icons:", e));
    }
    return this.sprites.get(id);
  }
}
