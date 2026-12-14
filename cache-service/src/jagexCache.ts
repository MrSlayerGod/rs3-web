import { DatabaseSync, type StatementSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { decompressContainer, readContainerHeader } from "./container.ts";

/** Where the game keeps its cache on Windows; `RS3_JAGEX_DIR` points somewhere else. */
export const JAGEX_CACHE_DIR = process.env.RS3_JAGEX_DIR ?? path.join(process.env.ProgramData ?? "C:/ProgramData", "Jagex", "RuneScape");

/**
 * The cache of a RuneScape install: one SQLite file per index (`js5-<index>.jcache`) with a row per group
 * (`cache`) and the index's reference table (`cache_index`). Opened read-only; the game may be running.
 * Rows hold JS5 containers, most of them re-packed by the game as "ZLB", so their bytes differ from what the
 * server sent. Groups of several files are also re-arranged, with a table of file positions in front; `group` puts
 * those back into JS5's layout. The checksum of the unpacked group then says whether it is right (docs/CACHE.md).
 */
export class JagexCache {
  readonly dir: string;
  private readonly rows = new Map<number, StatementSync | null>();

  constructor(dir = JAGEX_CACHE_DIR) { this.dir = dir; }

  private file(index: number) { return path.join(this.dir, `js5-${index}.jcache`); }
  indexes() { return fs.existsSync(this.dir) ? fs.readdirSync(this.dir).flatMap((f) => { const m = /^js5-(\d+)\.jcache$/.exec(f); return m ? [Number(m[1])] : []; }).sort((a, b) => a - b) : []; }

  refTable(index: number): Buffer | undefined {
    if (!fs.existsSync(this.file(index))) return undefined;
    const db = new DatabaseSync(this.file(index), { readOnly: true });
    try { return bytes(db.prepare("SELECT DATA FROM cache_index").get()); } finally { db.close(); }
  }

  /** The group's container; `files` is how many files its reference table gives it. */
  group(index: number, id: number, files: number): Buffer | undefined {
    let row = this.rows.get(index);
    if (row === undefined) {
      row = fs.existsSync(this.file(index)) ? new DatabaseSync(this.file(index), { readOnly: true }).prepare("SELECT DATA FROM cache WHERE KEY = ?") : null;
      this.rows.set(index, row);
    }
    const container = row ? bytes(row.get(id)) : undefined;
    if (!container || files < 2 || readContainerHeader(container).compression !== "zlb") return container;
    const data = toJs5Layout(decompressContainer(container), files, CUTS[index]);
    return data && packZlb(data);
  }
}

function bytes(row: Record<string, unknown> | undefined): Buffer | undefined {
  const data = row?.DATA;
  return data instanceof Uint8Array && data.length > 0 ? Buffer.from(data.buffer, data.byteOffset, data.byteLength) : undefined;
}

/** How an index cuts its files into chunks, one size per chunk; the last chunk is whatever is left. */
type Cut = (file: Buffer) => number[];
/** Animation frames (48): the head, then a byte of flags for each of its `u16 at 3` transforms, then the values. */
const CUTS: Record<number, Cut> = { 48: (file) => [5, file.readUInt16BE(3)] };

/**
 * The game's layout: a byte 1, the position of every file and of the end (u32), then the files. JS5's: the first
 * chunk of every file, the second of every file and so on, then per chunk the size of each file's part as the
 * difference with the one before (i32), then the number of chunks.
 */
export function toJs5Layout(data: Buffer, files: number, cut: Cut = () => []): Buffer | undefined {
  const start = 1 + 4 * (files + 1);
  if (data[0] !== 1 || data.length < start || data.readUInt32BE(1) !== start || data.readUInt32BE(start - 4) !== data.length) return undefined;
  const parts = Array.from({ length: files }, (_, i) => {
    let rest = data.subarray(data.readUInt32BE(1 + 4 * i), data.readUInt32BE(5 + 4 * i));
    const chunks = cut(rest).map((size) => { const part = rest.subarray(0, size); rest = rest.subarray(size); return part; });
    return [...chunks, rest];
  });
  const chunks = parts[0].length, sizes = Buffer.alloc(4 * chunks * files + 1);
  for (let c = 0, at = 0; c < chunks; c++) {
    for (let i = 0, before = 0; i < files; i++, at += 4) { sizes.writeInt32BE(parts[i][c].length - before, at); before = parts[i][c].length; }
  }
  sizes[sizes.length - 1] = chunks;
  return Buffer.concat([...Array.from({ length: chunks }, (_, c) => parts.map((p) => p[c])).flat(), sizes]);
}

export function packZlb(data: Uint8Array): Buffer {
  const head = Buffer.from([0x5a, 0x4c, 0x42, 1, 0, 0, 0, 0]);
  head.writeUInt32BE(data.length, 4);
  return Buffer.concat([head, zlib.deflateSync(data)]);
}
