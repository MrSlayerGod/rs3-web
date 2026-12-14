import { ConfigGroup, Index } from "../../../rs3-formats/src/archive.ts";
import { CacheClient } from "../../../rs3-formats/src/client.ts";
import { LocDefs } from "../locScene.ts";
import { decodeLightWave, type LightWave } from "../mapLights.ts";
import { decodeWaterType, type WaterType } from "../mapWater.ts";
import { MaterialRegistry, type MaterialUpdate } from "../materialRegistry.ts";
import { FloorDefs } from "../squareData.ts";

/** The cache, and what of it everything in the world is made with. */
export interface Source {
  client: CacheClient;
  defs: FloorDefs;
  locs: LocDefs;
  registry: MaterialRegistry;
  slotOf(material: number): number | undefined;
  waterType(id: number): WaterType;
  lightWaves: Map<number, LightWave>;
}

/** `share`: of the texture memory, see GpuMaterials. */
export async function openSource(cacheBase: string, share?: number): Promise<Source> {
  const client = await CacheClient.connect(cacheBase), defs = await FloorDefs.load(client), registry = new MaterialRegistry(defs, share);
  const configs = async <T>(group: number, decode: (data: Uint8Array) => T) => new Map([...await client.groupFiles(Index.Configs, group)].map(([id, data]) => [id, decode(data)]));
  const [waterTypes, lightWaves] = await Promise.all([configs(ConfigGroup.WaterTypes, decodeWaterType), configs(ConfigGroup.Lights, decodeLightWave)]);
  return { client, defs, registry, lightWaves, locs: new LocDefs(client), slotOf: (material) => registry.slotOf(material), waterType: (id) => waterTypes.get(id) ?? waterTypes.get(0)! };
}

export const materialTransferables = ({ rows, textures }: MaterialUpdate) => [...rows.map((r) => r.values.buffer as ArrayBuffer), ...textures.flatMap((t) => t.mips.map((m) => m.buffer as ArrayBuffer))];
