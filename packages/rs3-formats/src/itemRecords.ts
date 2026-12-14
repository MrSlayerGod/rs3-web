import { menuOptions, type Params } from "./configParts.ts";
import type { ItemType } from "./itemType.ts";

/**
 * Resolved RS3 item records (ADR-0005), shared by the server module and the client worker so both sides
 * see the same item table. Template items are resolved as in docs/formats/items.md §5.2. The shape follows what TSPS's server
 * ObjType offers its callers (ItemDefinition, option lookups); the host copies these fields onto ObjTypes.
 */
export interface Rs3ItemRecord {
  id: number; name: string; examine: string;
  inventoryActions: (string | null)[]; groundActions: (string | null)[];
  stackability: 0 | 1 | 2;           // TSPS ObjStackability: SOMETIMES, ALWAYS, NEVER
  price: number; isMembers: boolean; isTradable: boolean;
  /** can't be given to another player; `isTradable` is about the Grand Exchange, which has no coins either */ untradeable: boolean;
  wearPos: number; wearPos2: number; wearPos3: number;
  note: number; noteTemplate: number; category: number;
  params: Params;
}

/** The config field of what only its owner can have; a note has that of what it stands for. [C] */
const UNTRADEABLE = 15;

function record(id: number, t: ItemType, link?: ItemType, kind?: "cert" | "lent" | "bind" | "shard"): Rs3ItemRecord {
  const src = kind === "lent" || kind === "bind" ? link! : t; // lent/bind wear exactly like their link
  const name = kind ? (kind === "shard" ? link?.shardName ?? link?.name : link?.name) ?? "null" : t.name ?? "null";
  const inv = menuOptions(src.options);
  if (!inv[4] && kind !== "cert") inv[4] = "Drop"; // the cache default (TSPS ObjType has the same)
  const ground = menuOptions(src.groundOptions);
  if (!ground[2]) ground[2] = "Take";
  return {
    id, name, examine: src.description ?? "",
    inventoryActions: kind === "cert" ? [null, null, null, null, "Drop"] : inv, groundActions: ground,
    stackability: kind === "cert" || kind === "shard" ? 1 : src.stackable === 1 ? 1 : src.stackable === 2 ? 2 : 0,
    price: kind === "lent" ? 0 : src.value ?? 1, isMembers: (link ?? t).members, isTradable: !!src.exchanged,
    untradeable: kind === "lent" || kind === "bind" || !!(link ?? t).other[UNTRADEABLE],
    wearPos: kind === "cert" || kind === "shard" ? -1 : src.wearpos ?? -1,
    wearPos2: kind === "cert" || kind === "shard" ? -1 : src.wearpos2 ?? -1,
    wearPos3: kind === "cert" || kind === "shard" ? -1 : src.wearpos3 ?? -1,
    note: t.certLink ?? -1, noteTemplate: t.certTemplate ?? -1,
    category: src.category ?? -1,
    params: { ...src.params },
  };
}

/** Resolve all decoded item configs (id -> ItemType) into records; derived items whose link is missing are dropped. */
export function resolveItemRecords(types: Map<number, ItemType>): Map<number, Rs3ItemRecord> {
  const out = new Map<number, Rs3ItemRecord>();
  for (const [id, t] of types) {
    const kind = t.certTemplate !== undefined ? "cert" : t.lentTemplate !== undefined ? "lent" : t.bindTemplate !== undefined ? "bind" : t.shardTemplate !== undefined ? "shard" : undefined;
    const linkId = kind === "cert" ? t.certLink : kind === "lent" ? t.lentLink : kind === "bind" ? t.bindLink : kind === "shard" ? t.shardLink : undefined;
    const link = linkId !== undefined ? types.get(linkId) : undefined;
    if (kind && !link) continue;
    out.set(id, record(id, t, link, kind));
  }
  return out;
}

/** Category of RS3's legacy convertible items (pre-rework metal armour and weapons; inventory op "Convert"). [C] */
export const LEGACY_ITEM_CATEGORY = 4451;

/**
 * Legacy item id -> the current RS3 item it converts to (items.md §9). The cache links them through the legacy item's
 * old note: id + 1 is a note whose note link now points at the current item (1127 -> 1128 -> 45543) [C]. Without a
 * note (claws), the one wearable, tradeable, priced item of the same name is used [I]. Items with no successor
 * (square shields) are left out.
 */
export function legacyItemMap(records: Map<number, Rs3ItemRecord>): Map<number, number> {
  const out = new Map<number, number>();
  const byName = new Map<string, Rs3ItemRecord[]>();
  for (const r of records.values()) if (r.noteTemplate === -1) (byName.get(r.name) ?? byName.set(r.name, []).get(r.name)!).push(r);
  for (const l of records.values()) {
    if (l.category !== LEGACY_ITEM_CATEGORY || l.noteTemplate !== -1) continue;
    const n = records.get(l.id + 1);
    let target = n && n.noteTemplate !== -1 && n.name === l.name && records.has(n.note) ? n.note : -1;
    if (target < 0) {
      const c = (byName.get(l.name) ?? []).filter((r) => r.id !== l.id && r.wearPos >= 0 && r.isTradable && r.price > 1);
      if (c.length === 1) target = c[0].id;
    }
    if (target >= 0) out.set(l.id, target);
  }
  return out;
}
