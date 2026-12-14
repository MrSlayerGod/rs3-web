/** Components more than this many changes behind are told without looking at what changed [C]. */
const REMEMBERED = 64;

/**
 * What changed of one kind of thing (variables, items, skills…), in order. Everyone who listens keeps the `clock` they
 * have seen, and asks whether something new concerns them.
 */
export class Changes {
  /** goes up with every change */
  clock = 0;
  private readonly recent: number[] = [];

  mark(id: number) { this.recent[this.clock++ % REMEMBERED] = id; }

  /** Whether one of these changed after `seen`; without any named, whether anything did. */
  concern(ids: readonly number[], seen: number): boolean {
    const missed = this.clock - seen;
    if (missed <= 0) return false;
    if (!ids.length || missed > REMEMBERED) return true;
    for (let at = seen; at < this.clock; at++) if (ids.includes(this.recent[at % REMEMBERED])) return true;
    return false;
  }
}
