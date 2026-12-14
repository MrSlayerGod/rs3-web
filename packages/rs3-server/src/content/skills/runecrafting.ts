import { runesFor, savvy } from "../../../../rs3-mechanics/src/runecrafting.ts";
import type { Tile } from "../../actor.ts";
import type { Content } from "../../content.ts";
import { definitions } from "../../definitions.ts";
import { earn } from "../../effects.ts";
import type { Player } from "../../player.ts";
import { stillAt } from "../../repeat.ts";
import { hasTool } from "../../toolbelt.ts";

interface Rune { rune: number; name: string; altar: number; level: number; xp: number; period: number; exactly?: boolean; essence: "rune" | "pure" | "impure"; tiaraXp?: number }
interface Altar { rune: number; altar: number; ruins: number; portal: number; talisman: number; tiara: number; staff: number; inside: Tile; outside: Tile }
const RUNES = definitions<Rune>("wiki/runes"), ALTARS = definitions<Altar>("mechanics/altars");

const PURE = 7936, IMPURE = 55667;
/** What each kind of essence can be: the pure kind also does for what plain essence makes. */
const ESSENCE = { rune: [1436, PURE], pure: [PURE], impure: [IMPURE] };
/** These open every one of the ruins; the elemental one those of air, water, earth and fire. */
const OMNI = [13649, 13655, 13642], ELEMENTAL = { talisman: 5516, runes: [556, 555, 557, 554] };
const BLANK = { tiara: 5525, staff: 13629 };
/** UNRESOLVED: from the notes of OpenRS, which do not say where they saw them. */
const LOOK = { animation: 791, graphic: 186, height: 92 }, TICKS = 1;
/** In the order of the angle from the east. */
const DIRECTIONS = ["east", "north-east", "north", "north-west", "west", "south-west", "south", "south-east"];

/** Runes from essence at the altars of the temples, the ways in and out, and tiaras and staves. */
export function runecrafting(game: Content) {
  for (const rune of RUNES) {
    game.onLoc(rune.altar, "Craft runes", (player, altar) => bind(player, rune, () => stillAt(player, altar)));
    game.onItemOnLoc(ESSENCE[rune.essence], rune.altar, (player, _, altar) => bind(player, rune, () => stillAt(player, altar)));
  }
  for (const at of ALTARS) {
    const { name, tiaraXp = 0 } = RUNES.find((r) => r.rune === at.rune)!;
    const keys = [at.talisman, at.tiara, at.staff, ...OMNI, ...(ELEMENTAL.runes.includes(at.rune) ? [ELEMENTAL.talisman] : [])];
    const enter = (player: Player) => player.world.teleport(player, at.inside);
    game.onLoc(at.ruins, "Enter", (player) => {
      if (keys.some((key) => hasTool(player, key))) enter(player);
      else player.message(`You need a talisman, tiara or staff of the ${name.toLowerCase().replace(" rune", "")} altar to enter these ruins.`);
    });
    game.onItemOnLoc(keys, at.ruins, enter);
    game.onLoc(at.portal, "Enter", (player) => player.world.teleport(player, at.outside));
    game.onItem(at.talisman, "Locate", (player) => player.message(`The talisman pulls towards the ${directionTo(player, at.outside)}.`));
    game.onItemOnLoc([at.talisman, BLANK.tiara, BLANK.staff], at.altar, (player, { id }) => {
      const blank = id === at.talisman ? [BLANK.tiara, BLANK.staff].find((b) => player.backpack.has(b)) : id;
      if (blank === undefined || !player.backpack.has(at.talisman)) { player.message("You need a talisman of this altar, and a tiara or a runecrafting staff to bind it to."); return; }
      const slot = player.backpack.slots.findIndex((s) => s?.id === blank);
      player.backpack.remove(at.talisman);
      player.backpack.set(slot, { id: blank === BLANK.tiara ? at.tiara : at.staff, amount: 1 });
      show(player);
      if (blank === BLANK.tiara) earn(player, "runecrafting", tiaraXp);
    });
  }
}

const show = (player: Player) => { player.animate(LOOK.animation); player.graphic(LOOK.graphic, { height: LOOK.height }); };
const directionTo = (from: Tile, to: Tile) => DIRECTIONS[(Math.round(Math.atan2(to.y - from.y, to.x - from.x) / (Math.PI / 4)) + 8) % 8];

/**
 * All the essence of the backpack at once (wiki "Runecrafting" revision 37311075). A boosted level counts for what can be
 * made and how many; for the extra experience the base level, as that is built into the skill (same page, 29 September 2025).
 */
async function bind(player: Player, { rune, level, xp, period, exactly, essence }: Rune, there: () => boolean) {
  const { backpack, skills, world } = player, kinds = ESSENCE[essence], held = () => kinds.reduce((sum, kind) => sum + backpack.count(kind), 0);
  if (skills.level("runecrafting") < level) { player.message(`You need a Runecrafting level of ${level} to do that.`); return; }
  if (!held()) { player.message(`You need ${world.data.item(kinds.at(-1)!)!.name.toLowerCase()} to craft these runes.`); return; }
  show(player);
  await player.delay(TICKS);
  const amount = held();
  if (!amount || !there()) return;
  for (const kind of kinds) backpack.remove(kind, backpack.count(kind));
  player.give(rune, runesFor(amount, period, skills.level("runecrafting"), world.random, exactly));
  earn(player, "runecrafting", amount * xp * (essence === "impure" ? 1 : savvy(skills.base("runecrafting"))));
}
