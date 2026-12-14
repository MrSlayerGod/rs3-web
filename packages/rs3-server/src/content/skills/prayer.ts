import type { PlacedLoc } from "../../../../rs3-collision/src/walkMap.ts";
import type { Content, HeldItem } from "../../content.ts";
import { inFight } from "../../combat/clock.ts";
import { definitions } from "../../definitions.ts";
import { earn } from "../../effects.ts";
import { hasOption, optionsOf } from "../../ground.ts";
import type { Player } from "../../player.ts";
import { prayerModifiers, togglePrayer } from "../../prayers.ts";
import { repeat, stillAt } from "../../repeat.ts";

const BOOK = "1458:41";
/** Bones and ashes, and the item param with tenths of the experience for burying or scattering them. */
const REMAINS = definitions<{ item: number }>("mechanics/remains").map((r) => r.item), XP = 238;
/** Half as much again for what is offered at an altar that everybody can use. DOCUMENTED: wiki "Prayer" revision 37291082. */
const OFFERED = 1.5, OFFER_TICKS = 3;
/** CAPTURE_VERIFIED: praying (T838, L665, two altars), burying (N618 to N634) and burying in a fight (V594, once). UNRESOLVED: the other two, which are those of older revisions. */
const Animation = { pray: 22755, bury: 18008, buryInFight: 18009, scatter: 445, offer: 896 }, RECHARGE = { id: 10423, delay: 30 };
/** Tenths of a point that come with a level. CAPTURE_VERIFIED: N618 to N634, each time with full points, so that the game fills them up is as likely. */
const A_LEVEL = 100;

/** The prayer book, altars, and what is left of the dead. Offering at altars in a player's house is content we don't have. */
export function prayer(game: Content) {
  game.onButton(BOOK, (player, { child }) => { if (child !== null) togglePrayer(player, child); });
  game.onModify(prayerModifiers);
  game.onLevelUp((player, skill, _, gained) => { if (skill === "prayer") player.prayerPoints += gained * A_LEVEL; });

  for (const option of ["Pray", "Pray at"]) game.onLoc("any", option, (player, loc) => (isAltar(player, loc) ? recharge(player) : nothing(player)));
  for (const option of ["Offer", "Offer Bones", "Offer Ashes"]) game.onLoc("any", option, (player, loc) => {
    const held = player.backpack.items.find(({ id }) => xpOf(player, id) > 0 && (option === "Offer" || (option === "Offer Ashes") === isAsh(player, id)));
    return held ? offer(player, loc, held.id) : player.message("You have nothing to offer.");
  });
  game.onItemOnLoc(REMAINS, "any", (player, { id }, loc) => offer(player, loc, id));
  game.onItem("any", "Bury", (player, item) => bury(player, item));
  game.onItem("any", "Scatter", (player, item) => scatter(player, item));
}
const nothing = (player: Player) => player.message("Nothing interesting happens.");
const config = (player: Player, loc: PlacedLoc) => player.world.ground.config(loc.id);
/** Other things to pray to, as statues in quests, do something of their own. */
const isAltar = (player: Player, loc: PlacedLoc) => /\baltar\b/i.test(config(player, loc)?.name ?? "");
const xpOf = ({ world: { data } }: Player, id: number) => (REMAINS.includes(id) ? Number(data.item(id)?.params[XP] ?? 0) / 10 : 0);
const isAsh = ({ world: { data } }: Player, id: number) => !!data.item(id)?.inventoryActions.includes("Scatter");

function recharge(player: Player) {
  if (player.prayerPoints >= player.maxPrayerPoints) { player.message("You already have full Prayer points."); return; }
  player.animate(Animation.pray);
  player.sound(RECHARGE.id, RECHARGE);
  player.restorePrayer();
  player.message("You recharge your Prayer points.");
}

async function bury(player: Player, { id, slot }: HeldItem) {
  if (!xpOf(player, id)) { nothing(player); return; }
  await layToRest(player, id, slot, inFight(player, player.world.now) ? Animation.buryInFight : Animation.bury, "You dig a hole in the ground.", "You bury the bones.");
}
async function scatter(player: Player, { id, slot }: HeldItem) {
  if (xpOf(player, id)) await layToRest(player, id, slot, Animation.scatter); else nothing(player);
}
/**
 * All in the tick of the click. CAPTURE_VERIFIED for bones (N618 to N634); DERIVED for ashes. UNRESOLVED: the tick until the next
 * one, which was clicked 4 later each time; without any a whole backpack would go in a moment.
 */
async function layToRest(player: Player, id: number, slot: number, animation: number, ...says: string[]) {
  if (!player.backpack.remove(id, 1, slot)) return;
  player.animate(animation);
  for (const text of says) player.message(text);
  earn(player, "prayer", xpOf(player, id));
  await player.uninterrupted(() => player.delay(1));
}

/** Goes on until there are no more of them, as everything that is done over and over. */
async function offer(player: Player, loc: PlacedLoc, id: number) {
  const mayMove = hasOption(config(player, loc), /^(move|remove)$/i); // one that stands in a house
  if (mayMove || !optionsOf(config(player, loc)).some((option) => /^offer/i.test(option))) { nothing(player); return; }
  const { backpack } = player;
  await repeat(player, {
    first: 1, every: OFFER_TICKS, ahead: OFFER_TICKS, animation: Animation.offer, ready: () => backpack.has(id) && stillAt(player, loc),
    act: () => { backpack.remove(id, 1); earn(player, "prayer", xpOf(player, id) * OFFERED); },
  });
}
