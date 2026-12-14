/**
 * GLSL shared by everything drawn with cache materials: reads a material's row (materialRegistry.ts) and its textures.
 * Textures are sampled with explicit gradients, so it may be done inside branches.
 */
export const materialGlsl = /* glsl */ `
  precision highp sampler2DArray;
  uniform sampler2DArray uColour512, uColour256, uColour128, uData512, uData256, uData128;
  uniform highp sampler2D uMaterials;
  uniform float uTime; // seconds
  const float NO_MATERIAL = 65534.5;

  struct Material {
    vec3 diffuse, normal, compound;   // texture array (-1 none), layer, uv scale
    float version, normalScale, roughnessScale;
    float exponent, lightingType, fresnelExponent, nonMetalSpecular;
    vec2 scroll; float glowScale;
    vec3 glowColour; float hasGlowColour;
    float grey, brightness, alphaCutoff;
  };
  Material readMaterial(float slot) {
    vec4 r[7];
    for (int i = 0; i < 7; i++) r[i] = texelFetch(uMaterials, ivec2(i, int(slot)), 0);
    return Material(r[0].xyz, r[1].xyz, r[2].xyz, r[0].w, r[1].w, r[2].w, r[3].x, r[3].y, r[3].z, r[3].w, r[4].xy, r[4].z, r[5].rgb, r[5].a, r[6].x, r[6].y, r[6].z);
  }
  /** colours come out linear: their arrays are sRGB textures */
  vec4 sampleMap(vec3 map, vec2 uv, vec2 dx, vec2 dy) {
    vec3 p = vec3(uv * map.z, map.y);
    dx *= map.z; dy *= map.z;
    vec4 texel;
    if (map.x < 0.5) texel = textureGrad(uColour512, p, dx, dy);
    else if (map.x < 1.5) texel = textureGrad(uColour256, p, dx, dy);
    else if (map.x < 2.5) texel = textureGrad(uColour128, p, dx, dy);
    else if (map.x < 3.5) texel = textureGrad(uData512, p, dx, dy);
    else if (map.x < 4.5) texel = textureGrad(uData256, p, dx, dy);
    else texel = textureGrad(uData128, p, dx, dy);
    return texel;
  }
  /** the material's texture where nothing else of it matters (shadows, picking, sky) */
  vec4 surfaceTexel(float slot, vec2 uv) {
    vec3 diffuse = texelFetch(uMaterials, ivec2(0, int(slot)), 0).xyz;
    uv += fract(texelFetch(uMaterials, ivec2(4, int(slot)), 0).xy * uTime);
    return diffuse.x < 0.0 ? vec4(1.0) : sampleMap(diffuse, uv, dFdx(uv), dFdy(uv));
  }
  float alphaCutoff(float slot) { return texelFetch(uMaterials, ivec2(6, int(slot)), 0).z; }
  /** x in alpha, y in green */
  vec3 unpackNormal(vec4 t, float scale) {
    vec2 xy = (t.ag * 2.0 - 1.0) * scale;
    return vec3(xy, sqrt(max(0.0, 1.0 - dot(xy, xy))));
  }`;
