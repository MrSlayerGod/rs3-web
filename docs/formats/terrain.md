# RS3 (NXT, build 950) map-square terrain: format and mesh algorithm

Clean-room specification. It was written by reading RSMV (`upstream/rsmv`, commit a92b892), but it contains no RSMV code.
All paths below are relative to `upstream/rsmv/src/`. Each statement is tagged:

- **[V file:line]**: verified; RSMV's code does this at that location.
- **[I]**: inferred. This is reasoning, outside knowledge, or a consequence of the code, not something one line states.

"RSMV does X" describes the reference behaviour. Where RSMV is plainly buggy or only approximate, the spec says so. Our implementation
may keep the reference behaviour for parity or fix it, but the choice must be deliberate.

Notation: `u8`/`u16`/`u32` are unsigned and big-endian unless noted [V parser/opcode_reader.ts:1598-1611]. `x` = east, `z` = north,
`y` = up. Integer division and rounding are spelled out wherever they matter.

---

## 1. Inputs

### 1.1 Cache locations

| Data | Index | Group | File in group | Notes |
|---|---|---|---|---|
| Map square archive | 5 | `sqz * 128 + sqx` | see below | [V constants.ts:5; utils.ts:495-498; 3d/mapsquare.ts:937,953-954] |
| locations | 5 | same | file id 0 | [V constants.ts:115] |
| classic tile file | 5 | same | file id 3 | [V constants.ts:116] |
| water tiles (legacy) | 5 | same | file id 4 | not used by RSMV for build 950 rendering [V constants.ts:117] |
| **NXT tile file** | 5 | same | file id 5 | [V constants.ts:118] |
| environment | 5 | same | file id 6 | [V constants.ts:119] |
| Underlay configs | 2 | 1 | file id = underlay id | [V constants.ts:123; 3d/modeltothree.ts:232-234] |
| Overlay configs | 2 | 4 | file id = overlay id | [V constants.ts:126; 3d/modeltothree.ts:235-237] |
| Materials | 26 | 0 | file id = material id | build > 753: all materials sit in group 0 [V 3d/modeltothree.ts:259-262; cache/index.ts:221] |
| DDS textures | 52 | texture id | file id 0 | one texture per group [V constants.ts:26; cache/index.ts:237-246; 3d/modeltothree.ts:584-611] |

- The files inside the map-square group are located by their sub-file id (`subindices`), not by their position [V 3d/mapsquare.ts:963-975].
- If a map square has no group in index 5, it does not exist. If the group lacks file 3, RSMV treats the square as absent, even when file 5 exists [V 3d/mapsquare.ts:955-964]. RSMV parses file 3 anyway and takes `extra` (skybox and fog data) from it [V 3d/mapsquare.ts:1017-1022].
- RSMV reads file 5 only when build >= 861. Its comment says older builds have the file but it differs slightly and seems to lack water overlay ids [V 3d/mapsquare.ts:970-976].
- When file 5 is present, it overrides the file 3 data for terrain on every level that has a level chunk in file 5 [V 3d/mapsquare.ts:874-879].
- For build 950, terrain therefore comes entirely from file 5.
- Tiles refer to underlays and overlays with **1-based** ids: tile value `n` means config id `n-1`, and 0 means none [V 3d/mapsquare.ts:207,225].

### 1.2 NXT tile file (map file 5)

The file is a sequence of `[opcode u8][payload]` chunks that runs to the end of the buffer. There is no terminator, because 0x00
is itself a valid opcode [V opcodes/mapsquare_tiles_nxt.jsonc:1-2; parser/opcode_reader.ts:117-133].

| Opcode | Payload |
|---|---|
| 0x6A | `u32` magic. The file starts with the ASCII bytes `jagx\x01`: `j` = 0x6A is read as the opcode, and `agx\x01` = 0x61677801 is read as the u32 (build >= 936) [V jsonc:2] |
| 0x00 / 0x01 / 0x02 / 0x03 | Level 0 / 1 / 2 / 3: exactly 4356 tile records (66 x 66) [V jsonc:3,17,31,45] |

A level whose chunk is missing has no NXT data. RSMV then falls back to the file 3 tile for that level [V 3d/mapsquare.ts:875-879].

**Grid layout.** Record index `i = (x+1)*66 + (z+1)` for local `x, z` in `-1..64`. The order is **x-major**: z varies fastest.
The 64x64 square sits at indices 1..64 on each axis. Row/column 0 and 65 are a one-tile border that duplicates the
neighbouring squares [V 3d/mapsquare.ts:877; border meaning I]. RSMV **ignores the border**: neighbours come from the
adjacent squares loaded into a padded grid (§2.4) [V 3d/mapsquare.ts:1059-1076].

**Tile record** (all fields in this order) [V jsonc:3-15]:

| Field | Type | Present when |
|---|---|---|
| flags | u8 | always |
| height | u16 (build >= 936; u8 before) | always |
| waterheight | u16 (>= 936; u8 before) | `flags & 1` and `flags & 16` |
| underlay | varu16 | `flags & 1` |
| underlaycolor | u16, packed HSL (§4.1) | `flags & 1` and `underlay != 0` |
| overlay | varu16 | `flags & 1` |
| overlay_under | varu16 | `flags & 1` and `flags & 16` |
| shape | u8 | `flags & 1` and `overlay != 0` |
| underlay_under | varu16 | `flags & 1` and `overlay != 0` and `flags & 16` |

**varu16** [V parser/opcode_reader.ts:1640-1647]: read byte `b0`. If `b0 < 0x80`, the value is `b0` (1 byte). Otherwise read
`b1`; the value is `((b0 & 0x7F) << 8) | b1` (2 bytes). The range is 0..32767.

**Flag bits** [V jsonc:4 comment; 3d/mapsquare.ts:891-897]:

| bit | Meaning | Internal "settings" bit (RSMV) |
|---|---|---|
| 1 | "visible": the rest of the record is present | — |
| 2 | blocking | 1 |
| 4 | bridge ("flag2") | 2 |
| 8 | roofed | 4 |
| 16 | water | 128 (RSMV-only flag) |
| 32 | force draw | 8 |
| 64 | roof overhang | 16 |

### 1.3 Classic tile file (map file 3, build >= 750), for comparison

[V opcodes/mapsquare_tiles.jsonc:1-17]

- Optional magic `u32 + u8` (`jagx\x01`, build >= 936).
- Then 16384 records = 4 levels x 64 x 64. Index = `level*4096 + x*64 + z` [V 3d/mapsquare.ts:868,926].
- Record: `flags u8`, then:
  - if bit0: `shape u8` and `overlay varu16`
  - if bit1: `settings u8`
  - if bit2: `underlay varu16`
  - if bit3: `height` (u16 at >= 936)
- Then an 8-byte `nonmembarea` bitmap (build >= 765).
- Then an opcode-terminated `extra` block (0x00 fog/sun data, 0x80 skybox, and others).

Differences from file 5:

| | File 3 | File 5 |
|---|---|---|
| Per-tile underlay colour | no | yes |
| Water data | no | yes |
| Border | no | yes |
| Grid | 64x64 | 66x66 |
| Settings | separate byte | derived from flags |

### 1.4 Underlay config (index 2, group 1)

The config is a list of opcodes; 0x00 ends it [V opcodes/mapsquare_underlays.jsonc; parser/opcode_reader.ts:127]:

| Op | Field | Payload |
|---|---|---|
| 0x01 | colour | 3 x u8, R G B |
| 0x02 | material | u16 |
| 0x03 | material_tiling | u16 |
| 0x04 | unknown flag | none |
| 0x05 | unknown flag | none |

### 1.5 Overlay config (index 2, group 4)

[V opcodes/mapsquare_overlays.jsonc]

| Op | Field | Payload |
|---|---|---|
| 0x01 | colour | RGB, 3 x u8 |
| 0x02 | materialbyte | u8 (legacy) |
| 0x03 | material | u16 (build > 377) |
| 0x05 | unknown | none |
| 0x06 | name | string |
| 0x07 | secondary_colour | RGB, used for the world map only |
| 0x08 | unknown | none |
| 0x09 | material_tiling | u16 |
| 0x0A | unknown | none |
| 0x0B | bleedpriority | u8 |
| 0x0C | bleedToUnderlay | none |
| 0x0D | tertiary_colour | RGB |
| 0x0E | unknown | u8 |
| 0x0F | unknown | u16 |
| 0x10 | unknown | u8 |

**Derived per-config properties** [V 3d/mapsquare.ts:206-242]:

| Property | Underlay | Overlay |
|---|---|---|
| visible | colour present and != (255,0,255) | same rule |
| material | `material`, or -1 | `materialbyte`, else `material`, else -1 |
| tiling | `material_tiling`, or 128 | `material_tiling`, or 128 |
| bleed priority | -1 | `bleedpriority`, or 0 |
| colour | colour, or (255,0,255) | colour; else (255,255,255) if `materialbyte` is set; else (255,0,255) |

Magenta (255,0,255) means "invisible". A config **without** a colour opcode is also invisible, even if it has a material [V :209,227].

### 1.6 Material subset (index 26, group 0)

[V opcodes/materials.jsonc; 3d/materials/jmat.ts:44-105]

The first byte is `version` (build >= 887).

**version 0**, in order:

1. `u8`, `u16 texsize`, then `u8 opt0`. If `opt0 == 16`, read `u8 + u16`.
2. A list of `(op u8, value u16)` pairs, ended by `op == 0`.
3. `textureflags u8`.
   - If `textureflags & 0x11`: `diffuse u32`.
   - If `textureflags & 0x0A`: `normal u32`.
4. `texrepeatflags u8`, then three `u8`.
5. `flags2 u8`. If `flags2 & 0x10`: two BE floats.
6. `u8 unk7`. If it is 255: 19 bytes.
7. If `textureflags & 0x10`: `u8`.
8. If `textureflags & 0x02`: 4 bytes.
9. If `textureflags & 0x01`: `u8 d2`. If `d2 == 2`: one more `u8`.
10. `alphamode u8`. If it is 1: `alphacutoff u8`.
11. `animtex u8`. If bit0: `i16`. If bit1: `i16` (build >= 897).
12. If bit 7 of the second of the three skybox bytes (step 4) is set: `u32`.
13. `bool hasExtra` (u8, must be 0 or 1). If it is 1:
    - `u8, u8, u8`, 4 bytes, `bool`, `u8`, `bool`, `bool`
    - `specular u8`
    - **`baseColorFraction u8`**
    - `baseColor u16` (packed HSL)

Diffuse texture id for version 0:

- If the op list contains op 1: the material id itself (for build > 838).
- Else the `diffuse` field.
- Else, if `textureflags & 0x11`: the material id [V jmat.ts:52-62].
- `baseColorFraction = byte/255` [V jmat.ts:83-86].
- `stripDiffuseAlpha` = (alphamode == 0) [V jmat.ts:88].

**version != 0** (v1/v2): `flags u32`.

- Bit 5: diffuse `{u8 size, u32 textureId}`.
- Bit 6: normal `{u8, u32}`.
- Bit 7: compound `{u8, u32}`.
- Bit 14 ("colorMultiply"): a later `textureMultiply` struct.

RSMV sets `baseColorFraction = 1` if bit 14 is set, else 0. alphamode is never "opaque" here, so `stripDiffuseAlpha = false`
[V jmat.ts:89-100; materials.jsonc:56-105].

Which version build-950 floor materials use: **[I]** not determined. Support both.

### 1.7 Texture file (index 52)

**Container** [V 3d/materials/textures.ts:36-89]:

- `[optional count u8][mipCount u8]`, then `mipCount` times `{ size u32 BE, size bytes }`.
- Each blob is a complete DDS file.
- The optional leading byte is detected by peeking. If the bytes at offsets 5-6 are `DD` (or PNG/KTX magic, or `00 00` for raw BMP), there is no count byte. Otherwise retry at offsets 6-7; a match there means a count byte is present.
- RSMV decodes only blob 0 [V textures.ts:92-110].

**DDS** [V 3d/materials/ddsimage.ts:58-93]:

- Standard 128-byte header: magic, size, flags, height @12, width @16, …, mipCount @28, FourCC @84.
- Only DXT1 and DXT5 are supported. Pixel data starts at byte 128.
- RSMV computes mip *i* byte size as `(w>>i)*(h>>i)*(16|8)`. That is wrong; the correct size is `ceil(w/4)*ceil(h/4)*(16 for DXT5, 8 for DXT1)` [I]. RSMV only ever uses mip 0, so the error does no harm there.

**Padding ("padsize")**:

- Material textures loaded from the cache carry **32 px of padding on every side**. RSMV crops it: the decoded image is `(w-64) x (h-64)`, starting at (32,32) [V textures.ts:97; ddsimage.ts:100-117; 3d/modeltothree.ts:611].
- Comment: DXT5 textures are destined for a texture mega-atlas and the padding is pre-applied [V ddsimage.ts:103-105].
- If `stripDiffuseAlpha`, alpha is forced to 255 after decoding [V ddsimage.ts:121-125].

---

## 2. Coordinates and heights

### 2.1 Units and axes

- One tile = **512** world units [V 3d/mapsquare.ts:26].
- A square is 64 tiles [V :27].
- A tile's SW corner is at `x = (sqx*64 + lx)*512` and `z = (sqz*64 + lz)*512` [V :866-867].
- The mesh is emitted relative to the square origin (`tilerect.x*512`, `tilerect.z*512`), and the group is translated by that origin [V :2544-2545,2564-2565,1210-1215].
- `y` is up and positive. There is no sign flip [V :272,2567-2569].
- Height unit: **1 height step = 512/16 = 32 world units**, from `heightScale = 1/16` [V :30,272].

### 2.2 Height accumulation across levels (per column x,z)

[V 3d/mapsquare.ts:869-888]

```
h = 0
for level 0..3:
    e = (water ? waterheight : height)    # NXT; undefined if the field is absent
    if e is undefined or e == 0: h += 30   # TODO in RSMV
    elif e == 1:                 h += 0    # comment: "seems correct for trees"
    else:                        h += e
    tile.y = h * 32
```

- Heights are therefore **cumulative**: each level is stored relative to the level below.
- For a water tile, `waterheight` drives the accumulation, and the tile is then lowered by `height` (§5).
- For a water tile without the rest of the record (flag 1 clear), `waterheight` is undefined, so 30 is added [I, consequence].

### 2.3 Corner heights

Each tile stores only its SW height. The other corners are read from its neighbours [V 3d/mapsquare.ts:703-705]:

| Corner | Value | Fallback if the neighbour is missing |
|---|---|---|
| `y00` (SW) | own `y` | — |
| `y01` (SE) | `y` of tile (x+1, z) | own `y` |
| `y10` (NW) | `y` of tile (x, z+1) | own `y` |
| `y11` (NE) | `y` of tile (x+1, z+1) | own `y` |

The neighbours are on the **same level index**. A point at (sx, sz) inside the tile is bilinear [V :2559-2570; getTileHeight :558-574]:

```
y = y00*(1-sx)*(1-sz) + y01*sx*(1-sz) + y10*(1-sx)*sz + y11*sx*sz
```

`getTileHeight` (used to place objects) returns the flat water surface `waterProps.y00` for water tiles [V :565].

### 2.4 Grid and padding

- RSMV builds a tile grid that covers the square plus **20 tiles of padding** on each side. It loads the 3x3 neighbouring squares into it (`ceil(20/64) = 1`) [V :1059-1076; scene/mapchunk.ts:70].
- Only the square's own 64x64 tiles are emitted.
- A tile is only drawn if its E, N and NE neighbours exist (`hasneighbours`) [V :2654,2696,2740]. Without padding, the top row and the right column would be missing.

### 2.5 Levels, bridges, roofs: visual level

The result decides which per-level mesh a tile goes into. Processing order: z ascending, then x ascending, then level 0..3
[V 3d/mapsquare.ts:647-654,722-749].

```
per column: run = 0
  off = (tile(x,z,level 1).settings & 2 /*bridge*/) ? -1 : 0
  per level L:
    effL = L + off
    if tile.settings & 8 (force draw): run = 0
    roof = tile(x,z,effL).settings & 4 (roofed)
    tile.visualLevel = max(tile.visualLevel, run)
    for each 3x3 neighbour n on level L (self included) without settings&8:
        n.visualLevel = max(n.visualLevel, run)
    if roof: run = effL + 1
```

- The mesh for level `M` iterates `tilelevel = M..3`. It includes a tile when `tile.visualLevel == M` [V :2645-2651].
- A bridge flag on level 1 makes level-1 tiles collide and walk as level 0. RSMV copies collision and player-height data down [V :731-737]. This is not needed for rendering.

---

## 3. Tile shapes

### 3.1 Vertex nodes

Nine nodes are possible. `(sx, sz)` are fractions of the tile, `owner` is the tile whose vertex slot holds the node's props,
and `slot` is the index into that owner's 4 vertex slots [V 3d/mapsquare.ts:317-327]:

| Node | sx | sz | Owner | Slot |
|---|---|---|---|---|
| 0 | 0 | 1 | N (x, z+1) | 0 (corner) |
| 1 | .5 | 1 | N | 1 (bottom-mid) |
| 2 | 1 | 1 | NE | 0 |
| 3 | 1 | .5 | E (x+1, z) | 2 (left-mid) |
| 4 | 1 | 0 | E | 0 |
| 5 | .5 | 0 | self | 1 |
| 6 | 0 | 0 | self | 0 |
| 7 | 0 | .5 | self | 2 |
| 8 | .5 | .5 | self | 3 (centre) |

Vertex slots of a tile: 0 = SW corner, 1 = midpoint of the S edge, 2 = midpoint of the W edge, 3 = centre [V :195].

**Rotation `r` (0..3).** Node `k < 8` becomes node `(k + 2r) mod 8`. Node 8 does not move [V :329-334]. One step of `r` is
90° clockwise when viewed from above with north up [I].

### 3.2 Shape table

Shape id = `base + r`, with `base = id - id % 4`, for ids 0..47. The node lists are for `r = 0`, in emission order
[V 3d/mapsquare.ts:338-383]:

| Base | Overlay polygon | Underlay polygon | Notes |
|---|---|---|---|
| 0 | 0,2,4,6 | — | full overlay |
| 4 | 0,4,6 | 0,2,4 | diagonal half |
| 8 | 0,1,6 | 1,2,4,6 | |
| 12 | 1,2,4 | 0,1,4,6 | |
| 16 | 1,2,4,6 | 0,1,6 | |
| 20 | 0,1,4,6 | 1,2,4 | |
| 24 | 0,1,5,6 | 1,2,4,5 | half tile |
| 28 | 5,6,7 | 2,4,5,7,0 | corner cut |
| 32 | 2,4,5,7,0 | 5,6,7 | inverse of 28 |
| 36 | as base 4 | as base 4 | effective rotation r+1. Real shape is a "rounded concave" with an extra mid-diagonal vertex; RSMV approximates it |
| 40 | as base 4 | as base 4 | effective rotation r+3 |
| 44 | 4,6,8 | 8,6,0,2,4 | |

- An id >= 48 produces an undefined shape in RSMV (unhandled) [I].
- **No-overlay tiles** use the *default* shape: underlay `0,2,4,6`, so the triangles are (NW,NE,SE) and (NW,SE,SW), with the diagonal running NW–SE [V :384-387].
- The *flipped* default is `2,4,6,0`: triangles (NE,SE,SW) and (NE,SW,NW), with the diagonal running NE–SW [V :388-391].
- The flipped shape is used when the tile has the default shape, all three neighbours exist, and `dPos < dInv` [V :2657-2670]:
  - `dPos` = L1 RGB distance between the underlay colours of self and NE.
  - `dInv` = the same distance between E and NW.
  - The effect is to split along the diagonal whose colours match better.

### 3.3 Shape inversion (water tiles only)

[V 3d/mapsquare.ts:395-427]

`r' = (r + 2) mod 4`.

| Base | Inverted shape |
|---|---|
| 0 | 0 + r' |
| 4 | 4 + r' |
| 8 | 16 + r |
| 12 | 20 + r |
| 16 | 8 + r |
| 20 | 12 + r |
| 24 | 24 + r' |
| 28 | 32 + r |
| 32 | 28 + r |
| 36 | 40 + r |
| 40 | 36 + r |
| 44 | 0, logged as unknown |

---

## 4. Colour and material blending

### 4.1 Packed HSL to RGB

Used for `underlaycolor` [V utils.ts:433-440,373-406; 3d/mapsquare.ts:916]:

```
h = ((v>>10)&63)/63;  s = ((v>>7)&7)/7;  l = (v&127)/127;  if h > 0.5: h -= 1
standard HSL->RGB: q = l<.5 ? l*(1+s) : l+s-l*s;  p = 2l-q
  channel(t): wrap t into [0,1]; t<1/6: p+(q-p)*6t; t<1/2: q; t<2/3: p+(q-p)*(2/3-t)*6; else p
  R = ch(h+1/3), G = ch(h), B = ch(h-1/3)   (s==0 -> R=G=B=l)
out = round(255*channel)
```

### 4.2 Underlay colour for NXT tiles

There is **no spatial blur**. The per-tile `underlaycolor` is the baked, pre-blended colour. It replaces the underlay config's
colour in both `originalUnderlayColor` and the tile's underlay props [V 3d/mapsquare.ts:916-917,659].

- Visibility still comes from the *config* colour (§1.5).
- If `underlay == 0`, the field is absent; its value is taken as 0, giving black (0,0,0). The tile's own underlay is not drawn, but neighbours sample this black at shared vertices (§4.4) [I, consequence of :916-917,2743-2757].
- The tile's 4 vertex slots all point to its underlay props after `addUnderlay` [V :220].

**Non-NXT tiles only (reference).** The colour is the unweighted mean of `originalUnderlayColor` over visible-underlay tiles in an
asymmetric 10x10 window, `dx, dz` in -4..+5, on the same level [V :659-680]. This window is not used at build 950.

### 4.3 Overlay bleed (second pass, after all tiles are processed)

[V 3d/mapsquare.ts:798-819]

```
for each tile T with bleedsOverlayMaterial (overlay has bleedToUnderlay, or the water-bed fallback in §5):
  for each node in T.shape.overlay:
    owner = node owner relative to T (table §3.1); slot = node slot
    if owner exists and owner.slots[slot].priority < T.overlayProps.priority:   # strict
        owner.slots[slot] = T.overlayProps
```

- Underlay props have priority -1; overlays have `bleedpriority`, or 0 if unset. Every bleeding overlay therefore claims underlay vertices. Among competing overlays, the higher priority wins; on a tie the first writer keeps the vertex.
- Iteration order is z, then x, then level.

### 4.4 Per-polygon vertex props (what each emitted vertex carries)

[V 3d/mapsquare.ts:2696-2780]

**Overlay polygon** (drawn only if `overlayVisible`):

- If the overlay does not bleed, every node uses `T.overlayProps`.
- If it bleeds, each node uses `owner.slots[slot]`. RSMV takes the default (magenta, material -1) if the owner or its underlay is missing, which shows as pink edges in river beds; we take the overlay itself.

**Underlay polygon** (drawn only if `underlayVisible`): each node uses `p = owner.slots[slot]`.

- If `p.material == -1`, RSMV substitutes the material of T's own underlay but keeps `p`'s colour (TODO in RSMV).
- If the owner or its underlay is missing, RSMV uses the default props; we take T's own underlay.
- So the colours at the corners of a quad are the four corner owners' baked colours. Gouraud interpolation produces the smooth blend. Edge midpoints take their colour from the owner tile.

### 4.5 Materials per vertex / triangle

- Each triangle has **at most 3 materials**, one per corner [V :2605-2640,2733-2736].
- There is no explicit material id attribute. Each "slot" i ∈ {0,1,2} of a triangle means "the props of triangle corner i".
- All three vertices of a triangle carry the same three slots, each with its own UV (§6.3).
- **Weights**: vertex k sets weight 255 in slot k and 0 in the other slots. A slot whose material has no texture (or material -1, or not in the atlas) gets weight 0 everywhere.
- Barycentric interpolation therefore gives the fragment weights. The deficit `1 - Σw` is filled with plain vertex colour (§7) [V :2606-2607,2636].

---

## 5. Water (NXT flag 16)

[V 3d/mapsquare.ts:890-908,244-269]

Load order for a water tile:

1. Build the tile at the accumulated height `h` (driven by `waterheight`, §2.2).
2. `addUnderlay(underlay_under if present, else underlay)`.
3. `addOverlay(overlay_under if present, else overlay; shape = invert(shape or 0))`. Note that `overlay_under` is always present for water tiles, possibly 0, so it wins even when it is 0.
4. Capture the **water surface**:
   - `y00 = y01 = y10 = y11 = tile.y`
   - `props` = the current overlay props
   - `polygon` = the overlay polygon of the inverted shape
5. Reset `underlayVisible`, `overlayVisible`, bleed and overlay. Re-add the **bed**: `addUnderlay(underlay)` and `addOverlay(overlay)`, keeping the inverted shape.
6. If the bed overlay is not visible: `overlayVisible = true`, `overlayProps = <the underlay props from step 2>`, `bleeds = true`.
7. Lower the bed: `tile.y = tile.y - height*32`.

So, in practice, `overlay_under`/`underlay_under` describe the water surface material, and `overlay`/`underlay` describe the riverbed
[I, from naming vs. use]. With `shape` absent, `invert(0) = 2`, a full-tile overlay [I].

**Smoothing** happens in the first blend pass, in z/x/level order [V :787-793]:

- `y01` = E.water.y00
- `y10` = N.water.y00
- `y11` = NE.water.y00; if there is no NE water, use E.water.y10; if there is no E water either, use N.water.y01.
- Each of these applies only when that neighbour has water. Neighbours not yet processed contribute unsmoothed values.

**Auto-link** [V :751-785]: this applies only to water whose `isoriginal` flag is set, which requires the default shape. NXT water
tiles always get a numbered shape, so for build 950 auto-link is effectively inactive [I].

**Water mesh**: a separate mesh per level (`drawWater`) [V :1156,2676-2694]:

- A triangle fan over the water polygon, using the water props at all three corners.
- No `hasneighbours` check and no visibility check.
- `y` is bilinear over the water corner heights; the normal is (0,1,0).

### 5.1 What we draw (as the client)

**Where** [O]. The surface of a water tile is flat at its water height. Each terrain triangle with a corner under water draws water, so
we give a tile the highest water of its four corners. A water tile whose surface is not above its bed is the dry bank (e.g.
Lumbridge 33,57: both 160) and shows none [C]. The depth at each corner (surface − bed) fades the water out at the shore.

**Map square file 8: water patches** [O layout; C: every loaded square decodes to the exact end]. A count byte, then per patch: i8 x, u8 z (centre − 0.5),
i8 size x, i8 size z, i16 height, f32×4 rotation (axis, always vertical, and turns), 2 bytes [U], i8×2 flow east and north
(÷ 50), u16 water type. A vertex flows as the mean of all moving patches over it, edges included, and not at all on the border of its square.
The triangle belongs to the highest type over one of its corners; outside every patch that is type 0 [O].

**Config 2/76: water types** (40 in 952; all decode to the exact end [C]). Opcodes and sizes are the client's own [O]:

| Op | Value | What | Default |
|---|---|---|---|
| 2, 4 | u16 ÷ 256 | tiles per repeat of the two wave pictures | 1 |
| 5 | u16 ÷ 256 | strength of the mirror image | 1 |
| 9, 10, 14 | u16 | foam: material, 256 ÷ brightness, down to which depth (fine units) | none, 1, 32 |
| 25, 27, 83 | u16 ÷ 256, u16, f32 | sun's glint: strength, exponent; added to the white of the mirror image | 0.5, 800, 0 |
| 29, 30 | u16 | materials whose picture is the normal map (5528–5543) | none |
| 33–40, 41–48 | bool, f32, f32, f32, f32×2, f32×2, f32, f32 | the first and second picture along the flow: on, weight, speed, distortion by the one before, scale, offset, rotation, rotation of the flow (degrees) | `mapWater.ts` |
| 57–64, 65–72 | same | the same pictures ten times as large, drifting on their own | `mapWater.ts` |
| 81, 82 | f32 | strength of the waves where nothing flows; how far corners stray from the flow | 0.5, 0.25 |
| 97 | f32×3 | metres after which red, green and blue are swallowed | 7, 75, 300 |
| 98, 99 | 4 × u8, f32 | colour of water one cannot see through; metres one sees | 0.616 grey, 50 |
| 31, 32, 49–56, 73–80 | | a third picture, which no type has | |
| 86–96, 108 | | light of its own; its share (108) is 0 in every type | |
| 100, 101 | f32 | light the water throws (§5.2): strength × 1000; how far the waves bend it | 5, 0.18 |
| 102–105 | f32×4 | by the depth in fine units: strongest at a, b-fold there; none above c, all from d on | 2400, 3, 100, 200 |
| 106, 107 | f32×2 | so high over the bed's plane it gets less, so high there is none (fine units) | 700, 2300 |

Sizes of the others are in `SKIPPED`; what they mean is [U].

**Surface** [O, from the client's shader]. Each corner flows by its own patches plus a little of its own (op 82), and the three corners' waves are mixed over the triangle.
The overlay colour of `overlay_under` (112 here: 96, 118, 154), lightness × 74/127, to the power 2.2, is the water colour. A pixel is put together from:

- **the bed**, the picture of everything solid, drawn first, looked up where the waves bend it to. Light is lost with the way through the water and its depth, red
  first (op 97), and gives way to the opaque colour (op 98) after op 99 metres. The bed itself is tinted with `min(1, water colour × 4096 / depth)`;
- **the mirror image**, share `0.28 + 0.72 × (1 − N·V)^5`, at most 0.6, × op 5, less at the shore: world and sky drawn at half size by a camera upside down under the surface, looked up
  up to 32 pixels away along the waves. There is one height per picture, that of the water in view nearest to the middle of the view. That the sky is part of it is [S]: only so do its edges fray as in the game.
  Only the part of the screen with water in it is mirrored: each 16 tiles of water are asked whether anything of them was seen (`Sight` in `waterView.ts`);
- **foam** (op 9) that comes and goes where it is shallow and still, and the sun's glint.

On the minimap there is neither sun nor mirror: twice the water colour, shown without gamma, (52, 68, 94) at Lumbridge where the game has (48, 66, 90) [S].

**Not done**: light that water gives off by itself (ops 86–96; off in every type), one water colour over patches that touch.

**Falling water** is a loc model, not water: its material refracts ([models.md §5.1](models.md)) and its texture scrolls.

### 5.2 Light thrown by water [O, from the client's shaders and program, build 950]

Nets of light on the bed, and moving light on what hangs over water and faces down: the underside of bridges, the lower facets of the gold star on
Lumbridge's bridge (loc 84018). There is no picture of it in the cache; it comes from the waves that one sees.

1. A camera 10000 units over the water, 7500 before the eye, looks down with the eye's own lens, east at the top. There is one height of water at a time, the one that is mirrored: that of the
   water mesh in view whose box is nearest to where the camera looks at, and the last one while none is in view (`sub_1403C5BC0`, copied from there by `sub_140404C40`). Water more than 256 units
   higher or lower than the plane of step 3 is left out, so with the defaults what is over 156 higher or 356 lower than the chosen.
2. Each of 4096² pixels of water adds light to a map of 2048² (half of each by lower settings), at `n.xz × depth × op 101 × 2` pixels from where it is. As east is at the
   top, that is a quarter turn from where the wave faces. Its light is `smoothstep(c, d, depth) × min(a ÷ depth, 7) × b × op 100 ÷ 1000`: with the four pixels to a texel 0.3 of the sun at 480 deep.
   `uCausticsScale` is op 100 ÷ 1000 and `uCausticsRefractionScale` op 101: the program sets both by name.
3. Surfaces get `albedo × sun × light × open corners`, read with a 3×3 blur (middle 5, sum ÷ 12), fading out from 80% to the edge of the map. Metal gets all of it. The plane is op 104 under the surface:
   below it only where the sun is not shaded at all; above it `max(−n.y, 0) × (1 − smoothstep(op 106, op 107, height))`, in the shade as well. Ground gets it, and things whose box touches that of a water mesh of the square in x and z (`sub_140308430`).

**Ours**: a fragment shader cannot add to a map elsewhere, so the 1024² pixels of the water are drawn as points, each shared among the four texels of a 1024² map around it, read with four taps.
Beside the client's way with the same waves: mean 0.346 to 0.349, spread 0.214 to 0.226, correlation 0.95 [C]. It takes 0.45 ms of the card (RX 6950 XT) near water, nothing away from it, and is off for the minimap and
for looking at a square's light. The client just changes over to another height. Here the map glides there if it can hold both waters, else the light fades out and in over 0.4 s; for the gliding, water
gets less light from 224 units off the plane on. Everything can get the light here, as batches do not know the boxes of their things. The map is taken in perspective from 19.5 tiles up,
so what is `h` tiles over the water and `d` from the middle of the map reads the light at `d × 19.5 ÷ (19.5 − h)`, there as here: a wall close to a pool can be lit. In the client it is dark when its box
is clear of that of the whole water mesh.

Code: `mapWater.ts`, `waterMesh.ts`, `waterMaterial.ts`, `waterView.ts`, `waterLight.ts`, `waterLight()` in `lighting.ts`, `test/water.test.ts`.

---

## 6. Mesh building

### 6.1 Emission order

[V 3d/mapsquare.ts:2645-2784]

For mesh level `M` and `tilelevel = M..3`, iterate z 0..63, then x 0..63, skipping tiles whose `visualLevel != M`:

1. Overlay polygon (if visible).
2. Underlay polygon (if visible).

Each polygon is a fan `(v0, v[i-1], v[i])` for `i = 2..n-1`. Each triangle emits **3 fresh vertices**, so the mesh is non-indexed.
The index buffer is sequential and unused [V :2526,2849].

In (x, y-up, z-north) the winding is CCW seen from +y, so the front face points up [I, cross-product check].

Per level RSMV builds two meshes, floor and water, plus optional map, minimap and wireframe variants [V :1154-1168].

### 6.2 Position and normal

[V 3d/mapsquare.ts:2559-2581,692-700]

Position:

- `x = tileX*512 + sx*512 - originX`, and likewise for `z`.
- `y` is bilinear (§2.3).

Per-tile normal, computed in the blend pass:

```
dydx = (E.y - W.y)/1024 if both exist else 0
dydz = (N.y - S.y)/1024 if both exist else 0
len  = sqrt(dydx² + dydz² + 1)
tile.nX = -dydz/len ;  tile.nZ = -dydx/len     # sic: X/Z swapped in RSMV
```

Vertex normal:

- `nx` = bilinear blend of self/E/N/NE `nX`, with the same weights as `y`. A missing neighbour falls back to self.
- `nz` likewise.
- `ny = sqrt(1 - nx² - nz²)`.
- The swap is a probable RSMV bug [I]. The geometric normal of y(x,z) is (-dydx, 1, -dydz)/len.

### 6.3 Attributes

RSMV uses an interleaved buffer with a 52-byte stride [V 3d/mapsquare.ts:2514-2539,2821-2828,2850-2857]:

| Bytes | Attribute (three.js name) | Format | Content |
|---|---|---|---|
| 0-11 | position | 3 x f32 | §6.2 |
| 12-23 | normal | 3 x f32 | §6.2 |
| 24-27 | color | 4 x u8 norm | RGB of the vertex's own props (`polyprops[k]`), A = 255 |
| 28-30 | color_2 ("uses colour") | 3 x u8 norm | per slot: `255 - baseColorFraction*255`, else 0 |
| 32-34 | color_1 (weights) | 3 x u8 norm | per slot: 255 if (slot == k and textured), else 0 |
| 36-47 | texcoord_0..2 | 3 x (2 x u16 norm) | per-slot atlas UV |

- Values are stored with JS typed-array semantics: they are **truncated toward zero, modulo 2^8 or 2^16** [I, JS semantics]. For example, `255 - 0.5*255 = 127.5` is stored as 127.
- RSMV never writes the u8 at byte 31 or bytes 48-51; they are padding [V layout].

**UV for slot i**, using material `m` = props of corner i with tiling `t` and atlas entry `(u0, v0, us, vs)` [V :2626-2635]:

```
g    = t / 128                       # tiles per texture repeat (float)
ub   = tileX_abs mod g               # float mod; tileX_abs = absolute world tile x
vb   = tileZ_abs mod g
u    = u0 + us * (ub + sx) / g
v    = v0 + vs * (vb + sz) / g
stored = ToUint16(u * 65536)        # truncated, wraps at 1.0; GPU decodes stored/65535
```

- `sx, sz` here are the coordinates of the vertex being written, not of corner i.
- `u` can exceed one texture width when g is not an integer or g < 1. The atlas repeat (§7.1) covers this.

**Minimap mode only** [V :2587-2598]: `r = 20 + .656r`, `g = 28 + .577g`, `b = 23 + .604b`. For water, also apply `(c/255)^2.2*255`.

### 6.4 Lighting

- The default floor material is three.js `MeshPhongMaterial`, shininess 0, with vertex colours [V :2858-2859].
- The viewer's lights are: ambient white 0.7, a directional white light at (75,300,-75), and a hemisphere light 0xffffff/0x888844 [V viewer/threejsrender.ts:162-165].
- There is no RS-specific HSL lighting in the floor path. The only HSL step is §4.1 [V].

---

## 7. Shader

### 7.1 Texture atlas

[V 3d/mapsquare.ts:1111-1152,822-857,1267-1368]

**Materials**: collect the underlay, overlay and water materials (not -1) of tiles in the square, including the +1 row and column, on
all levels.

**Repeat per material**, with `t` = tiling:

| Condition | repeat |
|---|---|
| `t < 128` | `128/t + 1` |
| `t % 128 != 0` | `1 + 128/t` |
| otherwise | 1 |

If a material appears more than once, keep the largest repeat.

- The textures map is keyed by **diffuse texture id**. RSMV takes repeat from the material map; when two materials share a texture, the last one wins [I, map overwrite].
- Sort by `width*repeat`, descending.

**Atlas sizes** (W x H), tried in order until everything fits:

256², 512², 1024x512, 1024², 1024x2048, 2048x1024, 2048², 2048x3072, 2048x4096, 3072x4096, 4096².

If nothing fits, the last atlas is used partially. Missing entries get no texture.

**Shelf packer**:

- Each entry has `rw = floor(w*repeat)` and `rh = floor(h*repeat)`, and occupies `(rw+64) x (rh+64)`.
- Entries are placed left to right. Wrap to a new row when `x + size > W`. The row height is the maximum entry height in that row. An entry fails to fit if `y + rowHeight > H`.
- Entry UV: `u0 = (x+32)/W` and `v0 = (y+32)/H`. Note `us = w/W` and `vs = h/H`: one repeat, not `rw`.

**Fill**: for `px` in `[-32, rw+32)` and `py` in `[-32, rh+32)`, `atlas[x+32+px, y+32+py] = img[px mod w, py mod h]`, with
positive modulo. The padding is tiled texture data.

**Sampler settings**:

- `flipY = false`, so v = 0 is the top image row.
- Magnification: linear. Minification: linear-mip-nearest.
- Mipmaps are generated automatically.
- The atlas is tagged sRGB.

### 7.2 Fragment combine

[V 3d/modeltothree.ts:111-172]

The shader injects code in place of three's map step. `C` is the material colour (white) multiplied by the vertex colour.
`w` is the weights vector (color_1), and `uc` is color_2:

```
tex = Σ_i  texture(atlas, uv_i) * w_i * mix(1, C, uc_i)
out = mix(C, tex, w_0 + w_1 + w_2)          # RSMV TODO "is this needed?"
diffuse = out  -> standard Phong lighting
```

- When all three corners are textured, `Σw = 1` and the result is a plain barycentric blend of the textured, optionally tinted samples.
- When only some corners are textured, the weights are effectively applied twice (`w_i * Σw`). This is RSMV's behaviour [V]; whether the game does the same is unknown [I].
- `uc = 1` means the texture is multiplied by the vertex colour; `uc = 0` means the raw texture.
- Alpha: vertex alpha is 255. Texture alpha survives only if `stripDiffuseAlpha` is false. The material is opaque, so alpha has no visible effect [I].
- Colour space: in three.js, vertex colours are treated as linear and atlas texels are decoded from sRGB [I, three.js convention].

The minimap uses separate shaders captured from the game client [V rs3shaders/index.ts:130-170]. They are out of scope here.

### 7.3 What we do

`terrainMaterial.ts` samples each corner's material (texture, normal map, compound map, scrolling) and blends the results by the weights;
the surface is then lit as everything else (lighting.md §4.11). Vertex colours under a texture are first pulled to the terrain's grey (148 of 255, in
sixteenths) [O]. Blue ground is not a fault everywhere: around (3845,4241) the underlays 673 and 674 (materials 20135, 20133) are blue [C].

---

## 8. Not handled, approximate, or unknown in RSMV

| Area | Status in RSMV |
|---|---|
| NXT 66x66 border | Ignored. Neighbour squares are loaded instead [V 3d/mapsquare.ts:877,1059] |
| Height 0/undefined -> +30, height 1 -> +0 | Heuristic; marked TODO "much more to this" [V :883-888] |
| Shapes 36/40 (rounded) | Approximated as triangle halves; the true curve vertices are missing [V :349-350] |
| Shape 44 inversion | Unknown; returns 0 [V :422-425] |
| Shape ids >= 48 | Unhandled [I] |
| Default-shape diagonal choice | "still not quite the right criteria" [V :2666] |
| Underlay corner with material -1 | Copies own material; "more to the underlay thing" [V :2750-2754] |
| Overlay with bleed -> neighbour missing | Magenta default props [V :2717] |
| Visual-level spreading | "a lot more to it than this" [V :742] |
| Normals | X/Z appear swapped (§6.2) [V :699-700] |
| Weight double-application in the shader | TODO [V modeltothree.ts:168-169] |
| Material `baseColorFraction` | Linear value collapsed to 0/1 for v1/v2 materials; TODO "use linear scale" [V jmat.ts:94; mapsquare.ts:2619] |
| Texture-to-tile scale | Assumes 128 tiling units per tile; comment says 64px textures exist [V :2627-2629] |
| Material normal/compound maps, UV animation, specular, material base colour | Not used for floors [V :2617-2638]; we use them (§7.3) |
| DDS mip sizes | Miscomputed; only mip 0 is used [V ddsimage.ts:84] |
| Texture container count byte | Read and ignored ("figure this out further") [V textures.ts:66-69] |
| NXT unknown per-level fields, file 3 `extra` lighting | Not used for the terrain mesh [V] |
| Underlay config flags 0x04/0x05, overlay 0x05/0x08/0x0A/0x0E/0x0F/0x10, `tertiary_colour` | Meaning unknown and unused [V jsonc] |
| Build-950 material version used by floors | Unknown [I] |
