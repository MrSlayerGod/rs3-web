import { test } from "node:test";
import assert from "node:assert/strict";
import { CacheClient } from "../../packages/rs3-formats/src/client.ts";
import { packGroups } from "../src/serveGroups.ts";

test("a small index comes in one answer, and its groups are then there without another", async (t) => {
  const asked: string[] = [], groups: [number, Uint8Array][] = [[3, new Uint8Array([1, 2])], [70000, new Uint8Array([])], [8, new Uint8Array([9])]];
  t.mock.method(globalThis, "fetch", async (address: string) => { asked.push(address); return new Response(new Uint8Array(packGroups(groups))); });
  const cache = new CacheClient("", 952), files = { childIds: [0] };
  t.mock.method(cache, "refTable", async () => ({ groups: new Map(groups.map(([id]) => [id, files])) }) as never);
  await cache.loadIndex(60);
  for (const [id, data] of groups) assert.deepEqual([...(await cache.groupFiles(60, id)).get(0)!], [...data]);
  assert.equal(asked.length, 1);
});

test("groups asked for together come in one request; one that is missing does not take the others with it", async (t) => {
  const asked: string[] = [];
  t.mock.method(globalThis, "fetch", async (address: string) => {
    asked.push(address.split("?")[0]);
    const ids = /(\d|,)+(?=\?)/.exec(address)![0].split(",").map(Number);
    if (ids.includes(5)) return new Response("no such group", { status: 404 });
    return new Response(new Uint8Array(ids.length > 1 ? packGroups(ids.map((id) => [id, new Uint8Array([id])])) : [ids[0]]));
  });
  const cache = new CacheClient("", 952);
  t.mock.method(cache, "refTable", async () => ({ groups: new Map([1, 2, 5].map((id) => [id, { childIds: [0] }])) }) as never);
  const first = async (id: number) => (await cache.groupFiles(47, id)).get(0)![0];
  assert.deepEqual(await Promise.all([first(1), first(2)]), [1, 2]);
  assert.deepEqual(asked, ["/js5/47/1,2"]);
  cache.forget(47, 1);
  assert.deepEqual((await Promise.allSettled([first(1), first(5)])).map((r) => r.status), ["fulfilled", "rejected"]);
});
