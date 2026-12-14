import { decodeAchievementType, REQUIREMENTS, type AchievementType, type Requirement } from "../../../rs3-formats/src/achievementType.ts";
import { FILES_PER_GROUP } from "../../../rs3-formats/src/archive.ts";
import type { SyncCache } from "../scriptConfig.ts";
import type { PlayerState } from "./playerState.ts";
import { PLAYER, type Vars } from "./vars.ts";

const ACHIEVEMENTS = 57;
/** What `achievement_reqstate` answers instead of how far it is, from 0 to {@link FULL}. */
const REMOVED = -4, DONE = -2, LOCKED = -1, FULL = 10_000;
export type Kind = (typeof REQUIREMENTS)[number];

/** How far the player is with the achievements of the cache, worked out from skills and variables as the client does [C]. */
export class Achievements {
  private readonly cache: SyncCache;
  private readonly vars: Vars;
  private readonly player: PlayerState;
  private readonly questDone: (id: number) => boolean;
  private all: number[] | undefined;
  private readonly types = new Map<number, AchievementType | undefined>();

  constructor(cache: SyncCache, vars: Vars, player: PlayerState, questDone: (id: number) => boolean) { this.cache = cache; this.vars = vars; this.player = player; this.questDone = questDone; }

  type(id: number): AchievementType | undefined {
    if (id >= 0 && !this.types.has(id)) { const data = this.cache.fileById(ACHIEVEMENTS, id); this.types.set(id, data && decodeAchievementType(data)); }
    return this.types.get(id);
  }

  /** The sum of what a requirement counts. */
  private reached(kind: Kind, { ids, bit = 0 }: Requirement, known: Map<number, number>): number {
    const one = (id: number): number => {
      switch (kind) {
        case "stats": return this.player.stat(id).level;
        case "varps": return this.vars.get(PLAYER, id);
        case "varbits": return this.vars.getBit(id);
        case "varpBits": return (this.vars.get(PLAYER, id) >> bit) & 1;
        case "varbitBits": return (this.vars.getBit(id) >> bit) & 1;
        case "quests": return Number(this.questDone(id));
        case "achievements": return Number(this.state(id, known) === DONE);
      }
    };
    return ids.reduce((sum, id) => sum + one(id), 0);
  }
  met(kind: Kind, requirement: Requirement, known = new Map<number, number>()): boolean {
    const reached = this.reached(kind, requirement, known);
    return requirement.bit === undefined ? reached >= requirement.value : reached === requirement.value;
  }

  /** Removed, done or locked, or else how far it is. `known` holds what was worked out on the way. */
  state(id: number, known = new Map<number, number>()): number {
    const before = known.get(id);
    if (before !== undefined) return before;
    known.set(id, LOCKED); // in case it asks for itself
    const state = this.work(this.type(id), known);
    known.set(id, state);
    return state;
  }
  private work(type: AchievementType | undefined, known: Map<number, number>): number {
    if (!type) return LOCKED;
    if (type.removed) return REMOVED;
    const share = FULL / type.groups;
    const groups = type.needed.map((needed, group) => {
      const all = REQUIREMENTS.flatMap((kind) => type.requires[kind].filter((r) => r.group === group).map((r) => {
        if (this.met(kind, r, known)) return 1;
        if (kind === "achievements") return Math.max(0, this.state(r.ids[0], known)) / FULL;
        return r.bit !== undefined || kind === "quests" ? 0 : this.reached(kind, r, known) / r.value;
      }));
      return { done: all.filter((part) => part === 1).length >= needed, progress: Math.min(share, all.reduce((sum, part) => sum + Math.floor((share / needed) * part), 0)) };
    });
    if (groups.filter(({ done }) => done).length >= type.groups) return DONE;
    if (!REQUIREMENTS.every((kind) => type.before[kind].every((r) => this.met(kind, r, known)))) return LOCKED;
    return groups.map(({ progress }) => progress).sort((a, b) => b - a).slice(0, type.groups).reduce((sum, progress) => sum + progress, 0);
  }

  /** The number that tells the progress and what it has to become, -1 for both when there is none. */
  progress(id: number): [number, number] {
    const type = this.type(id), counted = type?.progress, kind = counted && REQUIREMENTS[counted.kind];
    const requirement = kind && type.requires[kind].filter((r) => r.group === counted.group)[counted.index];
    return requirement ? [this.reached(kind, requirement, new Map()), requirement.value] : [-1, -1];
  }

  /** Every number the cache has an achievement for; there are gaps, also at 0. */
  private ids(): number[] {
    if (this.all) return this.all;
    const all: number[] = [];
    for (let group = 0, files = this.cache.groupFiles(ACHIEVEMENTS, 0); files.size; files = this.cache.groupFiles(ACHIEVEMENTS, ++group)) for (const file of files.keys()) all.push(group * FILES_PER_GROUP[ACHIEVEMENTS] + file);
    return this.all = all;
  }
  /** All that fit, in the order of the cache. Removed ones too: scripts ask for the state and leave those out themselves. */
  which(fits: (type: AchievementType) => boolean): number[] { return this.ids().filter((id) => fits(this.type(id)!)); }

  /** The scores of all that are done. */
  score(): number {
    const known = new Map<number, number>();
    return this.ids().reduce((sum, id) => sum + (this.state(id, known) === DONE ? this.type(id)!.score : 0), 0);
  }
}
