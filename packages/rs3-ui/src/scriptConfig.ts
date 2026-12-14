import { decodeEnumType } from "../../rs3-formats/src/enumType.ts";
import { decodeFontMetrics } from "../../rs3-formats/src/fontMetrics.ts";
import { decodeItemType, itemShownFor, type ItemView } from "../../rs3-formats/src/itemType.ts";
import { decodeSpriteFrames, type SpriteImage } from "../../rs3-formats/src/sprite.ts";
import { decodeStructType } from "../../rs3-formats/src/structType.ts";
import { lineWidth, plainWidthIn } from "../../rs3-formats/src/text.ts";
import { Cs2VmError } from "./cs2vm.ts";
import { decodeParamType, PARAM_CONFIG_GROUP } from "./paramType.ts";
import type { ScriptComponents } from "./scriptComponents.ts";

/** What scripts read from the cache. They run in one go, so it has to be there at once (LoadedCache brings it in). */
export interface SyncCache {
  cacheId: number;
  file(major: number, group: number, file: number): Uint8Array | undefined;
  fileById(major: number, id: number): Uint8Array | undefined;
  groupFiles(major: number, group: number): Map<number, Uint8Array>;
}

/** What scripts read from an enum they have no id for: nothing. */
const NO_ENUM: ReturnType<typeof decodeEnumType> = { values: new Map(), flags: [] };
const STRING_TYPES = new Set([36, 115]); // 952 string type id (36) and the 's' char (115)
export const isTextType = (type: number | undefined) => type !== undefined && STRING_TYPES.has(type);

/** Width of text in a vector font: the browser measures it, elsewhere it is a rough guess. */
let vectorWidth = (text: string, _sourceId: number, size: number) => text.length * size * 0.55;
/** How far a vector font reaches above and below its baseline; a guess like the width. */
let vectorHeight = (_sourceId: number, size: number) => ({ ascent: size, descent: size * 0.3 });
export function measureVectorTextWith(measure: typeof vectorWidth, height = vectorHeight) { vectorWidth = measure; vectorHeight = height; }
/** "name_icons" in the cache: what <img=n> in a text shows. */
export const TEXT_ICONS = 1455;

/** Enums, structs, params, fonts and the like, each decoded once. */
export function scriptConfig(cache: SyncCache, components: ScriptComponents) {
  const once = <T>(what: string, read: (id: number) => Uint8Array | undefined, decode: (data: Uint8Array) => T) => {
    const known = new Map<number, T>();
    return (id: number): T => {
      let value = known.get(id);
      if (value === undefined) {
        const data = read(id);
        if (!data) throw new Cs2VmError(`missing ${what} ${id}`);
        known.set(id, value = decode(data));
      }
      return value;
    };
  };
  const enumOf = once("enum", (id) => cache.fileById(17, id), decodeEnumType), getEnum = (id: number) => (id < 0 ? NO_ENUM : enumOf(id));
  const getStruct = once("struct", (id) => cache.fileById(22, id), decodeStructType);
  const getParam = once("param", (id) => cache.groupFiles(2, PARAM_CONFIG_GROUP).get(id), decodeParamType);
  const font = once("font", (id) => cache.file(58, id, 0), decodeFontMetrics);
  const item = once("item", (id) => cache.fileById(19, id), decodeItemType);
  let icons: SpriteImage[] | undefined;
  const iconWidth = (icon: number) => {
    const data = icons ? null : cache.file(8, TEXT_ICONS, 0);
    if (data) icons = decodeSpriteFrames(data);
    return icons?.[icon]?.width ?? 0;
  };
  const keysOf = (id: number, value: number) => [...getEnum(id).values].filter(([, v]) => v === value).map(([key]) => key);
  return {
    lookupEnum(id: number, key: number, text: boolean): number | string {
      const { values, defaultString = "", defaultInt = 0 } = getEnum(id);
      return values.get(key) ?? (text ? defaultString : defaultInt);
    },
    enumEntries: (id: number) => [...getEnum(id).values],
    enumCount: (id: number) => getEnum(id).values.size,
    enumReverseIndex: (id: number, value: number, index: number) => keysOf(id, value)[index] ?? -1,
    enumReverseCount: (id: number, value: number) => keysOf(id, value).length,
    /** Of no struct (-1) every param is its default. */
    structParam(id: number, key: number): number | string { return (id < 0 ? undefined : getStruct(id)[key]) ?? this.paramDefault(key); },
    componentParam(uid: number, key: number): number | string { return components.paramOf(uid, key) ?? this.paramDefault(key); },
    /** What a param is for something that does not set it. */
    paramDefault(key: number): number | string {
      const { type, defaultString = "", defaultInt = 0 } = getParam(key);
      return isTextType(type) ? defaultString : defaultInt;
    },
    /** How an item, or the pile that this many of it look like, is seen in a picture. */
    itemView: (id: number, amount: number): ItemView => item(itemShownFor(item(id), id, amount)).view,
    /** Slots of an inventory: config index 2 group 5, field 2. */
    inventorySize(id: number): number {
      const data = cache.file(2, 5, id);
      return data && data[0] === 2 ? (data[1] << 8) | data[2] : 0;
    },
    /** How far a font reaches above and below its baseline, in whole pixels. */
    fontHeight(fontId: number): { ascent: number; descent: number } {
      const m = font(fontId), scale = m.kind === "bitmap" ? m.scale || 1 : 1;
      const { ascent, descent } = m.kind === "bitmap" ? { ascent: m.maxAscent / scale, descent: m.maxDescent / scale } : vectorHeight(m.sourceId, m.size);
      return { ascent: Math.round(ascent), descent: Math.round(descent) };
    },
    /** As wide as hud/fonts.ts draws it, in whole pixels. */
    stringWidth(text: string, fontId: number): number {
      if (fontId < 0) return 0; // text of a component that is not there
      const m = font(fontId);
      return m.kind === "bitmap" ? Math.round(lineWidth(text, plainWidthIn(m), iconWidth)) : Math.ceil(lineWidth(text, (plain) => vectorWidth(plain, m.sourceId, m.size), iconWidth));
    },
  };
}
