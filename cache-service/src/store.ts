import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import fsSync from "node:fs";
import { isStandIn, MOST_SINGLE_GROUPS, OPENRS2_ENDPOINT, PINNED_CACHE } from "./pin.ts";
import { decompressContainer } from "./container.ts";
import { checkContainer, type Checksums } from "./integrity.ts";
import { JagexCache } from "./jagexCache.ts";
import { GroupPacks } from "./packs.ts";
import { createDownloadedSnapshot, createPinnedSnapshot, NeedsFilesError, TWO_WAYS } from "./snapshot.ts";
import { parseMasterIndex, parseRefTable, type MasterEntry, type RefTable } from "../../packages/rs3-formats/src/reftable.ts";

const REMOTE_CONCURRENCY = 6;
const REMOTE_ATTEMPTS = 4;
/** Says that this is a program that keeps what it gets, for whoever looks after the archive. */
export const USER_AGENT = "js5-group-store (keeps each group it gets)";
/** The longest that a server can ask us to wait. */
const MOST_WAIT_S = 120;
/** When so many groups failed the server is gone, and there is no use in asking for the rest. */
const MOST_FAILURES = 20;

export class CacheNotFoundError extends Error {}
export class IntegrityError extends Error {}
/** There is no answer at all. */
export class UnreachableError extends Error {}
/** The server will not give it, however often we ask. */
class RefusedError extends Error {}

export interface StoreStats { memoryHits: number; diskHits: number; installHits: number; remoteFetches: number; remoteBytes: number; integrityFailures: number }

/**
 * Lazy JS5 group store for the pinned cache: the RuneScape install on this machine as it was on the pin's date.
 * Order: bounded in-memory LRU -> local disk mirror -> the whole download's packs -> the install's own cache (read-only)
 * -> OpenRS2, for the few groups that an install or a whole download lacks. Without either of them nothing is asked for
 * (`mayAsk`). What comes from the last two is kept in the mirror, so a game update cannot take it away.
 * Every group is CRC-checked against its reference table before use; the tables are checked against our master index.
 * Raw containers are kept as served; decoding is the consumer's job.
 */
export class GroupStore {
  readonly stats: StoreStats = { memoryHits: 0, diskHits: 0, installHits: 0, remoteFetches: 0, remoteBytes: 0, integrityFailures: 0 };
  private lru = new Map<string, Buffer>();
  private lruBytes = 0;
  private inflight = new Map<string, Promise<Buffer>>();
  private master?: MasterEntry[];
  private snapshot?: Promise<void>;
  private tables = new Map<number, Promise<RefTable>>();

  readonly root: string;
  readonly cacheId: number;
  readonly memoryLimitBytes: number;
  readonly offline: boolean;
  private readonly install: JagexCache | null;
  private readonly packs: GroupPacks;
  private readonly mostSingle: number;
  private readonly signal?: AbortSignal;
  private asked = 0;
  private told = false;

  /** `mostSingle`: how many groups may be asked of the archive one by one; Infinity also without an install or a whole download, for tests. `signal`: from then on nothing is asked of it. */
  constructor(root: string, opts: { cacheId?: number; memoryLimitBytes?: number; offline?: boolean; install?: JagexCache | null; mostSingle?: number; signal?: AbortSignal } = {}) {
    this.root = root;
    this.cacheId = opts.cacheId ?? PINNED_CACHE.id;
    this.memoryLimitBytes = opts.memoryLimitBytes ?? 64 * 1024 * 1024;
    this.offline = opts.offline ?? false;
    this.install = opts.install === undefined ? (this.cacheId === PINNED_CACHE.id ? new JagexCache() : null) : opts.install;
    this.packs = new GroupPacks(path.join(root, String(this.cacheId)));
    this.mostSingle = opts.mostSingle ?? (isStandIn ? Infinity : MOST_SINGLE_GROUPS);
    this.signal = opts.signal;
  }

  private file(major: number, minor: number) {
    return path.join(this.root, String(this.cacheId), String(major), `${minor}.dat`);
  }

  /** Whether a group is in the mirror or the packs; not whether it is undamaged. */
  has(major: number, minor: number) { return fsSync.existsSync(this.file(major, minor)) || this.packs.has(major, minor); }
  /** As `has`, and what is in a pack is undamaged: SyncMirror passes over a damaged one in silence, but not over a damaged file. */
  private async holds(major: number, minor: number) {
    if (fsSync.existsSync(this.file(major, minor))) return true;
    const packed = this.packs.has(major, minor) && await this.packs.read(major, minor), sums = (await this.refTable(major)).groups.get(minor);
    return !!packed && !!sums && checkContainer(packed, sums);
  }
  /** The groups of an index that `has` knows. */
  held(major: number): number[] {
    const dir = path.dirname(this.file(major, 0)), files = fsSync.existsSync(dir) ? fsSync.readdirSync(dir) : [];
    return [...new Set([...files.filter((f) => f.endsWith(".dat")).map((f) => Number(f.slice(0, -4))), ...this.packs.groups(major)])];
  }

  /** Throws when so many more groups are not to be asked for one by one. */
  private mayAsk(count: number) {
    if (this.mostSingle === Infinity) return;
    let why: string | undefined;
    if (!this.packs.complete && !this.install?.indexes().length) why = fsSync.existsSync(this.packs.dir) ? "The download of the game's files did not get to its end. Run it again: npm run cache" : TWO_WAYS;
    else if (this.asked + count > this.mostSingle) why = count === 1 && this.asked ? `${this.asked.toLocaleString("en")} files were asked for one by one since the start, and more are not allowed: the people of the OpenRS2 archive want the whole cache to be fetched in one go. What is missing now is not drawn or heard until the next start.\nFor all of it run: npm run cache` : `${count.toLocaleString("en")} of the game's files are not on this computer. That is too many to ask the OpenRS2 archive for one by one: its people want the whole cache to be fetched in one go.\nRun: npm run cache`;
    if (!why) return;
    if (count === 1 && !this.told) { this.told = true; console.error(`[cache] A file is missing and not asked for.\n${why}`); } // while the game runs: once, not for each
    throw new NeedsFilesError(why);
  }

  async masterIndex(): Promise<MasterEntry[]> {
    if (!this.master) {
      // the master index is pinned by sha256; on a new machine it is made from the RuneScape install, or from what OpenRS2 has
      if (this.cacheId === PINNED_CACHE.id && !fsSync.existsSync(this.file(255, 255))) await this.snapshotAnew();
      let raw = await this.load(255, 255, undefined);
      if (this.cacheId === PINNED_CACHE.id && PINNED_CACHE.masterIndexSha256) {
        const sum = () => createHash("sha256").update(raw).digest("hex");
        if (sum() !== PINNED_CACHE.masterIndexSha256) {
          this.stats.integrityFailures++;
          if (!this.offline) { await this.snapshotAnew(); raw = await this.load(255, 255, undefined); }
        }
        const sha = sum();
        if (sha !== PINNED_CACHE.masterIndexSha256) {
          throw new IntegrityError(`master index sha256 ${sha} != pinned ${PINNED_CACHE.masterIndexSha256}`);
        }
      }
      this.master = parseMasterIndex(decompressContainer(raw));
    }
    return this.master;
  }

  /** The tables are written all together: on a new machine, and when one of them is damaged, as after a power cut. */
  private async snapshotAnew() {
    await (this.snapshot ??= this.makeSnapshot().finally(() => { this.snapshot = undefined; }));
    const old = this.lru.get("255.255");
    if (old) { this.lru.delete("255.255"); this.lruBytes -= old.length; }
  }

  private async makeSnapshot() {
    if (this.install && (this.install.indexes().length || !fsSync.existsSync(this.packs.dir))) { // who has the packs needs no RuneScape
      try { createPinnedSnapshot(this.root, this.install); return; }
      catch (e) { if (this.offline || e instanceof NeedsFilesError && this.mostSingle !== Infinity) throw e; console.log(`[cache] ${(e as Error).message}`); }
    }
    if (this.offline) throw new CacheNotFoundError("the cache is not mirrored locally (offline mode)");
    this.mayAsk(PINNED_CACHE.tables.length);
    console.log(`[cache] What has changed since comes from the OpenRS2 archive: once, then it is kept in ${path.join(this.root, String(this.cacheId))}.`);
    const tables = new Map<number, Buffer>();
    await Promise.all(PINNED_CACHE.tables.map(async (index) => { tables.set(index, await this.download(255, index)); }));
    createDownloadedSnapshot(this.root, tables);
  }

  /** Has all groups of these indexes here, and these single ones, for who reads the mirror without waiting (SyncMirror). Gives those that could not be had, with the reason. First takes what this computer has: if too much is missing then, nothing is asked for. */
  async mirror(indexes: readonly number[], groups: readonly (readonly [major: number, minor: number])[] = [], isHere: (major: number, minor: number) => boolean | Promise<boolean> = (major, minor) => this.holds(major, minor)): Promise<string[]> {
    const wanted = [...groups], failed: string[] = [];
    for (const major of indexes) for (const minor of (await this.refTable(major)).groups.keys()) wanted.push([major, minor]);
    const get = (groups: (readonly [number, number])[], one: (major: number, minor: number) => Promise<unknown>) => Promise.all(Array.from({ length: 2 * REMOTE_CONCURRENCY }, async () => {
      for (let next = groups.pop(); next && !this.signal?.aborted; next = groups.pop()) await one(...next).catch((e: Error) => { failed.push(`${next!.join(".")}: ${e.message}`); if (failed.length >= MOST_FAILURES) groups.length = 0; });
    }));
    const missing: [number, number][] = [];
    await get(wanted, async (major, minor) => { if (!await isHere(major, minor) && !await this.fromInstall(major, minor)) missing.push([major, minor]); });
    if (missing.length && !this.offline) this.mayAsk(missing.length);
    await get(missing, (major, minor) => this.getGroup(major, minor));
    return failed;
  }

  refTable(major: number): Promise<RefTable> {
    let p = this.tables.get(major);
    if (!p) {
      p = (async () => {
        const master = await this.masterIndex();
        const entry = master[major];
        if (!entry || entry.crc === 0) throw new CacheNotFoundError(`archive ${major} not present in master index`);
        const raw = await this.load(255, major, tableSums(entry.crc));
        return parseRefTable(decompressContainer(raw));
      })();
      p.catch(() => this.tables.delete(major));
      this.tables.set(major, p);
    }
    return p;
  }

  /** Raw container for a group, CRC-verified against the pinned reference table. */
  async getGroup(major: number, minor: number): Promise<Buffer> {
    if (major === 255) {
      if (minor === 255) return this.load(255, 255, undefined);
      const entry = (await this.masterIndex())[minor];
      if (!entry) throw new CacheNotFoundError(`archive ${minor} not in master index`);
      return this.load(255, minor, tableSums(entry.crc));
    }
    const table = await this.refTable(major);
    const g = table.groups.get(minor);
    if (!g) throw new CacheNotFoundError(`group ${major}.${minor} not in reference table`);
    return this.load(major, minor, g);
  }

  private async load(major: number, minor: number, sums: Checksums | undefined): Promise<Buffer> {
    const key = `${major}.${minor}`;
    const mem = this.lru.get(key);
    if (mem) {
      this.stats.memoryHits++;
      this.lru.delete(key); this.lru.set(key, mem);
      return mem;
    }
    let p = this.inflight.get(key);
    if (!p) {
      p = this.loadUncached(major, minor, sums).finally(() => this.inflight.delete(key));
      this.inflight.set(key, p);
    }
    const buf = await p;
    this.remember(key, buf);
    return buf;
  }

  private async loadUncached(major: number, minor: number, sums: Checksums | undefined): Promise<Buffer> {
    const file = this.file(major, minor);
    try {
      const disk = await fs.readFile(file);
      if (sums === undefined || checkContainer(disk, sums)) { this.stats.diskHits++; return disk; }
      this.stats.integrityFailures++;
      await fs.rm(file, { force: true }); // corrupt mirror entry: refetch
    } catch (e: any) {
      if (e?.code !== "ENOENT") throw e;
    }
    const packed = await this.packs.read(major, minor);
    if (packed && sums && checkContainer(packed, sums)) { this.stats.diskHits++; return packed; }
    const own = major === 255 ? undefined : await this.fromInstall(major, minor);
    if (own) return own;
    if (this.offline) throw new CacheNotFoundError(`group ${major}.${minor} not mirrored locally (offline mode)`);
    if (major === 255 && this.cacheId === PINNED_CACHE.id) { await this.snapshotAnew(); return fs.readFile(file); } // the archive's are packed in another way, so a single one would not fit
    const buf = await this.download(major, minor);
    if (sums !== undefined && !checkContainer(buf, sums)) {
      this.stats.integrityFailures++;
      throw new IntegrityError(`group ${major}.${minor}: a RuneScape install does not have it as pinned, and OpenRS2's differs too`);
    }
    await this.keep(file, buf);
    return buf;
  }

  /** Kept in the mirror when the install has it as it was on the pin's date. */
  private async fromInstall(major: number, minor: number): Promise<Buffer | undefined> {
    const sums = (await this.refTable(major)).groups.get(minor), own = sums && this.install?.group(major, minor, sums.childIds.length);
    if (!own || !checkContainer(own, sums)) return undefined;
    this.stats.installHits++;
    await this.keep(this.file(major, minor), own);
    return own;
  }

  private async download(major: number, minor: number) {
    this.mayAsk(1);
    this.asked++;
    const buf = await this.fetchRemote(`${OPENRS2_ENDPOINT}/caches/${PINNED_CACHE.scope}/${PINNED_CACHE.openrs2Fallback}/archives/${major}/groups/${minor}.dat`, major, minor);
    this.stats.remoteFetches++; this.stats.remoteBytes += buf.length;
    return buf;
  }

  private async keep(file: string, buf: Buffer) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, buf);
    await fs.rename(tmp, file);
  }

  private active = 0;
  private waiters: (() => void)[] = [];

  /** Polite remote fetch: bounded concurrency; tries again after a while on network errors, 429 and 5xx, or as late as the server says, and takes other refusals for an answer. */
  private async fetchRemote(url: string, major: number, minor: number): Promise<Buffer> {
    while (this.active >= REMOTE_CONCURRENCY) await new Promise<void>((r) => this.waiters.push(r));
    this.active++;
    try {
      for (let attempt = 1; ; attempt++) {
        this.signal?.throwIfAborted();
        try {
          const res = await fetch(url, { signal: this.signal, headers: { "user-agent": USER_AGENT } }).catch((e: Error & { cause?: { code?: string } }) => { throw new UnreachableError(`${new URL(url).origin} can't be reached (${e.cause?.code ?? e.message}). Is this computer online, and does a firewall let Node.js through?`); });
          if (res.status === 404) throw new CacheNotFoundError(`group ${major}.${minor} missing upstream (${url})`);
          if (!res.ok) {
            await res.body?.cancel();
            if (res.status < 500 && res.status !== 429) throw new RefusedError(`OpenRS2 answers ${res.status} for ${url}`);
            const wait = Number(res.headers.get("retry-after"));
            if (wait > 0 && attempt < REMOTE_ATTEMPTS) await pause(1000 * Math.min(wait, MOST_WAIT_S), this.signal);
            throw new Error(`OpenRS2 answers ${res.status} for ${url}`);
          }
          return Buffer.from(await res.arrayBuffer());
        } catch (e) {
          if (this.signal?.aborted || e instanceof CacheNotFoundError || e instanceof RefusedError || attempt >= REMOTE_ATTEMPTS) throw e;
          await pause(500 * 2 ** attempt, this.signal);
        }
      }
    } finally {
      this.active--;
      this.waiters.shift()?.();
    }
  }

  private remember(key: string, buf: Buffer) {
    if (this.lru.has(key) || buf.length > this.memoryLimitBytes / 4) return;
    this.lru.set(key, buf); this.lruBytes += buf.length;
    while (this.lruBytes > this.memoryLimitBytes) {
      const [k, v] = this.lru.entries().next().value as [string, Buffer];
      this.lru.delete(k); this.lruBytes -= v.length;
    }
  }
}

/** Waits so long, or until the signal. */
const pause = (ms: number, signal?: AbortSignal) => new Promise<void>((done) => {
  const end = () => { clearTimeout(timer); signal?.removeEventListener("abort", end); done(); }, timer = setTimeout(end, ms);
  signal?.addEventListener("abort", end);
});

/** Our master index holds the checksum of each unpacked reference table (snapshot.ts). */
export const tableSums = (crc: number): Checksums => ({ crc, contentCrc: crc });
