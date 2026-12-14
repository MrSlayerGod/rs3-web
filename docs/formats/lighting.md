# RS3 (NXT, build 950) world lighting, fog and environment: data and shading model

Clean-room specification. It was written by reading RSMV (`upstream/rsmv`, commit a92b892) and by decoding our pinned
950 cache, but it contains no RSMV code. Paths in `[V …]` tags are relative to `upstream/rsmv/src/`. Tags:

- **[V file:line]**: verified; RSMV's code or data does this at that location. For `rs3shaders/*.glsl.c` this means
  "the captured Jagex shader that RSMV ships does this"; RSMV itself only uses those shaders for minimap rendering.
- **[C]**: checked against our 950 cache (scripts and numbers in §8 Evidence).
- **[I]**: inferred: reasoning, cross-checking numbers, or outside knowledge; not stated by any one line or byte.
- **[U]**: unknown. Field exists, meaning not established.
- **[O file]**: as the project owner's own RS3 engine reimplementation **OpenRS** does it (not published; commit
  3a1f5e1; paths relative to its `src/`). OpenRS reproduces the build-949 client's lighting closely. Only facts (field
  meanings, formulas, constants) are taken from it; no OpenRS code is copied. Where OpenRS and an earlier [I] in this
  document disagreed, OpenRS wins and the old guess is corrected below (sun and ambient were swapped; the fog distance
  was taken from the scattering block).

Notation as in `terrain.md`: big-endian, `u8/u16/i16/u32/f32`. RS world: `x` = east, `z` = north, 512 units per
tile. "Our three.js axes" = `x` east, `y` up, `z` = -north, 1 unit = 1 tile (`Rs3ThreeWorldRenderer.ts` header).

**Summary.** Each map square has its own environment (sun colour, sun direction, sun and ambient intensity, fog
colour, fog/scattering parameters, skybox, environment-map texture, and ~150 more bytes of NXT post/scatter
parameters). It is stored twice: as a sparse legacy record inside the classic tile file (map file 3, trailing
"extra" opcode block) and as a fixed 227-byte fully-resolved record in map file 6. RSMV decodes only the skybox and the
fog colour from file 3 and treats file 6 as an unparsed byte [V opcodes/mapsquare_envs.jsonc:1-4]. Its viewer lights
everything with fixed three.js lights. The NXT shaders RSMV ships show the real model: linear-space
`albedo * (ambientColour + sunColour * max(N·L, 0) * shadow) (+ specular)`, then distance fog / scattering.

---

## 1. Where the data is

| Data | Index | Group | File | Status |
|---|---|---|---|---|
| Classic tile file, trailing "extra" block (legacy environment, skybox, point lights) | 5 | `sqz*128+sqx` | 3 | RSMV schema [V opcodes/mapsquare_tiles.jsonc:19-54], read at [V 3d/mapsquare.ts:1022] |
| **Environment record (resolved, NXT)** | 5 | same | **6** | RSMV: `["struct", ["unk","ubyte"]]` with a TODO [V opcodes/mapsquare_envs.jsonc:1-4; constants.ts:119; parser/jsondecoders.ts:278]. Layout in §2 is ours [C] |
| Files 7 and 8 | 5 | same | 7, 8 | not known to RSMV (its `cacheMapFiles` stops at 6 [V constants.ts:113-120]). File 7 looks like an NXT point-light list (see §2.4) [I] |
| Skybox configs | 2 | 29 | skybox id | [V constants.ts:131; opcodes/skyboxes.jsonc] |
| Environment-map / env textures | 52 (DDS) etc. | texture id | 0 | referenced by file 6 (§2.3) [C] |

- There is **no environment config index**: no env id indirection was found. The square's own record is complete [C:
  file 6 is 227 bytes in every square; it contains the file 3 values verbatim plus defaults, §2.2].
- Of 8675 groups in index 5, **5173** have file 6; all of those also have files 0, 3, 5, 7, 8 [C]. The 3502 groups
  holding only file 5 have no environment [C].
- RSMV's `cacheConfigPages` comment "31: 37 small files which seem to have color" [V constants.ts:132]: config group 31
  has 37 files of 12 bytes in our cache [C]. Nothing in the map data references it; probably unrelated [U].

---

## 2. Environment layouts

### 2.1 File 3 trailing "extra" block (legacy, sparse)

After the 16384 tile records and the 8-byte `nonmembarea` bitmap, file 3 holds an opcode stream that runs **to end of
buffer** (no terminator; opcode 0x00 is a real opcode) [V opcodes/mapsquare_tiles.jsonc:16-19; parser/opcode_reader.ts:117-128].
Tile records for build >= 936: magic `u32 u8` ("jagx\x01"), then per tile `flags u8`; `&1`: `shape u8, overlay varU16`;
`&2`: `settings u8`; `&4`: `underlay varU16`; `&8`: `height u16` [V opcodes/mapsquare_tiles.jsonc:2-11].

| Op | Name (ours) | Payload |
|---|---|---|
| 0x80 | skybox | `u16 skyboxId`, 8 bytes always zero [V jsonc:45-48; C: 3844/3844 zero] |
| 0x81 | ? | 4 × (`u8 flag`; if `flag&1`: 256 bytes) [V jsonc:49-52] [U] |
| 0x00 | **environment (sparse)** | `u8 flags`, then each present field in bit order (table below) [V jsonc:20-30] |
| 0x01 | point lights | `u8 count`, per light: `u8, i16, i16, i16, u8 n, n×4 bytes, u16, u16, u8 ef, u16, if (ef & 31) == 31: u16` [V jsonc:31-42; the `bitand` condition means "all bits set" V parser/opcode_reader.ts:1238] |
| 0x02 | ? (3 floats) | `f32 × 3` (build >= 780) [V jsonc:43]; e.g. `1, 0.25, 1` [C] |
| 0x03 | ? | `i16, f32` [V jsonc:44]; i16 looks like a texture id [I] |
| 0x82 | flag | no payload [V jsonc:53] |

Environment (op 0x00) fields. RSMV names them `unk01…unk80`; the meanings are ours:

| Bit | RSMV name | Type | Meaning | Default when absent (from file 6) |
|---|---|---|---|---|
| 0 | unk01 | `u32` 0x00RRGGBB | **sun colour** [I; RSMV comment "probably sun intensity+color" V jsonc:22] | 0xFFFFFF [C] |
| 1 | unk02 | `u16` /256 | **sun intensity** [I] | 295 (1.152) [C] |
| 2 | unk04 | `u16` /256 | **ambient intensity** [I, §3.3 capture match] | 179 (0.699) [C] |
| 3 | unk08 | `u16` /256 | secondary light intensity (legacy HD "back light"?) [U] | 307 (1.199) [C] |
| 4 | unk10 | `i16 × 3` | **sun direction** (dx, dy, dz), RS legacy axes, y down [I, §3.3] | (-50, -60, -50) [C] |
| 5 | unk20 | `u32` 0x00RRGGBB | **fog colour**; RSMV uses bytes 1..3 as fog RGB [V 3d/mapsquare.ts:1098-1100] | 0xC8C0A8 [C] |
| 6 | unk40 | `u16` | fog parameter (distance-like; 0…3000) [U] | 0 [C] |
| 7 | unk80 | `u16` | texture id, same value as file 6 offset 196 [C]; environment/reflection map [I] | 0xFFFF (none) [C] |

The top byte of both colours is normally 0; 191 squares carry 0xFF [C]. Treat as RGB only [I].

### 2.2 File 6: resolved environment record (227 bytes, fixed)

Every file 6 is exactly 227 bytes and the layout below consumes it exactly, with finite floats, in all 5173 squares [C].
Field offsets marked "= file 3" were found by searching all squares: the file 6 value equals the file 3 value in
**every** square where file 3 has the field (e.g. sun colour 3745/3745, direction 4148/4148) [C]. When file 3 lacks the
field, file 6 holds a single constant default (column "default") [C]. File 6 is therefore the client-side "resolved"
environment: legacy overrides + defaults + NXT-only parameters. It is a **superset**: squares 51,50 and 51,51 have
identical file 3 environments but differ in file 6 offset 24 (0.8 vs 1.0) [C].

| Off | Type | Name / meaning | Lumbridge 50,50 | Notes |
|---|---|---|---|---|
| 0 | u32 | sun colour 0x00RRGGBB | 0x00FFFFF5 | = file 3 bit 0; default 0xFFFFFF [C] |
| 4 | i16×3 | sun direction (legacy axes) | (-30, -60, -30) | = file 3 bit 4; default (-50,-60,-50) [C] |
| 10 | u16 | **ambient** intensity × 256 | 256 (1.0) | = file 3 bit 1 [C]; meaning [O Game/World/MapEnvironment.cs] |
| 12 | u16 | **sun** intensity × 256 | 217 (0.848) | = file 3 bit 2 [C]; meaning [O] |
| 14 | u16 | shadow intensity × 256 | 76 | = file 3 bit 3 [C]; not used by the renderer [O] |
| 16 | f32 | specular horizon occlusion | 1.1 | [O]; §4.11 |
| 20 | f32 | IBL specular strength (environment map) | 3.5 | [O] |
| 24 | f32 | sun shadow strength 0..1 | 1.0 | shadowed light = `min(1, pcf + 1 − strength)` [O] |
| 28 | u32 | fog colour 0x00RRGGBB | 0x008A9BCD | = file 3 bit 5 [C] |
| 32 | u16 | fog distance | 850 | = file 3 bit 6 [C]; fog start fraction `max(0, 1 − (4d + 1024)/14844)` of the fog end [O World] |
| 34 | u8 | fog enabled | 1 | [O] |
| 35 | f32 | fog cap (RS units, 0 = none) | 0 | [O] |
| 39 | f32×3 | angle fog: scale, exponent, offset | 11, 8, 0 | sky/horizon only [O] |
| 51 | u8 | scattering enabled | 1 | [O] |
| 52 | f32 | scattering density per RS unit | 5e-5 | [O] |
| 56 | f32 | scattering start (RS units) | 25500 | 49.8 tiles; the old "fog distance" guess [O] |
| 60 | f32×2 | scattering angle exponent, w | 8, 1.5 | [O] |
| 68 | f32×3 | scattering tint | 0.847 grey | [O] |
| 80 | f32×3 | out-scattering amount | 0.302 grey | [O] |
| 92 | f32×3 | in-scattering amount | (0.063, 0.145, 0.278) | [O] |
| 104 | f32×8 | volumetric light a0…a7: scatter per RS unit a0·a1·2e-6, loss a0·a2·2e-6, a3, how much it exaggerates shadows a4, sky g a5, g a6, a7 | 0.8, 0.8, 1, 0.5, 8, 0.8, 0.8, 40 | [O docs/CACHE.md], values [C]; not drawn, §6 |
| 136 | u32×2 | volumetric fog colour in the light, in the shade (ARGB) | 0xFFD19541, 0xFF050505 | as above |
| 144 | f32 | volumetric light of lamps, × a0·2e-6 | 1 | as above |
| 148 | u8, u8 | tone map enabled, operator | 1, 3 | operator 3 = Uncharted2 filmic [O Engine/Rendering/PostProcess.cs] |
| 150 | f32×4 | tone map min black lum, max white lum, exposure key, max auto exposure | 0.03, 1.2, 5, 3.5 | [O] |
| 170 | f32×3 | bloom: maximum, scale, threshold | 1, 0.25, 1 | = file 3 op 0x02, 5046/5046 match [C]; meaning [O]; threshold at least 1.1 where the scale is under 0.5 [O] |
| 182 | f32×3 | the same three again; they win where not 0 | 0, 0, 0 | [O] |
| 194 | u16 | **skybox id** (config 2/29) | 148 | = file 3 op 0x80; 0xFFFF = none [C] |
| 196 | u16 | environment-map material | 13612 | = file 3 bit 7 [C]; its diffuse texture is a cube map of six DDS faces [C]; used for reflections [O] |
| 199 | i16, f32 | colour remap (sprite, weight), first pair | -1, 0 | = file 3 op 0x03 [C] |
| 205 | i16, f32 | colour remap (LUT sprite, weight), second pair; this one wins | 10364, 0.9 | [O]; a 256×16 sprite [C], §4.9. The tutorial cave has 622 at 1, the swamp 466 at 0.5 [C] |
| 211 | f32 | what the light probe adds to the sky | | §4.5 |
| 215 | f32×3 | reserved | 0, 0, 0 | all 0 except 2 squares [C] |

Decoder: `packages/rs3-formats/src/environment.ts` (`decodeMapEnvironment`, `fogStartFraction`); its cache test pins the
Lumbridge values above.

### 2.3 Referenced ids

- **Skybox** (config index 2, group 29, file = id; 196 files in 950 [C]). Opcodes [V opcodes/skyboxes.jsonc]:
  `0x01 u16` low-detail box material, `0x04` flag (no payload is read as a bool byte), `0x05 varU32` **model id**,
  `0x06 u16` box material; terminated by 0x00 [C: e.g. skybox 148 = `04 01 05 8001db63 00` → model 121699].
  RSMV renders the model of `0x05` around the camera, in its own scene, unlit (ambient light 1.0), at scale 1/512 with
  z flipped, and clears to the fog colour [V viewer/threejsrender.ts:290-299; 3d/mapsquare.ts:1101-1106].
- **Offset 196 / file 3 bit 7**: values ~11974…13813; groups exist in indices 52 (DDS), 53, 54, 55 [C]. 13798 is a
  576×576 DDS of 442 KB, the size of a mip-mapped cube or panorama [C size; I purpose]. Likely the
  `uGlobalEnvironmentMap` cube used for reflections [V rs3shaders/minimap-loc-frag.glsl.c:417-418,2360-2372] [I].

### 2.4 File 7: point lights [O], and config group 31

A count byte, then per light:

| Type | Meaning |
|---|---|
| u8 | level in the low 3 bits; 0x08: also shines on the levels above; 0x10: also on those below |
| u16×3 | x, z within the square and height above that level's ground, 1/512 tile |
| u8 | radius `r` in tiles; the light reaches `r + 0.5` |
| u16 × (2r+1) | the tiles it reaches, a row each from z − r to z + r (tiles): first one, counted from x − r (high byte, at most 2r), and how many (low byte, no farther than x + r) [C]. 26% of all lights have rows that are not full |
| u16 | colour, packed HSL (terrain.md §4.1); its 0–255 values are used as linear light |
| u8 | low 5 bits: kind of flicker (0 steady, 2–16 built in, 31 a config); high 3 bits × 8 (256 steps): phase |
| 2 bytes | [U] |
| u16 | only for kind 31: file in config group 31 |
| f32×3 | intensity, falloff (clamped to 0.1…10), wrap (0…1) |
| u8, f32 | casts shadows, and how strong; we ignore both |
| u8 | 1 = burning; the others wait for the server |
| 23 bytes | [U] |

The light files of the eight squares we checked decode to their exact end, as do all 37 flicker configs [C]. Burning lights: tutorial island 59,66: 40; 57,67: 25;
57,66: 24; 60,66: 5; 58,66: 2; Lumbridge 50,50: 30 of 49; 50,49: 19 [C]. At most 6 reach the same tile [C].

**Config 2/31** (flicker): op 1 u8 shape (1 sine, 2 sawtooth, 3 noise, 4 on/off, 5 triangle), 2 u16 speed, 3 u16 offset,
4 u16 amplitude [O]; op 9 has no payload and 5–8, 10–13 have 4 bytes [C, they end exactly]; their meaning is [U].
`strength = (offset + amplitude × shape((phase + speed × ms / 50) mod 2048)) / 2048` [O].

Decoder: `packages/rs3-render/src/mapLights.ts`, `test/mapLights.test.ts`. File 8 is the water: terrain.md §5.1.

---

## 3. Lumbridge and neighbours (decoded from file 6) [C]

Derived columns use §4.1: `sun = rgb/255 × sunIntensity`, `ambient = rgb/255 × ambientIntensity`,
`toSun(three) = normalize(dx, -dy, -dz)`.

| Square | Sun rgb | sunI | ambI | dir | toSun (three) | Fog rgb | fog@32 | f52 | f16[2] | Skybox | Env tex |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 50,50 Lumbridge | FF FF F5 | 1.0 | 0.848 | (-30,-60,-30) | (-0.408, 0.816, 0.408) | 8A 9B CD | 850 | 5e-5, 25500 | 1.0 | 148 | 13612 |
| 49,50 | same as 50,50 | | | | | | | | | | |
| 50,51 | same as 50,50 | | | | | | | | | | |
| 51,50 (east) | F1 B7 A7 | 1.5 | 1.699 | (-30,-60,-30) | same | 91 B8 FF | 750 | 6e-5, 16500 | 0.8 | 138 | 11974 |
| 51,51 | as 51,50 except f16[2] = 1.0 | | | | | | | | | | |
| 50,49 (south, Lumbridge swamp) | B6 D1 EB | 1.0 | 1.25 | (-30,-60,-30) | same | 00 57 5B | 2010 | 1.5e-4, 2500 | 0.7 | 174 | 13810 |
| 49,49 | same as 50,49 | | | | | | | | | | |

Lumbridge: sun to the south-west at 54.7° elevation; a warm white sun; ambient = 0.85 × sun colour; blue-grey fog.
Lumbridge `uSunColour ≈ (1.00, 1.00, 0.96)`, `uAmbientColour ≈ (0.85, 0.85, 0.81)` [I formula].

---

## 4. Shading model

§4.1–4.3 are the original RSMV-based analysis, kept as evidence. **§4.4–4.6 is the model we implement** (OpenRS).
Read §4.1's ambient/sun formula with §2.2's corrected offsets: `ambientColour = sunRgb × u16@10/256` and
`sunColour = sunRgb × u16@12/256`; the captured default (179/256) is therefore the default *sun* intensity.

### 4.1 What the NXT shaders do (Jagex shaders captured in RSMV)

RSMV ships four captured NXT shader pairs (loc, floor, water; minimap variant) with a captured uniform set
[V rs3shaders/index.ts:47-73,132-155]. Uniforms relevant here: `uInvSunDirection` (vec3 toward the sun), `uSunColour`,
`uAmbientColour` (vec3), `uFogColour` (vec4), `uFogParams` (vec4), scattering uniforms `uOutscatteringAmount`,
`uInscatteringAmount`, `uScatteringTintColour`, `uScatteringParameters`
[V rs3shaders/minimap-loc-frag.glsl.c:304-315; minimap-floor-frag.glsl.c:826-834].

**Per-pixel lighting** (loc and floor fragment shaders), when the usual quality defines are set:

1. Albedo `A` = texture texel × vertex albedo (locs: `f = u * vVertexAlbedo`
   [V minimap-loc-frag.glsl.c:2210]; terrain: up to 3 texture slots, each texel multiplied by the vertex colour
   blended toward grey 0.580392 (= 148/255) by a per-slot fraction and scaled by `1 + brightness`, then weighted
   [V minimap-floor-frag.glsl.c:1010-1081]).
2. Ambient term `= uAmbientColour` (× SSAO, × SH irradiance when enabled) [V loc-frag:2317-2327; floor-frag:1556-1572].
3. Sun term `= uSunColour × max(0, N·uInvSunDirection) × shadow` (shadow from cascaded shadow maps when
   `SUNLIGHT_SHADOWS`) [V loc-frag:1706-1724,1662-1664].
4. Optional Blinn-Phong-like specular (`RunescapeRT5BRDF`, Fresnel-Schlick) and point lights add on top
   [V loc-frag:1665-1675,2375-2413].
5. Result `= (ambient + sun [+ specular] [+ point lights]) × A` [V loc-frag:2434-2446; floor-frag:1664-1676].
   Emissive mixes back toward unlit albedo: `mix(lit, A, emissive)` [V loc-frag:2450-2455; floor-frag:1688-1691].
6. Fog / scattering: per vertex `fog = FogBasedOnDistance(dist)`; `in = mix(inScatter, uFogColour.rgb, fog)`;
   `out = outScatter × (1 - fog)`; per pixel `ApplyInOutScattering(colour, out, in)` [V minimap-loc-vert.glsl.c:575-590;
   loc-frag:2462-2464]. `FogBasedOnDistance(d) = 1 - clamp((uFogParams.y - d) × uFogParams.x, 0, 1)`, i.e. linear
   fog that reaches 1 at `d = uFogParams.y` with ramp length `1/uFogParams.x`; the floor additionally multiplies by a
   view-angle term `pow(1 - clamp(dir.y + uFogParams.w, 0, 1), uFogParams.z)` [V minimap-floor-frag.glsl.c:840-850,1705].
   `ApplyInOutScattering` itself is not in the captured files; the obvious reading is `colour × out + in`, which gives
   classic `mix(colour, fogColour, fog)` when there is no scattering [I].
7. A low-end path (`GOURAUD_SHADING`) does the same per vertex: `albedo × (uAmbientColour + uSunColour × N·L)`
   [V minimap-loc-vert.glsl.c:552-555].

There is **no** hemisphere light and no separate ambient colour from the data: ambient is a single colour.

**Colour space.**
- Albedo textures are linearised (sRGB sampler, or `SRGBToLinear`) [V minimap-loc-frag.glsl.c:709-718].
- Vertex colours are linearised only under `GAMMA_CORRECT_INPUTS`, where `SRGBToLinear(c) = c × c` (gamma **2.0**);
  otherwise `pow(c, 2.2)` is the helper but vertex colours are left as they are [V loc-vert.glsl.c:308-315,540-550;
  floor-vert.glsl.c:341-343]. The engine's own back conversion is `LinearToSRGBRunescape(c) = sqrt(c)`
  [V loc-frag.glsl.c:153]. So the in-game pipeline is "square, light, sqrt" [I]; the final output pass is not in the
  captured shaders [U]. The captured minimap pass does **not** define `GAMMA_CORRECT_INPUTS`, so it lights raw sRGB
  values [V loc-frag.glsl.c:104-112].

**How environment values become uniforms** [I, strong]. The captured uniforms are
`uSunColour = (0.8667, 0.8078, 0.7333) = (221,206,187)/255` exactly, and
`uAmbientColour = (0.6060, 0.5649, 0.5128)`, which is `uSunColour × 0.69922` in all three channels, and
0.69922 = 179/256 = the default ambient intensity (file 6 offset 12). The captured
`uInvSunDirection = (-0.5392, 0.6470, -0.5392)` = `normalize(-50, +60, -50)`, i.e. the default stored direction
(-50,-60,-50) with y negated [V rs3shaders/index.ts:49,56,62]. Hence:

```
sunColourU     = rgb(sunColour)/255 × sunIntensity            (sunIntensity = u16@10 / 256; 1.0 in the capture)
ambientColourU = rgb(sunColour)/255 × ambientIntensity        (u16@12 / 256)
invSunDirRS    = normalize(dx, -dy, dz)                       (RS: x east, y up, z north)
invSunDirThree = normalize(dx, -dy, -dz)                      (our axes: z = -north; RSMV also flips z, index.ts:116)
```

The colour is used **without** sRGB→linear conversion in the capture [V index.ts:62] (minimap pass) [I for the main pass].

### 4.2 What RSMV's viewer does (for comparison)

- Fixed lights for every scene: `AmbientLight(white, 0.7)`, `DirectionalLight(white, 1.0)` at (75, 300, -75),
  `HemisphereLight(white, 0x888844, 1.0)` [V viewer/threejsrender.ts:160-172]. Nothing from file 6 is used.
- Terrain: `MeshPhongMaterial({ shininess: 0 })` with vertex colours, patched to blend 3 texture slots
  [V 3d/mapsquare.ts:2858-2876; 3d/modeltothree.ts:111-170]. Locs/models: `MeshStandardMaterial` (roughness 1,
  metalness 0 unless a compound map), plus normal/emissive/metal maps when present [V 3d/modeltothree.ts:420-494].
- Vertex colours are HSL→RGB bytes [V 3d/meshes/rt7model.ts:163,205; utils.ts:373-440] passed to three.js unchanged,
  so three treats them as **linear**; textures are tagged sRGB; output is sRGB [V viewer/threejsrender.ts:127;
  3d/modeltothree.ts:433]. Material base colour is pre-mixed into vertex colours:
  `c = c × (1 - f) + 255 × f × baseColour` [V 3d/modeltothree.ts:655-695].
- Fog: `THREE.Fog`, colour from file 3 env fog colour (white if none), near 80 / far 250 scene units
  [V viewer/threejsrender.ts:173,274-289]; skybox as in §2.3.
- Under three r155+ (RSMV uses ^0.186 [V ../package.json:59]) physically based light units divide diffuse by π, so the
  effective light on a sun-facing surface is ≈ (0.7 + 1 + 1·N·L)/π ≈ 0.6–0.8 and ≈ 0.4 on surfaces facing away [I].
  That, not the data, is why RSMV looks darker and more contrasted than our renderer.

### 4.3 Baked per-vertex "classic" lighting

- NXT models carry vertex normals and per-vertex colours; RSMV bakes no lighting into colours [V 3d/meshes/rt7model.ts].
- Configs still contain the classic RS2 lighting ops: loc `0x1D ambient (u8)`, `0x27 contrast (i8)`
  [V opcodes/locs.jsonc:40,46]; item `0x71 ambiance (i8)`, `0x72 contrast (i8)` [V opcodes/items.jsonc:67-68];
  spotanim `0x07 / 0x08` [V opcodes/spotanims.json:7-8]. RSMV never reads them (no use in `3d/`) [V grep].
- Usage in 950 [C]: loc op 29 in 91842 of 140252 locs (mode 25), op 39 in 64009 (mode 15); item op 113 in 7206 of
  63414 items, op 114 in 2244. In classic RS2 they were offsets to the software renderer's per-face light
  (ambient + 64, contrast + 768) [I, outside knowledge]. Whether NXT still uses them (e.g. as a brightness/contrast
  tweak on the GPU) is [U]; ignore them for now.

### 4.4 Colours [O]

- **Vertex colours** come from the client's 65536-entry HSL table, not a textbook HSL conversion:
  `l = L/128`, `s = S/8 + 1/16`, `h = H/64 + 1/128`, then standard HSL→RGB and per channel `floor(256 × c^0.7)`
  (`clientColour.ts: clientHslToRgb`). Packed 127 is (254, 254, 254), not white.
- Locs (op 29, "ambient", default 0), NPCs (op 100) and items (op 113) scale HSL lightness before the table:
  `L' = min(127, ((64 + ambient) × L) >> 7)`, so by default locs and NPCs are drawn at **half** lightness.
  Player kits are halved too. This replaces §4.3's "ignore them" [I]. Checked against the icons of a live backpack: only with
  halved lightness do the colours of their untextured faces fit (docs/formats/interfaces.md).
- Terrain underlays: lightness × 74/127 (`scaleUnderlayLightness`). Overlays given as RGB go RGB → client HSL → table
  (`rgbToClientHsl`), so they take the same table quantisation as everything else.
- In the shader every vertex colour is linearised with `c × c` (gamma 2, as the NXT `SRGBToLinear`); textures are
  sampled as sRGB.

### 4.5 Light [O]

```
ambient  = sunRgb/255 × ambientIntensity(@10) × SH(n)     (SH: the light probe of the square, below)
sun      = sunRgb/255 × sunIntensity(@12) × max(N·L, 0)   (L = normalize(dx, −dy, −dz) in our axes)
lit      = (ambient + sun) × albedo                       (linear)
```

Normals are in world space (`mat3(modelMatrix) × normal`). They are **not** flipped on the back of a face: none of the
captured client shaders reads `gl_FrontFacing` [C, searched].

**Light probe** [O docs/CACHE.md, `LightProbeManager`]: the client draws a 32² cube of the world from 5000 RS units above each map square and turns it into nine
numbers per colour (spherical harmonics). So shade takes its colour from the sky above and the ground below, which makes it warmer and darker than
one fixed set of numbers. `lightProbe.ts` does this for the square in view, one side of the cube per frame, and turns from one to the next in 0.75 seconds; until the first is there, the client's
fixed default is used.

### 4.6 Fog, scattering and output [O]

```
fogEnd    = draw distance: 29, 64, 96 or 128 tiles by the client's setting, plus 2 [O]; we use 64 × radius + 2
fogStart  = fogEnd × fogStartFraction(@32)
fog       = clamp((d − fogStart)/(fogEnd − fogStart), 0, 1) × fogEnabled(@34)
m         = −density(@52) × max(d − start(@56), 0)
tint      = mix(tint(@68), 1, max(dir·L, 0)²)                    (dir = view ray; brighter toward the sun)
outS      = exp(m × outAmount(@80))                               per channel
inS       = inAmount(@92) × (1 − exp(m × tint))
colour    = lit × outS × (1 − fog) + mix(inS, fogColour, fog) × exposure
```

Output pass (the world renders linear into a half-float target, then one full-screen pass):

```
e   = min(exposureKey(@158) / geometric mean luminance, maxAutoExposure(@162))   (5 and 3.5 in Lumbridge)
U2(v) = (v(0.22v + 0.03) + 0.002) / (v(0.22v + 0.3) + 0.06) − 1/30
out = sqrt(clamp(U2(c × e)/U2(maxWhite) − U2(minBlack), 0, 1))
```

`sqrt` is the engine's `LinearToSRGBRunescape` (§4.1). Code: `packages/rs3-render/src/lighting.ts`
(`envState`, `lightingGlsl`) and `postProcess.ts` (the output pass, §4.9).

The pictures of the minimap (`uMapLight`) have a light of their own, the same everywhere [C950]: to the sun (-0.539, 0.647, 0.539) in our axes, sun (0.867, 0.808, 0.733), surroundings (0.606, 0.565, 0.513),
and nothing else: no fog, shadow, highlight, exposure or tone mapping. `colour = albedo × (surroundings + sun × N·L)` is shown as it is, without gamma. Textures are read as linear, so a loc shows
`linear texel × vertex colour`, which is dark; the ground takes the square root of that where its material pulls to grey. Measured against a picture of Lumbridge: most of the ground, the trees and the bridge within a few of 255 [S].

### 4.7 Sun shadows [O]

The client uses cascaded sun shadow maps (`DirLightShadowAtten`, `uSunlightViewMatrix`) [V loc-frag:1709-1716]; OpenRS
uses one map [O Engine/Rendering/ShadowMap.cs]. We use **two** [I, sizes chosen for this renderer]: a near one of 72×72
tiles drawn every frame, and a far one of 288×288 tiles drawn again when the view has moved 24 tiles or the sun has
changed, and otherwise every 3 seconds. Where the near map fades out at its edge, the far one takes over:

```
light camera  orthographic, 72 x 72 tiles and 160 deep (far: 288 x 288 and 500), looking along −sunDir (L as §4.5)
              eye = focus + L × half the depth; focus = where the view ray meets the ground, at most 40 tiles ahead
              (30 tiles when the camera looks level or up); the focus is snapped to whole shadow texels in
              light space so shadows do not shimmer while the camera moves
casters       opaque and alpha-tested (cutout) geometry, both faces, polygon offset (factor 1.5, units 4);
              blended geometry and water cast nothing; an opened roof (locs.md §8) still casts its shadow [C, 950: shadow passes skip the roof test]
receive       p = shadowMatrix × (world + n × 0.03 tiles)                       (normal offset; far map 0.15)
              pcf = mean of 3×3 depth-compare taps one texel apart (each tap hardware 2×2 filtered)
              s = min(1, pcf + 1 − strength(@24))                               (@24 clamped to [0,1])
              s = mix(1, s, clamp(10 × distance to the map edge in map units, 0, 1))  (fades out at the edge)
              outside the map, or where N·L ≤ 0: s = 1
sun term      sunColour × max(N·L, 0) × s                                       (ambient and SH untouched)
```

Lumbridge has strength 1.0 (full shadows), the swamp 0.7 and the squares east of Lumbridge 0.8 [C, via our decoder].
Our maps are 4096² each, 9 and 36 RS units per texel. Actors cast with their CPU-posed geometry (the
placeholder capsules too). The minimap and item icons render without shadows (§4.6). Code:
`packages/rs3-render/src/sunShadow.ts` (`SunShadow`), `lighting.ts` (`shadowAtten`, `shade`),
`Rs3ThreeWorldRenderer.renderShadows()` (`shadows = false` turns them off).

### 4.8 Sky box [O]

Data: environment @194 names a sky box config (index 2, group 29, file = id; §2.3). Decoder:
`packages/rs3-formats/src/skybox.ts` (`decodeSkyBox`; opcodes 1, 4, 5, 6 as §2.3; unknown opcodes and trailing bytes
throw). In the 950 cache 196 sky boxes exist, 159 with a model; in 952 200 and 163 [C, `skybox.test.ts`].

Model: op 5's model, loaded like any model (RS units → tiles, `z` flipped) [O Engine/Scene/SkyboxMeshBuilder.cs;
same as RSMV's 1/512 scale V viewer/threejsrender.ts:290-299]. Lumbridge's sky 148 is model 121699: one mesh of 649
vertices, up to 8146 units (~16 tiles) from the origin, material 13536 (v0, blended, bake fraction 255, brightness 10)
[C]. Vertex colours of textured faces go through the client's face-colour bake [O]:

```
grey  = 0x808080                                   (section lightness 64)
rgb   = (f × grey + (256 − f) × rgb) >> 8          per channel; f = material bake fraction (v0), 0 for v1 materials
rgb   = min(255, rgb × (256 + brightness) >> 8)    brightness = the v0 byte our decoder calls "specular"
```

so Lumbridge's white sky colour becomes grey 133 (≈ 0.27 linear) under the texture. (Our loc/actor path still mixes
towards the material's base colour instead; see §6.)

Drawing [O Engine/Rendering/WorldRenderer.cs DrawSky, Shaders.cs]: after clearing to the fog colour, the dome is drawn
centred on the camera (rotation only), without depth test or depth write, both faces, alpha-blended, before the world,
into the same linear HDR target (so the output pass of §4.6 applies). It is unlit and has no distance fog:

```
albedo   = texel (sRGB → linear) × baked vertex colour²,   alpha = texel alpha × vertex alpha
e        = fogStartFraction(@32)^@43 × @39                 (angle fog exponent; Lumbridge 0.65, swamp 0.006)
angleFog = clamp((1 − clamp(dir.y + @47, 0, 1))^e, 0, 1)   (dir = view direction, y up)
sky      = mix(albedo, fogColour, angleFog × fogEnabled)
         + max(dir·L, 0)^(128 e) × clamp(e × dir.y, 0, 1) × scatteringEnabled × fogEnabled     (sun glow)
```

So in the swamp (e ≈ 0.006) the sky is pure fog colour, in Lumbridge a blue gradient that thins into the fog towards the
horizon. Where an environment has no sky box (−1) or its model is missing, the fog-coloured clear remains (as RSMV).
On a sky box change the old dome fades out and the new one in over one second once its model has loaded [I; OpenRS
swaps]; the other environment values blend as §5.3. Our vertex shader writes `z = w`, so the dome is never cut by the
host camera's far plane. Code: `skyMaterial.ts`, worker message `skybox`, `Rs3ThreeWorldRenderer.selectSky/renderSky`.
Evidence: `docs/evidence/lighting-skybox-*.jpg`, `lighting-shadows-{on,off}-lumbridge.jpg`.

---

### 4.9 Exposure, glow and colour grading [O Engine/Rendering/PostProcess.cs]

`postProcess.ts`, in this order, on the linear half-float picture (4 samples per pixel, resolved before this):

1. Corners (§4.10) darken the ambient part only.
2. **Glow**: pixels brighter than the threshold (@178 → 1.1) are kept, clamped to `maxAutoExposure`, blurred in five steps
   (four diagonal taps each, 0.5 to 3.5 pixels away) and added × scale (@174 → 0.25).
3. **Exposure**: the mean of `log(luminance)` over a 64×64 copy of the picture gives the geometric mean; §4.6 has the rule.
   Daylight in Lumbridge is dark enough to hit the limit 3.5, so it only moves in bright places [I, the pictures look so; not measured].
4. The film curve and the square root of §4.6. Operators: 0 and 1 Reinhard, 2 Hejl, 3 Uncharted 2, 4 another filmic, 5 ACES.
5. **Colour grading**: a sprite of 256×16, sixteen squares of 16×16 side by side (red to the right, green down, blue by
   square), looked up with the finished colour, mixed in by its weight. Up to three tables at once while areas change.

### 4.10 Corners (ambient occlusion) [O]

Horizon based, at full resolution from depths and normals: reach 250 RS units, angle bias 0.1, result to the power 2.75;
four directions of four steps, turned per pixel in a 4×4 pattern, then smoothed along depth in both directions.
Those three numbers are the client's [O]; the number of steps is ours [I, cost]. `ambientOcclusion.ts`.

### 4.11 Surfaces and reflections [O], [V loc-frag]

Two kinds of highlight, by material version (models.md §5):

- **v0**: `albedo × fresnel(0.65) × (exponent + 2)/8 × (N·H)^exponent`.
- **v1**: GGX with the compound map's metalness and roughness; without that map metalness 0, roughness 0.9 [V shader]. The diffuse part is lessened by
  `f0 + (max(1 − roughness, f0) − f0) × (1 − N·V)^5`.

The shader can also add the reflection of the surroundings (the cube of @196, × @20, horizon @16). Glass and falling water have it (`surroundings` in `lighting.ts`, without the horizon [I]). Everything else does without: measured against two pictures of the live game, stone and
cloth are only right without it [C]. In the client one switch turns it on for all materials of this kind, metal too [O], so metal goes without as well.
Light thrown by water comes on top: [terrain.md §5.2](terrain.md).

Cubes: material 13612 in Lumbridge and on the tutorial island, 11973 in its cave, 13810 in the swamp [C].

### 4.12 Point lights [O]

```
far    = distance² / radius²                                      (nothing from 1 on)
around = max((clamp(N·L, −wrap, 1) + wrap) / (1 + wrap), 0)
light  = colour × intensity × strength(t) × (1 − far)^falloff × (diffuse × around + highlight × max(N·L, 0))
```

A light shines on floors and tiles, never by height [C, from the program and `EvaluatePointLights`]. Its floors are those of the map
files: its own, with flag 8 all above too, with 16 all below. Its tiles are the rows of §2.4. What is lit asks for one floor:

| What | Floor | Tile |
|---|---|---|
| Loc | the one in the locations file, also where it is seen on another (bridges, roofs) | one for the whole loc: where it stands [I which of a large one; ours: its south-west one] |
| Animated loc | as above | each pixel's |
| Ground | that of its tile in the map file [I; the client asks with the number of the mesh] | each pixel's |
| Actor | the one it stands on; on a bridge 1 [I, the client showed no such exception] | each pixel's |

So a lantern under a wall walk does not light the barrels on top, however near they are. `locHome.ts` gives each vertex its loc's tile and
floor. `pointLights.ts` keeps a picture of the loaded tiles for each floor with the four strongest lights [I, cost]: in the whole cache
99.8% of the lit tiles have no more than that, the fullest has 12 [C].

**Not handled: the server's packets** [C, from the tutorial capture]. `pointlight_colour` (id, colour, duration),
`pointlight_intensityscale` (id, intensity, duration) and `pointlight_enabled` name lights by id. For them the map lights have to keep their
ids and the ones that are off, and `PointLights` needs a fade per light. How an id relates to file 7 is [U].

### 4.13 Changing environments [O]

All numbers move linearly to the new square's over 5 seconds; sky dome, reflection cube and film operator switch
(`blendEnv`). Who is suddenly somewhere else, by a teleport or a cut of the camera, sees the new one at once [I] (`EnvChange`):
the live server sends `environment_override` with 5000 and then 1750 ms on the way into the catacombs of The Blood Pact and
keeps the screen black for six ticks [C], so little of the old sky is left over the new place there either. The packet `environment_override` is not handled: a u64 of which values it sets (bits 0–3 sun colour, ambient, sun,
shadow; 6–7 fog; 12–14 glow; 15 reflection cube; 16 sky; 17 colour table), the values, then the transition in ms (1750 seen on
the live server) [O layout]; 0 clears it. The tutorial capture only ever clears [C]; Lumbridge's graveyard sets one [C: The Blood Pact, tick 21]. Needed for it: a second `EnvState` over the square's, and a
blend time per change. The game's "Skybox and filters" setting may need the same: [UI-GUIDE.md](../UI-GUIDE.md), brief Q.

---

## 5. Earlier recommendation (superseded by §4.4–4.13)

### 5.1 Data path

1. In the worker, decode file 6 for each loaded square (`parseEnv` over the §2.2 layout; ignore fields we don't use).
   Fall back to the file 3 op 0x00 fields plus the §2.1 defaults only if file 6 is missing (never in 950 [C]).
2. Post one compact `Environment` per square with the square message:
   `{ sunRgb, sunIntensity, ambientIntensity, dir:[dx,dy,dz], fogRgb, fogDist:f52[1], fogDensity:f52[0], skybox, brightness:f16[2] }`.
3. Main thread: keep a `Map<squareKey, Environment>`.

### 5.2 Uniforms (one global set, shared by all materials)

RS3 sets one environment per frame, not per mesh (all captured uniforms are scalars per draw) [I]. Make one shared
uniforms object and reference it from the terrain, model and water materials:

```
uSunDir      vec3  normalize(dx, -dy, -dz)                        (our axes)
uSunColour   vec3  sunRgb/255 * sunIntensity
uAmbient     vec3  sunRgb/255 * ambientIntensity
uFogColour   vec3  srgbToLinear(fogRgb/255)
uFogParams   vec2  (fogStart, fogEnd) in tiles
uExposure    float tuning constant (start ~0.55, tune against RS3 screenshots) [I]
```

Shader (terrain and models, linear space):

```
albedo   = srgbToLinear(vertexColour) mixed with linearised texture exactly as today
nrm      = normalize(vNormal)                                          (replaces abs())
lit      = albedo * (uAmbient + uSunColour * max(dot(nrm, uSunDir), 0.0)) * uExposure
d        = distance(cameraPosition, worldPos)                           (tiles)
fog      = clamp((d - uFogParams.x) / (uFogParams.y - uFogParams.x), 0, 1)
colour   = mix(lit, uFogColour, fog)  → colorspace_fragment (linear → sRGB)
```

- **Vertex colours must be linearised** (`pow(c, 2.2)`, or `c*c` to match RS's gamma-2 `SRGBToLinear`), as the
  textures already are. This is the main fix for the washed-out look.
- Ambient + sun reaches ~1.85 × albedo in Lumbridge, so an exposure factor is needed; RS3's own post pass is unknown
  [U]. Choose one global constant (not per square) and, optionally, multiply by `f16[2]` (0.4–1.0 per square), which
  behaves like a per-area brightness [I, try it and compare].
- Remove the `HemisphereLight`/`DirectionalLight` from the scene, or keep them only for any `MeshStandardMaterial`
  (actors) and drive them from the same environment: ambient = `uAmbient`, directional = `uSunColour` along `uSunDir`
  (multiply intensities by π if those materials use physically based lighting) [I].
- Fog distance: use `fogEnd = f52[1] / 512` tiles (Lumbridge 49.8, swamp 4.9) and `fogStart = 0.5 × fogEnd`
  as a first guess [I]; clamp `fogEnd` to at least our draw distance minus one square so fog hides the edge of loaded
  terrain. Offset 32 (`fog@32`) and `f52[0]` are not understood [U]; do not build on them yet.
- `scene.background` = fog colour (as RSMV) until the skybox is implemented; then render the skybox model
  (config 2/29 op 0x05) in a separate pass centred on the camera, unlit, before the world [V viewer/threejsrender.ts:290-299,415-421].
- Shadows: RS3 has cascaded sun shadows [V loc-frag:1709-1716]: §4.7.

### 5.3 Per square vs per area, and transitions

- Environments change often: 2529 of 4230 east-west adjacent square pairs have different file 6 records [C].
  Lumbridge town (49–50, 50–51) shares one environment; the swamp (49–50, 49) and the east (51, 50–51) differ.
- Select the environment of the square that contains the **camera's focus** (player tile), not each mesh's square.
  Lighting the terrain per square would show seams at every square boundary [I].
- On a change: §4.13.
- Squares without file 6 (only file 5, or no group): keep the previous environment.

---

## 6. Open questions

1. Volumetric light (sun shafts) is not drawn. What it would add [C, from the shader and the numbers of @104]: over 20 tiles scatter and loss are 1.3% of the light, and
   of that little reaches an eye that does not look into the sun: about 1.5% of the sun's colour at 40° from it, under 0.1% with the sun behind. The game's camera
   always looks at least 22° down, so no shafts can be seen there. Leaves do not sway either: no model shader of the client moves vertices by time or wind [C, searched].
2. Auto exposure follows the picture at once; whether and how fast the client eases it is unknown [U].
3. Not implemented: shadows of point lights; sky box opcodes 1
   (low-detail material), 4 and 6 (box material) are decoded but unused (cube-map sky boxes are not drawn) [U].
5. (Resolved: textured faces of locs and actors get the grey pull of models.md §5 too.)
4. (Resolved by OpenRS: the fog fields, the output pass, ambient vs sun, offset 14 = shadow intensity.)
6. (Resolved: file 7 is §2.4, file 8 is terrain.md §5.1.)
7. Whether NXT applies loc/item ambient/contrast ops [U].
8. (Resolved: linearly over 5 seconds [O], §4.13.)
9. (Resolved: the minimap has a fixed light and no gamma, §4.6.)

---

## 7. Implementation checklist (minimal, in order)

1. `rs3-formats`: `decodeMapEnvironment(file6)` for offsets 0–33, 52–59, 194–197 (+ raw bytes for the rest);
   throw on size ≠ 227 (UnknownFormatError).
2. Worker: attach the decoded environment to each square message.
3. Render: shared uniform block; linearise vertex colours; new lighting + fog formula in terrain/model/water shaders.
4. World renderer: pick the environment under the player, blend, update uniforms and background each frame.
5. Done: sky box pass (§4.8), sun shadows (§4.7), §4.9–4.13.

---

## 8. Evidence [C]

Scripts in the session scratch directory (`…/scratchpad/light/`): `survey.ts` (fetches every index 5 group that has
file 6), `extra.ts` + `an4.ts`…`an9.ts` (file 3 extra and file 6 analysis), `env6.ts` (file 6 layout), `ids.ts`,
`cfg.ts`, `locs.ts`.

- Index 5: 8675 groups; 5173 with file 6 (file sets `0,1,3,4,5,6,7,8` ×3302, `0,3,5,6,7,8` ×1826,
  `0,1,2,3,4,5,6,7,8` ×41, `0,2,3,5,6,7,8` ×4), 3502 with only file 5. Survey fetched 5174 groups, 664 MB, **0 failures**.
- **File 6**: 5173/5173 are 227 bytes; the §2.2 layout consumes every record exactly, 0 failures, 0 non-finite floats
  (one denormal at offset 47 in a single square). 1714 distinct records.
- **File 3 extra block**: 5173/5173 parse to the exact end of the buffer, **0 failures** (10 squares have an empty block).
  Op sequences: `80,0,2` ×1197, `80,0,2,3` ×725, `0,2` ×430, `80,81,0,1,2` ×165, … Env op 0x00 present in 5104 squares
  (59 without). Flag byte 0xFF in 1555 squares, 0xEF in 290, 0x80 in 318, …
- Cross-check file 3 → file 6 (value equal in every square where file 3 has the field): sun colour 3745/3745 @0;
  direction 4148/4148 @4; sun intensity 4337 @10; ambient 3843 @12; secondary 3745 @14; fog colour 4556 @28;
  fog parameter 4118 @32; skybox 3844 @194; env texture 4995 @196; op 0x02 5046 @170; op 0x03 1316/1316 @199.
- Defaults (file 6 value when file 3 lacks the field, single value in all such squares): sun 0xFFFFFF (1428),
  direction (-50,-60,-50) (1025), sun intensity 295 (836), ambient 179 (1330), secondary 307 (1428),
  fog 0xC8C0A8 (617), fog parameter 0 (1055), env texture 0xFFFF (178), skybox 0xFFFF (1329), op 0x02 (0,0,0) (127).
- Value spreads: 558 sun colours (top: FFFFFF ×1428, EBDDA0 ×362, DDCEBB ×260); sun direction y always < 0;
  sun intensity 0.8…1.5 typical; ambient 0.70…2.0; 460 fog colours (0 ×741 = black, mostly underground).
- Skybox config group 29: 196 files; skyboxes 148 / 138 / 174 decode with model ids via op 0x05 [C].
- Loc/item lighting ops: 140252 locs and 63414 items decoded with our parsers, 0 failures; counts in §4.3.
- Capture consistency: `uAmbientColour / uSunColour` = 0.69922 in R, G and B; `uInvSunDirection` = normalised
  (-50, 60, -50) (§4.1).
