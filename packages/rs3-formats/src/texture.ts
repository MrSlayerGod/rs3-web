import { ByteReader, UnknownFormatError } from "./bytes.ts";

/**
 * Texture group (index 52 DDS / 53 PNG, group = texture id): [optional count byte] mipFileCount u8,
 * then per entry u32 size + image file. For index 52 each entry is a complete DDS (with its own mips).
 * Material textures carry a 32px wrap border on mip 0 (see docs/formats/terrain.md).
 */
export interface TextureFiles { kind: "dds" | "png" | "ktx"; images: Uint8Array[]; hadCountByte: boolean }

const MAGIC = { dds: 0x44445320, png: 0x89504e47, ktx: 0xab4b5458 } as const;

export function decodeTextureFiles(data: Uint8Array): TextureFiles {
  for (const lead of [0, 1]) {
    if (data.length < lead + 9) continue;
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const magic = dv.getUint32(lead + 5);
    const kind = (Object.keys(MAGIC) as (keyof typeof MAGIC)[]).find((k) => MAGIC[k] === magic);
    if (!kind) continue;
    const r = new ByteReader(data, lead);
    const n = r.u8();
    const images: Uint8Array[] = [];
    for (let i = 0; i < n; i++) images.push(r.bytes(r.u32()));
    if (r.remaining) throw new UnknownFormatError("texture", `${r.remaining} trailing bytes`);
    return { kind, images, hadCountByte: lead === 1 };
  }
  throw new UnknownFormatError("texture", "no DDS/PNG/KTX image found");
}

export type BlockFormat = "BC1" | "BC2" | "BC3" | "BC4" | "BC5" | "BC7" | "RGBA8";
export interface DdsImage { width: number; height: number; format: BlockFormat; mips: { width: number; height: number; data: Uint8Array }[]; /** mips of all six faces, for a cube map */ faces?: DdsImage["mips"][] }

/** Minimal DDS reader: legacy FourCC (DXT1/3/5, ATI1/2, BC4U/BC5U), DX10 (BC7) and uncompressed RGBA8. */
export function decodeDds(file: Uint8Array): DdsImage {
  const dv = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (dv.getUint32(0) !== MAGIC.dds || dv.getUint32(4, true) !== 124) throw new UnknownFormatError("dds", "bad header");
  const height = dv.getUint32(12, true), width = dv.getUint32(16, true);
  const mipCount = Math.max(1, dv.getUint32(28, true));
  const pfFlags = dv.getUint32(80, true);
  const fourCC = String.fromCharCode(file[84], file[85], file[86], file[87]);
  let offset = 128;
  let format: BlockFormat;
  if (pfFlags & 4) {
    switch (fourCC) {
      case "DXT1": format = "BC1"; break;
      case "DXT3": format = "BC2"; break;
      case "DXT5": format = "BC3"; break;
      case "ATI1": case "BC4U": format = "BC4"; break;
      case "ATI2": case "BC5U": format = "BC5"; break;
      case "DX10": {
        const dxgi = dv.getUint32(128, true);
        offset += 20;
        const map: Record<number, BlockFormat> = { 71: "BC1", 72: "BC1", 74: "BC2", 75: "BC2", 77: "BC3", 78: "BC3", 80: "BC4", 83: "BC5", 98: "BC7", 99: "BC7", 28: "RGBA8", 29: "RGBA8" };
        if (!map[dxgi]) throw new UnknownFormatError("dds", `unsupported DXGI format ${dxgi}`);
        format = map[dxgi];
        break;
      }
      default: throw new UnknownFormatError("dds", `unsupported FourCC ${JSON.stringify(fourCC)}`);
    }
  } else if ((pfFlags & 0x41) && dv.getUint32(88, true) === 32) {
    format = "RGBA8"; // channel order checked by the caller via masks if ever needed
  } else {
    throw new UnknownFormatError("dds", `unsupported pixel format flags 0x${pfFlags.toString(16)}`);
  }
  const blockBytes = format === "BC1" || format === "BC4" ? 8 : 16;
  const cube = (dv.getUint32(112, true) & 0x200) !== 0;
  const faces = Array.from({ length: cube ? 6 : 1 }, () => {
    const mips: DdsImage["mips"] = [];
    let w = width, h = height;
    for (let i = 0; i < mipCount; i++) {
      const size = format === "RGBA8" ? w * h * 4 : Math.max(1, Math.ceil(w / 4)) * Math.max(1, Math.ceil(h / 4)) * blockBytes;
      if (offset + size > file.length) break; // some files omit the smallest mips
      mips.push({ width: w, height: h, data: file.subarray(offset, offset + size) });
      offset += size;
      w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
    }
    return mips;
  });
  return { width, height, format, mips: faces[0], ...(cube ? { faces } : {}) };
}
