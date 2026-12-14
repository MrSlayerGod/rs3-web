import type { Player } from "../../player.ts";
import { hasTool, onToolbelt } from "../../toolbelt.ts";
import { projectsOf } from "../skills/unfinished.ts";
import type { GuidePanel } from "../guidePanel.ts";
import { Item, Thing } from "./ids.ts";
import { SET_SPELL } from "../../combat/spells.ts";

/** Tiles the arrow points at. */
const At = {
  guide: { x: 3798, y: 4259 }, guideDoor: { x: 3801, y: 4259 }, survival: { x: 3807, y: 4250 }, fish: { x: 3808, y: 4242 }, tree: { x: 3803, y: 4250 }, gate: { x: 3793, y: 4244 },
  chef: { x: 3779, y: 4236 }, range: { x: 3782, y: 4236 }, chefDoor: { x: 3777, y: 4242 }, quests: { x: 3790, y: 4274 }, cave: { x: 3792, y: 4271 },
  miner: { x: 3664, y: 4314 }, tin: { x: 3655, y: 4316 }, copper: { x: 3654, y: 4313 }, furnace: { x: 3664, y: 4311 }, forge: { x: 3662, y: 4310 }, anvil: { x: 3662, y: 4313 },
  mineGate: { x: 3678, y: 4310 }, combat: { x: 3679, y: 4314 }, rats: { x: 3685, y: 4324 }, caveExit: { x: 3698, y: 4315 },
  finance: { x: 3826, y: 4273 }, bank: { x: 3825, y: 4274 }, financeDoor: { x: 3833, y: 4276 }, prayer: { x: 3827, y: 4259 }, altar: { x: 3825, y: 4258 }, prayerDoor: { x: 3826, y: 4254 },
  magic: { x: 3845, y: 4241 }, chickens: { x: 3845, y: 4246 },
};

/** Panels that stay until the player has done what they say. */
export const QUEST_LIST_PANEL: GuidePanel = { row: 5627, pages: [{ row: 5628, ok: true }, { row: 5629, ok: true }] };
export const PRAYER_PANEL: GuidePanel = { row: 5623, pages: [{ row: 5624, ok: true }, { row: 5625, ok: true }] };
export const BANK_PANEL: GuidePanel = { row: 5615, pages: [{ row: 5616 }], loc: { id: Thing.bankBooth, x: 3825, y: 4274, plane: 0 } };
export const HOME_TELEPORT_PANEL: GuidePanel = {
  row: 5617, pages: [{ row: 5618, at: "1465:34", spotlight: true }, { row: 5619, ok: true }, { row: 5620, at: "1092:17", spotlight: true }],
};

/** Where to go, the items that are needed and what is explained. */
export interface Next { arrow?: { x: number; y: number }; items?: readonly number[]; panel?: GuidePanel }

/** What a player has to do now. Who lost what the step needs is sent back to where it comes from. */
export function whatNext(player: Player, step: number, inMine: boolean): Next {
  const { backpack, worn } = player, has = (...items: number[]) => items.every((i) => backpack.has(i)), wears = (item: number) => worn.has(item);
  if (step >= 48 && step <= 70 && !inMine) return { arrow: At.cave };
  if (step >= 72 && inMine) return { arrow: At.caveExit };
  switch (step) {
    case 0: return { arrow: At.guide };
    case 4: return { arrow: At.guideDoor };
    case 8: case 10: return { arrow: At.survival };
    case 11: return has(Item.net) ? { items: [Item.net] } : { arrow: At.survival };
    case 12: return { arrow: onToolbelt(player, Item.net) ? At.fish : At.survival };
    case 14: return { arrow: has(Item.rawShrimp) ? At.survival : At.fish };
    case 16: return { arrow: hasTool(player, Item.hatchet) ? At.tree : At.survival };
    case 18: return { arrow: has(Item.logs) ? At.survival : At.tree };
    case 20: return !hasTool(player, Item.tinderbox) ? { arrow: At.survival } : has(Item.logs) ? { items: [Item.logs] } : { arrow: At.tree };
    case 22: case 26: return has(Item.rawShrimp) ? { items: [Item.rawShrimp] } : { arrow: At.fish };
    case 28: return { arrow: At.survival };
    case 30: return { arrow: At.gate };
    case 32: return { arrow: At.chef };
    case 34: return has(Item.dough) ? { arrow: At.range } : has(Item.water, Item.flour) ? { items: [Item.water, Item.flour] } : { arrow: At.chef };
    case 36: return { arrow: At.chef };
    case 38: return { arrow: At.chefDoor };
    case 40: case 44: return { arrow: At.quests };
    case 42: return { panel: QUEST_LIST_PANEL };
    case 46: return { arrow: At.cave };
    case 48: case 52: case 56: return { arrow: At.miner };
    case 50: return { arrow: hasTool(player, Item.pickaxe) ? ore(player, 2) ?? At.miner : At.miner };
    case 54: return { arrow: ore(player, 2 - backpack.count(Item.bar)) ?? At.furnace };
    case 58: return { arrow: smithing(player) };
    case 62: return { arrow: At.mineGate };
    case 64: case 68: return { arrow: At.combat };
    case 66: return { arrow: At.rats };
    case 69: {
      const ready = [Item.bow, Item.arrows].filter((i) => !wears(i));
      return !ready.length ? { arrow: At.rats } : has(...ready) ? { items: [ready[0]] } : { arrow: At.combat };
    }
    case 70: return { arrow: At.caveExit };
    case 72: return { arrow: At.finance };
    case 74: return { arrow: At.bank, panel: BANK_PANEL };
    case 76: return { arrow: At.financeDoor };
    case 78: case 83: return { arrow: At.prayer };
    case 80: case 82: return { panel: PRAYER_PANEL };
    case 85: return { arrow: At.altar };
    case 86: case 88: case 90: return { arrow: At.prayerDoor };
    case 92: case 94: case 95: case 97: return { arrow: At.magic };
    case 96: return wears(Item.staff) ? spellIsSet(player) ? { arrow: At.chickens } : {} : has(Item.staff) ? { items: [Item.staff] } : { arrow: At.magic };
    case 98: return { panel: HOME_TELEPORT_PANEL };
    default: return {};
  }
}

/** The rock to go to when there is less than `amount` of its ore. */
function ore({ backpack }: Player, amount: number) {
  return backpack.count(Item.tin) < amount ? At.tin : backpack.count(Item.copper) < amount ? At.copper : null;
}

function smithing(player: Player) {
  const { backpack } = player;
  if (backpack.has(Item.dagger) || !hasTool(player, Item.hammer)) return At.miner;
  if (backpack.has(Item.unfinished)) return projectsOf(player)[0]?.heat ? At.anvil : At.forge;
  const missing = 2 - backpack.count(Item.bar);
  return missing > 0 ? ore(player, missing) ?? At.furnace : At.forge;
}

const AIR_STRIKE = 14;
export const spellIsSet = ({ vars }: Player) => vars.bit(SET_SPELL) === AIR_STRIKE;
