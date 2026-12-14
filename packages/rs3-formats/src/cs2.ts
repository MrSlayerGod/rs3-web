import { ByteReader, UnknownFormatError } from "./bytes.ts";

/**
 * CS2 (ClientScript) framing decoder for RS3 (NXT), JS5 index 12.
 *
 * This frames a script into its instructions + trailer metadata; it does not
 * execute it (that is the VM's job). The byte layout is documented in
 * docs/formats/cs2.md and was verified against the retail client and
 * cross-checked against zwyz/rs3-cache. Operand widths are a function of the
 * opcode's *role*; the per-build opcode table (number -> name + encoding) is
 * build-specific, third-party-derived data and is injected by the caller
 * (see `opcodeTableFromEntries`) rather than baked into this clean-room code.
 *
 * Layout (cache revision >= 950):
 *   [ name: NUL-terminated CP1252, or a single 0 byte for an unnamed script ]
 *   [ instructions: u16 opcode + operand-by-role, up to headerPos ]
 *   [ header @ headerPos = length - lastU16 - 18:
 *       i32 instruction count; u16 x3 local (int,obj,long); u16 x3 arg (int,obj,long);
 *       u8 switch-table count; per table: u16 case count, then i32 value + i32 offset per case ]
 *   [ u16 lastU16 @ length-2 (size of the switch region) ]
 * All multi-byte reads are big-endian.
 */

/** Per-opcode operand encoding, as produced by the project's opcode extractor. */
export type Cs2Enc = "int32" | "u8" | "typed_const" | "var" | "varbit";
export interface Cs2OpInfo { name: string; enc: Cs2Enc }
/** opcode number -> info, for the exact cache build the script came from. */
export type Cs2OpcodeTable = ReadonlyMap<number, Cs2OpInfo>;

export type Cs2Operand =
  | { kind: "int"; value: number }
  | { kind: "long"; value: bigint }
  | { kind: "string"; value: string }
  | { kind: "byte"; value: number }
  | { kind: "var"; domain: number; id: number; write: boolean }
  | { kind: "varbit"; id: number; write: boolean }
  | { kind: "branch"; offset: number; target: number }
  | { kind: "switch"; table: number };

export interface Cs2Instruction { index: number; opcode: number; name: string; operand: Cs2Operand }
export interface Cs2SwitchCase { value: number; offset: number }
export interface Cs2Script {
  name: string | null;
  localCounts: { int: number; obj: number; long: number };
  argCounts: { int: number; obj: number; long: number };
  instructions: Cs2Instruction[];
  /** One list of cases per switch table, indexed by a `switch` operand's `table`. */
  switches: Cs2SwitchCase[][];
}

const isBranch = (name: string) => name === "branch" || name.startsWith("branch_") || name.startsWith("long_branch");

/**
 * Read one instruction's operand. Width follows the opcode role:
 * int/branch/switch/locals/gosub/array ops = 4 bytes; push_long_constant = 8;
 * push_constant_string = 1-byte tag then int|long|string; var/varbit = 4 bytes
 * of structured id; everything else = a single byte.
 */
function readOperand(r: ByteReader, info: Cs2OpInfo, index: number): Cs2Operand {
  // push_long_constant carries a full 8-byte value; the extractor marks it int32
  // (4) since the client reads it through the generic wide path, so override by name.
  if (info.name === "push_long_constant") return { kind: "long", value: r.i64() };
  switch (info.enc) {
    case "int32": {
      const v = r.i32();
      if (isBranch(info.name)) return { kind: "branch", offset: v, target: index + 1 + v };
      if (info.name === "switch") return { kind: "switch", table: v };
      return { kind: "int", value: v };
    }
    case "typed_const": {
      const tag = r.u8();
      if (tag === 0) return { kind: "int", value: r.i32() };
      if (tag === 1) return { kind: "long", value: r.i64() };
      if (tag === 2) return { kind: "string", value: r.cstring() };
      throw new UnknownFormatError("cs2", `push_constant_string tag ${tag} at ${r.pos - 1}`);
    }
    case "var": return { kind: "var", domain: r.u8(), id: r.u16(), write: r.u8() === 1 };
    case "varbit": return { kind: "varbit", id: r.u24(), write: r.u8() === 1 };
    case "u8": return { kind: "byte", value: r.u8() };
  }
}

/** Frame a raw index-12 script group. Throws on any structural inconsistency. */
export function decodeScript(data: Uint8Array, table: Cs2OpcodeTable): Cs2Script {
  if (data.length < 2) throw new UnknownFormatError("cs2", `script too short (${data.length} bytes)`);
  const r = new ByteReader(data);

  // Leading script name (a lone 0 byte means unnamed).
  let name: string | null;
  if (data[0] === 0) { r.pos = 1; name = null; }
  else name = r.cstring();

  const lastU16 = r.dv.getUint16(data.length - 2);
  const headerPos = data.length - lastU16 - 18;
  if (headerPos < r.pos || headerPos > data.length - 2)
    throw new UnknownFormatError("cs2", `header position ${headerPos} out of range (len ${data.length}, name ends ${r.pos})`);

  const instructions: Cs2Instruction[] = [];
  while (r.pos < headerPos) {
    const index = instructions.length;
    const at = r.pos;
    const opcode = r.u16();
    const info = table.get(opcode);
    if (!info) throw new UnknownFormatError("cs2", `unknown opcode ${opcode} at ${at}`);
    instructions.push({ index, opcode, name: info.name, operand: readOperand(r, info, index) });
  }
  if (r.pos !== headerPos)
    throw new UnknownFormatError("cs2", `last instruction overran header (at ${r.pos}, header ${headerPos})`);

  const instructionCount = r.i32();
  const localCounts = { int: r.u16(), obj: r.u16(), long: r.u16() };
  const argCounts = { int: r.u16(), obj: r.u16(), long: r.u16() };
  const switchCount = r.u8();
  const switches: Cs2SwitchCase[][] = [];
  for (let s = 0; s < switchCount; s++) {
    const n = r.u16();
    const cases: Cs2SwitchCase[] = [];
    for (let c = 0; c < n; c++) cases.push({ value: r.i32(), offset: r.i32() });
    switches.push(cases);
  }
  if (r.pos !== data.length - 2)
    throw new UnknownFormatError("cs2", `switch region ended at ${r.pos}, expected ${data.length - 2}`);
  if (instructionCount !== instructions.length)
    throw new UnknownFormatError("cs2", `declared ${instructionCount} instructions, framed ${instructions.length}`);

  return { name, localCounts, argCounts, instructions, switches };
}

/** Build an opcode table from extractor entries (data/rs3/cs2-opcodes-952.json `opcodes`). */
export function opcodeTableFromEntries(entries: Iterable<{ op: number; name: string; enc: Cs2Enc }>): Cs2OpcodeTable {
  const m = new Map<number, Cs2OpInfo>();
  for (const e of entries) m.set(e.op, { name: e.name, enc: e.enc });
  return m;
}

/** Human-readable listing for development. */
export function disassemble(s: Cs2Script): string {
  const op = (o: Cs2Operand): string => {
    switch (o.kind) {
      case "int": return String(o.value);
      case "long": return `${o.value}L`;
      case "string": return JSON.stringify(o.value);
      case "byte": return String(o.value);
      case "var": return `var(${o.domain}:${o.id})${o.write ? " <-" : ""}`;
      case "varbit": return `varbit(${o.id})${o.write ? " <-" : ""}`;
      case "branch": return `-> ${o.target}`;
      case "switch": return `switch#${o.table}`;
    }
  };
  const head = `${s.name ?? "<unnamed>"}  locals(${s.localCounts.int},${s.localCounts.obj},${s.localCounts.long}) `
    + `args(${s.argCounts.int},${s.argCounts.obj},${s.argCounts.long})`;
  const body = s.instructions.map((i) => `${String(i.index).padStart(4)}  ${i.name} ${op(i.operand)}`.trimEnd());
  return [head, ...body].join("\n");
}
