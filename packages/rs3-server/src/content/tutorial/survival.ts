import type { Player } from "../../player.ts";
import { gather } from "../../gathering.ts";
import { hasTool, onToolbelt } from "../../toolbelt.ts";
import { COOKING, FIRST } from "../skills/cooking.ts";
import { light, LOGS } from "../skills/firemaking.ts";
import { chop } from "../skills/woodcutting.ts";
import { showPanel, type GuidePanel } from "../guidePanel.ts";
import { Item, Person, Thing } from "./ids.ts";
import type { Tutorial } from "./index.ts";
import { bringUp, go, guide, guided, notYet, provide, stepOf } from "./progress.ts";
import { door, hideControls } from "./scenery.ts";

/** Varbit: whether the player has seen how a dialogue goes on. */
const FIRST_DIALOGUE = 45889, SHOWN = 1, KNOWN = 2;
export const MINIMAP_PANEL: GuidePanel = { row: 2522, pages: [{ row: 2523, ok: true, at: "1465:0" }] };
/** Ticks until the one fish (T202 to T208) and the one log (T238 to T244); elsewhere tries come every 4. Both come for certain: for the fish that is the game's own rule (wiki Update:December 2nd Mega-Patch Notes, revision 37325537), for the log it is what the recording has. */
const FIRST_TRY = 6, NET_FISH = 24930;
/** A tree falls after its one log, and is back after 9 ticks (T244 to T253), long before others. */
const TREES = { kind: "tree", stump: (id: number) => id + 8, canopy: 1, gone: 9 };
/** The fire is one of the island's own; it went out after 119 ticks (T266 to T385) and no ashes were seen. */
const FIRE = { fire: Thing.fire, ticks: 119, ashes: false };
/** Cooking gives this much more here (T280: 50 instead of 30; T348: 20 and then 40), and nothing burns. */
export const EXTRA_XP = 20;
const SHRIMP_XP = 30, ORDINARY_LOGS = 1511;

/** Steps 0 to 32: the guide in the house, and fishing, chopping, making a fire and cooking with the survival expert. */
export function survival({ game, texts }: Tutorial) {
  game.onTalk(Person.guide, guided(async (player) => {
    if (stepOf(player) === 0) {
      await firstPage(player);
      await texts.say(player, "tut6_guide@0", 2);
      go(player, 4, 3899);
    }
    await texts.say(player, "tut6_guide@0", 3);
  }));
  /** The first dialogue of all: what to click blinks. */
  async function firstPage(player: Player) {
    const { screen, vars } = player;
    vars.setBit(FIRST_DIALOGUE, SHOWN);
    screen.highlight("1184:15", "1191:15");
    try {
      await texts.say(player, "tut6_guide@0", 1);
      vars.setBit(FIRST_DIALOGUE, KNOWN);
    } finally { screen.highlight(); }
  }
  door(game, { open: { [Thing.guideDoor]: Thing.openDoor }, from: 4, to: 8, objective: 3900 });

  // --- the survival expert; she goes on where the player left

  game.onTalk(Person.survival, guided(async (player) => {
    const say = (conversation: string, ...pages: number[]) => texts.say(player, conversation, ...pages);
    if (stepOf(player) === 8) {
      await say("tut6_survival@8", 1);
      go(player, 10, 3901);
      bringUp(player, "skills");
    }
    if (stepOf(player) === 10) {
      await say("tut6_survival@8", 2);
      go(player, 12);
      bringUp(player, "achievements");
    }
    if (stepOf(player) === 11 || (stepOf(player) === 12 && !onToolbelt(player, Item.net))) {
      provide(player, Item.net);
      await say("tut6_survival@8", 3, 4, 5, 6);
      go(player, 11, 4622); // after 12, as the game has it
      return;
    }
    if (stepOf(player) === 12) return say("tut6_survival@12", 1);
    if (stepOf(player) === 14 && player.backpack.has(Item.rawShrimp)) {
      await say("tut6_survival@14.2", 1, 2, 3);
      provide(player, Item.hatchet);
      await say("tut6_survival@14.2", 4);
      go(player, 16, 3902);
    }
    if (stepOf(player) === 14) return say("tut6_survival@12", 1); // the shrimp are gone
    if (stepOf(player) >= 16 && provide(player, Item.hatchet)) await say("tut6_survival@14.2", 4);
    if (stepOf(player) === 16) return say("tut6_survival@14.2", 5);
    if (stepOf(player) === 18) {
      await say("tut6_survival@18.2", 1);
      provide(player, Item.tinderbox);
      await say("tut6_survival@18.2", 2);
      go(player, 20, 3904);
    }
    if (provide(player, Item.tinderbox)) await say("tut6_survival@18.2", 2);
    if (stepOf(player) === 20) return say("tut6_survival@18.2", 3, 4);
    if (stepOf(player) === 22) return afterFire(player);
    if (stepOf(player) === 26) return say("tut6_survival@22", 2, 3);
    if (stepOf(player) === 28) return afterCooking(player);
    await say("tut6_survival@28", 3);
  }));

  game.onToolbelt((player, tool) => {
    if (tool === Item.net && stepOf(player) === 11) player.start(() => netStowed(player));
  });
  const netStowed = guided(async (player) => {
    go(player, 12, 3906);
    await texts.say(player, "tut6_survival@12", 1);
  });

  game.onNpc(Person.fishingSpot, "Net", guided(async (player) => {
    if (stepOf(player) < 12 || !onToolbelt(player, Item.net)) { notYet(player); return; }
    const caught = await gather(player, { skill: "fishing", animation: NET_FISH, every: FIRST_TRY, rewards: [{ item: Item.rawShrimp, xp: 10 }], then: () => false });
    if (!caught) return;
    player.sound(41096, { volume: 100 });
    if (stepOf(player) !== 12) return;
    go(player, 14, 3907);
    await texts.say(player, "tut6_survival@14", 1, 2);
  }));

  game.onLoc(Thing.trees, "Chop down", guided(async (player, tree) => {
    if (stepOf(player) < 16 || !hasTool(player, Item.hatchet)) { notYet(player); return; }
    const { kind, stump, canopy, gone } = TREES, cut = await chop(player, tree, { kind, stump: stump(tree.id), canopy }, { log: Item.logs, certain: true, every: FIRST_TRY, gone });
    if (!cut || stepOf(player) !== 16) return;
    go(player, 18, 3903);
    await texts.say(player, "tut6_survival@18", 1, 2);
  }));

  game.onItem(Item.logs, "Light", guided(async (player, logs) => {
    if (stepOf(player) < 20 || !hasTool(player, Item.tinderbox)) { notYet(player); return; }
    if (!await light(player, { ...LOGS.get(ORDINARY_LOGS)!, log: Item.logs }, logs, FIRE)) return;
    if (stepOf(player) !== 20) return;
    go(player, 22, 3909);
    await afterFire(player);
  }));
  async function afterFire(player: Player) {
    await texts.say(player, "tut6_survival@22", 1);
    go(player, 26, 3905, 3909);
    await texts.say(player, "tut6_survival@22", 2, 3);
  }

  game.onItemOnLoc(Item.rawShrimp, [Thing.fire, Thing.range], guided(async (player, shrimp) => {
    if (stepOf(player) < 22) { notYet(player); return; }
    player.animate(COOKING.animation);
    player.sound(COOKING.sound, { delay: 15 });
    await player.delay(FIRST);
    if (!player.backpack.remove(Item.rawShrimp, 1, shrimp.slot)) return;
    player.backpack.set(shrimp.slot, { id: Item.shrimp, amount: 1 });
    player.skills.addXp("cooking", SHRIMP_XP + EXTRA_XP);
    if (stepOf(player) > 26) return;
    go(player, 28, 3910);
    await afterCooking(player);
  }));
  async function afterCooking(player: Player) {
    await texts.say(player, "tut6_survival@28", 1);
    guide(player);
    await texts.say(player, "tut6_survival@28", 2);
    go(player, 30, 3911);
    await texts.say(player, "tut6_survival@28", 3);
  }

  const [left, right] = Thing.survivalGate, [openLeft, openRight] = Thing.openSurvivalGate;
  door(game, {
    open: { [left]: openLeft, [right]: openRight }, from: 30, to: 32, objective: 3912, sounds: [3937, 11642],
    opened(player) {
      hideControls(player);
      showPanel(player, MINIMAP_PANEL);
    },
  });
}
