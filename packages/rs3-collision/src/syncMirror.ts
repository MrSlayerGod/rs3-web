import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { decompressContainer } from "../../../cache-service/src/container.ts";
import { checkContainer, type Checksums } from "../../../cache-service/src/integrity.ts";
import { JagexCache } from "../../../cache-service/src/jagexCache.ts";
import { GroupPacks } from "../../../cache-service/src/packs.ts";
import { createPinnedSnapshot, NeedsFilesError, writeAtomic } from "../../../cache-service/src/snapshot.ts";
import { tableSums } from "../../../cache-service/src/store.ts";
import { PINNED_CACHE } from "../../../cache-service/src/pin.ts";
import { parseMasterIndex, parseRefTable, type RefTable } from "../../rs3-formats/src/reftable.ts";
import { splitArchive } from "../../rs3-formats/src/archive.ts";

/**
 * Synchronous view of the pinned cache for hosts that load regions synchronously: the local mirror
 * (.local/cache/<id>/<major>/<minor>.dat), then the packs of a whole download, then the RuneScape install. Same integrity rules as GroupStore:
 * master index sha256 pin, reference-table CRCs. A missing group returns undefined (never guessed).
 */
export class SyncMirror {
  private tables = new Map<number, RefTable>();
  private master: ReturnType<typeof parseMasterIndex>;
  readonly dir: string;
  readonly missing = new Set<string>();
  private readonly install: JagexCache | null;
  private readonly packs: GroupPacks;

  constructor(root: string, cacheId = PINNED_CACHE.id) {
    this.dir = path.join(root, String(cacheId));
    this.packs = new GroupPacks(this.dir);
    this.install = cacheId === PINNED_CACHE.id ? new JagexCache() : null;
    const master = path.join(this.dir, "255", "255.dat");
    if (this.install && !fs.existsSync(master)) {
      try { createPinnedSnapshot(root, this.install); }
      catch (e) { throw e instanceof NeedsFilesError ? e : new NeedsFilesError(`${(e as Error).message}. Run npm start once: it gets what has changed.`); }
    }
    const raw = fs.readFileSync(master);
    if (cacheId === PINNED_CACHE.id) {
      const sha = createHash("sha256").update(raw).digest("hex");
      if (sha !== PINNED_CACHE.masterIndexSha256) throw new Error(`master index sha256 mismatch: ${sha}`);
    }
    this.master = parseMasterIndex(decompressContainer(raw));
  }

  private read(major: number, minor: number, sums: Checksums): Buffer | undefined {
    const file = path.join(this.dir, String(major), `${minor}.dat`);
    let buf: Buffer;
    try { buf = fs.readFileSync(file); }
    catch {
      const packed = this.packs.readSync(major, minor);
      if (packed && checkContainer(packed, sums)) return packed;
      const own = major === 255 ? undefined : this.install?.group(major, minor, this.refTable(major)!.groups.get(minor)!.childIds.length);
      if (!own || !checkContainer(own, sums)) { this.missing.add(`${major}.${minor}`); return undefined; }
      fs.mkdirSync(path.dirname(file), { recursive: true });
      writeAtomic(file, own);
      return own;
    }
    if (!checkContainer(buf, sums)) throw new Error(`crc mismatch for mirrored group ${major}.${minor}`);
    return buf;
  }

  refTable(major: number): RefTable | undefined {
    let t = this.tables.get(major);
    if (!t) {
      const e = this.master[major];
      if (!e?.crc) return undefined;
      const raw = this.read(255, major, tableSums(e.crc));
      if (!raw) return undefined;
      t = parseRefTable(decompressContainer(raw));
      this.tables.set(major, t);
    }
    return t;
  }

  /** Files of a group, or undefined when the group is not mirrored; null when it does not exist. */
  groupFiles(major: number, group: number): Map<number, Uint8Array> | undefined | null {
    const ref = this.refTable(major)?.groups.get(group);
    if (!ref) return this.refTable(major) ? null : undefined;
    const raw = this.read(major, group, ref);
    if (!raw) return undefined;
    return splitArchive(decompressContainer(raw), ref.childIds);
  }
}
