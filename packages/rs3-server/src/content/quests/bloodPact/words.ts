import type { Mood } from "../../../dialogue.ts";
import type { Player } from "../../../player.ts";
import { Caitlin, Kayle, killed, Reese, type Cultist } from "./cultists.ts";
import type { Question } from "./xenia.ts";

/** What the three say at the player's feet: our words, in the order of the recording and the wiki. */
export interface Words {
  opens: readonly (readonly [text: string, mood: Mood])[];
  kill: string; spare: string;
  questions: { mood: Mood; opens: string; closes: string; all(player: Player): (Question & { then?: Question })[] };
}
export const WORDS = new Map<Cultist, Words>([
  [Kayle, {
    opens: [["You... you won't kill me, will you?", "scared"]],
    kill: "I will. Goodbye.", spare: "No. Leave your things here and run.",
    questions: { mood: "scared", opens: "Ask me! Anything! I'll tell you all I know!", closes: "And now? Will you kill me now?", all: () => [
      { ask: "Who are you?", says: ["Kayle. I shoot. I have practised with this bow for months, and then you walk in and... well."] },
      { ask: "Who are the others?", says: ["Reese leads us. The pact was his idea from the start. He can't cast a spell, but you should see him with his swords.", "And Caitlin was at the Wizards' Tower, until they would not teach her what she wanted to learn. The dark things."] },
      { ask: "What were you planning to do down here?", says: ["I don't know it all, I swear!", "Reese served in the church up there. He read something about who built these catacombs, and why. Caitlin found old papers in the ruins of the first tower.", "When they put it together, they talked about a ritual. Power over life and death, they said. So we swore the pact, the three of us.", "Then they took Ilona. She had just begun at the tower, and Caitlin knew her. They have her with them now, and I don't want to know what for."],
        then: { ask: "And you just went along with it?", says: ["I had sworn! Reese said that he can make me do anything now, and that he will curse me if I don't."] } },
    ] },
  }],
  [Caitlin, {
    opens: [["Well? Get it over with!", "angry"]],
    kill: "As you wish. Die!", spare: "I won't kill you. Leave your things here and go.",
    questions: { mood: "angry", opens: "What do you want to know?", closes: "That is enough. Finish it!", all: (player) => [
      { ask: "Who are you?", says: ["Caitlin. A better wizard than any of them in that tower."] },
      { ask: "Who are the others?", says: ["Reese was an acolyte in the church. The two of us thought of all this.", killed(player, Kayle) ? "And that fool with the bow was there to make up the number. You killed him? It saves me the trouble." : "And Kayle is there to make up the number. You let him run, I heard. He was never good for anything else."] },
      { ask: "What were you planning to do down here?", says: ["You really have no idea where you are, hero?", "Dragith Nurn lies here. To the people of Lumbridge he was a rich old wizard, who paid for these catacombs out of kindness.", "He was a necromancer, and nobody ever knew. Reese found out about the grave, and I found a letter of his in the library.", "There is power in the bones of somebody like that. With the right ritual at his tomb it would have been ours: life and death, to give and to take!"] },
    ] },
  }],
  [Reese, {
    opens: [["So you are stronger than me.", "surprised"], ["Then do it. One more blow, and the pact is fulfilled.", "stern"]],
    kill: "Gladly. Die!", spare: "I won't kill you. Leave your things here and go.",
    questions: { mood: "stern", opens: "Ask, then.", closes: "Now strike! End it here, at this tomb.", all: () => [
      { ask: "Who are you?", says: ["Reese, a warrior of Zamorak. The others follow me, as they have sworn to."] },
      { ask: "Who were the others?", says: ["His servants, like me. We gave our blood to the god of chaos, and he does not give it back."] },
      { ask: "What were you planning to do down here?", says: ["Saradomin has ruled over this town for long enough.", "The pact, and the power in this tomb: an army of the dead would have marched up those stairs and taken Lumbridge for Zamorak!"] },
    ] },
  }],
]);
