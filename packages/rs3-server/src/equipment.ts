import { itemStats, RS3_SKILLS } from "../../rs3-formats/src/itemStats.ts";
import { WearSlot } from "../../rs3-formats/src/playerLook.ts";
import { fitBar } from "./autoBar.ts";
import { tellCombatStats } from "./combat/stats.ts";
import type { HeldItem } from "./content.ts";
import type { Player } from "./player.ts";
import { questByKey, questMissing } from "./quests.ts";
import { nameOf } from "./skills.ts";

/** Param: the sound an item makes when put on. The worn panel reads a copy of what is worn. */
const SOUND = 118, WORN_COPY = 670;
/** Of what has no sound of its own. CAPTURE_VERIFIED: the ghostspeak amulet and the death guard (R13 T408, T1869). */
const PLAIN_SOUND = 7208;
const ALWAYS_STACKS = 1;
/** Params with the quests that an item asks for, by their numbers in the quest list (MEASURED in cache 20261212: Legends' Quest for the Cape of legends, Monkey Madness for the dragon scimitar). */
const QUESTS = [743, 744];

/** Wears an item from the backpack; what was in its slots goes back there. Tells the player why when it can't. */
export function equip(player: Player, { id, slot }: HeldItem): boolean {
  const { backpack, worn, world } = player, item = world.data.item(id);
  const at = item?.wearPos ?? -1, held = backpack.slots[slot];
  if (!item || at < 0 || held?.id !== id) return false;
  const missing = itemStats(item.params).requirements.find((r) => player.skills.base(RS3_SKILLS[r.skill]) < r.level);
  if (missing) { player.message(`You need a ${nameOf(RS3_SKILLS[missing.skill])} level of ${missing.level} to use this item.`); return false; }
  const quest = QUESTS.flatMap((param) => (param in item.params ? [questNeeded(player, Number(item.params[param]))] : [])).find(Boolean);
  if (quest) { player.message(quest); return false; }

  if (worn.slots[at]?.id === id && item.stackability === ALWAYS_STACKS) {
    backpack.remove(id, worn.add(id, held.amount), slot);
  } else {
    // a two-handed weapon needs the shield's slot too, and a shield can't join a two-handed weapon
    const weapon = worn.slots[WearSlot.Weapon], twoHanded = (w: number | undefined) => w !== undefined && world.data.item(w)?.wearPos2 === WearSlot.Shield;
    const others = at === WearSlot.Weapon && twoHanded(id) ? [WearSlot.Shield] : at === WearSlot.Shield && twoHanded(weapon?.id) ? [WearSlot.Weapon] : [];
    const off = others.filter((s) => worn.slots[s]), before = worn.slots[at];
    if (off.length > backpack.free + (before ? 0 : 1)) { player.message("You don't have enough free space in your backpack."); return false; }
    backpack.set(slot, before);
    for (const s of off) { const other = worn.slots[s]!; worn.set(s, null); backpack.add(other.id, other.amount); }
    worn.set(at, held);
  }
  player.sound(Number(item.params[SOUND] ?? PLAIN_SOUND));
  changed(player);
  world.content.emit("equip", player, id);
  return true;
}

/** Only a quest that can be played here is asked for, or nobody could wear a dragon scimitar. */
function questNeeded(player: Player, key: number) {
  const { content, data } = player.world, quest = questByKey(data, key);
  return quest && content.quests.has(quest.id) ? questMissing(player, quest) : undefined;
}

export function unequip(player: Player, slot: number): boolean {
  const { backpack, worn } = player, item = worn.slots[slot];
  if (!item) return false;
  if (backpack.space(item.id) < item.amount) { player.message("You don't have enough free space in your backpack."); return false; }
  worn.set(slot, null);
  backpack.add(item.id, item.amount);
  changed(player);
  return true;
}

export function sendWorn(player: Player) {
  player.worn.sendAll();
  player.send({ type: "items", container: WORN_COPY, other: false, reset: true, slots: player.worn.slots.map((item, slot) => ({ slot, item: item?.id ?? -1, amount: item?.amount ?? 0, vars: item?.vars ?? [] })) });
}

export function changed(player: Player) {
  fitBar(player);
  tellCombatStats(player);
  sendWorn(player);
  player.showLook();
}
