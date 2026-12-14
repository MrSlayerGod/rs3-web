import zlib from "node:zlib";
import BunzipModule from "seek-bzip"; // CommonJS: a static import works under Node ESM and in esbuild CJS bundles alike
import { decodeLzma } from "./lzma.ts";

const Bunzip = BunzipModule as unknown as { decode(input: Buffer): Buffer };

export const Compression = { None: 0, Bzip2: 1, Gzip: 2, Lzma: 3 } as const;
export type Compression = (typeof Compression)[keyof typeof Compression];

export class UnsupportedContainerError extends Error {}

export interface ContainerHeader {
  compression: Compression | "zlb";
  compressedLength: number;
  uncompressedLength: number;
  headerSize: number;
}

/** Parse a JS5 container header. RS3 also uses a raw "ZLB\x01" zlib container in some archives. */
export function readContainerHeader(buf: Uint8Array): ContainerHeader {
  if (buf[0] === 0x5a && buf[1] === 0x4c && buf[2] === 0x42 && buf[3] === 0x01) {
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    return { compression: "zlb", compressedLength: buf.length - 8, uncompressedLength: dv.getUint32(4), headerSize: 8 };
  }
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const type = buf[0];
  const compressedLength = dv.getUint32(1);
  if (type === Compression.None) {
    return { compression: Compression.None, compressedLength, uncompressedLength: compressedLength, headerSize: 5 };
  }
  if (type > 3) throw new UnsupportedContainerError(`unknown container compression type ${type}`);
  return { compression: type as Compression, compressedLength, uncompressedLength: dv.getUint32(5), headerSize: 9 };
}

/**
 * Decompress a JS5 container (none, bzip2, gzip, lzma, RS3 "ZLB" zlib).
 * Unknown compression types throw UnsupportedContainerError instead of being guessed.
 */
export function decompressContainer(buf: Uint8Array): Buffer {
  const h = readContainerHeader(buf);
  const body = Buffer.from(buf.buffer, buf.byteOffset + h.headerSize, h.compressedLength);
  let out: Buffer;
  switch (h.compression) {
    case Compression.None: out = Buffer.from(body); break;
    case Compression.Gzip: out = zlib.gunzipSync(body); break;
    case "zlb": out = zlib.inflateSync(body); break;
    case Compression.Bzip2: {
      // JS5 strips the "BZh1" magic; restore it for a standard decoder.
      const withMagic = Buffer.concat([Buffer.from("BZh1"), body]);
      out = Bunzip.decode(withMagic);
      break;
    }
    case Compression.Lzma: out = decodeLzma(body, h.uncompressedLength); break;
  }
  if (out.length !== h.uncompressedLength) {
    throw new Error(`container decompressed to ${out.length} bytes, header declares ${h.uncompressedLength}`);
  }
  return out;
}
