import { Index } from "./archive.ts";
import { decodeEnumType } from "./enumType.ts";
import { SLOT_COUNT, WearSlot, type PlayerLook } from "./playerLook.ts";
import { decodeStructType } from "./structType.ts";

/**
 * Making a character (interface 1420): what there is to choose for each part, in the order the screen shows it.
 * The lists are the ones the screen's own script 7869 reads; docs/formats/appearance.md §5.6.
 */
export interface PlayerDesign {
  female: boolean;
  /** identity kits */
  hair: number; beard: number; torso: number; arms: number; hands: number; legs: number; feet: number;
  /** palette indices, as in PlayerLook */
  colours: PlayerLook["colours"];
}
export type DesignPart = "hair" | "beard" | "torso" | "legs" | "feet";
export type DesignColour = keyof PlayerLook["colours"];

export interface DesignChoices {
  /** Kits to choose from; a beard is only for men. */
  kits(part: DesignPart, female: boolean): number[];
  /** Palette indices to choose from. */
  colours(of: DesignColour): number[];
}

/** Lists of kits: [male, female]. The hair lists hold structs that name the kit; the others hold kits. */
const KIT_ENUMS: Record<DesignPart, [number, number?]> = { hair: [3304, 3302], beard: [3307], torso: [3287, 3299], legs: [3289, 3301], feet: [3290, 3293] };
const HAIR_KIT_PARAM = 788;
/** [palette indices in their own order, which of those are shown] */
const COLOUR_ENUMS: Record<DesignColour, [number, number]> = { hair: [2345, 7723], body: [3282, 7721], legs: [3282, 7721], feet: [3297, 7722], skin: [748, 7724] };

/** `file` gives one config of an index (enums, structs). */
export function designChoices(file: (index: number, id: number) => Uint8Array | undefined): DesignChoices {
  const numbers = (id: number) => [...decodeEnumType(file(Index.Enums, id)!).values].sort(([a], [b]) => a - b).map(([, value]) => Number(value));
  return {
    kits(part, female) {
      const id = KIT_ENUMS[part][Number(female)];
      if (id === undefined) return [];
      return part === "hair" ? numbers(id).map((hair) => Number(decodeStructType(file(Index.Structs, hair)!)[HAIR_KIT_PARAM])) : numbers(id);
    },
    colours(of) {
      const [order, shown] = COLOUR_ENUMS[of].map(numbers);
      return shown.map((index) => order[index]);
    },
  };
}

/** The first kit of each part; for women that is a guess, the recording has no woman in it. */
const FIRST_KITS = { male: { hair: 0, beard: 10, torso: 18, arms: 26, hands: 34, legs: 36, feet: 42 }, female: { hair: 45, beard: -1, torso: 56, arms: 61, hands: 67, legs: 70, feet: 79 } };
/** What the live game starts a new character with. */
export const NEW_DESIGN: PlayerDesign = { female: false, ...FIRST_KITS.male, colours: { hair: 0, body: 0, legs: 0, feet: 199, skin: 0 } };

export const withKit = (design: PlayerDesign, part: DesignPart, kit: number): PlayerDesign => ({ ...design, [part]: kit });
export const withColour = (design: PlayerDesign, of: DesignColour, colour: number): PlayerDesign => ({ ...design, colours: { ...design.colours, [of]: colour } });

const partsOf = (female: boolean): DesignPart[] => (female ? ["hair", "torso", "legs", "feet"] : ["hair", "beard", "torso", "legs", "feet"]);

/** The same colours on the other body. */
export function withGender(design: PlayerDesign, female: boolean): PlayerDesign {
  return design.female === female ? design : { ...design, female, ...(female ? FIRST_KITS.female : FIRST_KITS.male) };
}

/** `pick` gives a whole number from 0 up to but not including its argument. */
export function randomDesign(design: PlayerDesign, choices: DesignChoices, pick: (count: number) => number): PlayerDesign {
  const one = (from: number[]) => from[pick(from.length)];
  const dressed = partsOf(design.female).reduce((d, part) => withKit(d, part, one(choices.kits(part, design.female))), design);
  return (["hair", "body", "legs", "feet", "skin"] as const).reduce((d, of) => withColour(d, of, one(choices.colours(of))), dressed);
}

export function lookOfDesign({ female, hair, beard, torso, arms, hands, legs, feet, colours }: PlayerDesign): PlayerLook {
  const slots: PlayerLook["slots"] = new Array(SLOT_COUNT).fill(null);
  const kits: [number, number][] = [[WearSlot.Hair, hair], [WearSlot.Body, torso], [WearSlot.Arms, arms], [WearSlot.Hands, hands], [WearSlot.Legs, legs], [WearSlot.Feet, feet]];
  if (!female) kits.push([WearSlot.Beard, beard]);
  for (const [slot, kit] of kits) slots[slot] = { kit };
  return { female, slots, colours };
}

/** What a player wears who has not made a character. */
export const defaultLook = (female = false) => lookOfDesign(withGender(NEW_DESIGN, female));
