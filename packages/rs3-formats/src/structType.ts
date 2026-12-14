import { ByteReader, UnknownFormatError } from "./bytes.ts";
import { readParams, type Params } from "./configParts.ts";

/** Struct config: index 22, group id >> 5, file id & 31. Only params (op 249). */
export function decodeStructType(data: Uint8Array): Params {
  const r = new ByteReader(data), params: Params = {};
  for (let op = r.u8(); op !== 0; op = r.u8()) {
    if (op !== 249) throw new UnknownFormatError("struct", `unknown opcode ${op} at ${r.pos - 1}`);
    readParams(r, params);
  }
  if (r.remaining) throw new UnknownFormatError("struct", `${r.remaining} trailing bytes`);
  return params;
}
