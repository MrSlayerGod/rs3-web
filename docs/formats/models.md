# RS3 (NXT, build 950) models: index 47 "ob3/RT7" format and rendering rules

Clean-room specification. It was written by reading RSMV (`upstream/rsmv`, commit a92b892), but it contains no RSMV code.
All paths below are relative to `upstream/rsmv/src/`. Each statement is tagged:

- **[V file:line]**: verified; RSMV's code does this at that location.
- **[I]**: inferred. This is reasoning, outside knowledge, or a consequence of the code, not something one line states.

"RSMV does X" describes the reference behaviour. Where RSMV is plainly buggy or only approximate, the spec says so.

**Notation and endianness.** This format mixes byte orders. Read this carefully before you read the tables.

| Spec type | Meaning | Source |
|---|---|---|
| `u8` / `i8` | 1 byte unsigned / signed | [V parser/opcode_reader.ts:1588-1597] |
| `u32be` | 4-byte unsigned, **big**-endian (RSMV's scalar `uint`) | [V parser/opcode_reader.ts:1608-1612] |
| `u16le` / `u32le` | 2/4-byte unsigned, **little**-endian (`ushort le` / `uint le`) | [V opcodes/typedef.jsonc:20-21; parser/opcode_reader.ts:1619-1628] |
| array element `i16`, `u16`, `i8` | Bulk arrays are copied raw into a typed array, so they are **little-endian** (on a little-endian host) | [V parser/opcode_reader.ts:7-18,717-731] |
| array element `f32be` | Bulk float32, **big**-endian (`float_be`, byte-swapped after the copy) | [V parser/opcode_reader.ts:17,727-729] |
| array element `f32le` | Bulk float32, little-endian (`float`) | [V parser/opcode_reader.ts:16] |
| `half16be` | IEEE half float stored **big**-endian; see section 2.5 | [V 3d/meshes/rt7model.ts:82-93; utils.ts:353-370] |
| `LIST<len, T>` | a length prefix of type `len`, then that many `T` | [V parser/opcode_reader.ts:717-723,792-801] |

Bulk arrays are written as `count × T` where `count` comes from an earlier field (it is not re-read from the stream) [V parser/opcode_reader.ts:961-1022].

---

## 1. Container and location in the cache

| Item | Value | Source |
|---|---|---|
| Index (archive) | 47 | [V constants.ts:24] |
| Group id | = model id | index 47 is not in `mappedFileIds`, so the archive size is 1: group = model id, file 0 [V cache/index.ts:212-222,237-247] |
| File in group | file id 0, the only file | [V parser/filelookup.ts:232-244; parser/jsondecoders.ts:283] |
| Group compression | normal JS5 container. The reference table 255.47 is LZMA (our own finding, `docs/CACHE.md:37`) | [I] |
| Group count (build 950) | 145,735 (our own finding, `docs/CACHE.md:39`) | [I] |

- RSMV uses index 47 ("nxt" model mode) whenever the cache has index 47. It falls back to index 7 (old RT5 models) only if 47 is missing [V 3d/modeltothree.ts:264-266,566-577,624-631]. Build 950 has index 47.
- The whole decompressed file is one model. RSMV's generic decoder raises an error if bytes are left over, but only for files under 100,000 bytes. Larger files only log a warning [V parser/jsondecoders.ts:32-51].

---

## 2. Byte layout

### 2.1 Header

| Order | Field | Type | Notes |
|---|---|---|---|
| 1 | `format` | u8 | Meaning unknown. Not used [V opcodes/models.jsonc:2] |
| 2 | `version` | u8 | Selects layout A (`version <= 3`) or layout B (`version > 3`) [V models.jsonc:3,13,61] |
| 3 | `always_0f` | u8 | Named after its observed value 0x0F. Not used [V models.jsonc:4] |
| 4 | `meshCount` | u8 | number of mesh blocks (layout A) or render groups (layout B) [V models.jsonc:6,13,90] |
| 5 | `unkCount0` | u8 | RSMV reads no data for it [V models.jsonc:7] |
| 6 | `unkCount1` | u8 | count of trailing 39-byte records [V models.jsonc:8,113] |
| 7 | `unkCount2` | u8 | count of trailing 50-byte records [V models.jsonc:9,114] |
| 8 | `unkCount3` | u8 | count of trailing 18-byte records [V models.jsonc:10,115] |
| 9 | `unkCount4` | u8, **only if `version >= 5`** (else 0) | trailing records of 0 bytes [V models.jsonc:11,116] |

Then comes layout A **or** layout B, and then the trailer (section 2.4).

Which version build 950 files use is not stated in RSMV. RSMV's model-hash tool says layout B is "the new model format" [V 3d/modeltothree.ts:875]. **[I]** Most or all build-950 files are layout B, but a decoder must support both, dispatched on `version`.

### 2.2 Layout A (`version <= 3`): independent meshes

`meshCount` blocks, one after the other [V models.jsonc:13-60]. Each block holds its own vertices:

| Order | Field | Type / count | Present if | Source |
|---|---|---|---|---|
| 1 | `flags` | u8 | always | :14 |
| 2 | `unkint` | u32be | always | :15 |
| 3 | `material` | u16le; **material id = value − 1** (0 → −1, meaning no material) | always | :16-18; accum semantics [V parser/opcode_reader.ts:1041-1059] |
| 4 | `faceCount` | u16le | always | :20 |
| 5 | face colours | `faceCount × u16` (LE), packed HSL | `flags & 0x01` | :22,30 |
| 6 | face alpha | `faceCount × u8` | `flags & 0x02` | :23,31 |
| 7 | face bone ids | `faceCount × u16` (LE) | `flags & 0x04` | :24,32 |
| 8 | index buffers (LODs) | `u8 lodCount`, then per LOD: `u16le n`, then `n × u16` (LE) | always | :36 |
| 9 | `vertexCount` | u16le | `flags & 0x01` (else 0) | :38 |
| 10 | positions | `vertexCount × 3 × i16` (LE) | `flags & 0x01` | :39 |
| 11 | normals | build ≥ 887: `vertexCount × 3 × i8`; older builds: `× 3 × i16` | `flags & 0x01` | :40-43 |
| 12 | tangents | build ≥ 906: `vertexCount × 2 × i16` (LE); older builds: none | `flags & 0x01` | :44-48 |
| 13 | UVs | build ≥ 887: `vertexCount × 2 × half16be`; older builds: `× 2 × f32le` | `flags & 0x01` | :49-52 |
| 14 | vertex bone ids | `vertexCount × u16` (LE) | `flags & 0x08` | :25,53 |
| 15 | skin | `u32le skinWeightCount`; `skinWeightCount × u16` (LE) bone ids; `skinWeightCount × u8` weights | `flags & 0x20` | :27,55-59 |

Flag bit 0x10 is `isHidden`. RSMV skips hidden meshes entirely [V models.jsonc:26; rt7model.ts:122]. Bits 0x40 and 0x80 are not read.

Notes:
- The `n` of each index buffer counts **indices**, not triangles. Triangles are consecutive triples (a triangle list) [V rt7model.ts:162-166]. RSMV comments that this u16 count overflows for meshes with more than ~22k faces, and the real client's workaround is unknown [V models.jsonc:34-35]. In layout B five of the 147,618 models of 952 overflow it (104781, 123741, 125796, 129744, 136535): with 65,536 more the file is read to its last byte, which is how `groupSizes` in `model.ts` finds the number.
- RSMV renders LOD 0 only. All LODs index the same vertex arrays [V rt7model.ts:123-125,184-188].
- `vertexCount` is u16, so every index fits in u16.
- Item 9 depends on `flags & 0x01`. RSMV assumes positions are always present. A mesh without bit 0x01 would crash its converter [V rt7model.ts:127-129]. **[I]** Skip such a mesh.
- For build 950 the build-gated rows resolve to: i8 normals, tangents present, half-float UVs, trailer record sizes 39/50/18.

### 2.3 Layout B (`version > 3`): one shared vertex pool plus render groups

One `meshdata` block [V models.jsonc:61-111]:

| Order | Field | Type / count | Present if | Source |
|---|---|---|---|---|
| 1 | `flags` | u8 (same bit meanings as layout A) | always | :62,66-71 |
| 2 | `positionFormat` | u8 | always | :63 |
| 3 | `faceCount` | u16le (not needed for decoding) | always | :64 |
| 4 | `vertexCount` | **u32le** | always | :73 |
| 5 | positions | `positionFormat == 0`: `vertexCount × 3 × i16` (LE); `== 1`: `vertexCount × 3 × f32be`. Any other value makes RSMV fail. | `flags & 0x01` | :74-77 |
| 6 | normals | `vertexCount × 3 × i8` | `flags & 0x01` | :78 |
| 7 | tangents | `vertexCount × 2 × i16` (LE) | `flags & 0x01` | :79 |
| 8 | UVs | `vertexCount × 2 × half16be` | `flags & 0x01` | :80 |
| 9 | vertex bone ids | `vertexCount × u16` (LE) | `flags & 0x08` | :81 |
| 10 | skin | per vertex: `u16le k`, `k × u16le` bone ids; then `u16le k2`, `k2 × u8` weights | `flags & 0x20` | :83-86 |
| 11 | vertex colours | `vertexCount × u16` (LE), packed HSL | `flags & 0x01` (**not** a colour flag) | :87 |
| 12 | vertex alpha | `vertexCount × u8` | `flags & 0x01` (**not** bit 0x02) | :88 |
| 13 | vertex "face bones" | `vertexCount × u16` (LE) | `flags & 0x04` | :89 |
| 14 | render groups | `meshCount` × render-group record (below) | always | :90 |

Render-group record [V models.jsonc:90-110]:

| Order | Field | Type | Notes |
|---|---|---|---|
| 1 | `flags` | u8 | bit 0x02 = `hasVertexAlpha` (makes the group transparent), bit 0x10 = `isHidden`; the other bits are copies of the layout-A meanings and are unused here |
| 2 | `unkint` | u32be | unknown |
| 3 | `material` | u16le; **material id = value − 1** | [V :101-102; parser/opcode_reader.ts:961-971,1007] |
| 4 | `unkbyte2` | u8 | unknown. RSMV guesses it might be the "32-bit indices" flag |
| 5 | `indexCount` | u16le | number of indices |
| 6 | indices | if meshdata `vertexCount <= 0xFFFF`: `indexCount × u16` (**LE**); else `indexCount × u32` (**BE**) | RSMV reads LE and then byte-swaps every u32 [V models.jsonc:106-109; rt7model.ts:244-253] |

Conversion rules [V rt7model.ts:240-272]:
- Skip a render group if it is hidden or has `indexCount == 0`.
- Each remaining group becomes one draw mesh. It has its own index list (a triangle list) and its own material id. It shares all vertex attributes with the other groups. RSMV records the min/max index used (`vertexstart`, `vertexend = max+1`) only for its own vertex merging.
- The meshdata `isHidden` bit is ignored. Only the per-group bit counts.
- **[I]** In practice there is one render group per material, which is how the file is split into meshes. RSMV does not enforce this.

### 2.4 Trailer (both layouts)

After layout A or B, in this order [V models.jsonc:113-116]:

| Field | Record size at build ≥ 923 (older) | Count | RSMV use |
|---|---|---|---|
| `unk1Buffer` | 39 bytes (37) | `unkCount1` | kept as opaque bytes |
| `unk2Buffer` | 50 bytes (44) | `unkCount2` | kept as opaque bytes |
| `unk3Buffer` | 18 bytes (16) | `unkCount3` | kept as opaque bytes |
| `unk4Buffer` | 0 bytes | `unkCount4` | nothing |

RSMV uses none of these. They are billboards, particle sources and effectors: section 6.2.

### 2.5 Element decodes

**Positions.** For `i16`, convert to float without scaling [V rt7model.ts:63-66]. For `f32be`, use the value as is.

**Normals.** These are `i8` triples. RSMV does not trust their scale. It computes `len = hypot(x,y,z)` (if `len == 0`, it uses 1), multiplies each component by `127/len`, rounds, and stores the result as a normalized signed byte (so /127 gives about a unit vector) [V rt7model.ts:95-114]. **[I]** Normalising the float vector gives the same result. RSMV has a TODO: zero normals stay (0,0,0), and it is not known what the client does with them [V :104-106]. The pre-887 `i16` normal variant goes through the same path.

**Tangents.** Two i16 per vertex. Read and ignored. The encoding is unknown.

**UVs (half16be).** Let `h = (b0 << 8) | b1` from the two file bytes in order. Then `sign = h & 0x8000`, `e = (h >> 10) & 0x1F`, `m = h & 0x3FF`, and the value is `(m/1024 + (e == 0 ? 0 : 1)) × 2^(e−15)`, negated if the sign bit is set [V utils.ts:353-370; rt7model.ts:82-93].
- RSMV's subnormal case (`e == 0`) uses `2^-15`. The IEEE value is `m/1024 × 2^-14`, so RSMV is off by 2× there. `e == 31` is not special-cased (no Inf/NaN) [V utils.ts:364-365].
- **[I]** Use a correct IEEE half decoder. The difference only affects values below 6.1e-5.
- RSMV applies no flip, offset or scale to UVs. They go straight to three.js `uv` [V rt7model.ts:89; modeltothree.ts:811].

**Packed HSL colour (u16).** See section 4.1.

---

## 3. Coordinate system, units, winding

- **Units.** One map tile = 512 model units. The viewer scales its model root by 1/512 [V viewer/threejsrender.ts:157,294,673]. Map rendering places locs at `tile × 512` and does not rescale models (apart from the loc's own scale/128) [V 3d/mapsquare.ts:26,1580-1588]. Unscaled `i16` positions are therefore in 1/512-tile units.
- **Y is up as stored.** RSMV does not flip Y (the viewer root scale has +1/512 for Y) [V viewer/threejsrender.ts:157]. Its directional light sits at +y [V threejsrender.ts:163-164]. Its bounding-box code treats y=0 as the model's foot/origin and the top as max y [V 3d/modeltothree.ts:838-848; rt7model.ts:278-290]. **[I]** NXT model vertices are y-up. The RS "y-down" convention belongs to older formats and some config offsets: RSMV negates `placement.translateY` [V 3d/mapsquare.ts:1601-1606].
- **Z is mirrored on display.** The viewer root scale is (1/512, 1/512, **−1/512**) [V viewer/threejsrender.ts:157]. **[I]** RS world +z (north) then maps to three.js −z. RSMV applies this mirror once at the scene root, not per model. Our renderer must do the same, or flip z and reverse winding together.
- **Winding / culling.** RSMV uses three.js `MeshStandardMaterial` with the default `side` (front faces only). It never sets DoubleSide for models [V 3d/modeltothree.ts:420-507]. **[I]** three.js keeps front faces correct under a negative-determinant (mirrored) world matrix. So in RSMV, front faces are the triangles that are counter-clockwise, seen from outside, in the model's **stored** coordinates read as a right-handed frame. If you mirror z and do not compensate, reverse the index order of every triangle.

---

## 4. Colours, alpha, lighting

### 4.1 Packed HSL → RGB [V utils.ts:433-440,373-406]

```
H6 = (c >> 10) & 0x3F ;  S3 = (c >> 7) & 0x07 ;  L7 = c & 0x7F
h = H6 / 63 ; if h > 0.5 then h = h − 1        (h in (−0.5, 0.5])
s = S3 / 7 ;  l = L7 / 127
standard HSL→RGB: if s == 0 then r=g=b=l
  else q = (l < 0.5) ? l·(1+s) : l + s − l·s ;  p = 2l − q
       r = hue(p,q,h+1/3); g = hue(p,q,h); b = hue(p,q,h−1/3)
  hue(p,q,t): wrap t into [0,1] by ±1 once;  t<1/6 → p+(q−p)·6t;  t<1/2 → q;
              t<2/3 → p+(q−p)·(2/3−t)·6;  else p
bytes = round(r·255), round(g·255), round(b·255)
```
- There is no extra brightness, gamma or lookup table: this is plain HSL. The `h > 0.5` shift has no effect because the hue wraps [I].
- **[I]** The real client probably uses a 64K palette with brightness/gamma, but RSMV does not model it.
- Material base colours use the same decode, as floats [V 3d/materials/jmat.ts:86].

### 4.2 Building the vertex colour attribute

The result is RGBA8, normalized, 4 components [V rt7model.ts:158-178,201-214].
- **Layout A (per-face):** loop over faces `i` in order. For each of the 3 corners, look up the vertex through LOD-0 indices `[3i..3i+2]`. Write RGB = HSL(colour[i]) and A = alpha[i] if there is a face-alpha array, else 255. When faces share a vertex, the **last face written wins** (RSMV does not split vertices) [V :162-176]. With no colour array, there is no colour attribute.
- **Layout B (per-vertex):** RGB = HSL(colour[v]), A = alpha[v] (255 if the array is missing) [V :204-212].
- **Alpha meaning:** RSMV uses the byte directly as alpha: 255 = opaque, 0 = fully transparent. It does not invert it [V :171,206].
- Whether a mesh is transparent is decided separately: layout A uses "the face-alpha array exists"; layout B uses render-group flag 0x02 [V :190,268].

### 4.3 Combining with the material [V 3d/modeltothree.ts:655-697,420-507]

Material fields (`baseColorFraction f` in [0,1], `baseColor` RGB float, diffuse id, alpha mode) come from index 26. See `terrain.md` §1.6 for the material subset and section 5 below. In `applyMaterial`:

1. `vertexAlphaAttr` = "a colour attribute exists and has 4 components". For ob3 this is true whenever colours exist [V :656-657].
2. `needsVertexColours = f != 1 || baseColor != (1,1,1) || no diffuse texture || vertexAlphaAttr` [V :661-662].
3. If `needsVertexColours` and `f != 0`, then per vertex and channel `out = clamp(old × (1−f) + f × baseColor × 255)`, where `old` = 255 if there is no colour attribute. Alpha is copied unchanged [V :664-692].
   If `needsVertexColours` and `f == 0`, the colours stay as they are.
   If `!needsVertexColours`, the colour attribute is deleted [V :694-696].
4. The three.js material uses vertex colours if `f != 1 || no diffuse || meshHasVertexAlpha` [V :494].
5. **[I]** three.js standard shading: `diffuse = texture(sRGB→linear) × vertexColour` (RGBA; the vertex colour is treated as **linear**, which is a colour-space mismatch). Alpha = `texAlpha × vertexAlpha`. Then PBR lighting with the default roughness 1, metalness 0, output sRGB [V viewer/threejsrender.ts:127].
6. Viewer lights: ambient white 0.7; directional white at (75,300,−75); hemisphere sky white / ground 0x888844 [V viewer/threejsrender.ts:160-172]. These are RSMV's own lights. **[I]** They are not the client's.

**Alpha state** [V 3d/modeltothree.ts:422-423]: `alphaTest = 0.5` if alpha mode is "cutoff", else 0.1 (RSMV's TODO: the material's own `alphacutoff` is ignored). `transparent` (blending on) = `meshHasVertexAlpha || alphamode == "blend"`.

The minimap variant has its own shader and grey base colour. It is out of scope [V :502-505,660].

---

## 5. Materials and textures per mesh

- **One material per draw mesh:** each layout-A mesh, or each layout-B render group. The id is `u16le − 1` [V rt7model.ts:189,267].
- **Material −1 (untextured):** RSMV's `defaultMaterial()` is used: no textures, repeat/repeat wrapping, `baseColorFraction 0`, `baseColor (1,1,1)`, opaque, cutoff 0.1 [V 3d/modeltothree.ts:306-307; materials/jmat.ts:25-38]. The result is lit vertex colour only, and it is blended only if the mesh has vertex alpha. **[I]** If such a mesh also has no colours, three.js will sample a missing colour attribute (black, or undefined behaviour). Default to white.
- **Material lookup (build 950):** index 26, group 0, file = material id [V 3d/modeltothree.ts:256-262,338-340]. RSMV converts it as in `terrain.md` §1.6 [V materials/jmat.ts:44-105]. Summary for v0 materials:
  - diffuse texture id = **material id** (build > 838) when op 1 is present, else the `diffuse` field, else the material id if `textureflags & 0x11`.
  - wrap U from `texrepeatflags & 7` and wrap V from `(textureflags >> 2) & 7`: 0 = mirror, 1 = repeat, other = clamp.
  - alpha mode 0/1/other = opaque/cutoff/blend.
  - `uvAnim = animtexU/V / 32768`.
  - `baseColorFraction = extra.baseColorFraction / 255`.
  - `baseColor` = HSL(extra.baseColor), or white if it is 0.
  - `stripDiffuseAlpha` = (alpha mode is opaque).
- **Texture fetch:** the index depends on the detected texture mode: DDS 52 (if it has more entries than BMP), BMP 54, PNG 53. KTX 55 is never auto-selected. Group = texture id, file 0 [V 3d/modeltothree.ts:377-418,522-535,584-611; cache/index.ts:244-246].
- **32 px padding:** cache material textures are atlas-ready with 32 px of padding on every side. RSMV crops it on load: the result is `(w−64) × (h−64)`, starting at (32,32) [V materials/textures.ts:97-110,146-166; materials/ddsimage.ts:100-117]. Model UVs are then applied to the **cropped** image, with 0..1 covering the inner texture, wrapped by the material's wrap modes [V 3d/modeltothree.ts:424-438]. **[I]** Model UVs therefore assume the unpadded texture; the padding only serves the client's atlas filtering. The inner width is `64 << sizeLog`, the byte before the texture id (v1) or the first byte of the material (v0); the normal maps and foam of water have no padding, so do not take it for granted [C].
- **Opaque materials:** texture alpha is forced to 255 (`stripAlpha`) [V materials/textures.ts:160-164; modeltothree.ts:428].
- **Sampling:** colour space sRGB; mag filter linear; min filter nearest-mipmap-nearest with generated mipmaps [V 3d/modeltothree.ts:429-436].
- **UV orientation:** RSMV builds a `DataTexture` from top-down RGBA rows and does not set `flipY`. **[I]** Under three.js's defaults (no flip for DataTexture), `v = 0` samples the **first (top) row** of the cropped image. If you upload with a bottom-up convention, use `v' = 1 − v`.
- **Normal / compound maps** [V 3d/modeltothree.ts:440-492]:
  - Normal map: RSMV reads G as normal X and A as normal Y, rebuilds Z, and uses R × diffuse as the emissive map.
  - Compound map: R = metal, G = roughness, remapped for three.js.
  - These are optional for a first decoder.
- **UV animation:** RSMV only stores `uvAnim` in `userData` and does not animate it in this code path [V 3d/modeltothree.ts:497-501]. **[I]** The rate is a UV offset per unknown time unit.

### 5.1 What we do (as the client) [O], [C: 25,747 materials decode]

The worker gives every material in use a row of numbers and its textures a layer in one of six arrays by size and kind (colour and data, 512, 256 and 128 each);
both are freed when no loaded square uses them (`materialRegistry.ts`, `gpuMaterials.ts`, `materialGlsl.ts`).

- **Refraction** (v1, flag bit 11: 3 × f32, the second the index of refraction, 1.33 for falling water, 1.52 for glass) [O]: the surface is put together over the picture of everything solid by the
  texture's alpha, also at alpha mode 0, and looks that picture up 64 fine units along its normal. The client takes those 64 from a setting and not from the material.
  It also mirrors the surroundings ([lighting.md §4.11](lighting.md)), which is most of what one sees of falling water. The blur of what is behind, by roughness, is not done. Where there is no such picture (interfaces, mirror image, minimap) it is blended.
- **Grey pull** (instead of §4.3): under a texture, vertex colour = mix(colour, grey, fraction/256) × (1 + brightness/256), squared, × texel.
  Grey is `2 × (64 + the loc's ambient)`, so 128 as a rule. v0: both numbers are in the material. v1: fraction = 1 − its vertex colour amount, which is mostly 0, so the tint is just grey.
- **Normal map**: alpha = x, green = y, z rebuilt, × the material's normal scale; red = how much it glows, in the material's glow colour.
- **Compound map** (v1): red = metalness, green = roughness × the material's multiplier. Without one metalness 0, roughness 0.9. The vertex colour does not tint metal.
- **See-through batches** are sorted by triangle, far to near, when the camera has moved [I] (`blendOrder.ts`).
- **Scrolling** (`uvAnim`): v0 stores it raw; repeats per second = raw × 127 / 32767 / 64. v1 stores floats.
- **Cutout** uses the material's own cutoff byte (127 without one).
- v0 materials all have bit 0x08 set, so it cannot mean "receives no shadow", as one might read it [C].

---

## 6. Skinning, bones, extra data (layout only)

### 6.1 Bones

- **Vertex bone ids** (flag 0x08), u16 per vertex: these drive the old transform-based animations. Mapping: `0xFFFF → 0`, otherwise `id + 1`. Slot 0 gets weight 255; slots 1–3 are 0 [V rt7model.ts:68-80]. Id 0 is RSMV's synthetic root bone. `bonecount = max mapped id + 2` [V :291-297].
- **Skin** (flag 0x20): these are the new skeletal weights, up to 4 per vertex [V rt7model.ts:131-156,216-235].
  - Layout A: a flat stream. For each vertex, read up to 4 (id, weight) pairs from the two parallel arrays. A weight of 0 means "remainder" = 255 − (sum of the earlier weights of this vertex), and it **ends** that vertex's list. A nonzero weight is taken as is. RSMV checks that the stream is fully consumed (`skinWeightCount`) [V :138-153].
  - Layout B: an explicit list per vertex, with the same remainder/terminate rule [V :219-232].
  - Ids: `0xFFFF → 0`, others unchanged. RSMV has a TODO: this should probably be `id + 1`, as for bone ids [V :145,228]. Weights are normalized u8 (/255). `skincount = max id + 2` [V :298-304].
- **Face bone ids** (flag 0x04): per face in layout A, per vertex in layout B. Read and ignored [V models.jsonc:32,89].
- `unkint` (u32be) in each mesh or render group, and `unkbyte2`: unknown.
- **Client merge quirk:** RSMV optionally replicates a client merge bug for player models. Vertices at the same position copy the bone ids and weights of the first one [V 3d/modeltothree.ts:699-776]. Animation work only.

### 6.2 Particles / billboards

- No particle, billboard or effector data is decoded by RSMV for index-47 models.
- Own finding for build 952, little-endian [C: 1,394 billboards and all their values are sane]:
  - `unk1`, 39 bytes, a **billboard**: a flat picture that always faces the camera. u8 [U], u16 material + 1, u16 [U], u16 count (always 1), f32 x, y, z, width, height,
    u16 HSL, u8 opacity, u16 label, u16 face label, i16 bone, u16 group (what the frame steps 9 and 10 name, [animation.md §3.1](animation.md)), u8 how many units nearer to the camera it is drawn.
    The first byte is probably a priority [I]; nothing in the data makes one additive. Its colour is pulled to the material's grey like that of faces, and the shader squares
    texture × colour including the alpha [V billboard shader], so soft edges are much softer than the texture looks.
  - `unk2`, 50 bytes, a **particle source**: u16 what it gives off (bit 15: a system of index 61, otherwise an emitter of index 27 group 0), then three corners of a triangle:
    f32 x, y, z, i16 label, i16 bone. See [particles.md](particles.md).
  - `unk3`, 18 bytes, an effector that pushes particles of models nearby [I]: skipped.

---

## 7. Gaps, unknowns, RSMV TODOs

1. Meaning of `format`, `always_0f`, `unkCount0` (no data read for it), `unkint`, `unkbyte2`, the tangent encoding, and the trailer records [V models.jsonc:2-11,15,99,104,113-116].
2. Which `version` values occur at build 950 is not established. **[I]** Support A and B.
3. The u32 index-width switch is inferred by RSMV from `vertexCount > 0xFFFF`. RSMV suspects it may really be a flag bit (`unkbyte2` or `flags & 0x80`). Why u32 indices are big-endian while everything else is LE is also unknown (RSMV's own "?????") [V models.jsonc:105-108].
4. Layout A: the u16 index-count overflow for meshes with more than ~22k faces is unresolved [V models.jsonc:34-35].
5. Zero-length normals: the client's behaviour is unknown [V rt7model.ts:104-106].
6. The skin id offset (+1 or not) is unresolved [V rt7model.ts:145].
7. RSMV's half-float subnormals are wrong by 2× (section 2.5).
8. Layout-A per-face colour → shared-vertex "last face wins" is an RSMV approximation. **[I]** The client likely splits vertices or uses flat colour per face. For exactness, un-index the face-coloured meshes.
9. The material's `alphacutoff` is ignored; the fixed alphaTest is 0.5 for cutoff and 0.1 otherwise [V 3d/modeltothree.ts:422].
10. Colour space: HSL bytes are fed to three.js as linear vertex colours. No client gamma or brightness is applied (section 4). Lighting is RSMV's own, not the client's.
11. A layout-A mesh without positions (`flags & 0x01` clear) is not handled by RSMV.
12. Files ≥ 100,000 bytes with leftover bytes are accepted silently. This could hide misparses of `unkCount0` data [V parser/jsondecoders.ts:46-49].
