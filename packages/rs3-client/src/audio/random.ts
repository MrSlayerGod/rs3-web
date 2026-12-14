export const pick = <T>(from: readonly T[]): T => from[Math.floor(Math.random() * from.length)];
/** A whole number, both ends included. */
export const pickBetween = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));
