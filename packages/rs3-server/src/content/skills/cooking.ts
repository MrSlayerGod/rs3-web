import type { PlacedLoc } from "../../../../rs3-collision/src/walkMap.ts";
import { HIGH_RESOLUTION, type Endpoints } from "../../../../rs3-mechanics/src/chance.ts";
import type { Content } from "../../content.ts";
import { definitions } from "../../definitions.ts";
import { attempt } from "../../effects.ts";
import type { Found } from "../../makeMenu.ts";
import type { Player } from "../../player.ts";
import { batches, refusal } from "../../production.ts";
import type { Recipe } from "../../recipes.ts";
import { stillAt } from "../../repeat.ts";
import { tend } from "./bonfires.ts";
import { FIRES, LOGS } from "./firemaking.ts";
import { indexOf, make, makeOneOf, type Place } from "./making.ts";

/** Food that burns: the chance not to at level 1 and 99, on a range, and where a fire or cooking gauntlets have their own. From the level `stops` it can't go wrong on a range. */
export interface Food extends Endpoints { item: number; name: string; raw: number[]; burnt: number; stops: number; fire?: Endpoints; gauntlets?: Endpoints }
export const FOOD = new Map(definitions<Food>("wiki/cooking").map((food) => [food.item, food]));

const GAUNTLETS = 775;
/** Cooking capes, also with a hood, trimmed or retro: nothing burns (wiki Burnt food, revision 37054897, DOCUMENTED). */
const CAPES = [9801, 9802, 31288, 34284, 34285, 34635, 34636, 34637];
/** CAPTURE_VERIFIED: the first is done 3 ticks after the click (T277 to T280, T345 to T348), with this sound and animation. The next ones take 4 (data/rs3/wiki/production.json). */
export const FIRST = 3, COOKING = { animation: 35803, sound: 10070 };

/** The menus of the window for a range and a fire, and what the wiki calls the places. */
export const RANGE = { menus: [6794], names: ["Range", "Range, Fire"] }, FIRE = { menus: [6809], names: ["Fire", "Range, Fire"] };
const RANGES = /^(range|cooking range( \(lit\))?|stove|clay oven|oven|large oven|steel range|fancy range|outdoor range|cooks' guild range|grill|barbecue)$/i;
const FLAMES = /^(fire|fireplace|firepit( with (hook|pot))?|fire ?pit|(warm )?camp ?fire|bonfire|spit roast)$/i;
/** DOCUMENTED (wiki Bonfire, revision 37330580): a tenth more experience on a fire that a player made. */
const OWN_FIRE = 0.1;

const isFire = (kind: typeof RANGE) => kind === FIRE;
/** What sort of place to cook a loc is; undefined when it is none. Portable ranges and others with effects of their own are not known here. */
export function kindOf(name = "") { return RANGES.test(name) ? RANGE : FLAMES.test(name) ? FIRE : undefined; }

/** The chance not to burn something for this player at a place, or undefined for what can't burn. */
export function endpointsOf(player: Player, food: Food, onFire: boolean): Endpoints | undefined {
  if (player.worn.items.some(({ id }) => CAPES.includes(id))) return undefined;
  return (player.worn.has(GAUNTLETS) ? food.gauntlets : undefined) ?? (onFire ? food.fire : undefined) ?? food;
}

/** Who cooks on a fire that a player made. */
const onOwnFire = new WeakSet<Player>();

function placeOf(player: Player, loc: PlacedLoc, kind: typeof RANGE): Place {
  return {
    ...kind, first: FIRST, ...COOKING, there: () => stillAt(player, loc),
    outcome({ entry }: Recipe) {
      const food = FOOD.get(entry), chance = food && endpointsOf(player, food, isFire(kind));
      return !chance || attempt(player, "cooking", HIGH_RESOLUTION, chance) ? undefined : { item: food.burnt, xp: false, message: `You accidentally burn the ${food.name.toLowerCase().replace(/^cooked /, "")}.` }; // UNRESOLVED: the words
    },
  };
}

/** What the player could cook there of what they have; of one item when given. Without numbers for burning it can't be cooked. */
function cookable(player: Player, menus: readonly number[], item?: number): Found[] {
  const index = indexOf(player.world.data, menus), items = item === undefined ? [...new Set(player.backpack.items.map((i) => i.id))] : [item];
  return [...new Set(items.flatMap((id) => index.from(id)))].filter(({ recipe }) => FOOD.has(recipe.entry));
}

/** Cooks on a range or a fire. With only one thing to make it starts at once, without the window (CAPTURE_VERIFIED T345 to T347). */
export async function cook(player: Player, loc: PlacedLoc, item?: number) {
  const kind = kindOf(player.world.ground.config(loc.id)?.name);
  if (!kind) { player.message("Nothing interesting happens."); return; }
  const found = cookable(player, kind.menus, item), place = placeOf(player, loc, kind);
  if (!found.length) { player.message(isFire(kind) && item !== undefined && cookable(player, RANGE.menus, item).length ? "You can't cook that on a fire." : "Nothing interesting happens."); return; } // the first: wiki Fire, revision 37266404
  if (FIRES.includes(loc.id)) onOwnFire.add(player);
  await player.tidyAfter(async () => {
    const [only] = found;
    if (found.length === 1 && batches(player, only.recipe) === 1 && !refusal(player, only.recipe)) await make(player, only.recipe, { category: only.category, times: 1 }, place);
    else await makeOneOf(player, found, place);
  }, () => onOwnFire.delete(player));
}

/** Cooking at the ranges and fires of the world, and on the fires of players. Dough and the like are made in the hands (making.ts). */
export function cooking(game: Content) {
  game.onModify((player, skill) => (skill === "cooking" && onOwnFire.has(player) ? [{ stage: "xp", share: OWN_FIRE }] : []));
  game.onItemOnLoc([...FOOD.values()].flatMap((food) => food.raw), "any", (player, { id }, loc) => cook(player, loc, id));
  for (const option of ["Cook at", "Cook on", "Cook"]) game.onLoc("any", option, (player, loc) => cook(player, loc));
  // UNRESOLVED: the game asks in a window of its own ("Choose a tool") what to do with a fire; here the dialogue does
  game.onLoc(FIRES, "Use", async (player, fire) => {
    const logs = player.backpack.items.find(({ id }) => LOGS.has(id)), food = cookable(player, FIRE.menus).length > 0;
    const add = logs && (!food || (await player.choice(["Cook", "Add to bonfire"])) === 1);
    await (add ? tend(player, fire, logs.id) : cook(player, fire));
  });
}
