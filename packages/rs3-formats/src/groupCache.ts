/**
 * Groups of the cache as the browser keeps them between visits (IndexedDB): which groups come in one answer differs
 * each time, so its own cache of answers hardly helps. The page and its workers share it. It may fail at any time and
 * in any way, such as in a private window or on a full disk: then there is just nothing kept.
 */
const NAME = "rs3-cache-", INDEXES = 256;
/** Longer than any reading takes; a browser's database can also hang. */
const PATIENCE_MS = 5000;

export type Kept = Pick<GroupCache, "get" | "put" | "works">;

export class GroupCache {
  private db: IDBDatabase | null = null;
  private readonly opened: Promise<void>;
  private hangs = false;
  private full = false;

  /** For the cache `cacheId`; those of others are deleted. */
  constructor(browser: IDBFactory, cacheId: number) {
    const name = NAME + cacheId, request = browser.open(name);
    this.opened = new Promise((resolve) => {
      request.onupgradeneeded = () => { for (let major = 0; major < INDEXES; major++) request.result.createObjectStore(`${major}`); }; // apart, as writing holds up who reads the same
      request.onsuccess = () => {
        const db = this.db = request.result;
        db.onclose = () => { this.db = null; };
        db.onversionchange = () => { db.close(); this.db = null; }; // another page wants to delete it
        resolve();
      };
      request.onerror = () => resolve();
    });
    void browser.databases?.().then((all) => { for (const { name: other } of all) if (other?.startsWith(NAME) && other !== name) browser.deleteDatabase(other); }, () => {});
  }

  /** Whether what is put in will be there the next time. */
  get works() { return !!this.db && !this.full; }

  /** The groups that are kept, at the places of their numbers. */
  async get(major: number, groups: number[]): Promise<(Uint8Array | undefined)[]> {
    if (this.hangs) return [];
    const read = this.opened.then(() => this.read(major, groups)).catch((): undefined[] => []); // e.g. closed since
    void read.then(() => { this.hangs = false; });
    let timer;
    const tooLate = new Promise<undefined[]>((resolve) => { timer = setTimeout(() => { this.hangs = true; resolve([]); }, PATIENCE_MS); });
    try { return await Promise.race([read, tooLate]); } finally { clearTimeout(timer); }
  }
  private read(major: number, groups: number[]) {
    const { db } = this, found: (Uint8Array | undefined)[] = [];
    return new Promise<typeof found>((resolve) => {
      if (!db) { resolve(found); return; }
      const reading = db.transaction(`${major}`), store = reading.objectStore(`${major}`);
      reading.oncomplete = reading.onabort = () => resolve(found);
      groups.forEach((group, i) => { const one = store.get(group); one.onsuccess = () => { found[i] = one.result; }; });
    });
  }

  /** Nobody has to wait for it. Each piece of data needs a buffer of its own: all of the buffer is kept. */
  put(major: number, groups: [group: number, data: Uint8Array][]) {
    if (!this.works) return;
    try {
      const writing = this.db!.transaction(`${major}`, "readwrite", { durability: "relaxed" }), store = writing.objectStore(`${major}`);
      for (const [group, data] of groups) store.put(data, group);
      writing.onabort = () => { this.full = true; }; // as good as always the reason
    } catch { /* closed since */ }
  }
}

/** Null where it gains nothing: in Node, on the computer the game runs on, and for a cache from elsewhere, which others must not get to see as ours. */
export function groupCacheFor(base: string, cacheId: number): Kept | null {
  try {
    if (/^(localhost|127\..*|\[::1\])$/.test(location.hostname) || new URL(base).origin !== location.origin) return null;
    return new GroupCache(indexedDB, cacheId);
  } catch { return null; } // none, or not allowed
}
