import { ConfigGroup, Index, MAP_SQUARES, MapSquareFile, mapSquareGroup } from "../../../rs3-formats/src/archive.ts";
import { decodeLocations } from "../../../rs3-formats/src/locations.ts";
import { decodeMapscene, type Mapscene } from "../../../rs3-formats/src/mapElement.ts";
import { NO_VARS, shownId } from "../../../rs3-formats/src/morph.ts";
import { decodeWorldMap, decodeWorldMapLabels, mapOf, WORLD_MAP_INDEX, WORLD_MAP_LABELS, WORLD_MAP_LOCATIONS, worldMapLocations, type WorldMapConfig } from "../../../rs3-formats/src/worldMap.ts";
import { mapLineOf } from "../locScene.ts";
import type { MapPlacement, WorldMapPlaces } from "./protocol.ts";
import type { Source } from "./source.ts";

/** Loc shapes the full map draws lines for: a side, a corner, a diagonal. */
const WALLS = [0, 2, 9];
const SQUARE = 64;
/** For a loc without one. */
const NO_ELEMENT = 0xffff;

/** What has an icon on the maps, from the cache (docs/formats/mapicons.md). */
export class MapIcons {
  private readonly source: Source;
  private maps?: Promise<Map<number, WorldMapConfig>>;
  /** what each map has besides its locs, by the square of the world it is in */
  private readonly placed = new Map<number, Promise<Map<number, MapPlacement[]>>>();
  constructor(source: Source) { this.source = source; }

  /** A loc as it is for somebody new: what it changes into can have an icon that it does not have itself. */
  private async loc(id: number) {
    const { locs } = this.source, raw = await locs.raw(id), shown = raw?.morph ? shownId(raw.morph, NO_VARS) : id;
    return shown < 0 ? undefined : shown === id ? raw : locs.resolved(id, shown);
  }
  private async mapscene(id: number): Promise<Mapscene> {
    const data = await this.source.client.file(Index.Configs, ConfigGroup.MapScenes, id).catch(() => undefined);
    return data ? decodeMapscene(data) : {};
  }

  private placedOn(map: number) {
    let placed = this.placed.get(map);
    if (!placed) this.placed.set(map, placed = (async () => {
      const { client } = this.source, bySquare = new Map<number, MapPlacement[]>(), data = await client.hasGroup(WORLD_MAP_LABELS, map) ? await client.file(WORLD_MAP_LABELS, map, 0) : undefined;
      for (const { tile, element } of data ? decodeWorldMapLabels(data) : []) {
        const x = (tile >>> 14) & 0x3fff, y = tile & 0x3fff, square = mapSquareGroup(Math.floor(x / SQUARE), Math.floor(y / SQUARE));
        bySquare.set(square, [...bySquare.get(square) ?? [], { x: x % SQUARE, y: y % SQUARE, plane: tile >>> 28, element }]);
      }
      return bySquare;
    })());
    return placed;
  }
  /** The elements the map of a place has there that are no locs, such as the icons of quests. Whether they show is up to the player's variables. */
  private async placements(sx: number, sy: number): Promise<MapPlacement[]> {
    const maps = await (this.maps ??= this.source.client.groupFiles(WORLD_MAP_INDEX, 0).then((files) => new Map([...files].map(([id, data]) => [id, decodeWorldMap(data)])))), square = mapSquareGroup(sx, sy);
    const x = (sx % MAP_SQUARES.x) * SQUARE, y = (sy % MAP_SQUARES.z) * SQUARE, here = [...maps].filter(([, { listed, areas }]) => listed && areas.some(({ source }) => source.x < x + SQUARE && source.right >= x && source.y < y + SQUARE && source.top >= y));
    return (await Promise.all(here.map(async ([id]) => ((await this.placedOn(id)).get(square) ?? []).filter((p) => mapOf(here, x + p.x, y + p.y) === id)))).flat();
  }

  /** The element of a loc; of one that changes with the player's variables, the element at each of their values. */
  private async elementOf(id: number): Promise<MapPlacement["element"] | undefined> {
    const { locs } = this.source, raw = await locs.raw(id);
    if (!raw?.morph) return raw?.mapElement;
    const { ids, otherwise } = raw.morph, states = new Map(await Promise.all([...new Set([...ids, otherwise])].map(async (state) => [state, state < 0 ? undefined : (await (state === id ? raw : locs.resolved(id, state)))?.mapElement] as const)));
    const at = (state: number) => states.get(state < 0 ? otherwise : state) ?? NO_ELEMENT;
    return [...states.values()].some((element) => element !== undefined) ? { ...raw.morph, ids: ids.map(at), otherwise: at(otherwise) } : undefined;
  }

  /** The elements of the minimap in a square: first those of its locs, then the others (docs/formats/mapicons.md section 5). */
  async of(sx: number, sy: number): Promise<MapPlacement[]> {
    const file = await this.source.client.file(Index.MapSquares, mapSquareGroup(sx, sy), MapSquareFile.Locations).catch(() => undefined), found: MapPlacement[] = [];
    for (const { id, x, z, plane } of file ? decodeLocations(file) : []) {
      const element = await this.elementOf(id);
      if (element !== undefined) found.push({ x, y: z, plane, element });
    }
    return [...found, ...await this.placements(sx, sy)];
  }

  /** What the full map shows of its locs. It stores its own placements, including areas shifted away from their world tiles. */
  async ofWorldMap(id: number): Promise<WorldMapPlaces> {
    const { client } = this.source, data = await client.hasGroup(WORLD_MAP_LOCATIONS, id) ? await client.file(WORLD_MAP_LOCATIONS, id, 0) : undefined;
    client.forget(WORLD_MAP_LOCATIONS, id);
    const placements = data ? [...worldMapLocations(data)] : [], types = new Map(await Promise.all([...new Set(placements.map(({ loc }) => loc))].map(async (loc) => [loc, await this.loc(loc)] as const)));
    const scenes = new Map(await Promise.all([...new Set([...types.values()].flatMap((type) => type?.mapscene ?? []))].map(async (scene) => [scene, await this.mapscene(scene)] as const)));
    const icons: WorldMapPlaces["icons"] = [], walls: number[] = [], marks: number[] = [], seen = new Set<string>();
    for (const { x, y, loc, type: shape, rotation } of placements) {
      const type = types.get(loc);
      if (!type) continue;
      const scene = type.mapscene === undefined ? undefined : scenes.get(type.mapscene), line = mapLineOf(type);
      if (scene?.sprite !== undefined) {
        const turned = type.other[97] ? rotation & 1 : 0, sides = [type.width ?? 1, type.length ?? 1];
        marks.push(x, y, scene.sprite, ...(scene.fillsLoc ? [sides[turned], sides[1 - turned]] : [0, 0]));
      } else if (line && WALLS.includes(shape)) walls.push(x, y, shape, rotation, Number(line.opens));
      const key = `${x},${y},${type.mapElement}`;
      if (type.mapElement === undefined || seen.has(key)) continue;
      seen.add(key);
      icons.push({ x, y, element: type.mapElement });
    }
    return { icons, walls: Int32Array.from(walls), marks: Int32Array.from(marks) };
  }
}
