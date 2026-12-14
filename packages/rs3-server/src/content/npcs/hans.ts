import type { Content } from "../../content.ts";
import { questState } from "../../quests.ts";

const HANS = 0, MET = "hans met";

/**
 * Hans, who walks around the courtyard of Lumbridge Castle (wiki "Hans" revision 37337256; place from a recording,
 * data/rs3/spawns/captures.json). Our words.
 * UNRESOLVED: the live Hans tells how long the player has played and sells veteran capes by that; the server keeps no such time.
 */
export default function hans(game: Content) {
  game.onTalk(HANS, async (player, hans) => {
    if (player.counters.get(MET)) await hans.say("There you are again! I have been around the yard a few times since.", "happy");
    else {
      await hans.say("Good day! I don't think we have met. I'm Hans. I serve the Duke, mostly by walking.", "happy");
      player.counters.set(MET, 1);
    }
    for (;;) {
      const answers = ["Who lives here?", "Is there any news from the castle?", "How long have you been here?", "I'll let you walk on."];
      const answer = await player.choice(answers);
      await player.say(answers[answer]);
      if (answer === 0) await hans.say("Duke Horacio, up the stairs. The kitchen is down here, and everything I smell on my rounds comes from there.");
      else if (answer === 1) {
        const cake = questState(player, "Cook's Assistant");
        if (cake === "new") await hans.say("There was shouting in the kitchen this morning, and then a long silence. The silence worries me. Look in on the Cook, will you?", "confused");
        else if (cake === "going") await hans.say("The Cook keeps looking out of the window for you. I would not let that oven go cold.", "asking");
        else await hans.say("The Duke got his cake, and the Cook whistles again. I hear we owe you thanks for both.", "laughing");
      } else if (answer === 2) {
        await hans.say("Since before that wall had moss on it. I have seen a good many adventurers walk in through the gate.");
        await hans.say("Most of them ask me the way. You are one of the few who ask about me.", "happy");
      } else return void await hans.say("And so I shall. Mind the fountain!", "happy");
    }
  });

  game.onNpc(HANS, "Buy veteran capes", (player, hans) => player.talkTo(hans).say("Those capes are for people who have been around nearly as long as I have. The tailor has not sent me any yet.", "confused"));
}
