import type { PlacedLoc } from "../../../../rs3-collision/src/walkMap.ts";
import type { Content } from "../../content.ts";
import { Npc } from "../../npc.ts";
import type { Player, Speaker } from "../../player.ts";
import { award, owns } from "../../quests.ts";
import { FULL } from "../../repeat.ts";
import { Mail } from "../npcs/aggie.ts";
import { BENTNOZE, GREENS, GRUBFOOT, REDS, tryOn, WARTFACE, Wearing, type Line } from "./goblinDiplomacy/tryOn.ts";

const LAMP = 41353, GOLD_BAR = 2357;
/** Behind the generals' hut, beside the western hut, and up the ladders of the gatehouse; each with the varbit that says it is empty [C]. */
const CRATES = [[16559, 9364], [16560, 9365], [16561, 9366]] as const;
/** The village's makeshift doors, closed and open by their names in the cache. Their models differ, so `doors.ts` does not know them for a pair. */
const DOORS: Readonly<Record<number, number>> = { 77969: 77968, 77972: 77971 };
/**
 * The generals' has two leaves that open inwards, and the right one then shuts off the corner with the table: a general who stood there could not be talked to
 * as long as the door was open, so it closes by itself. UNRESOLVED: whether and when it does in the live game.
 */
const THEIR_DOOR = { x: [2957, 2958], y: 3511 }, DOOR_CLOSES = 20;
/** Varbit: what Grubfoot wears, 0 brown, 1 orange, 2 blue [C]. */
const GRUBFOOT_COLOUR = 9367;
const BONES = 526, MAIL_CHANCE = 5 / 128;

/** Values of varbit 9363. Begun and done (6) are the cache's, which ties nothing to those between; UNRESOLVED which the live game uses. */
const Stage = { orange: 1, blue: 2, brown: 3 } as const;
/** Each suit that the generals want to see: at which stage, what Grubfoot wears before and after, and what they say of it. */
interface Trial { at: number; next?: number; item: number; have: string; where: string; wears: number; puts: number; verdict: readonly Line[] }
const TRIALS: readonly Trial[] = [
  { at: Stage.orange, next: Stage.blue, item: Mail.orange, have: "Look, orange armour!", where: "How do I come by orange armour?", wears: Wearing.brown, puts: Wearing.orange, verdict: [
    ["grubfoot", "Is it good? Grubfoot feel like campfire.", "asking"],
    ["wartface", "Too bright! Enemy see us coming from three hills away.", "scornful"],
    ["bentnoze", "And it look bad next to green skin. Everything look bad next to your skin.", "laughing"],
    ["wartface", "Something dark, then. Blue! Human, bring us blue armour!", "stern"],
  ] },
  { at: Stage.blue, next: Stage.brown, item: Mail.blue, have: "This armour is blue.", where: "And where is blue armour to be found?", wears: Wearing.orange, puts: Wearing.blue, verdict: [
    ["grubfoot", "Is this one good? It make Grubfoot want to sigh.", "sad"],
    ["bentnoze", "No, no, no. He look like a puddle.", "scornful"],
    ["wartface", "Goblin should look like mud, not like water. Mud is brown!", "stern"],
    ["bentnoze", "Brown! Nobody ever think of that! Human, bring us brown armour!", "happy"],
  ] },
  { at: Stage.brown, item: Mail.plain, have: "Here it is, plain brown.", where: "Who has any brown armour?", wears: Wearing.blue, puts: Wearing.brown, verdict: [
    ["grubfoot", "Oh! This one is soft, and it smell like Grubfoot!", "happy"],
    ["wartface", "Now that is a colour! I would wear that.", "happy"],
    ["bentnoze", "I would wear it too. Wait. Do we agree?", "surprised"],
    ["wartface", "We agree! Brown it is. Human, you are clever, for a human. This gold is for you.", "laughing"],
  ] },
];

/**
 * Goblin Diplomacy (wiki "Goblin Diplomacy" revision 37326754, "/Quick guide" revision 37125656; what is asked when is
 * from "Transcript:Goblin Diplomacy" revision 36706882). The order of the choices is the quick guide's. Our words.
 * The dyes, the plants for them and dyeing are Aggie's (../npcs/aggie.ts), the woad is Wyson's: they are there for everyone.
 * Left out on purpose: the two Treasure Hunter keys that quests give in the live game. This private game has no Treasure Hunter.
 */
export default function goblinDiplomacy(game: Content) {
  const quest = game.quest(137, {
    picture: Mail.plain,
    reward(player) { award(player, LAMP); award(player, GOLD_BAR); },
    journal(player) {
      const stage = quest.stage(player), past = (n: number) => stage > n, wanted = TRIALS.find((t) => quest.at(player, t.at));
      const mail = wanted && (wanted.item === Mail.plain || !owns(player, wanted.item)) && !owns(player, Mail.plain);
      return [
        { text: "*General Wartface* and *General Bentnoze* of *Goblin Village* can't agree whether goblins should wear green or red. I said I would bring them other colours to look at.", done: true }, " ",
        { text: "They want to see *orange goblin mail*. *Aggie* in *Draynor Village* makes red dye from three redberries and yellow dye from two onions, for five coins each. The two mixed give orange, which I can use on goblin mail.", done: past(Stage.orange) },
        ...(past(Stage.orange) ? [" ", { text: "Orange was too bright for them. Now they want to see *blue goblin mail*. *Aggie* makes blue dye from two woad leaves and five coins, and *Wyson the gardener* in *Falador Park* sells the leaves.", done: past(Stage.blue) }] : []),
        ...(past(Stage.blue) ? [" ", { text: "Blue was wrong as well. Now they want to see brown armour: that is plain *goblin mail*, without any dye.", done: past(Stage.brown) }] : []),
        ...(mail ? [" ", { text: "There is goblin mail in three *crates* in the village: behind the generals' hut, beside the hut in the west, and up the ladders of the gatehouse. Each has one suit. Goblins carry some as well, and I can dye over any colour.", done: false }] : []),
        ...(quest.isDone(player) ? [" ", "<col=EB981F>The generals agreed on brown, the colour that goblins wore all along."] : []),
      ];
    },
  });
  game.keepBit(GRUBFOOT_COLOUR, (player) => (quest.at(player, Stage.blue) ? 1 : quest.at(player, Stage.brown) ? 2 : 0));

  // --- the generals

  const has = (player: Player, { at, item }: Trial) => quest.at(player, at) && player.backpack.has(item);
  for (const general of [BENTNOZE, WARTFACE]) {
    game.onGreet(general, (player, speaker) => argue(player, general, speaker));
    game.onTalk(general, { ask: "What is new in the village?", when: (player) => quest.isNew(player), run: (player) => begin(player) });
    for (const trial of TRIALS) {
      game.onTalk(general, { ask: trial.have, when: (player) => has(player, trial), run: (player) => show(player, trial) });
      game.onTalk(general, { ask: trial.where, when: (player) => quest.at(player, trial.at), run: (player) => directions(player, trial) });
      game.onItemOnNpc(trial.item, general, { ask: quest, when: (player) => has(player, trial), run: (player) => show(player, trial) });
    }
    game.onTalk(general, async (player, speaker) => {
      if (!quest.isDone(player)) { // he has said his greeting already
        await player.say("Why all this noise about a colour?", "asking");
        await both(player).bentnoze.say("Because Wartface is wrong about it.");
        return both(player).wartface.say("Because Bentnoze is wrong about it. You see? He can't even agree on who is wrong!", "angry");
      }
      await argue(player, general, speaker);
      await player.say("I thought you had settled on brown?", "asking");
      await both(player).wartface.say("We did! Then Bentnoze say it should be dark brown.", "angry");
      await both(player).bentnoze.say("And he say light brown! Light brown is nearly yellow!", "angry");
    });
    game.onItemOnNpc(Object.values(Mail), general, (player) => both(player)[general === BENTNOZE ? "bentnoze" : "wartface"].say("What we do with that? We have armour.", "confused"));
  }

  async function begin(player: Player) {
    const { wartface, bentnoze } = both(player);
    await player.say("What is new in the village?", "asking");
    await wartface.say("New goblin century begins! So we want new colour. Brown is for old century.");
    await bentnoze.say("Everybody agree on that. Then Wartface say green, and now half the village fight the other half.", "angry");
    const peace = "Can't you two make peace?", pick = "Shall I choose a colour for you?";
    while ((await player.choice([pick, peace])) === 1) {
      await player.say(peace, "asking");
      await bentnoze.say("Peace is good. Everybody can have peace who wear red.", "stern");
    }
    await player.say(pick, "asking");
    await wartface.say("Yes! Human pick green.", "happy");
    await bentnoze.say("Human pick red, or human go home.", "stern");
    const colour = await player.choice(["Red suits goblins.", "Green suits goblins.", "Have you thought of another colour?"]);
    if (colour < 2) {
      const [glad, cross] = colour ? [wartface, bentnoze] : [bentnoze, wartface];
      await player.say(colour ? "Green suits goblins." : "Red suits goblins.");
      await glad.say("Ha! Human has eyes in head!", "laughing");
      await cross.say("Human has nothing in head! Go away, human.", "angry");
      return;
    }
    await player.say("Have you thought of another colour? Not red, and not green.", "asking");
    await bentnoze.say("Then I don't win. But Wartface don't win either...", "confused");
    if (!(await quest.offer(player))) return;
    await quest.accepted(player, async () => {
      await wartface.say("We have to see it first. Bring armour, and Grubfoot will put it on.");
      await bentnoze.say("Orange! Bring orange armour first!", "happy");
      await directions(player, TRIALS[0]);
    });
  }

  async function directions(player: Player, trial: Trial) {
    const { wartface, bentnoze } = both(player), plain = trial.item === Mail.plain;
    await player.say(trial.where, "asking");
    if (plain) {
      await wartface.say("Brown is how goblin mail look before somebody put dye on it. Find some that nobody dyed.");
    } else await bentnoze.say("Take goblin mail. Put dye on it. Even a human can do that!", "scornful");
    for (;;) {
      const answer = await player.choice(["Where is goblin mail to be had?", ...(plain ? [] : ["Where does dye come from?"]), "I'm on my way."]);
      if (answer === 0) {
        await player.say("Where is goblin mail to be had?", "asking");
        await wartface.say("In crates. One behind this hut, one by the hut in the west, one on top of the gate.");
        await bentnoze.say("If they are empty, some goblin has it on. Ask him with a big stick.", "laughing");
      } else if (answer === 1 && !plain) {
        await player.say("Where does dye come from?", "asking");
        await wartface.say("From the witch in Draynor Village. Our dye come from her. She don't know that.", "sly");
      } else return;
    }
  }

  /** The suit is taken only when Grubfoot has shown it: who leaves in the middle still has it. */
  async function show(player: Player, trial: Trial) {
    const { backpack } = player;
    await player.say(trial.have);
    if (!has(player, trial)) return;
    await tryOn(player, trial.wears, trial.puts, trial.verdict, () => {
      if (trial.next !== undefined && has(player, trial) && backpack.remove(trial.item)) quest.advance(player, trial.next);
    });
    if (trial.next === undefined && has(player, trial) && backpack.remove(trial.item)) quest.finish(player);
  }

  // --- Grubfoot, whom the generals hear from anywhere in the hut

  const hush = (player: Player) => both(player).bentnoze.say("Grubfoot! Less talk!", "angry");
  game.onTalk(GRUBFOOT, async (player, grubfoot) => {
    if (quest.at(player, Stage.blue)) {
      await grubfoot.say("Grubfoot not like orange. A bird try to eat Grubfoot this morning.", "worried");
      await player.say("It must have thought you were a fruit.", "laughing");
    } else if (quest.at(player, Stage.brown)) {
      await grubfoot.say("Grubfoot not like blue. It is a sad colour.", "sad");
      await player.say("You look a little blue, yes.", "sly");
    } else if (quest.isDone(player)) return grubfoot.say("Grubfoot have old armour back! It has all the right holes.", "happy");
    else await grubfoot.say("On one day Grubfoot wear red, on next day green. Grubfoot get cold from all the changing!", "sad");
    await hush(player);
  });

  // --- the village: its goblins, and the crates

  game.onTalk(REDS, (_, goblin) => goblin.say("Red! Red! Green is for frogs!", "angry"));
  game.onTalk(GREENS, (_, goblin) => goblin.say("Green! Green! Red is for noses!", "angry"));
  // of their drops the bones and the mail (wiki "Goblin (Goblin Village)" revision 37337152); the rest is UNRESOLVED until data/rs3/wiki/drops.json has that page, and then this can go
  game.drop([...REDS, ...GREENS], { item: BONES });
  game.drop(REDS, { item: Mail.red, chance: MAIL_CHANCE });
  game.drop(GREENS, { item: Mail.green, chance: MAIL_CHANCE });

  const closing = new WeakMap<PlacedLoc, () => void>();
  for (const [shut, open] of Object.entries(DOORS)) {
    game.onLoc(Number(shut), "Open", ({ world }, door) => {
      const { doors, locs } = world, leaves = doors.opening(door, DOORS), removed = leaves.map((l) => l.closed), added = leaves.map((l) => l.open);
      const close = () => { if (added.every((leaf) => locs.has(leaf))) locs.change({ removed: added, added: removed }); };
      locs.change({ removed, added });
      for (const leaf of added) closing.set(leaf, close);
      if (door.y === THEIR_DOOR.y && THEIR_DOOR.x.includes(door.x)) world.after(DOOR_CLOSES, close);
    });
    game.onLoc(open, "Close", (_, leaf) => closing.get(leaf)?.());
  }

  // each gives one suit, once (wiki). UNRESOLVED: whether also before the quest; here they do, as the wiki's page of goblin mail ties them to no quest
  for (const [crate, emptied] of CRATES) game.onLoc(crate, "Search", async (player) => {
    if (player.vars.bit(emptied)) { player.message("You search the crate, but there is nothing left in it."); return; }
    if (!player.backpack.space(Mail.plain)) { player.message(FULL); return; }
    player.vars.setBit(emptied, 1);
    player.backpack.add(Mail.plain);
    await player.objectBox(Mail.plain, "There is a suit of goblin mail in the crate. You take it.");
  });
}

/** The two generals as they stand there, or only their voices when one is away. */
function both(player: Player): Record<"bentnoze" | "wartface", Speaker> {
  const voice = (id: number) => { const npc = player.world.npcs.nearest(id, player); return player.talkTo(npc && player.near(npc, HEARD) ? npc : id); };
  return { bentnoze: voice(BENTNOZE), wartface: voice(WARTFACE) };
}
const HEARD = 8;

/** What they are always at when somebody comes in; who was spoken to begins. */
async function argue(player: Player, first: number, speaker: Speaker) {
  const { bentnoze, wartface } = both(player), people = [bentnoze.npc, wartface.npc].filter((npc) => npc instanceof Npc);
  const turn = (to: (npc: Npc) => Npc | Player | null) => { for (const npc of people) npc.face(to(npc)); };
  await player.tidyAfter(async () => {
    if (people.length === 2) turn((npc) => people.find((other) => other !== npc)!);
    if (first === WARTFACE) {
      await wartface.say("Goblins wear green! Green like grass!", "angry");
      await bentnoze.say("Cows eat grass! You want cows to eat us? Red!", "angry");
      await wartface.say("Red like your nose! Nobody want to be your nose!", "laughing");
    } else {
      await bentnoze.say("Goblins wear red! Red like fire!", "angry");
      await wartface.say("And who fall into fire last week? Green!", "laughing");
      await bentnoze.say("Wartface push me! Everybody see that!", "shocked");
    }
  }, () => turn(() => null));
  if (speaker.npc instanceof Npc) player.talkTo(speaker.npc);
  await speaker.say("What you want, human? We are busy.", "stern");
}
