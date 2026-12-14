import * as THREE from "three";
import { AlphaClass } from "./modelBatch.ts";
import type { GpuMaterials } from "./gpuMaterials.ts";
import { locHomeGlsl } from "./locHome.ts";
import { materialGlsl } from "./materialGlsl.ts";
import { roofGlsl, type RoofMask } from "./roofMask.ts";
import { wholeGlsl } from "./wholeNumbers.ts";

/**
 * GPU picking: id-colour materials. A picked pixel is RGBA8 = (kind, slot, id & 255, id >> 8):
 * kind 1 = loc placement (id = placement index + 1 within square `slot`), 3 = terrain (occluder, no id). Cutout batches keep their alpha test so transparent
 * texels (leaves, fences) are not pickable. No blending, no colour-space conversion.
 */
export const PickKind = { None: 0, Loc: 1, Terrain: 3 } as const;

export function createLocPickMaterial(shared: GpuMaterials, alpha: AlphaClass, slot: number, floor: ReturnType<RoofMask["of"]>) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.DoubleSide,
    defines: floor.defines,
    uniforms: { ...shared.uniforms, ...floor.uniforms, uSlot: { value: slot } },
    vertexShader: /* glsl */ `
      ${wholeGlsl}
      ${locHomeGlsl}
      in vec2 aMaterial;
      flat out vec2 vHome;
      out vec2 vUv;
      flat out float vMaterial;
      flat out float vPick;
      out vec3 vWorldPos;
      void main() {
        vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
        vUv = uv; vMaterial = whole(aMaterial.x); vPick = whole(aMaterial.y); vHome = locHome().xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      layout(location = 0) out highp vec4 pc_fragColor;
      ${materialGlsl}
      ${roofGlsl}
      uniform float uSlot;
      in vec2 vUv;
      flat in float vMaterial;
      flat in float vPick;
      flat in vec2 vHome;
      in vec3 vWorldPos;
      void main() {
        cutRoof(vWorldPos, vHome);
        ${alpha === AlphaClass.Cutout ? "if (vMaterial <= NO_MATERIAL && surfaceTexel(vMaterial, vUv).a < alphaCutoff(vMaterial)) discard;" : ""}
        if (vPick < 0.5) discard;
        float id = vPick;
        pc_fragColor = vec4(1.0, uSlot, mod(id, 256.0), floor(id / 256.0)) / 255.0;
      }`,
  });
}

export function createTerrainPickMaterial(floor: ReturnType<RoofMask["of"]>) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.DoubleSide,
    ...floor,
    vertexShader: /* glsl */ `
      out vec3 vWorldPos;
      void main() { vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0); }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      layout(location = 0) out highp vec4 pc_fragColor;
      ${roofGlsl}
      in vec3 vWorldPos;
      void main() { cutRoof(vWorldPos, vec2(0.0)); pc_fragColor = vec4(${PickKind.Terrain}.0 / 255.0, 0.0, 0.0, 0.0); }`,
  });
}

/** Projection that maps the single buffer pixel (px, py) (top-left origin) onto the whole clip space. */
export function pixelPickProjection(projection: THREE.Matrix4, px: number, py: number, width: number, height: number) {
  const cx = ((px + 0.5) / width) * 2 - 1, cy = 1 - ((py + 0.5) / height) * 2;
  const m = new THREE.Matrix4().set(width, 0, 0, -width * cx, 0, height, 0, -height * cy, 0, 0, 1, 0, 0, 0, 0, 1);
  return m.multiply(projection);
}
