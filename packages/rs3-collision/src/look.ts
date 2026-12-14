import path from "node:path";
import { GroupStore } from "../../../cache-service/src/store.ts";
import { decompressContainer } from "../../../cache-service/src/container.ts";
import { splitArchive, Index, ConfigGroup } from "../../rs3-formats/src/archive.ts";
import { decodeIdkType } from "../../rs3-formats/src/idkType.ts";
import { decodeItemType, wearSource, wornModels, type ItemType } from "../../rs3-formats/src/itemType.ts";
import { defaultLook } from "../../rs3-formats/src/playerDesign.ts";
import { KIT_PART_FEMALE, KIT_PART_MALE, isLookShape, lookKey, type PlayerLook } from "../../rs3-formats/src/playerLook.ts";

/**
 * Server-side RS3 player-look data (loaded by the TSPS RS3 appearance plugin through the rs3 module):
 * validates looks against the pinned cache (docs/formats/appearance.md §4).
 */
export class Rs3LookData {
  /** kit id -> body part */
  readonly kitPart = new Map<number, number>();
  /** wearable base items: id -> wear fields */
  readonly wear = new Map<number, { name: string; slot: number; hides: number[]; models: boolean }>();
  /** lower-case name -> wearable item ids, ascending */
  readonly byName = new Map<string, number[]>();
  private readonly store: GroupStore;
  constructor(store: GroupStore) { this.store = store; }

  static async fromEnv() {
    const root = process.env.RS3_CACHE_DIR ?? path.resolve(process.cwd(), ".local/cache");
    const d = new Rs3LookData(new GroupStore(root, { offline: process.env.RS3_CACHE_OFFLINE === "1" }));
    await d.load();
    return d;
  }

  private async files(major: number, group: number) {
    const ref = (await this.store.refTable(major)).groups.get(group);
    if (!ref) throw new Error(`group ${major}.${group} not in reference table`);
    return splitArchive(decompressContainer(await this.store.getGroup(major, group)), ref.childIds);
  }

  async load() {
    for (const [id, f] of await this.files(Index.Configs, ConfigGroup.IdentityKits)) this.kitPart.set(id, decodeIdkType(f).bodyPart);
    const items = new Map<number, ItemType>();
    for (const g of (await this.store.refTable(Index.Objs)).groups.keys()) for (const [id, f] of await this.files(Index.Objs, g)) items.set(g * 256 + id, decodeItemType(f));
    for (const [id, t] of [...items].sort((a, b) => a[0] - b[0])) {
      if (wearSource(t, (x) => items.get(x)) !== t || t.wearpos === undefined || t.wearpos >= 16 || !t.name) continue;
      const hides = [t.wearpos2, t.wearpos3].filter((x): x is number => x !== undefined && x < 16 && x !== t.wearpos);
      this.wear.set(id, { name: t.name, slot: t.wearpos, hides, models: wornModels(t, false).length + wornModels(t, true).length > 0 });
      const k = t.name.toLowerCase();
      const list = this.byName.get(k) ?? [];
      list.push(id); this.byName.set(k, list);
    }
  }

  /**
   * RS3 item for an equipped host item, by name (TSPS items are OSRS ids): a wearable RS3 item with the
   * same name, preferring one worn in the same slot and with worn models. Undefined when RS3 has none.
   */
  itemForName(name: string, slot: number): number | undefined {
    const ids = this.byName.get(name.trim().toLowerCase());
    if (!ids) return undefined;
    const score = (id: number) => { const w = this.wear.get(id)!; return (w.slot === slot ? 2 : 0) + (w.models ? 1 : 0); };
    return [...ids].sort((a, b) => score(b) - score(a) || a - b)[0];
  }

  /**
   * The look a player shows: their kit look with equipped items on top. Items take their wear slot;
   * slots they hide (ops 14/27) draw nothing (items.md §4.2). Returns the names RS3 has no item for.
   */
  dressed(base: PlayerLook, equipped: { slot: number; name: string }[]): { look: PlayerLook; unmapped: string[] } {
    const look: PlayerLook = { ...base, slots: base.slots.map((s) => (s && "kit" in s ? s : null)) };
    const unmapped: string[] = [], hidden = new Set<number>();
    for (const e of equipped) {
      const id = this.itemForName(e.name, e.slot);
      if (id === undefined) { unmapped.push(e.name); continue; }
      const w = this.wear.get(id)!;
      look.slots[w.slot] = { item: id };
      for (const h of w.hides) hidden.add(h);
    }
    for (const h of hidden) look.slots[h] = null;
    return { look, unmapped };
  }

  defaultLook(female = false) { return defaultLook(female); }
  key(look: PlayerLook) { return lookKey(look); }

  /** Kits of a body part (for commands that cycle styles). */
  kitsFor(part: number) { return [...this.kitPart].filter(([, p]) => p === part).map(([id]) => id).sort((a, b) => a - b); }
  partFor(slot: number, female: boolean) { return (female ? KIT_PART_FEMALE : KIT_PART_MALE)[slot] ?? -1; }

  /** Null when valid, else the reason. Kits must exist and match the slot's body part for the gender. */
  validate(look: unknown): string | null {
    if (!isLookShape(look)) return "malformed look";
    for (let slot = 0; slot < look.slots.length; slot++) {
      const s = look.slots[slot];
      if (!s) continue;
      if ("kit" in s) {
        const part = this.kitPart.get(s.kit);
        if (part === undefined) return `kit ${s.kit} does not exist`;
        if (part !== this.partFor(slot, look.female)) return `kit ${s.kit} (body part ${part}) does not fit slot ${slot}`;
      } else {
        const w = this.wear.get(s.item);
        if (!w) return `item ${s.item} is not wearable`;
        if (w.slot !== slot) return `item ${s.item} is worn in slot ${w.slot}, not ${slot}`;
      }
    }
    return null;
  }
}
