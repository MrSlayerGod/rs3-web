import { ByteReader, UnknownFormatError } from "./bytes.ts";

/**
 * Sky box config: config index 2, group 29, file = id (the id is environment record @194). Spec:
 * docs/formats/lighting.md §2.3 / §4.8. Opcodes as RSMV's skyboxes.jsonc lists them; the model (op 5) is the sky
 * dome drawn around the camera.
 */
export const SKYBOX_CONFIG_GROUP = 29;

export interface SkyBox {
  /** op 5: sky dome model id, -1 = none */
  model: number;
  /** op 1: low-detail material, -1 = none */
  lowDetailMaterial: number;
  /** op 6: box material, -1 = none */
  boxMaterial: number;
  /** op 4: one byte, meaning unknown */
  flag4?: number;
}

export function decodeSkyBox(data: Uint8Array): SkyBox {
  const r = new ByteReader(data);
  const t: SkyBox = { model: -1, lowDetailMaterial: -1, boxMaterial: -1 };
  for (let op = r.u8(); op !== 0; op = r.u8()) {
    switch (op) {
      case 1: t.lowDetailMaterial = r.u16(); break;
      case 4: t.flag4 = r.u8(); break;
      case 5: t.model = r.varU32(); break;
      case 6: t.boxMaterial = r.u16(); break;
      default: throw new UnknownFormatError("skybox", `unknown opcode ${op}`);
    }
  }
  if (r.pos !== data.length) throw new UnknownFormatError("skybox", `${data.length - r.pos} trailing bytes`);
  return t;
}
