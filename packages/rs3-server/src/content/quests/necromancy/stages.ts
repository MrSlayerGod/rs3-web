import type { Player } from "../../../player.ts";

// How far somebody is stands in the quest's own varp 10982 and nowhere else, so what is put down for them is worked out from it each
// time they come. CAPTURE_VERIFIED: every value (R13 T866 to T2250).

/** Varbit 53549, each with what has just happened. */
export const Stage = { begun: 5, sword: 10, struck: 15, told: 20, inUm: 25, rasialGone: 30, alone: 35, gathered: 40, tutored: 45, ritual: 50, spirit: 55, well: 60, armed: 65 } as const;
/** What there is to do at the ritual site. Those that Malignius only talks in end with his last word. */
export const Ritual = { arrived: 0, dust: 1, explained: 2, talks: 3, focus: 4, lights: 5, ink: 6, glyphs: 7, repair: 8, ready: 9, perform: 10, done: 11, over: 12 } as const;
/** The same at the Well of Souls. */
export const Well = { look: 0, looking: 1, siphon: 2, trolls: 3, fight: 4, point: 5, chosen: 6, over: 7 } as const;
export const Bit = { ritual: 53550, well: 53551, /** one for each that is dead */ trolls: [53552, 53553], /** the window at the end has been seen */ seen: 53554 } as const;

export const ritualStep = ({ vars }: Player) => vars.bit(Bit.ritual);
export const wellStep = ({ vars }: Player) => vars.bit(Bit.well);
/** Goes on to a step, never back; false for who is there already. */
export function reach({ vars }: Player, part: "ritual" | "well", step: number) {
  if (vars.bit(Bit[part]) >= step) return false;
  vars.setBit(Bit[part], step);
  return true;
}
