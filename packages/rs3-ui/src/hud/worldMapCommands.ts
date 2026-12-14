import { ConfigGroup, Index } from "../../../rs3-formats/src/archive.ts";
import type { Params } from "../../../rs3-formats/src/configParts.ts";
import { decodeMapElement, type MapElement } from "../../../rs3-formats/src/mapElement.ts";
import { decodeWorldMap, displayTile, mapOf, WORLD_MAP_INDEX } from "../../../rs3-formats/src/worldMap.ts";
import { ints, type Commanded, type CommandSet } from "./commandSet.ts";
import type { LoadedCache } from "./loadedCache.ts";
import type { Rect } from "../layout.ts";

export const MAP_VIEW = 1400, MAP_OVERVIEW = 1401;
/** What scripts switch off by type. */
export const MapPart = { Elements: 0, Walls: 1, Scenes: 2 } as const;

type Tile = { x: number; y: number };
/** Percent of zoom: from 2 to 16 pixels for two tiles. */
const LEAST_ZOOM = 25, MOST_ZOOM = 200, SCALE_PER_PERCENT = 0.08;
/** Share of the zoom, and of the way in tiles, done in a cycle. */
const ZOOM_PACE = 0.1, PAN_PACE = 8;
const FLASH_CYCLES = 50, FLASHES = 3;
const SQUARE = 64;

/** Display coordinates are shared by the scripts and the map renderer. Moves as the client's does (mapicons.md section 9). */
export class WorldMap {
  private readonly cache: LoadedCache;
  private maps?: Map<number, ReturnType<typeof decodeWorldMap>>;
  private readonly elements = new Map<number, MapElement | undefined>();
  elementsReady = false;
  /** the tile in the middle, and the one it is moving to */
  center: Tile = { x: 0, y: 0 };
  private goal: Tile = this.center;
  id = -1;
  /** in percent, what it is going to be */
  private percent = 100;
  /** pixels for two tiles, now, before it is rounded */
  private scale = LEAST_ZOOM * SCALE_PER_PERCENT;
  /** it has been opened and not been given a zoom yet: that comes at once */
  private fresh = true;
  private clock = 0;
  private readonly flashing = new Map<number, number>();
  width = 0;
  height = 0;
  iconRevision = 0;
  elementsDisabled = false;
  readonly disabledCategories = new Set<number>();
  readonly disabledTypes = new Set<number>();
  readonly disabledTextSizes = new Set<number>();

  constructor(cache: LoadedCache) { this.cache = cache; }

  configs() {
    return this.maps ??= new Map([...this.cache.groupFiles(WORLD_MAP_INDEX, 0)].map(([id, bytes]) => [id, decodeWorldMap(bytes)]));
  }

  get config() { return this.maps?.get(this.id); }
  get zoom() { return this.percent; }
  set zoom(percent: number) {
    this.percent = Math.max(LEAST_ZOOM, Math.min(MOST_ZOOM, percent));
    if (this.percent * SCALE_PER_PERCENT !== this.scale) this.goal = this.center;
    if (this.fresh) { this.scale = this.percent * SCALE_PER_PERCENT; this.fresh = false; }
  }
  /** Whole pixels for eight tiles. */
  get pixelsPerChunk() { return Math.ceil(this.scale * 4 - 1e-9); }
  get pixelsPerTile() { return this.pixelsPerChunk / 8; }
  get isZooming() { return this.scale !== this.percent * SCALE_PER_PERCENT; }
  /** Not moving and not zooming. */
  get isStill() { return !this.isZooming && this.goal.x === this.center.x && this.goal.y === this.center.y; }

  /** The tiles the pictures of the map are for, in whole squares. */
  get bounds() {
    const areas = this.config?.areas ?? [], least = (side: "x" | "y") => Math.min(...areas.map(({ display }) => display[side])) & -SQUARE;
    const x = least("x"), y = least("y");
    return { x, y, width: (Math.max(...areas.map(({ display }) => display.right)) & -SQUARE) - x + SQUARE, height: (Math.max(...areas.map(({ display }) => display.top)) & -SQUARE) - y + SQUARE };
  }
  private inside({ x, y }: Tile): Tile {
    if (!this.config) return { x, y };
    const { bounds } = this;
    return { x: Math.max(bounds.x, Math.min(bounds.x + bounds.width - 1, Math.floor(x))), y: Math.max(bounds.y, Math.min(bounds.y + bounds.height - 1, Math.floor(y))) };
  }
  /** Go there little by little, or be there. */
  moveTo(tile: Tile) { this.goal = this.inside(tile); }
  jumpTo(tile: Tile) { this.center = this.goal = this.inside(tile); }

  /** Where the small picture is in the overview: all of it, in the middle (mapicons.md section 9). */
  overviewOf({ x, y, width, height }: Rect): Rect {
    const { bounds } = this, ratio = bounds.height / bounds.width, wide = ratio < 1, w = wide ? width : Math.trunc(height / ratio), h = wide ? Math.trunc(width * ratio) : height;
    return { x: x + ((width - w) >> 1), y: y + ((height - h) >> 1), width: w, height: h };
  }
  /** Where the part of the map that is looked at is in the overview. */
  viewIn(overview: Rect): Rect {
    const { bounds, center, pixelsPerTile } = this, width = bounds.width * pixelsPerTile, height = bounds.height * pixelsPerTile;
    const west = Math.trunc(this.width / 2 - (center.x - bounds.x) * pixelsPerTile), north = Math.trunc(this.height / 2 + (center.y - bounds.y + 0.5) * pixelsPerTile) - height;
    return {
      x: Math.trunc(overview.x - (west / width) * overview.width), y: Math.trunc(overview.y - (north / height) * overview.height),
      width: Math.trunc((this.width / width) * overview.width), height: Math.trunc((this.height / height) * overview.height),
    };
  }
  /** To the place at a point of the overview, at once. */
  jumpIn(overview: Rect, x: number, y: number) {
    const { bounds } = this, share = (part: number) => Math.max(0, Math.min(1, part));
    this.jumpTo({ x: bounds.x + bounds.width * share((x - overview.x) / overview.width), y: bounds.y + bounds.height * (1 - share((y - overview.y) / overview.height)) });
  }

  /** Once per client cycle of 20 ms. */
  cycle() {
    if (this.id === -1) return;
    this.clock++;
    const goal = this.percent * SCALE_PER_PERCENT, step = this.scale * ZOOM_PACE;
    this.scale = this.scale < goal ? Math.min(goal, this.scale + step) : Math.max(goal, this.scale - step);
    const nearer = (at: number, to: number) => at + (Math.trunc((to - at) / PAN_PACE) || Math.sign(to - at));
    if (this.goal !== this.center) this.center = { x: nearer(this.center.x, this.goal.x), y: nearer(this.center.y, this.goal.y) };
    for (const [category, since] of this.flashing) if (this.clock - since >= FLASH_CYCLES * FLASHES) this.flashing.delete(category);
  }

  get isFlashing() { return this.flashing.size > 0; }
  flash(category: number) { this.flashing.set(category, this.clock); }
  /** How bright the elements of a category light up now, 0 when they do not. */
  flashOf(category: number | undefined) {
    const since = category === undefined ? undefined : this.flashing.get(category);
    return since === undefined ? 0 : 1 - Math.abs(((this.clock - since) % FLASH_CYCLES) / (FLASH_CYCLES / 2) - 1);
  }
  /** Changes when the map looks different. */
  get look() { return `${this.id},${this.pixelsPerChunk},${this.percent},${this.center.x},${this.center.y},${this.iconRevision},${this.flashing.size ? this.clock : ""}`; }

  /** The elements on the map in the order they are drawn, for scripts that look for one. */
  placed: () => Iterable<Tile & { element: number }> = () => [];
  private listing?: Iterator<Tile & { element: number }>;
  nextPlaced(restart: boolean): Tile & { element: number } | undefined {
    if (restart) this.listing = this.placed()[Symbol.iterator]();
    return this.listing?.next().value;
  }

  async loadElements() {
    await this.cache.load(Index.Configs, ConfigGroup.MapElements);
    this.elementsReady = true;
  }

  element(id: number) {
    if (id < 0) return undefined;
    if (!this.elements.has(id)) {
      const bytes = this.cache.file(Index.Configs, ConfigGroup.MapElements, id);
      this.elements.set(id, bytes && decodeMapElement(bytes));
    }
    return this.elements.get(id);
  }

  point(id: number, tile: number) {
    const config = this.configs().get(id);
    return config && tile !== -1 ? displayTile(config, tile) : undefined;
  }

  select(id: number, tile?: number) {
    const config = this.configs().get(id);
    if (!config) return;
    const center = this.point(id, tile ?? config.origin) ?? this.point(id, config.origin) ?? config.areas[0]?.display;
    if (!center) return;
    if (this.id === -1) this.fresh = true;
    this.id = id;
    this.jumpTo(center);
  }
}

export function worldMapCommands({ from, set }: CommandSet, { hud, config }: Commanded) {
  const map = hud.worldMap;
  from("mec_category", 1, (id) => map.element(id)?.category ?? -1);
  from("mec_param", 2, (id, key) => (map.element(id)?.other[249] as Params | undefined)?.[key] ?? config.paramDefault(key));
  const pair = (name: string, value: () => { x: number; y: number }) => set(name, (vm) => {
    const { x, y } = value(); vm.pushInt(Math.round(x)); vm.pushInt(Math.round(y));
  });
  from("worldmap_getmap", 1, (tile) => (tile === -1 ? -1 : mapOf(map.configs(), (tile >>> 14) & 0x3fff, tile & 0x3fff)));
  from("worldmap_coordinmap", 2, (tile, id) => !!map.point(id, tile));
  from("worldmap_getconfigzoom", 1, (id) => map.configs().get(id)?.zoom ?? -1);
  from("worldmap_getmapname", 1, (id) => map.configs().get(id)?.title ?? "");
  set("worldmap_setmap", (vm) => map.select(vm.popInt()));
  set("worldmap_setmap_coord_override", (vm) => { const [id, tile] = ints(vm, 2); map.select(id, tile); });
  set("worldmap_closemap", () => { map.id = -1; });
  from("worldmap_getcurrentmap", 0, () => map.id);
  from("worldmap_isloaded", 0, () => map.id !== -1);
  set("worldmap_setzoom", (vm) => { map.zoom = vm.popInt(); });
  from("worldmap_getzoom", 0, () => map.zoom);
  set("worldmap_getdisplaycoord", (vm) => {
    const point = map.point(map.id, vm.popInt()); vm.pushInt(point?.x ?? -1); vm.pushInt(point?.y ?? -1);
  });
  pair("worldmap_getdisplayposition", () => map.center);
  pair("worldmap_getsize", () => ({ x: Math.floor(map.width / map.pixelsPerTile), y: Math.floor(map.height / map.pixelsPerTile) }));
  const displayed = (tile: number) => ({ x: (tile >>> 14) & 0x3fff, y: tile & 0x3fff });
  set("worldmap_jumptosourcecoord", (vm) => { map.moveTo(map.point(map.id, vm.popInt()) ?? map.center); });
  set("worldmap_jumptosourcecoord_instant", (vm) => { map.jumpTo(map.point(map.id, vm.popInt()) ?? map.center); });
  set("worldmap_jumptodisplaycoord", (vm) => { map.moveTo(displayed(vm.popInt())); });
  set("worldmap_jumptodisplaycoord_instant", (vm) => { map.jumpTo(displayed(vm.popInt())); });
  set("worldmap_flashelementcategory", (vm) => { map.flash(vm.popInt()); });
  from("mec_text", 1, (id) => (map.element(id)?.other[3] as string | undefined) ?? "");
  for (const [name, restart] of [["start", true], ["next", false]] as const) set(`worldmap_listelement_${name}`, (vm) => {
    const found = map.nextPlaced(restart);
    vm.pushInt(found?.element ?? -1); vm.pushInt(found ? (found.x << 14) | found.y : -1);
  });
  set("worldmap_disableelements", (vm) => {
    const disabled = vm.popInt() !== 0;
    if (map.elementsDisabled !== disabled) { map.elementsDisabled = disabled; map.iconRevision++; }
  });
  from("worldmap_getdisableelements", 0, () => map.elementsDisabled);
  for (const [command, filter] of [["elementcategory", map.disabledCategories], ["type", map.disabledTypes], ["textsize", map.disabledTextSizes]] as const) {
    from(`worldmap_getdisable${command}`, 1, (id) => filter.has(id));
    set(`worldmap_disable${command}`, (vm) => {
      const [id, off] = ints(vm, 2);
      if (filter.has(id) === Boolean(off)) return;
      if (off) filter.add(id); else filter.delete(id);
      map.iconRevision++;
    });
  }
}
