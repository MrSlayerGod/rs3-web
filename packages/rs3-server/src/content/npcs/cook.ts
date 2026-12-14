import type { Content } from "../../content.ts";
import { questState } from "../../quests.ts";

/** The Cook of Lumbridge Castle: what he says to everyone. Quests add what they need of him (docs/CONTENT.md). Our words. */
export const COOK = 278;

export default function cook(game: Content) {
  game.onGreet(COOK, (_, cook) => cook.say("Careful, that pot is hot! What brings you to my kitchen?"));
  game.onTalk(COOK, async (player, cook) => {
    if (questState(player, "Cook's Assistant") === "done") {
      await player.say("Did the Duke like his cake?", "asking");
      await cook.say("He had three slices! I still have a kitchen, and that is your doing.", "happy");
      return;
    }
    await player.say("What is for dinner?", "asking");
    await cook.say("Whatever does not burn first. The Duke likes his meals on time and I like them edible, so we take turns being happy.", "laughing");
  });
}
