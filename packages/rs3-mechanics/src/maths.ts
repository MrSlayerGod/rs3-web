/** Gives a number from 0 up to, but not, 1; tests choose their own. */
export type Random = () => number;

/** Whole division that rounds down, also below zero. */
export const floorDiv = (a: number, b: number) => Math.floor(a / b);
export const clamp = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value));
/** A whole number from `least` up to and including `most`, each as likely. */
export const between = (least: number, most: number, random: Random = Math.random) => least + Math.floor(random() * (most - least + 1));
/** Rounds down to a whole number; what binary fractions lose (9.6 × 92 + 0.8 = 883.999...) does not count. */
export const down = (value: number) => Math.floor(value + 1e-6);
/** Rounds down to a tenth, given in tenths; what binary fractions lose (0.7 × 10 = 6.999...) does not count. */
export const tenths = (value: number) => Math.floor(value * 10 + 1e-6);
