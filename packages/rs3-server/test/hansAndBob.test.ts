// Hans and Bob of Lumbridge: what they say, and what it depends on.
import test from "node:test";
import assert from "node:assert/strict";
import { of, options } from "./island.ts";
import { playWorld } from "./playWorld.ts";

const HANS = 0, BOB = 519;
const NEWS = "Is there any news from the castle?", BYE = "I'll let you walk on.", WOOD = "What do you think of my woodcutting?";

test("Hans remembers who he has met, and tells of the kitchen before, during and after Cook's Assistant", options, async () => {
  const { world, enter } = await playWorld({ start: { x: 3219, y: 3221, plane: 0 } }), me = await enter("Ann"), { player } = me, quest = world.content.quests.get(257)!;
  await me.npc(HANS);
  player.interrupt(); // walks off at the first page
  me.heard();
  await me.npc(HANS); await me.talk(NEWS, BYE);
  let said = me.heard();
  assert.match(said, /don't think we have met/, "not met yet: the first page was not read to its end");
  assert.match(said, /Look in on the Cook/);

  assert.ok(quest.start(player));
  await me.npc(HANS); await me.talk(NEWS, BYE);
  said = me.heard();
  assert.match(said, /There you are again/);
  assert.match(said, /keeps looking out of the window/);

  quest.finish(player);
  await me.npc(HANS); await me.talk(NEWS, "How long have you been here?", "Who lives here?", BYE);
  assert.match(me.heard(), /got his cake/);

  await me.npc(HANS); await me.talk(NEWS); // walks off from the second choice
  player.interrupt(); await me.npc(HANS); // and can begin again
  assert.ok(player.screen.isOpen(1184));
});

test("Hans has no capes to sell, and Examine answers", options, async () => {
  const { enter } = await playWorld({ start: { x: 3219, y: 3221, plane: 0 } }), me = await enter("Ann");
  await me.npc(HANS, "Buy veteran capes"); await me.talk();
  assert.match(me.heard(), /tailor has not sent me any/);
  assert.equal(me.player.backpack.free, 28);
  me.news(); await me.examineNpc(HANS);
  assert.equal(of(me.news(), "message").length, 1);
});

test("Bob judges the player's woodcutting by its level, opens his shop when asked, and finds nothing to mend", options, async () => {
  const { enter } = await playWorld({ start: { x: 3229, y: 3203, plane: 0 } }), me = await enter("Ann"), { player } = me;
  await me.npc(BOB);
  assert.deepEqual(await me.talk(WOOD), [`Can I see what you sell?|${WOOD}|Can you repair my things?|Goodbye.`]);
  assert.match(me.heard(), /hands are still soft/);
  player.skills.addXp("woodcutting", 5000);
  await me.npc(BOB); await me.talk(WOOD);
  assert.match(me.heard(), /knows a tree from a fence post/);
  await me.npc(BOB); await me.talk("Can you repair my things?");
  assert.match(me.heard(), /nothing on you that needs mending/);
  const worn = [...Array(60000).keys()].find((id) => player.world.data.item(id)?.params[3383])!;
  player.backpack.add(worn);
  await me.npc(BOB, "Repair-all"); await me.talk();
  assert.match(me.heard(), /can't mend it for you yet/);
  assert.equal(player.backpack.count(worn), 1);
  await me.npc(BOB); await me.talk("Can I see what you sell?");
  assert.ok(player.screen.isOpen(1265));
  await me.npc(BOB); await me.talk("Goodbye.");
  assert.match(me.heard(), /Mind the axes/);
});
