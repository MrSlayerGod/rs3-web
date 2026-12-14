import type { ByteReader } from "./bytes.ts";

/** The player's variables: some things look different, or are not there, depending on them. */
export interface GameVars { varp(id: number): number; varbit(id: number): number }

/**
 * Something that shows another of its kind, picked by a player variable: the one of `ids` at that value, else
 * `otherwise`. -1 stands for nothing; only one of `varbit` and `varp` is set.
 */
export interface Morph { varbit: number; varp: number; ids: number[]; otherwise: number }

/** What it shows now; -1 for nothing. */
export function shownId({ varbit, varp, ids, otherwise }: Morph, vars: GameVars): number {
  const id = ids[varbit >= 0 ? vars.varbit(varbit) : vars.varp(varp)] ?? -1;
  return id >= 0 ? id : otherwise;
}
/** For a new player, whose variables are 0. */
export const NO_VARS: GameVars = { varp: () => 0, varbit: () => 0 };

/** The opcodes that tell what something shows; `readId` gives -1 for nothing. Newer ones have room for more varbits. */
export function readMorph(r: ByteReader, build: number, readId: () => number, { wideVarbit, withOtherwise }: { wideVarbit: boolean; withOtherwise: boolean }): Morph {
  const varbit = wideVarbit ? r.u24() : r.u16(), varp = r.u16(), otherwise = withOtherwise ? readId() : -1;
  const ids = Array.from({ length: (build >= 910 ? r.varU16() : r.u8()) + 1 }, readId);
  return { varbit: varbit === (wideVarbit ? 0xffffff : 0xffff) ? -1 : varbit, varp: varp === 0xffff ? -1 : varp, otherwise, ids };
}
