/** What the tools for work on the interface (docs/UI-GUIDE.md) read of the pinned cache: files, scripts, definitions and the game's own names. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { decompressContainer } from "../../cache-service/src/container.ts";
import { PINNED_CACHE } from "../../cache-service/src/pin.ts";
import { NeedsFilesError } from "../../cache-service/src/snapshot.ts";
import { GroupStore } from "../../cache-service/src/store.ts";
import { locateFile, splitArchive } from "../../packages/rs3-formats/src/archive.ts";
import { ByteReader } from "../../packages/rs3-formats/src/bytes.ts";
import { decodeScript, opcodeTableFromEntries, type Cs2Script } from "../../packages/rs3-formats/src/cs2.ts";
import { decodeRow } from "../../packages/rs3-formats/src/databaseRow.ts";
import { decodeEnumType } from "../../packages/rs3-formats/src/enumType.ts";
import { decodeInterfaceComponent, INTERFACE_INDEX, type InterfaceComponent } from "../../packages/rs3-formats/src/interfaceComponent.ts";
import { decodeStructType } from "../../packages/rs3-formats/src/structType.ts";

export const root = path.resolve(import.meta.dirname, "../..");
const OPCODES = path.join(root, "data/rs3/cs2-opcodes-952.json");
export const cacheDir = process.env.RS3_CACHE_DIR ?? path.join(root, ".local/cache");
export const opcodeEntries = JSON.parse(fs.readFileSync(OPCODES, "utf8")).opcodes;
export const opcodes = opcodeTableFromEntries(opcodeEntries);
export const store = new GroupStore(cacheDir);
// without the game's files every tool ends in the same sentence, not in a stack
if (!process.env.NODE_TEST_CONTEXT) process.on("uncaughtException", (e) => { console.error(e instanceof NeedsFilesError ? e.message : e); process.exit(1); });

const MANY = 50, TELL_EVERY = 5000;
/** Has all of these indexes here before they are read: after a first start of the game most maps are not. Says so, as it can take minutes, beside what a tool prints. */
export async function fetchAll(indexes: readonly number[], what: string) {
  let missing = 0;
  for (const index of indexes) for (const group of await groupIds(index)) if (!store.has(index, group)) missing++;
  if (!missing) return;
  const before = store.stats.remoteFetches, tell = () => console.error(`[cache] ${store.stats.remoteFetches - before} of them downloaded`);
  if (missing >= MANY) console.error(`[cache] ${missing} files with ${what} are not here yet. They are taken from RuneScape now, or what is not there from OpenRS2, once. If it is stopped, the next time goes on from there.`);
  const telling = setInterval(tell, TELL_EVERY);
  try {
    const [failed] = await store.mirror(indexes);
    if (failed) throw new Error(`the cache is not all here: ${failed}. Try again later: it goes on from there.`);
  } finally { clearInterval(telling); }
}
const groupIds = async (index: number) => [...(await store.refTable(index)).groups.keys()];
/** The cache as the interface's engine reads it. */
export const source = {
  cacheId: PINNED_CACHE.id as number,
  hasGroup: async (index: number, group: number) => (await store.refTable(index)).groups.has(group),
  async groupFiles(index: number, group: number) {
    const entry = (await store.refTable(index)).groups.get(group), data = entry && await store.getGroup(index, group);
    if (!entry || !data) throw new Error(`the cache has no ${index}.${group}`);
    return splitArchive(decompressContainer(data), entry.childIds);
  },
};
async function file(index: number, id: number) {
  const at = locateFile(index, id), found = (await source.groupFiles(at.major, at.group)).get(at.file);
  if (!found) throw new Error(`the cache has no ${index}.${id}`);
  return found;
}

const CONFIG = 2, SCRIPTS = 12, ENUMS = 17, STRUCTS = 22, ROWS = 41, VARBITS = 69;
export const enumOf = async (id: number) => decodeEnumType(await file(ENUMS, id));
export const structOf = async (id: number) => decodeStructType(await file(STRUCTS, id));
export async function rowOf(id: number) {
  const data = (await source.groupFiles(CONFIG, ROWS)).get(id);
  if (!data) throw new Error(`the cache has no database row ${id}`);
  return decodeRow(data);
}
export async function rowsOf(table: number) { return [...await source.groupFiles(CONFIG, ROWS)].filter(([, data]) => decodeRow(data).table === table).map(([id]) => id); }
export async function componentsOf(group: number): Promise<Map<number, InterfaceComponent>> {
  return new Map([...await source.groupFiles(INTERFACE_INDEX, group)].map(([id, data]) => [id, decodeInterfaceComponent(data)]));
}
/** Indices of configs that have their own, with the number of files in a group. */
export const LOCS = { index: 16, files: 256 }, NPCS = { index: 18, files: 128 };
export async function configsOf<T>({ index, files }: typeof LOCS, decode: (data: Uint8Array, build: number) => T): Promise<Map<number, T>> {
  await fetchAll([index], "definitions");
  const groups = await Promise.all((await groupIds(index)).map(async (group) => [...await source.groupFiles(index, group)].map(([file, data]): [number, T] => [group * files + file, decode(data, PINNED_CACHE.build.major)])));
  return new Map(groups.flat());
}
export const interfaces = () => groupIds(INTERFACE_INDEX);

const read = new Map<number, Cs2Script | null>();
/** A script, null when the cache has none with this number. */
export async function scriptOf(id: number): Promise<Cs2Script | null> {
  if (!read.has(id)) read.set(id, await source.hasGroup(SCRIPTS, id) ? decodeScript([...(await source.groupFiles(SCRIPTS, id)).values()][0], opcodes) : null);
  return read.get(id)!;
}
export async function* allScripts(): AsyncGenerator<[number, Cs2Script]> { for (const id of await groupIds(SCRIPTS)) yield [id, (await scriptOf(id))!]; }

export interface Varbit { domain: number; parent: number; from: number; to: number }
export async function varbits(): Promise<Map<number, Varbit>> {
  return new Map([...await source.groupFiles(CONFIG, VARBITS)].map(([id, data]) => {
    const r = new ByteReader(data), bits = { domain: 0, parent: 0, from: 0, to: 0 };
    for (let op; (op = r.u8()) !== 0;) if (op === 1) { bits.domain = r.u8(); bits.parent = r.u16(); } else if (op === 2) { bits.from = r.u8(); bits.to = r.u8(); }
    return [id, bits];
  }));
}

/**
 * The game's own names, from index 67 of the cache: a file for each kind of thing. A file is its version (1: names by
 * position, 2: each with its number), how many there are, where each name starts (-1: no name), then the names.
 */
const NAMES = 67;
const KINDS = { component: 0, identkit: 5, category: 9, row: 14, table: 15, enum: 16, interface: 24, container: 25, loc: 28, npc: 35, item: 36, param: 37, quest: 41, animation: 44, sprite: 49, struct: 50, varc: 57, varp: 61, achievement: 89, font: 90, stylesheet: 92 } as const;
export type Kind = keyof typeof KINDS | "varbit" | "script";
export const kinds: Kind[] = [...Object.keys(KINDS) as (keyof typeof KINDS)[], "varbit", "script"];

const named = new Map<Kind, Map<number, string>>();
/** Names by number; a component's number is `group << 16 | component`. */
export async function namesOf(kind: Kind): Promise<Map<number, string>> {
  const known = named.get(kind);
  if (known) return known;
  let names = kind === "script" ? scriptNames() : await readNames(KINDS[kind === "varbit" ? "varp" : kind]);
  if (kind === "varp" || kind === "varbit") {
    // varbits come after the player variables in the same file, and their names start with "_"
    const first = [...names].find(([, name]) => name.startsWith("_"))![0];
    names = kind === "varp" ? new Map([...names].filter(([id]) => id < first)) : new Map([...names].filter(([id]) => id >= first).map(([id, name]) => [id - first, name.slice(1)]));
  }
  named.set(kind, names);
  return names;
}
async function readNames(of: number) {
  const data = [...(await source.groupFiles(NAMES, of)).values()][0], r = new ByteReader(data), numbered = r.u32() === 2, count = r.u32();
  const starts = Array.from({ length: count }, (_, i): [number, number] => [numbered ? r.i32() : i, r.i32()]), text = r.pos;
  return new Map(starts.filter(([, at]) => at >= 0).map(([id, at]) => [id, new ByteReader(data, text + at).cstring().toLowerCase()]));
}

export interface Signature { name: string; arguments: { type: string; name: string }[]; returnTypes: string[] }
let signatures: Record<number, Signature> | undefined;
/** Names and arguments of scripts are not in the cache; RSProx keeps a list of them for this user (docs/formats/cs2.md §7). */
export function signatureOf(id: number): Signature | undefined {
  if (!signatures) {
    const dir = path.join(os.homedir(), ".rsprox/caches/clientscripts/rs3"), [first] = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
    signatures = first ? JSON.parse(fs.readFileSync(path.join(dir, first, "index.json"), "utf8")).scripts : {};
  }
  return signatures![id];
}
const scriptNames = () => { signatureOf(0); return new Map(Object.entries(signatures!).map(([id, { name }]) => [Number(id), name])); };

/** "517:93" as a number, also a plain number or a name of that kind. */
export async function numberOf(kind: Kind, text: string): Promise<number> {
  const place = /^(\d+):(\d+)$/.exec(text);
  if (place) return Number(place[1]) * 65536 + Number(place[2]);
  if (/^-?\d+$/.test(text)) return Number(text);
  const found = [...await namesOf(kind)].find(([, name]) => name === text.toLowerCase());
  if (!found) throw new Error(`no ${kind} is called ${text}; try: find ${text}`);
  return found[0];
}
export const place = (uid: number) => `${uid >>> 16}:${uid & 0xffff}`;
