import { ByteReader, UnknownFormatError } from "./bytes.ts";

/** Identity kit ("idk"): config index 2, group 3, file = kit id. Spec: docs/formats/appearance.md §4. */
export interface IdkType { bodyPart: number; models: number[]; headModels: number[]; recolor: [number, number][]; isCopy: boolean }

export function decodeIdkType(data: Uint8Array): IdkType {
  const r = new ByteReader(data);
  const t: IdkType = { bodyPart: -1, models: [], headModels: [], recolor: [], isCopy: false };
  for (let op = r.u8(); op !== 0; op = r.u8()) {
    switch (op) {
      case 1: t.bodyPart = r.u8(); break;
      case 2: { const n = r.u8(); for (let i = 0; i < n; i++) t.models.push(r.varU32()); break; }
      case 3: t.isCopy = true; break;
      case 40: { const n = r.u8(); for (let i = 0; i < n; i++) t.recolor.push([r.u16(), r.u16()]); break; }
      case 60: case 61: t.headModels.push(r.varU32()); break;
      default: throw new UnknownFormatError("idk", `unknown opcode ${op} at ${r.pos - 1}`);
    }
  }
  if (r.remaining) throw new UnknownFormatError("idk", `${r.remaining} trailing bytes`);
  return t;
}
