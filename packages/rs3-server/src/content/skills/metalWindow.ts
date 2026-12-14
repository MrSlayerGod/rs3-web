import type { PlacedLoc } from "../../../../rs3-collision/src/walkMap.ts";
import { IfEvent } from "../../../../rs3-protocol/src/index.ts";
import type { Click } from "../../components.ts";
import type { GameData } from "../../gameData.ts";
import { productsOf } from "../../makeMenu.ts";
import type { Player } from "../../player.ts";
import { batches, refusal } from "../../production.ts";
import { recipeOf } from "../../recipes.ts";
import { deposit, withdraw } from "./metalBank.ts";
import { baseOf } from "./smithingMetals.ts";
import { WORKED_AT } from "./stations.ts";

/**
 * The window of furnaces, anvils and forges: which metal, what to make of it, how good and how many. CAPTURE_VERIFIED:
 * T575 to T578 and T603 to T613 for how it opens, what is sent for each click and how it closes; its buttons and lists
 * are the cache's (interface 37 and client scripts 2586 to 2611, cache 20261212).
 */
const WINDOW = 37, MAKE = "37:137", PUT_IN = "37:69", TAKE_OUT = "37:73", SLIDER = "37:172", QUALITY = "37:138";
const METALS = ["37:15", "37:26", "37:37", "37:48", "37:59"] as const, PRODUCTS = ["37:87", "37:98", "37:109", "37:120", "37:131"] as const;
/** The buttons for how good it is to be, with the number of each: as it is, +1 to +5, for a burial. */
const BURIAL = 50, QUALITIES = { "37:141": 0, "37:144": 1, "37:147": 2, "37:150": 3, "37:153": 4, "37:156": 5, "37:159": BURIAL } as const;
const Varp = { metals: 8331, products: 8332, product: 8333, loc: WORKED_AT, locTile: 8335, amount: 8336 };
/** Varbit: the button that is down. */
const CHOSEN_QUALITY = 43239;
const Client = { description: 2391, tradeable: 2223 }, Script = { title: 2600, fill: 2586, redraw: 2589, closed: 2611 };
/** The cache's lists from a metal to the row with what is made of it: in a furnace and on an anvil. */
const SMELTED = 2530, SMITHED = 2531;
/** Item params: how often it can be improved, the next better one, what makes a burial item one, and the kind of armour or weapon. */
const Param = { improvements: 7805, next: 7807, made: 7803, kind: 686 };
/** DOCUMENTED: at most a backpack full (client script 3833). Smelting gauntlets, which raise it to 60, are missing. */
const MOST = 28, SLIDER_STEPS = 60;
const Sound = { furnace: 36283, anvil: 36280, metal: 36266, product: 36295 };

/** Rows of the cache's tables with the metals and what is made, and what is chosen at first. */
export interface Choosing { metals: number; products: number; product: number }
/** CAPTURE_VERIFIED: T575 and T603, before the tutorial puts its own rows in their place. UNRESOLVED: with what the game opens for who has better metal. */
const FURNACE: Choosing = { metals: 1482, products: 1483, product: 2349 }, ANVIL: Choosing = { metals: 1489, products: 1490, product: 1205 };
/** What a click did, for who is led through the window. */
export type Step = "open" | "put in" | "metal" | "product" | "close";

const listsOf = (data: GameData, row: number) => data.column(row, 0).filter((_, i) => i % 2 === 1).map((list) => productsOf(data, Number(list)));
/** The list a product of a furnace is in, which the progress window takes its title from. */
export const smeltedList = (data: GameData, product: number) => [...new Set([...data.list(SMELTED) ?? []].map(([, row]) => Number(row)))].flatMap((row) => data.column(row, 0).filter((_, i) => i % 2 === 1).map(Number)).find((list) => productsOf(data, list).includes(product));
/** What was clicked in one of the lists. Every entry has two children there, of which the second takes the click; the client may leave some out, so the item it names counts first. */
function entryOf(lists: readonly number[][], at: number, { item, child }: Click) {
  const list = lists[at] ?? [];
  return item !== null && list.includes(item) ? item : item === null && child !== null && child % 2 ? list[(child - 1) / 2] : undefined;
}
/** The same thing made better. DOCUMENTED: client script 2542. */
function improved(data: GameData, item: number, quality: number): number | undefined {
  const base = baseOf(data, item), param = (id: number, name: number) => Number(data.item(id)?.params[name] ?? 0), best = param(base, Param.improvements);
  let now = base;
  for (let steps = quality === BURIAL ? best + 1 : Math.min(quality, best); steps > 0; steps--) now = param(now, Param.next) || now;
  return (quality === BURIAL) === (param(now, Param.made) === 1) ? now : undefined;
}
/** For another metal the window stays at the same kind of thing. DOCUMENTED: client script 2543. */
function alike(data: GameData, row: number, item: number): number | undefined {
  const all = listsOf(data, row).flat(), of = (id: number) => data.item(id), kind = of(item)?.params[Param.kind];
  return all.find((id) => (kind !== undefined && of(id)?.params[Param.kind] === kind) || of(id)?.category === of(item)?.category) ?? all[0];
}

/** Lets the player choose; gives null when they ask for something they can't make. */
export async function chooseMetalwork(player: Player, loc: PlacedLoc, smelting: boolean, rows?: Choosing, did: (step: Step) => void = () => {}): Promise<{ product: number; amount: number } | null> {
  const { screen, vars, world: { data } } = player, usual = smelting ? FURNACE : ANVIL, now = { ...usual, ...rows, amount: 1 };
  const most = () => { const recipe = recipeOf(data, now.product); return recipe && !refusal(player, recipe) ? Math.min(MOST, batches(player, recipe)) : 0; };
  const limit = (amount: number) => { now.amount = Math.max(1, Math.min(amount, most())); };
  const tell = () => {
    vars.setAll({ [Varp.products]: now.products, [Varp.product]: now.product, [Varp.amount]: now.amount });
    vars.setClient(Client.description, player.world.examineOf(now.product, player));
    vars.setClient(Client.tradeable, 1);
  };
  const choose = (product: number) => { now.product = product; limit(smelting ? MOST : 1); tell(); screen.script(Script.redraw, -1, product, -1); };
  /** A click on a metal: the first option chooses it, the others move it. */
  const metal = async (item: number, option: number) => {
    if (option === 1) {
      const row = data.list(smelting ? SMELTED : SMITHED)?.get(item);
      // the rows of a lesson have fewer things than those the metal stands for
      if (!rows && row !== undefined) now.products = Number(row);
      player.sound(Sound.metal, { volume: 120 });
      choose(rows ? now.product : alike(data, now.products, now.product) ?? now.product);
      did("metal");
      return;
    }
    const amount = option === 3 || option === 5 ? await player.askNumber("Enter amount:") : Infinity;
    if (amount > 0 && option <= 3) deposit(player, item, amount); else if (amount > 0) withdraw(player, smelting, item, amount);
    limit(now.amount);
    tell();
  };
  return player.tidyAfter(async () => {
    vars.setAll({ [Varp.loc]: loc.id, [Varp.locTile]: (loc.plane << 28) | (loc.x << 14) | loc.y, [Varp.metals]: now.metals });
    limit(smelting ? MOST : 1);
    tell();
    player.sound(smelting ? Sound.furnace : Sound.anvil, { volume: 150 });
    player.metalBank.sendAll();
    screen.hide(QUALITY, smelting);
    screen.script(Script.title, Number(smelting));
    screen.script(Script.fill, now.metals, now.products);
    screen.openModal(WINDOW);
    const anyOf = IfEvent.op(1) | IfEvent.op(2) | IfEvent.op(3) | IfEvent.op(4) | IfEvent.op(5);
    for (const grid of METALS) screen.events(grid, anyOf, 0, 200);
    for (const grid of PRODUCTS) screen.events(grid, IfEvent.op(1), 0, 200);
    screen.events(SLIDER, IfEvent.op(1), 0, SLIDER_STEPS);
    did("open");
    const qualities = smelting ? [] : (Object.keys(QUALITIES) as (keyof typeof QUALITIES)[]);
    for (;;) {
      const click = await player.click(MAKE, PUT_IN, TAKE_OUT, SLIDER, ...METALS, ...PRODUCTS, ...qualities), on = click.component;
      if (on === MAKE) return { product: now.product, amount: now.amount };
      if (on === PUT_IN || on === TAKE_OUT) {
        if (on === PUT_IN) deposit(player); else withdraw(player, smelting);
        limit(smelting ? MOST : now.amount);
        tell();
        if (on === PUT_IN) did("put in");
      } else if (on === SLIDER) { limit(click.child ?? 1); tell(); }
      else if (on in QUALITIES) {
        const quality = QUALITIES[on as keyof typeof QUALITIES], better = improved(data, now.product, quality);
        if (better !== undefined) { vars.setBit(CHOSEN_QUALITY, quality); choose(better); }
      } else {
        const ofMetal = METALS.findIndex((grid) => grid === on), item = ofMetal >= 0 ? entryOf(listsOf(data, now.metals), ofMetal, click) : entryOf(listsOf(data, now.products), PRODUCTS.findIndex((grid) => grid === on), click);
        if (item === undefined) continue;
        if (ofMetal >= 0) await metal(item, click.option);
        else { player.sound(Sound.product, { volume: 150 }); choose(item); did("product"); }
      }
    }
  }, () => {
    did("close");
    if (screen.isOpen(WINDOW)) {
      screen.closeModals();
      screen.script(Script.closed);
    }
  });
}
