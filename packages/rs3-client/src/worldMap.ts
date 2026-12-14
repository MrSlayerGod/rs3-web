import type { CacheClient } from "../../rs3-formats/src/client.ts";
import { onWorldMap, shownElement, type MapElement } from "../../rs3-formats/src/mapElement.ts";
import { decodeWorldMapLabels, displayTile, WORLD_MAP_INDEX, WORLD_MAP_LABELS } from "../../rs3-formats/src/worldMap.ts";
import type { GameVars } from "../../rs3-formats/src/morph.ts";
import type { WorldMapIcon, WorldMapPlaces } from "../../rs3-render/src/world/protocol.ts";
import { canvasOf } from "../../rs3-ui/src/canvas.ts";
import type { Hud } from "../../rs3-ui/src/hud/hud.ts";
import type { Painter } from "../../rs3-ui/src/hud/painter.ts";
import type { MenuOption } from "../../rs3-ui/src/hud/pointer.ts";
import { PLAYER } from "../../rs3-ui/src/hud/vars.ts";
import type { Rect } from "../../rs3-ui/src/layout.ts";
import { MapPart, type WorldMap } from "../../rs3-ui/src/hud/worldMapCommands.ts";
import { WorldMapGround } from "./worldMapGround.ts";

export type DrawnMapIcon = { element: number; box: Rect; /** it looks different with the mouse on it */ lights?: boolean };
const OVERVIEW = 2;
/** The scripts' index, whose groups are named by what starts them: 10 is the first option of a map element, for one element, all of a category or any. */
const SCRIPTS = 12, FIRST_OPTION = 10, CATEGORY = 0x10000, ANY = 0x3fffff;
/** Where an element has the first option and what that is done to, as the menu has them ("Open", "Map"). */
const OPTION = 10, OPTION_ON = 17;
/** The overview shows what is looked at in see-through red, and what the key flashes as dots of so many pixels. */
const LOOKED_AT = "rgba(255, 0, 0, 0.5333)", DOT = 4;
/** Fonts for the sizes of names, by the least zoom in percent they are for (graphics defaults, index 28, group 10). */
const FONTS: [zoom: number, sizes: number[]][] = [[100, [32, 38, 40]], [75, [29, 36, 40]], [50, [29, 32, 38]], [38, [29, 31, 34]], [0, [29, 29, 32]]];
/** Names stand closer together here than the font's own box makes them: measured in a picture of the game. */
const LINE = 0.88, ASCENT = 0.88;
/** An icon that stands on its tile and does not have its middle there (op 30). */
const BOTTOM = 2;
/** How far outside the view something can be and still show, in pixels. */
const MARGIN = 300;
const contains = ({ x, y, width, height }: Rect, px: number, py: number) => px >= x && px < x + width && py >= y && py < y + height;
const argb = (colour: number) => `rgba(${(colour >>> 16) & 255}, ${(colour >>> 8) & 255}, ${colour & 255}, ${(colour >>> 24) / 255})`;

/** Paints the world map: its ground (worldMapGround.ts) and over it areas, icons and names, in the order the cache has them. */
export class WorldMapPictures {
  private readonly cache: CacheClient;
  private readonly painter: Painter;
  private readonly hud: Hud;
  private readonly loadPlaces: (id: number) => Promise<WorldMapPlaces>;
  private readonly ready: () => void;
  /** a small picture of the whole map; in the cache the south is its top */
  private small?: { id: number; picture?: ImageBitmap };
  private ground?: { id: number; picture: WorldMapGround };
  private readonly elements = new Map<number, { locations: WorldMapIcon[]; labels: WorldMapIcon[] }>();
  private drawnIcons?: { map: number; view: Rect; icons: DrawnMapIcon[] };
  /** the mouse while it is on the map and not on something over it */
  mouse: { x: number; y: number } | null = null;
  private readonly vars: GameVars;
  /** scripts for the first option of elements, by what they are for */
  private readonly openers = new Map<number, number>();
  /** goes up when there is more of the ground to draw */
  revision = 0;

  constructor(cache: CacheClient, painter: Painter, hud: Hud, loadPlaces: (id: number) => Promise<WorldMapPlaces>, ready: () => void) {
    this.cache = cache; this.painter = painter; this.hud = hud; this.loadPlaces = loadPlaces; this.ready = ready;
    hud.worldMap.placed = () => this.placed(hud.worldMap);
    this.vars = { varp: (id) => hud.vars.get(PLAYER, id), varbit: (id) => hud.vars.getBit(id) };
    cache.refTable(SCRIPTS).then(({ groups }) => {
      for (const { id, nameHash } of groups.values()) if (nameHash !== undefined && (nameHash & 0x3ff) === FIRST_OPTION) this.openers.set(nameHash >>> 10, id);
    }).catch((error: Error) => console.error(`scripts of the world map: ${error.message}`));
  }

  /** `state` changes when the map has to be drawn anew: the arrow over it blinks, and that should not cost a whole map each time. */
  draw(g: CanvasRenderingContext2D, box: Rect, map: WorldMap, overview: boolean, state: string) {
    if (overview) { this.paint(g, box, map, true); return; }
    const scale = g.getTransform().a, width = Math.ceil(box.width * scale), height = Math.ceil(box.height * scale), key = `${state},${box.x},${box.y},${width},${height},${scale}`;
    if (this.whole?.key !== key) {
      const before = this.whole, { canvas, g: own } = before?.canvas.width === width && before.canvas.height === height ? before : canvasOf(width, height);
      own.setTransform(scale, 0, 0, scale, -box.x * scale, -box.y * scale);
      this.paint(own, box, map, false);
      this.whole = { key, canvas, g: own };
    }
    g.drawImage(this.whole!.canvas, box.x, box.y, width / scale, height / scale);
  }
  private whole?: { key: string; canvas: HTMLCanvasElement; g: CanvasRenderingContext2D };

  private paint(g: CanvasRenderingContext2D, box: Rect, map: WorldMap, overview: boolean) {
    if (!overview) this.drawnIcons = undefined;
    const { config } = map;
    if (!config) return;
    const small = this.smallOf(map.id);
    g.save();
    g.beginPath(); g.rect(box.x, box.y, box.width, box.height); g.clip();
    g.fillStyle = overview ? "#000" : `#${(config.background & 0xffffff).toString(16).padStart(6, "0")}`;
    g.fillRect(box.x, box.y, box.width, box.height);
    if (overview) this.drawOverview(g, box, map, small); else this.drawMap(g, box, map, small);
    g.restore();
  }

  /** It is no longer looked at: what it takes most memory for can be made again. */
  close() { this.ground?.picture.forget(); this.whole = undefined; }

  private drawOverview(g: CanvasRenderingContext2D, box: Rect, map: WorldMap, small: ImageBitmap | undefined) {
    const at = map.overviewOf(box), { bounds } = map;
    if (small) g.drawImage(small, at.x, at.y, at.width, at.height);
    if (map.isFlashing) for (const { x, y, element } of this.placed(map)) {
      const flash = map.flashOf(this.elementOf(element, map)?.category);
      if (!flash) continue;
      g.fillStyle = `rgba(255, 255, 0, ${flash / 2})`;
      g.fillRect(at.x + Math.trunc(((x - bounds.x) / bounds.width) * at.width) - DOT / 2, at.y + Math.trunc((1 - (y - bounds.y) / bounds.height) * at.height) - DOT / 2, DOT, DOT);
    }
    if (!map.width) return; // the map itself has not been drawn yet
    const { x, y, width, height } = map.viewIn(at);
    g.fillStyle = LOOKED_AT;
    g.fillRect(x, y, width, height);
    for (const [left, top, w, h] of [[x, y, width, 1], [x, y + height - 1, width, 1], [x, y + 1, 1, height - 2], [x + width - 1, y + 1, 1, height - 2]]) g.fillRect(left, top, w, h); // its edge is over it once more
  }

  private drawMap(g: CanvasRenderingContext2D, box: Rect, map: WorldMap, small: ImageBitmap | undefined) {
    map.width = box.width; map.height = box.height;
    if (this.ground?.id !== map.id) this.load(map);
    const scale = map.pixelsPerTile, left = box.x + Math.trunc(box.width / 2 - map.center.x * scale), bottom = box.y + Math.trunc(box.height / 2 + (map.center.y + 0.5) * scale);
    if (this.ground!.picture.draw(g, left, bottom, box, small)) this.revision++;
    if (map.elementsReady && !map.elementsDisabled && !map.disabledTypes.has(MapPart.Elements)) this.drawElements(g, box, map, left, bottom);
  }

  private drawElements(g: CanvasRenderingContext2D, box: Rect, map: WorldMap, left: number, bottom: number) {
    const icons: DrawnMapIcon[] = [], shown = new Map<number, MapElement | undefined>(), chunk = map.pixelsPerChunk;
    const fonts = FONTS.find(([zoom]) => map.zoom >= zoom)![1];
    for (const { x, y, element: id } of this.placed(map)) {
      const px = left + ((x * chunk) >> 3), py = bottom - ((y * chunk) >> 3);
      if (!shown.has(id)) shown.set(id, this.elementOf(id, map));
      const element = shown.get(id);
      if (!element) continue;
      if (element.polygon) this.drawArea(g, element.polygon, px, py, chunk);
      if (px < box.x - MARGIN || px >= box.x + box.width + MARGIN || py < box.y - MARGIN || py >= box.y + box.height + MARGIN) continue;
      const image = element.sprite === undefined ? undefined : this.painter.pictures.sprite(element.sprite), flash = map.flashOf(element.category);
      if (image) {
        const { width, height } = image, bounds = { x: px - ((width + 1) >> 1), y: py - (element.other[30] === BOTTOM ? height : (height + 1) >> 1), width, height };
        const light = flash ? this.lightOf(element) : undefined;
        if (flash && element.background === undefined) this.drawFlash(g, bounds, flash);
        const lights = element.hoverSprite !== undefined, lit = lights && this.mouse && contains(bounds, this.mouse.x, this.mouse.y) ? this.painter.pictures.sprite(element.hoverSprite!) : undefined;
        g.drawImage(lit ?? image, bounds.x, bounds.y);
        if (light) { g.globalAlpha = flash; g.drawImage(light, px - ((light.width + 1) >> 1), py - ((light.height + 1) >> 1)); g.globalAlpha = 1; }
        icons.push({ element: id, box: bounds, lights });
      }
      const text = element.other[3] as string | undefined, pen = text ? this.painter.fonts.pen(fonts[element.other[6] as number ?? 0]) : undefined;
      if (!text || !pen) continue;
      const lines = text.split(/<br>/i), step = Math.round(pen.lineBox * LINE), height = step * lines.length, [r, gr, b] = element.other[4] as number[] ?? [255, 255, 255];
      const top = image ? py - (image.height >> 1) - height : py - (height >> 1);
      lines.forEach((line, i) => pen.write(g, line, px - (Math.round(pen.widthOf(line)) >> 1), top + i * step + Math.round(pen.ascent * ASCENT), (r << 16) | (gr << 8) | b, true));
    }
    this.drawnIcons = { map: map.id, view: box, icons };
  }

  private lightOf({ background }: MapElement) { return background === undefined ? undefined : this.painter.pictures.sprite(background); }

  private drawFlash(g: CanvasRenderingContext2D, { x, y, width, height }: Rect, strength: number) {
    g.fillStyle = `rgba(255, 255, 0, ${strength / 5})`;
    for (const by of [-1, 1, 3, 5, 7]) g.fillRect(x - by, y - by, width + 2 * by, height + 2 * by);
  }

  private drawArea(g: CanvasRenderingContext2D, { points, fill, edges }: NonNullable<MapElement["polygon"]>, px: number, py: number, chunk: number) {
    if (points.length < 2) return;
    const at = points.map(([x, y]) => [px + ((x * chunk) >> 3) + 0.5, py - ((y * chunk) >> 3) + 0.5] as const);
    g.beginPath();
    for (const [x, y] of at) g.lineTo(x, y);
    g.fillStyle = argb(fill); g.fill();
    g.lineWidth = 1;
    at.forEach(([x, y], i) => {
      const [toX, toY] = at[(i + 1) % at.length];
      g.strokeStyle = argb(edges[i]);
      g.beginPath(); g.moveTo(x, y); g.lineTo(toX, toY); g.stroke();
    });
  }

  /** The icons at a point, the topmost last. */
  private iconsAt(map: WorldMap, x: number, y: number) {
    const drawn = this.drawnIcons;
    return drawn?.map === map.id && contains(drawn.view, x, y) ? drawn.icons.filter(({ box }) => contains(box, x, y)) : [];
  }
  iconAt(map: WorldMap, x: number, y: number) { return this.iconsAt(map, x, y).at(-1); }
  /** The icons that light up under the mouse, as text: the map looks the same as long as this does. */
  get lit() { return this.mouse ? this.iconsAt(this.hud.worldMap, this.mouse.x, this.mouse.y).filter(({ lights }) => lights).map(({ element, box }) => `${element}@${box.x},${box.y}`).join() : ""; }

  /** What the icons at a point can do, also those below one that can do nothing. The game's own scripts do it: a link opens the map on its other side. */
  options(x: number, y: number): MenuOption[] {
    const { hud } = this, map = hud.worldMap;
    return this.iconsAt(map, x, y).reverse().flatMap(({ element }) => {
      const { category = -1, other } = map.element(element)!, script = this.openers.get(element) ?? this.openers.get(CATEGORY + category) ?? this.openers.get(ANY);
      return other[OPTION] && script !== undefined ? [{ verb: other[OPTION] as string, name: other[OPTION_ON] as string ?? "", act: () => hud.run(script, [element]) }] : [];
    });
  }

  private *placed({ id }: WorldMap) {
    const elements = this.elements.get(id);
    if (elements) { yield* elements.locations; yield* elements.labels; }
  }

  /** Loads what a map has, once for all that is not its ground. */
  private load(map: WorldMap) {
    const { id, config } = map, ground = new WorldMapGround(this.cache, map, this.painter.pictures, this.ready);
    this.ground = { id, picture: ground };
    const failed = (error: Error) => console.error(`world map ${id}: ${error.message}`);
    if (!map.elementsReady) map.loadElements().then(this.ready).catch(failed);
    const elements = this.elements.get(id) ?? { locations: [], labels: [] }, known = this.elements.has(id);
    this.elements.set(id, elements);
    this.loadPlaces(id).then((places) => { ground.setPlaces(places); elements.locations = places.icons; this.ready(); }).catch(failed);
    if (known) return;
    this.cache.hasGroup(WORLD_MAP_LABELS, id).then(async (hasLabels) => {
      const bytes = hasLabels && config ? await this.cache.file(WORLD_MAP_LABELS, id, 0) : undefined;
      if (!bytes) return;
      elements.labels = decodeWorldMapLabels(bytes).flatMap(({ tile, element }) => {
        const point = displayTile(config!, tile);
        return point ? [{ ...point, element }] : [];
      });
      this.ready();
    }).catch(failed);
  }

  private smallOf(id: number) {
    if (this.small?.id === id) return this.small.picture;
    this.small?.picture?.close();
    const entry: WorldMapPictures["small"] = this.small = { id };
    this.cache.file(WORLD_MAP_INDEX, OVERVIEW, id).then(async (file) => {
      if (!file) return;
      const picture = await createImageBitmap(new Blob([file.slice()], { type: "image/png" }), { imageOrientation: "flipY" });
      if (this.small !== entry) { picture.close(); return; }
      entry.picture = picture;
      this.ready();
    }).catch((error: Error) => console.error(`world map ${id}: ${error.message}`));
    return undefined;
  }

  /** What an element shows now, unless something hides it. */
  private elementOf(id: number, map: WorldMap): MapElement | undefined {
    const element = shownElement(id, (n) => map.element(n), this.vars, onWorldMap);
    if (!element) return undefined;
    const category = element.category ?? map.element(id)!.category;
    if (category !== undefined && map.disabledCategories.has(category) || element.other[3] && map.disabledTextSizes.has(element.other[6] as number ?? 0)) return undefined;
    return element.category === category ? element : { ...element, category };
  }
}
