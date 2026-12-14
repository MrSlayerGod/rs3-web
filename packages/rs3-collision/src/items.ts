import path from "node:path";
import { SyncMirror } from "./syncMirror.ts";
import { Index } from "../../rs3-formats/src/archive.ts";
import { decodeItemType, type ItemType } from "../../rs3-formats/src/itemType.ts";
import { resolveItemRecords } from "../../rs3-formats/src/itemRecords.ts";
export type { Rs3ItemRecord } from "../../rs3-formats/src/itemRecords.ts";

/** All RS3 items keyed by id, read synchronously from the local mirror at server startup (ADR-0005); throws if item groups are missing. */
export function loadRs3ItemsSync(cacheRoot = process.env.RS3_CACHE_DIR ?? path.resolve(process.cwd(), ".local/cache")) {
  const mirror = new SyncMirror(cacheRoot);
  const ref = mirror.refTable(Index.Objs);
  if (!ref) throw new Error(`rs3 items: no reference table for index ${Index.Objs} in ${cacheRoot}`);
  const types = new Map<number, ItemType>();
  const missing: number[] = [];
  for (const g of ref.groups.keys()) {
    const files = mirror.groupFiles(Index.Objs, g);
    if (!files) { missing.push(g); continue; }
    for (const [f, data] of files) types.set(g * 256 + f, decodeItemType(data));
  }
  if (missing.length) throw new Error(`rs3 items: ${missing.length} item groups missing from the mirror (e.g. ${missing.slice(0, 5).join(", ")})`);
  return resolveItemRecords(types);
}
