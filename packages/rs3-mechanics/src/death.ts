/** What a death costs, revision 952. DOCUMENTED: wiki "Death (mechanic)" revision 37293261 and "Gravestone" revision 37283588; client scripts 11467 and 11469 count the same. */

/** Stacks that stay with who dies: the dearest ones. */
export const PROTECTED = 3;
/** Parts in a thousand of its worth that Death asks for a stack, or for one that has been waiting since the death before, and the least. */
const FEE = 1, OVERFLOW_FEE = 10, LEAST_FEE = 100;
export const reclaimFee = (worth: number, waited = false) => Math.max(LEAST_FEE, Math.floor((worth * (waited ? OVERFLOW_FEE : FEE)) / 1000));

/** Ticks until the plainest gravestone collapses: 1 minute and 45 seconds, param 356 of its NPC. */
export const GRAVE_TICKS = 175;

/** A stack that someone had with them: `price` is that of one, `always` whether it is of the kind that nobody loses. */
export interface Stack { price: number; amount: number; always: boolean }
/** Which of their stacks they lose; of equal worth the first one stays. */
export function lostAtDeath<S extends Stack>(stacks: readonly S[]): S[] {
  const dearest = stacks.filter((s) => !s.always).sort((a, b) => b.price * b.amount - a.price * a.amount);
  const lost = new Set(dearest.slice(PROTECTED));
  return stacks.filter((s) => lost.has(s));
}
