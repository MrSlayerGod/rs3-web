import { decodeBasType } from "../../../rs3-formats/src/basType.ts";
import { decodeItemType, type ItemType } from "../../../rs3-formats/src/itemType.ts";
import { decodeLocType, type LocType } from "../../../rs3-formats/src/locType.ts";
import { decodeNpcType, type NpcType } from "../../../rs3-formats/src/npcType.ts";
import { decodeQuestType, QUEST_CONFIG_GROUP, type QuestType } from "../../../rs3-formats/src/questType.ts";
import { decodeSprite } from "../../../rs3-formats/src/sprite.ts";
import type { SyncCache } from "../scriptConfig.ts";

const CONFIGS = 2, STANCES = 32, LOCS = 16, NPCS = 18, SPRITES = 8, ITEMS = 19;
const DROP = 5;

export interface ItemInfo {
  type: ItemType; name: string; examine: string; category: number; cost: number; members: boolean; stacks: boolean; exchanged: boolean;
  /** menu options 1 to 5 in the backpack and on the ground */
  options: string[]; groundOptions: string[];
  nameColour: number | undefined;
  /** the same item as a bank note, and the other way around; itself when there is none */
  note: number; unnoted: number;
}

/** Items, NPCs, quests and stances as the scripts see them. */
export class Configs {
  private readonly cache: SyncCache;
  private readonly items = new Map<number, ItemInfo | undefined>();
  private readonly npcs = new Map<number, NpcType | undefined>();
  private readonly locs = new Map<number, LocType | undefined>();
  private readonly spriteSizes = new Map<number, { width: number; height: number } | undefined>();
  private readonly quests = new Map<number, QuestType | undefined>();
  constructor(cache: SyncCache) { this.cache = cache; }

  private once<T>(known: Map<number, T | undefined>, id: number, read: () => T | undefined): T | undefined {
    if (id < 0) return undefined;
    if (!known.has(id)) known.set(id, read());
    return known.get(id);
  }
  npc(id: number) { return this.once(this.npcs, id, () => { const data = this.cache.fileById(NPCS, id); return data && decodeNpcType(data); }); }
  loc(id: number) { return this.once(this.locs, id, () => { const data = this.cache.fileById(LOCS, id); return data && decodeLocType(data); }); }
  spriteSize(id: number) { return this.once(this.spriteSizes, id, () => { const data = this.cache.file(SPRITES, id, 0); return data && decodeSprite(data); }) ?? { width: 0, height: 0 }; }
  quest(id: number) { return this.once(this.quests, id, () => { const data = this.cache.file(CONFIGS, QUEST_CONFIG_GROUP, id); return data && decodeQuestType(data); }); }
  /** The animation somebody stands with most often in a set of animations. */
  stance(id: number): number {
    const data = this.cache.file(CONFIGS, STANCES, id);
    if (!data) return -1;
    const { stand, standVariants } = decodeBasType(data);
    return standVariants.length ? standVariants.reduce((most, one) => (one.weight > most.weight ? one : most)).seq : stand;
  }

  item(id: number) {
    return this.once(this.items, id, (): ItemInfo | undefined => {
      const data = this.cache.fileById(ITEMS, id);
      if (!data) return undefined;
      const type = decodeItemType(data), noted = type.certTemplate !== undefined;
      const options = (own: ItemType["options"]) => Array.from({ length: 5 }, (_, i) => own?.[i] ?? "");
      const of: ItemInfo = {
        type, name: type.name ?? "", examine: type.description ?? "", category: type.category ?? -1, cost: type.value ?? 1, members: type.members, stacks: type.stackable === 1, exchanged: !!type.exchanged,
        options: options(type.options), groundOptions: options(type.groundOptions), nameColour: type.nameColour,
        note: noted ? id : type.certLink ?? id, unnoted: noted ? type.certLink ?? id : id,
      };
      of.options[DROP - 1] ||= "Drop"; of.groundOptions[2] ||= "Take";
      // a bank note and the like only say which item they are of
      const original = [type.certLink, type.lentLink, type.bindLink, type.shardLink].find((_, i) => [type.certTemplate, type.lentTemplate, type.bindTemplate, type.shardTemplate][i] !== undefined);
      const real = original === undefined ? undefined : this.item(original);
      if (real) Object.assign(of, { name: real.name, members: real.members, cost: real.cost, category: real.category, ...(noted ? { stacks: true } : { options: real.options }) });
      return of;
    });
  }
}
