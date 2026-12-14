import type { Content } from "../../content.ts";
import type { Player, Speaker } from "../../player.ts";
import { openShop } from "../shop.ts";

const BOB = 519, SHOP = 1;
/** Item params of what wears out: that it does, and what it costs to make it whole again. */
const WEARS_OUT = [1324, 3383];

/**
 * Bob of Bob's Brilliant Axes in Lumbridge (wiki "Bob" revision 37313706, "Bob's Brilliant Axes" revision 37337719; place
 * from a recording, data/rs3/spawns/captures.json). Our words. "Trade" is content/shop.ts's, as for everybody.
 * UNRESOLVED: "Repair-all". Nothing wears out here yet, so he never takes money. By the params it would cost 3383 (the full price) x
 * the charges that are missing / 3385 (all charges), and the item becomes that of 3384.
 */
export default function bob(game: Content) {
  const repair = ({ backpack, worn, world: { data } }: Player, bob: Speaker) => {
    const needsWork = [...backpack.items, ...worn.items].some(({ id }) => WEARS_OUT.some((param) => data.item(id)?.params[param]));
    return needsWork ? bob.say("That is finer work than my anvil is used to. I can't mend it for you yet, and I won't hand back poor work.", "confused")
      : bob.say("Let me see... no, there is nothing on you that needs mending. You look after your things!", "happy");
  };
  game.onNpc(BOB, "Repair-all", (player, bob) => repair(player, player.talkTo(bob)));
  game.onTalk(BOB, async (player, bob) => {
    await bob.say("Welcome to Bob's Brilliant Axes! If it has an edge and a handle, I have an opinion on it.", "happy");
    const answers = ["Can I see what you sell?", "What do you think of my woodcutting?", "Can you repair my things?", "Goodbye."];
    const answer = await player.choice(answers);
    await player.say(answers[answer]);
    if (answer === 0) openShop(player, SHOP);
    else if (answer === 1) {
      if (player.skills.base("woodcutting") >= 10) await bob.say("You have the shoulders of someone who knows a tree from a fence post. Keep that edge sharp!", "laughing");
      else await bob.say("Your hands are still soft. Start on the plain trees outside, and let the weight of the axe do the work.");
    } else if (answer === 2) await repair(player, bob);
    else await bob.say("Mind the axes on your way out!");
  });
}
