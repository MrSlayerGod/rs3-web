import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { packGroups, serveGroups } from "../src/serveGroups.ts";
import { CacheNotFoundError, type GroupStore } from "../src/store.ts";

/** A cache whose index 60 has these groups; `read` has which of them were asked for. */
async function serve(t: TestContext, groups: Buffer[]) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "rs3-serve-")), read: number[] = [];
  const store = {
    root, cacheId: 1, stats: {},
    refTable: async () => ({ groups: new Map(groups.map((g, id) => [id, { id, size: g.length }])) }),
    async getGroup(_: number, id: number) {
      if (!groups[id]) throw new CacheNotFoundError("none");
      read.push(id);
      const head = Buffer.alloc(5); // a container that is not packed
      head.writeUInt32BE(groups[id].length, 1);
      return Buffer.concat([head, groups[id]]);
    },
  } as unknown as GroupStore;
  const answer = serveGroups(store, [60]), done: boolean[] = [], server = http.createServer((req, res) => { void answer(req, res).then((d) => done.push(d)); });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => { server.close(); server.closeAllConnections(); await fs.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }); });
  const ask = async (at: string, headers = {}) => {
    const [res] = await once(http.get({ host: "127.0.0.1", port: (server.address() as AddressInfo).port, path: at, headers, agent: false }), "response") as [http.IncomingMessage];
    return res;
  };
  return { ask, read, done };
}
const all = async (res: http.IncomingMessage) => Buffer.concat(await res.toArray());

test("several groups are read no faster than they are taken in, and come whole", async (t) => {
  const groups = Array.from({ length: 60 }, () => randomBytes(1 << 19)), { ask, read, done } = await serve(t, groups);
  const res = await ask(`/js5/60/${[...groups.keys()]}`);
  let before = -1;
  while (read.length !== before) { before = read.length; await new Promise((r) => setTimeout(r, 300)); }
  assert.ok(read.length < 30 && !done.length, `${read.length} of 60 were read for someone who takes in nothing`);
  assert.ok((await all(res)).equals(packGroups(groups.entries())));
  assert.equal(read.length, 60);
});

test("whoever goes away half-way costs no more reading, and ends the answer", async (t) => {
  t.mock.method(console, "error", () => assert.fail("nothing to report"));
  const groups = Array.from({ length: 60 }, () => randomBytes(1 << 19)), { ask, read, done } = await serve(t, groups);
  (await ask(`/js5/60/${[...groups.keys()]}`)).destroy();
  while (!done.length) await new Promise((r) => setTimeout(r, 10));
  assert.ok(read.length < 60);
});

test("every form of an answer, the first time and from what was kept", async (t) => {
  const groups = [Buffer.from("one"), Buffer.alloc(0), Buffer.from("three")], { ask } = await serve(t, groups), gzip = { "accept-encoding": "gzip" };
  for (const time of ["first", "kept"]) {
    assert.equal(String(await all(await ask("/js5/60/2?decoded=1"))), "three", time);
    const packed = await ask("/js5/60/2?decoded=1", gzip), whole = await ask("/js5/60/all", gzip);
    assert.deepEqual([packed.headers["content-encoding"], String(zlib.gunzipSync(await all(packed)))], ["gzip", "three"]);
    assert.ok(zlib.gunzipSync(await all(whole)).equals(packGroups(groups.entries())));
    assert.ok((await all(await ask("/js5/60/all"))).equals(packGroups(groups.entries())));
    const here = await ask("/js5/60/0,2", gzip);
    assert.equal(here.headers["content-encoding"], undefined, "within one machine several are not packed");
    assert.ok((await all(here)).equals(packGroups([[0, groups[0]], [2, groups[2]]])));
  }
  for (const missing of ["/js5/60/9?decoded=1", "/js5/60/0,9"]) assert.equal((await ask(missing)).statusCode, 404);
});
