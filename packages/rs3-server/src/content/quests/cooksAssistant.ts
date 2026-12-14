import type { Content } from "../../content.ts";
import type { Player } from "../../player.ts";
import { COOK } from "../npcs/cook.ts";
import { POT_OF_FLOUR } from "../skills/mill.ts";
import { BUCKET_OF_MILK } from "../skills/milking.ts";

const EGG = 1944, CAKE = 1891, RANGE = 114;
const INGREDIENTS = [BUCKET_OF_MILK, EGG, POT_OF_FLOUR];
/** Varbit `quest_cooks_assistant_chef_title_unlocked`. */
const CHEF_TITLE = 14883;
const hasAll = ({ backpack }: Player) => INGREDIENTS.every((item) => backpack.has(item));

/**
 * Cook's Assistant as it is since February 2026, with ordinary ingredients (wiki "Cook's Assistant" revision 37327884).
 * It has one stage: what is still missing is what is not in the backpack. The words are ours; the order of the choices is
 * that of "Cook's Assistant/Quick guide": the topic, Accept, "Can I help?". There
 * are varbits for each thing (`cookquest_flour`, `_egg`, `_milk`, 12204 to 12206); UNRESOLVED whether he still takes them
 * one by one. Here he takes all or nothing.
 */
export default function cooksAssistant(game: Content) {
  const quest = game.quest(257, {
    picture: CAKE,
    reward: ({ vars }) => vars.setBit(CHEF_TITLE, 1),
    journal(player) {
      const done = quest.isDone(player), has = (item: number) => done || player.backpack.has(item);
      return [
        { text: "The *Cook* of *Lumbridge Castle* has a birthday cake to bake for *Duke Horacio*, and I promised to fetch what he forgot to buy.", done: true }, " ",
        { text: "He needs a *bucket of milk*. The *dairy cows* are in the field east of the River Lum, and I need a *bucket*.", done: has(BUCKET_OF_MILK) },
        { text: "He needs an *egg*. There are hens on the farms north of the castle.", done: has(EGG) },
        { text: "He needs a *pot of flour*. *Mill Lane Mill* grinds the wheat that grows beside it, and I need an empty *pot*.", done: has(POT_OF_FLOUR) }, " ",
        { text: "Then I must bring it all to the *Cook* in his kitchen.", done },
        ...(done ? [" ", "<col=EB981F>The Duke has his cake, and I may use the Cook's own range."] : []),
      ];
    },
  });

  game.onTalk(COOK, { ask: quest, when: (player) => quest.isNew(player), async run(player, cook) {
    if (!(await quest.offer(player))) return;
    await quest.accepted(player, async () => {
      await cook.say("It is a disaster! The Duke turns a year older today, and I have no cake for him! I had plenty of time, I just never looked at the calendar.", "scared");
      await cook.say("And now there is no milk, no egg and no flour in the whole kitchen, and I can't leave my pots.", "scared");
      if ((await player.choice(["Can I help?", "I'll be back later."])) === 1) return;
      await player.say("Can I help?", "asking");
      if (hasAll(player)) {
        await cook.say("Hold on. What is that in your backpack? Milk, an egg, flour! Do you always carry half a cake with you?", "shocked");
        return handOver(player, cook);
      }
      await cook.say("You are saving my neck! One bucket of milk, one egg and one pot of flour, that is all.", "happy");
      await directions(player, cook);
    });
  } });

  game.onTalk(COOK, { ask: quest, when: (player) => quest.isGoing(player), run: handOver });
  game.onItemOnNpc(INGREDIENTS, COOK, { ask: quest, when: (player) => quest.isGoing(player), run: (player, _, cook) => handOver(player, player.talkTo(cook)) });

  type Speaker = ReturnType<Player["talkTo"]>;
  async function handOver(player: Player, cook: Speaker) {
    if (!hasAll(player)) {
      const missing = INGREDIENTS.filter((item) => !player.backpack.has(item)).map((item) => player.world.data.item(item)!.name.toLowerCase());
      await cook.say(`How is it going? I still need: ${missing.join(", ")}.`, "asking");
      return directions(player, cook);
    }
    await player.say("Here is everything you asked for.", "happy");
    // all in one go, after the last page: whoever leaves before it keeps the items, and nobody gives them twice
    if (!hasAll(player)) return;
    for (const item of INGREDIENTS) player.backpack.remove(item);
    quest.finish(player);
  }

  async function directions(player: Player, cook: Speaker) {
    for (;;) {
      const about = await player.choice(["Where do I find milk?", "Where do I find an egg?", "Where do I find flour?", "I know where to go."], "Ask the Cook");
      if (about === 0) await cook.say("Over the bridge and up the road there is a field with dairy cows. Take a bucket; Gillie Groats looks after them and will show you.");
      else if (about === 1) await cook.say("Any hen will do. There are some on the farms north of here, on both sides of the river. Look on the ground between them.");
      else if (about === 2) await cook.say("Pick some wheat near Mill Lane Mill, north-west of here. Put it into the hopper at the top, pull the lever, and catch the flour below in a pot.");
      else return;
    }
  }

  const keepOff = { ask: quest, when: (player: Player) => !quest.isDone(player), run: async (player: Player) => { await player.talkTo(COOK).say("Hands off my range, please! Nobody cooks on it but me and my friends.", "shocked"); } };
  game.onLoc(RANGE, "Cook at", keepOff);
  game.onItemOnLoc("any", RANGE, keepOff);
}
