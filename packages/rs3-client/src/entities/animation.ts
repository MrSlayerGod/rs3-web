import type { BasType } from "../../../rs3-formats/src/basType.ts";

/** An animation as far as its timing goes; the renderer knows what it looks like. */
export interface Sequence {
  id: number;
  ms: number;
  /** how much of its end is played again and again, 0 when it plays once, and how many times it plays at most */
  repeatedMs: number; plays: number;
  /** one with a lower priority does not interrupt it */
  priority: number;
  stopsWhenWalking: boolean;
  /** whether being started while it plays already starts it over */
  restarts: boolean;
  /** items held only while it plays, such as a pickaxe; NO_ITEM empties the hand */
  offHand?: number; mainHand?: number;
}
export const NO_ITEM = 0xffff;
export interface Pose { seq: number; ms: number }

/** How far an animation is `ms` after it started; null when it is over. `forever` repeats it whole if it has no part to repeat. */
export function timeIn({ ms: length, repeatedMs, plays }: Sequence, ms: number, forever = false): number | null {
  if (ms < length) return ms;
  const part = repeatedMs || (forever ? length : 0);
  if (!part || (!forever && Math.floor((ms - length) / part) + 2 > plays)) return null;
  return length - part + ((ms - length) % part);
}

/** Which way someone goes, seen from where they look. */
export type Going = "still" | "turning" | "forward" | "back" | "left" | "right";

/** The animation someone stands or moves with. */
export function stanceSequence(stance: BasType, going: Going, running: boolean): number {
  const walk = stance.walk >= 0 ? stance.walk : stance.stand;
  switch (going) {
    case "still": return pickStand(stance, Math.random());
    case "turning": return stance.turnA >= 0 ? stance.turnA : walk;
    case "back": return running && stance.runBack >= 0 ? stance.runBack : stance.walkBack >= 0 ? stance.walkBack : walk;
    case "left": return stance.walkLeft >= 0 ? stance.walkLeft : walk;
    case "right": return stance.walkRight >= 0 ? stance.walkRight : walk;
    case "forward": return running && stance.run >= 0 ? stance.run : walk;
  }
}
/** One of the ways to stand, by their weights; `chance` from 0 to 1. */
export function pickStand({ stand, standVariants }: BasType, chance: number): number {
  const variants = standVariants.filter((v) => v.seq >= 0);
  let left = chance * variants.reduce((sum, v) => sum + v.weight, 0);
  return variants.find((v) => (left -= v.weight) < 0)?.seq ?? variants[0]?.seq ?? stand;
}

type Sequences = { get(id: number): Sequence | null | undefined };

/** Plays someone's animations: what the server asks for, over how they stand or walk. */
export class Animator {
  private readonly sequences: Sequences;
  private action: { id: number; wait: number; spent: number } | null = null;
  private standing: { id: number; spent: number; going: Going; running: boolean; stance: BasType } | null = null;

  constructor(sequences: Sequences) { this.sequences = sequences; }

  /** Play an animation after a while; -1 stops what is playing. */
  play(id: number, delayMs: number) {
    if (id < 0) { this.action = null; return; }
    const now = this.action && this.sequences.get(this.action.id), next = this.sequences.get(id);
    if (this.action && now && next) {
      if (next.priority < now.priority) return;
      if (next.id === now.id && !next.restarts) return;
    }
    this.action = { id, wait: delayMs, spent: 0 };
  }

  /** The action being played. */
  get playing(): Sequence | null { return this.action && this.action.wait <= 0 ? this.sequences.get(this.action.id) ?? null : null; }

  /** `isLoaded` says whether an animation can be drawn already. */
  update(passedMs: number, stance: BasType | null | undefined, going: Going, running: boolean, isLoaded = (_sequence: number) => true): Pose | undefined {
    const walking = going !== "still" && going !== "turning";
    if (this.action && this.action.wait > 0) this.action.wait -= passedMs;
    else if (this.action) {
      const sequence = this.sequences.get(this.action.id);
      if (sequence && isLoaded(sequence.id)) this.action.spent += passedMs; // else a short one would be over before it is seen for the first time
      if (sequence === null || (sequence && ((walking && sequence.stopsWhenWalking) || timeIn(sequence, this.action.spent) === null))) this.action = null;
      else if (sequence) return { seq: sequence.id, ms: timeIn(sequence, this.action.spent)! };
    }
    if (!stance) return undefined;
    if (!this.standing || this.standing.going !== going || this.standing.running !== running || this.standing.stance !== stance) {
      this.standing = { id: stanceSequence(stance, going, running), spent: 0, going, running, stance };
    } else this.standing.spent += passedMs;
    const sequence = this.sequences.get(this.standing.id);
    if (!sequence) return undefined;
    // every time round, someone who stands may go on to another way of standing
    if (going === "still" && this.standing.spent >= sequence.ms && !sequence.repeatedMs) this.standing = { ...this.standing, id: pickStand(stance, Math.random()), spent: this.standing.spent % sequence.ms };
    const at = this.sequences.get(this.standing.id);
    return at ? { seq: at.id, ms: timeIn(at, this.standing.spent, true)! } : undefined;
  }
}
