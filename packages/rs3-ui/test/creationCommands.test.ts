import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultLook } from "../../rs3-formats/src/playerDesign.ts";
import { WearSlot, type PlayerLook } from "../../rs3-formats/src/playerLook.ts";
import type { Cs2Vm } from "../src/cs2vm.ts";
import { creationCommands } from "../src/hud/creationCommands.ts";

function run(player: { look: PlayerLook | null }, name: string, ...args: number[]) {
  const stack = [...args];
  creationCommands(player).get(name)!({ popInt: () => stack.pop()!, pushInt: (value: number) => stack.push(value) } as unknown as Cs2Vm, {} as never);
  return stack;
}

test("a choice dresses the player at once, and the look from the server stays as it was", () => {
  const sent = defaultLook(), player = { look: sent };
  run(player, "baseidkit", 0, 97);
  run(player, "basecolour", 1, 101);
  run(player, "basecolour", 6, 3); // no part of ours
  run(player, "setobj", WearSlot.Neck, 19713);
  assert.deepEqual(player.look.slots[WearSlot.Hair], { kit: 97 });
  assert.deepEqual(player.look.slots[WearSlot.Neck], { item: 19713 });
  assert.equal(player.look.colours.body, 101);
  assert.equal(player.look.colours.hair, sent.colours.hair);
  assert.deepEqual(sent, defaultLook());
});

test("gender, and parts of a woman", () => {
  const player = { look: defaultLook() };
  assert.deepEqual(run(player, "gender"), [0]);
  run(player, "setgender", 1);
  assert.deepEqual(run(player, "gender"), [1]);
  run(player, "baseidkit", 9, 56);
  assert.deepEqual(player.look.slots[WearSlot.Body], { kit: 56 });
});

test("before the server has sent a look there is nothing to dress", () => {
  const player = { look: null };
  run(player, "baseidkit", 0, 97);
  assert.equal(player.look, null);
  assert.deepEqual(run(player, "gender"), [0]);
});
