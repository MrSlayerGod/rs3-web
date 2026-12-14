import type { PlacedLoc } from "../../../../rs3-collision/src/walkMap.ts";
import * as maths from "../../../../rs3-mechanics/src/mining.ts";
import type { Rs3ItemRecord } from "../../../../rs3-formats/src/itemRecords.ts";
import type { Content } from "../../content.ts";
import { earn, effectiveLevel } from "../../effects.ts";
import type { Player } from "../../player.ts";
import { FULL, repeat, stillAt } from "../../repeat.ts";
import { room } from "../../storage.ts";
import { chooseTool } from "../../toolbelt.ts";
import { giveOre } from "./miningOres.ts";
import { looksOf, oresOf, pickaxeOf, ROCKS, type Rock } from "./miningRocks.ts";
import { glowsFor, isLarge, keepFor, leaveBehind, light, use } from "./rockertunities.ts";

const PICKAXES = { category: 67 };
/** Bars above the head: how far the next ore is, and the stamina. UNRESOLVED: 5 is the stamina's by how both bars go at T504; at level 1 there is none to see. */
const ORE_BAR = 13, STAMINA_BAR = 5, FULL_BAR = 255;
/** CAPTURE_VERIFIED: T480, T488, T538: marks with the recorded numbers on them; varbit: the player has turned them off. */
const CRITICAL = { mark: 243, amount: 5, sound: 36735 }, ROCKERTUNITY = { mark: 239, amount: 4 }, NO_MARKS = 27189;
/** CAPTURE_VERIFIED: T478 to T550: what flies off the rock with each swing. */
const CHIPS = { small: { graphic: 7168, height: 0 }, large: { graphic: 7169, height: 100 } }, CHIPS_DELAY = 29;
/** Varbit: what is left of the stamina. */
const STAMINA = 43187;
/** DOCUMENTED: wiki "Mining" revision 37335280; the multiplier with no, one and two of the rock's levels reached. */
const MULTIPLIER = [4, 5, 6];
const TOO_HARD = "<col=EB2F2F>Your pickaxe is a lower level than this mining node, so you are getting reduced rates.";

/** How far a player is with the next ore of a kind of rock, wherever they mine it. */
export const progressOf = (player: Player, { rock, progress }: Rock) => (progress ? player.vars.bit(progress) : player.counters.get(`mining ${rock}`) ?? 0);
/** UNRESOLVED: the variable holds whole numbers, so a swing's tenth (from low stamina) does not count here; whether the game drops it is not known. */
function keepProgress(player: Player, { rock, progress }: Rock, won: number) {
  if (progress) player.vars.setBit(progress, Math.floor(won)); else player.counters.set(`mining ${rock}`, Math.floor(won));
}

/** What content with its own rules, e.g. a lesson, wants to know. */
export interface MiningEvents {
  /** another rock started to glow */
  glowing?(rock: PlacedLoc): void;
  /** an ore came; false stops */
  mined?(item: number): boolean | void;
}

/** Mining until the backpack is full or the player does something else. Rocks don't run out. */
export async function mine(player: Player, rock: Rock, loc: PlacedLoc, events: MiningEvents = {}) {
  const { data, random } = player.world, { skills, vars } = player, ores = oresOf(data, rock), possible = () => ores.filter((o) => skills.level("mining") >= o.level);
  const least = Math.min(...ores.map((o) => o.level));
  if (!possible().length) { player.message(`You need a Mining level of ${least} to mine this rock.`); return; }
  const worth = (item?: Rs3ItemRecord) => { const p = item && pickaxeOf(data, item); return p ? maths.averagePickaxe(p) : 0; };
  const { tool } = chooseTool(player, PICKAXES, "mining", worth), pickaxe = tool && pickaxeOf(data, tool);
  if (!tool || !pickaxe) { player.message("You need a pickaxe to mine this rock. You do not have a pickaxe which you have the Mining level to use."); return; }
  const looks = looksOf(tool.id), chips = isLarge(loc) ? CHIPS.large : CHIPS.small;
  const reached = (levels: readonly number[] = []) => levels.filter((level) => skills.level("mining") >= level).length;
  const most = () => maths.maxStamina(skills.level("mining"), skills.level("agility"));
  if (pickaxe.penetration < rock.hardness) player.message(TOO_HARD);
  keepFor(player, rock);
  vars.setBit(STAMINA, most());

  const swing = () => {
    const good = glowsFor(player, loc), roll = maths.rollPickaxe(pickaxe, random), chance = maths.criticalPercent(skills.level("mining")) + 5 * reached(rock.core?.criticals);
    const critical = random() * 100 < chance, stamina = vars.bit(STAMINA);
    const damage = Math.max(0, maths.swingDamage({
      mining: effectiveLevel(player, "mining"), strength: effectiveLevel(player, "strength"), penetration: pickaxe.penetration, hardness: rock.hardness,
      roll: good ? maths.averagePickaxe(pickaxe) : roll, critical: critical ? maths.criticalBonus(skills.level("mining")) : 0,
      stamina: maths.staminaFactor(stamina, most()), rockertunity: good ? MULTIPLIER[reached(rock.core?.rockertunities)] : 1,
    }));
    vars.setBit(STAMINA, Math.max(0, stamina - maths.STAMINA_PER_SWING));
    if (good) use(player);
    const marks = !vars.bit(NO_MARKS);
    if (good && marks) player.hit(ROCKERTUNITY.mark, ROCKERTUNITY.amount);
    if (critical) {
      player.sound(CRITICAL.sound, { volume: 250 });
      if (marks) player.hit(CRITICAL.mark, CRITICAL.amount);
    }
    return damage;
  };

  await player.tidyAfter(() => repeat(player, {
    first: maths.FIRST_SWING_TICKS, every: maths.SWING_TICKS, ahead: 1,
    shown() {
      if (looks) player.animate(most() > 0 && vars.bit(STAMINA) === 0 ? looks.tired : looks.swing);
      player.graphicAt(chips.graphic, loc, { height: chips.height, delay: CHIPS_DELAY });
    },
    ready: () => stillAt(player, loc) && (possible().some((o) => room(player, o.item) > 0) || FULL),
    act() {
      const damage = swing(), { ores: gained, won } = maths.dig(progressOf(player, rock), damage, rock.durability);
      keepProgress(player, rock, won);
      earn(player, "mining", maths.swingXp(damage, rock.xp));
      const glowing = rock.core && light(player, rock, loc);
      if (glowing) events.glowing?.(glowing);
      player.bar(ORE_BAR, gained ? FULL_BAR : Math.floor((won * FULL_BAR) / rock.durability));
      if (most() > 0) player.bar(STAMINA_BAR, Math.floor((vars.bit(STAMINA) * FULL_BAR) / most()));
      if (!gained) return;
      const item = giveOre(player, rock, possible());
      return events.mined?.(item);
    },
  }), () => { for (const bar of [ORE_BAR, STAMINA_BAR]) player.bar(bar, null); });
}

export function mining(game: Content) {
  for (const rock of ROCKS) game.onLoc(rock.locs, "Mine", (player, loc) => mine(player, rock, loc));
  game.onWalk(leaveBehind);
}
