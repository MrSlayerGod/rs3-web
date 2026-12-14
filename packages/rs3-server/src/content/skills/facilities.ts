import type { PlacedLoc } from "../../../../rs3-collision/src/walkMap.ts";
import type { Content } from "../../content.ts";
import type { Player } from "../../player.ts";
import { indexOf, makeAt, makeOneOf, placeAt, type Place } from "./making.ts";

/** A kind of object to make things at: its name and options in the cache, the menus of the window, and the wiki's names for it. */
interface Facility { loc: RegExp; options: readonly string[]; menus: readonly number[]; names: readonly string[] }
const FACILITIES: readonly Facility[] = [
  { loc: /^spinning wheel$/i, options: ["Spin"], menus: [10644], names: ["Spinning wheel"] },
  { loc: /^loom$/i, options: ["Weave"], menus: [7042], names: ["Loom"] },
  { loc: /^pott(er's|ery) wheel$/i, options: ["Form"], menus: [7004], names: ["Potter's wheel"] },
  { loc: /^pottery oven$/i, options: ["Fire", "Use"], menus: [7006], names: ["Pottery oven"] },
  { loc: /^(sink|fountain|well|water ?pump|water barrel|water trough|water pool|waterpump)$/i, options: ["Fill"], menus: [7051], names: ["Water source"] },
  { loc: /^furnace$/i, options: [], menus: [6985, 6984, 6978, 8365], names: ["Furnace"] },
  { loc: /^(summoning |empowered )?obelisk$/i, options: ["Infuse pouch"], menus: [6932], names: ["Obelisk", "Summoning obelisk"] },
  { loc: /^archaeologist's workbench$/i, options: ["Restore"], menus: [9481, 8845, 8681, 8680, 3000, 1657, 7998, 7997], names: ["Archaeologist's workbench"] },
  { loc: /^sawmill$/i, options: ["Process planks", "Cut plank"], menus: [13148], names: ["Sawmill"] },
];
/** Places the cache asks for as if they were something to unlock, by its number (kind 64): the recipes of artefacts have 1, those of planks 17. Whether the player is at one is up to the place. */
const PLACE = 64, PLACES = { workbench: 1, sawmill: 17 };
/** Tanners have "Tan hide"; Sbott has prices of his own (the cache's categories 6989 and 6990). */
const TANNING = 6989, SBOTT = { npc: 1041, category: 6990 };

/** What is made at an object or by someone: spinning, weaving, pottery, jewellery, glass, filling vessels, tanning, pouches and scrolls, artefacts, planks. */
export function facilities(game: Content) {
  for (const id of Object.values(PLACES)) game.unlock(PLACE, id, () => true);
  const of = (player: Player, { id }: PlacedLoc) => { const name = player.world.ground.config(id)?.name ?? ""; return FACILITIES.filter((f) => f.loc.test(name)); };
  const at = (player: Player, loc: PlacedLoc, { menus, names }: Facility) => placeAt(player, loc, menus, ...names);
  for (const option of FACILITIES.flatMap((f) => f.options)) game.onLoc("any", option, async (player, loc) => {
    const facility = of(player, loc).find((f) => f.options.includes(option));
    if (facility) await makeAt(player, at(player, loc, facility)); else player.message("Nothing interesting happens.");
  });
  game.onItemOnLoc("any", "any", async (player, { id }, loc) => {
    const facility = of(player, loc).find((f) => indexOf(player.world.data, f.menus).from(id).length);
    await (facility ? makeAt(player, at(player, loc, facility), id) : makeOneOf(player, []));
  });
  const tan = (category: number, ...names: string[]) => (player: Player, npc: { x: number; y: number; plane: number }) => {
    const place: Place = { menus: [category], names, there: () => player.near(npc, 1) };
    return makeAt(player, place);
  };
  game.onNpc("any", "Tan hide", tan(TANNING, "Tanner", "Sbott"));
  game.onNpc(SBOTT.npc, "Tan hide", tan(SBOTT.category, "Tanner", "Sbott"));
}
