import type { Content } from "../../content.ts";
import { BUCKET, BUCKET_OF_MILK } from "../skills/milking.ts";

const GILLIE = 3807;

/** Gillie Groats shows how to milk and gives a bucket to who has none (wiki "Gillie Groats", "Bucket of milk" revision 37342358). Our words. */
export default function gillieGroats(game: Content) {
  game.onTalk(GILLIE, async (player, gillie) => {
    await gillie.say("Morning! Mind where you step, the cows don't.", "happy");
    if ((await player.choice(["How do I milk a cow?", "I'm only looking around."])) === 1) return;
    await player.say("How do I milk a cow?", "asking");
    await gillie.say("Hold an empty bucket under a dairy cow and be gentle. Not under the brown ones over there, they only kick.");
    const { backpack } = player;
    if (backpack.has(BUCKET) || backpack.has(BUCKET_OF_MILK)) return;
    await gillie.say("No bucket? Here, have one of mine.", "laughing");
    player.give(BUCKET);
  });
}
