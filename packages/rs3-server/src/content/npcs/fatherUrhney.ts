import type { Content } from "../../content.ts";

/** Father Urhney in his hut in the Lumbridge Swamp (wiki "Father Urhney" revision 37326803). */
export const URHNEY = 458, AMULET = 552;
/** Varbit: the player wears the amulet of ghostspeak. Other NPCs change with it, such as Gravingas in Port Phasmatys [C]. */
const WEARS_AMULET = 10792;

/** What he says to everyone: he wants to be left alone [wiki]. What The Restless Ghost needs of him is in its file. Our words. */
export default function fatherUrhney(game: Content) {
  game.keepBit(WEARS_AMULET, (player) => player.worn.has(AMULET));
  game.onGreet(URHNEY, (_, urhney) => urhney.say("Two hundred and six, two hundred and... There. Now I have to count my prayers from the start.", "shocked"));
  game.onTalk(URHNEY, async (player, urhney) => {
    await urhney.say("Out with it, then. What can't wait until I have finished praying?"); // the greeting is only heard while a quest has something
    const answers = ["Is this hut safe to live in?", "Why do you live in a swamp?", "Sorry, I'll leave you to it."];
    const answer = await player.choice(answers);
    await player.say(answers[answer]);
    if (answer === 0) {
      await urhney.say("It leans to the left when it rains, and to the right when it doesn't. On the whole it stands straight.");
      await urhney.say("The frogs have never complained.", "happy");
    } else if (answer === 1) {
      await urhney.say("I promised to pray and keep silent here for two whole years. Nobody comes to a swamp, I thought.");
      await urhney.say("You are the fourth one today.");
    } else await urhney.say("The best idea anyone had in here all week. Mind the nettles.", "happy");
  });
  // the wiki: nothing to take but the key for Buyers and Cellars, which can add a part of its own
  game.onNpc(URHNEY, "Pickpocket", (player) => player.message("Robbing a hermit? You think better of it. Who knows what lives in those pockets."));
}
