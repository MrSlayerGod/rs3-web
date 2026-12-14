import { IfEvent } from "../../rs3-protocol/src/index.ts";
import { component } from "./components.ts";
import type { Player } from "./player.ts";
import { namesOf, productsOf, type Menu } from "./makeMenu.ts";
import { batches, refusal } from "./production.ts";
import { recipeOf } from "./recipes.ts";
import { Place } from "./screen.ts";

/** The window to choose what to make and how much, in two interfaces: its frame with the product, and the list. */
const FRAME = 1370, LIST = 1371, PLACE = "1477:781", INSIDE = "1370:0";
const MAKE = "1370:31", CLOSE = "1370:33", PRODUCTS = "1371:22", AMOUNT = "1371:20", CATEGORIES = "1371:28", SLIDER = "1371:19";
/** The rows of the game's own drop-down list, which it opens by itself; a row is two children and the second is clicked. */
const ROWS = "1477:944", ROW_PARTS = 2;
/** Varps that its scripts (7117 to 7147) draw it from. */
const Varp = { root: 1168, category: 1169, product: 1170, names: 7881, most: 8846, amount: 8847, source: 9409 };
/** As it opens, and as another category is chosen [C R11]. */
const OPENS = { id: 21237, volume: 100, rate: 252 }, CHOSEN = { id: 21253, volume: 50 };
/** One of these as the work begins: both came, in no order (R13 T1517 to T1580). */
const BEGINS = [21236, 21233], BEGINS_VOLUME = 100;
/** Client variable: the size of the frame. 0 is a small one (script 8391, enum 7720); this window needs the other. */
const FRAME_SIZE = 3678;
/** Children of the list for each product; the second is what is clicked. */
const PARTS = 4;
/** Item params: how many to make at first, and at most at once. */
const Param = { atFirst: 3379, atOnce: 2995 }, AT_ONCE = 60;

export interface Choice {
  menu: Menu; category: number; /** the entry of the window */ product: number;
  /** what is used, as the game's scripts number it; 0 for anything without a number */ source?: number;
  /** what "Make" says while nothing can be made */ refusal?: string;
}

/**
 * Lets a player choose in the game's window (DOCUMENTED from its scripts; one recording opens it, at the blueprints of Fort Forinthry, and makes
 * nothing). Gives the product and how often to make it, or null when they close it.
 */
export async function chooseToMake(player: Player, { menu, category, product, source = 0, refusal: refuses }: Choice): Promise<{ category: number; product: number; times: number } | null> {
  const { screen, vars } = player, { data } = player.world, now = { category, product, most: 0, times: 0 };
  const select = (id: number) => {
    const recipe = recipeOf(data, id), params = data.item(id)?.params ?? {}, atFirst = Number(params[Param.atFirst] ?? 0);
    now.product = id;
    now.most = recipe && !refusal(player, recipe) ? Math.min(batches(player, recipe), Number(params[Param.atOnce] ?? AT_ONCE)) : 0;
    now.times = atFirst > 0 ? Math.min(atFirst, now.most) : now.most;
  };
  const show = () => vars.setAll({ [Varp.category]: now.category, [Varp.product]: now.product, [Varp.most]: now.most, [Varp.amount]: now.times });
  return player.tidyAfter(async () => {
    select(product);
    vars.setAll({ [Varp.root]: menu.root ?? -1, [Varp.names]: namesOf(menu), [Varp.source]: source });
    vars.setClient(FRAME_SIZE, -1);
    show();
    player.sound(OPENS.id, OPENS);
    screen.openModal(FRAME, PLACE);
    screen.openModal(LIST, INSIDE);
    screen.events(MAKE, IfEvent.Resume);
    for (const button of [CLOSE, CATEGORIES] as const) screen.events(button, IfEvent.op(1));
    screen.events(SLIDER, IfEvent.op(1), 0, 7);
    screen.events(ROWS, IfEvent.op(1), 0, menu.categories.length * ROW_PARTS);
    screen.events(AMOUNT, IfEvent.op(1), 0, AT_ONCE - 1);
    screen.events(PRODUCTS, IfEvent.op(1), 0, productsOf(data, category).length * PARTS);
    for (;;) {
      const { component: on, child } = await player.click(MAKE, CLOSE, PRODUCTS, AMOUNT, CATEGORIES, ROWS);
      if (on === CLOSE) return null;
      if (on === MAKE) {
        if (now.times > 0) { player.sound(BEGINS[Math.floor(Math.random() * BEGINS.length)], { volume: BEGINS_VOLUME }); return { category: now.category, product: now.product, times: now.times }; }
        if (refuses) player.message(refuses);
        continue;
      }
      if (child === null) continue;
      if (on === AMOUNT) now.times = Math.min(child + 1, now.most);
      const chosen = on === PRODUCTS ? productsOf(data, now.category)[Math.floor(child / PARTS)] : undefined, other = on === ROWS ? menu.categories[Math.floor(child / ROW_PARTS)] : undefined;
      if (chosen !== undefined) select(chosen);
      if (other !== undefined) {
        now.category = other;
        player.sound(CHOSEN.id, CHOSEN);
        select(productsOf(data, other)[0]);
        screen.events(PRODUCTS, IfEvent.op(1), 0, productsOf(data, other).length * PARTS);
      }
      show();
    }
  }, () => {
    screen.close(PLACE);
    vars.setAll({ [Varp.root]: -1, [Varp.names]: -1, [Varp.category]: -1, [Varp.product]: -1, [Varp.most]: 0, [Varp.amount]: 0, [Varp.source]: 0 });
  });
}

/** Varps: what is being made, how much of it is done, and the title and icon of the window. */
const Making = { item: 1175, progress: 1176 };
const PROGRESS_WINDOW = 1251, SET_UP = 3689;
/** Client variables: how often it counts, the number to make and the number left, and the kind of work. */
const Client = { ticksEach: 2227, total: 2228, left: 2229, kind: 6404 };
/** Its buttons; each stops the work. */
export const STOP_BUTTONS = ["1251:32", "1251:34", "1251:38"] as const;

/** The window that shows how far making a number of items is. `kind` is the category the product is in. */
export function showProgress(player: Player, item: number, total: number, kind: number, ticksEach = 4) {
  const { screen, vars } = player;
  vars.setAll({ [Making.item]: item, [Making.progress]: 0 });
  vars.setClient(Client.kind, kind);
  screen.script(SET_UP, FRAME, component(PLACE), 40);
  screen.open(Place.progress, PROGRESS_WINDOW);
  vars.setClient(Client.ticksEach, ticksEach);
  vars.setClient(Client.total, total);
  vars.setClient(Client.left, total);
  return {
    /** `xp` is the sum so far, in tenths. */
    update(left: number, xp: number) { vars.set(Making.progress, xp); vars.setClient(Client.left, left); },
    close() {
      vars.setAll({ [Making.item]: -1, [Making.progress]: 0 });
      screen.close(Place.progress);
      for (const id of [Client.ticksEach, Client.total, Client.left]) vars.setClient(id, 0);
    },
  };
}
