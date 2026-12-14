import type { Player } from "../../../player.ts";
import type { Quest } from "../../../quests.ts";
import { black } from "../../cutscene.ts";
import { AT, CAST, MALIGNIUS_COMES, NEWCOMERS_GO, Person } from "./places.ts";
import { cast, inScene, join, tell, type Run } from "./run.ts";
import { Stage } from "./stages.ts";
import { A_TUTOR, LEFT_BEHIND, MALIGNIUS_MARVELS, MALIGNIUS_NAMED, MALIGNIUS_PANICS, MALIGNIUS_SEES, MALIGNIUS_WAKES, NEWCOMERS, RASIAL, WHO_WAS_HE } from "./words.ts";

const Comes = { graphic: 1577, animation: 8941, sound: { id: 5527, volume: 150 } }, PANICS = 21994, MARVELS = 20096;

/**
 * Rasial, those he left behind, and the tutor. CAPTURE_VERIFIED: T1054 to T1347, with each step in the tick of the click before it. The
 * screen is black as it begins. Who left in the middle comes back to the part they were in [I].
 */
export async function meeting(player: Player, run: Run, quest: Quest) {
  const is = (stage: number) => quest.stage(player) === stage, npc = (id: number) => run.people.get(id)!;
  cast(player, run, is(Stage.inUm) ? CAST.rasial : is(Stage.rasialGone) || is(Stage.alone) ? CAST.newcomers : CAST.gathered);
  await inScene(player, async () => {
    if (is(Stage.inUm)) {
      await tell(player, RASIAL);
      quest.advance(player, Stage.rasialGone);
      await black(player, () => cast(player, run, CAST.newcomers));
    }
    if (is(Stage.rasialGone)) {
      await tell(player, WHO_WAS_HE);
      quest.advance(player, Stage.alone);
    }
    if (is(Stage.alone)) {
      for (const [id, to] of Object.entries(NEWCOMERS_GO)) npc(Number(id)).goal = run.place.at(to);
      await tell(player, NEWCOMERS);
      quest.advance(player, Stage.gathered);
      await black(player, () => cast(player, run, CAST.gathered));
    }
    if (is(Stage.gathered)) {
      await tell(player, LEFT_BEHIND);
      quest.advance(player, Stage.tutored);
    }
    await tell(player, A_TUTOR);
    await player.delay(1);
    const tutor = join(player, run, MALIGNIUS_COMES);
    tutor.graphic(Comes.graphic);
    tutor.animate(Comes.animation);
    player.sound(Comes.sound.id, Comes.sound);
    await player.delay(2);
    await tell(player, MALIGNIUS_WAKES);
    await player.delay(1);
    tutor.turnTo(npc(Person.death));
    await tell(player, MALIGNIUS_NAMED);
    tutor.animate(PANICS);
    await tell(player, MALIGNIUS_SEES);
    await player.delay(1);
    await tell(player, MALIGNIUS_PANICS);
    tutor.animate(MARVELS);
    await tell(player, MALIGNIUS_MARVELS);
    quest.advance(player, Stage.ritual);
  }, { after: () => { player.world.teleport(player, run.place.at(AT.platform)); cast(player, run, CAST.ritual); } });
}
