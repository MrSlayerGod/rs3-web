import type { Content } from "../../content.ts";
import { POT, POT_OF_FLOUR } from "../skills/mill.ts";

const MILLIE = 3806;

/** Millie Miller explains her mill and gives a pot to who has none (wiki "Millie Miller", "Pot of flour" revision 37335022). Our words. */
export default function millieMiller(game: Content) {
  game.onTalk(MILLIE, async (player, millie) => {
    await millie.say("Come in, and mind the dust! My family has ground flour here for longer than anyone can count.", "happy");
    if ((await player.choice(["How do I make flour?", "It's a lovely mill. Goodbye."])) === 1) return;
    await player.say("How do I make flour?", "asking");
    await millie.say("Pick wheat in the field outside, carry it up to the top floor and put it into the hopper. Then pull the lever beside it.");
    await millie.say("The flour falls into the bin down here. Scoop it out with an empty pot.");
    const { backpack } = player;
    if (backpack.has(POT) || backpack.has(POT_OF_FLOUR)) return;
    await millie.say("You have no pot? Take this one, I have shelves full of them.");
    player.give(POT);
  });
}
