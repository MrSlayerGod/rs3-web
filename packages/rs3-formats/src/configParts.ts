// What several kinds of config have in common.
import { UnknownFormatError, type ByteReader } from "./bytes.ts";

/** Values of a config by param number (index 2, group 11 says what each is for). */
export type Params = Record<number, number | string>;

/** Opcode 249 of every config that has params. */
export function readParams(r: ByteReader, params: Params = {}): Params {
  for (let n = r.u8(); n > 0; n--) {
    const kind = r.u8(), key = r.u24();
    if (kind > 1) throw new UnknownFormatError("param", `kind ${kind} of ${key}`);
    params[key] = kind === 1 ? r.cstring() : r.i32();
  }
  return params;
}

/** Menu options 1 to 5 as they are shown: null where there is none or the config hides it. */
export const menuOptions = (options: (string | null | undefined)[] = []): (string | null)[] =>
  Array.from({ length: 5 }, (_, i) => { const option = options[i]; return option && option.toLowerCase() !== "hidden" ? option : null; });

/** What a loc or NPC can look like by the value of a variable. Nothing uses it yet; read so that what follows is found. */
export function readMorphSet(r: ByteReader, build: number) {
  const raw: Record<string, unknown> = { a: r.u16(), varbit: build >= 950 ? r.u24() : r.u16(), varp: r.u16() };
  const flags = r.u8();
  const block = (entry: () => unknown) => Array.from({ length: r.u8() }, () => ({ value: r.u8(), entries: Array.from({ length: r.u8() }, entry) }));
  if (flags & 1) raw.models = block(() => [r.u16(), r.u16(), r.varU32(), ...Array.from({ length: r.u8() }, () => r.u8())]);
  if (flags & 2) raw.heads = block(() => [r.u16(), r.u16(), r.varU32()]);
  if (flags & 4) raw.retex = block(() => [r.u16(), r.u16(), r.u16(), r.u16()]);
  if (flags & 8) raw.recol = block(() => [r.u16(), r.u16(), r.u16(), r.u16()]);
  if (flags & 16) raw.retint = block(() => [r.u16(), r.u16(), r.u32()]);
  if (flags & ~31) throw new UnknownFormatError("morph set", `flags 0x${flags.toString(16)}`);
  raw.default = r.u16();
  return raw;
}
