import { test } from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { packGroups } from "../../../cache-service/src/serveGroups.ts";
import { CacheClient } from "../src/client.ts";
import { crc32 } from "../src/crc32.ts";
import { GroupCache, groupCacheFor, type Kept } from "../src/groupCache.ts";

/** A client whose cache has a byte with its own number in each group (200 is damaged on the way), and what it asked the server for. */
function clientWith(t: import("node:test").TestContext, kept: Kept | null) {
  const asked: string[] = [];
  t.mock.method(globalThis, "fetch", async (address: string) => {
    const [, groups] = /^\/js5\/47\/([\d,]+)/.exec(address)!, ids = groups.split(",").map(Number);
    asked.push(groups);
    return new Response(new Uint8Array(ids.length > 1 ? packGroups(ids.map((id) => [id, new Uint8Array([id])])) : ids));
  });
  const client = new CacheClient("", 952, 1, kept);
  t.mock.method(client, "refTable", async () => ({ groups: new Map(Array.from({ length: 250 }, (_, id) => [id, { childIds: [0], contentCrc: crc32(new Uint8Array([id === 200 ? 0 : id])) }])) }) as never);
  return { asked, read: async (...ids: number[]) => Promise.all(ids.map(async (id) => (await client.groupFiles(47, id)).get(0)![0])) };
}

test("only what the browser does not have is asked for, and then it has it", async (t) => {
  const has = new Map<number, Uint8Array>([[2, new Uint8Array([2])], [4, new Uint8Array([4])]]);
  const kept: Kept = { works: true, get: async (_, groups) => groups.map((group) => has.get(group)), put: (_, groups) => { for (const [group, data] of groups) has.set(group, data); } };
  const { asked, read } = clientWith(t, kept);
  assert.deepEqual(await read(1, 2, 3, 4), [1, 2, 3, 4]);
  assert.deepEqual(asked, ["1,3"]);
  assert.deepEqual(await clientWith(t, kept).read(3, 1), [3, 1]);
  assert.equal(asked.length, 1);
  await clientWith(t, kept).read(5, 200);
  assert.deepEqual([...has.keys()].sort(), [1, 2, 3, 4, 5]);
});

test("the checksum is the usual one", () => {
  const data = Uint8Array.from({ length: 1000 }, (_, i) => i * 7);
  assert.equal(crc32(data), zlib.crc32(data));
});

test("many groups go in several requests and each comes once", async (t) => {
  const { asked, read } = clientWith(t, null), ids = Array.from({ length: 250 }, (_, id) => id);
  assert.deepEqual(await read(...ids), ids);
  assert.deepEqual(asked.map((groups) => groups.split(",").length), [200, 50]);
});

test("a database that does not open, or never answers, only costs the groups it has", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const request: { onerror?: () => void } = {}, browser = { open: () => request } as unknown as IDBFactory;
  const cache = new GroupCache(browser, 1);
  const hanging = cache.get(47, [1]);
  t.mock.timers.tick(60_000);
  assert.deepEqual(await hanging, []);
  assert.deepEqual(await cache.get(47, [1]), []); // without waiting again
  request.onerror!();
  assert.deepEqual(await new GroupCache({ open: () => { setImmediate(() => request.onerror!()); return request; } } as unknown as IDBFactory, 1).get(47, [1]), []);
  cache.put(47, [[1, new Uint8Array(1)]]);
  assert.equal(cache.works, false);
  assert.equal(groupCacheFor("http://example/", 1), null); // there is no browser here
});
