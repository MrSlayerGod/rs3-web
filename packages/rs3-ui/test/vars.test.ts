import { test } from "node:test";
import assert from "node:assert/strict";
import { Vars } from "../src/hud/vars.ts";

const PLAYER = 0;

test("listeners are told of a variable the server sends again, but not of one a script leaves the same", () => {
  const vars = new Vars({ fileById: () => undefined } as never), { player } = vars.changes;
  vars.hear(8740, 0);
  assert.ok(player.concern([8740], 0));
  const seen = player.clock;
  vars.set(PLAYER, 8740, vars.get(PLAYER, 8740));
  assert.equal(player.clock, seen);
  vars.hear(8740, 0);
  assert.ok(player.concern([8740], seen));
});

test("the server is told once what scripts did with the variables it keeps, and not what it said itself", () => {
  const CLIENT = 2, KEPT = 5, FORGOTTEN = 6, keptByServer = new Uint8Array([3, 0, 4, 2, 0]);
  const vars = new Vars({ fileById: () => undefined, file: (_: number, group: number, id: number) => (group === 62 && id === KEPT ? keptByServer : undefined) } as never);
  vars.hearClient(KEPT, 1);
  assert.deepEqual(vars.takeUntold(), []);
  vars.set(CLIENT, KEPT, 2);
  vars.set(CLIENT, FORGOTTEN, 2);
  assert.deepEqual(vars.takeUntold(), [{ id: KEPT, value: 2 }]);
  assert.deepEqual(vars.takeUntold(), []);
});

test("a varbit can be read from an item's own variables", () => {
  const ITEM = 5, bits: Record<number, [number, number, number]> = { 43222: [1, 0, 15], 43223: [1, 16, 31], 43224: [2, 0, 30], 43225: [3, 0, 15] }; // as in the cache
  const file = (_: number, group: number, id: number) => { const [variable, from, to] = bits[id]; return group === 69 ? Uint8Array.of(1, ITEM, 0, variable, 2, from, to, 0) : undefined; };
  const vars = new Vars({ file } as never), unfinished = [0, (143 << 16) | 1, 86, (6 << 16) | 266]; // as recorded
  assert.deepEqual([43222, 43223, 43224, 43225].map((bit) => vars.bitOf(bit, unfinished)), [1, 143, 86, 266]);
  assert.equal(vars.bitOf(43223, []), 0);
});

test("what scripts choose for this computer starts at -1 and comes back the next time", () => {
  const CLIENT = 2, HERE = 7, made = () => new Vars({ fileById: () => undefined, file: (_: number, group: number, id: number) => (group === 62 && id === HERE ? new Uint8Array([3, 0, 4, 1, 0]) : undefined) } as never);
  const vars = made();
  let told = 0;
  vars.onKept = () => { told++; };
  assert.equal(vars.get(CLIENT, HERE), -1);
  vars.set(CLIENT, HERE, 33);
  assert.equal(told, 1);
  const later = made();
  later.remember(vars.kept);
  assert.equal(later.get(CLIENT, HERE), 33);
});
