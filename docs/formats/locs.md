# RS3 (NXT, build 950) map objects ("locs"): file formats and placement algorithm

Clean-room specification. It was written by reading RSMV (`upstream/rsmv`, commit a92b892), but it contains no RSMV code.
Paths are relative to `upstream/rsmv/src/`. Tags follow `terrain.md`:

- **[V file:line]**: verified; RSMV's code or opcode data does this at that location.
- **[I]**: inferred. This is reasoning, outside knowledge, or a consequence of the code, not something one line states.

"RSMV does X" describes the reference behaviour. Where RSMV is approximate or plainly odd, the spec says so (see also §7).
Units, axes, the tile grid, corner heights and visual levels are those of `terrain.md` §2: 512 units per tile, `x` = east,
`z` = north, `y` = up, a height step of 32 units, and heights that accumulate per level.

Primitive types (big-endian unless noted) [V parser/opcode_reader.ts:1587-1700, opcodes/typedef.jsonc]:

| Name | Encoding |
|---|---|
| u8 / i8 / u16 / i16 / u24 / i32 | fixed width, big-endian; i = two's complement |
| varu16 | byte `b0`. If `b0 < 0x80`, value = `b0`. Else value = `((b0 & 0x7F) << 8) | b1` (2 bytes). Range 0..32767 |
| tailed varu16 | repeat: read a varu16 `v` and add it to a sum; stop after the first `v != 0x7FFF`; result = sum [V opcode_reader.ts:1453-1472] |
| varu32 | u16 `w0`. If `w0 & 0x8000 == 0`, value = `w0` (2 bytes). Else value = `((w0 & 0x7FFF) << 16) | u16 w1` (4 bytes) |
| vari16 | like varu16, but the 7-bit (1 byte) or 15-bit (2 byte) payload is sign-extended |
| modelref | at build >= 670 a **varu32**, before that a u16 [V typedef.jsonc "item_modelid"] |
| string | Latin-1 bytes up to a 0x00 terminator, which is consumed (build > 377; older builds end at 0x0A) [V opcode_reader.ts:1097-1121] |
| bool | one byte that must be 0 or 1; anything else is a decode error [V opcode_reader.ts:1774-1779] |
| flag | no bytes; the opcode's presence sets the field to `true` (a few opcodes set `false`, §2.1) [V typedef.jsonc "true"/"false"] |

An unprefixed "array" in RSMV's opcode data has a **varu16** count unless a count type is given [V opcode_reader.ts:859].

---

## 1. Location file (map-square file 0)

### 1.1 Where it is

Index 5, group `sqz * 128 + sqx`, sub-file id 0. The sub-file is found by its id in the group, not by its position [V constants.ts:5,115; 3d/mapsquare.ts:966,1024].
A square without this file has no locs [I; 3d/mapsquare.ts:1023]. The parse must consume the whole file; RSMV warns or throws when bytes are left over [V parser/jsondecoders.ts:36-48].

### 1.2 Byte layout

The file is two nested, zero-terminated, delta-coded lists [V opcodes/mapsquare_locations.json; nullarray semantics opcode_reader.ts:866-890,929-930; accumulator opcode_reader.ts:1041-1056]:

```
id = -1
loop:                                   # outer list: one entry per distinct loc id
    d = tailed varu16
    if d == 0: end of file
    id = id + d
    pos = 0                             # reset for each id
    loop:                               # inner list: placements of this id
        p = varu16
        if p == 0: end of this id's list
        pos = pos + p - 1
        lz    = pos         & 63        # local z (RSMV calls it "y")
        lx    = (pos >> 6)  & 63        # local x
        plane = (pos >> 12) & 3
        b = u8
        rotation = b & 3
        type     = (b >> 2) & 31
        if b & 0x80: extra = read_extra()
        else:        extra = none
```

- The terminator test applies to the **summed** tailed value, so a 0x7FFF chunk followed by 0x00 adds 0x7FFF and does not terminate [V opcode_reader.ts:1461-1470; nullarray :876-881].
- `pos` is 14 bits (z:6, x:6, plane:2). Bits above 13 are discarded by the masks [V mapsquare_locations.json "ref" bit ranges; opcode_reader.ts:969].
- Ids are strictly increasing in a well-formed file, and so are positions within one id, because a delta of 0 would end the list [I].

**Optional placement override (`read_extra`)**, present when bit 7 of the type byte is set [V mapsquare_locations.json; bitflag means `value & (1 << bit)`, opcode_reader.ts:503-505]:

| Order | Field | Type | Present if `flags & ...` |
|---|---|---|---|
| 0 | flags | u8 | always |
| 1 | rotation quaternion | 4 x i16 | 0x01 |
| 2 | translateX | i16 | 0x02 |
| 3 | translateY | i16 | 0x04 |
| 4 | translateZ | i16 | 0x08 |
| 5 | uniform scale | u16 | 0x10 |
| 6 | scaleX | u16 | 0x20 |
| 7 | scaleY | u16 | 0x40 |
| 8 | scaleZ | u16 | 0x80 |

How they are applied is in §3.3. Bits 2-6 of the type byte give 32 type values; only 0..22 are meaningful (§2.3) [I].

### 1.3 Worked example

Bytes: `83 E8  82 95  29  90 02  D8 10 01 00  00  00`

| Bytes | Decode |
|---|---|
| `83 E8` | varu16 = `(0x03 << 8) | 0xE8` = 1000. id = -1 + 1000 = **999** |
| `82 95` | p = 0x295 = 661. pos = 0 + 661 - 1 = 660 → lz = 20, lx = 10, plane 0 |
| `29` | 0b0010_1001: rotation 1, type 10, no extra |
| `90 02` | p = 0x1002 = 4098. pos = 660 + 4097 = 4757 → lz = 21, lx = 10, plane 1 |
| `D8` | rotation 0, type `(0xD8 >> 2) & 31` = 22, extra present |
| `10 01 00` | flags 0x10 → uniform scale = 0x0100 = 256 (2.0x) |
| `00` | end of id 999's placements |
| `00` | end of file |

---

## 2. Loc config (index 16)

### 2.1 Location and container

Loc `id` lives in index 16, group `id >> 8`, file `id & 255` (256 files per group, for build >= 488) [V cache/index.ts:217,237-246].
The record is a sequence of `[u8 opcode][payload]`, ended by opcode 0x00. An unknown opcode is a hard decode error [V opcode_reader.ts:117-133,199,226].
Fields that are absent stay absent, with no default stored. Defaults are applied where the field is used [V opcode_reader.ts:133].

### 2.2 Opcode table (build 950 payloads)

Line numbers refer to `opcodes/locs.jsonc`. "RSMV use" marks the fields the map renderer reads; every other field is decoded and ignored for rendering.

| Op | Hex | Field | Payload at build 950 | RSMV use | jsonc line |
|---|---|---|---|---|---|
| 1 | 01 | models | u8 n; n x { u8 shapeType; u8 m; m x modelref }. Before build 582: n x { 1 modelref; u8 type } | **yes** | 3 |
| 2 | 02 | name | string | label only | 12 |
| 3 | 03 | examine (old) | string | – | 13 |
| 5 | 05 | models (alt) | u8 n; n x { u8 type; u8 m; m x modelref }; then u8 k; k x (2 x modelref) (tail ignored) | **yes**, only if op 1 absent | 15 |
| 14 | 0E | width (size x) | u8 | **yes** | 29 |
| 15 | 0F | length (size z) | u8 | **yes** | 30 |
| 17 | 11 | walkable | flag | collision | 31 |
| 18 | 12 | allows line of sight | flag | collision | 32 |
| 19 | 13 | deletable? | bool | – | 33 |
| 21 | 15 | follow floor (contour to terrain) | flag | **yes** | 34 |
| 22 | 16 | unknown | flag | – | 35 |
| 23 | 17 | occludes (→ false) | flag (false) | – | 36 |
| 24 | 18 | animation (seq id) | varu32 | not on maps | 37 |
| 27 | 1B | blocks movement | flag | collision | 38 |
| 28 | 1C | wall-kit related | u8 | – | 39 |
| 29 | 1D | ambient | u8 | – | 40 |
| 30-34 | 1E-22 | actions 0..4 | string each | – | 41-45 |
| 39 | 27 | contrast | i8 | – | 46 |
| 40 | 28 | recolour pairs | varu16 n; n x (u16 from, u16 to), packed HSL | **yes** | 47 |
| 41 | 29 | retexture pairs | varu16 n; n x (u16 from, u16 to), material ids | **yes** | 48 |
| 42 | 2A | recolour palette | varu16 n; n x i8 | – | 49 |
| 44, 45 | 2C, 2D | unknown | u16 | – | 50-51 |
| 54-57 | 36-39 | unknown | flag | – | 52-55 |
| 60 | 3C | old map function | u16 | – | 56 |
| 62 | 3E | mirror | flag | **yes** | 57 |
| 64 | 40 | unknown | flag | – | 58 |
| 65, 66, 67 | 41-43 | scaleX, scaleY, scaleZ | i16 each (128 = 1.0) | **yes** | 59-61 |
| 68 | 44 | mapscene (old) | u16 | – | 62 |
| 69 | 45 | clickbox related | u8 | – | 63 |
| 70, 71, 72 | 46-48 | translateX, translateY, translateZ | i16 each | **yes** | 64-66 |
| 73 | 49 | unknown ("floor locs only") | flag | minimap only (§3.6) | 67 |
| 74 | 4A | unknown | flag | – | 68 |
| 75 | 4B | items on its tiles lie on top of it [I: true for the tables on which the wiki has the pots of Lumbridge kitchen and Mill Lane Mill; seen in the client] | bool | **yes** | 69 |
| 77 | 4D | morph (varbit/varp) | u16 varbit; u16 varp; varu16 n (u8 before 910); n x modelref; modelref default | **yes** (§4) | 70 |
| 78 | 4E | sound | u16 sound; u8 | – | 75 |
| 79 | 4F | background sounds | u16; u16; u8; varu16 n; n x u16 | – | 76 |
| 81 | 51 | unknown | u8 | – | 81 |
| 82 | 52 | unknown (floor decor) | flag | – | 82 |
| 88, 89, 90, 91 | 58-5B | members / unknown | flag | – | 83-86 |
| 92 | 5C | morph with extra id | u16 varbit; u16 varp; modelref extra; varu16 n (u8 before 910); n x modelref; modelref default | **yes** (§4) | 87 |
| 93 | 5D | tilt x/z | i8, i8 | – | 93 |
| 94 | 5E | under water | flag | – | 94 |
| 95 | 5F | ceiling-follow height offset | i16 (build >= 596; before: no bytes, value 0) | **yes** | 95 |
| 96, 97, 98 | 60-62 | unknown / ground-decor / animated texture | flag | – | 96-98 |
| 99, 100 | 63, 64 | unknown | u8; u16 | – | 99-100 |
| 101 | 65 | unused | u8 | – | 101 |
| 102 | 66 | mapscene id | u16 | 2D map only (§3.7) | 102 |
| 103 | 67 | occludes (→ false) | flag (false) | – | 103 |
| 104 | 68 | interactable related | u8 | – | 104 |
| 105 | 69 | invert mapscene | flag | – | 105 |
| 106 | 6A | animation variants | varu16 n; n x (varu32 seq, u8 weight) | – | 106 |
| 107 | 6B | map label | u16 | – | 107 |
| 108-111 | 6C-6F | unknown (player-owned house related) | flag | – | 108-111 |
| 113 | 71 | unknown | u8 | – | 112 |
| 150-154 | 96-9A | members actions 1..5; we show them in the place of actions 1..5 (783 locs, never both kinds in one place) | string each | – | 113-117 |
| 160 | A0 | quests | varu16 n; n x u16 | – | 118 |
| 162 | A2 | unknown | i32 | – | 119 |
| 163 | A3 | unknown | 4 raw bytes | – | 120 |
| 164, 165 | A4, A5 | unknown | i16 | – | 121-122 |
| 166 | A6 | unknown | u16 | – | 123 |
| 167 | A7 | floor thickness | u16 | – | 124 |
| 168, 169 | A8, A9 | unused | flag | – | 125-126 |
| 170, 171 | AA, AB | wall-kit related | varu16 | – | 127-128 |
| 173 | AD | sound related | u16; u16 | – | 129 |
| 177 | B1 | recolourable | flag | – | 130 |
| 178 | B2 | sound related | u8 | – | 131 |
| 186 | BA | unknown | u8 | – | 132 |
| 188, 189 | BC, BD | unknown | flag | – | 133-134 |
| 190-195 | BE-C3 | action cursors 0..5 | u16 each | – | 135-140 |
| 196, 197 | C4, C5 | unknown | u8 | – | 141-142 |
| 198, 199, 200 | C6-C8 | invisible? / floor overlay? / unknown | flag | – | 143-145 |
| 201 | C9 | unknown | 6 x vari16 | – | 146 |
| 202 | CA | unknown | u8 | – | 147 |
| 203 | CB | unknown (click zone?) | flag | – | 148 |
| 204 | CC | particle systems and where they are ([particles.md §1](particles.md)) | u8 n; n x 27 bytes | – | 149 |
| 205 | CD | model morph set | see below | – | 150 |
| 206 | CE | unknown | u16 bytelength; varu16 n; n x 37 raw bytes | – | 151 |
| 207 | CF | morph v2 | as op 77, but varbit is **u24** | **yes** (§4) | 155 |
| 208 | D0 | morph-with-extra v2 | as op 92, but varbit is **u24** | **yes** (§4) | 160 |
| 209 | D1 | model morph set v2 | as op 205 | – | 166 |
| 249 | F9 | params | u8 n; n x { u8 kind; u24 key; i32 if kind == 0; string if kind == 1; nothing otherwise } | – | 167 |

**Model morph set (ops 205/209)** [V typedef.jsonc "modelmorphs"]: u16; varbit (**u24** at build >= 950, else u16); u16 varp; u8 flags.
Then, in this order, each block is present only when its flag bit is set, and each is u8 count x { u8 value; u8 count x entry }:

- bit 0x01, model entries: u16, u16, varu32 model, u8 c, then c (<= 3) further u8.
- bit 0x02, head models: u16, u16, varu32.
- bit 0x04, retextures: u16, u16, u16 material, u16 material.
- bit 0x08, recolours: u16, u16, u16 colour, u16 colour.
- bit 0x10, retints: u16, u16, u32.

A trailing u16 default follows. RSMV decodes all of this but never renders it [I; no use outside the parser].

Varu16 counts (ops 40, 41, 42, 106): RSMV reads them as varu16. This is identical to a u8 count for values below 128. Whether the
client actually uses a u8 is unknown [I].

### 2.3 Shape types and model lists

Each entry of op 1 pairs a **shape type** with a list of model ids. A loc can have several entries, with different types or repeated types.

| Type | Meaning (RSMV comments, [V 3d/mapsquare.ts:1676-1696]) | Models used (§3.4) |
|---|---|---|
| 0 | straight wall | type 0 |
| 1 | wall, short corner | type 1 |
| 2 | wall, long corner (half stored, drawn twice) | type 2 (x2) |
| 3 | wall end / pillar | type 3 |
| 4 | wall decoration | type 4 |
| 5 | wall decoration on inside of wall (offset) | **type 4** |
| 6 | wall decoration, diagonal, inside | **type 4** |
| 7 | wall decoration, diagonal, outside (225°) | **type 4** |
| 8 | both 6 and 7 | **type 4** (x2) |
| 9 | diagonal wall | type 9 |
| 10 | scenery (most objects) | type 10 |
| 11 | diagonal scenery | **type 10**, extra 45° |
| 12-21 | roof pieces (straight, corners, concave, flat, overhangs) | same type |
| 22 | ground decoration | type 22 |

**Model selection** [V 3d/mapsquare.ts:1655-1675]: to draw "model type T", take every op-1 entry whose type equals T, in file order, and
emit all its model ids, in order, with the same transform. If op 1 is absent, use the op-5 entry list instead. If no entry matches, the
placement draws **nothing**; RSMV has no fallback such as "use the only list" [V same].

---

## 3. Placement

### 3.1 Per placement: footprint and level

For each placement (in file order: id ascending, then placement order) [V 3d/mapsquare.ts:1767-1817]:

```
tx = squareTileX + lx ; tz = squareTileZ + lz        # absolute tile coords (square origin = sq*64)
calling = tile(tx, tz, plane)                         # from the padded grid (terrain.md §2.4)
if calling is missing: drop the placement
cfg = resolved config (§4)
sx = cfg.width  or 1 ; sz = cfg.length or 1
if rotation is odd: swap sx, sz
visual = max(visualLevel of tile(tx+dx, tz+dz, plane)) for dx in 0..sx-1, dz in 0..sz-1  (missing tiles skipped; starts at calling's)
effLevel = calling.effectiveLevel                      # plane, or plane-1 under a bridge (terrain.md §2.5); can be -1
```

- `visualLevel` is the per-tile value of `terrain.md` §2.5. The loc is drawn in the object mesh of level `visual` [V 3d/mapsquare.ts:1643; :738-746].
- Heights are sampled on `plane`, the raw level from the file, not on `effLevel` [V 3d/mapsquare.ts:1631-1633,1457-1460].
  On a bridge, a loc stored on plane 1 therefore stands on the level-1 terrain heights.
- `effLevel` only selects the 2D overlay floor (§3.7). Overlays skip locs with `effLevel == -1`; 3D meshes do not [V 3d/mapsquare.ts:1538].

### 3.2 Transform built from config and placement

All quantities are in world units. `origin` is the footprint centre [V 3d/mapsquare.ts:1575-1638]:

```
originX = (tx + sx/2) * 512 ; originZ = (tz + sz/2) * 512          # sx,sz after the swap
T = (4*cfg.translateX, -4*cfg.translateY, 4*cfg.translateZ)        # absent → 0; note the y sign flip
S = (cfg.scaleX, cfg.scaleY, cfg.scaleZ) / 128                     # absent → 128
R = rotation about +y by rotation * 90°                            # three.js convention, see below
if rotation is odd: swap S.x and S.z
if cfg.mirror:     S.z = -S.z
T += (originX, 0, originZ)
if minimap variant: T.y -= 0.2 * 512
if extra present:
    T += (extra.translateX or 0, -(extra.translateY or 0), extra.translateZ or 0)   # NOT multiplied by 4
    if extra.scale is non-zero: S *= extra.scale / 128
    if any of extra.scaleX/Y/Z is non-zero:
        S *= (extra.scaleX ?? 128, extra.scaleY ?? 128, extra.scaleZ ?? 128) / 128   # a present 0 stays 0
    if extra.rotation present: q = (-r0, r1, -r2, r3) / 32768 as (x,y,z,w);  R = q * R   # applied after R, in world space
mode = "followfloorceiling" if cfg has op 95
       else "followfloor"   if cfg has op 21
       else "simple"
ceilOffset = cfg.op95 value or 0
```

- The factor 4 on config translation and the divisor 128 on scale are RSMV estimates. Its comments say "seems right" and "estimated fit was 127.5" [V :1575,1581].
- The extra quaternion is not normalised. The x and z signs are flipped "to flip the y axis" [V :1617-1627].
- **Rotation direction.** RSMV uses a right-handed rotation about +y by `θ = rotation·π/2`: `x' = x cosθ + z sinθ`, `z' = −x sinθ + z cosθ` [V :1591; three.js].
  Seen from above (north up, east right) this is **clockwise**. Rotation 1 maps local +x (east) to −z (south) [I, arithmetic].
  This agrees with RSMV's wall collision and 2D wall shapes. A type-0 wall with rotation 0/1/2/3 lies on the **W/N/E/S** edge
  of its tile; a type 1/3 corner sits at the **NW/NE/SE/SW** corner [V 3d/meshes/meshutils.ts:325-336; 3d/mapsquare.ts:1835-1850,1950-1966].
- The model's local origin goes to the footprint centre. Model coordinates are used raw, with no axis flip; NXT model y is up [V 3d/meshes/rt7model.ts:63-66; I for "y up"].

**Per-vertex matrix** [V 3d/mapsquare.ts:483-489]: `M = Translate(T − (rootX, 0, rootZ)) · Rotate(R) · Scale(S)`. Here
`rootX = squareTileX*512`, and the same for z. Positions are therefore emitted relative to the square origin, and the batched mesh is placed at
`(rootX, 0, rootZ)` [V :1211-1214]. If `det(M) < 0` (mirror, or a negative scale), every triangle's 2nd and 3rd indices are swapped
[V :2202-2208].

### 3.3 Height: sampling and contouring

`H(gx, gz, L)` is the terrain height at fractional **absolute tile** coordinates [V 3d/mapsquare.ts:557-574]:

```
t = tile(floor gx, floor gz, L); if missing → 0
if t is a water tile → t.water.y00 (flat water surface, terrain.md §5)
fx = gx - floor gx ; fz = gz - floor gz
→ bilinear of t's corners y00,y01(E),y10(N),y11(NE) (terrain.md §2.3)
```

A level outside 0..3, such as `plane + 1` when plane = 3, finds no tile and returns 0 [I; getTile does not range-check the level, :640-645].

Every model vertex `v` (model space) is mapped as follows [V 3d/mapsquare.ts:491-534]:

```
p = M · v                                  # square-relative
gx = (p.x + rootX)/512 ; gz = (p.z + rootZ)/512
simple:             p.y += H(originX/512, originZ/512, plane)          # one height for the whole loc
followfloor:        p.y += H(gx, gz, plane)                            # each vertex follows the ground
followfloorceiling: w   = v.y / h  (h = loc model height, below; if h <= 0 then w = v.y)
                    fl  = H(gx, gz, plane)
                    ce  = H(gx, gz, plane+1) - ceilOffset
                    p.y = p.y - v.y + ce*w + fl*(1-w)
```

- In "simple" mode the sample point is the footprint centre `origin`, without translations or wall-decor offsets. For an odd-size
  footprint this is the middle of a tile, i.e. the average of its 4 corners. For an even size it is a tile corner, which takes the NE tile's `y00` [I, arithmetic].
- `h = maxY − minY`, taken over **all** models of the placement. `minY` starts at 0 and `maxY` at 0, so `minY <= 0 <= maxY` [V 3d/mapsquare.ts:2036-2045,2221; 3d/meshes/rt7model.ts:278-290].
- In ceiling mode, `v.y` is the **raw** (unscaled, unrotated) model y. Subtracting it keeps only what `M` added beyond the raw y: translation, plus the effect of scale or tilt [I].
- Normals are **not** adjusted for contouring (§6).

### 3.4 Shape-type specific sub-placements

`R`, `T`, `S` are from §3.2. "Rot(a)" is a rotation about +y by `a`, in the same convention. "Local offset d along x" means
`T' = T + R'·(d, 0, 0)`, where `R'` is the sub-placement's own final rotation [V 3d/mapsquare.ts:1697-1745]:

| Placement type | Emits |
|---|---|
| 11 | type-10 models with `R' = R · Rot(45°)` |
| 2 | type-2 models twice: (a) `S' = S * (1,1,-1)` (mirrored in local z); (b) `R' = R · Rot(90°)` |
| 5 | type-4 models, translated by local offset `512/6` along x (`R' = R`) |
| 6 | type-4 models, `R' = R · Rot(45°)`, local offset `0.6*512` along x |
| 7 | type-4 models, `R' = R · Rot(225°)`, local offset `0.5*512` along x |
| 8 | both the type-6 and the type-7 emission |
| anything else | models of the placement's own type, unchanged transform |

`R · Rot(a)` means that `Rot(a)` is applied first, in model space. The same follow mode, level and origin are used for all
sub-placements [V same]. The type-5 offset is a fixed approximation: the real client derives it from the wall it is attached to [I; RSMV comment :1734-1737].

### 3.5 Collision (for reference)

Only when collision is requested, and only for locs whose **raw** config is not "walkable" (op 17). For each footprint tile on `effLevel` [V 3d/mapsquare.ts:1825-1865]:
type 22 with op 27 blocks the centre. Type 0 blocks edge `rotation`. Type 2 blocks edges `rotation` and `rotation+1`. Types 1/3 block corner `rotation`.
Types 9-21 block the centre. Line of sight is also blocked unless op 18 is set. Not needed for rendering.

#### Doors

Opening a door replaces one loc with another. The loc moves to the tile across its wall and turns a quarter clockwise.
In a double door the other leaf turns counter-clockwise. From live captures (build 952.1):

| Closed (id, rotation, tile) | Open | Capture |
|---|---|---|
| 45476 r1 (3230,3235) | 45477 r2 (3230,3236) | R01, R02 |
| 36844 r2 (3207,3222,1) | 36845 r3 (3208,3222,1) | same |
| r3 (3207,3152) | 45540 r0 (3207,3151) | same |
| 36999 r2 (3239,3210) + 37002 r2 (3239,3209) | 37000 r1 (3240,3210) + 37003 r3 (3240,3209) | same |
| 45853 r2 (3273,3429) + 45855 r2 (3273,3428), Varrock's castle wall | 45854 r1 (3274,3429) + 45855 r3 (3274,3428); closes by itself after 6 ticks (`content/gates.ts`) | R12 |

Most doors have a separate config for the open version, with the same name and models and a nearby id. Some have none,
such as 12348 to 12350 in Lumbridge castle. Our server swings those with their own id, so an open one still says "Open".

Not seen in a capture, so assumed: two-leaf field gates follow the double-door rule; doors stay open until somebody
closes them; and after a climb you stand on the nearest tile from which the other end can be used.

### 3.6 Minimap variant

RSMV builds a second set of meshes for the minimap [V 3d/mapsquare.ts:1205-1207,1562-1568,1599,1643,1656]:

- Lowest LOD is used (`lod = 100`, clamped to the last LOD).
- `y` is lowered by `0.2*512`.
- Type 22 without op 73 is skipped.
- The group is `mini_objects{L}`. `L` is the visual level, but 0 when the loc was morphed or has an animation.

### 3.7 2D overlays (`map2d` mode only)

[V 3d/mapsquare.ts:1202,1432-1556]

- Types 0, 1, 2, 3 and 9 get a flat white outline shape, placed at the footprint centre with rotation `R` and in follow-floor mode on `plane`.
  The shapes have thickness `512/8` on the tile edge [V 3d/meshes/meshutils.ts:319-356]. They go into floor `effLevel`.
- A loc with op 102 gets a mapscene sprite. The sprite comes from the mapscene config (index 2, group 34, op 1 = sprite id), and RSMV
  uses frame 0 of the sprite [V 3d/modeltothree.ts:239-242; opcodes/mapscenes.json; constants.ts:135].
  It is drawn as an unrotated quad centred on the footprint centre, 128 world units per sprite pixel, with simple height, alpha cutoff and no depth test.
- Op 68 and op 105 are ignored.

---

## 4. Morph resolution (transformable locs)

**What we do** (`packages/rs3-formats/src/morph.ts`, the same for locs, NPCs and hit marks) [C]: the value `v` of the varbit, else of
the varp, picks entry `v` of the list. The list on disk has one entry more than its count says; that last one, or the extra id of op 92/208, is what is shown
when `v` is past the end. -1 shows nothing at all. The shown child replaces the parent: models, name, options, and all of the look, so what it has no field for
(offset, scale, mirroring, colours, textures, ambient) is the default and not the parent's: lodestone 124993 has an offset of its own that would lift the stones it shows off the ground. The footprint stays the parent's
where the child has none. UNRESOLVED: whether the follow-floor flag, the ceiling offset and the animation are the parent's too, as they are here. Each
player sees the child of their own variables; collision is always that of the parent. Seen with loc 36755, which is a statue, or an empty plinth when varbit 13400 is 1.

The rest of this section is what RSMV does instead.

RSMV does not evaluate varbits or varps. It picks a fixed child [V 3d/mapsquare.ts:1397-1430]:

```
child = -1
m1 = op77 or op207 ; m2 = op92 or op208
if m1: child = m1.options[0] if the list is non-empty else m1.default
if m2: child = m2.extraId                       # overrides m1 if both exist
if child == 0x7FFF or child == 0xFFFF: child = -1
if child == -1: use the raw config unchanged     # loc is NOT hidden
else: cfg = raw config, then every field present in child's config overwrites it (shallow merge)
```

- The merge is per top-level field. A field the child lacks keeps the parent's value, for example the parent's width, op 95 or recolours [V :1420-1423; fields absent when not present, opcode_reader.ts:133].
- `0x7FFF` is the "none" value as a varu32. For 0xFFFF, RSMV's comment says "old caches". A child of -1 in the real client normally means "invisible"; RSMV instead **draws the parent's own models** [I].
- Op 92's extra id is taken as the default. Its real meaning is unconfirmed [I].
- Nothing is hidden by morph logic. Placements disappear only when their calling tile is missing (§3.1), no model list matches (§2.3), or a model id fails to load. A missing model is replaced with an empty model and a warning [V 3d/mapsquare.ts:1778-1781,2028-2031].

---

## 5. Recolour and retexture

Applied per mesh of each model, before batching. NXT models are split into meshes by material [V 3d/mapsquare.ts:429-481,2049]:

1. **Retexture (op 41).** Find the **first** pair whose `from` equals the mesh's material id. The model stores material+1; RSMV turns
   raw 0 into −1 = none [V opcodes/models.jsonc:16-18]. If found, the mesh material becomes `to`, and `to == 0xFFFF` means none (−1). A `from` of 0xFFFF can never match "none" [I].
2. **Recolour (op 40).** Convert each pair's `from` and `to` from packed HSL to 8-bit RGB. The conversion is `terrain.md` §4.1: h = 6 bits/63, values above 0.5 wrap by −1; s = 3 bits/7; l = 7 bits/127; standard HSL→RGB; each channel rounded with `round(x*255)` [V utils.ts:373-406,433-440].
   For every vertex whose RGB **exactly** equals a `from` RGB, the first match wins. Its RGB becomes the `to` RGB, and alpha is unchanged.
   - Model face colours were already expanded to per-vertex RGB by the same conversion [V 3d/meshes/rt7model.ts:158-176].
   - Matching therefore happens in RGB space. Two HSL values that round to the same RGB are indistinguishable, and a vertex shared by faces of different colours carries only one of them [I].
3. LOD: the normal (non-minimap) variant keeps LOD 0 indices [V :436-438].

The recolour palette (op 42), contrast/ambient (ops 39, 29) and the op 205/209 model-morph sets are ignored [I; no renderer use].

---

## 6. Batching and what is skipped

[V 3d/mapsquare.ts:2014-2310]

- For each placement, compute the emitted (model id, transform) list (§3.4). Load each distinct model once.
- Every mesh is recoloured or retextured (§5), then bucketed by **(group name, material key)**. The group name is `objects{visualLevel}`. The material key is
  `(matId or 0x3FFFFF if none) | 0x800000 if vertex alpha | 0x400000 if minimap` [V 3d/materials/jmat.ts:40-42].
- Each bucket becomes **one merged mesh**. There is no GPU instancing: vertices are pre-transformed on the CPU (§3.2, §3.3), in bucket order (placement order, then model order, then mesh order).
  - Positions are f32. The index buffer is u16, or u32 when the bucket has more than 65535 vertices.
  - Normals are i8 normalised, rotated by `R` only and rounded. Scale, mirror and contouring are ignored. A mesh without normals gets face normals computed after transformation [V :2225-2245].
  - Colour is u8 normalised: 4 channels when the bucket has vertex alpha, else 3. A vertex alpha mismatch inside a bucket throws.
    Meshes without colours get the byte value **1** (≈ black, probably a bug; white intended) [V :2155-2158,2266-2283].
  - UVs are copied, or (0,0) when absent.
- Each placement keeps its index ranges ("render sections"), so it can later be hidden or replaced by reordering the index buffer and shrinking the draw range [V :2087-2152,2184-2196].
- **Skipped**:
  - animations (op 24, op 106): only the single-loc viewer reads them [V 3d/scene/index.ts:148-156];
  - particles (probably op 204), sounds (ops 78, 79, 173, 178) and tilt (op 93);
  - floor thickness (op 167), occluders, wall-kit ops, the old mapscene, the map label;
  - varbit/varp state, model morph sets, members/quest data, params.

**What we do.** Same merging, but in four batches per square and visual level (opaque, cutout, blended, refracting) for all materials together. A vertex names its material and
its placement in two u16. Batches are split where they reach farthest until each has at most 65,535 points, so that indices take 16 bits and what is out of view is
left out (`modelBatch.ts`). A point takes 24 bytes on the card: its place as a share of the batch's size, half floats for UVs, and everything in fours, because
drivers turn three small numbers into four and keep both. Squares further than one away from the player leave out locs smaller than 3 tiles; those are 24–55% of all vertices [C]. When the player
comes near, such a square is built again in full, and the old one stays until the new one is on the card. Geometry goes to the card 4 MB a frame (`uploads.ts`).

---

## 7. Gaps and unknowns

1. **Scale and translate units.** The ×4 translation and /128 scale are fitted, not derived (§3.2). Placement-extra translation has no ×4 at all [V]. Whether the two should match is unknown.
2. **Scale swap on odd rotation.** RSMV swaps config scaleX/scaleZ when the rotation is odd. Because scale is applied in model space before rotation, this would be wrong if the config scale is model-local [I]. Extra (per-placement) scales are not swapped.
3. **Extra rotation quaternion.** The component order (x,y,z,w), the 1/32768 scale and the x/z sign flip are RSMV's interpretation. The quaternion is not normalised.
4. **Morph defaults.** The real client picks the child from live varbit/varp values. RSMV's static choice (first option, or op 92's extra id; ours uses the variables) and its "-1 → draw parent" behaviour are approximations (§4).
5. **Model-list fallback.** The behaviour when a loc has no list for the requested type (for example a type-5 placement on a loc with only a type-10 list) is "draw nothing" in RSMV. The client behaviour is unknown.
6. **Type-5/6/7 offsets.** These are fixed fractions of a tile. The client uses the size of the wall it sits on [RSMV comment, V :1734-1737].
7. **Ceiling mode details.** `w = v.y / h` uses raw y over a height range that includes 0, and plane+1 above level 3 samples 0. Op 95's sign and units beyond "subtract from the ceiling" are unknown.
8. **Unknown opcodes.** Many are decoded only by size (§2.2 "unknown"). Ops 73, 96, 97, 198 and 199 may affect ground-decor layering or visibility; RSMV ignores all but op 73 (minimap). Op 198's "invisible" meaning is unconfirmed.
9. **Normals.** RSMV does not re-derive them for mirrored or non-uniformly scaled models. We do: `R × (n / S)`, normalised, where S carries the mirror's sign; without it mirrored walls are lit from the wrong side [C]. Bending to the terrain still leaves them alone.
10. **Bridges.** Locs keep their raw plane for height sampling. Only the overlay floor uses the bridge-adjusted level. Whether the client also renders bridge locs one level down is not modelled.
11. **Varu16 array counts** for ops 40, 41, 42 and 106 (see §2.2) are unverified for counts of 128 or more.

---

## 8. Opening roofs

The live game has a setting for it: never, always, or "selectively", which is the usual one [C, settings interface]. Selectively, only the building the player is in, or that is
between the camera and the player, opens; all others stay whole [live pictures].

What we do (`roofs.ts` finds the tiles, `roofMask.ts` hides what is on them):

- The ground is roofed where tile flag 8 says so (terrain.md §2.5). Start tiles: the player's, and those under the line from the camera to the player with a tile to each side. The building is all
  the roofed ground that hangs together with one of them, plus a tile all around for the eaves [I].
- On these tiles everything of a visual level above the player's floor is left out: terrain, and locs by pixel as well as by the tile they stand on, as things on a wall reach out of the building.
- It fades in or out in 0.2 seconds with the noise pattern that the client's shaders use for such things.
- What is gone still casts its shadow: the room under it is dark, and so are the walls around it [C, client 950 in every roof mode, and a picture of the live game: both gate towers of Lumbridge castle]. The mouse goes through it. The minimap does not change.
- The client's other way, `CanopyCutout` (a hole with a dithered edge around the player), only works for materials with flag bit 20. The trees around Lumbridge do not have it, only
  bushes and flowers do [C]; we do not do it.

The camera itself does not avoid walls: the client has no such thing [C, searched in its camera code]. It stays above the ground and its pitch between 128 and 384 of 2048, also when the server asks for less.

## 9. Which tile a click is for

The ground is a mesh of its own and a click finds the nearest triangle of it. The deck of a bridge, and a floor upstairs that is one loc, have no
ground: only their heights are in the map (the level above on a bridge, flag on level 1). So we also follow the ray over the tiles (`floorRay.ts`) and
take the first floor it comes down on before it reaches the ground:

- a bridge's deck always, also behind its railing;
- the side of a bridge counts as its deck: below the deck, when a loc is drawn there that stands on the bridge or the ray is less than 1.2 tiles
  below the deck [I]. What one sees through the arch stays what it is;
- upstairs, a tile of the player's own floor when a loc of that floor is what is drawn there [I].
