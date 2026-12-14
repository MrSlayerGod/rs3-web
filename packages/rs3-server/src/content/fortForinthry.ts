import type { Content } from "../content.ts";
import { chooseToMake } from "../makeWindow.ts";
import type { Player } from "../player.ts";
import { award } from "../quests.ts";
import { DIRECTIONS } from "../../../rs3-protocol/src/index.ts";
import { travel } from "./cutscene.ts";

/**
 * Fort Forinthry is one place for everybody, and each player sees what they have built of it: buildings, walls and people are multi locs and multi NPCs of the
 * cache that follow the player's varbits (docs/places.md has the table). So nothing here builds or hides anything: a quest sets the varbit. The ground is the
 * same for all too, built or not, as the map's own flags block where the outlines of the buildings are.
 */
export const Built = {
  /** tiers, 0 to 3 */
  workshop: 52502, chapel: 52503, commandCentre: 52504, townHall: 52505, kitchen: 33400, guardhouse: 52822, grove: 52991, rangersWorkroom: 53028, botanistsBench: 54486,
  mainGate: 52506, rearGate: 52507, /** 1 closed, 2 open */ rearDoor: 52520, sideGate: 52993, lodestone: 52518,
} as const;
/** The progress of New Foundations, with which all building begins: 5 to 65. */
const NEW_FOUNDATIONS = 52592;

const BLUEPRINTS = 125059, VARROCK_TELEPORT = 8007, FOUND = "fort forinthry tablet found";
/** The lists of the game's window for making things, and the number by which its scripts know this table. CAPTURE_VERIFIED R11. */
const PLANS = { menu: { root: 16786, names: 16785, categories: [16787, 16784] }, category: 16787, source: 19 }, NOT_YET = "Building at the fort is not possible here yet.";

/** What each building's first plan is an item of, in the order of the list; those of the next tiers follow it. */
const FIRST_PLANS: readonly [item: number, varbit: number][] = [[54419, Built.workshop], [54422, Built.townHall], [54425, Built.chapel], [54428, Built.commandCentre], [54541, Built.kitchen], [54722, Built.guardhouse], [54831, Built.grove], [55159, Built.rangersWorkroom], [55933, Built.botanistsBench]];
const TIERS = 3, LEVEL = 2645, RECORDED = 55934;
/**
 * The plan that is chosen as the window opens: of those that come next, the last one the player has the level for. That is so in the one recording, whose
 * player had the bench's second tier chosen, with other buildings before it in the list not finished either. UNRESOLVED: whether the live game means that, or the one looked at last.
 */
function planFor({ vars, skills, world: { data } }: Player) {
  const next = FIRST_PLANS.flatMap(([item, varbit]) => (vars.bit(varbit) < TIERS ? [item + vars.bit(varbit)] : []));
  return next.findLast((item) => Number(data.item(item)?.params?.[LEVEL] ?? 0) <= skills.base("construction")) ?? next[0] ?? RECORDED;
}

/** The shell on the map, and its two sides. CAPTURE_VERIFIED from west to east; the other way is its mirror image [I]. */
const SIDE_GATE = 125498, WEST = { x: 3333, y: 3549, plane: 0 }, EAST = { x: 3338, y: 3549, plane: 0 };
const REAR_DOOR = 124948, INSIDE = 3575, OUTSIDE = 3578, WAY = [3286, 3287] as const, CLOSED = 1, OPEN = 2;

export function fort(game: Content) {
  game.onLoc(BLUEPRINTS, "Check plans", async (player) => {
    if (player.vars.bit(NEW_FOUNDATIONS)) {
      // UNRESOLVED: in which order the hotspots come, and how long one builds; no recording has anyone building
      player.message(NOT_YET); // at once: "Start blueprint" is grey for who has not all that it takes
      if (await chooseToMake(player, { ...PLANS, product: planFor(player), refusal: NOT_YET })) player.message(NOT_YET);
      return;
    }
    // before the quest the table gives a tablet to Varrock, where it begins (wiki "Fort Forinthry blueprints"); UNRESOLVED: how often, so here once
    await player.messageBox(player.counters.get(FOUND) ? "Plans for a whole fort. Without its owner they are no use to you." : "Plans for a whole fort, and nobody here to ask about them. Under the papers lies a tablet that leads to Varrock.");
    if (player.counters.get(FOUND)) return;
    player.counters.set(FOUND, 1);
    award(player, VARROCK_TELEPORT);
  });

  game.onLoc(SIDE_GATE, "Pass through", (player) => travel(player, player.x <= WEST.x ? EAST : WEST, { speed: 7, clears: 3, ticks: 1 }));

  // UNRESOLVED: what the live game does. Like everything there the gate is open or closed for one player only, and blocks everybody: so who opens it is brought through, and it closes
  game.onLoc(REAR_DOOR, "Open", goThrough);
  game.onLoc(REAR_DOOR, "Close", (player) => player.vars.setBit(Built.rearDoor, CLOSED)); // one who was left with it open
}

async function goThrough(player: Player) {
  const isInside = player.y <= INSIDE, start = isInside ? INSIDE : OUTSIDE, x = player.x <= WAY[0] ? WAY[0] : WAY[1];
  if (player.x !== x || player.y !== start) await player.walkTo(x, start);
  if (player.x !== x || player.y !== start) return;
  await player.uninterrupted(() => player.tidyAfter(async () => {
    player.vars.setBit(Built.rearDoor, OPEN);
    player.route = Array(OUTSIDE - INSIDE).fill(DIRECTIONS.findIndex(([dx, dy]) => dx === 0 && dy === (isInside ? 1 : -1)));
    player.passing = true;
    await player.until(() => player.route.length === 0);
  }, () => { player.passing = false; player.vars.setBit(Built.rearDoor, CLOSED); }));
}
