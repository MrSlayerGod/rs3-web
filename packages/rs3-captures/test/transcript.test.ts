import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseTranscript, TEMPORARY_INDEX_MIN, isNearIndexBoundary, coverage, spawnOf } from "../src/transcript.ts";

// A hand-written transcript in RSProx's layout (no real capture data).
const SAMPLE = `------------------
Header information
game: RuneScape 3
version: 952.1
world: 1, host: example
local player index: 7
-------------------
[0]
    [varp_small] varp=x (1), value=0
    [player_info]
        [idle] player=(index=7, name=Someone, coord=(3200, 3200, 0))
    [npc_info_v2]
        [add] npc=(index=100, id=man (3), coord=(3210, 3205, 0)), spawnangle=south
        [add] npc=(index=101, id=duck (46), coord=(3190, 3190, 0)), spawnangle=east
        [add] npc=(index=105, id=cook (278), coord=(3207, 3214, 1)), spawnangle=north
        [add] npc=(index=40000, id=pet (999), coord=(3201, 3201, 0)), spawnangle=west
[1]
    [player_info]
        [walk] player=(index=7, name=Someone, coord=(3200, 3200, 0)), newcoord=(3201, 3200, 0), step=east
    [npc_info_v2]
        [crawl] npc=(index=101, id=duck (46), coord=(3190, 3190, 0)), newcoord=(3189, 3190, 0), step=west
[2]
    [npc_info_v2]
        [walk] npc=(index=101, id=duck (46), coord=(3189, 3190, 0)), newcoord=(3186, 3192, 0), step=west
        [add] npc=(index=102, id=rat (47), coord=(3233, 3200, 0)), spawnangle=north
`;

test("transcript: header, player path, NPC observations", () => {
  const c = parseTranscript(SAMPLE);
  assert.deepEqual(c.build, { major: 952, minor: 1 });
  assert.equal(c.world, 1);
  assert.equal(c.ticks, 3);
  assert.deepEqual(c.path.map((p) => [p.tick, p.x, p.y]), [[0, 3200, 3200], [1, 3201, 3200]]);
  assert.equal(c.npcs.length, 5);
  const duck = c.npcs.find((n) => n.id === 46)!;
  assert.equal(duck.spawnAngle, "east");
  assert.equal(duck.moved, true);
  assert.deepEqual([duck.min.x, duck.max.x, duck.min.y, duck.max.y], [3186, 3190, 3190, 3192]);
  assert.deepEqual(spawnOf(duck), { x: 3188, y: 3191, plane: 0, walk: 2 });
  assert.deepEqual(spawnOf(c.npcs.find((n) => n.id === 3)!), { x: 3210, y: 3205, plane: 0, walk: 0 });
  assert.equal(JSON.stringify(c).includes("Someone"), false, "no player names in the result");
});

test("transcript: one that appears amid the view, looking south, came back on its spawn tile", () => {
  const me = (tick: number) => `[${tick}]\n    [player_info]\n        [idle] player=(index=7, name=Someone, coord=(3200, 3200, 0))\n    [npc_info_v2]\n`;
  const add = (index: number, x: number, angle: string) => `        [add] npc=(index=${index}, id=goblin (47), coord=(${x}, 3200, 0)), spawnangle=${angle}\n`;
  const { npcs } = parseTranscript(SAMPLE + me(3) + add(200, 3205, "south") + me(9) + add(201, 3206, "south") + add(202, 3207, "west") + add(203, 3231, "south")
    + "        [walk] npc=(index=201, id=goblin (47), coord=(3206, 3200, 0)), newcoord=(3208, 3200, 0), step=east\n");
  assert.deepEqual([200, 201, 202, 203].map((index) => npcs.find((n) => n.index === index)!.home), [null, { x: 3206, y: 3200, plane: 0 }, null, null]);
  assert.deepEqual(spawnOf(npcs.find((n) => n.index === 201)!), { x: 3206, y: 3200, plane: 0, walk: 2 });
});

test("transcript: temporary NPCs have indices from 32768", () => {
  const c = parseTranscript(SAMPLE);
  assert.deepEqual(c.npcs.filter((n) => n.index < TEMPORARY_INDEX_MIN).map((n) => n.id).sort((a, b) => a - b), [3, 46, 47, 278]);
});

test("transcript: coverage is a radius-32 square around the path", () => {
  const cov = coverage([{ x: 0, y: 0, plane: 0, tick: 0 }, { x: 4, y: 0, plane: 0, tick: 1 }]);
  assert.equal(cov.size, (32 * 2 + 1 + 4) * (32 * 2 + 1));
  assert.ok(cov.has("36,32") && cov.has("-32,-32") && !cov.has("37,0") && !cov.has("0,33"));
});

// The project owner's own captures stay outside the repository; this runs only where they are.
const OWN = path.join(os.homedir(), ".rsprox", "binary", "RuneScape 3", "R01.txt");
test("first capture (Lumbridge to the swamp, 952.1)", { skip: !fs.existsSync(OWN) && "capture not on this machine" }, () => {
  const c = parseTranscript(fs.readFileSync(OWN, "utf8"));
  assert.deepEqual(c.build, { major: 952, minor: 1 });
  const stat = c.npcs.filter((n) => n.index < TEMPORARY_INDEX_MIN);
  assert.equal(c.npcs.filter((n) => isNearIndexBoundary(n.index)).length, 0);
  assert.equal(c.npcs.length - stat.length, 15);
  assert.equal(stat.length, 209);
});
