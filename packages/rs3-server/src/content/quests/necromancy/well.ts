import type { Npc } from "../../../npc.ts";
import type { Player } from "../../../player.ts";
import type { Quest } from "../../../quests.ts";
import { siteOf } from "../../../rituals.ts";
import { hasTalent } from "../../../talents.ts";
import { black, look, shotIn, turnView } from "../../cutscene.ts";
import { panelOf, showPanel } from "../../guidePanel.ts";
import { addTalentXp, chosenTalent, openWell } from "../../skills/wellOfSouls.ts";
import { AT, CAST, Item, Person, TED_COMES, TROLLS, WELL } from "./places.ts";
import { cast, join, Music, point, runOf, scene, tell, voice, type Run } from "./run.ts";
import { SCENES } from "./shots.ts";
import { Bit, reach, Ritual, Stage, Well, wellStep } from "./stages.ts";
import { handOnce } from "./supplies.ts";
import { finale } from "./tour.ts";
import { ABOUT_GUARD, ABOUT_LANTERN, ATTACK, GUARD_GIVEN, IT_WORKED, LANTERN_GIVEN, LEARNED, LOOK, LOOK_AGAIN, SOULS_AND_FIGHTS, TED_GREETS, TED_MEETS, TED_PROUD, TEST_IT, THERE_ARE_TROLLS, WELL_CAN_WAIT, WELL_FOUGHT } from "./words.ts";

/** The first talent, which conjures the skeleton: a row of table 233. */
const SKELETON = 7607;
/** A spirit that comes out of the lake. */
const RISES = { graphic: 7900, sound: { id: 5527, volume: 150 } };
/** How a troll appears, and what each is worth: 40 in the skill, and half a talent point, in tenths. CAPTURE_VERIFIED (T1904, T1942). */
const TROLL = { appears: 34038, xp: 40, talent: 400 };
/** Shows the book of abilities with those of Necromancy, and the box that says which to use. */
const BOOK = { script: 8310, window: 42 }, FIGHT_PANEL = 7725;
const WINDOW = 1222, LOOKS = 5;
/** Where the player's camera looks after the two scenes here: at the well, then at the trolls (T1768, T1864). */
const VIEW = { well: 9216, trolls: 1 };

/** The soul that was called, and what it has to say. CAPTURE_VERIFIED: T1667 to T1769. */
export async function spirit(player: Player, run: Run, quest: Quest) {
  const { place } = run, atWell = () => { player.world.teleport(player, place.at(AT.well)); cast(player, run, CAST.well); }, isNew = quest.at(player, Stage.ritual);
  await scene(player, () => { siteOf(player).close(); point(player, run, []); if (isNew) cast(player, run, CAST.ritual); else atWell(); }, async () => {
    if (isNew) {
      await tell(player, IT_WORKED);
      look(player, shotIn(place, SCENES.well));
      await player.delay(1);
      player.graphicAt(RISES.graphic, place.at(TED_COMES));
      await player.delay(2);
      join(player, run, TED_COMES);
      player.sound(RISES.sound.id, RISES.sound);
      await player.delay(2);
      await tell(player, TED_GREETS);
      reach(player, "ritual", Ritual.over);
      quest.advance(player, Stage.spirit);
      await black(player, atWell);
    }
    await tell(player, TED_MEETS);
    quest.advance(player, Stage.well);
  }, { after: () => cast(player, run, CAST.fight) });
  turnView(player, VIEW.well);
  await wellLesson(player, run, quest);
}

/** Everything as it is at this step, for who comes into the copy. */
export function arrangeWell(player: Player, run: Run) {
  cast(player, run, CAST.fight);
  player.musicHere(Music.city, () => runOf(player) === run, 150);
}

/** What is said next, until it is the player's turn; from the step, as that at the ritual site. `won`: just now. CAPTURE_VERIFIED: T1767 to T2052. */
export async function wellLesson(player: Player, run: Run, quest: Quest, won = false) {
  const is = (...steps: number[]) => steps.includes(wellStep(player)), friend = run.people.get(Person.sostratus);
  if (is(Well.look, Well.looking)) { point(player, run, [WELL]); watchWell(player, run, quest); return tell(player, LOOK); }
  if (is(Well.siphon)) {
    point(player, run, friend ? [friend] : []); // who clicks away finds the way back by that [I]
    await tell(player, SOULS_AND_FIGHTS);
    if (!(await handOnce(player, Item.deathGuard, GUARD_GIVEN))) return;
    await tell(player, ABOUT_GUARD);
    reach(player, "well", Well.trolls);
  }
  if (is(Well.trolls)) return trollsCome(player, run);
  if (is(Well.fight)) { arrows(player, run); return tell(player, ATTACK); }
  if (is(Well.point)) {
    point(player, run, [WELL]);
    watchWell(player, run, quest);
    if (won) {
      await tell(player, WELL_FOUGHT);
      const { x, y } = run.place.at(AT.ted);
      await player.walkTo(x, y);
      await tell(player, TED_PROUD);
    }
    return tell(player, LOOK_AGAIN);
  }
  if (is(Well.chosen)) {
    point(player, run, friend ? [friend] : []);
    await tell(player, LEARNED);
    if (!(await handOnce(player, Item.lantern, LANTERN_GIVEN))) return;
    point(player, run, []);
    await tell(player, ABOUT_LANTERN);
    reach(player, "well", Well.over);
    quest.advance(player, Stage.armed);
  }
  if (quest.at(player, Stage.armed)) await finale(player, run, quest);
}

// --- the well

/** "Manage", while the quest is at it: only to look at first, and for the first talent once there is a point. */
export function manage(player: Player) {
  const step = wellStep(player);
  if (step > Well.looking && step < Well.point) { player.start(() => tell(player, WELL_CAN_WAIT)); return; }
  reach(player, "well", Well.looking);
  openWell(player, { locked: step < Well.point });
}
/** Notes when they have looked, or have the talent and closed the window. No script waits for that: they may walk off with it open. CAPTURE_VERIFIED: T1805, the window goes five ticks after the click on a talent; [I]: that closing it does as well. */
function watchWell(player: Player, run: Run, quest: Quest) {
  let wasOpen = false, chosen = 0;
  run.watch = () => {
    const step = wellStep(player), isOpen = player.screen.isOpen(WINDOW), goOn = () => { run.watch = () => {}; point(player, run, []); player.start(() => wellLesson(player, run, quest)); };
    if (step >= Well.point) {
      if (hasTalent(player, SKELETON)) reach(player, "well", Well.chosen);
      if (!isOpen && wellStep(player) === Well.chosen) goOn();
      return;
    }
    if (isOpen && chosenTalent(player) && ++chosen > LOOKS) player.closeModals();
    if (wasOpen && !player.screen.isOpen(WINDOW)) { reach(player, "well", Well.siphon); goOn(); }
    wasOpen = isOpen;
  };
}

// --- the trolls

/** CAPTURE_VERIFIED: T1846 to T1866. */
async function trollsCome(player: Player, run: Run) {
  const { place } = run;
  await scene(player, () => { player.world.teleport(player, place.at(AT.well)); point(player, run, []); cast(player, run, CAST.well); player.musicHere(Music.city, () => runOf(player) === run, 150); }, async () => {
    await tell(player, TEST_IT);
    putTrolls(player, run);
    await player.delay(3);
    look(player, shotIn(place, SCENES.trolls));
    await player.delay(2);
    await voice(player, "ted").held(THERE_ARE_TROLLS, "neutral", 4, { goesOn: true });
    reach(player, "well", Well.fight);
    arrows(player, run);
    await player.delay(2);
  }, { after: () => cast(player, run, CAST.fight), back: async () => { await player.delay(1); putTrolls(player, run); player.screen.script(BOOK.script, BOOK.window); } });
  turnView(player, VIEW.trolls);
  arrows(player, run);
  showPanel(player, panelOf(player.world, FIGHT_PANEL));
  await tell(player, ATTACK);
}
/** Those that are left, each as good as new: also for who comes back, and for who fell [I]. */
export function putTrolls(player: Player, run: Run) {
  const { npcs } = player.world;
  for (const troll of run.trolls) npcs.remove(troll);
  run.trolls.clear();
  for (const spawn of TROLLS) {
    if (isDead(player, spawn.id)) continue;
    const troll = npcs.spawn(run.place.at(spawn), player);
    troll.animate(TROLL.appears);
    run.trolls.add(troll);
  }
  if (wellStep(player) === Well.fight) arrows(player, run);
}
const bitOf = (type: number) => Bit.trolls[TROLLS.findIndex(({ id }) => id === type)];
const isDead = ({ vars }: Player, type: number) => vars.bit(bitOf(type)) === 1;
const arrows = (player: Player, run: Run) => point(player, run, [...run.trolls]);

/** A troll is gone. It counts once, also for who falls before the other one does. */
export function trollDied(player: Player, troll: Npc, quest: Quest) {
  const run = runOf(player);
  if (!run?.trolls.delete(troll) || isDead(player, troll.type)) return;
  player.vars.setBit(bitOf(troll.type), 1);
  player.skills.addXp("necromancy", TROLL.xp); // as in the recording: none for the other skills of a fight
  addTalentXp(player, TROLL.talent);
  arrows(player, run);
  if (!TROLLS.every(({ id }) => isDead(player, id))) return;
  reach(player, "well", Well.point);
  player.start(() => wellLesson(player, run, quest, true));
}
