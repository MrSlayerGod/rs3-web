import type { CombatClass } from "../../../rs3-formats/src/itemStats.ts";
import { definitions } from "../definitions.ts";
import type { GameData } from "../gameData.ts";
import type { Loadout } from "./loadout.ts";

/** The kinds of ability, as the game numbers them. */
export const Kind = { attack: 0, basic: 1, enhanced: 2, threshold: 3, ultimate: 4 } as const;
type Percent = [least: number, most: number];
/** A record of data/rs3/mechanics/abilities.json, which says what each field is. */
interface Definition { ability: number; name: string; hits: Percent[]; twoWeapons?: Percent[]; bloodlusted?: Percent[]; first?: number; bloodlust?: number; necrosis?: number; critical?: { chance: number; damage: number }; self?: number; flights?: Flight[]; lands?: Landing }
/** How what is shot flies, in 20 ms and heights above the ground. */
export interface Flight { start: number; end: number; fromHeight: number; toHeight: number; progress: number }
/** What lights up on the target: its slot, and when, in 20 ms from the swing. It is on the ground. */
interface Landing { slot: number; delay: number }

/** What a player can do to a target. Numbers are ticks and, for `cost` and `gain`, thousandths of full adrenaline. */
export interface Ability extends Definition {
  style: CombatClass; kind: number;
  /** the level of its skill it needs; `needs` the way of holding weapons */
  level: number; needs: Loadout["form"] | undefined;
  cost: number; gain: number; cooldown: number;
  /** ticks between its hits, and how long it keeps the player at it; both 0 unless it is channelled */
  every: number; channel: number; movesWhileChannelling: boolean;
  /** by itself only when the player picks it, never by Revolution */
  byHand: boolean;
}

/** Params of an ability's struct. */
const Param = { name: 2794, cooldown: 2796, cost: 2798, kind: 2799, gain: 2800, book: 2806, level: 2807, twoWeapons: 2811, twoHanded: 2812, byHand: 6528, every: 8884, repeats: 8885, moves: 9087 };
/** The numbers of the books (param 2806), the config enums with the abilities in them, and each style's basic attack. The action bar numbers the books in its own way (autoBar.ts). */
const BOOKS: Record<number, CombatClass | undefined> = { 1: "melee", 3: "ranged", 4: "magic", 29: "necromancy" };
export const BOOK_LISTS: Record<CombatClass | "defence" | "constitution", number> = { melee: 10147, ranged: 6738, magic: 6740, necromancy: 16973, defence: 6736, constitution: 6737 };
export const BASIC_ATTACK: Record<CombatClass, number> = { melee: 49531, ranged: 52795, magic: 52777, necromancy: 48293 };
/** Adrenaline of a basic attack, which has no number for it in the cache. CAPTURE_VERIFIED: 90, T687. */
const BASIC_GAIN = 90;

const known = new Map(definitions<Definition>("mechanics/abilities").map((d) => [d.ability, d]));

/** An ability by its config struct; undefined for one whose effect nobody has written down, which must be refused. */
export function abilityOf(data: GameData, struct: number): Ability | undefined {
  const definition = known.get(struct), params = data.struct(struct);
  if (!definition || !params) return undefined;
  const param = (id: number) => Number(params[id] ?? 0), kind = param(Param.kind), every = param(Param.every);
  return {
    ...definition, name: String(params[Param.name]), style: BOOKS[param(Param.book)]!, kind,
    level: param(Param.level) || 1, needs: params[Param.twoWeapons] ? "two weapons" : params[Param.twoHanded] ? "two hands" : undefined,
    cost: param(Param.cost), gain: kind === Kind.attack ? BASIC_GAIN : param(Param.gain), cooldown: param(Param.cooldown),
    every, channel: every && every * param(Param.repeats) + 1, movesWhileChannelling: param(Param.moves) === 1, byHand: param(Param.byHand) === 1,
  };
}
