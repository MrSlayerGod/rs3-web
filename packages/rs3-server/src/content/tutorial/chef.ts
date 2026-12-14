import { showProgress } from "../../makeWindow.ts";
import type { Player } from "../../player.ts";
import { COOKING, FIRST } from "../skills/cooking.ts";
import { closePanel } from "../guidePanel.ts";
import { Item, Person, Thing } from "./ids.ts";
import type { Tutorial } from "./index.ts";
import { go, guide, guided, notYet, provide, setObjective, stepOf } from "./progress.ts";
import { door } from "./scenery.ts";
import { EXTRA_XP } from "./survival.ts";

const BREAD_XP = 40 + EXTRA_XP, BAKING = 6800;

/** Steps 32 to 40: baking bread with the master chef. */
export function chef({ game, texts }: Tutorial) {
  game.onTalk(Person.chef, guided(async (player) => {
    const say = (conversation: string, ...pages: number[]) => texts.say(player, conversation, ...pages);
    if (stepOf(player) === 32) {
      await say("tut6_chef@32", 1, 2, 3);
      go(player, 34, 3913, 3917);
      await giveIngredients(player);
    } else if (stepOf(player) === 34 && !player.backpack.has(Item.dough)) await giveIngredients(player);
    if (stepOf(player) === 34) return player.backpack.has(Item.dough) ? say("tut6_chef@34", 2) : say("tut6_chef@32", 5);
    if (stepOf(player) === 36) {
      await say("tut6_chef@36.2", 1, 2);
      go(player, 38, 3920);
    }
    if (stepOf(player) >= 38) await say("tut6_chef@36.2", 3);
  }));
  async function giveIngredients(player: Player) {
    if (!provide(player, Item.water, Item.flour)) return;
    player.sound(9704, { volume: 150 });
    await texts.say(player, "tut6_chef@32", 4);
    closePanel(player); // the one about the minimap
  }

  game.onItemOnItem(Item.flour, Item.water, guided(async (player, flour, water) => {
    player.backpack.set(water.slot, { id: Item.emptyBucket, amount: 1 });
    player.backpack.set(flour.slot, { id: Item.emptyPot, amount: 1 });
    player.give(Item.dough);
    if (stepOf(player) !== 34) return;
    setObjective(player, 3918);
    await texts.say(player, "tut6_chef@34", 1);
    guide(player);
    await texts.say(player, "tut6_chef@34", 2);
  }));

  const bake = guided(async (player) => {
    if (!player.backpack.has(Item.dough)) { notYet(player); return; }
    player.animate(COOKING.animation);
    player.sound(COOKING.sound, { volume: 168, delay: 15 });
    const progress = showProgress(player, Item.bread, 1, BAKING);
    await player.tidyAfter(async () => {
      await player.delay(FIRST);
      const slot = player.backpack.slots.findIndex((s) => s?.id === Item.dough);
      player.backpack.set(slot, { id: Item.bread, amount: 1 });
      player.skills.addXp("cooking", BREAD_XP);
      player.message(texts.message(36, 1));
      progress.update(0, BREAD_XP * 10);
      if (stepOf(player) !== 34) return;
      go(player, 36, 3919);
      guide(player);
      await player.delay(2);
      await texts.say(player, "tut6_chef@36", 1, 2);
    }, () => progress.close());
  });
  game.onLoc(Thing.range, "Cook at", bake);
  game.onItemOnLoc(Item.dough, Thing.range, (player) => bake(player));

  door(game, { open: { [Thing.chefDoor]: Thing.openDoor }, from: 38, to: 40, objective: 3921 });
}
