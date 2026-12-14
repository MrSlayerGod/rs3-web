import { GRAVE_TICKS, lostAtDeath, reclaimFee } from "../../../../rs3-mechanics/src/death.ts";
import { moveItems } from "../../bank.ts";
import type { Container, Item } from "../../container.ts";
import type { Content } from "../../content.ts";
import { changed } from "../../equipment.ts";
import type { Npc } from "../../npc.ts";
import type { Player } from "../../player.ts";
import { TICK_MS } from "../../world.ts";

/**
 * What the dead leave behind. It is always in one place: with the player, with Death (`held`), or with Death since the
 * death before (`overflow`); all are saved with the player. A gravestone has nothing of its own: it is where Death gives
 * back for nothing what he holds. So whatever ends a visit in between, nothing is lost or there twice.
 */

/** Item param: 1 and 2 for what nobody loses. */
const ALWAYS_KEPT = 1397;
/** The gravestone, and where its clock goes: how many of the things were carried, worn and waiting, and the ticks left. CAPTURE_VERIFIED: none of it; the window and its script 17112 say so. */
const GRAVE = 6565, CLOCK = { place: "1477:648", window: 1483, goTo: "1483:4" } as const, CLOCK_BITS = { carried: 52409, worn: 52410, waiting: 52411, ticks: 52412 };
/** Counters of the player: the tile of the last death, as the game packs tiles, and when the stone there collapses, in seconds; 0 as long as they have not left Death's office. It goes on while they are away. */
const DIED_AT = "died at", GRAVE_UNTIL = "grave until";
const GRAVE_SECONDS = Math.round((GRAVE_TICKS * TICK_MS) / 1000);
const ARROW = 7; // its slot, one that no other content uses

export const isAlwaysKept = ({ world: { data } }: Player, { id }: Item) => Number(data.item(id)?.params[ALWAYS_KEPT] ?? 0) >= 1;
/** What one of it is worth: the game's own value, as we have no market with prices. A note is worth what it stands for. */
export const priceOf = (player: Player, id: number) => player.world.data.item(unnoted(player, id))?.price ?? 0;
function unnoted({ world: { data } }: Player, id: number) { const item = data.item(id); return item && item.noteTemplate >= 0 ? item.note : id; }
const feeOf = (player: Player, { id, amount }: Item, waited: boolean) => reclaimFee(priceOf(player, id) * amount, waited);

/** What the player would lose, with where it is. */
export function atRisk(player: Player) {
  const stacks = [player.worn, player.backpack].flatMap((from) => from.slots.flatMap((item, slot) => (item ? [{ from, slot, item, price: priceOf(player, item.id), amount: item.amount, always: isAlwaysKept(player, item) }] : [])));
  return { stacks, lost: lostAtDeath(stacks) };
}

/** Moves a whole slot, with what the item is like, to an empty one. Returns whether there was one. */
function move(from: Container, slot: number, to: Container) {
  const empty = to.slots.indexOf(null), item = from.slots[slot];
  if (!item || empty < 0) return false;
  to.set(empty, item);
  from.set(slot, null);
  return true;
}

/**
 * Death takes what the player loses; returns whether that was anything. What he still had waits in the overflow. The live
 * game destroys what does not fit there; here it goes to the bank, and what even that has no room for stays where it is.
 */
export function handOver(player: Player): boolean {
  const { held, overflow, bank } = player, { lost } = atRisk(player);
  if (!lost.length) return false;
  removeGrave(player);
  for (const [slot, item] of held.slots.entries()) if (item && !move(held, slot, overflow)) {
    moveItems(held, bank, item.id, item.amount, unnoted(player, item.id), slot);
  }
  for (const { from, slot } of lost) move(from, slot, held);
  changed(player);
  const { x, y, plane } = player.instance?.exit ?? player;
  player.counters.set(DIED_AT, (plane << 28) | (x << 14) | y);
  player.counters.set(GRAVE_UNTIL, 0);
  return true;
}

/** Gives back all that has room; `pays` is asked the price of that first. Returns how many stacks came back. */
export function giveBack(player: Player, from: Container, pays: (fee: number) => boolean): number {
  const back = returnable(player, from);
  if (!back.length || !pays(feeFor(player, from))) return 0;
  for (const slot of back) giveSlot(player, from, slot);
  if (from === player.held && !from.items.length) removeGrave(player);
  return back.length;
}
/** Where a stack goes back to, and as what: the backpack, or from the overflow the bank, which has no notes. The window says so (script 11454). */
function returns(player: Player, from: Container, item: Item): [to: Container, item: Item] {
  return from === player.overflow ? [player.bank, { ...item, id: unnoted(player, item.id) }] : [player.backpack, item];
}
/** Whether the stack in a slot has room where it goes. */
export function hasRoom(player: Player, from: Container, slot: number) { const item = from.slots[slot]; if (!item) return false; const [to, back] = returns(player, from, item); return to.with([back]) !== null; }
export function giveSlot(player: Player, from: Container, slot: number) {
  const item = from.slots[slot];
  if (!item) return;
  const [to, back] = returns(player, from, item), slots = to.with([back]);
  if (!slots) return;
  to.become(slots);
  from.set(slot, null);
}
/** The slots whose stacks have room, in their order. */
function returnable(player: Player, from: Container) {
  const taken: Item[] = [];
  return from.slots.flatMap((item, slot) => {
    if (!item) return [];
    const [to, back] = returns(player, from, item);
    if (!to.with([...taken, back])) return [];
    taken.push(back);
    return [slot];
  });
}
export const countBack = (player: Player, from: Container) => returnable(player, from).length;
export const feeFor = (player: Player, from: Container) => returnable(player, from).reduce((sum, slot) => sum + feeOf(player, from.slots[slot]!, from === player.overflow), 0);
export const feeForSlot = (player: Player, from: Container, slot: number) => { const item = from.slots[slot]; return item ? feeOf(player, item, from === player.overflow) : 0; };

// --- the gravestone

const graves = new WeakMap<Player, Npc>();
const seconds = () => Math.floor(Date.now() / 1000);
const untilOf = ({ counters }: Player) => counters.get(GRAVE_UNTIL) ?? 0;
export const hasGrave = (player: Player) => graves.has(player);

/** For every tick of who is outside Death's office: a stone stands as long as there is something of them under it and time is left. */
export function watchGrave(player: Player) {
  const { counters, held, world } = player;
  if (!counters.has(DIED_AT)) return;
  if (!held.items.length) { removeGrave(player); return; }
  if (!untilOf(player) || untilOf(player) > seconds() + GRAVE_SECONDS) counters.set(GRAVE_UNTIL, seconds() + GRAVE_SECONDS); // also when the computer's clock was set back: the window has no room for more
  const left = untilOf(player) - seconds();
  if (left <= 0) {
    if (graves.has(player)) player.message("Your gravestone has collapsed. Death still has what was under it.");
    removeGrave(player);
  } else if (!graves.has(player)) {
    const tile = counters.get(DIED_AT)!, at = { x: (tile >>> 14) & 0x3fff, y: tile & 0x3fff, plane: (tile >>> 28) & 3 }, { vars, screen } = player;
    graves.set(player, world.npcs.spawn({ id: GRAVE, ...at }, player));
    for (const [bit, value] of [[CLOCK_BITS.carried, Math.min(28, held.items.length)], [CLOCK_BITS.worn, 0], [CLOCK_BITS.waiting, player.overflow.items.length], [CLOCK_BITS.ticks, Math.ceil((left * 1000) / TICK_MS)]]) vars.setBit(bit, value);
    screen.open(CLOCK.place, CLOCK.window);
    player.hint(ARROW, at);
  }
}
/** The stone goes; what Death holds he still holds, but not for nothing any more. */
function removeGrave(player: Player) {
  player.counters.delete(DIED_AT); player.counters.delete(GRAVE_UNTIL);
  const grave = graves.get(player);
  if (!grave) return;
  graves.delete(player);
  player.world.npcs.remove(grave);
  player.vars.setBit(CLOCK_BITS.ticks, 0);
  player.screen.close(CLOCK.place);
  player.hint(ARROW, null);
}

export function gravestones(game: Content) {
  game.onLeave((player) => { graves.delete(player); }); // the world takes the NPC away
  game.onNpc(GRAVE, "Inspect", (player, npc) => {
    if (graves.get(player) !== npc) return;
    if (giveBack(player, player.held, () => true)) player.message(player.held.items.length ? "Your backpack is full. The rest stays under the stone." : "You take back all that you had left here.");
    else player.message("You have no room for what lies here.");
  });
  game.onNpc(GRAVE, "Bless", (player) => player.message("Nobody can bless their own gravestone."));
  game.onButton(CLOCK.goTo, (player) => { const grave = graves.get(player); if (grave) player.message(`Your gravestone is ${direction(grave.x - player.x, grave.y - player.y)} of here.`); });
}
const direction = (x: number, y: number) => {
  const [far, near] = [Math.max(Math.abs(x), Math.abs(y)), Math.min(Math.abs(x), Math.abs(y))], northward = y > 0 ? "north" : "south", eastward = x > 0 ? "east" : "west";
  return near * 2 > far ? `${northward}-${eastward}` : Math.abs(y) > Math.abs(x) ? northward : eastward;
};
