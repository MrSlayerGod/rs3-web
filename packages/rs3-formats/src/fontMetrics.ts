import { ByteReader, UnknownFormatError } from "./bytes.ts";

export const FONT_METRICS_INDEX = 58;
export const LEGACY_FONT_METRICS_INDEX = 13;

interface Glyph {
  width: number;
  height: number;
  bearingY: number;
  x: number;
  y: number;
}

export type FontMetrics =
  | { kind: "vector"; sourceId: number; size: number }
  | {
      kind: "bitmap";
      spriteId: number | null;
      kerningFlag: number;
      sheetWidth: number;
      sheetHeight: number;
      glyphs: Glyph[];
      baseline: number | null;
      uppercaseAscent: number;
      median: number;
      maxAscent: number;
      maxDescent: number;
      scale: number;
      trailer: number;
    };

export function decodeFontMetrics(data: Uint8Array): FontMetrics {
  const reader = new ByteReader(data);
  const type = reader.u8();
  if (type === 2) {
    const sourceId = reader.u32();
    const size = reader.u8();
    finish(reader);
    return { kind: "vector", sourceId, size };
  }
  if (type !== 0 && type !== 1) throw new UnknownFormatError("font metrics", `type ${type}`);

  const kerningFlag = reader.u8();
  const spriteId = type === 1 ? reader.u32() : null;
  const widths = reader.bytes(256);
  const heights = reader.bytes(256);
  const bearings = reader.bytes(256);
  const sheetWidth = reader.u16();
  const sheetHeight = reader.u16();
  const xs = Array.from({ length: 256 }, () => reader.u16());
  const glyphs = Array.from({ length: 256 }, (_, slot) => ({
    width: widths[slot], height: heights[slot], bearingY: bearings[slot],
    x: xs[slot], y: reader.u16(),
  }));
  const baseline = kerningFlag === 1 ? null : reader.i8();
  const uppercaseAscent = reader.u8();
  const median = reader.u8();
  const maxAscent = reader.u8();
  const maxDescent = reader.u8();
  const scale = reader.u8();
  const trailer = reader.u8();
  finish(reader);
  return {
    kind: "bitmap", spriteId, kerningFlag, sheetWidth, sheetHeight, glyphs,
    baseline, uppercaseAscent, median, maxAscent, maxDescent, scale, trailer,
  };
}

function finish(reader: ByteReader): void {
  if (reader.remaining !== 0) {
    throw new UnknownFormatError("font metrics", `${reader.remaining} trailing bytes at ${reader.pos}`);
  }
}
