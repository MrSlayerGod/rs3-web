import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { setImmediate } from "node:timers/promises";
import { checkContainer } from "./integrity.ts";
import { GroupPacks, PackWriter } from "./packs.ts";
import { MOST_SINGLE_GROUPS, OPENRS2_ENDPOINT, PINNED_CACHE, UNUSED_INDEXES, WHOLE_CACHE } from "./pin.ts";
import { createDownloadedSnapshot } from "./snapshot.ts";
import { CacheNotFoundError, GroupStore, IntegrityError, USER_AGENT } from "./store.ts";
import { CutOffError, NotATarError, readTar } from "./tar.ts";

/** For the rest of what playing writes, so that the disk does not run full at the very end. */
const SPARE_BYTES = 1e9;
/** An entry in a pack's index and the end of a block on the disk. */
const PER_GROUP = 16;
const TABLES = 255;
const KEPT: readonly number[] = PINNED_CACHE.tables.filter((index) => !UNUSED_INDEXES.includes(index));

export interface Options {
  /** the folder of the cache, as GroupStore has it */
  root: string;
  /** a tarball that is already on this computer, instead of the one of the archive */
  file?: string;
  say?: (line: string) => void;
  /** told of every group, for a line that shows how far it is */
  progress?: (bytes: number, seconds: number) => void;
  signal?: AbortSignal;
  free?: (dir: string) => number;
  /** the archives to keep; a test takes a few small ones */
  keep?: readonly number[];
}

/**
 * Fetches the whole cache in one go, as the people of OpenRS2 asked, and puts what this project can use into the packs
 * (packs.ts) while it comes in: the tarball itself is never on the disk. Each group is checked as GroupStore does. The
 * archive can't continue a download that broke off, but what came stays, and the next time adds only what is missing.
 * Gives whether everything is here at the end.
 */
export async function fetchWholeCache(options: Options): Promise<boolean> {
  const { file, say = console.log, signal } = options;
  try { return await fetchAll({ ...options, say }); }
  catch (e) {
    const why = signal?.aborted ? "Stopped. What came is kept." : reason(e, file);
    if (!why) throw e;
    say(why);
    return false;
  }
}

async function fetchAll({ root, file, say, progress = () => {}, signal, free = freeBytes, keep = KEPT }: Options & { say: (line: string) => void }): Promise<boolean> {
  const dir = path.join(root, String(PINNED_CACHE.id));
  const here = fs.existsSync(path.join(dir, `${TABLES}/${TABLES}.dat`)) || PINNED_CACHE.tables.some((index) => fs.existsSync(path.join(dir, `packs/${index}.index`)));
  if (here && !await tablesAreRight(root)) await tablesAnew(root, file, say, signal);
  const store = new GroupStore(root, { install: null, offline: true });
  let missing = here ? await lacking(store, dir, keep, say, signal) : undefined;
  const count = missing ? missing.size : WHOLE_CACHE.keptGroups, bytes = missing ? await packedSize(store, missing) : WHOLE_CACHE.keptBytes;
  if (missing && !count) { new PackWriter(dir).close(true); say("Everything is here already, and all of it is right."); return true; }
  if (missing && count <= MOST_SINGLE_GROUPS && !file) return gaps(root, dir, missing, say, signal);

  const need = bytes + count * PER_GROUP + SPARE_BYTES, room = free(root);
  say(file ? `Reading ${file}.` : `This downloads the whole cache from the OpenRS2 archive: ${gb(WHOLE_CACHE.bytes)} GB, in one go.
  Time:  about 35 minutes at 100 Mbit/s, 70 minutes at 50, 2 hours and 20 minutes at 25. The archive itself gave some 40 Mbit/s when we tried: 80 minutes.
  It can't be resumed: if the connection breaks, what came stays here, but the next time all of it has to come again. Ctrl+C stops it.`);
  say(`  Disk:  ${count.toLocaleString("en")} files to add, ${gb(bytes)} GB. Needed with some to spare: ${gb(need)} GB. Free: ${gb(room)} GB.`);
  if (room < need) { say(`There is not enough room in ${root}. Nothing was ${file ? "read" : "downloaded"}. Make room, or name a folder on another disk with RS3_CACHE_DIR, here and for npm start.`); return false; }

  const writer = new PackWriter(dir), tables = new Map<number, Buffer>(), skipped = new Map<number, number>();
  const done = new AbortController(), ends = AbortSignal.any([done.signal, ...signal ? [signal] : []]);
  let wanted = count, wrong = 0, unknown = 0, why = "", seen = 0, full = false;
  const begun = performance.now();
  try {
    for await (const entry of readTar(await open(file, ends))) {
      signal?.throwIfAborted();
      const [, major, minor] = /(?:^|\/)(\d+)\/(\d+)\.dat$/.exec(entry.name)?.map(Number) ?? [];
      progress(seen += entry.size, (performance.now() - begun) / 1000);
      if (major === undefined) continue;
      if (major === TABLES) { if (!missing && (PINNED_CACHE.tables as readonly number[]).includes(minor)) tables.set(minor, Buffer.from(await entry.data())); continue; }
      if (!missing) { missing = await fromTables(root, store, tables, keep); wanted = missing.size; }
      if (!keep.includes(major)) { skipped.set(major, (skipped.get(major) ?? 0) + 1); continue; }
      const key = `${major}/${minor}`;
      if (!missing.has(key)) { if (!(await store.refTable(major)).groups.has(minor)) unknown++; continue; }
      const data = await entry.data();
      if (!checkContainer(data, (await store.refTable(major)).groups.get(minor)!)) { wrong++; continue; }
      writer.add(major, minor, data);
      missing.delete(key);
    }
    if (!missing) throw new NotATarError("there are no groups of a cache in it");
  } catch (e) {
    full = isFull(e);
    why = signal?.aborted ? "Stopped." : reason(e, file) ?? "";
    if (!why) { finish(writer, false); throw e; }
  } finally { done.abort(); }
  let few = !full && missing !== undefined && missing.size <= MOST_SINGLE_GROUPS;
  if (!finish(writer, few)) { full = true; few = false; why = FULL; } // the last of it is written only here
  for (const key of writer.lost) missing?.add(key);
  const added = missing ? wanted - missing.size : 0;
  if (why) say(why);
  say(`${added.toLocaleString("en")} files added and checked${wrong ? `, ${wrong} were not the right ones` : ""}${unknown ? `, ${unknown} are not in our version` : ""}.${skipped.size ? ` Passed over, as nothing here reads them: ${[...skipped].map(([index, n]) => `archive ${index} (${n.toLocaleString("en")})`).join(", ")}.` : ""}`);
  if (missing && !missing.size && !full) { say("Everything is here. Start the game: npm start"); return true; }
  if (few && !signal?.aborted) return gaps(root, dir, missing!, say, signal);
  if (missing?.size) say(`Still missing: ${byIndex(missing)}.${why ? "" : " They were not in it, though it came to its end."}`);
  if (full) { say(`What was written is kept. Make room, or name a folder on another disk with RS3_CACHE_DIR, here and for npm start (what is in ${root} can be moved there). Then run npm run cache again${file ? " with the same file" : ""}.`); return false; }
  say(`${missing ? "What came is kept." : "It had not come to the files yet."} To get the rest, ${file ? "give a whole file, or run npm run cache" : "run npm run cache again when the connection is good; if it keeps breaking, fetch this with a browser and then run npm run cache -- <that file>:\n  " + address()}`);
  return false;
}

/** Something about the download that is told in words of ours. */
class SayError extends Error {}
const address = () => `${OPENRS2_ENDPOINT}/caches/${PINNED_CACHE.scope}/${PINNED_CACHE.openrs2Fallback}/${WHOLE_CACHE.file}`;
const gb = (bytes: number) => (bytes / 1e9).toFixed(1);
const freeBytes = (dir: string) => { fs.mkdirSync(dir, { recursive: true }); const { bavail, bsize } = fs.statfsSync(dir); return bavail * bsize; };
const FULL = "The disk is full.";
const isFull = (e: unknown) => (e as NodeJS.ErrnoException).code === "ENOSPC";
/** What went wrong, for the person who waits; nothing when it is no fault that we know. */
function reason(e: unknown, file?: string) {
  if (e instanceof CutOffError) return file ? `${file} is not all there: ${e.message}. Fetch it again, and look whether it has about 25.7 GB.` : `The connection broke (${e.message}).`;
  if (e instanceof NotATarError || e instanceof SayError) return `${file ?? "What came"} can't be used: ${e.message}.`;
  return isFull(e) ? FULL : undefined;
}
/** Whether there was room for the last of it. */
function finish(writer: PackWriter, complete: boolean) { try { writer.close(complete); return true; } catch (e) { if (!isFull(e)) throw e; return false; } }

async function open(file: string | undefined, signal: AbortSignal): Promise<AsyncIterable<Uint8Array>> {
  if (file) {
    if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) throw new SayError("there is no such file");
    return fs.createReadStream(file, { highWaterMark: 1 << 20, signal });
  }
  const res = await fetch(address(), { signal, headers: { "user-agent": USER_AGENT } }).catch((e: Error & { cause?: { code?: string } }) => { throw new CutOffError(e.cause?.code ?? e.message); });
  if (!res.ok || !res.body) { await res.body?.cancel(); throw new SayError(`OpenRS2 answers ${res.status} for ${address()}`); }
  return Readable.fromWeb(res.body as never);
}

async function tablesAreRight(root: string) {
  const store = new GroupStore(root, { install: null, offline: true });
  try { for (const index of PINNED_CACHE.tables) await store.refTable(index); return true; }
  catch (e) { if (e instanceof CacheNotFoundError || e instanceof IntegrityError) return false; throw e; }
}

/** Damaged tables, as a power cut leaves them, are no reason to fetch everything again: they are in front in the file, or 41 small files of the archive. */
async function tablesAnew(root: string, file: string | undefined, say: (line: string) => void, signal?: AbortSignal) {
  say("The lists of what is in the cache are damaged: they are fetched again.");
  if (!file) { // the store gets all of them when it meets a damaged one
    const store = new GroupStore(root, { install: null, mostSingle: Infinity, signal });
    for (const index of PINNED_CACHE.tables) await store.refTable(index);
    return;
  }
  const tables = new Map<number, Buffer>(), done = new AbortController();
  try {
    for await (const entry of readTar(await open(file, AbortSignal.any([done.signal, ...signal ? [signal] : []])))) {
      const [, major, minor] = /(?:^|\/)(\d+)\/(\d+)\.dat$/.exec(entry.name)?.map(Number) ?? [];
      if (major === undefined) continue;
      if (major !== TABLES) break;
      if ((PINNED_CACHE.tables as readonly number[]).includes(minor)) tables.set(minor, Buffer.from(await entry.data()));
    }
  } finally { done.abort(); }
  snapshot(root, tables);
}

/** The archive puts the tables first: they say which version of each group is ours. */
async function fromTables(root: string, store: GroupStore, tables: Map<number, Buffer>, keep: readonly number[]) {
  snapshot(root, tables);
  const all = new Set<string>();
  for (const index of keep) for (const id of (await store.refTable(index)).groups.keys()) all.add(`${index}/${id}`);
  return all;
}

function snapshot(root: string, tables: Map<number, Buffer>) {
  try { createDownloadedSnapshot(root, tables); } catch (e) { throw isFull(e) ? e : new SayError((e as Error).message); }
}

/** Reads everything that is here and gives the groups that are not, or are damaged. */
async function lacking(store: GroupStore, dir: string, keep: readonly number[], say: (line: string) => void, signal?: AbortSignal) {
  const missing = new Set<string>(), packs = new GroupPacks(dir);
  let seen = 0;
  say("Looking at what is here already. That can take some minutes.");
  for (const index of keep) {
    const held = new Set(store.held(index));
    for (const [id, sums] of (await store.refTable(index)).groups) {
      if (++seen % 1000 === 0) { await setImmediate(); signal?.throwIfAborted(); } // lets Ctrl+C through
      if (held.has(id)) {
        const loose = path.join(dir, String(index), `${id}.dat`), data = fs.existsSync(loose) ? fs.readFileSync(loose) : undefined;
        if (data && checkContainer(data, sums)) continue;
        if (data) fs.rmSync(loose, { force: true }); // it goes before the pack, so it must not stay
        const packed = packs.readSync(index, id);
        if (packed && checkContainer(packed, sums)) continue;
      }
      missing.add(`${index}/${id}`);
    }
  }
  return missing;
}

/** The few that a whole download lacks are asked for one by one. */
async function gaps(root: string, dir: string, missing: ReadonlySet<string>, say: (line: string) => void, signal?: AbortSignal) {
  const all = missing.size.toLocaleString("en"), store = new GroupStore(root, { install: null, signal });
  say(`${all} files are still missing: so few are asked for one by one.`);
  new PackWriter(dir).close(true);
  const telling = setInterval(() => say(`${store.stats.remoteFetches.toLocaleString("en")} of ${all} files`), 5000);
  const failed = await store.mirror([], [...missing].map((key) => key.split("/").map(Number) as [number, number]), () => false).catch((e: Error) => [e.message]).finally(() => clearInterval(telling));
  signal?.throwIfAborted();
  say(failed.length ? `Not all of them came: ${failed[0]}\nThe game can be started (npm start); it asks for what it needs of them.` : "Everything is here. Start the game: npm start");
  return !failed.length;
}

async function packedSize(store: GroupStore, missing: ReadonlySet<string>) {
  let sum = 0;
  for (const index of new Set([...missing].map((key) => Number(key.split("/")[0])))) for (const [id, { packedSize = 0 }] of (await store.refTable(index)).groups) if (missing.has(`${index}/${id}`)) sum += packedSize + 2; // and the version behind it
  return sum;
}
function byIndex(missing: ReadonlySet<string>) {
  const counts = new Map<string, number>();
  for (const key of missing) { const [index] = key.split("/"); counts.set(index, (counts.get(index) ?? 0) + 1); }
  return `${missing.size.toLocaleString("en")} files, in ${counts.size > 6 ? `${counts.size} archives` : [...counts].map(([index, n]) => `archive ${index} (${n.toLocaleString("en")})`).join(", ")}`;
}
