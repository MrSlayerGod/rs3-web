/**
 * What following the time sprite does to excavating, revision 952. DOCUMENTED (spec 10.1). How much progress, and which
 * chance of a material, all this works on is UNRESOLVED; Mining's numbers have nothing to do with it.
 */
export const FULL_FOCUS = 100;
const FOCUS_AFTER = 60;
const PRECISION: readonly (readonly [level: number, times: number])[] = [[101, 5], [82, 4], [43, 3], [1, 2]];

export interface Excavation { /** what experience and precision are multiplied by */ xp: number; precision: number; /** a material for certain */ material: boolean; focus: number }
/**
 * One excavation with a share of focus in percent, at an Archaeology level. DERIVED: that full focus keeps the experience
 * of 40%, and that its precision takes the place of the +10% instead of coming on top of it.
 */
export function excavation(focus: number, level: number): Excavation {
  const xp = focus >= 40 ? 1.2 : focus >= 1 ? 1.1 : 1;
  if (focus >= FULL_FOCUS) return { xp, precision: PRECISION.find(([from]) => level >= from)![1], material: true, focus: FOCUS_AFTER };
  return { xp, precision: focus >= 40 ? 1.1 : 1, material: false, focus };
}
