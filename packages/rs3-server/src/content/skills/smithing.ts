import type { PlacedLoc } from "../../../../rs3-collision/src/walkMap.ts";
import { BLOW_TICKS, blowWork, heatAfterBlow, heatFactor, HEAT_PER_BLOW } from "../../../../rs3-mechanics/src/smithing.ts";
import type { Content } from "../../content.ts";
import { earn } from "../../effects.ts";
import type { Player } from "../../player.ts";
import { fits, nextGo, refusal } from "../../production.ts";
import { recipeOf } from "../../recipes.ts";
import { FULL, repeat, stillAt } from "../../repeat.ts";
import { takeAll } from "../../storage.ts";
import { hasTool } from "../../toolbelt.ts";
import { announce } from "./announce.ts";
import { chooseMetalwork, type Choosing, type Step } from "./metalWindow.ts";
import { baseWork, heatOf, metalOf, startsHot } from "./smithingMetals.ts";
import { playOne } from "./sounds.ts";
import { stationsOf, worksOn } from "./stations.ts";
import { isProduct, itemOf, keep, projectsOf, recipeFor, UNFINISHED, xpLeftAt } from "./unfinished.ts";

const HAMMER = 32622, INTO_FORGE = 32627, HEAT_BAR = 5, WORK_BAR = 13, FULL_BAR = 255;
const barOf = (value: number, most: number) => Math.min(FULL_BAR, Math.floor((value * FULL_BAR) / most));
/**
 * What is heard and seen of a blow by how much the heat helped it. CAPTURE_VERIFIED: high at T632 to T648, low at T615,
 * none at T617, with one or more of these sounds; the rest of each set by its names (ms2018_anvil_..., revision 949).
 * UNRESOLVED: the sparks at medium heat.
 */
const BLOWS: Record<number, { sparks: number; sounds: number[] }> = {
  20: { sparks: 7170, sounds: [36305, 36306, 36309, 36310, 36312, 36314, 36320] },
  16: { sparks: 7170, sounds: [36357, 36363, 36364, 36370, 36371, 36374, 36377] },
  13: { sparks: 7171, sounds: [36321, 36328, 36333, 36335, 36341, 36342, 36346] },
  10: { sparks: -1, sounds: [36380, 36729, 36730, 36731, 36732, 36733, 36734] },
};
const STRIKE_DELAY = 15, FINISHED = [37155, 37160, 37165, 37171], BEGIN = 36280, AT_FULL_HEAT = [36739, 36740, 36968];
/** Varp: how many were begun at once. */
const BEGUN = 11811;
/** Item param: the kind of anvil it takes. */
const MADE_ON = 7803;
const Text = {
  begun: (name: string) => `You create an unfinished item and begin to work it: ${name}.`,
  cold: "<col=EB2F2F>Your item has run out of heat. It's very slow to work. Heat it at a forge.",
  hot: (name: string) => `Your unfinished item is at full heat: ${name}. Use the anvil.`,
  finished: (name: string) => `You finish smithing: ${name}.`,
};
const nameOf = (player: Player, item: number) => player.world.data.item(item)?.name ?? "";

/** What content with its own rules, e.g. a lesson, changes and wants to know. */
export interface SmithingEvents { rows?: Choosing; did?(step: Step): void; /** an item is done; false stops */ finished?(item: number): boolean | void }

/** The window, and then the materials become unfinished items: as many as were asked for and there is room for. Gives what of, when there is any. */
async function begin(player: Player, at: PlacedLoc, atForge: boolean, { rows, did }: SmithingEvents): Promise<number | undefined> {
  const { backpack, vars, world: { data } } = player, chosen = await chooseMetalwork(player, at, false, rows, did), recipe = chosen && recipeOf(data, chosen.product);
  if (!recipe) return undefined;
  if (!isProduct(data, recipe.entry) || !recipe.work) { player.message("You can't make that here yet."); return undefined; }
  const problem = refusal(player, recipe) ?? (nextGo(player, recipe) ? undefined : "You don't have the materials to make that.");
  if (problem) { player.message(problem); return undefined; }
  const metal = metalOf(data, recipe), heat = atForge || startsHot(player, metal) ? heatOf(player, metal).most : HEAT_PER_BLOW;
  let begun = 0;
  while (begun < chosen.amount) {
    const go = nextGo(player, recipe);
    if (!go) break;
    if (!fits(player, UNFINISHED, 1, go.taken)) { player.message(FULL); break; }
    const { emptied } = takeAll(player, go.taken)!;
    backpack.set(emptied ?? backpack.slots.indexOf(null), itemOf(data, { product: recipe.entry, work: 0, heat, xpLeft: xpLeftAt(recipe, 0) }));
    begun++;
  }
  if (!begun) return undefined;
  player.sound(BEGIN, { volume: 150 });
  vars.set(BEGUN, begun);
  return recipe.entry;
}

/** At an anvil: goes on with what is unfinished, or lets the player begin something. */
export async function smith(player: Player, anvil: PlacedLoc, events: SmithingEvents = {}, choose = !projectsOf(player).length) {
  if (choose) {
    const begun = await begin(player, anvil, false, events);
    if (begun === undefined) return;
    player.animate(HAMMER);
    playOne(player, BLOWS[10].sounds, { delay: STRIKE_DELAY });
    announce(player, Text.begun(nameOf(player, begun)));
  }
  await hammer(player, anvil, events);
}

/** Blow after blow on the first unfinished item, then on the next. Stopping loses nothing: the state is on the item. */
async function hammer(player: Player, anvil: PlacedLoc, { finished }: SmithingEvents) {
  const { world: { data } } = player, toldCold = new Set<number>();
  const ready = () => {
    const [project] = projectsOf(player);
    if (!project || !stillAt(player, anvil)) return false;
    if (Number(data.item(project.product)?.params[MADE_ON] ?? 0) !== worksOn(anvil.id)) return "You can't work on that here."; // UNRESOLVED: the game's words
    return recipeFor(player, project).tools.every((any) => any.some((tool) => hasTool(player, tool))) || "You need a hammer to work the metal with.";
  };
  await player.tidyAfter(() => repeat(player, {
    every: BLOW_TICKS, ready,
    act() {
      const [project] = projectsOf(player), recipe = recipeFor(player, project), metal = metalOf(data, recipe), { base, most } = heatOf(player, metal);
      // DOCUMENTED (wiki "Smithing" revision 37332242): who began it with a boost that is gone works at half speed for no experience
      const able = recipe.needs.every(({ skill, level }) => player.skills.level(skill) >= level);
      const { sparks, sounds } = BLOWS[heatFactor(project.heat, base)], before = xpLeftAt(recipe, project.work), wasWarm = project.heat > 0;
      project.work = Math.min(recipe.work, project.work + blowWork(project.heat, base, baseWork(player, metal), able ? 1 : 0.5));
      project.heat = heatAfterBlow(project.heat);
      const gained = able ? before - xpLeftAt(recipe, project.work) : 0, done = project.work >= recipe.work;
      project.xpLeft -= gained;
      player.animate(HAMMER);
      player.graphic(sparks);
      playOne(player, sounds, { delay: STRIKE_DELAY });
      player.bar(HEAT_BAR, barOf(project.heat, most));
      player.bar(WORK_BAR, barOf(project.work, recipe.work));
      if (done) finish(player, project.slot, recipe); else keep(player, project);
      if (gained && recipe.xp[0]) earn(player, recipe.xp[0].skill, gained / 10);
      if (!done && !project.heat && wasWarm && !toldCold.has(project.slot)) { toldCold.add(project.slot); announce(player, Text.cold, true); }
      return done ? finished?.(recipe.item) : undefined;
    },
  }), () => { for (const bar of [HEAT_BAR, WORK_BAR]) player.bar(bar, null); });
}

function finish(player: Player, slot: number, { item, amount }: { item: number; amount: number }) {
  const { backpack } = player;
  if (backpack.stacks(item) && backpack.has(item)) { backpack.set(slot, null); backpack.add(item, amount); }
  else backpack.set(slot, { id: item, amount });
  playOne(player, FINISHED);
  player.message(Text.finished(nameOf(player, item)));
}

/** At a forge: heats the first unfinished item, or lets the player begin something, which is then hot at once. */
export async function heat(player: Player, forge: PlacedLoc, events: SmithingEvents = {}, choose = !projectsOf(player).length) {
  const { world: { data } } = player;
  if (choose && await begin(player, forge, true, events) === undefined) return;
  const state = () => { const [project] = projectsOf(player); return project && { project, ...heatOf(player, metalOf(data, recipeFor(player, project))) }; };
  await player.tidyAfter(() => repeat(player, {
    every: 1, ready: () => { const now = state(); return stillAt(player, forge) && now !== undefined && now.project.heat < now.most; },
    act() {
      const { project, most, perTick } = state()!;
      project.heat = Math.min(most, project.heat + perTick);
      player.animate(INTO_FORGE);
      keep(player, project);
      player.bar(HEAT_BAR, barOf(project.heat, most));
    },
  }), () => player.bar(HEAT_BAR, null));
  const now = state();
  if (!now || now.project.heat < now.most) return;
  playOne(player, AT_FULL_HEAT);
  announce(player, Text.hot(nameOf(player, now.project.product)));
}

export function smithing(game: Content) {
  const anvils = stationsOf("anvil"), forges = stationsOf("forge");
  game.onLoc(anvils, "Smith", (player, anvil) => smith(player, anvil));
  game.onLoc(anvils, "Open smithing interface", (player, anvil) => smith(player, anvil, {}, true));
  game.onLoc(forges, "Heat", (player, forge) => heat(player, forge));
  game.onLoc(forges, "Open smithing interface", (player, forge) => heat(player, forge, {}, true));
  game.onItemOnLoc(UNFINISHED, anvils, (player, _, anvil) => smith(player, anvil));
  game.onItemOnLoc(UNFINISHED, forges, (player, _, forge) => heat(player, forge));
}
