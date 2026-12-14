import { PINNED_CACHE } from "../../../cache-service/src/pin.ts";
import { SyncMirror } from "../../rs3-collision/src/syncMirror.ts";
import { decodeAchievementType } from "../../rs3-formats/src/achievementType.ts";
import { decodeSeqType } from "../../rs3-formats/src/animation.ts";
import { Index, locateFile } from "../../rs3-formats/src/archive.ts";
import { ByteReader } from "../../rs3-formats/src/bytes.ts";
import type { Params } from "../../rs3-formats/src/configParts.ts";
import { CONTAINER_CONFIG_GROUP, decodeContainerType, type ContainerType } from "../../rs3-formats/src/containerType.ts";
import { resolveItemRecords, type Rs3ItemRecord } from "../../rs3-formats/src/itemRecords.ts";
import type { Morph } from "../../rs3-formats/src/morph.ts";
import { decodeScript, opcodeTableFromEntries, type Cs2OpInfo, type Cs2Script } from "../../rs3-formats/src/cs2.ts";
import { decodeRow, type Column, type Value } from "../../rs3-formats/src/databaseRow.ts";
import { decodeItemType } from "../../rs3-formats/src/itemType.ts";
import { designChoices, type DesignChoices } from "../../rs3-formats/src/playerDesign.ts";
import { decodeModel } from "../../rs3-formats/src/model.ts";
import { decodeNpcType, npcMenuOptions } from "../../rs3-formats/src/npcType.ts";
import { decodeQuestType, QUEST_CONFIG_GROUP, type QuestType } from "../../rs3-formats/src/questType.ts";
import { decodeEnumType } from "../../rs3-formats/src/enumType.ts";
import { decodeStructType } from "../../rs3-formats/src/structType.ts";
import { decodeFilm2d, FILM_INDEX, filmLength } from "../../rs3-formats/src/film2d.ts";
import { fontWidths } from "./fontWidths.ts";

/** Bits of what an NPC's type says about moving. MEASURED around Lumbridge: 67 of 71 with the first walked and 26 of 26 without it stood still; only ducks and fishing spots have the second. */
const WANDERS = 2, IN_WATER = 4;
export interface NpcConfig { name: string; options: string[]; size: number; combatLevel: number; params: Params; /** walks at half the speed */ crawls: boolean; /** walks about by itself */ wanders: boolean; /** lives in the water */ swims: boolean; /** goes over what others walk around */ flies: boolean; /** it shows each player one of these instead */ morph?: Morph }
/** A quest: `key` is its number in the quest list, which items, recipes and the quest windows use; `id` that of its config, which other quests and NPCs use. */
export interface ListedQuest extends QuestType { id: number; key: number }
/** `start` is its value before anyone sets it; `saved` whether the game remembers it when the player leaves. */
export interface VarpConfig { start: number; saved: boolean }
/** The bits `from` up to and including `to` of a player variable. */
export interface VarbitConfig { varp: number; from: number; to: number }

/**
 * Implings, will o' the wisps, fireflies, moths and butterflies, also those that hunters catch, fly. MEASURED of five of their ids: they, and
 * what swims, are the only ones that went to blocked tiles in any recording. Their types say nothing about it; of the wisps of
 * Divination and of birds nothing is known.
 */
export const FLYERS = /impling|will o' the wisp|firefly|\bmoths?$|butterfly|^(ruby harvest|sapphire glacialis|snowy knight|black warlock)$/i;

/** What the game's cache says about NPCs, items and variables. */
interface Named { name: string; description: string; sprite: number }
export interface GameData {
  npc(id: number): NpcConfig | undefined;
  /** Whether its head in dialogues is of the older make, which moves by other animations. */
  hasOldHead(npc: number): boolean;
  item(id: number): Rs3ItemRecord | undefined;
  /** How many slots a container has and, of a shop, its normal stock. */
  container(id: number): ContainerType | undefined;
  struct(id: number): Record<number, number | string> | undefined;
  /** The list of a config enum, by number. */
  list(id: number): ReadonlyMap<number, number | string> | undefined;
  /** One number of it, or the one that stands for all that are not in it. */
  listed(id: number, key: number): number | undefined;
  /** What an animation says of itself, e.g. what flies and what lights up with it. */
  animation(id: number): Record<number, number | string> | undefined;
  /** A column of a row of the game's database. */
  column(row: number, column: number): readonly Value[];
  /** The rows of one of its tables. */
  rowsOf(table: number): readonly number[];
  /** One of the game's scripts, for rules that are nowhere else; none when the names of their commands are not there. */
  script(id: number): Cs2Script | undefined;
  /** How long a film of pictures is. */
  filmSeconds(id: number): number | undefined;
  /** The varbit that holds a setting of the settings window, by the setting's config struct; not for all of them. */
  settingVarbit(struct: number): number | undefined;
  /** The quests of the quest list. */
  readonly quests: readonly ListedQuest[];
  /** An achievement; `step` is how the adventure guide calls and pictures it, for those that are in that, by themselves or by their quest. */
  achievement(id: number): (Named & { step?: Named }) | undefined;
  varp(id: number): VarpConfig;
  varbit(id: number): VarbitConfig | undefined;
  /** Whether the server keeps a client variable between visits. */
  keepsClient(id: number): boolean;
  /** Width of a character of the dialogue font at size 1. */
  charWidth(char: string): number;
  /** What there is to choose when making a character. */
  design: DesignChoices;
}

/** For a world without the cache: nothing has a config. Each varbit is a variable of its own, as fights set some for everybody. */
export const NO_DATA: GameData = {
  npc: () => undefined, hasOldHead: () => false, item: () => undefined, container: () => undefined, struct: () => undefined, list: () => undefined, listed: () => undefined, animation: () => undefined, column: () => [], rowsOf: () => [], script: () => undefined, filmSeconds: () => undefined, settingVarbit: () => undefined, quests: [], achievement: () => undefined, varbit: (id) => ({ varp: id, from: 0, to: 31 }),
  varp: () => ({ start: 0, saved: true }), keepsClient: () => true, charWidth: () => 0,
  design: { kits: () => [], colours: () => [] },
};

/** Groups of the config index, and the font (index 59) that dialogues use. */
const VARPS = 60, CLIENT_VARIABLES = 62, VARBITS = 69, FONTS = 59, DIALOGUE_FONT = 2;
/** Config enum of the quest list: the config of each quest by its place. Many configs not in it are old ones of the same name. */
const QUEST_LIST = 2252;
const ACHIEVEMENTS = 57;
/** The steps of the adventure guide: a table of the database, and its columns. A step that is a quest mostly has no texts of its own. */
const GUIDE = { table: 394, title: 1, text: 2, sprite: 5, achievement: 9, quest: 10 };
const PLAYER_VARIABLE = 0, DATABASE_ROWS = 41;
/** The game's script that tells the settings window how a setting is set: a switch on the setting's struct. */
const SCRIPTS = 12, SETTING_STATE = 2526;

/** What is read of the cache below without waiting, so it has to be here before a world starts; but for the models of heads. */
export const NEEDED: { indexes: number[]; groups: [index: number, group: number][] } = { indexes: [Index.Configs, Index.Enums, Index.Npcs, Index.Objs, Index.Sequences, Index.Structs, ACHIEVEMENTS, FONTS], groups: [[SCRIPTS, SETTING_STATE]] };

/**
 * Reads the cache when something is first asked for, then keeps it. `opcodes` are the names of the scripts' commands
 * (docs/formats/cs2.md); without them nothing is known about the settings window. `fetchModel` is told of the head of an
 * NPC that is not here yet, as on a computer without RuneScape.
 */
export function gameData(cacheDir: string, opcodes: readonly ({ op: number } & Cs2OpInfo)[] = [], fetchModel: (id: number) => void = () => {}): GameData {
  const cache = new SyncMirror(cacheDir), { build } = PINNED_CACHE;
  /** One config of an index that keeps `1 << bits` of them per group. */
  const file = (index: number, bits: number, id: number) => cache.groupFiles(index, id >> bits)?.get(id & ((1 << bits) - 1));
  const npcGroup = remember((group) => cache.groupFiles(Index.Npcs, group)); // unpacked once for all the NPCs in it
  const npcFile = (id: number) => npcGroup(id >> 7)?.get(id & 127);
  const itemType = remember((id) => { const data = file(Index.Objs, 8, id); return data && decodeItemType(data, build.major); });
  const rows = once(() => cache.groupFiles(Index.Configs, DATABASE_ROWS));
  const row = remember((id) => { const data = rows()?.get(id); return data && decodeRow(data); });
  const guide = once(() => {
    const found = { achievement: new Map<Value, ReadonlyMap<number, Column>>(), quest: new Map<Value, ReadonlyMap<number, Column>>() };
    for (const data of rows()?.values() ?? []) {
      const { table, columns } = decodeRow(data); // not by `row`, which would keep them all
      if (table === GUIDE.table) for (const by of ["achievement", "quest"] as const) for (const of of columns.get(GUIDE[by])?.values ?? []) found[by].set(of, columns);
    }
    return found;
  });
  const commands = once(() => opcodeTableFromEntries(opcodes));
  const settings = once(() => opcodes.length ? settingVarbits(cache.groupFiles(SCRIPTS, SETTING_STATE)!.get(0)!, opcodes) : new Map<number, number>());
  const list = remember((id) => { const data = file(Index.Enums, 8, id); return data && decodeEnumType(data); });
  const quests = once(() => { const all = cache.groupFiles(Index.Configs, QUEST_CONFIG_GROUP)!; return [...list(QUEST_LIST)!.values].map(([key, id]) => ({ key, id: Number(id), ...decodeQuestType(all.get(Number(id))!) })); });
  const containers = once(() => cache.groupFiles(Index.Configs, CONTAINER_CONFIG_GROUP));
  const varps = once(() => cache.groupFiles(Index.Configs, VARPS));
  const clientVariables = once(() => cache.groupFiles(Index.Configs, CLIENT_VARIABLES));
  const varbits = once(() => cache.groupFiles(Index.Configs, VARBITS));
  const oldHeads = new Map<number, boolean>();
  const widths = once(() => fontWidths([...cache.groupFiles(FONTS, DIALOGUE_FONT)!.values()][0]));
  return {
    npc: remember((id) => {
      const data = npcFile(id);
      if (!data) return undefined;
      const type = decodeNpcType(data, build.major);
      const child = type.morph && [...type.morph.ids, type.morph.otherwise].find((id) => id >= 0), shown = child === undefined ? undefined : npcFile(child);
      return {
        name: type.name ?? "", options: npcMenuOptions(type).map((o) => o ?? ""), size: type.size ?? 1,
        combatLevel: type.combat ?? 0, params: type.params, morph: type.morph, crawls: !!type.crawls, wanders: ((type.movement ?? WANDERS) & WANDERS) !== 0, swims: ((type.movement ?? 0) & IN_WATER) !== 0, flies: FLYERS.test(type.name ?? (shown && decodeNpcType(shown, build.major).name) ?? ""),
      };
    }),
    // MEASURED: 25277 to 25279, whose recorded dialogues have the old animations, are without weights, and those with the new ones have them
    hasOldHead(id) {
      const known = oldHeads.get(id);
      if (known !== undefined) return known;
      const data = npcFile(id), heads = (data && decodeNpcType(data, build.major).headModels) ?? [], models = heads.map((head) => cache.groupFiles(Index.Models, head));
      heads.forEach((head, i) => { if (models[i] === undefined) fetchModel(head); });
      const isOld = heads.length > 0 && !models.some((files) => { const model = files?.get(0); return model && decodeModel(model, build.major).meshes.some((mesh) => mesh.skinWeights); });
      if (isOld && models.includes(undefined)) return false; // for this page taken for a new one, as most are
      oldHeads.set(id, isOld);
      return isOld;
    },
    item: remember((id) => {
      const type = itemType(id), types = new Map(type && [[id, type]]);
      // notes and lent items take their name and more from the item they stand for
      for (const link of [type?.certLink, type?.lentLink, type?.bindLink, type?.shardLink]) {
        const linked = link !== undefined && itemType(link);
        if (linked) types.set(link, linked);
      }
      return resolveItemRecords(types).get(id);
    }),
    container: remember((id) => { const data = containers()?.get(id); return data && decodeContainerType(data); }),
    struct: remember((id) => { const data = file(Index.Structs, 5, id); return data && decodeStructType(data); }),
    list: (id) => list(id)?.values,
    listed: (id, key) => { const all = list(id), value = all?.values.get(key) ?? all?.defaultInt; return typeof value === "number" ? value : undefined; },
    animation: remember((id) => { const data = file(Index.Sequences, 7, id); return data && (decodeSeqType(data).other[249] as Record<number, number | string> | undefined); }),
    column: (id, column) => row(id)?.columns.get(column)?.values ?? [],
    rowsOf: remember((table) => [...rows() ?? []].filter(([, data]) => decodeRow(data).table === table).map(([id]) => id)), // not by `row`, which would keep them all
    script: remember((id) => { const data = opcodes.length ? cache.groupFiles(SCRIPTS, id)?.get(0) : undefined; return data && decodeScript(data, commands()); }),
    filmSeconds: remember((id) => { const data = cache.groupFiles(FILM_INDEX, id)?.values().next().value; return data && filmLength(decodeFilm2d(data)); }),
    settingVarbit: (struct) => settings().get(struct),
    get quests() { return quests(); },
    achievement: remember((id) => {
      const data = file(ACHIEVEMENTS, 7, id), type = data && decodeAchievementType(data);
      if (!type) return undefined;
      const named = { name: type.name, description: type.descriptions.get(0) ?? "", sprite: type.sprite };
      const step = guide().achievement.get(id) ?? guide().quest.get(type.requires.quests[0]?.ids[0] ?? -1), first = (column: number) => step?.get(column)?.values?.[0];
      return { ...named, step: step && { name: String(first(GUIDE.title) || named.name), description: String(first(GUIDE.text) || named.description), sprite: Number(first(GUIDE.sprite) ?? named.sprite) } };
    }),
    varp: remember((id) => readVarp(varps()?.get(id))),
    varbit: remember((id) => readVarbit(varbits()?.get(id))),
    keepsClient: (id) => isKept(clientVariables()?.get(id)),
    charWidth: (char) => widths()(char),
    design: designChoices((index, id) => { const at = locateFile(index, id); return cache.groupFiles(at.major, at.group)?.get(at.file); }),
  };
}

/** The settings whose state is just a varbit; what decides the others is more than one variable. */
function settingVarbits(script: Uint8Array, opcodes: readonly ({ op: number } & Cs2OpInfo)[]) {
  const { instructions, switches } = decodeScript(script, opcodeTableFromEntries(opcodes)), found = new Map<number, number>();
  const start = instructions.findIndex((i) => i.name === "switch") + 1;
  for (const { value, offset } of switches[0]) {
    const { name, operand } = instructions[start + offset], next = instructions[start + offset + 1];
    if (name === "push_varbit" && operand.kind === "varbit" && next.name === "return") found.set(value, operand.id);
  }
  return found;
}

/** Variables that refer to something (an item, a component...) start as -1, "none"; numbers and switches as 0. */
function readVarp(data: Uint8Array | undefined): VarpConfig {
  const INT = 0, BOOLEAN = 1;
  const varp = { start: 0, saved: false };
  if (!data) return varp;
  const r = new ByteReader(data);
  for (let field; (field = r.u8()) !== 0;) {
    if (field === 3) { const type = r.u8(); varp.start = type === INT || type === BOOLEAN ? 0 : -1; }
    else if (field === 4) varp.saved = r.u8() === 1;
    else if (field === 110) r.u16();
    else if (field !== 8 && field !== 9) throw new Error(`player variable: unknown field ${field}`);
  }
  return varp;
}

/** A client variable has its type first (field 3), then who remembers it: 1 the client, 2 the server. */
const isKept = (data: Uint8Array | undefined) => data?.[0] === 3 && data[2] === 4 && data[3] === 2;

function readVarbit(data: Uint8Array | undefined): VarbitConfig | undefined {
  if (!data) return undefined;
  const r = new ByteReader(data);
  let varbit: VarbitConfig | undefined, varp = 0;
  for (let field; (field = r.u8()) !== 0;) {
    if (field === 1) { if (r.u8() !== PLAYER_VARIABLE) return undefined; varp = r.u16(); }
    else if (field === 2) varbit = { varp, from: r.u8(), to: r.u8() };
    else if (field !== 16) throw new Error(`varbit: unknown field ${field}`);
  }
  return varbit && { ...varbit, varp };
}

function once<T>(read: () => T): () => T {
  let value: { is: T } | undefined;
  return () => (value ??= { is: read() }).is;
}

function remember<T>(read: (id: number) => T): (id: number) => T {
  const known = new Map<number, T>();
  return (id) => {
    if (!known.has(id)) known.set(id, read(id));
    return known.get(id)!;
  };
}
