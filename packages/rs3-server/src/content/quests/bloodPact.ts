import type { Content } from "../../content.ts";
import type { Player, Speaker } from "../../player.ts";
import { award, owns } from "../../quests.ts";
import { BOW, Caitlin, Kayle, killed, Reese, SECOND_SWORD, STAFF, SWORD, WEAPONS } from "./bloodPact/cultists.ts";
import { dungeon } from "./bloodPact/dungeon.ts";
import { Music, recall, Stage, XENIA_OUTSIDE } from "./bloodPact/run.ts";
import { reply, WHAT_PACT, type Question } from "./bloodPact/xenia.ts";
import type { Skill } from "../../skills.ts";

/** The lamp has no experience in the cache: what it gives is in its text only. Varbit: it has been used. */
const LAMP = 30358, LAMP_USED = 21220, LAMP_SKILLS: readonly Skill[] = ["attack", "defence", "strength", "ranged", "magic"], LAMP_XP = 100;

const JINGLE = 22990;

/**
 * The Blood Pact. CAPTURE_VERIFIED: the stages, tiles, animations, music and the order of everything that a whole run of
 * 13 December 2026 shows, with all three spared and the swords taken. What it does not show is from the wiki ("The Blood
 * Pact" revision 37333319, its transcript 37329020 and quick guide 36837563, "Xenia" 37342629) or ours, and says so. The words are ours.
 *
 * The catacombs are a place of one's own until the quest is done (instances.ts); bloodPact/dungeon.ts has them.
 */
export default function bloodPact(game: Content) {
  const quest = game.quest(335, {
    picture: SWORD, jingle: JINGLE,
    reward: (player) => award(player, LAMP),
    journal(player) {
      const stage = quest.stage(player), past = (other: number) => stage >= other, line = (from: number, done: number, text: string) => (past(from) ? [{ text, done: past(done) }] : []);
      const fate = (who: typeof Kayle, name: string) => (killed(player, who) ? `I killed *${name}*.` : `I let *${name}* go.`);
      return [
        { text: "*Xenia* met me in the *graveyard of Lumbridge*. Three followers of Zamorak have dragged a young woman into the *catacombs*, and I promised to help.", done: true }, " ",
        { text: "I should go down into the catacombs. The entrance is right beside Xenia, and she will follow me.", done: past(Stage.inside) },
        ...line(Stage.inside, Stage.alone, "One of them guards the door to the north. Xenia and I will take him together."),
        ...line(Stage.alone, Stage.kayle, "Xenia was hit by an arrow, and I have to go on alone. She gives me food and advice. First there is the archer, *Kayle*: he is best fought up close."),
        ...line(Stage.kayle, Stage.kayleGone, "I have beaten *Kayle*. I should decide what becomes of him."),
        ...(past(Stage.kayleGone) ? [{ text: fate(Kayle, "Kayle"), done: true }] : []),
        ...line(Stage.kayleGone, Stage.caitlin, "The wizard *Caitlin* is behind the *tomb door* in the west. A bow reaches her across the hall."),
        ...line(Stage.caitlin, Stage.gates, "I have beaten *Caitlin*. A *winch* south of where I stood lowers the gates on the way to her."),
        ...line(Stage.gates, Stage.caitlinGone, "The gates are down. I should go round to *Caitlin* and decide what becomes of her."),
        ...(past(Stage.caitlinGone) ? [{ text: fate(Caitlin, "Caitlin"), done: true }] : []),
        ...line(Stage.caitlinGone, Stage.reeseDown, "Their leader *Reese* is down the stairs in the west, with the prisoner. Magic is best against him."),
        ...line(Stage.reeseDown, Stage.reeseGone, "I have beaten *Reese*. I should talk to him."),
        ...(past(Stage.reeseGone) ? [{ text: killed(player, Reese) ? "I killed *Reese*, and that was what his ritual needed." : "*Reese* took poison, and that was what his ritual needed.", done: true }] : []),
        ...line(Stage.reeseGone, Stage.nurnGone, "The tomb broke open, and the necromancer *Dragith Nurn* came out of it. I have to send him back."),
        ...line(Stage.nurnGone, Stage.outside, "I should untie *Ilona* in the hall of the catacombs and bring her out."),
        ...line(Stage.outside, 60, "Ilona is safe. *Xenia* waits in the graveyard to talk about my reward."),
        ...(quest.isDone(player) ? [" ", "<col=EB981F>The pact is broken. Dragith Nurn is still somewhere below."] : []),
      ];
    },
  });

  // --- Xenia in the graveyard

  const HELP = "You can count on me.", WHO = "Who are you?", NO = "I can't stay.", CHOOSE = "Choose an option:";
  async function introduce(player: Player, xenia: Speaker) {
    await player.say(WHO, "asking");
    await xenia.say("Xenia. I was an adventurer before most people here were born. There is a guild for champions in Varrock, and I was there when its first stone was laid.");
    await xenia.say("These days I leave the running to others. Which is why I am standing here, looking for somebody like you.");
  }
  game.onTalk(XENIA_OUTSIDE, { ask: quest, first: true, when: (player) => quest.isNew(player), async run(player, xenia) {
    await xenia.say("You come at the right time! I could do with a pair of strong arms.", "neutral");
    for (;;) {
      const first = await player.choice(["What is the matter?", WHO, NO], CHOOSE);
      if (first === 2) { await player.say(NO); return; }
      if (first === 1) { await introduce(player, xenia); continue; }
      await player.say("What is the matter?", "asking");
      await xenia.say("I saw three people in the colours of Zamorak go down into the catacombs. They had a young woman with them, and she did not go of her own will.", "stern");
      await xenia.say("Time was when I would have gone after them by myself. But three at once, at my age...", "sad");
      break;
    }
    for (;;) {
      const second = await player.choice([HELP, WHO, NO], CHOOSE);
      if (second === 2) { await player.say(NO); return; }
      if (second === 1) { await introduce(player, xenia); continue; }
      if (!(await quest.offer(player))) return;
      await quest.accepted(player, async () => {
        await player.say("Of course I'll help. Let's get her out of there.", "calm");
        await xenia.say("I knew it as soon as I saw you. Thank you!", "happy");
        await xenia.say("There is no time to lose. Go on in, the stairs are right behind you, and I'll be at your heels.", "neutral");
      });
      return;
    }
  } });
  game.onTalk(XENIA_OUTSIDE, { ask: quest, first: true, when: (player) => quest.isGoing(player), run: (player, xenia) => (quest.at(player, Stage.outside) ? finale(player, xenia) : xenia.say("Down the stairs, when you are ready. I'll be right behind you.", "neutral")) });

  dungeon(game, quest, finale);

  // --- the end

  const NOT_WOUNDED: Question = { ask: "That wound of yours was for show, wasn't it?", says: ["You have good eyes. The arrow was real, and it hurt. But I have walked on with worse.", "I wanted to see what you would do without me. It was the quickest way to find out."] };
  const ABOUT_IT: Question[] = [
    { ask: "You let them keep that woman, to test me?", says: ["I was never far away. Had you fallen, I would have been down there before she could scream.", "Somebody has to do this when I no longer can, and I have to know who."] },
    { ask: "And if I had died down there?", says: ["You? You are an adventurer to the bone. People like you get up again when others would stay down."] },
    { ask: "Did I pass?", says: ["Better than I did at your age. The world can use more of your kind, and I'm glad that we met."], mood: "happy" },
  ];
  const WHAT_NOW: Question = { ask: "What will become of the catacombs?", mood: "neutral", says: ["Reese got what he wanted: somebody died at that tomb, and the way to the lower catacombs is open. The dead walk about down there.", "As long as nobody commands them, they stay where they are. I'll tell Father Aereck to keep people away. But you may go down, if you want to test yourself."] };
  const WHO_WAS_HE: Question = { ask: "Tell me about Dragith Nurn.", mood: "sad", says: ["A wizard of the tower, and a gifted one. What he learned about the dead he taught himself, in secret, under this very town.", "He took bodies from this graveyard. When I found him out he was an old man, and sick of what he had done. I talked him into ending it.", "What he had raised could not be laid to rest, so he shut it in below, and built these catacombs on top.", "The tomb upstairs was only there to hide the way down. He knew what would become of him when he died, and locked himself in with them."] };
  async function askAbout(player: Player, xenia: Speaker) {
    await reply(player, xenia, NOT_WOUNDED);
    for (;;) {
      const asked = await player.choice([...ABOUT_IT.map(({ ask }) => ask), "Something else."]);
      if (asked >= ABOUT_IT.length) return;
      await reply(player, xenia, ABOUT_IT[asked]);
    }
  }

  const missing = (player: Player) => WEAPONS.filter((item) => !owns(player, item));
  const OF: Record<number, string> = { [BOW]: "Kayle's shortbow", [STAFF]: "Caitlin's staff", [SWORD]: "Reese's sword", [SECOND_SWORD]: "Reese's off-hand sword" };
  /** What the player has not picked up, or has lost. With a full backpack it goes to the bank, where the live game has one come back. */
  async function bringWeapons(player: Player) {
    recall(player, WEAPONS);
    for (const item of missing(player)) {
      award(player, item);
      await player.objectBox(item, `Xenia gives you ${OF[item]}.`);
    }
  }

  async function finale(player: Player, xenia: Speaker) {
    const READY = "That is all I wanted to know.";
    if (!asked.has(player)) {
      await player.say("Is Dragith Nurn gone for good?", "asking");
      await xenia.say("His kind never is. But you have driven him back into the deep, and it will be a while before he shows himself again.", "neutral");
    }
    asked.add(player);
    await xenia.say("Keep the weapons of those three. You have earned them.", "calm");
    if (missing(player).length) { await xenia.say("You left some of them lying down there, so I brought them along."); await bringWeapons(player); }
    await xenia.say("Is there anything that you want to know before you go?", "asking");
    for (let what = [READY, NOT_WOUNDED.ask, WHAT_NOW.ask]; ;) {
      const picked = what[await player.choice(what)];
      if (picked === READY) break;
      if (picked === WHAT_NOW.ask) await reply(player, xenia, WHAT_NOW); else await askAbout(player, xenia);
      what = what.filter((one) => one !== picked);
    }
    await player.say(READY, "calm");
    await xenia.say("Then farewell, adventurer. I'll be here if you ever want to talk about it.", "neutral");
    if (quest.finish(player)) player.world.after(1, () => player.music(Music.graveyard));
  }
  /** Who has heard already what became of Dragith, in this visit to the game. */
  const asked = new WeakSet<Player>();

  game.onTalk(XENIA_OUTSIDE, { ask: quest, first: true, when: (player) => quest.isDone(player), async run(player, xenia) {
    if (!player.vars.bit(LAMP_USED) && !owns(player, LAMP)) {
      await xenia.say("You lost your lamp? I keep another one for such cases.", "surprised");
      award(player, LAMP);
      await player.objectBox(LAMP, "Xenia gives you a combat experience lamp.");
    }
    await xenia.say("Good to see you again, adventurer.", "calm");
    const ASK = "I keep thinking about the catacombs.", LOST = "Some of those weapons are gone.", GO = "I'm off.";
    for (;;) {
      const what = [ASK, ...(missing(player).length ? [LOST] : []), GO], picked = what[await player.choice(what, CHOOSE)];
      if (picked === GO) { await xenia.say("Take care of yourself."); return; }
      if (picked === LOST) { await player.say(LOST); await xenia.say("So I heard. A friend of mine in the guild found them and sent them to me."); await bringWeapons(player); continue; }
      for (const all = [NOT_WOUNDED, WHAT_NOW, WHAT_PACT, WHO_WAS_HE]; ;) {
        const one = all[await player.choice([...all.map(({ ask }) => ask), GO])];
        if (!one) return;
        if (one === NOT_WOUNDED) await askAbout(player, xenia); else await reply(player, xenia, one);
      }
    }
  } });

  // --- the lamp

  game.onItem(LAMP, "Rub", async (player, { slot }) => {
    const { backpack, skills, vars } = player;
    if (await player.choice([`Gain ${LAMP_XP} Attack, Defence, Strength, Ranged and Magic XP.`, "Cancel."], "Rub lamp?") === 1 || backpack.slots[slot]?.id !== LAMP) return;
    backpack.set(slot, null);
    vars.setBit(LAMP_USED, 1);
    for (const skill of LAMP_SKILLS) skills.addXp(skill, LAMP_XP);
    await player.objectBox(LAMP, `You think back to the catacombs, and it all makes sense: ${LAMP_XP} XP in each of Attack, Defence, Strength, Ranged and Magic.`);
  });
}
