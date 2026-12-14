import type { PlacedLoc } from "../../../../rs3-collision/src/walkMap.ts";
import type { Content } from "../../content.ts";
import type { GameData } from "../../gameData.ts";
import type { Player } from "../../player.ts";
import { METAL_BANK } from "../../recipes.ts";
import { BOXED, inBox, takeFromBox } from "./oreBox.ts";
import { playOne } from "./sounds.ts";
import { ALL_STATIONS, isFurnace } from "./stations.ts";

/** The cache's list of what may be in it. DOCUMENTED: cache 20261212, enum 15093, read by client script 2734. */
const ALLOWED = 15093;
const allowed = (data: GameData) => new Set([...data.list(ALLOWED) ?? []].map(([, item]) => Number(item)));
const NONE = -1;
/** Varbit: the player wants to work from the backpack alone (client scripts 2549 and 2580). */
const BYPASS = 43235;
/** CAPTURE_VERIFIED: T606: the second of them. The others by their names (ms2018_ui_hopper_..., revision 949). */
const PUT_IN = [36268, 36270, 36271], TAKE_OUT = [36274, 36275, 36276];
/** DOCUMENTED (wiki "Metal bank" revision 37080537): ores and the bars for casting come out at a furnace only, other bars at an anvil or forge only. */
const CASTING = [2355, 2357, 59210], BARS_FROM = 18, BARS_TO = 33, OTHER_BARS = [44, 45, 47, 49];
const isBar = (data: GameData, item: number) => [...data.list(ALLOWED) ?? []].some(([index, id]) => Number(id) === item && ((index >= BARS_FROM && index <= BARS_TO) || OTHER_BARS.includes(index)));
const comesOutHere = (player: Player, item: number, atFurnace: boolean) => (isBar(player.world.data, item) && !CASTING.includes(item)) !== atFurnace;

/** Puts metal away, also what is noted or in an ore box: all of it, or one kind, or so many. Gives how much went in. */
export function deposit(player: Player, only?: number, most = Infinity): number {
  const { backpack, metalBank, world: { data } } = player, kinds = allowed(data);
  let put = 0;
  const move = (held: number, item: number, take: (amount: number) => void) => {
    const amount = kinds.has(item) && (only === undefined || only === item) ? Math.min(held, most - put, metalBank.space(item)) : 0;
    if (amount <= 0) return;
    take(amount);
    metalBank.add(item, amount);
    put += amount;
  };
  for (const id of new Set(backpack.items.map((i) => i.id))) {
    const item = data.item(id);
    move(backpack.count(id), item && item.noteTemplate !== NONE ? item.note : id, (amount) => backpack.remove(id, amount));
  }
  for (const ore of BOXED) move(inBox(player, ore), ore, (amount) => takeFromBox(player, ore, amount));
  if (put) playOne(player, PUT_IN, { volume: 150 });
  return put;
}

/** Takes metal out again, as notes. */
export function withdraw(player: Player, atFurnace: boolean, only?: number, most = Infinity): number {
  const { backpack, metalBank, world: { data } } = player;
  let taken = 0;
  for (const { id, amount } of metalBank.items) {
    if ((only !== undefined && only !== id) || !comesOutHere(player, id, atFurnace)) continue;
    const { note } = data.item(id)!, fitted = backpack.add(note === NONE ? id : note, Math.min(amount, most - taken));
    if (fitted) metalBank.remove(id, fitted);
    taken += fitted;
  }
  if (taken) playOne(player, TAKE_OUT, { volume: 150 });
  return taken;
}

/** The bank for ores and bars that every furnace, anvil and forge shares. */
export function metalBank(game: Content) {
  game.storage({
    fills: "when full", room: () => 0, add: () => {}, standIn: { item: METAL_BANK, first: true },
    count: (player, item) => (player.vars.bit(BYPASS) ? 0 : player.metalBank.count(item)), remove: (player, item, amount) => { player.metalBank.remove(item, amount); },
  });
  game.onLoc(ALL_STATIONS, "Deposit-all (into metal bank)", (player) => { if (!deposit(player)) player.message("You have no ores or bars to deposit."); }); // UNRESOLVED: the game's words
  game.onLoc(ALL_STATIONS, "Withdraw-all (from metal bank)", (player, loc: PlacedLoc) => { if (!withdraw(player, isFurnace(loc.id))) player.message("There is nothing to withdraw here."); }); // UNRESOLVED: the same
}
