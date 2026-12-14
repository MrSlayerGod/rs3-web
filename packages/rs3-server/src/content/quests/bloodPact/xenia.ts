import { itemStats, type CombatClass } from "../../../../../rs3-formats/src/itemStats.ts";
import { styleOf } from "../../../combat/loadout.ts";
import type { Player, Speaker } from "../../../player.ts";
import { award, owns, type Quest } from "../../../quests.ts";
import { ARROW, BOW, Caitlin, isBeaten, Kayle, Reese, STAFF } from "./cultists.ts";
import { recall, Stage } from "./run.ts";

const MEAT = 2142, DAGGER = 1205, SPARE_ARROWS = 25;
/** Below this part of their life points somebody is badly wounded. UNRESOLVED where the game draws the line. */
const BADLY = 0.5;

/** Whether a player holds a weapon of a style, or has one with them. */
export function armed(player: Player, style: CombatClass): "in hand" | "packed" | undefined {
  const { weapon, backpack, world: { data } } = player;
  if (weapon !== undefined && styleOf(player).style === style) return "in hand";
  return backpack.items.some(({ id }) => itemStats(data.item(id)?.params ?? {}).weaponClass === style) ? "packed" : undefined;
}

// --- what she says: our words

/** She looks after who is wounded: food only for who has none [wiki]. */
export async function tendTo(player: Player, xenia: Speaker) {
  const { lifePoints, maxLifePoints, backpack, world: { data } } = player, badly = lifePoints < maxLifePoints * BADLY;
  if (lifePoints >= maxLifePoints) return;
  if (backpack.items.some(({ id }) => data.item(id)?.inventoryActions.includes("Eat"))) {
    await xenia.say(badly ? "You look terrible! Eat something before you do anything else." : "That is only a scratch, but you have food with you. Eat a little of it.", "surprised");
    return;
  }
  await xenia.say(badly ? "You look terrible! Take this, and eat it at once." : "That is only a scratch. Here, this will help.", "surprised");
  const amount = badly ? 4 : 1;
  player.give(MEAT, amount);
  await player.objectBox(MEAT, amount > 1 ? `Xenia hands you ${amount} pieces of cooked meat.` : "Xenia hands you some cooked meat.");
}

/** A dagger for who came with nothing in their hands [wiki]. */
export async function armBy(player: Player, xenia: Speaker) {
  if (player.weapon !== undefined || armed(player, "melee")) return;
  if (!player.backpack.free) { await xenia.say("You have nothing to fight with! I could lend you a dagger, but your backpack is full. Come and see me when there is room."); return; }
  await xenia.say("You have nothing to fight with! Take my dagger, and don't forget to wield it.");
  player.give(DAGGER);
  await player.objectBox(DAGGER, "Xenia gives you a bronze dagger.");
}

const TIPS: Record<"melee" | "ranged" | "magic", { ask: string; says: string[] }> = {
  melee: { ask: "Tell me more about melee combat.", says: ["Get close and hit hard, that is all there is to it. Your fists will do if you have nothing else.", "An archer hates it when you stand in front of him. Stay away from wizards, though: they burn you before you get there."] },
  ranged: { ask: "Tell me more about ranged combat.", says: ["Take a bow in your hand and arrows to go with it, and pick somebody to shoot at.", "Wizards wear nothing that stops an arrow. Somebody in plate armour will only laugh at you."] },
  magic: { ask: "Tell me more about magic.", says: ["Every spell asks for runes, and which ones depends on the spell. The weakest need no more than air.", "A staff can stand in for some of them: with a staff of air you never run out of wind.", "Steel does not keep magic out, so use it on swordsmen. An archer is another matter."] },
};

/** What there is to do now, and her advice. She says something else at each stage. */
export async function advise(player: Player, xenia: Speaker, quest: Quest) {
  const stage = quest.stage(player), style = stage < Stage.kayleGone ? "melee" : stage < Stage.caitlinGone ? "ranged" : "magic";
  if (stage >= Stage.alone) await tendTo(player, xenia);
  if (stage < Stage.alone) await xenia.say("One of them keeps watch behind that door. The two of us should be a match for him.", "sly");
  else if (stage < Stage.kayle) { await xenia.say("He shoots, so don't give him room for it: go right up to him with a blade in your hand."); await armBy(player, xenia); }
  else if (isBeaten(quest, player, Kayle)) await xenia.say("He is beaten, but he still breathes. What becomes of him is up to you.");
  else if (stage < Stage.caitlin) await adviseBow(player, xenia);
  else if (stage === Stage.caitlin) await xenia.say("There must be a winch on this side. It lowers the gates, and then you can walk round to the other gallery.");
  else if (isBeaten(quest, player, Caitlin)) await xenia.say("The gates are down, so you can get to the wizard now. She is waiting for you to make up your mind.");
  else if (stage < Stage.reeseDown) await adviseStaff(player, xenia);
  else if (isBeaten(quest, player, Reese)) await xenia.say("You have their leader at your feet, I hear. Decide what to do with him, and then bring the girl out.");
  else if (stage < Stage.nurnGone) await xenia.say("Something has come out of that tomb! Send it back, quickly!", "shocked");
  else await xenia.say("It is over. Go down, untie that poor girl and bring her up to the graveyard.", "happy");
  for (const asked = new Set<string>(); ;) {
    const questions: Question[] = [
      ...(stage < Stage.alone ? [{ ask: "How do we go about this?", says: ["He has a bow. Those people are dangerous as long as you stay away from them, so don't: run up to him and strike."] }] : [TIPS[style]]),
      WHAT_PACT, ...(stage >= Stage.caitlinGone ? [{ ask: "Tell me about Dragith Nurn.", says: ["That name... I hoped that I would never hear it again.", "I knew him, long ago. He was an old man by then, and I had just found out what he did at night. But that is a story for later."], mood: "sad" as const }] : []),
      ...(stage >= Stage.alone ? [{ ask: "Can I leave you here?", says: ["I have had worse, and I was younger then and made more noise about it. I'll sit here and keep my head down. You don't need me for this."] }] : []),
    ].filter(({ ask }) => !asked.has(ask));
    const answer = await player.choice([...questions.map(({ ask }) => ask), stage < Stage.alone ? "Let's go." : "Leave it to me."]);
    if (answer >= questions.length) return;
    asked.add(questions[answer].ask);
    await reply(player, xenia, questions[answer]);
  }
}
async function adviseBow(player: Player, xenia: Speaker) {
  if (!armed(player, "ranged") && !owns(player, BOW)) {
    await xenia.say("The next one is a wizard, and you will want a bow for her. Here, you left his behind.");
    recall(player, [BOW]);
    award(player, BOW);
    if (!owns(player, ARROW)) award(player, ARROW, SPARE_ARROWS);
    await player.objectBox(BOW, "Xenia gives you Kayle's bow.");
  } else await xenia.say({ packed: "The next one is a wizard. You have a bow with you, so hold it in your hand.", "in hand": "The next one is a wizard, and you have the right thing in your hand for her.", none: "The next one is a wizard. Shoot at her from where you are: pick up that bow and use it." }[armed(player, "ranged") ?? "none"]);
}
async function adviseStaff(player: Player, xenia: Speaker) {
  if (!armed(player, "magic") && !owns(player, STAFF)) {
    await xenia.say("Their leader wears armour and carries two swords. Magic goes through that. You forgot her staff, so I picked it up.");
    recall(player, [STAFF]);
    award(player, STAFF);
    await player.objectBox(STAFF, "Xenia gives you Caitlin's staff.");
  } else await xenia.say({ packed: "Their leader carries two swords. Take that staff in your hand, and choose a spell before you go down.", "in hand": "Their leader carries two swords. With that staff you are ready for him: choose a spell, and go down.", none: "Their leader carries two swords. You want magic against that: take the wizard's staff and her runes." }[armed(player, "magic") ?? "none"]);
}

export interface Question { ask: string; says: readonly string[]; mood?: Parameters<Speaker["say"]>[1] }
export const WHAT_PACT: Question = { ask: "What's a blood pact?", says: ["An oath that the followers of Zamorak like to swear. It ties them to whoever leads them.", "There is no magic in it at all. But who believes in it hard enough will do anything he is told."] };
export async function reply(player: Player, who: Speaker, { ask, says, mood }: Question) {
  await player.say(ask, "asking");
  for (const line of says) await who.say(line, mood);
}
