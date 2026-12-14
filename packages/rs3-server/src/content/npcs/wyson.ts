import type { Content } from "../../content.ts";
import type { Player, Speaker } from "../../player.ts";

const WYSON = 36, COINS = 995, WOAD = 1793;
/** DOCUMENTED: what he takes for his leaves, and no more than so many at once. */
const HAGGLED = [{ coins: 5, leaves: 0 }, { coins: 10, leaves: 0 }, { coins: 15, leaves: 1 }, { coins: 20, leaves: 2 }], EACH = 25, MOST = 10_000;

/**
 * Wyson, head gardener of Falador Park, and his woad leaves (wiki "Wyson the gardener" revision 37313765). Our words.
 * UNRESOLVED: "Exchange mole bits". There is no giant mole here yet, so nobody has any.
 */
export default function wyson(game: Content) {
  game.onTalk(WYSON, async (player, wyson) => {
    await wyson.say("Keep to the path, please. The grass has only just forgiven the last one. Are you here for woad leaves, or for the flowers?");
    const answer = await player.choice(["The leaves.", "The flowers.", "Goodbye."]);
    if (answer === 0) return haggle(player, wyson);
    if (answer === 1) {
      await player.say("What happened to those flowers?", "asking");
      await wyson.say("A potion to make them bigger. It did, and it made something under them bigger too. I'd rather not talk about the digging.", "worried");
    } else await wyson.say("Mind the edges!");
  });
  game.onNpc(WYSON, "Buy woad leaves", (player) => buyMany(player));
  game.onNpc(WYSON, "Exchange mole bits", (player, npc) => player.talkTo(npc).say("Claws, skins, I take them all, for birds' nests. But you don't have any on you."));
}

async function haggle(player: Player, wyson: Speaker) {
  await wyson.say("I grow it behind the shed. What would you give for some?", "asking");
  for (;;) {
    const answer = await player.choice([...HAGGLED.map(({ coins }) => `Will you take ${coins} coins?`), "Name a price yourself."]);
    if (answer === HAGGLED.length) {
      await wyson.say(`No haggling? Where is the fun in that? ${EACH} coins a leaf, then, and as many as you like.`, "sad");
      return buyMany(player);
    }
    const { coins, leaves } = HAGGLED[answer];
    await player.say(`Will you take ${coins} coins?`, "asking");
    if (!leaves) { await wyson.say("For that you may smell one. It takes me half a summer to grow a good leaf.", "scornful"); continue; }
    await wyson.say(leaves > 1 ? "Now that is a proper price. Have a second one with it!" : "Hm. All right, one leaf for that.", leaves > 1 ? "happy" : "calm");
    sell(player, leaves, coins);
    return;
  }
}

async function buyMany(player: Player) {
  const leaves = Math.min(MOST, await player.askNumber(`How many would you like? (${EACH} coins each)`));
  if (leaves > 0) sell(player, leaves, leaves * EACH);
}

/** All or nothing, from the backpack and then the money pouch. */
function sell(player: Player, leaves: number, coins: number) {
  const { backpack, coinPouch } = player, inBag = Math.min(coins, backpack.count(COINS));
  if (inBag + coinPouch.count(COINS) < coins) { player.message("You don't have enough coins for that."); return; }
  if (backpack.space(WOAD) < leaves) { player.message("You don't have enough room for the leaves."); return; }
  if (inBag) backpack.remove(COINS, inBag);
  if (inBag < coins) coinPouch.remove(COINS, coins - inBag);
  backpack.add(WOAD, leaves);
  player.message(leaves > 1 ? `Wyson gives you ${leaves.toLocaleString("en")} woad leaves.` : "Wyson gives you a woad leaf.");
}
