import { crc32 } from "./crc32.ts";
import { groupCacheFor, type Kept } from "./groupCache.ts";
import { letGo } from "./letGo.ts";
import { parseRefTable, type RefTable } from "./reftable.ts";
import { splitArchive, locateFile } from "./archive.ts";

/** Groups in one request; their numbers have to fit into an address. */
const AT_ONCE = 200;

interface Wanted { group: number; resolve: (data: Uint8Array) => void; reject: (error: unknown) => void }

/** Groups as the cache service sends several (serveGroups.ts `packGroups`). */
function* unpackGroups(data: Uint8Array): Generator<[group: number, data: Uint8Array]> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let at = 0; at < data.length;) {
    const length = view.getUint32(at + 4);
    yield [view.getUint32(at), data.subarray(at + 8, at + 8 + length)];
    at += 8 + length;
  }
}

/**
 * Worker-safe cache client over the local cache service (`/js5/{major}/{minor}?decoded=1`).
 * Groups are fetched on demand and their file splits memoised; integrity is enforced by the service.
 */
export class CacheClient {
  readonly base: string;
  readonly build: number;
  private tables = new Map<number, Promise<RefTable>>();
  private groups = new Map<string, Promise<Map<number, Uint8Array>>>();
  /** groups that came with their whole index and nobody has asked for yet */
  private unread = new Map<string, Uint8Array>();
  readonly stats = { groups: 0, bytes: 0, ms: 0, byIndex: {} as Record<number, { groups: number; bytes: number }> };

  /** OpenRS2 id of the served cache: part of every group URL, so browser-cached groups never outlive a pin change */
  readonly cacheId: number;
  /** what the browser has of it from earlier */
  private readonly kept: Kept | null;
  constructor(base: string, build: number, cacheId = 0, kept = groupCacheFor(base, cacheId)) { this.base = base; this.build = build; this.cacheId = cacheId; this.kept = kept; }

  static async connect(base: string) {
    const meta = await fetch(`${base}/js5/meta`).then((r) => r.json());
    return new CacheClient(base, meta.pin.build.major, meta.pin.id);
  }

  /** at most this many requests in flight, as browsers do; network failures are retried (browsers fail bursts of fetches) */
  private static readonly CONCURRENCY = 6;
  private active = 0;
  private waiting: (() => void)[] = [];

  /** Get all groups of an index in one go, for the small ones the cache service does that for (serveGroups.ts). */
  async loadIndex(major: number) {
    for (const [group, data] of unpackGroups(await this.request(major, "all"))) this.unread.set(`${major}.${group}`, data);
  }

  /** Groups asked for and not yet looked for, and those the browser does not have, by index. */
  private wanted = new Map<number, Wanted[]>();
  private missing = new Map<number, Wanted[]>();
  /** What is asked for at about the same time goes in one request: waiting for thousands of small ones took most of the loading time. */
  private fetchGroup(major: number, group: number) {
    return new Promise<Uint8Array>((resolve, reject) => {
      const list = this.wanted.get(major);
      if (list) { list.push({ group, resolve, reject }); return; }
      this.wanted.set(major, [{ group, resolve, reject }]);
      setTimeout(() => this.lookFor(major));
    });
  }
  private async lookFor(major: number) {
    const wanted = this.wanted.get(major)!;
    this.wanted.delete(major);
    const here = await this.kept?.get(major, wanted.map(({ group }) => group)) ?? [];
    const missing = wanted.filter((_, i) => !here[i]);
    wanted.forEach(({ resolve }, i) => { if (here[i]) resolve(here[i]); });
    this.missing.set(major, [...this.missing.get(major) ?? [], ...missing]);
    for (let i = 0; i < missing.length; i += AT_ONCE) void this.fetchMissing(major);
  }
  private async fetchMissing(major: number) {
    while (this.active >= CacheClient.CONCURRENCY) await new Promise<void>((r) => this.waiting.push(r));
    const now = this.missing.get(major)!.splice(0, AT_ONCE);
    if (!now.length) { this.waiting.shift()?.(); return; } // an earlier request took them along
    this.active++;
    try {
      const data = await this.request(major, now.map(({ group }) => group).join());
      let groups: [number, Uint8Array][] = [[now[0].group, data]];
      if (now.length > 1) {
        groups = [...unpackGroups(data)].map(([group, part]) => [group, part.slice()]); // copies, or one would keep them all in memory
        letGo(data);
      }
      if (this.kept) this.kept.put(major, await this.intact(major, groups));
      now.forEach(({ resolve }, i) => resolve(groups[i][1])); // they come as asked for
    } catch (e) {
      // one that is missing must not take the others with it
      if (now.length === 1) now[0].reject(e);
      else for (const { group, resolve, reject } of now) this.request(major, `${group}`).then(resolve, reject);
    } finally { this.active--; this.waiting.shift()?.(); }
  }

  /** Those that are as the index says: what is kept stays for good, so nothing damaged may get in there. */
  private async intact(major: number, groups: [number, Uint8Array][]) {
    if (major === 255) return groups; // the indexes themselves
    const known = (await this.refTable(major)).groups;
    return groups.filter(([group, data]) => crc32(data) === known.get(group)?.contentCrc);
  }

  private async request(major: number, minor: string): Promise<Uint8Array> {
    const t0 = performance.now();
    let res: Response | undefined;
    for (let attempt = 0; ; attempt++) {
      try { res = await fetch(`${this.base}/js5/${major}/${minor}?decoded=1&pin=${this.cacheId}`, { cache: this.kept?.works && minor !== "all" ? "no-store" : "default" }); break; }
      catch (e) { if (attempt >= 3) throw e; await new Promise((r) => setTimeout(r, 250 * 2 ** attempt)); }
    }
    if (!res.ok) throw new Error(`cache ${major}.${minor}: HTTP ${res.status}`);
    const buf = new Uint8Array(await res.arrayBuffer());
    this.stats.groups++; this.stats.bytes += buf.length; this.stats.ms += performance.now() - t0;
    const bi = (this.stats.byIndex[major] ??= { groups: 0, bytes: 0 }); bi.groups++; bi.bytes += buf.length;
    return buf;
  }

  refTable(major: number) {
    let p = this.tables.get(major);
    if (!p) { p = this.fetchGroup(255, major).then(parseRefTable); this.tables.set(major, p); }
    return p;
  }

  /** All files of a group, keyed by file id. */
  groupFiles(major: number, group: number) {
    const key = `${major}.${group}`;
    let p = this.groups.get(key);
    if (!p) {
      p = (async () => {
        const ref = (await this.refTable(major)).groups.get(group);
        if (!ref) throw new Error(`group ${major}.${group} not in reference table`);
        const here = this.unread.get(key);
        this.unread.delete(key);
        return splitArchive(here ?? await this.fetchGroup(major, group), ref.childIds);
      })();
      p.catch(() => this.groups.delete(key));
      this.groups.set(key, p);
    }
    return p;
  }

  /** Let go of a group that is not needed again soon, such as a piece of music. */
  forget(major: number, group: number) { this.groups.delete(`${major}.${group}`); }

  async file(major: number, group: number, file: number): Promise<Uint8Array | undefined> {
    return (await this.groupFiles(major, group)).get(file);
  }

  /** A definition by global file id (e.g. material id, loc id). */
  async fileById(major: number, id: number) {
    const loc = locateFile(major, id);
    return this.file(loc.major, loc.group, loc.file);
  }

  async hasGroup(major: number, group: number) {
    return (await this.refTable(major)).groups.has(group);
  }
}
