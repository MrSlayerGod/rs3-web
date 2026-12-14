import { ByteReader } from "../../rs3-formats/src/bytes.ts";

/** Param definitions live in config index 2, group 11, one file per param ID. */
export const PARAM_CONFIG_GROUP = 11;

export type ParamType = { type?: number; defaultInt?: number; defaultString?: string; autoDisable: boolean };

/**
 * [C] Opcodes seen in build 952.1: 101 type (smart), 2 default int, 5 default string,
 * 4 a flag without payload. Layout cross-checked with [V src/opcodes/params.jsonc:1-9]
 * and the raw bytes of param 6589 (65 1a 02 ffffffff 00).
 */
export function decodeParamType(bytes: Uint8Array): ParamType {
  const reader = new ByteReader(bytes);
  const result: ParamType = { autoDisable: false };
  for (let op; (op = reader.u8()) !== 0;) {
    if (op === 101) { const first = reader.u8(); result.type = first < 128 ? first : ((first - 128) << 8) | reader.u8(); }
    else if (op === 2) result.defaultInt = reader.i32();
    else if (op === 5) result.defaultString = reader.cstring();
    else if (op === 4) result.autoDisable = true;
    else throw new Error(`Unknown param opcode ${op}`);
  }
  if (reader.remaining) throw new Error("Trailing param bytes");
  return result;
}
