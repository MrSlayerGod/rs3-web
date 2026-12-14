import { ByteReader, UnknownFormatError } from "./bytes.ts";

/** Container config ("inv"): index 2, group 5, one file per container: the backpack, the bank, the stock of a shop... */
export const CONTAINER_CONFIG_GROUP = 5;
/** `stock`: what a shop has of each item by itself, in the order of its slots; 0 of those it only buys. Empty for other containers. */
export interface ContainerType { size: number; stock: { id: number; amount: number }[] }

/** [C] Every one of the 958 files of 952.1 decodes to its last byte. Field 24, without a value, is on nine, among them the offer in a trade (90): UNRESOLVED what for. */
export function decodeContainerType(data: Uint8Array): ContainerType {
  const r = new ByteReader(data), t: ContainerType = { size: 0, stock: [] };
  for (let op = r.u8(); op !== 0; op = r.u8()) {
    if (op === 2) t.size = r.u16();
    else if (op === 21) t.stock = Array.from({ length: r.u8() }, () => ({ id: r.u24(), amount: r.u16() }));
    else if (op !== 24) throw new UnknownFormatError("container", `unknown opcode ${op} at ${r.pos - 1}`);
  }
  if (r.remaining) throw new UnknownFormatError("container", `${r.remaining} trailing bytes`);
  return t;
}
