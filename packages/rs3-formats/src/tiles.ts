import { ByteReader, UnknownFormatError } from "./bytes.ts";

/**
 * NXT tile file: map square file 5 (build >= 861; 16-bit heights from build 936).
 * Stream of chunks: 0x6a = "jagx\x01" magic (first byte doubles as the opcode), 0x00..0x03 = one level
 * of 66x66 tiles (the 64x64 square plus a 1-tile border on every side), x-major.
 * Spec: docs/formats/terrain.md.
 */
export const NXT_GRID = 66;
export const NXT_TILES = NXT_GRID * NXT_GRID;
export const TileFlag = { Visible: 1, Blocking: 2, Bridge: 4, Roofed: 8, Water: 16, ForceDraw: 32, RoofOverhang: 64 } as const;

export interface NxtTileLevel {
  flags: Uint8Array;
  height: Uint16Array;
  waterHeight: Uint16Array;
  underlay: Uint16Array;      // 0 = none, else config id + 1 (as stored)
  underlayColor: Uint16Array;
  overlay: Uint16Array;       // 0 = none, else config id + 1 (as stored)
  overlayUnder: Uint16Array;
  shape: Uint8Array;          // 0xff when no overlay
  underlayUnder: Uint16Array;
}
export interface NxtTiles { levels: (NxtTileLevel | null)[] }

function emptyLevel(): NxtTileLevel {
  const n = NXT_TILES;
  return {
    flags: new Uint8Array(n), height: new Uint16Array(n), waterHeight: new Uint16Array(n),
    underlay: new Uint16Array(n), underlayColor: new Uint16Array(n), overlay: new Uint16Array(n),
    overlayUnder: new Uint16Array(n), shape: new Uint8Array(n).fill(0xff), underlayUnder: new Uint16Array(n),
  };
}

export function decodeNxtTiles(data: Uint8Array, build: number): NxtTiles {
  if (build < 936) throw new UnknownFormatError("tiles_nxt", `build ${build} (<936, 8-bit heights) not supported`);
  const r = new ByteReader(data);
  const levels: (NxtTileLevel | null)[] = [null, null, null, null];
  while (r.remaining > 0) {
    const op = r.u8();
    if (op === 0x6a) {
      const rest = r.u32();
      if (rest !== 0x61677801) throw new UnknownFormatError("tiles_nxt", `bad magic 0x6a${rest.toString(16)}`);
      continue;
    }
    if (op > 3) throw new UnknownFormatError("tiles_nxt", `unknown chunk opcode 0x${op.toString(16)} at ${r.pos - 1}`);
    if (levels[op]) throw new UnknownFormatError("tiles_nxt", `duplicate level ${op}`);
    const L = emptyLevel();
    for (let i = 0; i < NXT_TILES; i++) {
      const f = r.u8();
      L.flags[i] = f;
      L.height[i] = r.u16();
      if (!(f & TileFlag.Visible)) continue;
      if (f & TileFlag.Water) L.waterHeight[i] = r.u16();
      const u = r.varU16();
      L.underlay[i] = u;
      if (u !== 0) L.underlayColor[i] = r.u16();
      const o = r.varU16();
      L.overlay[i] = o;
      if (f & TileFlag.Water) L.overlayUnder[i] = r.varU16();
      if (o !== 0) {
        L.shape[i] = r.u8();
        if (f & TileFlag.Water) L.underlayUnder[i] = r.varU16();
      }
    }
    levels[op] = L;
  }
  return { levels };
}
