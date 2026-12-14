import { between } from "../../../../rs3-mechanics/src/maths.ts";
import { inFight } from "../../combat/clock.ts";
import { barOf, changeAdrenaline, LIFE_BAR } from "../../combat/marks.ts";
import type { Content } from "../../content.ts";
import type { Player } from "../../player.ts";

/** Item params: life points it gives back, how many bites it has, and what its bites have in common. DOCUMENTED: cache; "Food" on the wiki (revision 37298265) has the same numbers. */
const HEALS = 963, BITES = 2970, SERVING = 2281;
/** Nothing else can be eaten for so long; pies are quick. Adrenaline that food costs in a fight. DOCUMENTED: wiki "Food" revision 37298265, "Adrenaline" revision 37341985. */
const EAT_TICKS = 3, PIE_TICKS = 1, COSTS = 30;
/** Food that is no solid food costs no adrenaline (same page). */
const SOFT = /karambwan$|blubber jellyfish$/i;
/** The next bite has the next number but one or two. */
const NEXT_REACH = 14;
/**
 * CAPTURE_VERIFIED: in a fight, with the sound (K451, K464, L353, L616: bread, shrimps, sharks; `rate` is what those four had), and
 * without one (V2857, V2863, V3521, V3524). The mark was there in all 25 meals; DERIVED: what others see, by its name in the cache.
 */
const Animation = { eat: 18001, eatInFight: 18002 }, SOUND = { id: 25052, volume: 150, delay: 15, rate: [232, 264] }, HEALED = { own: 143, others: 160 };

/**
 * Food. It gives back all it is worth at any level of Constitution since 2 March 2026 (wiki "Food"). What some food does
 * besides is content we don't have, as are drinks. The message and the mark
 * count only what was missing (V2863: 1819 of a shark's 2000). UNRESOLVED: eating with nothing missing; here neither is seen.
 */
export function constitution(game: Content) {
  game.onItem("any", "Eat", (player, { id, slot }) => {
    const { world, backpack } = player, item = world.data.item(id)!, heals = Number(item.params[HEALS] ?? 0), bites = Number(item.params[BITES] ?? 1);
    if (heals <= 0) { player.message("Nothing interesting happens."); return; }
    if (world.now < player.eatsAt || player.lifePoints <= 0) return;
    player.eatsAt = world.now + (/\bpie\b/i.test(item.name) ? PIE_TICKS : EAT_TICKS);
    const rest = bites > 1 ? nextBite(player, id) : undefined;
    backpack.set(slot, rest === undefined ? null : { id: rest, amount: 1 });
    if (player.enemy && !SOFT.test(item.name)) changeAdrenaline(player, -COSTS);
    const healed = Math.max(0, Math.min(Math.floor(heals / bites), player.maxLifePoints - player.lifePoints));
    player.animate(inFight(player, world.now) ? Animation.eatInFight : Animation.eat);
    player.sound(SOUND.id, { ...SOUND, rate: between(SOUND.rate[0], SOUND.rate[1], world.random) });
    player.message(`You eat the ${item.name.toLowerCase()}.`);
    if (!healed) return;
    player.setLifePoints(player.lifePoints + healed);
    player.message(`It restores ${healed} life points.`);
    player.hitBy(player, HEALED, healed);
    player.bar(LIFE_BAR, barOf(player.lifePoints, player.maxLifePoints));
  });
}

/** What is left after a bite: the next item that is a bite of the same. DERIVED: all 24 kinds in the cache are numbered so. */
function nextBite({ world: { data } }: Player, id: number) {
  const { params } = data.item(id)!;
  for (let next = id + 1; next <= id + NEXT_REACH; next++) {
    const other = data.item(next);
    if (other?.params[BITES] === params[BITES] && other?.params[SERVING] === params[SERVING] && other?.params[SERVING] !== undefined && other.inventoryActions.includes("Eat")) return next;
  }
  return undefined;
}
