import { CYCLE_MS } from "../../../rs3-formats/src/units.ts";
import { ConfigGroup, Index } from "../../../rs3-formats/src/archive.ts";
import { decodeSeqType, decodeSkeletalAnim, seqLength } from "../../../rs3-formats/src/animation.ts";
import { decodeBasType } from "../../../rs3-formats/src/basType.ts";
import type { CacheClient } from "../../../rs3-formats/src/client.ts";
import { decodeHeadbarType } from "../../../rs3-formats/src/headbarType.ts";
import { decodeHitmarkType } from "../../../rs3-formats/src/hitmarkType.ts";
import { decodeItemType } from "../../../rs3-formats/src/itemType.ts";
import { decodeNpcType } from "../../../rs3-formats/src/npcType.ts";
import { decodeSpotAnimType } from "../../../rs3-formats/src/spotAnimType.ts";
import type { Sequence } from "./animation.ts";

/** Things from the cache by id, fetched when first asked for. */
class Fetched<T> {
  private readonly known = new Map<number, T | null | undefined>();
  private readonly asked = new Map<number, Promise<T | null>>();
  private readonly fetch: (id: number) => Promise<T | null>;
  constructor(fetch: (id: number) => Promise<T | null>) { this.fetch = fetch; }

  /** Undefined until it is here, null when there is none. */
  get(id: number): T | null | undefined {
    if (id < 0) return null;
    if (!this.known.has(id)) this.load(id);
    return this.known.get(id);
  }
  load(id: number): Promise<T | null> {
    let asked = this.asked.get(id);
    if (!asked) {
      asked = this.fetch(id).catch((e) => { console.error(`config ${id}: ${(e as Error).message}`); return null; });
      this.asked.set(id, asked);
      this.known.set(id, undefined);
      asked.then((value) => this.known.set(id, value));
    }
    return asked;
  }
}


/** The game's definitions of what moves and happens in the world. */
export class Configs {
  readonly npcs; readonly items; readonly graphics; readonly stances; readonly sequences; readonly hitmarks; readonly headbars;

  constructor(cache: CacheClient) {
    const byId = <T>(index: number, decode: (data: Uint8Array) => T) => new Fetched<T>(async (id) => { const data = await cache.fileById(index, id); return data ? decode(data) : null; });
    const config = <T>(group: number, decode: (data: Uint8Array) => T) => new Fetched<T>(async (id) => { const data = await cache.file(Index.Configs, group, id); return data ? decode(data) : null; });
    this.npcs = byId(Index.Npcs, (data) => decodeNpcType(data, cache.build));
    this.items = byId(Index.Objs, (data) => decodeItemType(data, cache.build));
    this.graphics = byId(Index.SpotAnims, decodeSpotAnimType);
    this.stances = config(ConfigGroup.Bas, (data) => decodeBasType(data, cache.build));
    this.hitmarks = config(ConfigGroup.Hitmarks, decodeHitmarkType);
    this.headbars = config(ConfigGroup.Headbars, decodeHeadbarType);
    this.sequences = new Fetched<Sequence>(async (id) => {
      const data = await cache.fileById(Index.Sequences, id);
      return data ? sequenceFrom(id, data, async (skeletal) => decodeSkeletalAnim((await cache.file(Index.SkeletalAnims, skeletal, 0))!).endTime) : null;
    });
  }
}

/** Opcodes of the sequence config that the decoder keeps by number (docs/formats/animation.md §2). */
const PRIORITY = 5, OFF_HAND = 6, MAIN_HAND = 7, WHEN_WALKING = 10, WHEN_REPEATED = 11;

export async function sequenceFrom(id: number, data: Uint8Array, skeletalLength: (id: number) => Promise<number>): Promise<Sequence> {
  const type = decodeSeqType(data), number = (op: number) => (typeof type.other[op] === "number" ? (type.other[op] as number) : undefined);
  const cycles = Math.max(1, seqLength(type) || (type.skeletal === undefined ? 0 : await skeletalLength(type.skeletal)));
  // classic animations count what they repeat in frames, skeletal ones in cycles
  const repeated = type.loopOffset === undefined ? undefined : type.frames ? (type.loopOffset > type.frames.length ? undefined : type.frames.slice(type.frames.length - type.loopOffset).reduce((sum, f) => sum + f.duration, 0)) : type.loopOffset <= cycles ? type.loopOffset : undefined;
  return {
    id, ms: cycles * CYCLE_MS, repeatedMs: repeated === undefined ? 0 : repeated * CYCLE_MS, plays: type.maxLoops ?? Infinity,
    priority: number(PRIORITY) ?? 5, stopsWhenWalking: number(WHEN_WALKING) === 1, restarts: number(WHEN_REPEATED) !== 0,
    offHand: number(OFF_HAND), mainHand: number(MAIN_HAND),
  };
}
