import { Index } from "../../rs3-formats/src/archive.ts";
import type { CacheClient } from "../../rs3-formats/src/client.ts";
import type { ParticleSource } from "../../rs3-formats/src/model.ts";
import { decodeEffector, decodeOldEmitter, decodeParticleSystem } from "../../rs3-formats/src/particles.ts";
import { NO_MATERIAL } from "./materialRegistry.ts";
import type { EmitterType } from "./particles.ts";

const OLD_EMITTERS = 0, EFFECTORS = 1;

/** What the triangles of a model give off, in their order. */
export const emitterTypes = (client: CacheClient, sources: ParticleSource[]): Promise<EmitterType[]> => Promise.all(sources.map(async ({ system, id }): Promise<EmitterType> => {
  const read = async (index: number, group: number, file: number) => {
    const data = await client.file(index, group, file);
    if (!data) throw new Error(`particles ${index}.${group}.${file} missing`);
    return data;
  };
  if (system) return { kind: "system", system: decodeParticleSystem(await read(Index.ParticleSystems, id, 0)) };
  const emitter = decodeOldEmitter(await read(Index.Particles, OLD_EMITTERS, id));
  return { kind: "old", emitter, pushes: await Promise.all(emitter.pushedBy.map(async (effector) => decodeEffector(await read(Index.Particles, EFFECTORS, effector)))) };
}));

export const emitterMaterials = (types: EmitterType[]) => types.flatMap((t) => (t.kind === "old" ? [t.emitter.material] : t.system.emitters.map((e) => e.material)));

/** The same with the materials' slots in place of their ids; they must be registered. */
export function bindEmitters(types: EmitterType[], slotOf: (material: number) => number | undefined): EmitterType[] {
  const bound = <T extends { material: number }>(e: T): T => ({ ...e, material: slotOf(e.material) ?? NO_MATERIAL });
  return types.map((t) => (t.kind === "old" ? { ...t, emitter: bound(t.emitter) } : { ...t, system: { ...t.system, emitters: t.system.emitters.map(bound) } }));
}
