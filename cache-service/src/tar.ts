import { Readable, pipeline } from "node:stream";
import zlib from "node:zlib";

/** It stops before its end: a broken connection, or a file that is not all there. */
export class CutOffError extends Error {}
export class NotATarError extends Error {}

export interface TarEntry { name: string; size: number; /** Its bytes; what is not read is passed over. */ data(): Promise<Buffer> }

const BLOCK = 512, CHUNK = 1 << 20;

/** The files of a tarball, gzipped or not, as it comes in. Only as much of the format as OpenRS2's has: plain ustar with short names. */
export async function* readTar(source: AsyncIterable<Uint8Array>): AsyncGenerator<TarEntry> {
  const bytes = new Incoming(await unpacked(source));
  for (;;) {
    const head = await bytes.take(BLOCK);
    if (head.every((b) => b === 0)) { await bytes.rest(); return; } // two such blocks are the end; after it gzip checks itself
    const sum = head.reduce((s, b, i) => s + (i >= 148 && i < 156 ? 32 : b), 0);
    if (octal(head, 148, 8) !== sum) throw new NotATarError("this is no tarball, or it is damaged");
    const size = octal(head, 124, 12);
    if (!Number.isSafeInteger(size) || size < 0) throw new NotATarError("it has a file without a size"); // less than nothing would never end
    const text = head.toString("latin1", 0, 100), end = text.indexOf("\0");
    let left = size;
    if (head[156] === 48 || head[156] === 0) yield { name: end < 0 ? text : text.slice(0, end), size, data: async () => { left = 0; return bytes.take(size); } };
    await bytes.skip(left + (BLOCK - size % BLOCK) % BLOCK);
  }
}
const octal = (head: Buffer, at: number, length: number) => parseInt(head.toString("latin1", at, at + length), 8);

/** Some browsers unpack a .tar.gz while they save it, so the first bytes say what it is. */
async function unpacked(source: AsyncIterable<Uint8Array>): Promise<AsyncIterable<Uint8Array>> {
  const from = source[Symbol.asyncIterator](), first: Uint8Array[] = [];
  for (let length = 0; length < 2;) { const next = await from.next(); if (next.done) throw new CutOffError("it is empty"); first.push(next.value); length += next.value.length; }
  const start = Buffer.concat(first);
  const all = (async function* () { yield start; for (let next = await from.next(); !next.done; next = await from.next()) yield next.value; })();
  if (start[0] !== 0x1f || start[1] !== 0x8b) return all;
  return pipeline(Readable.from(all, { objectMode: false }), zlib.createGunzip({ chunkSize: CHUNK }), () => {}); // what goes wrong comes out of the reading
}

class Incoming {
  private readonly from: AsyncIterator<Uint8Array>;
  private now: Uint8Array = Buffer.alloc(0);
  constructor(source: AsyncIterable<Uint8Array>) { this.from = source[Symbol.asyncIterator](); }

  private async more() {
    const next = await this.from.next().catch((e: NodeJS.ErrnoException) => {
      if (e.code === "Z_DATA_ERROR") throw new NotATarError(`it is damaged (${e.message})`);
      throw new CutOffError(e.message, { cause: e });
    });
    if (next.done) return false;
    this.now = next.value;
    return true;
  }
  async take(size: number): Promise<Buffer> {
    const parts: Uint8Array[] = [];
    for (let left = size; left;) {
      if (!this.now.length && !await this.more()) throw new CutOffError("it stops before its end");
      const part = this.now.subarray(0, left);
      parts.push(part); left -= part.length; this.now = this.now.subarray(part.length);
    }
    return parts.length === 1 ? Buffer.from(parts[0].buffer, parts[0].byteOffset, size) : Buffer.concat(parts);
  }
  async skip(size: number) {
    while (size) {
      if (!this.now.length && !await this.more()) throw new CutOffError("it stops before its end");
      const part = Math.min(size, this.now.length);
      size -= part; this.now = this.now.subarray(part);
    }
  }
  async rest() { do this.now = Buffer.alloc(0); while (await this.more()); }
}
