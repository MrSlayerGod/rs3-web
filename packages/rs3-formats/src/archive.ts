/**
 * JS5 multi-file group ("archive") splitting. The trailing byte is the chunk count; before it,
 * a table of chunkCount x fileCount big-endian int32 size deltas (sizes accumulate per chunk).
 * A group with a single file is the file itself.
 */
export function splitArchive(data: Uint8Array, fileIds: number[]): Map<number, Uint8Array> {
  const out = new Map<number, Uint8Array>();
  if (fileIds.length === 1) { out.set(fileIds[0], data); return out; }
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const chunks = data[data.length - 1];
  let table = data.length - 1 - 4 * fileIds.length * chunks;
  if (table < 0) throw new Error(`archive table underflow (${chunks} chunks, ${fileIds.length} files, ${data.length} bytes)`);
  const parts: Uint8Array[][] = fileIds.map(() => []);
  let pos = 0;
  for (let c = 0; c < chunks; c++) {
    let size = 0;
    for (let f = 0; f < fileIds.length; f++) {
      size += dv.getInt32(table); table += 4;
      if (size < 0 || pos + size > data.length) throw new Error(`archive chunk out of range`);
      parts[f].push(data.subarray(pos, pos + size));
      pos += size;
    }
  }
  fileIds.forEach((id, f) => {
    const p = parts[f];
    if (p.length === 1) { out.set(id, p[0]); return; }
    const total = p.reduce((a, b) => a + b.length, 0);
    const merged = new Uint8Array(total);
    let o = 0; for (const b of p) { merged.set(b, o); o += b.length; }
    out.set(id, merged);
  });
  return out;
}

/** File-id → (group, file) for indices that pack several definitions per group (build 950). */
export const FILES_PER_GROUP: Record<number, number> = { 16: 256, 17: 256, 18: 128, 19: 256, 20: 128, 21: 256, 22: 32, 57: 128 };
export function locateFile(major: number, fileId: number) {
  if (major === 26) return { major, group: 0, file: fileId }; // materials: single group
  const per = FILES_PER_GROUP[major] ?? 1;
  return { major, group: Math.floor(fileId / per), file: fileId % per };
}

export const Index = { AnimBases: 1, Configs: 2, MapSquares: 5, Sprites: 8, Locs: 16, Enums: 17, Npcs: 18, Objs: 19, Sequences: 20, SpotAnims: 21, Structs: 22, Materials: 26, Particles: 27, Models: 47, Frames: 48, TexturesDds: 52, TexturesPng: 53, SkeletalAnims: 56, ParticleSystems: 61 } as const;
export const ConfigGroup = { Underlays: 1, IdentityKits: 3, Overlays: 4, Lights: 31, Bas: 32, MapScenes: 34, MapElements: 36, Hitmarks: 46, Headbars: 72, WaterTypes: 76 } as const;
export const MapSquareFile = { Locations: 0, Tiles: 3, WaterTiles: 4, TilesNxt: 5, Environment: 6, PointLights: 7, WaterPatches: 8 } as const;
export const mapSquareGroup = (x: number, z: number) => (z % MAP_SQUARES.z) * MAP_SQUARES.x + (x % MAP_SQUARES.x);
/**
 * The squares the map has room for each way. Beyond them it begins anew: every square there is the same as the one so many
 * further back. That is ours; the server uses it for places that a player has to themselves (rs3-server/src/instances.ts).
 */
export const MAP_SQUARES = { x: 128, z: 256 } as const;
