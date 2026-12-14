import type { Content } from "../../content.ts";
import { earn } from "../../effects.ts";
import type { Player } from "../../player.ts";
import { FULL } from "../../repeat.ts";

export const WHEAT = 1947, POT = 1931, POT_OF_FLOUR = 1933;
/** Mill Lane Mill: wheat around it, hopper and lever on its top floor, and the bin below, which shows whether flour is in it. Other mills have locs of their own. */
const Loc = { wheat: [15506, 15507, 15508], hopper: 70034, lever: 2718, bin: 36880 };
/** The varp that the bin shows: how much flour is in it; the same for all mills. DOCUMENTED: 30 at most, one wheat in the hopper, and a point of Cooking for each pot (wiki "Pot of flour" revision 37335022). */
const FLOUR = 3193, MOST = 30, XP = 1;
/** The game has no variable for it here, so it is kept under this name. */
const IN_HOPPER = "grain in hopper";
/** Names of the cache's animations: `human_pickupfloor`, `qip_cook_hopper_grain`, and the lever's `mill_lever_activated`. */
const PICK = 827, POUR = 3572, LEVER = 3273;
/** UNRESOLVED: the wiki only says that wheat is soon back ("Wheat (scenery)" revision 37272158). */
const WHEAT_TICKS = 10;

/** From wheat to flour. The messages are ours. */
export function mill(game: Content) {
  game.onLoc(Loc.wheat, "Pick", async (player, loc) => {
    if (!player.backpack.space(WHEAT)) { player.message(FULL); return; }
    player.animate(PICK);
    await player.delay(1);
    if (!player.world.locs.has(loc) || !player.backpack.add(WHEAT)) return;
    player.world.locs.replace(loc, null, WHEAT_TICKS);
  });

  const fill = async (player: Player) => {
    if (player.counters.get(IN_HOPPER)) { player.message("There is already wheat in the hopper. Use the controls to grind it."); return; }
    if (!player.backpack.has(WHEAT)) { player.message("You have no wheat to put into the hopper."); return; }
    player.animate(POUR);
    await player.delay(2);
    if (!player.backpack.remove(WHEAT)) return;
    player.counters.set(IN_HOPPER, 1);
    player.message("You pour the wheat into the hopper.");
  };
  game.onLoc(Loc.hopper, "Fill", fill);
  game.onItemOnLoc(WHEAT, Loc.hopper, fill);

  game.onLoc(Loc.lever, "Operate", (player, loc) => {
    const { counters, vars, world } = player, flour = vars.get(FLOUR), ground = counters.get(IN_HOPPER) && flour < MOST;
    world.locs.animate(loc, LEVER);
    if (ground) { counters.delete(IN_HOPPER); vars.set(FLOUR, flour + 1); }
    player.message(ground ? "The wheat is ground, and the flour falls into the bin below." : flour >= MOST ? "The flour bin below is full." : "There is nothing in the hopper to grind.");
  });
  const scoop = (player: Player) => {
    const { backpack, vars } = player, flour = vars.get(FLOUR);
    if (!flour) { player.message("The bin is empty."); return; }
    if (!backpack.has(POT)) { player.message("You need an empty pot to put the flour in."); return; }
    vars.set(FLOUR, flour - 1);
    backpack.remove(POT);
    backpack.add(POT_OF_FLOUR);
    earn(player, "cooking", XP);
    player.message("You fill a pot with flour.");
  };
  game.onLoc(Loc.bin, "Take-flour", scoop);
  game.onItemOnLoc(POT, Loc.bin, scoop);
}
