import type { TerrainBuffers } from "./terrainMesh.ts";
import { NO_MATERIAL } from "./materialRegistry.ts";

/** Terrain buffers bound to material slots (materialRegistry.ts), ready for the GPU. */
export interface BoundTerrain {
  positions: Float32Array; normals: Int8Array; colors: Uint8Array;
  slots: Uint16Array;      // 4 per vertex: material slot per layer, NO_MATERIAL = none
  periods: Float32Array;   // 4 per vertex: tiles per texture repeat per layer (material tiling / 128)
  weights: Uint8Array; tints: Uint8Array; indices: Uint32Array;
}

export function bindTerrainLayers(t: TerrainBuffers, slotOf: (material: number) => number | undefined): BoundTerrain {
  const slots = new Uint16Array(t.layers.length), periods = new Float32Array(t.layers.length);
  t.layers.forEach((local, i) => {
    slots[i] = local === 255 ? NO_MATERIAL : slotOf(t.materials[local]) ?? NO_MATERIAL;
    periods[i] = local === 255 ? 1 : t.tiling[local];
  });
  const { positions, normals, colors, weights, tints, indices } = t;
  return { positions, normals, colors, slots, periods, weights, tints, indices };
}

export const terrainTransferables = (t: BoundTerrain) =>
  [t.positions, t.normals, t.colors, t.slots, t.periods, t.weights, t.tints, t.indices].map((a) => a.buffer as ArrayBuffer);
