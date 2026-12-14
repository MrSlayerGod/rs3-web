import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { decompressContainer } from "./container.ts";
import { crc32 } from "./integrity.ts";
import { JagexCache, packZlb } from "./jagexCache.ts";
import { PINNED_CACHE, WHOLE_CACHE } from "./pin.ts";
import { parseRefTable } from "../../packages/rs3-formats/src/reftable.ts";

/** What to do is in the message, for the person who starts it. */
export class NeedsFilesError extends Error {}
const gb = (bytes: number) => (bytes / 1e9).toFixed(0);
export const TWO_WAYS = `The game's files are not in this project. There are two ways to get them:
  1. Install RuneScape on this computer and let it load its files. They are used read only, and only what is missing or has changed is downloaded.
  2. npm run cache    downloads the whole cache once from the OpenRS2 archive: ${gb(WHOLE_CACHE.bytes)} GB, of which ${gb(WHOLE_CACHE.keptBytes)} GB stay on the disk.
Then start again.`;

/**
 * A snapshot is the set of reference tables of one moment, kept in `<root>/<id>/255/`: it fixes which version of
 * every group we use, whatever the game does to its cache afterwards. `255.dat` is our own master index in JS5's
 * layout (uncompressed container); its checksums are those of the unpacked tables, so two installs with the same
 * content give the same file.
 */
export function readSnapshot(source: Pick<JagexCache, "indexes" | "refTable">) {
  const tables = new Map<number, { raw: Buffer; data: Buffer }>();
  for (const index of source.indexes()) {
    const raw = source.refTable(index);
    if (raw) tables.set(index, { raw, data: decompressContainer(raw) });
  }
  const count = Math.max(-1, ...tables.keys()) + 1, body = Buffer.alloc(1 + count * 80);
  body[0] = count;
  for (const [index, { data }] of tables) {
    const t = parseRefTable(data), at = 1 + index * 80;
    body.writeUInt32BE(crc32(data), at);
    body.writeUInt32BE(t.version! >>> 0, at + 4);
    body.writeUInt32BE(t.groups.size, at + 8);
  }
  const master = Buffer.alloc(5 + body.length);
  master.writeUInt32BE(body.length, 1);
  body.copy(master, 5);
  return { tables, master, sha256: createHash("sha256").update(master).digest("hex") };
}

/** Writes the pinned snapshot from the local install, or explains why it cannot. */
export function createPinnedSnapshot(root: string, source = new JagexCache()) {
  const { tables, master, sha256 } = readSnapshot(source);
  if (!tables.size) throw new NeedsFilesError(`No RuneScape cache was found in ${source.dir}.\n${TWO_WAYS}`);
  if (sha256 !== PINNED_CACHE.masterIndexSha256) {
    throw new Error(`the RuneScape cache in ${source.dir} is not the pinned one (${sha256}): the game has updated since ${PINNED_CACHE.timestamp}`);
  }
  write(root, new Map([...tables].map(([index, { raw }]) => [index, raw])), master);
}

/** Writes the pinned snapshot from the tables of OpenRS2's copy of it, packed as the game packs them. */
export function createDownloadedSnapshot(root: string, downloaded: ReadonlyMap<number, Buffer>) {
  const { tables, master, sha256 } = readSnapshot({ indexes: () => [...downloaded.keys()], refTable: (index) => downloaded.get(index) });
  if (sha256 !== PINNED_CACHE.masterIndexSha256) throw new Error(`the tables of OpenRS2 ${PINNED_CACHE.openrs2Fallback} are not the pinned ones (${sha256})`);
  write(root, new Map([...tables].map(([index, { data }]) => [index, packZlb(data)])), master);
}

function write(root: string, tables: ReadonlyMap<number, Buffer>, master: Buffer) {
  const dir = path.join(root, String(PINNED_CACHE.id), "255");
  fs.mkdirSync(dir, { recursive: true });
  for (const [index, raw] of tables) writeAtomic(path.join(dir, `${index}.dat`), raw);
  writeAtomic(path.join(dir, "255.dat"), master); // last: its presence says the snapshot is complete
}

export function writeAtomic(file: string, data: Uint8Array) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}
