import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { JagexCache } from "../src/jagexCache.ts";
import { NeedsFilesError } from "../src/snapshot.ts";
import { GroupStore, CacheNotFoundError } from "../src/store.ts";
import { PINNED_CACHE, UNUSED_INDEXES, WHOLE_CACHE } from "../src/pin.ts";

test("offline store refuses to fetch and never serves unverified data", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "rs3cache-"));
  const store = new GroupStore(root, { cacheId: 1, offline: true });
  await assert.rejects(store.getGroup(255, 255), CacheNotFoundError);
});

// Integration check against the real mirror; skipped unless the pinned master index is mirrored.
test("pinned cache (952.1): master index and model reference table verify", async (t) => {
  const root = path.resolve(import.meta.dirname, "../../.local/cache");
  try { await fs.access(path.join(root, String(PINNED_CACHE.id), "255/255.dat")); } catch { t.skip("no local mirror"); return; }
  const store = new GroupStore(root, { offline: true });
  const master = await store.masterIndex();
  assert.equal(master.length, 68);
  const models = await store.refTable(47);
  assert.equal(models.groups.size, 147618);
  let count = 0, bytes = 0; // what a whole download says it needs, before it has the tables
  for (const index of PINNED_CACHE.tables) if (!UNUSED_INDEXES.includes(index)) for (const g of (await store.refTable(index)).groups.values()) { count++; bytes += g.packedSize! + 2; }
  assert.deepEqual([count, bytes], [WHOLE_CACHE.keptGroups, WHOLE_CACHE.keptBytes]);
  assert.equal(store.stats.integrityFailures, 0);
});

/** A store of an empty folder, with no install, that asks `answer` instead of OpenRS2. */
async function downloading(t: TestContext, answer: (major: number, minor: number) => Response | Promise<Response>) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "rs3cache-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  t.mock.method(console, "log", () => {});
  const asked: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    const [, major, minor] = /\/archives\/(\d+)\/groups\/(\d+)\.dat$/.exec(url)!;
    asked.push(`${major}/${minor}`);
    return answer(Number(major), Number(minor));
  });
  return { root, asked, store: new GroupStore(root, { install: null, mostSingle: Infinity }) };
}

test("without an install the snapshot is made of downloaded tables, and what is here is not asked for again", async (t) => {
  const mirror = path.resolve(import.meta.dirname, "../../.local/cache", String(PINNED_CACHE.id));
  try { await fs.access(path.join(mirror, "255/255.dat")); } catch { t.skip("no local mirror"); return; }
  const file = async (major: number, minor: number) => new Response(await fs.readFile(path.join(mirror, `${major}/${minor}.dat`)));
  const { root, asked, store } = await downloading(t, file);
  assert.equal((await store.refTable(47)).groups.size, 147618);
  assert.deepEqual(asked.toSorted(), PINNED_CACHE.tables.map((index) => `255/${index}`).toSorted());
  assert.deepEqual(await fs.readFile(path.join(root, String(PINNED_CACHE.id), "255/255.dat")), await fs.readFile(path.join(mirror, "255/255.dat")));
  const before = asked.length;
  assert.equal((await new GroupStore(root, { install: null, mostSingle: Infinity }).refTable(2)).groups.size, (await store.refTable(2)).groups.size);
  assert.equal(asked.length, before);
});

test("a download that is refused is not asked again, one that has to wait is", async (t) => {
  const { store, asked } = await downloading(t, () => new Response("no", { status: 403 }));
  await assert.rejects(store.refTable(2), /OpenRS2 answers 403/);
  assert.equal(new Set(asked).size, asked.length);
  const told = new Set<number>(), later = await downloading(t, (_, minor) => {
    if (told.has(minor)) return new Response("", { status: 403 });
    told.add(minor);
    return new Response("", { status: 429, headers: { "retry-after": "1" } });
  });
  const begun = Date.now();
  await assert.rejects(later.store.refTable(2), /OpenRS2 answers 403/);
  assert.ok(new Set(later.asked).size < later.asked.length && Date.now() - begun >= 1000);
});

test("an archive that does not answer is told in a sentence", async (t) => {
  const { store } = await downloading(t, () => { throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } }); });
  t.mock.method(globalThis, "setTimeout", (run: () => void) => { queueMicrotask(run); }); // no waiting between the tries
  await assert.rejects(store.mirror([2]), { message: /^https?:\/\/\S+ can't be reached \(ECONNREFUSED\)\. Is this computer online/ });
});

test("without RuneScape and without a whole download nothing is asked for, and it says what to do", async (t) => {
  const { root, asked } = await downloading(t, () => new Response("no", { status: 403 })), told = t.mock.method(console, "error", () => {});
  await assert.rejects(new GroupStore(root, { install: null, mostSingle: 2000 }).mirror([2]), (e: Error) => e instanceof NeedsFilesError && /Install RuneScape/.test(e.message) && /npm run cache/.test(e.message));
  assert.deepEqual([asked, told.mock.callCount()], [[], 0]);
});

test("with a RuneScape only gaps are asked for: as many as are allowed, else none at all", async (t) => {
  const mirror = path.resolve(import.meta.dirname, "../../.local/cache", String(PINNED_CACHE.id));
  try { await fs.access(path.join(mirror, "255/255.dat")); } catch { t.skip("no local mirror"); return; }
  const here = new GroupStore(path.dirname(mirror), { install: null, offline: true }), had = new Map<number, Buffer>(); // loose or in packs
  try { for (const id of (await here.refTable(17)).groups.keys()) had.set(id, await here.getGroup(17, id)); } catch { t.skip("not all of it is in the mirror"); return; }
  const { root, asked } = await downloading(t, async (_, minor) => new Response(new Uint8Array(had.get(minor)!)));
  await fs.cp(path.join(mirror, "255"), path.join(root, String(PINNED_CACHE.id), "255"), { recursive: true });
  // an install that lacks every tenth group
  const install = { indexes: () => [2], group: (major: number, minor: number) => (major === 17 && minor % 10 ? had.get(minor) : undefined) } as unknown as JagexCache;
  const ids = [...(await new GroupStore(root, { install, offline: true }).refTable(17)).groups.keys()], gaps = ids.filter((id) => id % 10 === 0).map((id) => `17/${id}`);
  await assert.rejects(new GroupStore(root, { install, mostSingle: gaps.length - 1 }).mirror([17]), new RegExp(`^Error: ${gaps.length} of the game's files.*npm run cache$`, "s"));
  assert.deepEqual(asked, []);
  const store = new GroupStore(root, { install, mostSingle: gaps.length });
  assert.deepEqual(await store.mirror([17]), []);
  assert.deepEqual(asked.toSorted(), gaps.toSorted());
  const told = t.mock.method(console, "error", () => {});
  for (const id of [20, 40]) await assert.rejects(store.getGroup(22, id), NeedsFilesError); // the run has used up what it may
  assert.equal(told.mock.callCount(), 1);
  assert.match(String(told.mock.calls[0].arguments[0]), new RegExp(`${gaps.length} files were asked for one by one since the start`));
  assert.equal(asked.length, gaps.length);
});
