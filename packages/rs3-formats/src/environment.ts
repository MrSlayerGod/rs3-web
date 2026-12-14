import { ByteReader, UnknownFormatError } from "./bytes.ts";

/**
 * Map square environment (index 5, file 6: the resolved 227-byte record). Spec: docs/formats/lighting.md §2.2;
 * field meanings as in the project owner's OpenRS engine (MapEnvironment.cs), which reproduces the
 * build-949 client.
 */
export interface Scattering {
  enabled: boolean; density: number; start: number; angleExponent: number; w: number;   // density per RS unit, start in RS units
  tint: [number, number, number]; outAmount: [number, number, number]; inAmount: [number, number, number];
}
export interface ToneMap { enabled: boolean; operator: number; minBlackLum: number; maxWhiteLum: number; exposureKey: number; maxAutoExposure: number }
export interface MapEnvironment {
  sunRgb: number;                     // 0xRRGGBB
  sunDir: [number, number, number];   // as stored (legacy axes); ours = normalize(dx, -dy, -dz)
  ambientIntensity: number;           // @10, x/256
  sunIntensity: number;               // @12, x/256
  shadowIntensity: number;            // @14, unused by the renderer
  shadowStrength: number;             // @24, [0,1]: shadowed light = min(1, pcf + 1 - strength)
  fogRgb: number;                     // @28
  fogDistance: number;                // @32: fog start fraction = max(0, 1 - (4 d + 1024) / 14844)
  fogEnabled: boolean;                // @34
  fogCap: number;                     // @35, RS units, 0 = none
  fogAngle: [number, number, number]; // @39/@43/@47 scale, exponent, offset (sky only)
  scattering: Scattering;             // @51..@103
  toneMap: ToneMap;                   // @148
  skybox: number;                     // @194, config 2/29, -1 = none
  envTexture: number;                 // @196, -1 = none
  reflection: { horizonOcclusion: number; strength: number }; // @16, @20: how the @196 map shows in metalness/roughness materials
  bloom: { scale: number; threshold: number }; // @174, @178
  probeSkyGain: number;               // @211, added to the sky where its light is looked at
  colourRemap: { sprite: number; weight: number } | null; // @199/@205, the second pair wins
}

export const MAP_ENVIRONMENT_SIZE = 227;

/** Fog starts at this fraction of its end (client World::UpdateFogEffect, via OpenRS). */
export const fogStartFraction = (e: MapEnvironment) => Math.max(0, 1 - (4 * e.fogDistance + 1024) / 14844);

export function decodeMapEnvironment(data: Uint8Array): MapEnvironment {
  if (data.length !== MAP_ENVIRONMENT_SIZE) throw new UnknownFormatError("environment", `size ${data.length}, expected ${MAP_ENVIRONMENT_SIZE}`);
  const r = new ByteReader(data);
  const v3 = (): [number, number, number] => [r.f32(), r.f32(), r.f32()];
  const sunRgb = r.u32() & 0xffffff;
  const sunDir: [number, number, number] = [r.i16(), r.i16(), r.i16()];
  const ambientIntensity = r.u16() / 256, sunIntensity = r.u16() / 256, shadowIntensity = r.u16() / 256;
  const reflection = { horizonOcclusion: r.f32(), strength: r.f32() };
  const shadowStrength = Math.min(1, Math.max(0, r.f32()));
  const fogRgb = r.u32() & 0xffffff;
  const fogDistance = r.u16();
  const fogEnabled = r.u8() === 1;
  const fogCap = r.f32();
  const fogAngle: [number, number, number] = [r.f32(), r.f32(), r.f32()];
  const scattering: Scattering = { enabled: r.u8() === 1, density: r.f32(), start: r.f32(), angleExponent: r.f32(), w: r.f32(), tint: v3(), outAmount: v3(), inAmount: v3() };
  r.pos = 148;
  const toneMap: ToneMap = { enabled: r.u8() === 1, operator: r.u8(), minBlackLum: r.f32(), maxWhiteLum: r.f32(), exposureKey: r.f32(), maxAutoExposure: r.f32() };
  r.pos = 170;
  const bloomValues = [...v3()], bloomOverrides = [...v3()];
  const [, scale, threshold] = bloomValues.map((v, i) => bloomOverrides[i] || v);
  r.pos = 194;
  const sky = r.i16(), tex = r.i16();
  r.pos = 199;
  r.i16(); r.f32();
  const sprite = r.i16(), weight = r.f32(), probeSkyGain = r.f32();
  return {
    sunRgb, sunDir, ambientIntensity, sunIntensity, shadowIntensity, shadowStrength, fogRgb, fogDistance, fogEnabled, fogCap, fogAngle,
    scattering, toneMap, reflection, bloom: { scale, threshold: scale < 0.5 ? Math.max(1.1, threshold) : threshold }, skybox: sky < 0 ? -1 : sky, envTexture: tex < 0 ? -1 : tex, probeSkyGain,
    colourRemap: sprite >= 0 && weight > 0 ? { sprite, weight } : null,
  };
}
