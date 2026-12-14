import type { Content, HeldItem } from "../../content.ts";
import type { Player } from "../../player.ts";
import { ORE_BOX } from "../../recipes.ts";

/** What an ore box holds of an ore: varbits with how many, and how many the player has mined of it, up to 100. They belong to the player, so all boxes share them. */
interface Kind { ore: number; held: number; mined?: number; /** the first box it fits in, counted from bronze, and the Mining level from which there is room for more; none for the ores that always have the same */ box: number; moreFrom?: number }
const kind = (ore: number, held: number, box: number, moreFrom?: number): Kind => ({ ore, held, mined: held + 1, box, moreFrom });
/** DOCUMENTED: varbits by client script 18309 and their names (mining_orebox_..., revision 949); boxes and levels by wiki "Ore boxes" revision 36853238. */
const KINDS: readonly Kind[] = [
  kind(436, 43188, 0, 7), kind(438, 43190, 0, 7), kind(440, 43192, 1, 18), kind(453, 43194, 2, 29), kind(442, 43196, 2), kind(447, 43198, 3, 37),
  kind(449, 43200, 4, 41), kind(44820, 43202, 4, 41), kind(444, 43204, 4), kind(451, 43206, 5, 55), kind(44822, 43208, 6, 66), kind(44824, 43210, 6, 66),
  kind(44826, 43212, 7, 72), kind(44828, 43214, 7, 72), kind(21778, 43216, 8, 85), kind(44830, 43218, 9, 95), kind(44832, 43220, 9, 95),
  ...[57175, 57177, 57179, 57181, 57183, 57185, 57187, 57189, 57191, 57193].map((ore, i) => kind(ore, 55880 + 3 * i, 10, 102)),
  { ore: 59207, held: 58113, box: 10 },
];
const byOre = new Map(KINDS.map((k) => [k.ore, k]));
/** Bronze to primal. */
const BOXES = [44779, 44781, 44783, 44785, 44787, 44789, 44791, 44793, 44795, 44797, 57172];
const ROOM = { always: 100, more: 20 }, ALL_MINED = 100;
/** DOCUMENTED: room for the mastery of the core ores and of the primal ones. DERIVED from client script 13281: each is 100 mined of every one of them. */
const MASTERY = [{ ores: KINDS.filter((k) => k.moreFrom && k.box < 10), more: 20 }, { ores: KINDS.filter((k) => k.moreFrom && k.box === 10), more: 10 }];

const boxesOf = ({ backpack }: Player) => backpack.items.map((i) => BOXES.indexOf(i.id)).filter((box) => box >= 0);
/** How many of an ore the player's box can hold. A boosted level counts. */
function capacity({ skills, vars }: Player, { moreFrom }: Kind) {
  if (moreFrom === undefined) return ROOM.always;
  const mastered = MASTERY.filter(({ ores }) => ores.every(({ mined }) => mined !== undefined && vars.bit(mined) >= ALL_MINED));
  return ROOM.always + (skills.level("mining") >= moreFrom ? ROOM.more : 0) + mastered.reduce((sum, m) => sum + m.more, 0);
}
export const inBox = (player: Player, ore: number) => { const k = byOre.get(ore); return k && boxesOf(player).length ? player.vars.bit(k.held) : 0; };
export function takeFromBox(player: Player, ore: number, amount: number) { const { held } = byOre.get(ore)!; player.vars.setBit(held, player.vars.bit(held) - amount); }

/** CAPTURE_VERIFIED: T488 to T550: one more for each ore from a rock. */
export function countMined({ vars }: Player, ore: number, amount: number) {
  const mined = byOre.get(ore)?.mined;
  if (mined !== undefined) vars.setBit(mined, Math.min(ALL_MINED, vars.bit(mined) + amount));
}

/** Puts ores in the box: all that fit, or those of one kind. */
async function fill(player: Player, only?: number) {
  const { backpack, vars } = player, boxes = boxesOf(player);
  if (boxes.length > 1) return player.say("I can't hold all these ore boxes!");
  let put = 0;
  for (const k of KINDS) {
    if (k.box > boxes[0] || (only !== undefined && k.ore !== only)) continue;
    const fits = Math.min(backpack.count(k.ore), capacity(player, k) - vars.bit(k.held));
    if (fits > 0 && backpack.remove(k.ore, fits)) { vars.setBit(k.held, vars.bit(k.held) + fits); put += fits; }
  }
  if (!put) player.message("You have nothing that fits in the ore box."); // UNRESOLVED: the game's words
}

/** Puts what the box holds in the bank, as far as it has room. Only the bank offers it. */
function empty(player: Player) {
  for (const { ore } of KINDS) takeFromBox(player, ore, player.bank.add(ore, inBox(player, ore)));
}

/**
 * The ore boxes. They take ores only when they are filled, not while mining, and give them to a furnace or the metal bank.
 * Stone spirits in a box are still missing (docs/mechanics/mining.md).
 */
export function oreBoxes(game: Content) {
  game.onItem(BOXES, "Fill", (player: Player) => fill(player));
  game.onItem(BOXES, "Empty - ore", empty);
  game.onItemOnItem(KINDS.map((k) => k.ore), BOXES, (player: Player, ore: HeldItem) => fill(player, ore.id));
  game.storage({ fills: "when full", room: () => 0, add: () => {}, count: inBox, remove: takeFromBox, standIn: { item: ORE_BOX, first: false } });
}
export const BOXED = KINDS.map((k) => k.ore);
