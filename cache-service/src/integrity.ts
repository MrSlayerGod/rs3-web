import zlib from "node:zlib";
import { decompressContainer, readContainerHeader } from "./container.ts";

export interface Checksums { crc: number; contentCrc?: number }

export function crc32(buf: Uint8Array) { return zlib.crc32(buf) >>> 0; }

/**
 * Is this the container the reference table asks for? Containers as the server sends them match `crc` (without the
 * optional 2-byte version trailer). The game's own cache re-packs most groups, which only `contentCrc`, the
 * checksum of the unpacked group, can judge.
 */
export function checkContainer(buf: Uint8Array, want: Checksums): boolean {
  if (crc32(buf) === want.crc || (buf.length > 2 && crc32(buf.subarray(0, buf.length - 2)) === want.crc)) return true;
  if (want.contentCrc === undefined) return false;
  try { return readContainerHeader(buf).compression === "zlb" && crc32(decompressContainer(buf)) === want.contentCrc; } catch { return false; }
}
