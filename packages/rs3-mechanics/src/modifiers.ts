/**
 * What changes a number in a calculation without being part of its formula: equipment, perks, potions, prayers. A modifier
 * says at which stage it works; the formula asks for a stage where the game does. Add a stage when a formula needs one.
 */
export type Stage =
  /** levels that count but are not shown */
  | "invisible level"
  /** both endpoints of a chance, or only the high one, before the level is used */
  | "endpoints" | "high endpoint"
  /** what the chance is multiplied by after that */
  | "chance"
  | "xp"
  /** levels that count for accuracy, or for armour, only */
  | "accuracy level" | "armour level"
  /** a hit, after the chance and before the roll; the percentages of a critical one */
  | "damage" | "critical chance" | "critical damage"
  | "most life points";

/** `share` adds that part of what the number was before this stage: two of 0.05 make 1.1 times, two `times` of 1.05 make 1.1025. */
export type Modifier = { stage: Stage; /** lower ones first; 0 when left out */ order?: number; /** right after this one */ round?: "down" | "up" }
  & ({ add: number } | { share: number } | { times: number });

const ROUND = { down: Math.floor, up: Math.ceil };

/** A number after the modifiers of one stage. They work by `order`, then as they come. */
export function modify(value: number, stage: Stage, modifiers: readonly Modifier[]) {
  let now = value;
  for (const m of modifiers.filter((m) => m.stage === stage).sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
    now = "add" in m ? now + m.add : "share" in m ? now + value * m.share : now * m.times;
    if (m.round) now = ROUND[m.round](now);
  }
  return now;
}
