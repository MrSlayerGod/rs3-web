import { IfEvent } from "../../../rs3-protocol/src/index.ts";
import type { Tile } from "../actor.ts";
import { inFight } from "../combat/clock.ts";
import type { ComponentName } from "../components.ts";
import type { Content } from "../content.ts";
import type { Player } from "../player.ts";
import { leaning, look, PLAYER_VIEW, tile } from "./cutscene.ts";
import { achieve } from "./questBook.ts";
import { inTutorial } from "./tutorial/progress.ts";

/** The button above the minimap: the network, or back to where the player went last. */
export const HOME_BUTTON = "1465:34";
const OPEN = 1, AGAIN = 2;
/** The window with a button for each place, and the one on the world map that asks "Teleport to ...?", whose button has a child for each number. */
export const NETWORK = 1092;
const QUICK_FIRST_BOX = "1092:64", CONFIRMED = "1612:11";
/** Varbits: the number of the last lodestone, and whether "Quick Teleport" comes before "Teleport" in the window. */
const LAST = 41, QUICK_FIRST = 28622;
/** Config enum with the tile of each lodestone by its number (`thas_index_to_coord`): the middle of its stone. */
const TILES = 9962;

/** CAPTURE_VERIFIED (R11, T6-T39): what is seen of a teleport, and its ticks. The sounds are in the animations. */
const LEAVE = { graphic: 3017, animation: 16385, ticks: 17 }, ARRIVE = { graphic: 3018, animation: 16386, ticks: 4, end: 16393, endTicks: 1 }, SOUTH = 0;
/** Nobody sees the player until their client has loaded the place [C]. UNRESOLVED: how long the live game waits for that at most; here 15 seconds. */
const LOADS_AT_MOST = 25;
/** CAPTURE_VERIFIED (R12, T122-T136), at Varrock. */
const ACTIVATE = { graphic: 3019, sound: 14278, volume: 127, filmTicks: 9 };
/**
 * Its camera by the number of the stone, as recorded (Draynor: R13, T820-T829); the grounds are from the map. UNRESOLVED: the films of
 * the other stones, which therefore have none: by the same distances the camera might stand in a wall.
 */
const VARROCK = 14, DRAYNOR = 7, filmed = (from: ReturnType<typeof tile>, to: ReturnType<typeof tile>) => leaning({ place: from, target: to, view: PLAYER_VIEW });
const FILMS = new Map([
  [VARROCK, filmed(tile(3214, 3361, 880, 1150), tile(3212, 3376, 1096, 1150))],
  [DRAYNOR, filmed(tile(3100, 3318, 1080, 700), tile(3108, 3289, 1472, 700))],
]);
/** The achievement that asks for each stone's varbit [C], in the order of the varbits. */
const ACHIEVEMENTS = new Map([
  ...[1951, 1962, 1953, 1965, 1954, 1955, 1956, 1957, 1958, 1973, 1959, 1960, 1976].map((id, i): [number, number] => [28 + i, id]),
  ...[1964, 1966, 1967, 1968, 1971, 1974, 1975].map((id, i): [number, number] => [18523 + i, id]), [22430, 1952], [24967, 1972], [53270, 3328],
]);

/** The game's own words for it (script 14999). */
const NOT_ACTIVE = "This lodestone is not yet active.";

/** `varbit` is at least `from` once it works (script 13702), without one it always does; `stone` is the loc that players make it work with, and `needs` what is said where a quest does that. */
interface Lodestone { button: number; varbit?: number; from?: number; stone?: number; needs?: string }
const stones = (first: { number: number; button: number; varbit: number; stone: number }, count: number) =>
  Array.from({ length: count }, (_, i): [number, Lodestone] => [first.number + i, { button: first.button + i, varbit: first.varbit + i, stone: first.stone + i }]);
/**
 * By number; the buttons are those of config enum 13483. Not here: the villages of other seasons (31, 32 and 34), whose buttons
 * the live game hides. What has no stone (26, 27, 28 and 33) is built or comes with a story that we don't have.
 */
const LODESTONES = new Map<number, Lodestone>([
  [1, { button: 8, varbit: 9482, from: 15, stone: 69827, needs: "Requires completing Desert Treasure." }],
  [2, { button: 9, varbit: 10236, from: 190, stone: 69828, needs: "Requires completing Lunar Diplomacy." }],
  ...stones({ number: 3, button: 10, varbit: 28, stone: 69829 }, 12), // Al Kharid to Varrock
  [15, { button: 25, varbit: 40, stone: 69841 }],
  ...stones({ number: 16, button: 26, varbit: 18523, stone: 84748 }, 7), // Canifis to the Wilderness
  [23, { button: 33, varbit: 22430, stone: 66532 }],
  [24, { button: 34, varbit: 24967, stone: 93370 }],
  [26, { button: 23, varbit: 36173 }],
  [27, { button: 24, varbit: 44270 }],
  [28, { button: 22, varbit: 52518 }],
  [29, { button: 35, varbit: 53270, stone: 127266 }],
  [30, { button: 37 }],
  [33, { button: 41, varbit: 60739 }],
]);

const isActive = ({ vars }: Player, { varbit, from = 1 }: Lodestone) => varbit === undefined || vars.bit(varbit) >= from;

/** Opens the window. The live game shows the village of the season, which is Christmas now. */
export function openNetwork({ screen }: Player) {
  screen.openModal(NETWORK);
  for (const button of ["1092:17", "1092:37", "1092:38", "1092:40"] as const) screen.events(button, IfEvent.op(1) | IfEvent.op(2));
  screen.show("1092:37");
  for (const hidden of ["1092:38", "1092:39", "1092:40"] as const) screen.hide(hidden);
}

export function depart(player: Player) { player.graphic(LEAVE.graphic); player.animate(LEAVE.animation); }
/** Appears on the stone and gets up. */
export async function appear(player: Player) {
  player.graphic(ARRIVE.graphic);
  player.animate(ARRIVE.animation);
  await player.delay(ARRIVE.ticks);
  player.animate(ARRIVE.end);
}

/** Who walks off or is attacked before they are gone stays [I]; once they are, nothing stops it. */
async function teleport(player: Player, number: number, to: Tile) {
  const { world, vars } = player, gone = world.now + LEAVE.ticks;
  let leaves = false;
  await player.tidyAfter(async () => {
    depart(player);
    await player.until(() => world.now >= gone || inFight(player, world.now));
    leaves = !inFight(player, world.now);
  }, () => { if (!leaves) { player.graphic(-1); player.animate(-1); } });
  if (!leaves) return;
  await player.uninterrupted(() => player.tidyAfter(async () => {
    player.hide(true);
    player.graphic(-1); player.animate(-1);
    world.teleport(player, to);
    const latest = world.now + LOADS_AT_MOST;
    await player.until(() => !player.loading || world.now >= latest);
    player.hide(false);
    vars.setBit(LAST, number);
    player.turnTo(SOUTH);
    await appear(player);
    await player.delay(ARRIVE.endTicks);
    world.teleport(player, { ...to, y: to.y - 1 });
    player.graphic(-1); player.animate(-1);
  }, () => player.hide(false)));
}

/** The lodestones: teleporting to them from the window, the world map and the button above the minimap, and making them work. */
export function lodestones(game: Content) {
  /** Whatever a client asks for: only to one that works for this player. */
  const go = (player: Player, number: number) => {
    const to = LODESTONES.get(number), tile = player.world.data.listed(TILES, number);
    if (!to || tile === undefined || player.locked || inTutorial(player)) return;
    if (!isActive(player, to)) { player.message(to.needs ?? NOT_ACTIVE); return; }
    if (inFight(player, player.world.now)) { player.message("You can't do that while you are in combat."); return; }
    player.interrupt(); // closes the window or the map too
    player.start(() => teleport(player, number, { x: (tile >>> 14) & 0x3fff, y: tile & 0x3fff, plane: tile >>> 28 }));
  };

  // both options: a quick one takes a charge, which nobody can have here yet
  for (const [number, { button }] of LODESTONES) game.onButton(`${NETWORK}:${button}` as ComponentName, (player, { option }) => { if (option <= 2) go(player, number); });
  game.onButton(QUICK_FIRST_BOX, ({ vars }) => vars.setBit(QUICK_FIRST, 1 - vars.bit(QUICK_FIRST)));
  game.onButton(CONFIRMED, (player, { option, child }) => { if (option === 1 && child !== null) go(player, child); });
  game.onButton(HOME_BUTTON, (player, { option }) => {
    if (player.locked || inTutorial(player)) return;
    const last = player.vars.bit(LAST);
    if (option === AGAIN && last) { go(player, last); return; }
    if (option !== OPEN && option !== AGAIN) return;
    player.interrupt();
    openNetwork(player);
  });

  for (const [number, lodestone] of LODESTONES) if (lodestone.stone) game.onLoc(lodestone.stone, "Activate", async (player, stone) => {
    if (lodestone.needs) { player.message(lodestone.needs); return; }
    if (isActive(player, lodestone)) return; // the second of two quick clicks
    const middle = { x: stone.x + 1, y: stone.y + 1, plane: player.plane };
    player.turnTo(middle);
    await player.delay(1);
    player.vars.setBit(lodestone.varbit!, 1);
    player.graphicAt(ACTIVATE.graphic, middle);
    player.sound(ACTIVATE.sound, { volume: ACTIVATE.volume });
    achieve(player, ACHIEVEMENTS.get(lodestone.varbit!)!);
    const film = FILMS.get(number);
    // UNRESOLVED: whether one could walk off meanwhile; here that ends it
    if (film) await player.tidyAfter(() => { look(player, film); return player.delay(ACTIVATE.filmTicks); }, () => player.cameraReturns());
  });
}
