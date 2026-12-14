import type { Content } from "../../content.ts";
import type { Player } from "../../player.ts";
import { award, owns, type JournalLine } from "../../quests.ts";
import { rituals } from "../../rituals.ts";
import { endFade, fade, travel } from "../cutscene.ts";
import { peopleOfUm } from "../npcs/cityOfUm.ts";
import { inOffice, swordComes, toTheCity } from "./necromancy/arrival.ts";
import { meeting } from "./necromancy/meeting.ts";
import { AT, CITY, Item, Loc, OFFICE, Person, PORTAL, SITE } from "./necromancy/places.ts";
import { arrange, lesson, prepareSite, rulesFor } from "./necromancy/ritual.ts";
import { enterUm, Music, runOf, tell, type Run } from "./necromancy/run.ts";
import { Ritual, ritualStep, Stage, Well, wellStep } from "./necromancy/stages.ts";
import { finished } from "./necromancy/tour.ts";
import { arrangeWell, manage, putTrolls, spirit, trollDied, wellLesson } from "./necromancy/well.ts";
import { AGAIN, IN_BETWEEN, PORTAL_ENTER, PORTAL_NEW, SITE_IS_FULL, type Voice } from "./necromancy/words.ts";

const JINGLE = 81848, XP = 200, ECTOPLASM = 25;
/** Those who stay in the city itself, and the well there. */
const IN_CITY = { malignius: 30289, ted: 30290 }, WELL = 127273;
/** A ghost troll that lies down, and which sounds one hears of it. CAPTURE_VERIFIED (T1877 to T1942). */
const TROLL = { attack: 34042, flinch: 34045, death: 34162, lands: 2, falls: 5, hurt: [50235, 50237, 50238, 50241, 50242], dies: [50234, 50232] };
const FAR = 15;
/** Malignius answers from the other end of the site. MEASURED: at 8 tiles, T1423; that it is no further is [I]. */
const HEARD = 10;

/**
 * Necromancy!. CAPTURE_VERIFIED: the stages, tiles, people, cameras, music and the order of everything, from a whole run of 14 December 2026
 * (R13 T838 to T2251). What it does not show is ours and says so; the words are ours. docs/mechanics/necromancy.md and rituals.md have what it opens.
 *
 * It is played in a copy of the City of Um (instances.ts), and goes on from its variables whenever the player steps through the portal.
 */
export default function necromancy(game: Content) {
  const quest = game.quest(493, {
    picture: Item.deathGuard, jingle: JINGLE,
    reward(player) {
      for (const item of [Item.deathGuard, Item.lantern]) if (!owns(player, item)) award(player, item);
      award(player, Item.ectoplasm, ECTOPLASM);
      player.skills.addXp("necromancy", XP);
      peopleOfUm(player);
    },
    journal(player) {
      const stage = quest.stage(player), ritual = ritualStep(player), well = wellStep(player), isDone = quest.isDone(player);
      const line = (from: boolean, done: boolean, text: string): JournalLine[] => (from || isDone ? [{ text, done: done || isDone }] : []);
      const atRitual = (from: number, to: number, text: string) => line(stage > Stage.ritual || (stage === Stage.ritual && ritual >= from), stage > Stage.ritual || ritual >= to, text);
      const atWell = (from: number, to: number, text: string) => line(stage > Stage.well || (stage === Stage.well && well >= from), stage > Stage.well || well >= to, text);
      return [
        ...line(true, stage >= Stage.struck, "There is a new *portal* outside *Draynor*. I want to know where it leads."),
        ...line(stage >= Stage.struck, stage >= Stage.told, "A sword came out of it and killed me, and *Death* himself had not seen that coming."),
        ...line(stage >= Stage.told, stage >= Stage.rasialGone, "*Death* wants to show me something in the *Underworld*. The portal at Draynor leads there."),
        ...line(stage >= Stage.rasialGone, stage >= Stage.ritual, "*Rasial*, the first necromancer, has robbed the *City of Um* of its spirits to make an army of them. Only another necromancer can stop him, and I am to be that one: one who asks first."), " ",
        ...line(stage >= Stage.ritual, stage > Stage.ritual, "*Malignius Mortifer* teaches me the craft. First I hold a *communion ritual*, to call a lost soul home."),
        ...atRitual(Ritual.dust, Ritual.explained, "I should sweep the *dust* off the ritual site."),
        ...atRitual(Ritual.focus, Ritual.lights, "I should lay *grubby bones* on the *pedestal*."),
        ...atRitual(Ritual.lights, Ritual.ink, "I should place *candles* on four of the spots for lights."),
        ...atRitual(Ritual.glyphs, Ritual.repair, "I should draw two *Commune glyphs* in ink."),
        ...atRitual(Ritual.repair, Ritual.ready, "I should repair the *old glyph*."),
        ...atRitual(Ritual.perform, Ritual.done, "All is ready. I should start the ritual on the *platform*."),
        ...line(stage >= Stage.spirit, stage >= Stage.well, "Somebody answered: *Ted*. The spirits live in the *Well of Souls*, at the north end."),
        ...atWell(Well.look, Well.siphon, "I should have a look into the *Well of Souls*."),
        ...atWell(Well.siphon, Well.trolls, "*Sostratus* has a *death guard* for me."),
        ...atWell(Well.trolls, Well.point, "Two *ghost trolls* want to fight me. I should wield the death guard."),
        ...atWell(Well.point, Well.chosen, "I have a *talent point*. I should spend it at the *Well of Souls*."),
        ...atWell(Well.chosen, Well.over, "*Sostratus* has a *skull lantern* for me, to call spirits with."),
        ...line(stage >= Stage.armed, false, "*Death* has some last words for all of us."),
        ...(isDone ? [" ", "<col=EB981F>The Well of Souls will fill again, one communion at a time. Rasial is waiting."] : []),
      ];
    },
  });

  // what the map has nowhere near
  game.onStart(({ ground }) => ground.loadConfigs?.([Loc.questPlatform, SITE.wall.id, ...OFFICE.locs.map(({ id }) => id)]));

  // --- the portals

  game.onLoc(Loc.portal, "Enter", async (player) => {
    if (quest.isDone(player)) return travel(player, CITY); // [I]: where to
    if (quest.isNew(player)) await tell(player, PORTAL_NEW);
    if (player.world.instances.full) return player.messageBox(SITE_IS_FULL);
    if (quest.isNew(player)) {
      if (!(await quest.offer(player))) return;
      await tell(player, PORTAL_ENTER);
    }
    await story(player);
  });
  game.onLoc(Loc.wayOut, "Enter", (player) => travel(player, PORTAL)); // [I]: before the one at Draynor; in the quest's copy it lets one leave it, and go on later

  /** From wherever the player is in it. */
  async function story(player: Player) {
    const before = (stage: number) => quest.stage(player) < stage, full = () => player.messageBox(SITE_IS_FULL);
    prepareSite(player);
    if (before(Stage.struck)) await swordComes(player, quest);
    if (before(Stage.told) && !(await inOffice(player, quest))) return full();
    if (before(Stage.inUm)) await toTheCity(player, quest);
    const run = await intoUm(player);
    if (!run) return full();
    if (before(Stage.ritual)) await meeting(player, run, quest);
    if (before(Stage.spirit)) return lesson(player, run, quest);
    return quest.at(player, Stage.spirit) ? spirit(player, run, quest) : wellLesson(player, run, quest);
  }
  /** Into the copy, with everything in it as the player left it. The screen is black for who comes into the middle of a scene, which begins so. */
  async function intoUm(player: Player): Promise<Run | undefined> {
    const is = (...stages: number[]) => quest.at(player, ...stages), inScene = !is(Stage.ritual, Stage.well) || (is(Stage.ritual) && ritualStep(player) >= Ritual.done) || (is(Stage.well) && wellStep(player) === Well.trolls);
    let run: Run | undefined, stays = false;
    await player.uninterrupted(() => player.tidyAfter(async () => {
      if (!is(Stage.inUm)) { fade(player, -7); await player.delay(2); } // after the film it is black already
      run = await enterUm(player, is(Stage.ritual, Stage.armed) ? AT.platform : is(Stage.spirit, Stage.well) ? AT.well : AT.first);
      if (!run) return;
      if (is(Stage.ritual)) arrange(player, run); else if (is(Stage.spirit, Stage.well, Stage.armed)) arrangeWell(player, run); else player.musicHere(Music.death, () => runOf(player) === run, 150);
      if (is(Stage.well) && wellStep(player) === Well.fight) putTrolls(player, run);
      await player.delay(1);
      if (inScene) { stays = true; return; }
      fade(player, 7);
      await player.delay(2);
    }, () => { if (!stays) endFade(player); }));
    return run;
  }

  // --- in the copy

  const before = rituals.rules;
  rituals.rules = (player) => (player.instance ? rulesFor(player, quest) : undefined) ?? before(player);
  game.onLoc(WELL, "Manage", { ask: quest, when: (player) => quest.at(player, Stage.well) && !!runOf(player), run: manage });

  game.talkFrom(Person.malignius, HEARD);
  const people: [Voice, number][] = [["death", Person.death], ["malignius", Person.malignius], ["lupe", Person.lupe], ["sostratus", Person.sostratus], ["ted", Person.ted]];
  /** Who goes on with it: the others have a word for the player. */
  const GOES_ON: Record<number, Voice[]> = { [Stage.ritual]: ["malignius"], [Stage.well]: ["malignius", "ted", "sostratus"], [Stage.armed]: ["death", "malignius", "ted", "lupe", "sostratus"] };
  for (const [voice, npc] of people) game.onTalk(npc, async (player) => {
    const run = runOf(player), stage = quest.stage(player), say = IN_BETWEEN[voice];
    if (!run) return;
    if (GOES_ON[stage]?.includes(voice)) return stage === Stage.ritual ? lesson(player, run, quest) : wellLesson(player, run, quest);
    if (say) await tell(player, [say]);
  });

  game.fighter(Person.trolls, {
    attack: TROLL.attack, flinch: TROLL.flinch, death: TROLL.death, lands: TROLL.lands, falls: TROLL.falls, sounds: { hurt: TROLL.hurt },
    falling: (npc) => npc.noise({ id: TROLL.dies[Person.trolls.indexOf(npc.type as never)], range: FAR }), mayAttack: (player) => quest.at(player, Stage.well) && wellStep(player) === Well.fight,
  });
  game.onNpcDeath((player, npc) => { if (Person.trolls.includes(npc.type as never)) trollDied(player, npc, quest); });
  // [I]: nobody loses anything to the trolls, and may go at them again at once
  const inFight = (player: Player) => (runOf(player) && quest.at(player, Stage.well) ? runOf(player) : undefined);
  game.safeDeath((player) => inFight(player)?.place.at(AT.well));
  game.onDeath((player) => { const run = inFight(player); if (run && wellStep(player) === Well.fight) putTrolls(player, run); });

  // --- afterwards

  for (const name of ["malignius", "ted"] as const) game.onTalk(IN_CITY[name], { ask: quest, when: (player) => quest.isDone(player), async run(player, npc) {
    const about = AGAIN[name], picked = await player.choice([...about.map(({ asks }) => asks), "Nothing, I only came to say hello."]);
    await player.say(about[picked]?.asks ?? "Nothing, I only came to say hello.", picked < about.length ? "asking" : "happy");
    for (const [, text, mood] of about[picked]?.answer ?? []) await npc.say(text, mood);
  } });
  // [I]: who left the game in the tour sees the window when they are back
  game.onReady((player) => { if (quest.isDone(player) && !player.locked) finished(player, quest); });
}
