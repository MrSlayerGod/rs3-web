import { IfEvent, MessageKind } from "../../../rs3-protocol/src/index.ts";
import { moveItems } from "../bank.ts";
import { component, type Click } from "../components.ts";
import type { Item } from "../container.ts";
import type { Content } from "../content.ts";
import type { Player } from "../player.ts";
import { priceOf } from "./death/belongings.ts";

/**
 * Trading between two players. What is said to be sent, and in which order, is from two recordings of one trade [C]; they have
 * one item, one refusal and one exchange, so everything marked UNRESOLVED is our own choice (docs/CONTENT.md "Trading").
 *
 * An offered item leaves the backpack at once and waits in its owner's `offer`, which is saved with them. So it is always in one
 * place, and however a trade ends it goes back (`giveBack`) or over to the other one (`swap`), never both.
 */

/** The window with both offers and the one that asks for certain, the backpack beside it, and what tells about an item. */
const WINDOW = 335, BACKPACK = 336, INFO = 449, CONFIRM = 334, MAIN = "1477:781", SIDE = "1477:786", INFO_PLACE = "1477:785";
const B = {
  mine: "335:14", theirs: "335:17", status: "335:21", balance: "335:24", room: "335:1", offerAll: "335:27", fromPouch: "335:29", accept: "335:48", decline: "335:50",
  backpack: "336:0", confirmStatus: "334:11", confirm: "334:44", refuse: "334:49", sideCross: "1477:788",
} as const;
/** Where a slot of either offer is marked. */
const MARKS = { mine: "335:15", theirs: "335:18" } as const;
/** The other containers of the window: coins from the pouch and loans, which we have not. */
const OFFERED = 90, POUCH = 626, LOAN = 541, COLUMNS = 4, ROWS = 7, SLOTS = COLUMNS * ROWS, HELD = 93;
/** 64-bit player variables: what each offer is worth. The window writes this much as "Lots!". */
const WORTH = { mine: 10894, theirs: 10895 }, LOTS = 2n ** 63n - 1n;
/** Client variables: the size of the frame (makeWindow.ts), and the other one's name, for the chat and for the window. */
const FRAME_SIZE = 3678, PARTNER = 2504, TITLE = 2519;
const Script = { items: 150, otherItems: 695, markSlot: 143, markChanged: 146, clearMarks: 172, closeMenu: 8178, placeSide: 10398, allowWindow: 8862 };
/** The backpack's own window, which is covered up meanwhile. */
const BACKPACK_WINDOW = 2;
/** The menu of an item, option by option; "Examine" comes from the client. */
const AMOUNTS: Record<number, number> = { 1: 1, 2: 5, 3: 10, 4: Infinity }, ASK = 5, VALUE = 6, LEND = 7, EXAMINE = 10, THEIR_VALUE = 1;
const menu = (...options: string[]) => Array.from({ length: 9 }, (_, i) => (options[i] ? `${options[i]}<col=ff9040>` : ""));
const ops = (...options: number[]) => options.reduce((bits, n) => bits | IfEvent.op(n), 0);
/** Item param: it becomes another item when it changes hands. We can't do that, so it stays (one item in this cache has it). */
const CONVERTS = 3758;

const WAITING = "Waiting for other player...", OTHER_ACCEPTED = "Other player has accepted.", SURE = "Are you sure you want to make this trade?", NOTHING = " ";
/** So many ticks after one offer changes the other player can't accept yet: nobody is to accept what was swapped under their mouse. Three are enough in the recording; UNRESOLVED how long the live game takes. */
const LOOK_AGAIN = 3;
/** A request can be answered for so many ticks (UNRESOLVED: 5 are recorded), by who is no further off than this. */
const REQUEST_TICKS = 100, REACH = 15;

/** Who asked whom last, and when. A player is a new one at each visit, so nothing is left of who leaves. */
const requests = new WeakMap<Player, { to: Player; at: number }>();

/** Two players trading, from the first window until it is done or off. */
export class Trade {
  private stage: "offer" | "confirm" | "over" = "offer";
  private readonly players: readonly [Player, Player];
  private readonly accepted = new Set<Player>();
  /** the tick in which each last changed their offer */
  private readonly changedAt = new Map<Player, number>();
  private confirmingSince = 0;

  private constructor(a: Player, b: Player) { this.players = [a, b]; }
  other(player: Player) { return this.players[player === this.players[0] ? 1 : 0]; }

  static open(asker: Player, answerer: Player) {
    const trade = new Trade(asker, answerer);
    asker.interrupt();
    answerer.stand(); // their script is the one that opens it
    for (const player of trade.players) { requests.delete(player); player.trade = trade; }
    for (const player of trade.players) trade.show(player);
  }

  /** In the order of the live game. */
  private show(player: Player) {
    const { screen } = player, { name } = this.other(player);
    this.tellWorth(player);
    for (const [container, other] of [[POUCH, true], [POUCH, false], [OFFERED, true], [OFFERED, false], [LOAN, false], [LOAN, true]] as const) player.send({ type: "items", container, other, reset: true, slots: [] });
    screen.script(Script.clearMarks);
    setText(player, PARTNER, name);
    screen.hide(B.fromPouch); // the live game shows it; here coins can't be offered out of the pouch yet, though sales fill it
    player.vars.setClient(FRAME_SIZE, -1);
    screen.openModal(WINDOW, MAIN, () => { if (this.stage === "offer") this.end(player); });
    screen.openModal(BACKPACK, SIDE);
    screen.openModal(INFO, INFO_PLACE);
    screen.script(Script.placeSide, 1);
    screen.script(Script.closeMenu);
    screen.text(B.status, NOTHING);
    screen.show(B.balance);
    screen.script(Script.items, component(B.mine), OFFERED, COLUMNS, ROWS, 0, -1, ...menu("Remove", "Remove-5", "Remove-10", "Remove-All", "Remove-X", "Value"), 0);
    screen.events(B.mine, ops(1, 2, 3, 4, 5, 6, 10), 0, SLOTS - 1);
    screen.script(Script.otherItems, component(B.theirs), OFFERED, COLUMNS, ROWS, 0, -1, ...menu("Value"));
    screen.events(B.theirs, ops(1, 10), 0, SLOTS - 1);
    screen.script(Script.items, component(B.backpack), HELD, COLUMNS, ROWS, 0, -1, ...menu("Offer", "Offer-5", "Offer-10", "Offer-All", "Offer-X", "Value", "Lend"), 0);
    screen.events(B.backpack, ops(1, 2, 3, 4, 5, 6, 7, 10), 0, SLOTS - 1);
    this.tellRoom(player);
    screen.script(Script.allowWindow, BACKPACK_WINDOW, 0);
  }
  private tellWorth(player: Player) {
    player.send({ type: "long_varps", values: [{ id: WORTH.mine, value: worthOf(player, player.offer.items) }, { id: WORTH.theirs, value: worthOf(player, this.other(player).offer.items) }] });
  }
  private tellRoom(player: Player) {
    const other = this.other(player);
    setText(player, TITLE, other.name);
    player.screen.text(B.room, `has ${other.backpack.free} free inventory slots.`);
  }

  /** Whether this player can press a button of this window now. One who was brought far away can't: the trade is off. */
  at(player: Player, stage: "offer" | "confirm") {
    if (this.stage !== stage) return false;
    const other = this.other(player);
    if (player.plane === other.plane && player.near(other, REACH)) return true;
    this.end(null);
    return false;
  }

  /** Puts up to an amount of an item into the offer. */
  offer(player: Player, id: number, amount: number, slot: number) {
    if (!canTrade(player, id)) { player.message("You can't trade that item."); return; } // UNRESOLVED: the live game's words, as everywhere below
    if (moveItems(player.backpack, player.offer, id, amount, id, slot)) this.changed(player);
  }
  offerAll(player: Player) {
    const moved = player.backpack.items.filter(({ id }) => canTrade(player, id)).reduce((sum, { id }) => sum + moveItems(player.backpack, player.offer, id, Infinity), 0);
    if (moved) this.changed(player); else player.message("You have nothing that you can trade.");
  }
  /** Takes up to an amount back out of it; the others stay where they are, so that nothing slides under a mouse. */
  remove(player: Player, id: number, amount: number, slot: number) {
    if (!moveItems(player.offer, player.backpack, id, amount, id, slot)) return;
    this.changed(player);
    const other = this.other(player);
    player.screen.script(Script.markSlot, component(MARKS.mine), COLUMNS, ROWS, slot);
    other.screen.script(Script.markSlot, component(MARKS.theirs), COLUMNS, ROWS, slot);
    other.screen.script(Script.markChanged, slot); // "Trade modified", in the next window
  }
  private changed(player: Player) {
    this.accepted.clear();
    this.changedAt.set(player, player.world.now);
    for (const p of this.players) { p.screen.text(B.status, NOTHING); this.tellWorth(p); this.tellRoom(p); }
  }

  accept(player: Player) {
    const other = this.other(player), { now } = player.world;
    if (this.stage === "offer") {
      if (now - (this.changedAt.get(other) ?? -LOOK_AGAIN) < LOOK_AGAIN) { player.message(`${other.name} has just changed the offer. Look at it again first.`); return; }
      if (!this.bothHaveRoom()) return;
    } else if (now === this.confirmingSince) return; // clicked before they could see it
    this.accepted.add(player);
    if (this.accepted.size === 2) { if (this.stage === "offer") this.confirm(); else this.swap(); return; }
    const status = this.stage === "offer" ? B.status : B.confirmStatus;
    player.screen.text(status, WAITING);
    other.screen.text(status, OTHER_ACCEPTED);
  }
  private bothHaveRoom() {
    const full = this.players.filter((p) => !p.backpack.with(this.other(p).offer.items));
    for (const p of full) { p.message("You don't have enough room in your backpack for this trade."); this.other(p).message(`${p.name} doesn't have enough room for this trade.`); }
    return !full.length;
  }

  private confirm() {
    this.stage = "confirm";
    this.accepted.clear();
    this.confirmingSince = this.players[0].world.now;
    for (const player of this.players) {
      const { screen, scripts, vars } = player;
      scripts.cancel(); // they may be typing an amount
      for (const place of [SIDE, INFO_PLACE, MAIN] as const) screen.close(place);
      screen.text(B.confirmStatus, SURE);
      setText(player, TITLE, this.other(player).name);
      vars.setClient(FRAME_SIZE, -1);
      screen.script(Script.closeMenu);
      screen.openModal(CONFIRM, MAIN, () => { if (this.stage === "confirm") this.end(player); });
    }
  }

  /** Both get what the other offered. Nothing in here may wait. */
  private swap() {
    const [a, b] = this.players, toA = a.backpack.with(b.offer.items), toB = b.backpack.with(a.offer.items);
    if (!toA || !toB) { this.bothHaveRoom(); this.end(null); return; }
    this.over();
    a.backpack.become(toA); b.backpack.become(toB);
    for (const { offer } of this.players) offer.become(offer.slots.map(() => null));
    for (const player of this.players) { player.message("Accepted trade.", MessageKind.Trade); this.close(player); }
    a.world.save(a, b); // last: a disk that is full stops nothing of it
  }

  /** It is off: `by` one of them, or by nobody. Everyone has their things again. */
  private end(by: Player | null) {
    if (this.stage === "over") return;
    this.over();
    for (const player of this.players) {
      giveBack(player);
      if (player !== by) player.message("<col=ff0000>Other player declined trade!", MessageKind.Always);
      this.close(player);
      if (player !== by) player.closeModals(); // an amount they are typing; who ended it may be opening something else already
    }
  }
  private over() { this.stage = "over"; for (const player of this.players) player.trade = null; }
  private close(player: Player) {
    for (const place of [SIDE, INFO_PLACE, MAIN] as const) player.screen.close(place);
    player.screen.script(Script.allowWindow, BACKPACK_WINDOW, 1);
    setText(player, PARTNER, "");
  }
}

const setText = (player: Player, id: number, value: string) => player.send({ type: "varcs", numbers: [], texts: [{ id, value }] });

/** What is offered goes back to the backpack, or to the bank. What has no room there either stays where it is for the next time. */
function giveBack(player: Player) {
  const { backpack, bank, offer, world: { data } } = player;
  for (const [slot, held] of offer.slots.entries()) if (held) {
    moveItems(offer, backpack, held.id, held.amount, held.id, slot);
    const left = offer.slots[slot], item = left && data.item(left.id);
    if (left && moveItems(offer, bank, left.id, left.amount, item && item.noteTemplate >= 0 ? item.note : left.id, slot)) player.message(`Your backpack is full. What you offered of ${item?.name ?? "an item"} went to your bank.`);
  }
}

function canTrade({ world: { data } }: Player, id: number) {
  const item = data.item(id);
  return !!item && !item.untradeable && !((item.noteTemplate >= 0 ? data.item(item.note) : item)?.params[CONVERTS]);
}

/** By the game's own values. UNRESOLVED: the live game's prices, e.g. 166 for bones that have the value 26; they are not in the cache. */
function worthOf(player: Player, items: readonly Item[]) {
  const sum = items.reduce((total, { id, amount }) => total + BigInt(priceOf(player, id)) * BigInt(amount), 0n);
  return sum > LOTS ? LOTS : sum;
}

export function trading(game: Content) {
  game.onEnter(giveBack); // the server stopped in the middle of a trade

  game.onPlayer("Trade with", (player, other) => {
    const { now } = player.world, asked = requests.get(other), isAnswer = asked?.to === player && now - asked.at <= REQUEST_TICKS;
    if (other.trade || other.locked || other.screen.hasModal || other.lifePoints <= 0) { player.message(`${other.name} is busy at the moment.`); return; }
    for (const p of [player, other]) giveBack(p); // of a trade before, if there was no room for it
    if (player.offer.items.length || other.offer.items.length) { player.message("One of you has a full backpack and a full bank."); return; }
    player.message("Sending trade offer...", MessageKind.Trade); // the answer says so too
    if (isAnswer) Trade.open(other, player);
    else { requests.set(player, { to: other, at: now }); other.message("wishes to trade with you.", MessageKind.TradeRequest, player.name); }
    return player.tidyAfter(() => player.delay(1), () => player.face(null));
  });

  /** A menu option of an item in a slot: what is there now, not what the client says. */
  const onSlots = (on: typeof B.backpack | typeof B.mine | typeof B.theirs, slotsOf: (player: Player, trade: Trade) => readonly (Item | null)[], act: (player: Player, trade: Trade, item: Item, slot: number, option: number) => void) =>
    game.onButton(on, (player, { child, item: id, option }: Click) => {
      const { trade } = player, item = child === null || !trade?.at(player, "offer") ? null : slotsOf(player, trade)[child];
      if (!trade || !item || item.id !== id) return;
      if (option === EXAMINE) player.message(player.world.examineOf(item.id, player));
      else if (option === (on === B.theirs ? THEIR_VALUE : VALUE)) tellValue(player, item);
      else act(player, trade, item, child!, option);
    });
  const onMine = (on: typeof B.backpack | typeof B.mine, from: "backpack" | "offer", move: "offer" | "remove") =>
    onSlots(on, (player) => player[from].slots, (player, trade, { id }, slot, option) => {
      if (option in AMOUNTS) trade[move](player, id, AMOUNTS[option], slot);
      else if (option === LEND && from === "backpack") player.message("You can't lend items here yet.");
      else if (option === ASK) player.start(async () => {
        const amount = await player.askNumber("Enter amount:");
        if (amount > 0 && player.trade === trade && trade.at(player, "offer") && player[from].slots[slot]?.id === id) trade[move](player, id, amount, slot);
      });
    });
  onMine(B.backpack, "backpack", "offer");
  onMine(B.mine, "offer", "remove");
  onSlots(B.theirs, (player, trade) => trade.other(player).offer.slots, () => {});

  game.onButton(B.offerAll, (player) => { if (player.trade?.at(player, "offer")) player.trade.offerAll(player); });
  for (const [button, stage] of [[B.accept, "offer"], [B.confirm, "confirm"]] as const) game.onButton(button, (player) => { if (player.trade?.at(player, stage)) player.trade.accept(player); });
  for (const button of [B.decline, B.refuse, B.sideCross]) game.onButton(button, (player) => { if (player.trade) player.closeModals(); });
}

function tellValue(player: Player, { id, amount }: Item) {
  const each = priceOf(player, id), name = player.world.data.item(id)?.name ?? "", coins = (n: bigint | number) => `${n.toLocaleString("en")} coin${BigInt(n) === 1n ? "" : "s"}`;
  player.message(`${name}: ${amount > 1 ? `${coins(each)} each, ${coins(worthOf(player, [{ id, amount }]))} in all` : coins(each)}.`);
}
