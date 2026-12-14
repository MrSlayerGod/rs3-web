import { ByteReader, UnknownFormatError } from "./bytes.ts";

/** Enum config: index 17, group id >> 8, file id & 255. Opcodes from RSMV's enums table (described, not copied). */
export interface EnumType { keyType?: number; valueType?: number; defaultString?: string; defaultInt?: number; values: Map<number, number | string>; flags: number[] }

export function decodeEnumType(data: Uint8Array): EnumType {
  const r = new ByteReader(data);
  const t: EnumType = { values: new Map(), flags: [] };
  for (let op = r.u8(); op !== 0; op = r.u8()) {
    switch (op) {
      case 1: case 101: t.keyType = r.u8(); break;
      case 2: case 102: t.valueType = r.u8(); break;
      case 3: t.defaultString = r.cstring(); break;
      case 4: t.defaultInt = r.i32(); break;
      case 5: { const n = r.u16(); for (let i = 0; i < n; i++) { const k = r.i32(); t.values.set(k, r.cstring()); } break; }
      case 6: { const n = r.u16(); for (let i = 0; i < n; i++) { const k = r.i32(); t.values.set(k, r.i32()); } break; }
      case 7: { r.u16(); const n = r.u16(); for (let i = 0; i < n; i++) { const k = r.u16(); t.values.set(k, r.cstring()); } break; }
      case 8: { r.u16(); const n = r.u16(); for (let i = 0; i < n; i++) { const k = r.u16(); t.values.set(k, r.i32()); } break; }
      case 131: case 209: t.flags.push(op); break;
      default: throw new UnknownFormatError("enum", `unknown opcode ${op} at ${r.pos - 1}`);
    }
  }
  if (r.remaining) throw new UnknownFormatError("enum", `${r.remaining} trailing bytes`);
  return t;
}
