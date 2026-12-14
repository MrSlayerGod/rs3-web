import { IfEvent } from "../../../../rs3-protocol/src/index.ts";
import type { ComponentName } from "../../components.ts";
import { MAX_AMOUNT, type Container, type Item } from "../../container.ts";
import type { Content } from "../../content.ts";
import type { Player } from "../../player.ts";
import { Place } from "../../screen.ts";
import { held as countOf, takeAll } from "../../storage.ts";
import { atRisk, countBack, feeFor, feeForSlot, giveBack, giveSlot, hasRoom, isAlwaysKept, priceOf } from "./belongings.ts";

/** The window in which Death gives things back, and which shows what a death would cost (client scripts 5389, 11454 and 17083 to 17088). */
const WINDOW = 1626;
const COINS = 995, RECLAIM = 1, PREVIEW = 2, SAVED = 1, OVERFLOW = 2;
/** Varbits: what it is open for, its tab, whether prices are still to come; and where each part of the first list ends: what costs nothing, what costs, what is gone, what is never lost. */
const V = { open: 28118, tab: 52406, loading: 28117, free: 28114, saved: 28115, lost: 28116, always: 28119 };
/** The lists it draws, and the client variables with what one of each thing is worth: the first 47 slots and three more. */
const SHOWN = { id: 676, size: 47 }, OVERFLOW_SHOWN = { id: 930, size: 50 }, WORTH = (slot: number) => (slot < 47 ? 4829 + slot : 7109 + slot - 47);
/** Varps: the one with most of those, and the slot of the overflow that is picked. */
const STATE = 5435, PICKED = 10745;
const B = { confirm: "1626:47", reclaimOne: "1626:88", destroyOne: "1626:91", overflowSlots: "1626:79", listSlots: ["1626:10", "1626:56"], tabs: ["1626:19", "1626:80", "1626:82", "1626:84"] } as const;
/** The question over it: it waits with a turning picture until the server has one. */
const ASK = { panel: "1626:64", waits: "1626:68", contents: "1626:69", text: "1626:70", only: "1626:71", yes: "1626:72", no: "1626:73" } as const;
const PREVIEW_BUTTON = "1464:20", PREVIEW_CHILD = 4097;

/** Coins from the pouch and the backpack. */
const pay = (player: Player) => (fee: number) => {
  if (takeAll(player, [{ item: COINS, amount: fee }])) return true;
  player.message("You can't pay for that.");
  return false;
};
const isPaying = ({ vars, screen }: Player) => screen.isOpen(WINDOW) && vars.bit(V.open) === RECLAIM;
/** The store that the open tab shows. */
const shownStore = (player: Player): Container => (player.vars.bit(V.tab) === OVERFLOW ? player.overflow : player.held);

/** Opens it at Death to take things back, or from anywhere to see what a death would cost now. */
function show(player: Player, what: typeof RECLAIM | typeof PREVIEW) {
  const { screen, vars } = player;
  vars.set(PICKED, -1);
  vars.setBit(V.open, what);
  vars.setBit(V.tab, what === RECLAIM && !player.held.items.length && player.overflow.items.length ? OVERFLOW : SAVED);
  fill(player);
  screen.openModal(WINDOW, Place.modal);
  for (const list of B.listSlots) screen.events(list, IfEvent.op(1), 0, SHOWN.size - 1);
  screen.events(B.overflowSlots, IfEvent.op(1) | IfEvent.op(3), 0, OVERFLOW_SHOWN.size - 1);
}
/** The things with Death, or those the player has with them in the order the window wants: what stays, what costs, what is never lost. */
function listed(player: Player) {
  if (player.vars.bit(V.open) === RECLAIM) { const { items } = player.held; return { items, free: 0, saved: items.length }; }
  const { stacks, lost } = atRisk(player), always = stacks.filter((s) => isAlwaysKept(player, s.item)), kept = stacks.filter((s) => !lost.includes(s) && !always.includes(s));
  return { items: [...kept, ...lost, ...always].map((s) => s.item), free: kept.length, saved: kept.length + lost.length };
}
function fill(player: Player) {
  const { vars } = player, { items, free, saved } = listed(player), waiting = player.overflow.slots;
  const send = (container: number, slots: readonly (Item | null)[]) => player.send({ type: "items", container, other: false, reset: true, slots: slots.flatMap((item, slot) => (item ? [{ slot, item: item.id, amount: item.amount, vars: [] }] : [])) });
  const priced = vars.bit(V.tab) === OVERFLOW ? waiting : items;
  player.send({ type: "varc_longs", values: priced.flatMap((item, slot) => (item ? [{ id: WORTH(slot), value: Math.min(MAX_AMOUNT, priceOf(player, item.id)) }] : [])) });
  for (const [bit, value] of [[V.free, free], [V.saved, saved], [V.lost, saved], [V.always, items.length], [V.loading, 0]]) vars.setBit(bit, value);
  send(SHOWN.id, items);
  send(OVERFLOW_SHOWN.id, waiting);
  vars.resend(STATE); // the client itself said on a click on a tab that prices are to come
}

/** Asks in the window itself; without an `answer` to give there is only a button to go on. */
async function ask(player: Player, text: string, isQuestion = true) {
  const { screen } = player, hide = () => { if (screen.isOpen(WINDOW)) screen.hide(ASK.panel); };
  return player.tidyAfter(async () => {
    for (const [at, words] of [[ASK.text, text], [ASK.yes, "Yes"], [ASK.no, "No"], [ASK.only, "Continue"]] as const) screen.text(at, words);
    screen.show(ASK.panel); screen.hide(ASK.waits); screen.show(ASK.contents);
    screen.hide(ASK.only, isQuestion);
    for (const button of [ASK.yes, ASK.no]) screen.hide(button, !isQuestion);
    return (await player.click(...isQuestion ? [ASK.yes, ASK.no] as const : [ASK.only] as const)).component === ASK.yes;
  }, hide);
}

export function reclaimWindow(game: Content) {
  game.onButton(B.confirm, (player) => {
    if (isPaying(player)) player.start(async () => {
      const store = shownStore(player), all = store.items.length, fits = countBack(player, store), fee = feeFor(player, store);
      if (!all) return;
      if (!fits) { await ask(player, "There is no room for any of it.", false); return; }
      if (countOf(player, COINS) < fee) { await ask(player, `That costs ${fee.toLocaleString("en")} coins, and you don't have so many with you.`, false); return; }
      if (!await ask(player, `Pay ${fee.toLocaleString("en")} coins and take ${fits < all ? `the ${fits} things back that there is room for` : "everything back"}?`)) return;
      giveBack(player, store, pay(player));
      fill(player);
    });
  });
  game.onButton(B.overflowSlots, (player, { child, item, option }) => {
    const there = child === null ? null : player.overflow.slots[child];
    if (!there || (item !== null && there.id !== item)) return;
    if (option === 3) player.message(player.world.examineOf(there.id, player)); else player.vars.set(PICKED, child!);
  });
  for (const list of B.listSlots) game.onButton(list, (player, { item }) => { if (item !== null) player.message(player.world.examineOf(item, player)); });
  const picked = (player: Player) => { const slot = player.vars.get(PICKED), item = player.overflow.slots[slot]; return isPaying(player) && item ? { slot, item, name: player.world.data.item(item.id)?.name ?? "" } : null; };
  const done = (player: Player) => { player.vars.set(PICKED, -1); fill(player); };
  /** It may be another one by the time they answer. */
  const still = (player: Player, { slot, item }: { slot: number; item: Item }) => player.overflow.slots[slot] === item;
  game.onButton(B.reclaimOne, (player) => {
    const one = picked(player);
    if (one) player.start(async () => {
      const fee = feeForSlot(player, player.overflow, one.slot);
      if (!hasRoom(player, player.overflow, one.slot)) { await ask(player, "There is no room for it in your bank.", false); return; }
      if (!await ask(player, `Pay ${fee.toLocaleString("en")} coins for ${one.item.amount.toLocaleString("en")} x ${one.name}?`) || !still(player, one)) return;
      if (!hasRoom(player, player.overflow, one.slot) || !pay(player)(fee)) return;
      giveSlot(player, player.overflow, one.slot);
      done(player);
    });
  });
  game.onButton(B.destroyOne, (player) => {
    const one = picked(player);
    if (one) player.start(async () => {
      if (!await ask(player, `Destroy ${one.item.amount.toLocaleString("en")} x ${one.name} for ever?`) || !still(player, one)) return;
      player.overflow.set(one.slot, null);
      done(player);
    });
  });
  B.tabs.forEach((button, tab) => game.onButton(button as ComponentName, (player) => { if (player.screen.isOpen(WINDOW)) { player.vars.setBit(V.tab, tab); fill(player); } }));
  game.onButton(PREVIEW_BUTTON, (player, { child }) => { if (child === PREVIEW_CHILD) { player.interrupt(); show(player, PREVIEW); } });
}
export const openReclaim = (player: Player) => show(player, RECLAIM);
