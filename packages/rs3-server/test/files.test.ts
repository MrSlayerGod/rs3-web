import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { backUp, keepBackups } from "../src/backups.ts";
import { writeSafely } from "../src/files.ts";
import { hasOlder, savesIn, VERSION, type Saves } from "../src/saves.ts";
import { WalkMap } from "../../rs3-collision/src/walkMap.ts";
import { World, type Session } from "../src/world.ts";

function folder(t: TestContext) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rs3-files-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const ground = { map: new WalkMap(), loadAround() {}, ready: () => true, config: () => undefined };
const session = (): Session => ({ send() {}, replaced() {}, refuse() {}, loggedOut() {} });

test("a file that something holds for a moment is written all the same; one that stays held keeps its old text", (t) => {
  const file = path.join(folder(t), "a.json"), { renameSync } = fs;
  let held = 3;
  t.mock.method(fs, "renameSync", (from: string, to: string) => { if (held-- > 0) throw Object.assign(new Error("held"), { code: "EPERM" }); renameSync(from, to); });
  writeSafely(file, "one");
  assert.equal(fs.readFileSync(file, "utf8"), "one");
  held = Infinity;
  assert.throws(() => writeSafely(file, "two"), /held/);
  assert.equal(fs.readFileSync(file, "utf8"), "one");
});

test("a save that says the same as before is not written again", (t) => {
  const dir = folder(t), world = new World(ground, { saves: savesIn(dir) }), file = path.join(dir, "player-ann.json");
  world.enter("Ann", session()); world.tick(); world.saveAll();
  fs.writeFileSync(file, "touched"); world.saveAll();
  assert.equal(fs.readFileSync(file, "utf8"), "touched");
  world.online[0].x++; world.saveAll();
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).player.x, world.online[0].x);
});

test("everyone is saved about every ten seconds", (t) => {
  const dir = folder(t), world = new World(ground, { saves: savesIn(dir) });
  world.enter("Ann", session());
  for (let i = 0; i < 17; i++) world.tick();
  assert.deepEqual(fs.readdirSync(dir), ["player-ann.json"]);
});

test("who leaves while the disk is full comes back as they left, and is saved once it has room", (t) => {
  t.mock.method(console, "error", () => {});
  let full = true;
  const disk = savesIn(folder(t)), saves: Saves = { ...disk, save(...players) { if (full) throw new Error("disk full"); disk.save(...players); } };
  const world = new World(ground, { saves }), first = session();
  world.enter("Ann", first); world.tick();
  world.online[0].x += 7; const { x } = world.online[0];
  world.leave(first); world.tick();
  assert.deepEqual([world.online.length, disk.load("Ann"), world.characters()[0].account], [0, null, "Ann"]);
  world.enter("ann", session()); world.tick();
  assert.equal(world.online[0].x, x);
  full = false; world.saveAll();
  assert.equal(disk.load("Ann")?.x, x);
});

test("two who are saved together are both as before or both as after, wherever the power goes", (t) => {
  const { renameSync, rmSync } = fs, off = new Error("off"), x = (saves: Saves) => ["Ann", "Bob"].map((name) => saves.load(name)!.x);
  let steps = 0, last = Infinity;
  const step = () => { if (++steps > last) throw off; };
  t.mock.method(fs, "renameSync", (from: string, to: string) => { step(); renameSync(from, to); });
  t.mock.method(fs, "rmSync", (...o: Parameters<typeof rmSync>) => { if (String(o[0]).endsWith("together.json")) step(); rmSync(...o); });
  const seen = new Set<string>();
  for (let after = 0; after < 5; after++) {
    last = Infinity;
    const dir = folder(t), saves = savesIn(dir), world = new World(ground, { saves });
    for (const name of ["Ann", "Bob"]) world.enter(name, session());
    world.tick(); world.online.forEach((p) => { p.x = 1; }); world.saveAll();
    const players = world.online.map((p) => ({ ...p.saved, x: 2 }));
    steps = 0; last = after;
    if (after < 4) assert.throws(() => saves.save(...players), off); else saves.save(...players);
    last = Infinity;
    const now = x(savesIn(dir)); // as at the next start
    assert.equal(now[0], now[1], `power off after ${after} steps`);
    assert.ok(!fs.existsSync(path.join(dir, "together.json")));
    seen.add(now.join());
  }
  assert.deepEqual([...seen], ["1,1", "2,2"]);
});

test("a file that stays held keeps none of the others from being saved, and an old pair never comes back over what is newer", (t) => {
  t.mock.method(console, "error", () => {});
  const dir = folder(t), saves = savesIn(dir), world = new World(ground, { saves }), { renameSync } = fs, all = () => world.online.map((p) => savesIn(dir).load(p.name)?.x);
  for (const name of ["Ann", "Bob", "Cat"]) world.enter(name, session());
  world.tick(); world.online.forEach((p) => { p.x = 1; }); world.saveAll();
  let held = true;
  t.mock.method(fs, "renameSync", (from: string, to: string) => { if (held && to.endsWith("player-bob.json")) throw new Error("held"); renameSync(from, to); });
  world.online.forEach((p) => { p.x = 2; }); world.saveAll();
  world.online.forEach((p) => { p.x = 3; }); world.saveAll();
  const onDisk = (name: string) => JSON.parse(fs.readFileSync(path.join(dir, `player-${name}.json`), "utf8")).player.x;
  assert.deepEqual(["ann", "bob", "cat"].map(onDisk), [3, 1, 3]);
  assert.throws(() => savesIn(dir), /held/, "who starts then would begin with half of it");
  held = false;
  assert.deepEqual(all(), [3, 3, 3]);
});

test("one backup a day, for two weeks", (t) => {
  const dir = folder(t), players = path.join(dir, "players"), into = path.join(dir, "backups");
  fs.mkdirSync(players);
  const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}`;
  for (let n = 1; n <= 16; n++) { fs.writeFileSync(path.join(players, "a"), `${n}`); backUp([players, path.join(dir, "accounts")], into, day(n)); }
  fs.writeFileSync(path.join(players, "a"), "later"); backUp([players], into, day(16));
  assert.deepEqual(fs.readdirSync(into), Array.from({ length: 14 }, (_, i) => day(i + 3)));
  assert.equal(fs.readFileSync(path.join(into, day(16), "players/a"), "utf8"), "16");
});

test("a save of version 3 goes on, is told apart, and once saved anew a server that only knows 3 refuses it", (t) => {
  const dir = folder(t), players = path.join(dir, "players"), saves = savesIn(players), world = new World(ground, { saves }), file = path.join(players, "player-ann.json"), version = () => JSON.parse(fs.readFileSync(file, "utf8")).version;
  assert.equal(hasOlder(players), false, "nobody has played yet");
  world.enter("Ann", session()); world.tick(); world.online[0].x += 3; world.saveAll();
  const { player } = JSON.parse(fs.readFileSync(file, "utf8")), { 676: _held, 930: _overflow, 90: _offer, ...containers } = player.containers;
  assert.deepEqual([version(), hasOlder(players)], [VERSION, false]);
  fs.writeFileSync(file, JSON.stringify({ version: 3, player: { ...player, containers } }));
  assert.equal(hasOlder(players), true);
  const into = path.join(dir, "backups");
  for (let i = 0; i < 2; i++) keepBackups([players], into, "before-version-4");
  assert.equal(fs.readdirSync(into).length, 2);
  const next = new World(ground, { saves: savesIn(players) });
  next.enter("Ann", session()); next.tick();
  assert.equal(next.online[0].x, player.x);
  next.saveAll();
  assert.ok(version() === VERSION && VERSION > 3);
  assert.equal(JSON.parse(fs.readFileSync(path.join(into, "before-version-4/players/player-ann.json"), "utf8")).version, 3);
});
