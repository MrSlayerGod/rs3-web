import type { Player } from "../../../player.ts";
import type { Quest } from "../../../quests.ts";
import { cutscene, fade, look } from "../../cutscene.ts";
import { closePanel, panelOf, showPanel } from "../../guidePanel.ts";
import { celebrate, setActive } from "../../questBook.ts";
import { AT, CAST, CITY, Item } from "./places.ts";
import { arrived, cast, goBlack, point, tell, type Run } from "./run.ts";
import { TOUR } from "./shots.ts";
import { Bit } from "./stages.ts";
import { ECTOPLASM_GIVEN, FAREWELL, FAREWELL_TALK, VISITOR } from "./words.ts";

/**
 * From the reward to the first text. CAPTURE_VERIFIED: T2170 to T2181, of which the first stop itself takes three. The window of the new level is still over that text then, as in the
 * recording, where it opens 7 ticks before (T2174): the game's own scripts show it for longer than that.
 */
const TO_FIRST_TEXT = 8;
/** The text at the end of the tour, at its first stop, and the button under each with its sound. */
const LAST = { ...TOUR[0], row: 7709 }, OK = "955:17", CLICK = { id: 36961, volume: 100 };

/**
 * The last words, the reward, and the tour through the city. CAPTURE_VERIFIED: T2052 to T2250. The quest is done before the tour, so who leaves in it has lost
 * nothing but the sight of it. DERIVED: that the tour is one cutscene with the talk; the live game has a screen for 4 ticks between the two, and it is black.
 */
export async function finale(player: Player, run: Run, quest: Quest) {
  const { world } = player;
  await goBlack(player, () => { world.teleport(player, run.place.at(AT.platform)); point(player, run, []); cast(player, run, CAST.farewell); });
  await cutscene(player, async () => {
    await tell(player, FAREWELL);
    await player.objectBox(Item.ectoplasm, ECTOPLASM_GIVEN);
    await tell(player, FAREWELL_TALK);
    fade(player, -7);
    await player.delay(2);
    quest.finish(player, { celebrates: false });
    player.message(`<col=A788DD>${VISITOR}`);
    world.teleport(player, CITY);
    look(player, TOUR[0].shot); // for the client, which loads that place in the dark
    await player.delay(TO_FIRST_TEXT);
    for (const [i, { row, player: at, shot }] of [...TOUR, LAST].entries()) {
      if (i) { fade(player, -7); await player.delay(2); }
      world.teleport(player, { ...at, plane: CITY.plane });
      await player.delay(1);
      look(player, shot); // before the wait: the client loads what the camera looks at, and would never be there
      await arrived(player);
      await player.delay(1);
      fade(player, 7);
      await player.tidyAfter(async () => {
        showPanel(player, panelOf(world, row));
        await player.click(OK);
        player.sound(CLICK.id, CLICK);
      }, () => closePanel(player));
    }
  }, { begins: "black", after: () => world.teleport(player, CITY) });
  finished(player, quest);
}
/** The game's window, once, also for who left before they saw it. */
export function finished(player: Player, quest: Quest) {
  if (player.vars.bit(Bit.seen)) return;
  player.vars.setBit(Bit.seen, 1);
  celebrate(player, quest);
  setActive(player, null);
}
