// The whole download (src/download.ts) from a small stand-in for the archive: a few small indexes out of the local mirror.
import { after, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { JagexCache } from "../src/jagexCache.ts";
import { GroupPacks, PackWriter } from "../src/packs.ts";
import { CutOffError, NotATarError, readTar } from "../src/tar.ts";
import { tarball } from "./tarball.ts";

type Answer = (res: http.ServerResponse, url: string) => void;
let answer: Answer = (res) => res.writeHead(404).end();
const asked: string[] = [];
const server = http.createServer((req, res) => { asked.push(req.url!); answer(res, req.url!); });
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
after(() => { server.closeAllConnections(); server.close(); });
process.env.RS3_OPENRS2_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; // read by pin.ts
const { fetchWholeCache } = await import("../src/download.ts"), { GroupStore } = await import("../src/store.ts"), { PINNED_CACHE } = await import("../src/pin.ts"), { SyncMirror } = await import("../../packages/rs3-collision/src/syncMirror.ts");

const mirror = path.resolve(import.meta.dirname, "../../.local/cache"), pin = String(PINNED_CACHE.id), KEEP = [3, 17, 22], TAR = "flat-file.tar.gz";
const skip = !fs.existsSync(path.join(mirror, pin, "255/255.dat")) && "no local mirror";
const folder = (t: TestContext) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rs3cache-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };
const source = new GroupStore(mirror, { install: null, offline: true });

type File = [name: string, data: Buffer];
/** As the archive has it: the tables first, and archives among it that nobody here reads. */
const whole = async (): Promise<File[]> => {
  const files: File[] = PINNED_CACHE.tables.map((index) => [`cache/255/${index}.dat`, fs.readFileSync(path.join(mirror, pin, `255/${index}.dat`))]);
  for (const index of KEEP) for (const id of (await source.refTable(index)).groups.keys()) files.push([`cache/${index}/${id}.dat`, await source.getGroup(index, id)]);
  return [...files, ["cache/22/999999.dat", Buffer.from("new")], ["cache/33/0.dat", Buffer.from("of other games")], ["cache/54/0.dat", Buffer.alloc(3000)]];
};
const collect = async (chunks: AsyncIterable<Uint8Array>) => { const parts = []; for await (const c of chunks) parts.push(c); return Buffer.concat(parts); };
const archive = (tar: Buffer): Answer => (res, url) => {
  const single = /archives\/(\d+)\/groups\/(\d+)\.dat$/.exec(url);
  if (single) source.getGroup(+single[1], +single[2]).then((data) => res.end(data)); else res.end(tar);
};
/** Runs it on a folder; gives what it said too. */
async function run(root: string, o: object = {}) {
  asked.length = 0;
  const said: string[] = [], all = await fetchWholeCache({ root, keep: KEEP, say: (line) => said.push(line), free: () => 1e12, ...o });
  return { all, said: said.join("\n") };
}

test("a tarball is read as it comes, packed or not; one that is cut off or is none is told apart", async () => {
  const files: File[] = [["cache/1/0.dat", Buffer.alloc(512, 7)], ["cache/1/1.dat", Buffer.alloc(0)], ["cache/1/2.dat", Buffer.alloc(70000, 9)]];
  const tar = await collect(tarball(files)), gz = zlib.gzipSync(tar);
  const read = async (data: Buffer, step: number) => {
    const got: File[] = [];
    for await (const { name, data: bytes } of readTar((async function* () { for (let i = 0; i < data.length; i += step) yield data.subarray(i, i + step); })())) got.push([name, await bytes()]);
    return got;
  };
  for (const [data, step] of [[tar, 1000], [gz, 1], [gz, 1 << 20]] as const) assert.deepEqual(await read(data, step), files);
  for (const cut of [tar.subarray(0, 40000), tar.subarray(0, 1024), gz.subarray(0, -4), gz.subarray(0, 60), Buffer.alloc(0)]) await assert.rejects(read(cut, 999), CutOffError);
  await assert.rejects(read(Buffer.alloc(2000, "<html>"), 999), NotATarError);
  const less = Buffer.from(tar.subarray(0, 512)); // a size below nothing, with the right sum of the block
  less.write("-0000001000\0", 124); less.fill(" ", 148, 156); less.write(`${less.reduce((a, b) => a + b, 0).toString(8).padStart(6, "0")}\0 `, 148);
  await assert.rejects(read(Buffer.concat([less, tar]), 999), NotATarError);
  gz[gz.length >> 1] ^= 0xff;
  await assert.rejects(read(gz, 999), NotATarError);
});

test("packs: the last entry counts, half an entry does no harm, and only one may write", async (t) => {
  const dir = folder(t), reader = new GroupPacks(dir), first = new PackWriter(dir);
  assert.equal(reader.has(5, 1), false);
  first.add(5, 1, Buffer.from("one")); first.add(5, 2, Buffer.from("two")); first.close();
  fs.appendFileSync(path.join(dir, "packs/5.index"), "torn"); fs.appendFileSync(path.join(dir, "packs/5.pack"), "half a gro");
  const next = new PackWriter(dir);
  next.add(5, 1, Buffer.from("again")); next.add(5, 3, Buffer.alloc(0)); next.close();
  const packs = new GroupPacks(dir);
  assert.deepEqual([packs.readSync(5, 1), await packs.read(5, 2), packs.readSync(5, 3), packs.readSync(5, 4)], [Buffer.from("again"), Buffer.from("two"), Buffer.alloc(0), undefined]);
  assert.deepEqual([packs.groups(5), packs.groups(6), packs.complete], [[1, 2, 3], [], false]);
  fs.truncateSync(path.join(dir, "packs/5.pack"), 4); // as after a power cut: missing, not wrong
  assert.equal(new GroupPacks(dir).readSync(5, 2), undefined);
  fs.writeFileSync(path.join(dir, "packs/lock"), String(process.ppid));
  assert.throws(() => new PackWriter(dir), /another download/);
});

test("the whole cache in one request: what we read is kept and checked, a second time nothing is asked", { skip }, async (t) => {
  const root = folder(t), files = await whole();
  answer = archive(zlib.gzipSync(await collect(tarball(files))));
  const { all, said } = await run(root);
  assert.equal(all, true, said);
  assert.deepEqual(asked, [`/caches/runescape/2798/${TAR}`]);
  assert.match(said, /25\.9 GB/); assert.match(said, /can't be resumed/); assert.match(said, /1 are not in our version/); assert.match(said, /archive 33 \(1\), archive 54 \(1\)/);
  const store = new GroupStore(root, { install: null, offline: true }), sync = new SyncMirror(root);
  for (const index of KEEP) {
    const { groups } = await source.refTable(index);
    assert.equal(store.held(index).length, groups.size);
    for (const id of [...groups.keys()].slice(0, 20)) { assert.deepEqual(await store.getGroup(index, id), await source.getGroup(index, id)); assert.ok(sync.groupFiles(index, id)); }
  }
  assert.deepEqual(fs.readdirSync(path.join(root, pin)).sort(), ["255", "packs"]);
  const size = fs.statSync(path.join(root, pin, "packs/3.pack")).size, again = await run(root);
  assert.ok(again.all && /already/.test(again.said));
  assert.deepEqual([asked, fs.statSync(path.join(root, pin, "packs/3.pack")).size], [[], size]);
});

test("a connection that breaks: what came is kept, and the next time only the rest is added", { skip }, async (t) => {
  const root = folder(t), tar = zlib.gzipSync(await collect(tarball(await whole()))), packs = path.join(root, pin, "packs");
  const half = tar.length * 0.74 | 0; // in the first of the three archives, after the tables
  answer = (res) => { res.write(tar.subarray(0, half), () => setTimeout(() => res.destroy(), 50)); };
  const broken = await run(root), came = new GroupStore(root, { install: null, offline: true }).held(3).length;
  assert.equal(broken.all, false);
  assert.match(broken.said, /The connection broke/); assert.match(broken.said, /Still missing: .* files/); assert.match(broken.said, /npm run cache again/);
  assert.ok(came > 0 && !fs.existsSync(path.join(packs, "lock")), broken.said);
  await assert.rejects(new GroupStore(root, { install: null, mostSingle: 2000 }).mirror([22]), /did not get to its end/);
  answer = archive(tar);
  const { all, said } = await run(root), { size } = await source.refTable(3).then((t) => t.groups);
  assert.ok(all, said);
  assert.equal(fs.statSync(path.join(packs, "3.index")).size, 16 * size, "no group twice");
});

test("stopped on the way it says so and leaves what is right; a file that is cut off too", { skip }, async (t) => {
  const root = folder(t), tar = zlib.gzipSync(await collect(tarball(await whole()))), stop = new AbortController();
  answer = (res) => { res.write(tar.subarray(0, tar.length * 0.74 | 0)); setTimeout(() => stop.abort(), 300); };
  const stopped = await run(root, { signal: stop.signal });
  assert.ok(!stopped.all && /^Stopped\.$/m.test(stopped.said), stopped.said);
  const file = path.join(root, "half.tar.gz");
  fs.writeFileSync(file, tar.subarray(0, tar.length * 0.4 | 0));
  const cut = await run(root, { file });
  assert.ok(!cut.all && /not all there/.test(cut.said), cut.said);
  assert.deepEqual(asked, []);
  fs.writeFileSync(file, tar);
  assert.equal((await run(root, { file })).all, true);
  assert.match((await run(root, { file: path.join(root, "nothing") })).said, /already/);
  assert.match((await run(folder(t), { file: path.join(root, "nothing") })).said, /no such file/);
});

test("a group with a wrong checksum is not kept; the few that lack are asked for one by one", { skip }, async (t) => {
  const root = folder(t), files = await whole(), bad = files.findIndex(([name]) => name.startsWith("cache/17/")), id = files[bad][0].match(/(\d+)\.dat/)![1];
  files[bad][1] = Buffer.from(files[bad][1]); files[bad][1][20] ^= 1;
  answer = archive(zlib.gzipSync(await collect(tarball(files))));
  const { all, said } = await run(root);
  assert.ok(all && /1 were not the right ones/.test(said), said);
  assert.deepEqual(asked.slice(1), [`/caches/runescape/2798/archives/17/groups/${id}.dat`]);
  // damage on the disk is found by the next run, and a lacking few don't need the whole again
  const { index, pack } = { index: path.join(root, pin, "packs/22.index"), pack: path.join(root, pin, "packs/22.pack") }, entry = fs.readFileSync(index);
  const fd = fs.openSync(pack, "r+"); fs.writeSync(fd, Buffer.alloc(4, 0xff), 0, 4, entry.readUIntBE(10, 6) + 12); fs.closeSync(fd);
  assert.equal((await run(root)).all, true);
  assert.deepEqual(asked, [`/caches/runescape/2798/archives/22/groups/${entry.readUInt32BE(0)}.dat`]);
});

/** A folder with the whole download in it; gives the tarball too. */
async function downloaded(t: TestContext) {
  const root = folder(t), tar = zlib.gzipSync(await collect(tarball(await whole())));
  answer = archive(tar);
  assert.equal((await run(root)).all, true);
  return { root, tar, dir: path.join(root, pin) };
}

test("damaged tables are fetched again, by the download and by the server, and not the whole cache", { skip }, async (t) => {
  const { root, tar, dir } = await downloaded(t), file = path.join(root, "whole.tar.gz"), tables = PINNED_CACHE.tables.map((index) => `/caches/runescape/2798/archives/255/groups/${index}.dat`).toSorted();
  fs.writeFileSync(file, tar);
  const size = fs.statSync(path.join(dir, "packs/3.pack")).size, damage = {
    cut: () => fs.truncateSync(path.join(dir, "255/17.dat"), 100),
    empty: () => fs.truncateSync(path.join(dir, "255/255.dat"), 0),
    gone: () => fs.rmSync(path.join(dir, "255"), { recursive: true }),
  };
  for (const [name, harm] of Object.entries(damage)) {
    harm();
    const single = await run(root);
    assert.ok(single.all && /lists .* are damaged/.test(single.said), `${name}: ${single.said}`);
    assert.deepEqual(asked.toSorted(), tables, name);
    harm();
    const given = await run(root, { file });
    assert.ok(given.all, `${name}: ${given.said}`);
    assert.deepEqual(asked, [], name);
    harm();
    const start = new GroupStore(root, { install: new JagexCache(path.join(root, "no-runescape")), mostSingle: 2000 });
    assert.deepEqual(await start.mirror(KEEP), [], name);
    assert.deepEqual(asked.toSorted(), tables, name);
    assert.ok(new SyncMirror(root).refTable(17));
  }
  assert.equal(fs.statSync(path.join(dir, "packs/3.pack")).size, size, "no group twice");
});

test("a disk that gets full, also at the very last write, is told, and what was not written counts as missing", { skip }, async (t) => {
  const tar = zlib.gzipSync(await collect(tarball(await whole()))), real = fs.writeSync, open = fs.openSync, most = (await Promise.all(KEEP.map(async (index) => (await source.refTable(index)).groups.size)));
  answer = archive(tar);
  for (const [allowed, kept] of [[4, most[0] + most[1]], [5, most[0] + most[1]], [2, most[0]], [0, 0]]) { // two writes for each archive
    const root = folder(t);
    let writes = 0;
    const packs = new Set<number>(), opened = t.mock.method(fs, "openSync", ((...a: Parameters<typeof open>) => { const fd = open(...a); if (/packs.\d+\.(pack|index)$/.test(String(a[0]))) packs.add(fd); else packs.delete(fd); return fd; }) as typeof open);
    const full = t.mock.method(fs, "writeSync", ((...a: Parameters<typeof real>) => { if (packs.has(a[0]) && writes++ >= allowed) throw Object.assign(new Error("ENOSPC: no space left on device, write"), { code: "ENOSPC" }); return real(...a); }) as typeof real);
    const { all, said } = await run(root);
    full.mock.restore(); opened.mock.restore();
    assert.ok(!all && /The disk is full/.test(said) && !/Everything is here/.test(said) && /RS3_CACHE_DIR/.test(said) && !/connection is good/.test(said), said);
    assert.match(said, new RegExp(`^${kept.toLocaleString("en")} files added`, "m"));
    assert.match(said, new RegExp(`Still missing: ${(most.reduce((a, b) => a + b) - kept).toLocaleString("en")} files`));
    assert.equal(KEEP.reduce((sum, index) => sum + new GroupPacks(path.join(root, pin)).groups(index).length, 0), kept);
    assert.ok(!fs.existsSync(path.join(root, pin, "packs/complete")));
    if (allowed === 5) assert.equal((await run(root)).all, true);
  }
});

test("Ctrl+C also stops the looking and the asking for single files", { skip }, async (t) => {
  const { root, dir } = await downloaded(t);
  fs.rmSync(path.join(dir, "packs/22.index"));
  const stop = new AbortController(), count = (await source.refTable(22)).groups.size;
  let given = 0;
  answer = (res) => { if (++given === 20) stop.abort(); res.writeHead(429, { "retry-after": "60" }).end(); if (given > 40) throw new Error("it goes on"); };
  setTimeout(() => stop.abort(), 1500); // all of them wait for a minute by then
  const begun = performance.now(), single = await run(root, { signal: stop.signal });
  assert.ok(!single.all && /^Stopped\./m.test(single.said) && performance.now() - begun < 20_000, single.said);
  assert.ok(asked.length < 40 && asked.length < count, String(asked.length));
  const looking = await run(root, { signal: AbortSignal.abort() });
  assert.ok(!looking.all && /^Stopped\./m.test(looking.said), looking.said);
  assert.deepEqual(asked, []);
});

test("a damaged group in a pack is fetched again when the server starts", { skip }, async (t) => {
  const { root, dir } = await downloaded(t), entry = fs.readFileSync(path.join(dir, "packs/22.index")), id = entry.readUInt32BE(0);
  const fd = fs.openSync(path.join(dir, "packs/22.pack"), "r+"); fs.writeSync(fd, Buffer.alloc(4, 0xff), 0, 4, entry.readUIntBE(10, 6) + 12); fs.closeSync(fd);
  asked.length = 0;
  assert.deepEqual(await new GroupStore(root, { install: null, mostSingle: 2000 }).mirror(KEEP), []);
  assert.deepEqual(asked, [`/caches/runescape/2798/archives/22/groups/${id}.dat`]);
  assert.ok(new SyncMirror(root).groupFiles(22, id));
});

test("too little room, an archive that is away and another cache are told, and nothing is kept", { skip }, async (t) => {
  const root = folder(t);
  const small = await run(root, { free: () => 5e9 });
  assert.ok(!small.all && /not enough room/.test(small.said) && /Free: 5\.0 GB/.test(small.said));
  assert.deepEqual([asked, fs.readdirSync(root)], [[], []]);
  answer = (res) => res.writeHead(503).end();
  assert.match((await run(root)).said, /OpenRS2 answers 503/);
  answer = archive(zlib.gzipSync(await collect(tarball((await whole()).slice(1)))));
  assert.match((await run(root)).said, /tables of OpenRS2 2798 are not the pinned ones/);
  assert.equal(new GroupStore(root, { install: null, offline: true }).held(3).length, 0);
});

test("the server without any files says what to do and asks nobody", async (t) => {
  const env = { ...process.env, RS3_OPENRS2_URL: undefined, RS3_CACHE_DIR: folder(t), RS3_JAGEX_DIR: path.join(os.tmpdir(), "no-runescape-here"), RS3_PLAYERS_DIR: path.join(folder(t), "players"), RS3_PORT: "0" };
  const guard = "data:text/javascript,globalThis.fetch=()=>{console.log('ASKED');process.exit(9)}";
  const { code, text } = await new Promise<{ code: unknown; text: string }>((r) => execFile(process.execPath, ["--import", guard, path.resolve(import.meta.dirname, "../../packages/rs3-server/src/main.ts")], { env }, (e, out, err) => r({ code: e?.code, text: out + err })));
  assert.equal(code, 1, text);
  assert.match(text, /Install RuneScape/); assert.match(text, /npm run cache/); assert.doesNotMatch(text, /ASKED|\n\s+at /);
});
