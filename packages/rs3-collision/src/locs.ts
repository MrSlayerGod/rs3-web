import path from "node:path";
import { SyncMirror } from "./syncMirror.ts";
import { Index } from "../../rs3-formats/src/archive.ts";
import { menuOptions } from "../../rs3-formats/src/configParts.ts";
import { decodeLocType } from "../../rs3-formats/src/locType.ts";

/**
 * Server-side RS3 loc (object) records (ADR-0005), read synchronously per config group from the local mirror.
 * Fields follow what TSPS's ObjectDefinition reads from an OSRS LocType; clip rules as docs/formats/collision.md.
 */
export interface Rs3LocRecord {
  id: number; name: string; desc: string; actions: (string | null)[];
  sizeX: number; sizeY: number;
  clipType: 0 | 1 | 2;          // 0 walkable (op 17), 1 floor decoration that blocks (op 27), 2 solid
  blocksProjectile: boolean; clipMask: number; isInteractive: 0 | 1;
  /** model lists as a stable string: open/closed door configs share them (pairing, Rs3Doors) */
  models: string;
}

export class Rs3LocTable {
  private mirror: SyncMirror;
  private groups = new Map<number, Map<number, Rs3LocRecord> | null>();
  readonly count: number;

  constructor(cacheRoot = process.env.RS3_CACHE_DIR ?? path.resolve(process.cwd(), ".local/cache")) {
    this.mirror = new SyncMirror(cacheRoot);
    const ref = this.mirror.refTable(Index.Locs);
    if (!ref) throw new Error(`rs3 locs: no reference table for index ${Index.Locs} in ${cacheRoot}`);
    this.count = (Math.max(...ref.groups.keys()) + 1) * 256;
  }

  /** Undefined when the id has no config or its group is not in the mirror yet. */
  get(id: number): Rs3LocRecord | undefined {
    const g = id >> 8;
    let recs = this.groups.get(g);
    if (recs === undefined) {
      const files = this.mirror.groupFiles(Index.Locs, g);
      if (files === undefined) return undefined; // not mirrored yet: try again later
      const map = new Map<number, Rs3LocRecord>();
      recs = files ? map : null;
      if (files) for (const [f, data] of files) {
        const t = decodeLocType(data);
        const actions = menuOptions(t.options);
        const clipType = t.walkable ? 0 : t.blocksMovement ? 1 : 2;
        map.set(g * 256 + f, {
          id: g * 256 + f, name: t.name && t.name !== "null" ? t.name : "null", desc: t.description ?? "",
          actions, sizeX: t.width ?? 1, sizeY: t.length ?? 1, clipType,
          blocksProjectile: clipType !== 0 && !t.letsMissilesPass, clipMask: t.closedSides ?? 0,
          isInteractive: t.interactive ?? actions.some(Boolean) ? 1 : 0,
          models: JSON.stringify(t.models ?? t.modelsAlt ?? []),
        });
      }
      this.groups.set(g, recs);
    }
    return recs?.get(id);
  }
}
