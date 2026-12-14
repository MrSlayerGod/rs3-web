import type { PlacedLoc } from "../../../../rs3-collision/src/walkMap.ts";
import { caughtDamage, pickpocketChance } from "../../../../rs3-mechanics/src/thieving.ts";
import type { Content } from "../../content.ts";
import { definitions } from "../../definitions.ts";
import { baseLifePoints } from "../../../../rs3-mechanics/src/life.ts";
import { earn } from "../../effects.ts";
import { optionsOf } from "../../ground.ts";
import type { Npc } from "../../npc.ts";
import type { Player } from "../../player.ts";
import { repeat } from "../../repeat.ts";
import { TICK_MS } from "../../world.ts";
import { rollLoot, take, type LootTable } from "./loot.ts";

interface Stolen extends LootTable { level: number; xp: number; page: string }
interface Target extends Stolen { npcs: number[]; damage: number; percent: number }
interface Stall extends Stolen { stalls: number[]; seconds: number }

/** Ticks from one try to the next, and that who is caught stands stunned (wiki "Thieving" revision 37237960). */
const EVERY = 3, STUNNED = 5;
/** UNRESOLVED: from the notes of OpenRS; the recordings have no thief. */
const PICKING = 881;

/** Picking pockets, and stealing from stalls. */
export function thieving(game: Content) {
  for (const target of definitions<Target>("wiki/pickpocketing")) game.onNpc(target.npcs, "Pickpocket", (player, npc) => pickpocket(player, npc, target));
  for (const stall of definitions<Stall>("wiki/stalls")) game.onLoc(stall.stalls, "Steal from", (player, loc) => steal(player, loc, stall));
}

/** UNRESOLVED: that the owner and guards who see it step in is not here. Nothing in the sources says how far they see. */
function steal(player: Player, loc: PlacedLoc, stall: Stall) {
  const { ground, locs, random } = player.world, config = ground.config(loc.id);
  if (refused(player, stall.level)) return;
  // the empty one is another that the wiki names, or the next number when that has the same name
  const empty = [...stall.stalls, loc.id + 1].find((id) => ground.config(id)?.name === config?.name && !optionsOf(ground.config(id)).some(Boolean));
  if (empty === undefined) { player.message("You can't steal from that stall yet."); return; }
  if (!take(player, rollLoot(stall, random))) return;
  earn(player, "thieving", stall.xp);
  locs.replace(loc, empty, Math.round((stall.seconds * 1000) / TICK_MS));
}

function refused(player: Player, level: number) {
  const short = player.skills.level("thieving") < level;
  if (short) player.message(`You need a Thieving level of ${level} to do that.`);
  return short;
}

/** Picks the same pocket until the player is caught. How often they tried counts for this one and this time only. */
async function pickpocket(player: Player, npc: Npc, target: Target) {
  const { world, skills } = player;
  if (refused(player, target.level)) return;
  let tries = 0, aware = false, caught = false;
  const chance = () => pickpocketChance(skills.level("thieving"), target.level, tries + 1);
  const warn = () => {
    if (!aware && chance() < 100) player.message("Your pickpocket target becomes aware of your presence.");
    aware ||= chance() < 100;
  };
  warn();
  await player.tidyAfter(() => repeat(player, {
    every: EVERY, animation: PICKING,
    ready() {
      npc.stayFor(player); // DERIVED: who walked on would be out of reach
      return npc.hidden || npc.lifePoints <= 0 ? "Too late; they're dead." : player.near(npc, 1);
    },
    act() {
      caught = world.random() * 100 >= chance();
      tries++;
      if (caught || !take(player, rollLoot(target, world.random))) return false;
      earn(player, "thieving", target.xp);
      warn();
    },
  }), () => npc.leaveAlone(player));
  if (!caught) return;
  npc.face(player);
  world.combat.harm(player, caughtDamage(target.damage, target.percent, baseLifePoints(skills.base("constitution"))));
  if (player.lifePoints) await player.uninterrupted(() => player.delay(STUNNED));
  npc.face(null);
}
