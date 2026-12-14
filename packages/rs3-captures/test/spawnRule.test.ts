// What a recording proves about who is in the world (tools/spawns/captures.ts), on recordings written here: none of a real game is needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PINNED_CACHE } from "../../../cache-service/src/pin.ts";
import { parseTranscript, partsOf } from "../src/transcript.ts";

const root = path.resolve(import.meta.dirname, "../../.."), skip = !fs.existsSync(path.join(root, ".local/cache")) && "no cache on this machine";
const GOBLIN = 4261, OAK = 30071, GUARD = 30029, FREE = 81, MEMBERS = 56, { major, minor } = PINNED_CACHE.build;
type Seen = [index: number, id: number, x: number, y: number, plane?: number];
/** Somebody stands on a tile for so many ticks and sees these. */
const recording = (world: number, at: string, npcs: readonly Seen[], ticks = 1, more = "") => `------------------
Header information
game: RuneScape 3
version: ${major}.${minor}
world: ${world}, host: example
local player index: 7
-------------------
[0]
    [player_info]
        [idle] player=(index=7, name=Someone, coord=(${at}, 0))
    [npc_info_v2]
${npcs.map(([index, id, x, y, plane = 0]) => `        [add] npc=(index=${index}, id=somebody (${id}), coord=(${x}, ${y}, ${plane})), spawnangle=south\n`).join("")}${more}${ticks > 1 ? `[${ticks - 1}]\n    [npc_info_v2]\n` : ""}`;

async function spawnsOf(...recordings: string[]) {
  const { fromCaptures } = await import("../../../tools/spawns/captures.ts"), dir = fs.mkdtempSync(path.join(os.tmpdir(), "rs3-spawns-")), { log } = console;
  recordings.forEach((text, i) => fs.writeFileSync(path.join(dir, `2026010${i + 1}T000000-test.txt`), text));
  console.log = () => {};
  try { return fromCaptures([dir]); } finally { console.log = log; fs.rmSync(dir, { recursive: true }); }
}
const ids = ({ spawns }: Awaited<ReturnType<typeof spawnsOf>>) => spawns.map((s) => s.id).sort((a, b) => a - b);

test("a free world proves nobody's absence but that of who exists there", { skip }, async () => {
  const both: Seen[] = [[1, GOBLIN, 3290, 3550], [2, OAK, 3295, 3550]], first = recording(MEMBERS, "3290, 3545", both), farGoblin: Seen[] = [[1, GOBLIN, 3290, 3545]];
  assert.deepEqual(ids(await spawnsOf(first, recording(FREE, "3290, 3545", []))), [GOBLIN, OAK], "nobody is known to be on free worlds");
  const later = await spawnsOf(first, recording(FREE, "3290, 3545", farGoblin));
  assert.deepEqual(ids(later), [GOBLIN, OAK]);
  assert.equal(later.spawns.find((s) => s.id === GOBLIN)!.y, 3545, "the later one of who does exist there");
  assert.ok(later.seen.has("3290,3550,0"), "the members' recording saw the tile");
  assert.ok(!(await spawnsOf(recording(FREE, "3290, 3545", []))).seen.has("3290,3550,0"), "a free one alone is no proof");
  assert.ok((await spawnsOf(recording(FREE, "3290, 3545", []))).seenAtAll.has("3290,3550,0"));
  assert.deepEqual(ids(await spawnsOf(first, recording(MEMBERS, "3290, 3545", farGoblin))), [GOBLIN], "a members' world without the oak: it is gone");
});

test("who was watched for long and never took a step stands still; who was seen for a moment may walk", { skip }, async () => {
  const guard: Seen[] = [[1, GUARD, 3290, 3550]], walks = "[1]\n    [npc_info_v2]\n        [walk] npc=(index=1, id=somebody (30029), coord=(3290, 3550, 0)), newcoord=(3291, 3550, 0), step=east\n";
  assert.deepEqual([...(await spawnsOf(recording(MEMBERS, "3290, 3545", guard, 400))).still], [GUARD]);
  assert.deepEqual([...(await spawnsOf(recording(MEMBERS, "3290, 3545", guard, 100))).still], []);
  assert.deepEqual([...(await spawnsOf(recording(MEMBERS, "3290, 3545", guard, 400, walks))).still], []);
});

test("who walks and may have been out of view is not gone, and who is seen again is not doubled", { skip }, async () => {
  const step = (index: number, from: number, to: number) => `        [walk] npc=(index=${index}, id=somebody (${GOBLIN}), coord=(${from}, 3550, 0)), newcoord=(${to}, 3550, 0), step=east\n`;
  const two = recording(MEMBERS, "3290, 3545", [[1, GOBLIN, 3290, 3550], [2, GOBLIN, 3298, 3550]], 1, `[1]\n    [npc_info_v2]\n${step(1, 3290, 3296)}${step(2, 3298, 3304)}`);
  const after = async (world: number, at: string, npcs: Seen[]) => (await spawnsOf(two, recording(world, at, npcs))).spawns.map((s) => s.x).sort((a, b) => a - b);
  const [a, b] = await after(MEMBERS, "3600, 3600", []);
  assert.ok(a < b && b - a === 8, `${a}, ${b}`);
  assert.deepEqual(await after(MEMBERS, "3290, 3545", []), [], "all they walk was in view");
  assert.deepEqual(await after(MEMBERS, "3294, 3520", []), [a, b], "only a part of it was");
  assert.deepEqual(await after(MEMBERS, "3294, 3520", [[1, GOBLIN, 3291, 3550]]), [3291, b], "one was seen again, the other may be outside");
  assert.deepEqual(await after(MEMBERS, "3294, 3520", [[2, GOBLIN, 3295, 3550]]), [a, 3295], "its index says which one");
  assert.deepEqual(await after(FREE, "3294, 3520", [[901, GOBLIN, 3295, 3550]]), [a, 3295].sort((x, y) => x - y), "a free world has other indices: the nearest");
});

test("a fishing spot that a short look didn't show is on another of its tiles", { skip }, async () => {
  const BAIT = 33056, NET = 33055, AT = "3256, 3170", moves = `[1]\n    [npc_info_v2]\n        [del] npc=(index=1, id=spot (${BAIT}), coord=(3255, 3163, 0))\n        [add] npc=(index=1, id=spot (${BAIT}), coord=(3257, 3159, 0)), spawnangle=south\n`;
  const first = recording(MEMBERS, AT, [[1, BAIT, 3255, 3163]], 1, moves), net: Seen[] = [[2, NET, 3255, 3163]];
  const { spawns } = await spawnsOf(first, recording(MEMBERS, AT, net, 30));
  assert.deepEqual(spawns.map((s) => [s.id, s.x, s.y]).sort(), [[NET, 3255, 3163], [BAIT, 3257, 3159]], "and not where the other one was seen");
  assert.deepEqual(ids(await spawnsOf(first, recording(MEMBERS, AT, net, 300))), [NET], "unless somebody looked for long");
  assert.deepEqual(ids(await spawnsOf(first, recording(MEMBERS, AT, [[1, BAIT, 3257, 3159]], 30))), [BAIT], "one seen again is one");
});

test("the ticks somebody was in view count until they leave it", () => {
  const text = recording(MEMBERS, "3290, 3545", [[1, GUARD, 3290, 3550], [2, GOBLIN, 3291, 3550]], 1, "[40]\n    [npc_info_v2]\n        [del] npc=(index=2, id=somebody (4261), coord=(3291, 3550, 0))\n[99]\n    [npc_info_v2]\n");
  const watched = Object.fromEntries(parseTranscript(text).npcs.map((n) => [n.id, n.watched]));
  assert.ok(Math.abs(watched[GUARD] - 100) <= 1 && Math.abs(watched[GOBLIN] - 40) <= 1, JSON.stringify(watched));
});

test("a part of a recording in a copy of the map is left out, and what came after it is whole by itself", () => {
  const walk = (tick: number, at: string, npcs: string) => `[${tick}]\n    [player_info]\n        [idle] player=(index=7, name=Someone, coord=(${at}, 0))\n    [npc_info_v2]\n${npcs}`;
  const npc = (kind: string, index: number, at: string) => `        [${kind}] npc=(index=${index}, id=somebody (${index}), coord=(${at}, 0)), spawnangle=south\n`;
  const [header] = recording(MEMBERS, "1, 1", []).split("[0]");
  const text = header + walk(0, "3200, 3200", npc("add", 1, "3201, 3200")) + walk(9, "3200, 3200", npc("del", 1, "3201, 3200") + npc("add", 2, "3205, 3200")) + walk(20, "3200, 3200", npc("del", 2, "3205, 3200") + npc("add", 1, "3201, 3200")) + walk(30, "5300, 9000", npc("add", 3, "5301, 9000"));
  const parts = partsOf(text, (tick, at) => (tick < 9 || tick > 19) && at!.x < 5000).map(parseTranscript);
  assert.deepEqual(parts.map(({ world, npcs }) => [world, npcs.map((n) => [n.id, n.home])]), [[MEMBERS, [[1, null]]], [MEMBERS, [[1, null]]]], "nobody of the copy, also not by leaving it, and nobody came back from death");
});
