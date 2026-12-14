import { itemStats, RS3_SKILLS } from "../../../rs3-formats/src/itemStats.ts";
import { WearSlot } from "../../../rs3-formats/src/playerLook.ts";
import type { Tile } from "../actor.ts";
import { component, type Click, type ComponentName } from "../components.ts";
import { plainOption, type Content } from "../content.ts";
import type { Npc } from "../npc.ts";
import type { Player } from "../player.ts";
import { questMissing } from "../quests.ts";
import { minuteNow, priceText, SHOPS, Visit, type From, type Offer, type Shop } from "../shops.ts";
import { nameOf, type Skill } from "../skills.ts";
import { onToolbelt, toolLevel } from "../toolbelt.ts";

/**
 * The window of shops, the same for all of them. What is sent, and in which order, is from a recording at Bob's [C]: opening, one
 * free hatchet, one bought, the same one sold, closing. What is marked UNRESOLVED or [U] is our own choice, and so are all words.
 */
const WINDOW = 1265, PLACE = "1477:781";
const B = { free: "1265:14", list: "1265:20", sellTab: "1265:32", buyTab: "1265:41", verbose: "1265:46", compact: "1265:47", help: "1265:48", trade: "1265:144", cross: "1265:217", notice: "1265:200", tooltip: "1265:1" } as const;
/** Buttons that change how many; "Max" and "Min" go as far as it goes. */
const STEPS: readonly (readonly [ComponentName, number])[] = [["1265:69", 1], ["1265:79", 5], ["1265:89", Infinity], ["1265:99", -1], ["1265:109", -5], ["1265:119", -Infinity]];
/** The questions before a dear deal: the layer, its text, what answers (the last one is all around it), and the varp with the limit. */
const QUESTIONS = {
  buying: { layer: "1265:150", text: "1265:155", yes: "1265:170", no: "1265:161", around: "1265:151", limit: 4879, says: "This costs" },
  selling: { layer: "1265:175", text: "1265:180", yes: "1265:195", no: "1265:186", around: "1265:176", limit: 4878, says: "You are selling for" },
} as const;
/** Varps that its scripts read: the shop, the tab, and what is chosen. */
const Varp = { shop: 304, free: 305, currency: 306, selling: 303, inventory: 299, item: 300, slot: 301, amount: 302 };
const NOTHING = { [Varp.inventory]: -1, [Varp.item]: -1, [Varp.slot]: -1, [Varp.amount]: 1 };
/** Varbit: whether the list has names. */
const WITH_NAMES = 987;
/** Client variables: the size of the frame (makeWindow.ts), what kind of thing is chosen, a bit for each slot of the backpack that the shop buys from, and three texts. No script reads the weight. */
const Client = { frameSize: 3678, kind: 1876, weight: 1878, wanted: 1879, examine: 2361, toWear: 2355, toUse: 2356 };
const Script = { closeMenu: 8178, sizeFrame: 8389, frame: 9553, draw: 6083, drawList: 6086, drawChosen: 6104, clearChosen: 6106, choose: 12833, hideTooltip: 40, moneyMoves: 20907, money: 5559 };
const FRAME_STYLE = 21218;
const Sound = { open: 14375, take: 9704, muchMoney: 9182, money: 9184, paid: 9189 };
const MUCH = 1000; // [I]: 3,340 coins had the one sound and 100 the other
/** What the menu of an item moves; the first option only chooses it. Of white candles the third is 4 [C: client script 6089]. */
const AMOUNTS: Record<number, number> = { 2: 1, 3: 5, 4: 10, 5: 50, 6: 500, 7: Infinity }, CANDLE = 36, FOUR = { option: 3, amount: 4 };
/** Those options, and that something can be dragged onto it. */
const USABLE = 0x2000fe;
const LOOK_TICKS = 5;

interface View { visit: Visit; at: Tile; minute: number; /** what the list of the backpack was last drawn with: nothing in this window hears of changes there */ shown: string[] }
/** Who is at which shop. */
const open = new WeakMap<Player, View>();
const backpackOf = ({ backpack }: Player) => backpack.slots.map((s) => (s ? `${s.id}:${s.amount}` : ""));

/** Opens a shop for a player: one of data/rs3/wiki/shops.json by its container, or any other. */
export function openShop(player: Player, which: number | Shop) {
  const { screen, vars, world } = player, shop = typeof which === "number" ? SHOPS.find((s) => s.container === which) : which;
  if (!shop) throw new Error(`data/rs3/wiki/shops.json has no shop with container ${which}`);
  let container = world.content.shops.get(shop.container)?.stock?.(player) ?? shop.container;
  if (!world.data.container(container)) { console.error(`[server] content failed: the cache has no container ${container} for ${shop.name}`); container = shop.container; }
  screen.close(PLACE); // first: a shop that is open there clears the variables
  const visit = new Visit(player, shop, container), view: View = { visit, at: { x: player.x, y: player.y, plane: player.plane }, minute: minuteNow(), shown: [] };
  vars.setClient(Client.kind, -1); // or the empty panel speaks of headgear
  player.sound(Sound.open);
  vars.setAll({ [Varp.shop]: container, [Varp.free]: shop.free ?? -1, [Varp.currency]: shop.currency ?? 0, ...NOTHING });
  put(player, Varp.selling, 0);
  visit.sendAll();
  vars.setClient(Client.frameSize, -1);
  screen.script(Script.closeMenu);
  screen.script(Script.sizeFrame); // the frame itself runs it when the variable changes; in our client that is after the list is laid out, for a smaller frame. The live game doesn't send it
  screen.openModal(WINDOW, PLACE, () => {
    if (open.get(player) === view) open.delete(player);
    vars.setAll({ [Varp.shop]: -1, [Varp.free]: -1, [Varp.currency]: -1 });
    tellAbout(player, null);
  });
  open.set(player, view);
  screen.hide(B.notice);
  tellWanted(player, view);
  screen.events(B.free, USABLE, 0, Math.max(6, visit.slots("free").length));
  screen.events(B.list, USABLE, 0, Math.max(player.backpack.slots.length, visit.slots("stock").length));
  screen.script(Script.frame, component("1265:8"), component("1265:216"), component("1265:9"), shop.name, FRAME_STYLE);
  world.after(LOOK_TICKS, () => look(player, view));
}

/** Time goes on while one stands there: the stock comes back, and the backpack may change. */
function look(player: Player, view: View) {
  const { visit } = view, selling = isSelling(player);
  if (open.get(player) !== view) return;
  if (!isThere(player, view)) { player.closeModals(); return; }
  let changed = selling && backpackOf(player).join() !== view.shown.join();
  if (view.minute !== minuteNow()) {
    view.minute = minuteNow();
    if (visit.refill()) { visit.tell(); changed ||= !selling; }
  }
  if (changed) {
    const now = chosen(player, view);
    if (now && visit.slots(now.from)[now.slot]?.id === now.id) { draw(player, view); player.screen.script(Script.drawChosen); } else drawAnew(player, view);
  }
  player.world.after(LOOK_TICKS, () => look(player, view));
}

const isThere = (player: Player, { at }: View) => player.x === at.x && player.y === at.y && player.plane === at.plane;
/** The shop that a click is about, or none: who was brought away from it has no shop any more. Ends a question that is open. */
function here(player: Player): View | undefined {
  const view = open.get(player);
  if (view && !isThere(player, view)) { player.closeModals(); return undefined; }
  if (view) player.scripts.cancel();
  return view;
}

const isSelling = ({ vars }: Player) => vars.get(Varp.selling) === 1;
/** What is chosen. Only the server sets these varps, so they can be believed, but the slot may have something else in it by now. */
function chosen({ vars }: Player, { visit }: View) {
  const inventory = vars.get(Varp.inventory), id = vars.get(Varp.item), slot = vars.get(Varp.slot);
  const from = (["backpack", "stock", "free"] as const).find((f) => visit.containerOf(f) === inventory);
  return from && id >= 0 && slot >= 0 ? { from, slot, id } : null;
}

/** Sets a varp and sends it also when it is the same: the client may have changed its own. */
function put({ vars }: Player, varp: number, value: number) { if (vars.get(varp) === value) vars.resend(varp); else vars.set(varp, value); }

function tellWanted(player: Player, { visit }: View) {
  player.vars.setClient(Client.wanted, player.backpack.slots.reduce((bits, s, slot) => bits | Number(!!s && visit.wants(s.id)) << slot, 0));
}
/** Draws the list of the tab that is open. */
function draw(player: Player, view: View) {
  const { screen, vars } = player, { container, free } = view.visit.shop;
  view.shown = backpackOf(player);
  tellWanted(player, view);
  if (isSelling(player)) screen.script(Script.draw); else screen.script(Script.drawList, container, free ?? -1, 0, vars.bit(WITH_NAMES));
}

function choose(player: Player, { visit }: View, from: From, slot: number, id: number) {
  const { vars } = player;
  tellAbout(player, null); // or the same texts for the same item are no news, and stay away when the window has cleared them in between
  vars.setAll(NOTHING); // the window draws the panel anew when they change
  vars.setAll({ [Varp.inventory]: visit.containerOf(from)!, [Varp.item]: id, [Varp.slot]: slot });
}
function showChosen(player: Player, { visit }: View, from: From, slot: number, id: number) {
  tellAbout(player, id);
  player.screen.script(Script.choose, visit.containerOf(from)!, slot);
}
/** Draws the list with nothing chosen. */
function drawAnew(player: Player, view: View) {
  player.vars.setAll(NOTHING);
  tellAbout(player, null);
  draw(player, view);
  player.screen.script(Script.clearChosen);
}

/** A click on an item of a list: chooses it, and deals at once with the options after the first. */
function pick(player: Player, from: From, { child, item: named, option }: Click) {
  const view = here(player);
  if (!view || child === null) return;
  const { visit } = view, item = visit.slots(from)[child], name = item ? player.world.data.item(item.id)?.name : "";
  if (from === "backpack" && Number(view.shown[child]?.split(":")[0] || -1) !== (item?.id ?? -1)) { drawAnew(player, view); return; } // it moved since the player saw it
  if (!item || (named !== null && named !== item.id)) return;
  if (option === 1 && (from === "stock" || (from === "backpack" && visit.wants(item.id)))) player.message(`${name}: ${from === "stock" ? "one costs" : "the shop pays"} ${priceText(visit.price(from, item.id), visit.shop.currency)}.`);
  choose(player, view, from, child, item.id);
  player.screen.hide(QUESTIONS.selling.layer);
  showChosen(player, view, from, child, item.id);
  const amount = item.id === CANDLE && option === FOUR.option ? FOUR.amount : AMOUNTS[option];
  if (amount) ask(player, view, from, child, item.id, amount);
}

/** Asks first when it is about many coins. UNRESOLVED: when the live game does; the limits are those that its window names and that a player's varps have [C], 0 for never. */
function ask(player: Player, view: View, from: From, slot: number, id: number, amount: number) {
  const { screen, vars } = player, { visit } = view, offer = visit.offer(from, slot, id, amount), { layer, text, yes, no, around, limit, says } = QUESTIONS[from === "backpack" ? "selling" : "buying"], most = vars.get(limit);
  if (typeof offer === "string" || visit.shop.currency || most <= 0 || offer.total <= most) { deal(player, view, from, slot, id, amount); return; }
  player.start(async () => {
    const sure = await player.tidyAfter(async () => {
      screen.text(text, `${says} more than ${priceText(most)}.<br>Are you sure?`); // one long line would be cut off
      screen.show(layer);
      return (await player.click(yes, no, around)).component === yes;
    }, () => screen.hide(layer));
    if (!sure || open.get(player) !== view || !isThere(player, view)) return;
    const now = chosen(player, view), again = visit.offer(from, slot, id, offer.amount); // as many as were asked about: more may have come in meanwhile
    if (now?.from === from && now.slot === slot && now.id === id && same(again, offer)) deal(player, view, from, slot, id, offer.amount);
    else player.message("Something has changed meanwhile. Look at it again first.");
  });
}
const same = (a: Offer | string, b: Offer) => typeof a !== "string" && a.amount === b.amount && a.price === b.price;

/** Deals, and shows it in the order of the live game: sounds, containers, what is chosen, the pouch, the list. */
function deal(player: Player, view: View, from: From, slot: number, id: number, amount: number) {
  const { screen, coinPouch } = player, { visit } = view, { currency = 0 } = visit.shop, inPouch = () => coinPouch.slots[0]?.amount ?? 0, before = inPouch(), selling = from === "backpack";
  const done = visit.deal(from, slot, id, amount);
  if (typeof done === "string") {
    player.message(done);
    if (visit.slots(from)[slot]?.id !== id) drawAnew(player, view);
    return;
  }
  const { total } = done, gone = selling || !visit.slots(from)[slot]?.amount, pouch = inPouch(); // [I]: nothing is chosen after a sale, also when more of it is left
  if (total && !currency) player.sound(total >= MUCH ? Sound.muchMoney : Sound.money, { volume: total >= MUCH ? 180 : 150 });
  if (selling && !currency) player.sound(Sound.paid, { volume: 50 });
  if (total) player.message(`${selling ? "The shop pays you" : "You pay"} ${priceText(total, currency)}.`); // UNRESOLVED: the live kind is "spam", whose number we don't have
  if (!selling) { player.sound(Sound.take, { volume: 100 }); put(player, Varp.selling, 0); }
  if (gone) player.vars.setAll(NOTHING); else choose(player, view, from, slot, id);
  visit.tell();
  if (!gone) showChosen(player, view, from, slot, id);
  screen.script(Script.hideTooltip, component(B.tooltip));
  if (pouch !== before) { screen.script(Script.moneyMoves, 1, pouch - before); screen.script(Script.money, pouch); }
  if (gone) drawAnew(player, view); else { draw(player, view); screen.script(Script.drawChosen); }
}

function setTab(player: Player, selling: boolean) {
  const view = here(player);
  if (!view) return;
  put(player, Varp.selling, Number(selling));
  drawAnew(player, view);
}

// --- what the window says about what is chosen

/** The numbers that script 6103 has sentences for: worn things by their slot, weapons by kind and hand. UNRESOLVED: when the live game sends 90 to 109, which skill a thing is for. */
const WORN: Record<number, number> = {
  [WearSlot.Helm]: 0, [WearSlot.Cape]: 1, [WearSlot.Neck]: 2, [WearSlot.Body]: 3, [WearSlot.Legs]: 4, [WearSlot.Hands]: 5, [WearSlot.Feet]: 6, [WearSlot.Ring]: 7, [WearSlot.Ammo]: 8, [WearSlot.Shield]: 9, [WearSlot.Aura]: 60,
};
const WEAPONS = { melee: 0, ranged: 1, magic: 2 }, RIGHT_HAND = 11, BOTH_HANDS = 14, LEFT_HAND = 17;
const FOR_BELT = 30, ON_BELT = 31, TOOL = 32, FOOD = 33, RUNE = 36, UNKNOWN = -1;
/** Item params: the skill one works with a tool in, and the life points food gives; the item category of runes. */
const TOOL_SKILL = 770, HEALS = 963, RUNES = 149, TO_BELT = "Add to tool belt";

function kindOf(player: Player, id: number) {
  const item = player.world.data.item(id);
  if (!item) return UNKNOWN;
  const { params, wearPos, wearPos2, category } = item, fitsBelt = item.inventoryActions.includes(TO_BELT);
  // as recorded, with a better hatchet on the belt: a bronze one is on it, of an adamant one only that it is a tool. DERIVED: so for all that take a level
  if (TOOL_SKILL in params || fitsBelt) return !fitsBelt || toolLevel(item) > 1 ? TOOL : onToolbelt(player, id) ? ON_BELT : FOR_BELT;
  if (Number(params[HEALS] ?? 0) > 0) return FOOD;
  if (category === RUNES) return RUNE;
  const { weaponClass } = itemStats(params), right = wearPos === WearSlot.Weapon, left = wearPos === WearSlot.Shield;
  if (weaponClass && (right || left)) return weaponClass === "necromancy" ? UNKNOWN : WEAPONS[weaponClass] + (left ? LEFT_HAND : wearPos2 === WearSlot.Shield ? BOTH_HANDS : RIGHT_HAND);
  return WORN[wearPos] ?? UNKNOWN;
}

/** Tells the window what kind of thing it is, what one sees in it, and what it asks for, met or not; that is shown only of what the player can't use. */
function tellAbout(player: Player, id: number | null) {
  const item = id === null ? undefined : player.world.data.item(id), params = item?.params ?? {}, worksIn = RS3_SKILLS[Number(params[TOOL_SKILL] ?? -1)];
  const needs = (title: string, all: { skill: Skill; level: number }[]) => (all.length ? `<br>${title}${all.map(({ skill, level }) => `<br><col=${player.skills.base(skill) >= level ? "00ff00" : "ff0000"}>Level ${level} ${nameOf(skill)}</col>`).join("")}` : "");
  player.send({
    type: "varcs", numbers: [{ id: Client.kind, value: item ? kindOf(player, item.id) : UNKNOWN }, { id: Client.weight, value: -1 }],
    texts: [
      { id: Client.examine, value: item ? player.world.examineOf(item.id, player) : "" },
      { id: Client.toWear, value: item && item.wearPos >= 0 ? needs("To wear it:", itemStats(params).requirements.map(({ skill, level }) => ({ skill: RS3_SKILLS[skill], level }))) : "" },
      { id: Client.toUse, value: worksIn ? needs("To work with it:", [{ skill: worksIn, level: toolLevel(item) }]) : "" },
    ],
  });
}

// --- who has a shop

/** The menu options that open one. */
export const TRADE_OPTIONS = ["Trade", "Trade with", "Shop", "Open shop", "Costume shop", "View goods", "Farmers' Market", "Trade Co op", "Trade Drinks", "Trade Summoning Focus Parts", "Hunter mark shop", "Reward shop"];

/** The shop that an NPC keeps under this option, by the number that the player sees before the one that stands there. */
function keptBy(npcs: readonly number[], option: string) {
  for (const id of npcs) { const shop = SHOPS.find((s) => s.keepers.includes(id) && (!s.option || plainOption(s.option) === option)); if (shop) return shop; }
  return undefined;
}

async function tradeWith(player: Player, npc: Npc, option: string) {
  const { content, data } = player.world, shown = player.world.shownNpc(player, npc), shop = keptBy([shown?.id ?? npc.type, npc.type], option), quest = shop?.needs?.quest;
  // only a quest that can be played here is asked for, or nobody could ever buy there
  const missing = quest && data.quests.some((q) => q.name === quest && content.quests.has(q.id)) ? questMissing(player, quest) : undefined, refusal = shop && content.shops.get(shop.container)?.refuses?.(player);
  if (!shop) player.message(`${npc.calledName || shown?.config.name || "This trader"} has nothing to sell at the moment.`); // UNRESOLVED: some have windows of their own, others a shop that we know nothing of
  else if (missing) player.message(missing);
  else if (refusal) { await player.talkTo(npc).say(refusal); return; }
  else openShop(player, shop);
  await player.tidyAfter(() => player.delay(1), () => player.face(null)); // [C]: they look at the keeper for a tick, who does not turn
}

export function shops(game: Content) {
  game.onStart(() => { for (const container of game.shops.keys()) if (!SHOPS.some((s) => s.container === container)) throw new Error(`data/rs3/wiki/shops.json has no shop with container ${container}`); });
  for (const option of TRADE_OPTIONS) game.onNpc("any", option, (player, npc) => tradeWith(player, npc, plainOption(option)));
  game.onWalk((player) => { if (open.has(player)) player.closeModals(); }); // a step that nobody clicked for

  game.onButton(B.list, (player, click) => pick(player, isSelling(player) ? "backpack" : "stock", click));
  game.onButton(B.free, (player, click) => { if (!isSelling(player)) pick(player, "free", click); });
  game.onButton(B.trade, (player) => {
    const view = here(player), now = view && chosen(player, view);
    if (view && now) ask(player, view, now.from, now.slot, now.id, player.vars.get(Varp.amount));
  });
  for (const [button, step] of STEPS) game.onButton(button, (player) => {
    const view = here(player), now = view && chosen(player, view), item = now && view.visit.slots(now.from)[now.slot];
    if (item && item.id === now.id) put(player, Varp.amount, Math.min(Math.max(1, view.visit.most(now.from, item)), Math.max(1, player.vars.get(Varp.amount) + step)));
  });
  game.onButton(B.sellTab, (player) => setTab(player, true));
  game.onButton(B.buyTab, (player) => setTab(player, false));
  for (const [button, names] of [[B.verbose, 1], [B.compact, 0]] as const) game.onButton(button, ({ vars }) => vars.setBit(WITH_NAMES, names));
  game.onButton(B.cross, (player) => { if (open.has(player)) player.closeModals(); });
  game.onButton(B.help, (player) => player.message("There is no help for shops yet.")); // UNRESOLVED: what it opens
}
