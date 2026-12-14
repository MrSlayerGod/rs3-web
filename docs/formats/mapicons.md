# RS3 (NXT, build 950) minimap icons: map functions, mapscenes and sprites

Clean-room specification. It was written by reading RSMV (`upstream/rsmv`, commit a92b892), but it contains no RSMV code.
Paths are relative to `upstream/rsmv/src/` unless prefixed otherwise. Tags follow `locs.md` / `items.md`:

- **[V file:line]**: verified; RSMV's code or opcode data does this at that location.
- **[C]**: checked against our pinned build-950 cache (openrs2 2691, build 950.1) with a throw-away decoder that implements
  this spec exactly; numbers are from that run (§7).
- **[I]**: inferred. Reasoning, outside knowledge, or a consequence of the code, not something one line states.
- **[U]**: unknown.

A second, independent reading is VirtueRS3 (`upstream/VirtueRS3`, MIT licensed, build 865), cited as
**[865 file:line]** with paths relative to `config/src/main/java/org/virtue/config/`. VirtueRS3 is a server, so it decodes the loc
opcodes and names the config groups, but it never draws a minimap. Where the cache, RSMV and VirtueRS3 disagree, the cache wins.

Primitive types (u8, u16, i32, u24, varu32, string, flag) are the ones in `locs.md` (header table). All multi-byte values are big-endian.

Naming. RS3 has three things with similar names. Keep them apart:

| Our name | Jagex group name (VirtueRS3) | RSMV name | What it is |
|---|---|---|---|
| **map element** ("map function", "map icon") | `MELTYPE` (config group 36) | `maplabels` / `mapelement` | an icon + optional text shown on the minimap and world map: bank, shop, altar, ... |
| **mapscene** | `MSITYPE` (config group 34) | `mapscenes` / `mapsceneicon` | a small sprite drawn into the 2D map image in place of a loc's wall lines: trees, rocks, fences |
| area | `AREATYPE` (config group 18) | `areas` | a server-side config; **not** the minimap icon (§2.3) |

When a request says "map function / area id", it means the **map element** id from loc op 107.

---

## 1. Loc config opcodes

Loc configs are in index 16 (see `locs.md` §2). The opcodes that matter for map icons are below. Payloads were checked by decoding
all 140,252 loc configs of the 950 cache with `packages/rs3-formats/src/locType.ts` [C].

| Op (dec) | Hex | Meaning | Payload at 950 | Sources | Our decoder |
|---|---|---|---|---|---|
| 107 | 6B | **map element id** (minimap / world-map icon) | u16 | [V opcodes/locs.jsonc:107] (`maplabel`, type `mapelement`); [865 loctype/LocType.java:341] (`mapIcon`) | `mapElement` |
| 102 | 66 | **mapscene id** | u16 | [V opcodes/locs.jsonc:102]; [865 loctype/LocType.java:321] (`mapSpriteType`) | `mapscene` |
| 68 | 44 | old mapscene id, replaced by 102 | u16 | [V opcodes/locs.jsonc:62] | `other[68]` |
| 60 | 3C | old map function id, replaced by 107 around 2010 | u16 | [V opcodes/locs.jsonc:56] | `other[60]` |
| 101 | 65 | mapscene rotation | u8 | [865 loctype/LocType.java:319] (`mapSpriteRotation`); RSMV: "unused_65" [V opcodes/locs.jsonc:101] | `other[101]` |
| 105 | 69 | flip (mirror) the mapscene | flag | [865 loctype/LocType.java:327] (`flipMapSprite`); [V opcodes/locs.jsonc:105] (`invertMapScene`) | `other[105]` |
| 97 | 61 | rotate the mapscene with the loc | flag | [865 loctype/LocType.java:312] (`adjustMapsceneRotation`); RSMV: "ground_decoration_related_61" [V opcodes/locs.jsonc:97] | `other[97]` |

Facts from the cache [C]:

- 2,574 loc configs carry op 107; the largest value is 5809, and every value is a valid map element id (0..5811, §2).
- 5,194 loc configs carry op 102; 27 carry both 102 and 107.
- No loc config at 950 carries op 101, 105, 60 or 68; op 97 occurs on 44 configs [C]. Its effect on the minimap is [I] (from the VirtueRS3 name only).
- A map element loc is very often an invisible "dummy" loc: shape type 22 (ground decoration), no name, 1x1, placed on the tile where
  the icon should go (§6). Some real objects carry op 107 directly (e.g. loc 36788 "Bank deposit box", type 11).

There is no separate map element field in the map square placement; the icon comes only from the loc config [V map/svgrender.ts:84,240].
Morphing locs: RSMV reads op 107 from the placed loc's own config and does not resolve morphs first [V map/svgrender.ts:84] [I: the
real client probably uses the base config too, since dummy icon locs never morph].

---

## 2. Map element config (the minimap icon)

### 2.1 Where it is

Index 2 (configs), group 36, one file per map element; the file id is the map element id [V constants.ts:137; 3d/modeltothree.ts:245-246];
VirtueRS3 names group 36 `MELTYPE` [865 Js5ConfigGroup.java:65]. Split the group with `splitArchive` using the reference table's child ids.

At 950 the group has 5,812 files, ids 0..5811 without gaps [C].

### 2.2 Opcode table

A record is a list of `op u8, payload` pairs, ended by op 0. Opcodes not in the table are a decode error.
The table below decodes all 5,812 records at 950 to exactly zero leftover bytes, with no unknown opcode [C].
Source of the layout: [V opcodes/maplabels.jsonc:1-73], corrected where the cache says otherwise (none needed for this group).

| Op | Name (ours) | Payload | Count at 950 [C] | Notes |
|---|---|---|---|---|
| 1 | sprite | varu32 | 2729 | **the icon's sprite id** (index 8 group) [V maplabels.jsonc:2; map/svgrender.ts:96-100,252-256] |
| 2 | hover sprite | varu32 | 561 | sprite used when hovered [I from RSMV name] |
| 3 | text | string | 646 | label text (world map labels, e.g. place names) |
| 4 | text colour | u8 r, u8 g, u8 b | 641 | |
| 5 | second colour | u8 r, u8 g, u8 b | 12 | [U] meaning (hover colour?) |
| 6 | size of the text | u8 | 646 | 0, 1 or 2 (§9) |
| 7 | where it shows | u8 | 3049 | bit 0: on the world map, bit 1: on the minimap; without the op on the world map only [C950] |
| 8 | unknown | u8 | 3629 | 0 or 1 on icons; [U] |
| 9 | toggle 1 | u16 varbit, u16 varp, i32 lower, i32 upper | 0 | visibility condition [I]; replaced by op 250 |
| 10 | menu option 1 | string | 342 | |
| 11 | unknown text | string | 0 | |
| 15 | polygon | see below | 520 | world map area outline |
| 17 | menu option 2 | string | 342 | |
| 19 | category | u16 | 4946 | map element category (legend / filter group) [V maplabels.jsonc:34] |
| 20 | toggle 2 | as op 9 | 0 | replaced by op 251 |
| 21 | unknown | i32 | 1 | [U] |
| 22 | unknown | i32 | 1 | [U] |
| 25 | background sprite | varu32 | 1298 | sprite drawn with the "new style" icon (§2.4) |
| 26 | legacy switch | u16 varbit, u16 varp, u8 value, u16 default id, u16 legacy id | 0 | replaced by op 252 |
| 28 | size on the minimap | u8 | 1353 | in percent, 80 without it (§5) [C950]; 100 on legacy icons |
| 30 | what is on its tile, up and down | u8 | 397 | 2: the bottom of the icon, else its middle [C950, S] |
| 249 | params | u8 count, then per entry: u8 isString, u24 key, then string if isString else i32 | 1778 | the usual RS3 param table |
| 250 | toggle 1 (v2) | **u24** varbit, u16 varp, i32 lower, i32 upper | 2105 | |
| 251 | toggle 2 (v2) | **u24** varbit, u16 varp, i32 lower, i32 upper | 532 | |
| 252 | legacy switch (v2) | **u24** varbit, u16 varp, u8 value, u16 default id, u16 legacy id | 1918 | see §2.3 |

Op 15 (polygon) [V maplabels.jsonc:18-32] [C at 950]:

```
n          u8
points     n x (i16 x, i16 y)
colour     4 x u8           (ARGB)
always1    u8               (present from build 623)
backColour 4 x u8           (ARGB)
planes     n x u8           (present from build 629)
```

In the varbit/varp pairs, 65535 means "not used" [I; every switch at 950 has varp 65535 and a real varbit].

### 2.3 Resolving the icon: the legacy switch

Most map elements referenced by locs at 950 hold **no sprite of their own**. They are a category (op 19) plus a legacy switch
(op 252) that points at two other map element records [C]:

```
area 555:  19 (category 951), 252 (varbit 22874, varp 65535, value 1, default 2332, legacy 2333)
  2332:    1 sprite 22500, 25 background 18951, 19 category 951, 8 = 1, 7 = 3        (23x23 "NXT style" icon)
  2333:    1 sprite 1283,  19 category 951, 8 = 1, 28 = 100, 7 = 3                   (15x15 "legacy style" icon)
```

Rule:

1. Read map element `m` = loc op 107.
2. If `m` has op 252 (or op 26): let `v` = the value of its varbit (or varp if the varbit is 65535). If `v == value`, use the record
   `legacy id`; otherwise use the record `default id` [I: the field names come from RSMV; RSMV itself always takes `default id`,
   [V map/svgrender.ts:88-92,244-248]]. With no game state, take `default id` as RSMV does.
   Varbit 22874 is the player's "legacy interface / legacy minimap icons" setting [I; not verified, the varbit config was not decoded].
3. The icon sprite is op 1 of the resolved record. If there is no op 1, draw nothing [V map/svgrender.ts:96,252].

The resolution is one level deep at 950: no `default` / `legacy` target of any of the 1,918 switches has a switch of its own [C].

Area config (index 2 group 18, VirtueRS3 `AREATYPE` [865 Js5ConfigGroup.java:47]) is **not** this: RSMV says its properties are
server-side and has an empty opcode table [V opcodes/areas.jsonc:1-3]. At 950 the group has 2,889 files and every one of them is
a single 0x00 terminator byte [C].

### 2.4 Which sprite is the minimap icon

- **Legacy style** (resolved record has op 28): the icon is op 1, typically a 15x15 round icon. 155 of the icon sprites referenced
  by op 1 are 15x15 [C].
- **Default (NXT) style** (resolved record has op 25): op 1 is a 23x23 (144 sprites [C]) square/hexagonal/diamond framed icon. Op 25
  is a larger white glowing "pin" sprite (41x45, 41x49, 45x48, 43x49, 41x46; ids 18946-18951 in Lumbridge). Its shape matches the
  frame of the op 1 icon. Whether the client draws op 25 on the minimap, or only on the world map / on hover as a highlight, is **[U]**.
  The safe minimap rendering is op 1 alone.
- The legacy and default records share one category (op 19), so the category identifies the service (bank, shop, ...) regardless of style [C].

---

## 3. Mapscene config

Index 2, group 34, one file per mapscene, file id = mapscene id [V constants.ts:135; 3d/modeltothree.ts:240-241];
VirtueRS3 `MSITYPE` [865 Js5ConfigGroup.java:63]. At 950: 150 files, ids 0..149 [C].

| Op | Name | Payload | Count at 950 [C] | Notes |
|---|---|---|---|---|
| 1 | sprite | varu32 | 143 | sprite id in index 8 [V opcodes/mapscenes.json:2] |
| 2 | colour | **u8 r, u8 g, u8 b** | 9 | RSMV reads 3 bytes + one more u8 [V mapscenes.json:3]; at 950 that runs past the end of all 9 records. The cache says 3 bytes [C] |
| 3 | as large as the loc | none | 21 | world map (§9) [C950] |
| 4 | no picture | none | 7 | there is no wall line either [C950]; e.g. mapscene 22 (no sprite, op 4 only) is on Lumbridge's walls/fences |
| 5 | not on the minimap | none | 40 | [C950] |

With op 2 as 3 bytes, all 150 records decode to zero leftover bytes [C]. Example: `01 06 96 02 73 94 BC 00` = sprite 1686, colour (0x73, 0x94, 0xBC).

Are mapscenes drawn on the minimap? RSMV draws them only into its 2D map image (`map2d` / svg mode), and **instead of** the white
wall line for that loc [V map/svgrender.ts:263-293; 3d/mapsquare.ts:1478-1553] (see `locs.md` §3.7). In the classic client they are
part of the minimap image (trees, rocks as small dots) [I]. RS3 NXT renders its minimap from the scene, and whether it still stamps
mapscene sprites is **[U]**. They are small (8x8 typical: mapscene 139 "Mushrooms" -> sprite 35699, 8x8 canvas with a 7x7 frame at (1,1)) [C].

---

## 4. Sprite archive (index 8)

### 4.1 Where it is

Index 8 [V constants.ts:6; 865 Js5Archive.java:36 `SPRITES`]. **One sprite per group**: the group id is the sprite id, and every
group holds exactly one file with id 0 [C: all 36,425 groups at 950]. Fetch `client.file(8, spriteId, 0)`. Do **not** use
`fileById` (there is no files-per-group packing here).

A sprite file can hold several frames, but every map icon / mapscene sprite at 950 has one frame except one [C]; RSMV always uses frame 0 [V map/svgrender.ts:98-100].

The format is chosen by the **last two bytes** of the file, a u16 `tail` [V 3d/materials/sprite.ts:100-103]:

- bit 15 clear: **palette format** (§4.2); `tail` = frame count.
- bit 15 set: **true-colour format** (§4.3). At 950 every true-colour sprite ends in `80 01` [C: 400 of a 911-group sample].

Of the 551 distinct sprites referenced by map elements and mapscenes, 487 are palette and 64 true-colour [C]. A 1-in-40 sample of the
whole archive (911 groups) is 511 palette / 400 true-colour, all decoding with zero leftover bytes [C].

### 4.2 Palette format

Layout, reading from the **end** of the file [V 3d/materials/sprite.ts:107-142]:

```
[ frame pixel data ............ ][ palette: (P) x 3 bytes ][ footer: 7 + 8n bytes ]

footer (n = frame count, from the last u16):
  canvasW   u16
  canvasH   u16
  P         u8            palette entries stored (palette index 0 is implicit, see below)
  x[n]      n x u16       frame offset inside the canvas
  y[n]      n x u16
  w[n]      n x u16       frame width
  h[n]      n x u16       frame height
  n         u16           (the tail)
```

Note the footer is **column-wise**: all x values, then all y, then all w, then all h.

- `footerStart = len - (7 + 8n)`; `paletteStart = footerStart - 3P`. Palette entry `k` (1-based) is the RGB triple at
  `paletteStart + 3(k-1)`.
- Frame data starts at byte 0 and runs frame after frame. A frame with `w == 0` or `h == 0` has **no bytes at all** (not even the flag byte)
  and produces no image [V sprite.ts:128].
- Per frame (size `S = w*h`):
  - `flags` u8: bit 0 = **transposed** (pixels stored column-major), bit 1 = **has alpha** [V sprite.ts:129-131]. At 950 only values 0..3 occur [C].
  - `S` palette indices, u8 each.
  - if has alpha: `S` alpha bytes, same order as the indices.
  - pixel (x, y) is at offset `y*w + x`, or `x*h + y` when transposed [V sprite.ts:24].
- Colour rule: **index 0 is fully transparent** (RGBA 0,0,0,0) whatever the alpha byte says. Index `k >= 1` is palette entry `k`, with
  alpha = the alpha byte if the frame has alpha, else 255 [V sprite.ts:27-38]. Black (0,0,0) in the palette is a real, opaque colour [C: sprite 1288's first palette entry is 000000].
  (RSMV carries a commented-out note that the game nudges a (0,0,0) palette entry to (0,0,1) [V sprite.ts:123-125]; it does not do it, and neither should we [U].)
- After the last frame the read position must equal `paletteStart` exactly [C: true for all 551 referenced sprites and the 911-group sample].
- Crop: the frame is `w x h` and sits at `(x, y)` inside a `canvasW x canvasH` canvas; the rest of the canvas is transparent [V sprite.ts:85-98].
  97 of the 551 referenced sprites have a frame smaller than the canvas [C], e.g. sprite 35699: canvas 8x8, frame 7x7 at (1,1).
  Draw the full canvas so that the icon's anchor (§5) is consistent.

Worked example, sprite 1288 (legacy "$" icon, 262 bytes) [C]:

```
00:      01                 flags: transposed, no alpha
01..E1:  225 palette indices (15x15, column-major)
E2..F6:  palette, P = 7:  000000 C0C0C0 BAA43C F5E68F 9F9FA0 745B09 E6C90D
F7..105: 000F 000F | 07 | 0000 | 0000 | 000F | 000F | 0001
         canvas 15x15, P=7, x=0, y=0, w=15, h=15, n=1
```

### 4.3 True-colour format

[V 3d/materials/sprite.ts:143-177]

```
type    u8     must be 0
flags   u8     bit 0 = has alpha
w       u16
h       u16
rgb     w*h x 3 bytes, row-major
alpha   w*h bytes (only if has alpha)
tail    u16    0x8001 at 950
```

One frame, canvas = frame = `w x h`, offset (0,0). Without the alpha flag every pixel is opaque; there is no colour key. The bytes before the
tail are consumed exactly [C].

---

## 5. Drawing on the minimap

From the code of client 950 [C950: rs2client.exe], checked against a picture of the live game [S]. How the ground below it is lit: [lighting.md](lighting.md) §4.6.

- **Scale.** 4 pixels a tile at zoom 1. A notch of the wheel over the map changes the zoom by 0.2, from 1 to 7, and it gets there in 200 ms. The wheel does nothing when the map is disabled or the mouse is beside the round map.
- **Walls.** White lines of 3/8 tile on the ground picture, red (255,0,0) for a loc that opens: op 19, or without it one with a menu option or whose first model is of type 10. Types 0, 2 and 23 give one side (as long as the loc),
  type 9 a diagonal. No line for a loc with a mapscene, nor for one that is seen on another level than it stands on.
- **Ground decoration** (type 22) is left off unless the loc has op 73, so there is no grass on the map ([locs.md](locs.md) §3.6).
- **Mapscenes are not drawn** on it: the models are. Op 5 and the colour of op 2 are for another mode of the client, which is off.
- **Icons** need bit 1 of map element op 7. Their middle is on the middle of the tile; they never turn. Size `sprite × (percent / 100) × 1.1 × (zoom + 1) / 2`, rounded down; the percentage is op 28, else 80 (index 28, group 3, op 21): 23 pixels become 20 at zoom 1.
- **Which.** First the elements of the square's locs, for the state each loc is in for this player. Then the static ones (index 42) of the map that covers the place, on the floor that is shown: quests, links and shops among them [C950]. Their variables and the style of icons count as on the full map, so a quest that starts gets its gold ring at once. The hover sprite is never used here.
- **Dots** grow by `1 + (zoom - 1) / 3`. You are a plain white square of 4 pixels times that.
- Order: ground, icons, ground items, npcs, players, yourself, hints, flag.
- The key of the world map does not change it [S].

Code: `minimap.ts` (client), `renderMinimap` in `Rs3ThreeWorldRenderer.ts`.

---

## 6. Lumbridge evidence

Map squares 50,50 and 50,51 (index 5, groups 6450 and 6578, file 0), decoded with `locations.ts`; loc configs with `locType.ts` [C].
Tile = world tile (`sx*64 + localX`, `sz*64 + localZ`). Every "area" below holds op 19 + op 252, so the sprite column is the **default** record's op 1
(and the legacy record's op 1). All default icons are 23x23 palette sprites; all legacy icons 15x15. Service names are our reading of the decoded
pictures [I], except the deposit box (loc name).

| Loc | Type | Tile (plane) | Map element | -> default / legacy | Icon sprite (23x23) | Legacy sprite (15x15) | Background (op 25) | Picture / service [I] |
|---|---|---|---|---|---|---|---|---|
| 2738 | 22 | 3208,3221 (2) and 3215,3257 (0) | 560 | 2342 / 2343 | 22458 | 1288 | 18951 41x45 | "$": **bank** (Lumbridge castle top floor) |
| 36788 "Bank deposit box" | 11 | 3210,3216 (2) | 3651 | 3652 / 3653 | 10834 | 10906 | 18948 41x49 | chest with arrow: deposit box |
| 2733 | 22 | 3215,3243 (0) | 555 | 2332 / 2333 | 22500 | 1283 | 18951 | pot: **general store** |
| 2736 | 22 | 3233,3203 (0) | 558 | 2338 / 2339 | 22514 | 1286 | 18951 | axe: axe shop (Bob's) |
| 2742 | 22 | 3227,3256 (0) | 564 | 2348 / 2349 | 22552 | 1292 | 18948 | furnace |
| 2743 | 22 | 3229,3254 (0) | 565 | 2350 / 2351 | 22548 | 1293 | 18948 | anvil |
| 2752 | 22 | 3246,3207 (0) | 575 | 2370 / 2371 | 22545 | 1302 | 18948 | altar (church) |
| 2768 | 22 | 3212,3212 (1) | 591 | 2430 / 2431 | 22556 | 1318 | 18948 | spinning wheel |
| 2771 | 22 | 3205,3215; 3222,3211; 3222,3226; 3229,3253; 3231,3206 (0); 3204,3293; 3225,3296 (0) | 595 | 2438 / 2439 | 22567 | 1322 | 18950 45x48 | water drop: water source |
| 2772 | 22 | 3212,3215 (0) | 596 | 2440 / 2441 | 22551 | 1323 | 18948 | cooking pot: range |
| 5118 | 22 | 3221,3224 (0) | 607 | 2464 / 2465 | 22497 | 1334 | 18949 43x49 | skull (diamond frame): combat / PvP related |
| 23590 | 22 | 3204,3241; 3229,3202 (0) | 629 | 2510 / 2511 | 22473 | 1357 | 18946 41x45 | green star: tutor / guide |
| 43522 | 22 | 3233,3233 (0) | 225 | 2526 / 2527 | 22547 | 1464 | 18948 | crate with arrow |
| 70000 | 22 | 3233,3222 (0) | 1206 | 2538 / 2539 | 22460 | 26134 (19x19) | 18947 41x46 | music note |
| 111187 / 111188 | 10 | 3233,3203 (1); 3229,3238 (1) | 4129 | 4130 / 4131 | 14183 | 14184 | 18948 | target |
| 122380 / 122475 | 22 | 3260,3204; 3239,3248 (0) | 5104 / 5107 | 2412 / 2413 | 22564 | 1309 | 18950 | mask / goggles |
| 122646 / 122660 / 122645 | 22 | 3236,3232; 3250,3202; 3219,3305 (0) | 5144 / 5158 / 5143 | 5010 / 5011 | 9938 | 1317 | 18950 | fish: fishing spot |
| 10095 | 22 | 3205,3288; 3226,3294 (0) | 616 | 2484 / 2485 | 22549 | 1344 | 18948 | tree |
| 44432 | 22 | 3252,3275; 3254,3272; 3263,3278 (0) | 709 | (no switch) | 511 (4x5) | – | – | tiny yellow dot; record has op 1, 8=0, 28=100, 7=2 |

No obvious quest-start icon was found in these two squares (§8).

Mapscenes in the same squares [C]: walls/fences of loc 4909 and 83 use mapscene 22 (no sprite, op 4); "Mushrooms" (84126/84127) use
mapscene 139 -> sprite 35699 (8x8, 7x7 frame at 1,1); "Rocks" 75513 uses mapscene 25 -> sprite 1627 (8x8, 8x7 frame).

---

## 7. Verification run (build 950)

Throw-away decoders implementing §2-§4, run against the local cache service [C]:

- Map element (2/36): 5,812 records, **5,812 decoded, 0 failures, 0 leftover bytes**. Opcode use: 1:2729 2:561 3:646 4:641 5:12 6:646
  7:3049 8:3629 10:342 15:520 17:342 19:4946 21:1 22:1 25:1298 28:1353 30:397 249:1778 250:2105 251:532 252:1918.
- Mapscene (2/34): 150 records, 150 decoded with op 2 = 3 bytes (9 failures with RSMV's 4-byte op 2).
- Area (2/18): 2,889 files, all exactly one 0x00 byte.
- Sprites: all 551 distinct sprite ids referenced by map element ops 1/2/25 and mapscene op 1 exist and decode (487 palette, 64 true-colour,
  0 leftover, 1 multi-frame, 97 cropped). Frame flags seen: 0 x183, 1 x186, 2 x166, 3 x24. Archive sample (every 40th group, 911 groups): 0 failures.
- Loc configs (index 16): 140,252 decoded with `locType.ts`; 2,574 with op 107, 5,194 with op 102, 44 with op 97, none with ops 60, 68, 99, 100, 101, 105.

---

## 8. Open questions

- The visibility toggle semantics (ops 250/251) are inferred from the ranges. The 952.1 World Map key confirms the icon-style varbit (§9).
- Meaning of map element op 8. [U]
- Quest-start icons are absent from the minimap locs examined in squares 50,50 and 50,51. The full map has separate static placements (§9).
- Side note for `locType.ts`: RSMV and VirtueRS3 both read loc ops 99 and 100 as u8 + u16 [V opcodes/locs.jsonc:99-100;
  865 loctype/LocType.java ops 99/100], while `locType.ts` reads op 99 as u8 and op 100 as u16. No 950 config uses either op [C], so this is harmless today.

## 9. World Map placements (952.1)

The full map uses the same element definitions as the minimap. It puts them down from two cache sources [C].

- **Index 41, group = map id, file 0** describes locations in display coordinates. Two palettes each start with a u8 count followed by unsigned smart entries. A block starts with a mode and two u8 region coordinates. Mode 0 has eight more header bytes and `64 × 64` tiles. Mode 1 has two u8 chunk offsets, one more header byte, and `8 × 8` tiles. Tiles run in x-major order. See `worldMapLocations` in `rs3-formats/src/worldMap.ts` for the tile framing. A loc id is a u16 or a u32 with the high bit removed; its definition gives the map element. The coordinates match known Lumbridge locations such as the general store at (3215, 3243).
- **Index 42, group = map id, file 0** starts with a u16 count followed by that many `(packed source tile u32, map element u16, flag u8)` records. The group-name hashes match index 41. The source tile is translated through the selected map's index 23 areas before painting. The flag is 0 or 1; 1 is added only under a condition, members' worlds probably [I]. Index 41 file 1 duplicates these records for the surface and Ancient Cavern.

The 20261212 cache decodes exactly for all 778 location groups and all 142 static placement groups [C]. Script 21783 looks up the map key entry in enum 8586 and calls `worldmap_disableelementcategory` with the element's category, such as 1156 for banks [C]. Script 1840 uses varbit 22874 to choose the icon style [C]. The renderer applies that style switch and evaluates the visibility ranges on the selected record [I for range semantics].

### How the world map is drawn

From the code of client 950 [C950] and a picture of the live game at 75%, with which ours agrees to the pixel but for the sharpening that picture has [S].

- **Scale.** 100% is 4 pixels a tile: eight tiles take `ceil(percent × 0.32)` pixels, so 25% is 1 pixel a tile and 200% is 8. Between 25 and 200. The size moves to a new zoom by a tenth of itself each 20 ms; the map to a new middle by an eighth of the way, in whole tiles.
- **Ground.** Index 23, group 4: the picture has one pixel a tile. After it come 14 bytes for each tile of two colours: tile u32 (south row first), colour under ARGB, colour over ARGB, u8 1 when they are blended by alpha, u8 shape (low 6 bits, less one) and rotation (high 2).
  The shapes are in `worldMapShapes` and `inShape`. The client draws tiles 8, 4, 2 or 1 pixels large, whichever is needed at that zoom (over 4, 3, 2 pixels a tile), and scales that smoothly.
- **Walls.** One pixel at any zoom, #CCCCCC, or #CC0000 when it opens (§5). Types 0, 2 (two sides) and 9.
- **Mapscenes** over all walls: a quarter of the sprite at 100% of twice that (`spriteWidth × chunk / 32`, at least 3), so 6 pixels at 75% for one of 8. With op 3 as large as the loc. The card scales them with mipmaps, half a pixel to the right and down, and mixes with the black
  of empty pixels. That is why trees have a dark outline and wheat is brown: `cardScaling.ts`.
- **Elements** over everything, first those of index 41 and then index 42: area (op 15), icon at its own size, text (op 3) in the colour of op 4, with a shadow, over the icon if there is one. Fonts by zoom are in `worldMap.ts`. Lines of text are 1.2 times the size of the font apart [S].
- **Key.** Scripts keep it in varcs 3928 to 3933, which the player's own computer remembers: client variables of lifetime 1 without op 7. Such a variable is -1 until it is set, by which the scripts know to choose the first settings. We keep them in `localStorage`.

Code: `worldMap.ts` and `worldMapGround.ts` (client), `worldMapCommands.ts` (zoom, movement, commands).

### Which map has a place

- `worldmap_getmap` goes through the maps by number, only those whose byte after the background colour is 1 (747 of 778), and takes the first with an area around the place, **on any floor** [C950]. `mapOf`.
- In a map a tile is shown by the first area around it whose floor is **not above** the tile's [C950]. `displayTile`.
- With this 314 of the 315 links with a destination find a map and a tile on it; the last one, 4738, needs the swap of maps in script 2785 [C].

### What the mouse does on the world map

- **Lighting up.** An element under the mouse is drawn with its hover sprite (op 2) if it has one, in the same place [C950]; every one there, also below another. Active lodestones get a gold edge (25254 → 25256), links a light one (20902 → 20904 in, 20903 → 21016 out). A few links have none [C].
- **Options.** Op 10 is the first option, op 17 what it is done to: "Open Map", "Teleport to". The script for it is the group of index 12 whose name hash is `subject << 10 | 10`, the subject being the element, or its category + 0x10000, or 0x3fffff for any [C]. There are four, all by category: 948 (way out) 10225, 949 (way in) 10226, 1206 (transport) 21780, 2613 (lodestone) 11280. An icon without an option does not cover one that has it [C950].
- **Links.** Param 4148 is the tile on the other side. Script 304 finds its map, takes that map's own zoom and puts the tile in the middle [C]: the tile is the entrance there. 434 of the 749 placed links have no destination and no option: nothing happens on a click [C].
- **A click** counts when the button comes up, went down on the map itself and did not drag it [C950]. In the live client one pixel is a drag [C950]; with us it takes 4, so that a hand that trembles still clicks.
- **The panels** over the map (1422:18, 35, 40, 78, 114) let no mouse through, so neither icons nor the wheel of the map work below them: [interfaces.md](interfaces.md).
- **Closing.** The server closes 1422:77 with the question (1612) itself, after 1422 [S]; otherwise the client still has it open the next time.
- **Lodestones** are two elements on one tile, for a range of the unlock variable each: the active one has the option and param 4150 = 1, both have the number in param 4147 [C].
- **Quests** (category 1157; param 4147 is the place in enum 2252) are two elements on one tile as well: 22471 before the start, 22472 with the gold ring from the start to the end, none once it is done [C]. The ranges are the elements' own, not those of the quest's record: a few have gaps. `shownElement`.

### The overview

Component type 1401, all by the client [C950], checked against a picture of the live game [S].

- Black, and in its middle the small picture (index 23 group 2), as large as fits: `h = trunc(w × H / W)` or `w = trunc(h / (H / W))`. The surface has 7 black pixels on either side.
- The part that the map shows is red at 136/255, with an edge of one pixel inside it that is drawn over it once more. It follows the moving map and zoom and is not cut at the picture.
- What the key flashes are yellow dots of 4 pixels, at half the strength.
- While the button is down on it the middle of the map is at the place under the mouse, at once and with the same zoom. Beside the picture its nearest edge counts. For maps wider than high the decompiled code seems to scale y the wrong way; ours is the exact place [I].
