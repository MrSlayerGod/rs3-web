import type { Content } from "../../content.ts";
import { questState } from "../../quests.ts";

/** Father Aereck of Lumbridge Church (wiki "Father Aereck" revision 37341503). This number stands there; it shows 33037, or 33038 once The Restless Ghost is done. */
export const AERECK = 456;

/** What he says to everyone; what The Restless Ghost needs of him is in its file. Our words. */
export default function fatherAereck(game: Content) {
  game.onGreet(AERECK, (_, aereck) => aereck.say("Come in, come in! Mind the step. Are you here to pray, or to talk?", "happy"));
  game.onTalk(AERECK, async (player, aereck) => {
    const ghost = questState(player, "The Restless Ghost");
    await aereck.say("Ask away. I am always glad of somebody who answers back.", "happy"); // the greeting is only heard while a quest has something
    const answers = ["Is the church open to everyone?", "How are things here?", "I'll be on my way."];
    const answer = await player.choice(answers);
    await player.say(answers[answer]);
    if (answer === 0) {
      await aereck.say("To everyone who wipes their boots. Sit down, catch your breath, pray at the altar. Saradomin does not mind company.");
      await aereck.say("It costs nothing, and the pews are softer than they look.", "laughing");
    } else if (answer === 1) {
      if (ghost === "new") await aereck.say("Well enough by day. By night I keep the door shut and sing loudly. Do ask me why, some time.", "scared");
      else if (ghost === "going") await aereck.say("I will sleep again once my graveyard is quiet. I am counting on you.", "scared");
      else await aereck.say("Quiet! Wonderfully quiet. I slept through the night, and through the morning service too.", "laughing");
    }
  });
  // UNRESOLVED: the shop with better gravestones. No container of the cache has them, so it is none of data/rs3/wiki/shops.json.
  game.onNpc(AERECK, "View Gravestones", (player, aereck) => player.talkTo(aereck).say("The mason has not brought me a single stone this month, so I have nothing to show you. Come back another day.", "confused"));
}
