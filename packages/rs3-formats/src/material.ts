import { ByteReader, UnknownFormatError } from "./bytes.ts";

/**
 * RS3 material (index 26, group 0, file = material id), version >= 1 layout (build 950).
 * Only fields with known meaning get names; the rest are kept raw so nothing is silently interpreted.
 */
export interface MaterialTex { sizeLog: number; texture: number }  // the picture is 64 << sizeLog pixels wide, the file wider when it has a wrap border
export interface Material {
  /** v0 only: texture repeat flags (bit 0 = repeat U?, bit 1 = repeat V?, inferred) and base colour. */
  textureRepeat?: number; baseColor?: number; baseColorFraction?: number; brightness?: number;
  /** v0 lighting (docs/formats/models.md §5); lightingType 1 = highlights x 5, 6 = unlit */
  specularExponent?: number; lightingType?: number; reflectsEnvironment?: boolean;
  /** v1 and later (defaults where absent: 1, white, 32, 5, 0.03, 1) */
  vertexColourAmount?: number; emissiveColour?: number; emissiveScale?: number; fresnelExponent?: number; nonMetalSpecular?: number; roughnessMultiplier?: number;
  version: number; flags: number;
  /** normal: red = glow, green = y, alpha = x; compound: red = metalness, green = roughness */
  diffuse?: MaterialTex; normal?: MaterialTex; compound?: MaterialTex;
  /** uvAnim: texture repeats per second = raw x 127 / 32767 / 64 */
  normalScale?: number; uvAnim?: [number, number];
  /** glass and falling water: what is behind shows bent through it. The second number is the index of refraction. */
  refraction?: [number, number, number];
  alphaMode: number; alphaCutoff?: number;
  raw: Record<string, unknown>;
}

const bit = (flags: number, b: number) => (flags >>> b) & 1;

export function decodeMaterial(data: Uint8Array): Material {
  const r = new ByteReader(data);
  const version = r.u8();
  if (version === 0) return decodeMaterialV0(r);
  const flags = r.u32();
  if (flags >>> 23) throw new UnknownFormatError("material", `unknown flag bits 0x${(flags >>> 23).toString(16)}<<23`);
  const raw: Record<string, unknown> = {};
  const tex = (): MaterialTex => ({ sizeLog: r.u8(), texture: r.u32() });
  const m: Material = { version, flags, alphaMode: 0, raw };
  if (bit(flags, 5)) m.diffuse = tex();
  if (bit(flags, 6)) m.normal = tex();
  if (bit(flags, 7)) m.compound = tex();
  if (bit(flags, 18)) raw.refraction = r.u32();
  if (bit(flags, 19)) raw.flag19 = Array.from(r.bytes(20));
  if (bit(flags, 12)) raw.specularScale = r.f32();
  if (bit(flags, 13)) m.normalScale = r.f32();
  if (bit(flags, 14)) m.vertexColourAmount = r.f32();
  if (bit(flags, 15)) m.emissiveColour = r.u32() & 0xffffff;
  if (bit(flags, 6)) m.emissiveScale = r.f32();
  if (bit(flags, 11)) m.refraction = [r.f32(), r.f32(), r.f32()];
  if (bit(flags, 16)) m.fresnelExponent = r.f32();
  if (bit(flags, 17)) m.nonMetalSpecular = r.f32();
  if (bit(flags, 22)) m.roughnessMultiplier = r.f32();
  const uvU = bit(flags, 8) ? r.i16() : 0;
  const uvV = bit(flags, 9) ? r.i16() : 0;
  if (bit(flags, 8) || bit(flags, 9)) m.uvAnim = [uvU, uvV];
  raw.word0901 = r.u16();
  raw.byte0 = r.u8();
  m.alphaMode = r.u8();
  if (m.alphaMode === 1) m.alphaCutoff = r.u8();
  raw.wordFFFF = r.u16();
  raw.endByte = r.u8();
  if (r.remaining) throw new UnknownFormatError("material", `${r.remaining} trailing bytes (version ${version}, flags 0x${flags.toString(16)})`);
  return m;
}

/**
 * Version-0 layout (most floor and older materials). Field meanings beyond the texture ids, alpha and
 * UV animation are unknown and kept raw.
 */
function decodeMaterialV0(r: ByteReader): Material {
  const raw: Record<string, unknown> = {};
  const m: Material = { version: 0, flags: 0, alphaMode: 0, raw };
  const sizeLog = r.u8();
  raw.texSize = r.u16();
  const opt0 = r.u8();
  raw.opt0 = opt0;
  if (opt0 === 16) raw.opt0data = [r.u8(), r.u16()];
  const ops: [number, number][] = [];
  for (let op = r.u8(); op !== 0; op = r.u8()) ops.push([op, r.u16()]);
  if (ops.length) raw.ops = ops;
  const texFlags = r.u8();
  raw.textureFlags = texFlags;
  if (texFlags & 0x11) m.diffuse = { sizeLog, texture: r.u32() };
  if (texFlags & 0x0a) m.normal = { sizeLog, texture: r.u32() };
  m.textureRepeat = r.u8();
  const sky0 = r.u8(), sky1 = r.u8(), sky2 = r.u8();
  raw.skybox = [sky0, sky1, sky2];
  const flags2 = r.u8();
  raw.flags2 = flags2;
  m.reflectsEnvironment = !!(flags2 & 0x02);
  if (sky1 & 0x04) raw.refraction = r.u32();
  if (sky1 & 0x08) raw.sky1Bit3 = Array.from(r.bytes(20));
  if (flags2 & (1 << 4)) { raw.specularScale = r.f32(); m.specularExponent = r.f32(); }
  if (texFlags & (1 << 1)) m.normalScale = r.f32();
  raw.beforeAlpha = [r.u8(), r.u8()];
  m.alphaMode = r.u8();
  if (m.alphaMode === 1) m.alphaCutoff = r.u8();
  if (sky2 & 0x08) raw.sky2Bit3 = Array.from(r.bytes(12));
  const anim = r.u8();
  const au = anim & 1 ? r.i16() : 0;
  const av = anim & 2 ? r.i16() : 0;
  if (anim & 3) m.uvAnim = [au, av];
  if (anim & ~3) raw.animFlags = anim;
  if (sky1 & (1 << 7)) raw.skyboxExtra = r.u32();
  if (r.bool()) {
    m.lightingType = r.i8();
    raw.extraBytes = Array.from(r.bytes(6));
    raw.extraBools = [r.bool(), r.u8(), r.bool(), r.bool()];
    m.brightness = r.u8();
    m.baseColorFraction = r.u8();
    m.baseColor = r.u16();
  }
  if (r.remaining) throw new UnknownFormatError("material", `${r.remaining} trailing bytes (version 0, textureFlags 0x${texFlags.toString(16)})`);
  return m;
}
