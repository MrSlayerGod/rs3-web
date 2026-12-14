import * as THREE from "three";
import { AlphaClass } from "./modelBatch.ts";
import type { GpuMaterials } from "./gpuMaterials.ts";
import { locHomeGlsl } from "./locHome.ts";
import { lightingGlsl, type EnvUniforms } from "./lighting.ts";
import { materialGlsl } from "./materialGlsl.ts";
import { actorGlsl } from "./poses.ts";
import { roofGlsl } from "./roofMask.ts";
import type { WaterScene } from "./waterMaterial.ts";
import { wholeGlsl } from "./wholeNumbers.ts";

/** What is behind shows as far off as the client's one setting for it says: 64 fine units along the normal. */
const refractionGlsl = /* glsl */ `
  uniform highp sampler2D uBed, uBedAmbient, uBedDepth;
  uniform highp mat4 projectionMatrix;
  void seeThrough(vec3 n) {
    vec2 size = vec2(textureSize(uBed, 0));
    if (size.x <= 1.0) return; // no such picture now: blended
    vec4 at = projectionMatrix * viewMatrix * vec4(vWorldPos.xy + n.xy * 64.0 / 512.0, vWorldPos.z, 1.0);
    vec2 uv = at.xy / at.w * 0.5 + 0.5;
    if (textureLod(uBedDepth, uv, 0.0).r < gl_FragCoord.z) uv = gl_FragCoord.xy / size; // in front of it
    gl_FragColor = vec4(mix(textureLod(uBed, uv, 0.0).rgb, gl_FragColor.rgb, gl_FragColor.a), 1.0);
    outAmbient = vec4(mix(textureLod(uBedAmbient, uv, 0.0).rgb, outAmbient.rgb, outAmbient.a), 1.0);
    outNormal.a = 1.0;
  }`;

/** What else a material can do: cut open roofs (RoofMask.of), or pose actors (PoseTexture.variant). */
export interface Variant { defines: { [name: string]: number | undefined }; uniforms: Record<string, THREE.IUniform> }

/**
 * Material for merged loc/model batches (docs/formats/models.md §5): each vertex names its cache material (aMaterial),
 * uv is in texture repeats, the vertex colour tints the texture. Alpha by class: opaque, cutout, blended, refracting (glass,
 * falling water), which bends the picture of everything solid in `behind`; without one it is blended,
 * and only the colour is written: such materials are for pictures of models alone.
 */
export function createModelMaterial(shared: GpuMaterials, alpha: AlphaClass, env: EnvUniforms, variant?: Variant, behind?: WaterScene) {
  const refracts = alpha === AlphaClass.Refract && behind;
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexColors: true,
    side: THREE.DoubleSide,
    transparent: alpha === AlphaClass.Blend || alpha === AlphaClass.Refract,
    depthWrite: alpha !== AlphaClass.Blend,
    alphaToCoverage: alpha === AlphaClass.Cutout,
    defines: { ...variant?.defines, ...(refracts && { NO_WATER_LIGHT: 1 }) }, // it has as many pictures as a card takes
    uniforms: { ...shared.uniforms, ...env, ...variant?.uniforms, ...(refracts && behind) },
    vertexShader: /* glsl */ `
      ${wholeGlsl}
      in vec2 aMaterial;
      flat out vec3 vHome; // tile and floor of the loc; of an actor only the floor
      out vec4 vColor;
      out vec3 vNormal;
      out vec2 vUv;
      out vec3 vWorldPos;
      flat out float vMaterial;
      ${actorGlsl}
      #ifdef ACTOR
      vec3 locHome() { return vec3(0.0, 0.0, iFloor); }
      #else
      ${locHomeGlsl}
      #endif
      void main() {
        vec3 place = position, facing = normal;
        vColor = color;
        poseActor(place, facing, vColor.a);
        vNormal = mat3(modelMatrix) * facing; // world space, like uSunDir
        vWorldPos = (modelMatrix * vec4(place, 1.0)).xyz;
        vUv = uv; vMaterial = whole(aMaterial.x); vHome = locHome();
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      layout(location = 0) out highp vec4 pc_fragColor;
      #define gl_FragColor pc_fragColor
      ${behind ? "layout(location = 1) out highp vec4 outAmbient; layout(location = 2) out highp vec4 outNormal;" : "vec4 outAmbient, outNormal;"}
      ${materialGlsl}
      ${lightingGlsl}
      ${roofGlsl}
      in vec4 vColor;
      in vec3 vWorldPos;
      in vec3 vNormal;
      in vec2 vUv;
      flat in float vMaterial;
      flat in vec3 vHome;
      ${refracts ? refractionGlsl : ""}

      /** surface directions of growing u and v, from how position and uv change across the screen */
      mat3 tangentFrame(vec3 n, vec3 px, vec3 py, vec2 dx, vec2 dy) {
        vec3 a = cross(py, n), b = cross(n, px);
        vec3 u = a * dx.x + b * dy.x, v = a * dx.y + b * dy.y;
        float size = max(dot(u, u), dot(v, v));
        return size > 0.0 ? mat3(u / sqrt(size), v / sqrt(size), n) : mat3(n, n, n);
      }

      void main() {
        cutRoof(vWorldPos, vHome.xy);
        vec2 dx = dFdx(vUv), dy = dFdy(vUv);
        vec3 px = dFdx(vWorldPos), py = dFdy(vWorldPos);
        vec4 c = vec4(vColor.rgb * vColor.rgb, vColor.a);
        vec3 n = normalize(vNormal);
        Surface s = matte(c.rgb, n);
        vec3 glow = vec3(0.0);
        float glows = 0.0;
        float unlit = 0.0, cutoff = 0.5;
        if (vMaterial < NO_MATERIAL) {
          Material m = readMaterial(vMaterial);
          cutoff = m.alphaCutoff;
          vec2 at = vUv + fract(m.scroll * uTime);
          vec4 texel = m.diffuse.x >= 0.0 ? sampleMap(m.diffuse, at, dx, dy) : vec4(1.0);
          c *= texel;
          if (uMapLight > 0.5) c.rgb *= texel.rgb; // the minimap shows the linear texel as if it were encoded
          if (m.normal.x >= 0.0) {
            vec4 t = sampleMap(m.normal, at, dx, dy);
            s.normal = normalize(tangentFrame(n, px, py, dx, dy) * unpackNormal(t, m.normalScale));
            if (m.version < 0.5) c.rgb *= 1.0 + t.r * m.glowScale; else glows = t.r;
          }
          if (m.version < 0.5) {
            s.exponent = clamp(m.exponent, 5.0, 32.0);
            s.highlight = m.lightingType == 1.0 ? 1.0 + 4.0 * c.a : 1.0;
            unlit = float(m.lightingType == 6.0);
          } else {
            vec2 t = m.compound.x >= 0.0 ? sampleMap(m.compound, at, dx, dy).rg : vec2(0.0, 0.9);
            s.metalness = t.r;
            s.roughness = clamp(t.g * m.roughnessScale, 0.0, 1.0);
            s.fresnelExponent = m.fresnelExponent;
            s.nonMetalSpecular = m.nonMetalSpecular;
            glow = mix(c.rgb * (1.0 - s.metalness), m.glowColour, m.hasGlowColour) * (1.0 + m.glowScale);
            c.rgb = mix(c.rgb, texel.rgb, s.metalness); // the vertex colour does not tint metal
          }
        }
        ${alpha === AlphaClass.Cutout ? `float edge = fwidth(c.a);
        c.a = clamp((c.a - cutoff) / max(edge, 0.001) + 0.5, 0.0, 1.0);
        if (c.a < 0.1) discard;` : alpha === AlphaClass.Opaque ? "c.a = 1.0;" : ""}
        s.albedo = c.rgb;
        vec3 ambient;
        ivec3 lampTile = ivec3(vHome.x > 0.0 ? vHome.xy : floor(vec2(vWorldPos.x, -vWorldPos.z)), vHome.z);
        vec3 lit = mix(mix(shade(s, vWorldPos, lampTile, ambient), glow, glows), c.rgb, unlit);
        ${refracts ? `if (s.roughness >= 0.0) {
          if (dot(s.normal, cameraPosition - vWorldPos) < 0.0) s.normal = -s.normal; // seen from behind
          lit += surroundings(s, vWorldPos);
        }` : ""}
        ambient *= (1.0 - unlit) * (1.0 - glows);
        if (unlit > 0.5) c.a *= c.a;
        gl_FragColor = vec4(fogged(lit, ambient, vWorldPos), c.a);
        outAmbient = vec4(ambient, c.a);
        outNormal = vec4(n * 0.5 + 0.5, c.a);
        ${refracts ? "seeThrough(s.normal);" : ""}
        #include <colorspace_fragment>
      }`,
  });
}
