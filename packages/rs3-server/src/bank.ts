import type { Container, Item } from "./container.ts";
import type { Content } from "./content.ts";
import type { ComponentName } from "./components.ts";
import { definitions } from "./definitions.ts";
import { changed } from "./equipment.ts";
import { PANELS } from "./panels.ts";
import type { Player } from "./player.ts";
import { Place } from "./screen.ts";

const BANK = 517;
/** These say "Use" where booths and counters say "Bank". */
const CHESTS = definitions<{ locs: number[] }>("mechanics/bank-chests").flatMap(({ locs }) => locs);
const BANK_SLOTS = "517:201", BACKPACK_SLOTS = "517:15", CLOSE = "517:317";
/** What a menu option from 1 moves, as the bank's scripts name them: what the player chose as usual, 1, 5, 10, the last amount typed, an amount to type, or all. */
const USUAL = 1, AMOUNTS: Record<number, number> = { 2: 1, 3: 5, 4: 10, 7: Infinity }, AGAIN = 5, ASK = 6, EXAMINE = 10;
/** The two options of an item itself that its backpack has at the bank, and the params that name them, e.g. "Empty - ore"; what else the first may be (client script 14419, cache 20261212, DOCUMENTED). */
const OWN: Record<number, number> = { 8: 1264, 9: 1265 }, NO_WEAR = 3845, FEEDS = [642, 963, 964], DRINKS = 69;
/** Varbit: the usual one of these, 0 for the first; and the buttons that choose it. */
const USUAL_OPTION = 45189, USUAL_BUTTONS: [ComponentName, number][] = [["517:93", 2], ["517:96", 3], ["517:99", 4], ["517:106", AGAIN], ["517:103", 7]];
/** Player variables: the last amount typed, with the field beside X where it can be changed, and whether items come out as notes. */
const LAST_AMOUNT = 111, AMOUNT_FIELD = "517:111", AMOUNT_SHOWN = "517:114", AS_NOTES = 160, NOTES_BUTTON = "517:127";
const DEPOSIT = { backpack: "517:39", worn: "517:42", coinPouch: "517:48" } as const;
/** Player variable: how many slots are used; the bank's scripts show no items after those. */
const USED_SLOTS = 8971;
/** Ten menu options, dragging two layers up and being dragged onto (IfEvent). */
const CLICK_AND_DRAG = 0xa807fe;
/** The window that goes while the bank is open, besides the backpack and what is worn; and the bank's script for when it closes. */
const TRACKER = 12, LEFT = 9299;

/** Opens the bank; it closes when the player walks off. */
export function openBank(player: Player) {
  const { screen, bank } = player;
  closeGaps(player);
  bank.sendAll();
  screen.hide("517:314");
  const own = [PANELS.backpack, PANELS.worn].filter(({ open }) => screen.isOpen(open[0][1])).map(({ window }) => window!);
  screen.openOver(BANK, Place.bank, { windows: [...own, TRACKER], left: LEFT });
  screen.events(BANK_SLOTS, CLICK_AND_DRAG, 0, 1920);
  screen.events(BACKPACK_SLOTS, CLICK_AND_DRAG, 0, player.backpack.slots.length - 1);
  for (const hidden of ["517:307", "517:318", "517:218"] as const) screen.hide(hidden);
}

export function bankContent(game: Content) {
  game.onNpc("any", "Bank", openBank);
  game.onLoc("any", "Bank", openBank);
  game.onLoc(CHESTS, "Use", openBank);
  game.onButton(CLOSE, (player) => player.screen.close(Place.bank));
  for (const [button, option] of USUAL_BUTTONS) game.onButton(button, ({ vars }) => vars.setBit(USUAL_OPTION, option));
  game.onButton(AMOUNT_SHOWN, (player) => player.start(async () => {
    const amount = await player.dialogue.askNumberIn(AMOUNT_FIELD);
    if (amount > 0) player.vars.set(LAST_AMOUNT, amount);
  }));
  game.onButton(NOTES_BUTTON, ({ vars }) => vars.set(AS_NOTES, Number(!vars.get(AS_NOTES))));

  const moves = [[BANK_SLOTS, "bank", withdraw], [BACKPACK_SLOTS, "backpack", deposit]] as const;
  for (const [slots, from, move] of moves) {
    game.onButton(slots, (player, { child, item: id, option: picked }) => {
      const { vars } = player, item = child === null ? null : player[from].slots[child];
      const option = picked === USUAL ? vars.bit(USUAL_OPTION) || 2 : picked;
      if (!item || item.id !== id) return; // it moved since the player saw it
      if (option === EXAMINE) player.message(player.world.examineOf(item.id, player));
      else if (from === "backpack" && option in OWN) { const own = ownOption(player, item.id, option); if (own) player.world.use("item", player, item.id, own, { ...item, slot: child! }); }
      else if (option === AGAIN && vars.get(LAST_AMOUNT) > 0) move(player, item.id, vars.get(LAST_AMOUNT), child!);
      else if (option in AMOUNTS) move(player, item.id, AMOUNTS[option], child!);
      else if (option === ASK || option === AGAIN) player.start(async () => {
        const amount = await player.askNumber("Enter amount:");
        if (!player.screen.isOpen(BANK) || amount <= 0) return;
        vars.set(LAST_AMOUNT, amount);
        move(player, item.id, amount, child!);
      });
    });
    game.onDrag(slots, (player, { child: a, item }, to) => {
      const container = player[from], b = to.child;
      if (to.component !== slots || a === null || b === null || b >= container.slots.length || !container.slots[a] || container.slots[a].id !== item) return;
      container.swap(a, b);
      closeGaps(player);
    });
  }

  game.onButton(DEPOSIT.backpack, (player) => depositAll(player, player.backpack));
  game.onButton(DEPOSIT.worn, (player) => { if (player.worn.items.length) { depositAll(player, player.worn); changed(player); } });
  game.onButton(DEPOSIT.coinPouch, (player) => depositAll(player, player.coinPouch));
}

function ownOption({ world: { data } }: Player, id: number, option: number): string | null | undefined {
  const item = data.item(id), named = item?.params[OWN[option]];
  if (named !== undefined || option !== 8) return named as string | undefined;
  if (item && item.wearPos >= 0 && !item.params[NO_WEAR]) return item.inventoryActions[1];
  return FEEDS.some((param) => Number(item?.params[param] ?? 0) > 0) ? (item?.category === DRINKS ? "Drink" : "Eat") : undefined;
}

function withdraw(player: Player, id: number, amount: number, slot: number) {
  const note = player.world.data.item(id)?.note ?? -1, noted = player.vars.get(AS_NOTES) === 1;
  if (noted && note < 0) player.message("This item can't be withdrawn as a note.");
  const wanted = Math.min(amount, player.bank.count(id));
  if (moveItems(player.bank, player.backpack, id, amount, noted && note >= 0 ? note : id, slot) < wanted) player.message("You don't have enough free space in your backpack.");
  closeGaps(player);
}
function deposit(player: Player, id: number, amount: number, slot: number) {
  moveItems(player.backpack, player.bank, id, amount, plain(player, id), slot);
  closeGaps(player);
}
function depositAll(player: Player, from: Container) {
  for (const { id } of from.items) moveItems(from, player.bank, id, Infinity, plain(player, id));
  closeGaps(player);
}
/** The bank has no notes, only what they stand for. */
function plain(player: Player, id: number) {
  const item = player.world.data.item(id);
  return item && item.noteTemplate >= 0 ? item.note : id;
}

/** The items in the bank stand side by side. */
function closeGaps({ bank, vars }: Player) {
  const { items } = bank;
  bank.slots.forEach((item: Item | null, slot) => { if (item !== (items[slot] ?? null)) bank.set(slot, items[slot] ?? null); });
  vars.set(USED_SLOTS, items.length);
}

/**
 * Moves up to an amount of an item, as far as there is room; it may arrive as another, its note. Those with variables of
 * their own, as unfinished smithing items, keep them and a slot for each, also in the bank. What is in `slot` goes first.
 */
export function moveItems(from: Container, to: Container, id: number, amount: number, as = id, slot = 0): number {
  if (from.slots.some((s) => s?.id === id && s.vars)) {
    const at = from.slots.flatMap((s, i) => (s?.id === id ? [i] : [])).sort((a, b) => Number(b === slot) - Number(a === slot)).slice(0, Math.min(amount, to.free));
    for (const i of at) { to.set(to.slots.indexOf(null), from.slots[i]); from.set(i, null); }
    return at.length;
  }
  const moved = to.add(as, Math.min(amount, from.count(id)));
  if (moved && !from.remove(id, moved, slot)) from.remove(id, moved);
  return moved;
}
