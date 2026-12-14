/** Character widths from a TrueType font file, for a font size of 1. */
export function fontWidths(font: Uint8Array): (char: string) => number {
  const data = new DataView(font.buffer, font.byteOffset, font.byteLength);
  const tables = new Map<string, number>();
  for (let i = 0; i < data.getUint16(4); i++) tables.set(String.fromCharCode(...font.subarray(12 + i * 16, 16 + i * 16)), data.getUint32(20 + i * 16));
  const unitsPerEm = data.getUint16(tables.get("head")! + 18), measured = data.getUint16(tables.get("hhea")! + 34);
  const glyphs = glyphsOf(data, tables.get("cmap")!), metrics = tables.get("hmtx")!;
  return (char) => data.getUint16(metrics + 4 * Math.min(measured - 1, glyphs.get(char.charCodeAt(0)) ?? 0)) / unitsPerEm;
}

/** Character code to glyph, from the character map's format 4 table (runs of consecutive codes). */
function glyphsOf(data: DataView, cmap: number): Map<number, number> {
  const glyphs = new Map<number, number>();
  for (let i = 0; i < data.getUint16(cmap + 2); i++) {
    const table = cmap + data.getUint32(cmap + 8 + i * 8);
    if (data.getUint16(table) !== 4) continue;
    const runs = data.getUint16(table + 6) / 2, ends = table + 14, starts = ends + runs * 2 + 2, deltas = starts + runs * 2, offsets = deltas + runs * 2;
    for (let run = 0; run < runs; run++) {
      const start = data.getUint16(starts + run * 2), end = data.getUint16(ends + run * 2);
      const delta = data.getUint16(deltas + run * 2), at = offsets + run * 2, offset = data.getUint16(at);
      for (let code = start; code <= end && code < 0xffff; code++) glyphs.set(code, offset ? data.getUint16(at + offset + (code - start) * 2) : (code + delta) & 0xffff);
    }
    break;
  }
  return glyphs;
}
