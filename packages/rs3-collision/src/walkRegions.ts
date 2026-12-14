import { CacheNotFoundError, type GroupStore } from "../../../cache-service/src/store.ts";
import { decompressContainer } from "../../../cache-service/src/container.ts";
import { Index, splitArchive } from "../../rs3-formats/src/archive.ts";
import { decodeLocType, type LocType } from "../../rs3-formats/src/locType.ts";
import { buildRegionCollision, regionGroups } from "./regionCollision.ts";
import { WalkMap } from "./walkMap.ts";

const RETRY_MS = 10_000;

/** Loads the walk map around places as they are needed, downloading missing cache groups on the way. */
export class WalkRegions {
  readonly map = new WalkMap();
  private readonly store: GroupStore;
  private readonly requested = new Map<string, Promise<void>>();
  /** unpacked groups; null for one the cache does not have */
  private readonly groups = new Map<string, Map<number, Uint8Array> | null>();
  private readonly configs = new Map<number, LocType>();
  /** regions that are in the map, or that the cache does not have */
  private readonly done = new Set<string>();
  private last: Promise<unknown> = Promise.resolve();

  constructor(store: GroupStore) { this.store = store; }

  /** Load the region of a tile and the eight around it. Resolves when all are done; failed ones are tried again later. */
  loadAround(x: number, y: number): Promise<void[]> {
    const rx = x >> 6, ry = y >> 6;
    const around = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    return Promise.all(around.map(([dx, dy]) => this.load(rx + dx, ry + dy)));
  }

  /** Whether the region of a tile is in the map, or known not to exist. */
  ready(x: number, y: number) { return this.done.has(`${x >> 6},${y >> 6}`); }

  /** Config of a loc that stands in a loaded region, or one numbered close to it; of others after `loadConfigs`. */
  config(id: number): LocType | undefined {
    const data = this.configs.has(id) ? undefined : this.groups.get(`${Index.Locs}.${id >> 8}`)?.get(id & 255);
    if (data) this.configs.set(id, decodeLocType(data));
    return this.configs.get(id);
  }
  /** Has the configs of locs ready that the map does not have but scripts put there. */
  async loadConfigs(ids: readonly number[]) {
    try { await Promise.all([...new Set(ids.map((id) => id >> 8))].map((group) => this.fetch(Index.Locs, group))); }
    catch (e) { console.error("[collision] configs of locs:", e); }
  }

  private load(rx: number, ry: number): Promise<void> {
    const key = `${rx},${ry}`;
    let p = this.requested.get(key);
    if (!p) {
      // one region after another, so a tick never waits for more than one
      p = this.last.then(() => this.build(rx, ry)).catch((e) => {
        console.error(`[collision] region ${key}:`, e);
        setTimeout(() => this.requested.delete(key), RETRY_MS).unref();
      });
      this.last = p;
      this.requested.set(key, p);
    }
    return p;
  }

  private async build(rx: number, ry: number) {
    const source = { groupFiles: (major: number, group: number) => this.groups.get(`${major}.${group}`) };
    // the map square first: it says which loc groups are needed
    for (let pass = 0; pass < 2; pass++) await Promise.all(regionGroups(source, rx, ry).map(([major, group]) => this.fetch(major, group)));
    const region = buildRegionCollision(source, rx, ry);
    if (region === undefined) throw new Error("groups still missing");
    if (region) this.map.add(region);
    this.done.add(`${rx},${ry}`);
  }

  private async fetch(major: number, group: number) {
    const key = `${major}.${group}`;
    if (this.groups.has(key)) return;
    const ref = (await this.store.refTable(major)).groups.get(group);
    try { this.groups.set(key, ref ? splitArchive(decompressContainer(await this.store.getGroup(major, group)), ref.childIds) : null); }
    catch (e) { if (!(e instanceof CacheNotFoundError)) throw e; this.groups.set(key, null); }
  }
}
