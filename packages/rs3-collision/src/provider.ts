import path from "node:path";
import { GroupStore } from "../../../cache-service/src/store.ts";
import { SyncMirror } from "./syncMirror.ts";
import { buildRegionCollision, regionGroups, type RegionCollision } from "./regionCollision.ts";

/**
 * Host-facing RS3 collision provider (loaded by the TSPS server when RS3_COLLISION_MODULE is set).
 * `region()` is synchronous: it answers from the local mirror. When groups are missing it returns
 * undefined, prefetches them from OpenRS2 through GroupStore in the background and calls
 * `onRegionReady(regionId)` so the host can reload that region.
 */
export class Rs3CollisionProvider {
  private mirror: SyncMirror;
  private store: GroupStore;
  private fetching = new Set<number>();
  private cache = new Map<number, RegionCollision | null>();
  onRegionReady: (regionId: number) => void = () => {};
  readonly log: string[] = [];

  constructor(cacheRoot: string, opts: { offline?: boolean } = {}) {
    this.mirror = new SyncMirror(cacheRoot);
    this.store = new GroupStore(cacheRoot, { offline: opts.offline ?? false });
  }

  static fromEnv() {
    const root = process.env.RS3_CACHE_DIR ?? path.resolve(process.cwd(), ".local/cache");
    return new Rs3CollisionProvider(root, { offline: process.env.RS3_CACHE_OFFLINE === "1" });
  }

  /** TSPS region id = (regionX << 8) | regionY. Null = RS3 has no such square; undefined = not ready yet. */
  region(regionId: number): RegionCollision | null | undefined {
    if (this.cache.has(regionId)) return this.cache.get(regionId)!;
    const rx = regionId >> 8, ry = regionId & 0xff;
    const r = buildRegionCollision(this.mirror, rx, ry);
    if (r !== undefined) { this.cache.set(regionId, r); return r; }
    this.prefetch(regionId);
    return undefined;
  }

  /**
   * TSPS region ids of every RS3 map square in the pinned cache (index 5 group = y * 128 + x), so the host can create
   * regions that have no OSRS map file. Empty if the index 5 reference table is not mirrored yet (it is then fetched).
   */
  regionIds(): number[] {
    const ref = this.mirror.refTable(5);
    if (!ref) { this.store.getGroup(255, 5).catch(() => undefined); return []; }
    return [...ref.groups.keys()].map((g) => ((g & 127) << 8) | (g >> 7));
  }

  private prefetch(regionId: number) {
    if (this.fetching.has(regionId)) return;
    this.fetching.add(regionId);
    const rx = regionId >> 8, ry = regionId & 0xff;
    (async () => {
      for (const [major, group] of regionGroups(null, rx, ry)) await this.store.getGroup(major, group).catch(() => undefined);
      for (const [major, group] of regionGroups(this.mirror, rx, ry)) await this.store.getGroup(major, group).catch(() => undefined);
      this.log.push(`prefetched region ${rx},${ry}`);
      this.fetching.delete(regionId);
      if (buildRegionCollision(this.mirror, rx, ry) !== undefined) this.onRegionReady(regionId);
    })().catch((e) => { this.fetching.delete(regionId); this.log.push(`prefetch ${rx},${ry} failed: ${e}`); });
  }
}

export { buildRegionCollision, type RegionCollision, type CollisionLoc } from "./regionCollision.ts";
export { Rs3LookData } from "./look.ts";
export { loadRs3ItemsSync, type Rs3ItemRecord } from "./items.ts";
export { legacyItemMap } from "../../rs3-formats/src/itemRecords.ts";
export { Rs3LocTable, type Rs3LocRecord } from "./locs.ts";
export { itemStats, RS3_SKILLS, type Rs3ItemStats } from "../../rs3-formats/src/itemStats.ts";
