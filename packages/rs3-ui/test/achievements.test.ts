import { test } from "node:test";
import assert from "node:assert/strict";
import { Achievements } from "../src/hud/achievements.ts";
import { PlayerState } from "../src/hud/playerState.ts";
import type { Vars } from "../src/hud/vars.ts";

/** opcode 13: one requirement on a varp, of group 0; opcode 15: one on another achievement */
const byVarp = (varp: number, value: number) => [13, 1, 0, 0, value, 0, 0, 1, varp >> 8, varp & 255];
const byAchievement = (id: number) => [15, 1, 0, id >> 8, id & 255];
const DONE = -2;

test("achievements count what they ask for, in other achievements too", () => {
  const files = [[...byVarp(300, 4), 5, 10, 0], [...byAchievement(0), 5, 3, 0]].map((bytes) => Uint8Array.from(bytes)), varps = new Map<number, number>();
  const all = new Achievements({ fileById: (_: number, id: number) => files[id], groupFiles: (_: number, group: number) => new Map(group ? [] : files.entries()) } as never, { get: (_: number, id: number) => varps.get(id) ?? 0 } as unknown as Vars, new PlayerState(), () => false);
  varps.set(300, 1);
  assert.deepEqual([all.state(0), all.state(1), all.progress(0), all.score()], [2500, 2500, [-1, -1], 0]);
  varps.set(300, 4);
  assert.deepEqual([all.state(0), all.state(1), all.score()], [DONE, DONE, 13]);
});
