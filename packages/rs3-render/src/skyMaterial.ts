import * as THREE from "three";
import type { GpuMaterials } from "./gpuMaterials.ts";
import { materialGlsl } from "./materialGlsl.ts";
import type { EnvUniforms } from "./lighting.ts";
import { wholeGlsl } from "./wholeNumbers.ts";

/**
 * Sky dome material (docs/formats/lighting.md §4.8), as the client's sky box shader is reproduced by the project
 * owner's OpenRS engine (Shaders.cs uUnlit path, WorldRenderer.DrawSky):
 *   albedo = texel (sRGB-decoded) x baked vertex colour (c x c), alpha = texel alpha x vertex alpha
 *   sky    = mix(albedo, fogColour, angleFog(dir) x fogAmount)
 *          + pow(max(dir.L, 0), 128 e) x clamp(e dir.y, 0, 1) x scatterAmount x fogAmount       (glow around the sun)
 *   angleFog(dir) = clamp(pow(1 - clamp(dir.y + offset, 0, 1), e), 0, 1),  e = uFogAngle.x, offset = uFogAngle.y
 * No lighting and no distance fog. The mesh is placed on the camera (rotation only), drawn first without depth test
 * or write and blended over the fog-coloured clear; z = w keeps it inside any far plane.
 */
export function createSkyMaterial(shared: GpuMaterials, env: EnvUniforms) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexColors: true,
    side: THREE.DoubleSide,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: { ...shared.uniforms, ...env, uSkyAlpha: { value: 1 }, uSkyGain: { value: 0 } },
    vertexShader: /* glsl */ `
      ${wholeGlsl}
      in float aMaterial;
      out vec4 vColor;
      out vec2 vUv;
      out vec3 vDir;
      flat out float vMaterial;
      void main() {
        vColor = color;
        vUv = uv;
        vMaterial = whole(aMaterial);
        vDir = mat3(modelMatrix) * position;
        gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      layout(location = 0) out highp vec4 pc_fragColor;
      layout(location = 1) out highp vec4 outAmbient;
      layout(location = 2) out highp vec4 outNormal;
      ${materialGlsl}
      uniform vec3 uSunDir;
      uniform vec3 uFogColour;
      uniform float uFogAmount;
      uniform float uScatterAmount;
      uniform vec2 uFogAngle;
      uniform float uExposure;
      uniform float uSkyAlpha;
      uniform float uSkyGain;
      in vec4 vColor;
      in vec2 vUv;
      in vec3 vDir;
      flat in float vMaterial;
      void main() {
        vec4 c = vec4(vColor.rgb * vColor.rgb, vColor.a);
        if (vMaterial <= NO_MATERIAL) c *= surfaceTexel(vMaterial, vUv);
        c.rgb += uSkyGain;
        vec3 dir = normalize(vDir);
        float e = uFogAngle.x;
        float angleFog = clamp(pow(max(1.0 - clamp(dir.y + uFogAngle.y, 0.0, 1.0), 1e-6), e), 0.0, 1.0);
        c.rgb = mix(c.rgb, uFogColour, angleFog * uFogAmount);
        c.rgb += pow(max(dot(uSunDir, dir), 0.0), 128.0 * e) * clamp(e * dir.y, 0.0, 1.0) * uScatterAmount * uFogAmount;
        pc_fragColor = vec4(c.rgb * uExposure, c.a * uSkyAlpha);
        outAmbient = outNormal = vec4(0.0, 0.0, 0.0, pc_fragColor.a);
      }`,
  });
}
