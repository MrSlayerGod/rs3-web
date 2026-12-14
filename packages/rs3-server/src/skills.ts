import { RS3_SKILLS } from "../../rs3-formats/src/itemStats.ts";
import type { ServerPacket } from "../../rs3-protocol/src/index.ts";
import { combatLevel } from "../../rs3-mechanics/src/combat.ts";
import { tenths } from "../../rs3-mechanics/src/maths.ts";
import { addXp, levelOf, xpForLevel, type Skill } from "../../rs3-mechanics/src/xp.ts";

export type { Skill };
export const nameOf = (skill: Skill) => skill[0].toUpperCase() + skill.slice(1);
const CONSTITUTION_START = 10;

/** What is kept of them: experience in tenths, and how far levels are above or below normal. */
export interface SavedSkills { xp: Record<string, number>; shifts: Record<string, number> }

/** A player's experience and levels. Invisible levels and more experience are not here but in effects.ts. */
export class Skills {
  /** in tenths */
  private readonly xp = new Map<Skill, number>([["constitution", xpForLevel(CONSTITUTION_START) * 10]]);
  /** levels above (boosted) or below (drained) the base level; none when 0 */
  private readonly shifts = new Map<Skill, number>();
  private readonly send: (packet: ServerPacket) => void;
  private readonly levelUp: (skill: Skill, level: number, gained: number) => void;

  constructor(send: (packet: ServerPacket) => void, levelUp: (skill: Skill, level: number, gained: number) => void) { this.send = send; this.levelUp = levelUp; }

  /** The level that the experience is worth, up to the skill's cap. */
  base(skill: Skill) { return levelOf(skill, this.tenthsIn(skill)); }
  /** The level as the player sees it now, with boosts and drains. This is what most things ask for. */
  level(skill: Skill) { return Math.max(0, this.base(skill) + (this.shifts.get(skill) ?? 0)); }
  /** Experience in points. */
  xpIn(skill: Skill) { return this.tenthsIn(skill) / 10; }
  private tenthsIn(skill: Skill) { return this.xp.get(skill) ?? 0; }

  /** Adds points of experience, rounded down to a tenth. What a player earns by doing something goes through `earn` (effects.ts). */
  addXp(skill: Skill, points: number) {
    const before = this.base(skill);
    this.xp.set(skill, addXp(this.tenthsIn(skill), tenths(points)));
    this.sendSome([skill]);
    const level = this.base(skill);
    if (level > before) this.levelUp(skill, level, level - before);
  }

  /** Raises the visible level to this much above the base, unless it is higher already. */
  boost(skill: Skill, levels: number) { this.shift(skill, Math.max(levels, this.shifts.get(skill) ?? 0)); }
  /** Takes levels off the visible level, also off a boost; it does not get below 0. */
  drain(skill: Skill, levels: number) { this.shift(skill, Math.max(-this.base(skill), (this.shifts.get(skill) ?? 0) - levels)); }
  /** Gives back drained levels, up to the base. */
  restore(skill: Skill, levels: number) { const now = this.shifts.get(skill) ?? 0; if (now < 0) this.shift(skill, Math.min(0, now + levels)); }
  /** Every level that is not normal gets one nearer to it. The world calls this once a minute. */
  settle() { for (const [skill, by] of this.shifts) this.shift(skill, by - Math.sign(by)); }
  private shift(skill: Skill, by: number) {
    if (by) this.shifts.set(skill, by); else this.shifts.delete(skill);
    this.sendSome([skill]);
  }

  get combatLevel() {
    const b = (skill: Skill) => this.base(skill);
    return combatLevel({ attack: b("attack"), strength: b("strength"), magic: b("magic"), ranged: b("ranged"), necromancy: b("necromancy"), defence: b("defence"), constitution: b("constitution"), prayer: b("prayer"), summoning: b("summoning") });
  }

  sendAll() { this.sendSome(RS3_SKILLS); }

  get saved(): SavedSkills { return { xp: Object.fromEntries(RS3_SKILLS.map((skill) => [skill, this.tenthsIn(skill)])), shifts: Object.fromEntries(this.shifts) }; }
  load({ xp, shifts }: SavedSkills) {
    for (const skill of RS3_SKILLS) {
      if (skill in xp) this.xp.set(skill, xp[skill]);
      if (shifts[skill]) this.shifts.set(skill, shifts[skill]);
    }
  }

  /** The client gets the visible level and whole points, and works out the base level itself (docs/mechanics/README.md). */
  private sendSome(skills: readonly Skill[]) {
    this.send({ type: "stats", stats: skills.map((skill) => ({ skill: RS3_SKILLS.indexOf(skill), level: this.level(skill), xp: Math.floor(this.xpIn(skill)) })) });
  }
}
