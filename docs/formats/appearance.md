# RS3 (NXT, build 950) actor appearance: render-animation sets, NPC model assembly, player look

Clean-room specification. It was written by reading RSMV (`upstream/rsmv`, commit a92b892), but it contains no RSMV code.
Paths are relative to `upstream/rsmv/src/` unless prefixed `VirtueRS3/`. Tags follow `locs.md` / `npcs.md`:

- **[V file:line]**: verified; RSMV's code or opcode data does this at that location.
- **[C]**: checked against our pinned build-950 cache (local cache service, scripts described in §8). Numbers in §8 are cache facts.
- **[I]**: inferred. This is reasoning, outside knowledge, or a consequence of the code, not something one line states.
- **[U]**: unknown. Neither reference nor the cache settles it.

A second, independent reading is VirtueRS3 (`upstream/VirtueRS3`, MIT licensed, commit b630bd3, build 865), cited as
**[865 file:line]**. It is older than build 950 and is used only to cross-check meanings. Where the two disagree, this spec follows
RSMV + the 950 cache and lists the difference in §9.

Related specs: `npcs.md` (NPC config, ops 1/40/41/97/98/127), `models.md` (index 47 models, packed HSL, units), `locs.md` §5 (recolour/retexture).

Primitive types (u8, u16, varu16, varu32, string, flag, params) are as in `npcs.md` §1. All multi-byte values are big-endian.
`animid` and `modelref` are **varu32** at build 950 [V opcodes/typedef.jsonc:124-125].

---

## 1. Cache locations

| What | Index | Group | File | Source |
|---|---|---|---|---|
| Render-animation set ("bas", RSMV `animgroupconfigs`) | 2 (config) | **32** | bas id | [V constants.ts:3,133]; [865 Js5ConfigGroup.java `BASTYPE(32)`]; [C] 4916 files, ids 0..4917 |
| Identity kit ("idk") | 2 (config) | **3** | kit id | [V constants.ts:125; 3d/scene/avatar.ts:323-324]; [865 Js5ConfigGroup.java `IDKTYPE(3)`]; [C] 1096 files, ids 0..1095 |
| NPC config | 18 | id >> 7 | id & 127 | `npcs.md` §2 |
| Item (obj) config | 19 | id >> 8 | id & 255 | [V cache/index.ts:213] |
| Enum | 17 | id >> 8 | id & 255 | [V cache/index.ts:216] |
| Struct | 22 | id >> 5 | id & 31 | [V cache/index.ts:215] |
| Sequence (animation) | 20 | id >> 7 | id & 127 | [V cache/index.ts:218] |
| Model | 47 | model id | 0 | `models.md` §1 |

Config index 2 groups are ordinary multi-file JS5 archives; split with the group's child ids from reference table 255/2 [C].

---

## 2. Render-animation set ("bas")

### 2.1 Container

A record is `[u8 opcode][payload]...` ended by opcode 0x00, as for other configs. Absent fields have no stored default [I].
With RSMV's opcode set (§2.2) **all 4916 build-950 records decode with no unknown opcode and no leftover bytes** [C].

### 2.2 Opcode table (build 950)

RSMV names from `opcodes/animgroupconfigs.jsonc` (line numbers in that file). VirtueRS3 names from [865 bastype/BASType.java:105-222].
"Used" is the number of build-950 records carrying the opcode [C].

| Op | Hex | Payload | RSMV name (line) | VirtueRS3 (865) name | Used | Meaning for rs3-web |
|---|---|---|---|---|---|---|
| 1 | 01 | animid idle; animid walk | `baseAnims {idle, walk}` (2) | `standAnimation`, `walkAnimation` | 4916 | **stand** and **walk** sequence. Value 32767 = none (§2.3) |
| 2 | 02 | animid | `unknown_02` "also walk?" (3) | `moveType1Anim` | 87 | alternate move set, forward [U] |
| 3 | 03 | animid | `unknown_03` (4) | `type1_180` | 24 | alternate move set, backwards [I] |
| 4 | 04 | animid | `unknown_04` (6) | `type1_90` | 29 | alternate move set, sideways [I] |
| 5 | 05 | animid | `unknown_05` (5) | `type1_90_counter` | 29 | alternate move set, other side [I] |
| 6 | 06 | animid | `run` (7) | `runAnimation` | 1168 | **run** |
| 7 | 07 | animid | `run_back` (8) | `runRotate180Animation` | 146 | run backwards |
| 8 | 08 | animid | `unknown_08` "run sideways?" (9) | `runRotate90Animation` | 108 | run sideways (one side) [I] |
| 9 | 09 | animid | `unknown_09` "run sideways?" (10) | `runRotate90CounterAnimation` | 108 | run sideways (other side) [I] |
| 26 | 1A | u8, u8 | `unknown_1a` (11) | `unknown_26_1/2` (each byte x 4) | 304 | [U] |
| 27 | 1B | animid | `unknown_1b` (12) | *differs*: u8 slot + 6 x i16 (§9.2) | 0 | not used at 950 [C] |
| 38 | 26 | animid | `turnonspot1` (13) | `unknown_38` | 1547 | **turn on the spot**, one direction (left?) [I] |
| 39 | 27 | animid | `turnonspot2` (14) | `unknown_39` | 1547 | **turn on the spot**, other direction [I] |
| 40 | 28 | animid | `walk_back` (15) | `rotate180Animation` | 887 | **walk backwards** |
| 41 | 29 | animid | `walk_left` (16) | `rotate90Animation` | 1128 | **strafe left** (RSMV name) |
| 42 | 2A | animid | `walk_right` (17) | `rotate90CounterAnimation` | 1123 | **strafe right** (RSMV name) |
| 43, 44, 45 | 2B-2D | animid | `unknown_2b..2d` (18-20) | u16 each | 0 | not used at 950 [C] |
| 46, 47 | 2E, 2F | animid | `unknown_2e/2f` (21-22) | `unknown_46/47` | 31 / 32 | turn pair; mostly equal to walk [C] → walk-turn left/right [I] |
| 48, 49 | 30, 31 | animid | `unknown_30/31` (23-24) | `unknown_48/49` | 82 / 83 | turn pair; ~96% equal to run [C] → run-turn left/right [I] |
| 50, 51 | 32, 33 | animid | `unknown_32/33` "also walk" (25-26) | `unknown_50/51` | 807 | turn pair; ~97% equal to walk [C] → walk-turn left/right [I] |
| 52 | 34 | u8 n; n x { animid seq; u8 weight; u8 zero (only at build >= 916) } | `idleVariations` (27-31) | `loopAnimations` + durations (no trailing byte at 865) | 433 | **weighted stand variants** (§2.3) |
| 53 | 35 | flag | `unknown_35` "no shadow mesh?" (32) | `unknown_53 = false` | 18 | [U] |
| 54 | 36 | u8, u8 | `unknown_36` (33) | `unknown_54_1/2` (each byte << 6) | 23 | [U] |

Notes:
- The trailing byte of each op-52 entry is 0 in every build-950 record [C]; RSMV names it `always0` [V animgroupconfigs.jsonc:30].
- Opcodes 28-37 and 55-56 exist in VirtueRS3's 865 decoder but never occur at 950 [C]. A decoder should still reject unknown opcodes loudly.
- Op 38 equals op 39 in 1497 of 1518 records [C]; which of the pair is left and which is right is **[U]**. Using the same clip for both is safe for most bases.
- "Left/right" of ops 41/42 are RSMV's names. VirtueRS3's names (rotate 90 / rotate 90 counter-clockwise) describe the same pair from the
  movement-direction side. Which way "90" turns is [U]; verify visually (walk the actor sideways and see whether the legs cross the right way).

### 2.3 Resolving the stand animation

- Op 1's `idle` and `walk` are animids. **32767 (0x7FFF, the largest 2-byte varu32) means "none"**: VirtueRS3's reader maps 32767 to -1
  [865 cache/utility/ByteBufferUtils.java:90-96]; RSMV does not special-case it [V 3d/scene/index.ts:241-249]. At 950, 460 records have
  idle = 32767 and 1387 have walk = 32767 [C]. Sequence 32767 is not a real stand animation [I]; treat it as -1.
- If op 52 is present, the stand animation is chosen from its entries with probability `weight / sum(weights)` [V 3d/scene/index.ts:254-258 lists them with that ratio].
  RSMV treats entry 0 as the default idle [V :257]. The client picks a new variant each time the current one finishes [I].
  The player base 2699 has idle = 32767 and op 52 = { 18019 weight 80, 196 weight 20 } [C], so op 52 is **required** to make players stand.
- Fallback chain for rs3-web [I]: stand = op-52 pick, else op-1 idle, else none. walk = op-1 walk (if not 32767), else stand.
  run = op 6, else walk. walk-back / strafe (40/41/42) = the op if present, else walk. turn-on-spot (38/39) = the op if present, else walk.

### 2.4 Which bas an actor uses

- **NPC**: op 127 of the NPC config (u16) [V opcodes/npcs.jsonc:58]. 27,985 of 32,762 NPCs at 950 have it; 2,093 NPCs with models lack it [C].
  For those, use no animation (static model) [I].
- **Player, no weapon**: bas **2699** (male) / **2703** (female) in EoC combat mode, **1426** in legacy mode [865 game/entity/player/Player.java:683,694-695].
  RSMV hardcodes 2699 for every player regardless of gender [V 3d/scene/avatar.ts:290].
- **Player with a weapon**: the weapon item's param **686** names a struct (index 22); that struct's param **2954** is the non-combat bas
  [V 3d/scene/avatar.ts:193,291-297]. The struct's param **2955** is the bas of a fight, and **2918** the sequence that ends it; both
  come as packets of their own while the clock of a fight runs [C: R08 D19, D63]. Example: Bronze sword (item 1277) → struct 14922 → 2954 = 2698, 2955 = 2687 [C].
- **Player sent as appearance data**: the last u16 of the web appearance blob (RSMV `stance`) is very likely the bas id (§5.4) [I].

### 2.5 Playing a sequence (pointer only)

A bas only names sequence ids (index 20). RSMV plays a sequence either as a **skeletal** animation (sequence op 25 `skeletal_animation`, u16)
or as **classic frames** (sequence op 1 `frames`) [V 3d/scene/model.ts:138-160; opcodes/sequences.jsonc:2,41]. At 950 the player
sequences (18019/18020/18021, 808/819/824) start with op 15 then op 1 (frame based); the cow's (32197/32204) start with op 25 (skeletal) [C].
Sequence decoding belongs in a separate spec.

---

## 3. NPC model assembly

### 3.1 Model list

- Body = NPC op 1 list, head (chathead) = op 60 list [V 3d/scene/index.ts:92].
- RSMV loads every listed model, applies the **same** modifications (op 40 recolour, op 41 retexture) to each [V 3d/scene/index.ts:97-100],
  then **concatenates** their meshes into one model [V 3d/scene/model.ts:66-74; 3d/modeltothree.ts:780-790]. No model is offset or re-centred:
  every part is authored in the same actor-local space [I; confirmed by the default kits in §8.3 whose y ranges stack from feet 0..67 to hair 671..820].
- After concatenation RSMV unifies vertices that sit at identical positions across parts: the first such vertex's bone ids and bone weights are
  copied to the others; normals are blended only for old formats (`needsNormalBlending` is false for NXT models) [V 3d/modeltothree.ts:707-778;
  3d/meshes/rt7model.ts:191,269]. Purpose: the seams between body parts deform together [I]. A first implementation can skip this.
- RSMV merges the bounding values with `max` for both `maxy` and `miny` [V 3d/modeltothree.ts:784-785]; the `miny` one looks like a bug [I].
- Op 121 (per-model translations) is ignored by RSMV (`npcs.md` §4.4).

### 3.2 Recolour (op 40) — packed HSL find → replace

- Pairs `(from, to)` of 16-bit packed HSL (6-bit hue, 3-bit saturation, 7-bit lightness; `models.md` §4.1).
- Applied to the **per-vertex colour** of every mesh, before lighting/material combination [V 3d/mapsquare.ts:440-462].
- RSMV compares in RGB: it converts both `from` and the vertex colour to RGB and replaces on exact equality [V 3d/mapsquare.ts:445-457].
  Equivalent and simpler for us [I]: compare the vertex's **packed HSL** (our decoder keeps it, `ModelDrawMesh.hsl`) with `from` and replace with `to`.
  The two differ only where two packed values convert to the same RGB [I].
- **First matching pair wins** and replacements do not chain (a replaced colour is not matched again) [V 3d/mapsquare.ts:453-456].
- Vertices without colour data are untouched [V :440].

### 3.3 Retexture (op 41) — material id replace

- Pairs `(from, to)` of material ids. A mesh whose material id equals `from` gets `to` [V 3d/mapsquare.ts:430-434].
- **`to` = 65535 means "no material"** (-1) [V :433].
- Matching is on the mesh's own material id, where "no material" is -1 (`models.md` layout A note: stored value − 1). A `from` of 65535 never matches
  an untextured mesh in RSMV's code [I].
- First matching pair wins [V :430, `find`].

### 3.4 Scale (ops 97, 98)

- Op 97 = horizontal scale (x and z), op 98 = vertical scale (y), u16, **128 = 1.0** [865 config/npctype/NpcType.java:133-134 default 128, :284-287
  `resize_x`/`resize_y`]. RSMV does not apply them (`npcs.md` §4.4).
- At 950, 2681 NPCs carry a scale; values range 16..1408; 128 itself appears 100 times [C]. Chickens: 80/80 or 64/64 [C].
- Apply as `x *= sxz/128; z *= sxz/128; y *= sy/128` about the model origin (feet, centre) [I]. A record with only one of the two (105 NPCs [C])
  leaves the other axis at 128 [I].

### 3.5 Placement (origin, facing, size)

RSMV never places NPCs in a map scene; it shows one actor at the origin of the viewer [V no NPC placement in 3d/mapsquare.ts]. The rules below are [I],
checked against geometry in §8.3:

- **Origin**: model x = z = 0 is the centre of the actor's footprint, y = 0 is ground level. Humanoids span x ±168, y 24..842 (Hans);
  the 2x2 cow spans x ±158 [C].
- **Size offset**: an NPC of size `n` (op 12) occupying tiles `(tx..tx+n-1, tz..tz+n-1)` is drawn at world `((tx + n/2) * 512, (tz + n/2) * 512)`
  in model units, i.e. the footprint centre. For n = 1 that is the tile centre `(tx*512 + 256, tz*512 + 256)`.
- **Height**: ground height sampled at that point (`terrain.md`) [I].
- **Facing**: see §6.

---

## 4. Identity kits ("idk", index 2 group 3)

### 4.1 Opcodes (build 950)

RSMV `opcodes/identitykit.jsonc` (line numbers in that file). All 1096 records decode with this set [C].

| Op | Hex | Payload | RSMV name (line) | Used [C] | Meaning |
|---|---|---|---|---|---|
| 1 | 01 | u8 | `bodypart` (5) | 1096 | body-part number (§4.2) |
| 2 | 02 | **u8** n; n x modelref (varu32) | `models` (6) | 1096 | body models |
| 3 | 03 | flag | `iscopy` (7) | 18 | [U]; RSMV ignores it |
| 40 | 28 | **u8** n; n x (u16 from, u16 to) packed HSL | `recolor` (8) | 3 | recolour applied to this kit's models |
| 60 | 3C | modelref | `headmodel` (9) | 529 | chathead model |
| 61 | 3D | modelref | `headbasemodel` (10) | 479 | second chathead model |

Unlike NPC op 40, the kit's counts are u8 [V identitykit.jsonc:6,8].

### 4.2 Body-part numbers

RSMV's comment, confirmed by the 950 histogram [V identitykit.jsonc:2-4; C]:

| Part | Male | Kits [C] | Part | Female | Kits [C] |
|---|---|---|---|---|---|
| 0 | head (hair) | 218 | 7 | head (hair) | 268 |
| 1 | jaw / beard | 42 | 8 | (unused) | 0 |
| 2 | torso | 63 | 9 | torso | 59 |
| 3 | arms | 61 | 10 | arms | 60 |
| 4 | hands | 63 | 11 | hands | 62 |
| 5 | legs | 61 | 12 | legs | 65 |
| 6 | feet | 37 | 13 | feet | 37 |

RSMV's note about values 70-74 does not apply to 950 (none occur) [C].

### 4.3 Wear slots and kit slots

Player equipment slots (RSMV `slotNames`, [V 3d/scene/avatar.ts:27-44]; same numbering as VirtueRS3 [865 PlayerModel.java `SLOT_*` constants]):

`0 helm, 1 cape, 2 necklace, 3 weapon, 4 body, 5 offhand, 6 arms, 7 legs, 8 face (hair), 9 gloves, 10 boots, 11 beard, 12 ring, 13 ammo, 14 aura, 15 pocket`.

Which kit body part fills an empty slot [V 3d/scene/avatar.ts:46-50]; VirtueRS3 uses the same map [865 PlayerModel.java:68]:

| Slot | 4 body | 6 arms | 7 legs | 8 hair | 9 gloves | 10 boots | 11 beard |
|---|---|---|---|---|---|---|---|
| Male kit part | 2 | 3 | 5 | 0 | 4 | 6 | 1 |
| Female kit part | 9 | 10 | 12 | 7 | 11 | 13 | — |

Slots 0-3, 5, 12-15 have no kit; they are empty unless an item is worn.

### 4.4 Kit → models

A kit contributes all its op-2 models to the body, and `headmodel` + `headbasemodel` to the chathead [V 3d/scene/avatar.ts:160-169].
Kits are gender-neutral as data: RSMV pushes each kit model for both genders [V :163]. The kit's own op-40 recolour is applied to its models
[V :182], followed by the player's colour recolour (§5.3).

---

## 5. Player appearance composition

### 5.1 Worn item models (index 19)

Item opcodes involved [V opcodes/items.jsonc lines]; VirtueRS3 names [865 config/objtype/ObjType.java:171-188,252-263,297-304]:

| Op | Hex | Payload | RSMV name (line) | VirtueRS3 | Meaning |
|---|---|---|---|---|---|
| 13 | 0D | u8 | `equipSlotId` (15) | `wearpos` | the slot the item occupies (§4.3 numbering) |
| 14 | 0E | u8 | `equipId` (16) | `wearpos2` | a second slot the item **hides** [I]; Bronze chainbody has 6 (arms) [C] |
| 27 | 1B | u8 | `unknown_1B` (24) | `wearpos3` | a third hidden slot [I] (e.g. hair under a helm) |
| 23 | 17 | modelref | `maleModels_0.id` (20) | `manwear` | male worn model 1 |
| 24 | 18 | modelref | `maleModels_1` (21) | `manwear2` | male worn model 2 |
| 78 | 4E | modelref | `maleModels_2` (43) | `manwear3` | male worn model 3 |
| 25 | 19 | modelref | `femaleModels_0.id` (22) | `womanwear` | female worn model 1 |
| 26 | 1A | modelref | `femaleModels_1` (23) | `womanwear2` | female worn model 2 |
| 79 | 4F | modelref | `femaleModels_2` (44) | `womanwear3` | female worn model 3 |
| 90 / 92 | 5A / 5C | modelref | `maleHeads_0/1` (45,47) | `manhead/manhead2` | male chathead models |
| 91 / 93 | 5B / 5D | modelref | `femaleHeads_0/1` (46,48) | `womanhead/womanhead2` | female chathead models |
| 40 / 41 | 28 / 29 | as NPC ops 40/41 | `color_replacements` / `material_replacements` (35-36) | | recolour / retexture the worn models |
| 125 / 126 | 7D / 7E | 3 x u8 | `male_translate` / `female_translate` (72-73) | x,y,z offsets, read as **signed** byte x 4 | worn-model offset; RSMV ignores it [V no use]; units [I] |
| 249 | F9 | params | `extra` (122) | | param 686 = animation struct (§2.4) |

At build >= 502 ops 23/25 carry no extra type byte [V items.jsonc:20,22]. Item modelref is varu32 at >= 670 [V typedef.jsonc:124].

RSMV assembles an item's models in an interleaved array `[m0, f0, m1, f1, m2, f2]` and takes even entries for a male, odd for a female
[V 3d/scene/avatar.ts:195-201,281-283]; heads likewise `[mh0, fh0, mh1, fh1]` [V :203-207]. It does **not** apply op 125/126, and it does not hide
slots named by ops 14/27 — hiding happens implicitly because the appearance data already leaves hidden slots empty (§5.2) [I].

### 5.2 Web appearance blob (RSMV `avatars` + `avataroverrides`)

RSMV reads the public `appearance.dat` (base64 with `*` for `+` and `-` for `/`) [V 3d/scene/avatar.ts:11-19,416-423]. This is **not** the
game-protocol appearance block, but it shows the slot model. Layout [V opcodes/avatars.jsonc:1-30; opcodes/avataroverrides.jsonc:1-78]:

```
u8   gender                      # bit 0 = female [V avatar.ts:331-332]
slot x 16                         # slots 0..15 (§4.3), each a "playeritem":
     0x00                → empty slot (1 byte)
     u16 v (first byte != 0):
        v == 0xFFFF      → (slot 0 only) NPC disguise: u16 npc id; 21 bytes; u16 [V avatars.jsonc:25-28; avatar.ts:333-347]
        v <  0x4000      → identity kit, id = v - 0x100
        v >= 0x4000      → item,         id = v - 0x4000
u16  customisation flags          # bit i → slot i has a customisation record
per slot with its bit set: customisation record (below)
u8   haircol0, bodycol, legscol, bootscol, skincol0, skincol1, haircol1     # colour indices (§5.3)
13 bytes  unknown                 # [I] 3 more colour bytes + 10 material bytes, see below
u16  stance                       # [I] bas id
```

[V opcode_reader.ts:1258-1280 for "playeritem"; avataroverrides.jsonc:2-78 for the rest]. The game writes `v` as a 16-bit value, so item ids
>= 0xC000 wrap into the kit range; RSMV resolves the ambiguity with a best-first search over all parses, penalising kits/items in the wrong slot
[V 3d/scene/avatar.ts:142-221,303-379; opcode_reader.ts:1272-1274]. **[I]** Our own protocol should not reproduce this encoding; send
`{type, id}` per slot instead.

VirtueRS3's 865 server block has the same slot encoding (0 / 0x100+kit / 0x4000+item), followed by 10 colour bytes, 10 material bytes and a
u16 bas id [865 PlayerModel.java:331 ff., 237]. 7 + 13 bytes in RSMV's layout = 10 + 10 bytes, so RSMV's `unkbuf` is probably colours 7-9 plus 10
material bytes and `stance` is the bas id [I].

Customisation record ("playeritemedit") [V typedef.jsonc:25-37]:

```
u8 type
type & 1: n x varu32 model ids, n = number of entries in the slot's model array      # replaces worn models
type & 2: (flag, no payload)
type & 4: u16 coltype
          coltype == 0x3210 (12816): n x u16, n = the item's recolour pair count     # new "to" colours
          coltype == 0x220F (8719):  4 x (u16 from, u16 to)                         # extra recolour pairs
type & 8: u8 header; n x u16, n = the item's retexture pair count                   # new "to" materials
```

RSMV applies them: new `to` colours/materials overwrite the item's pairs in order; extra pairs are appended; replacement models overwrite the
slot's model array by index [V 3d/scene/avatar.ts:267-278].

### 5.3 Player colours

Four palettes are read from **enums** (index 17), each as a pair (colour enum, order enum) [V 3d/scene/avatar.ts:89-109]:

| Palette | Colour enum | Order enum | Entries [C] | Used for |
|---|---|---|---|---|
| hair | 2343 | 2345 | 25 | `haircol0` |
| skin | 746 | 748 | 12 | `skincol0` |
| clothes | 2347 | 3282 | 215 (one value missing) | `bodycol`, `legscol` |
| feet | 753 | 3297 | 205 (204 distinct values) | `bootscol` |

Both enums of a pair use enum op 8 (`intArrayValue2`: u16 max; u16 n; n x (u16 key, i32 value)) [V opcodes/enums.json:14-17; C].
Building the table [V 3d/scene/avatar.ts:91-101]: for every entry `(k, v)` of the **order** enum, look up key `k` in the **colour** enum to get a
24-bit RGB value; convert that RGB to packed HSL; store it under index **v**. The appearance colour byte is that index `v`.

RGB → packed HSL [V utils.ts:408-431]: standard RGB→HSL with h, s, l in 0..1 (h = 0 for greys), then
`packed = round(h*63) << 10 | round(s*7) << 7 | round(l*127)` (a negative h gets +1 first). We take
`floor(h*64)` and `round(l*128)` instead: the client's table has a step's hue in the middle of it (lighting.md §4.4), and only so does skin[0] get the
hue 4 of the kits. With RSMV's rounding skin and blond hair come out greenish and red comes out orange, next to a picture of the live game.

**Source colours** (the colours the kit and NPC models are authored in) are hardcoded in RSMV [V 3d/scene/avatar.ts:52-69]:

| Role | Packed HSL sources | Replaced by |
|---|---|---|
| hair | 6798, 55232 | hair[haircol0] (RSMV uses haircol0 for both; `haircol1` unused, marked TODO [V :240-242]) |
| skin | 4533, 4540, 4550, 4554 | skin[skincol0] |
| torso | 8741, 9104 | clothes[bodycol] |
| legs | 25485, 25238 | clothes[legscol] |
| feet | 4620, 4626 | feet[bootscol] |

These sources are real: the default kit models contain exactly these colours per part (hair kit: 6798 and skin 4550; torso kit: 8741, 9104;
legs kit: 25485, 25238; feet kit: 4620, 4626) [C, §8.3]; and plain NPCs recolour from them (e.g. "Man" 1: 6798→4888, 8741→43160,
25238→6430, 4626→8; "Man" 16: 4533/4540/4550/4554 → skin tones) [C].

Order of application per worn slot [V 3d/scene/avatar.ts:263-283]: the slot's own pairs (kit op 40 or item op 40, after customisation), **then** the
12 global player pairs above. Because the first matching pair wins (§3.2), an item's own recolour beats the player colour.

RSMV maps both shades of a role (e.g. 8741 and 9104) to the **same** palette colour, which loses the authored shading difference [V :249-254].
The real client probably derives the second shade differently [U].

Index 0 of hair, clothes and feet gives back the authored default (hair[0] = 6798, clothes[0] = 8741, feet[0] = 4626) [C].

### 5.4 Player animation set

See §2.4. RSMV uses the first worn slot whose item has param 686, reads struct param 2954, else 2699 [V 3d/scene/avatar.ts:289-298].

### 5.5 Concrete default male look (verified in the 950 cache)

Kits are VirtueRS3's male defaults [865 PlayerModel.java:123-129]; their body parts and models are from the 950 cache [C]:

| Slot | Kit | Part | Body models | Head models |
|---|---|---|---|---|
| 8 hair | 261 | 0 | 141014, 141088 | 141015, 141089 |
| 11 beard | 10 | 1 | 141046 | 141047 |
| 4 torso | 881 | 2 | 94999 | — |
| 6 arms | 945 | 3 | 95686 | — |
| 9 hands | 817 | 4 | 94944 | — |
| 7 legs | 833 | 5 | 94971 | — |
| 10 feet | 849 | 6 | 94922 | — |

All nine body models exist in index 47 and decode [C]. Stacked, they form a figure from y = 0 (feet) to y = 820 (hair top) [C].

Colour indices chosen for a plausible look: hair 0, torso 0, legs 15, feet 0, skin 0 [C values]:

| From (source) | To | Note |
|---|---|---|
| 6798, 55232 | **6798** | hair[0] = #302008 dark brown |
| 4533, 4540, 4550, 4554 | **5577** | skin[0] = #BB8F6A |
| 8741, 9104 | **8741** | clothes[0] = #736220 |
| 25485, 25238 | **25239** | clothes[15] = #0E4D21 dark green (closest to the authored 25238) |
| 4620, 4626 | **4626** | feet[0] = #38200F |

Bas: **2699** → stand = 18019 (weight 80) / 196 (weight 20); walk = 18020; run = 18021; turn-on-spot = 18020 [C].
The female equivalents are kits 141 (hair, part 7), 912 (torso, 9), 896 (hands, 11), 800 (legs, 12), 864 (feet, 13) and bas 2703 [865 PlayerModel.java:157-163; C].

### 5.6 Choices of the creation screen

Interface 1420 fills its lists with script 7869 from these enums [C]; `packages/rs3-formats/src/playerDesign.ts` reads the same ones.

| Part | Kits, man | Kits, woman | Palette order enum | Entries shown |
|---|---|---|---|---|
| hair | 3304 | 3302 | 2345 | 7723 |
| beard | 3307 | none | 2345 (hair) | 7723 |
| torso | 3287 | 3299 | 3282 | 7721 |
| legs | 3289 | 3301 | 3282 | 7721 |
| feet | 3290 | 3293 | 3297 | 7722 |
| skin | | | 748 | 7724 |

The hair enums hold structs; param 788 is the kit. Child `i` of 1420:98 is the i-th kit, child `2i` of 1420:126 the i-th colour (between two
colours is a border). The recording starts a man with kits 0, 10, 18, 26, 34, 36, 42 (hair, beard, torso, arms, hands, legs, feet) and colour 199
for the feet, 0 for the rest; choosing another torso left arms and hands as they were. [I] The first kits of a woman are a guess.

---

## 6. Model space orientation and units for actors

- **Units**: 512 model units per tile, y up as stored, as for all NXT models (`models.md` §3) [V viewer/threejsrender.ts:157].
- **Facing at rotation 0**: an actor model faces **−z** in its own space. Evidence [C]: the male beard kit spans z −57..−33 (in front of the
  face); the feet kit spans z −99..44 (toes forward); the cow's dense head geometry sits at z ≈ −600 and its thin tail at z ≈ +600..848.
- RS world +z is north (`models.md` §3, `locs.md`). So an unrotated actor faces **south** [I]. A rotation turning the actor to face direction
  `(dx, dz)` is the yaw that maps model −z onto `(dx, dz)`.
- RSMV mirrors z once at the scene root (scale −1/512) [V viewer/threejsrender.ts:157]; if our renderer does the same, apply the actor yaw in RS
  world space before that mirror [I].
- Facing units on the wire, and the server compass mapping (VirtueRS3 `CompassPoint`: 0 north, 1 north-east, 2 east, ... clockwise
  [865 core/constants/CompassPoint.java:32-39]) used by NPC op 125, are outside this spec; the mapping from compass index to yaw is [I].

---

## 7. Implementation summary for rs3-web

1. Decode bas (index 2/32) with §2.2; map 32767 → none; resolve stand via op 52 weights.
2. NPC: load op-1 models, apply op 40 (first-match, packed HSL) and op 41 (65535 → none) per mesh, concatenate, scale x/z by op97/128 and y by op98/128,
   place at footprint centre, yaw from −z.
3. Player: per slot 0..15 take item worn models (gender-selected) or the kit for that slot (§4.3); apply slot recolour then the 12 player pairs
   (§5.3); concatenate; bas from weapon param 686 → struct 2954, else 2699/2703.

---

## 8. Evidence (build 950 cache)

### 8.1 Method

Small Node scripts (not in the repo) fetched groups from the local cache service, split archives with `splitArchive`, decoded NPCs with our
`decodeNpcType`, models with `decodeModel`, and bas / idk / enum / item / struct records with throw-on-unknown decoders written to this spec.
Results: bas 4916/4916 clean, idk 1096/1096 clean, NPC 32762/32762 clean.

### 8.2 Sample NPCs

| NPC | id | size | Models (op 1) | Recolour / retexture | bas | stand | walk | run | other |
|---|---|---|---|---|---|---|---|---|---|
| Hans | 0 | 1 | 40329, 28785, 28796, 40370, 28767, 28810 | 5133→6798, 6443→1561, 5404→1561, 6563→1555, 5524→1555 / 605→609, 607→603 | 1426 | 808 | 819 | 824 | turn 823/823, back 820, left 821, right 822 |
| Lumbridge Sage | 2244 | 1 (absent) | 49374 | — | 1627 | op 52: 12294 (60), 12295 (25), 12296 (15); idle 32767 | 12294 | — | |
| Lumbridge Sage (alt) | 3393 | 1 | 49466, 40286 | — | 755 | 9872 | 9872 | — | |
| Cow | 81 | 2 | 66539 | — | 4289 | 32197 | 32204 | — | turn 32204/32204; skeletal sequences |
| Goblin | 3264 | 1 (absent) | 75368, 75413, 75340, 75398, 75351, 75359, 24507 | — | 87 | 6186 | 6187 | — | |
| Man | 1 | 1 | 142074, 246, 142083, 326, 151, 177, 12138, 181 | 6798→4888, 8741→43160, 25238→6430, 4626→8 | 4 | 808 | 819 | 824 | same set as 1426 |
| Player (male default) | — | — | §5.5 | §5.5 | 2699 | op 52: 18019 (80), 196 (20); idle 32767 | 18020 | 18021 | turn 18020/18020 |
| Player (female default) | — | — | — | — | 2703 | op 52: 18041 (80), 3803 (20) | 18043 | 18042 | turn 18043/18043 |
| Player (legacy) | — | — | — | — | 1426 | 808 | 819 | 824 | as Hans |
| Bronze sword wielder | item 1277 | — | worn 74312 (m and f) | — | 2698 (struct 14922 p2954); combat 2687 (p2955) | op 52: 18015 (80), 2691 (20) | 18016 | 18017 | |

Every sequence id in this table exists in index 20 [C].

### 8.3 Model geometry and colours

| Set | Vertices | Bounding box x, y, z (min..max) | Notable packed HSL colours |
|---|---|---|---|
| Hans (6 models) | 1256 | −168..168, 24..842, −92..72 | 5133 (recoloured to 6798), skin 4550, 4540 |
| Cow 66539 | 2695 | −158..158, −5..591, −568..848 | — (material 10409) |
| Goblin (7 models) | 2763 | −343..343, 0..660, −440..268 | 11674 etc. |
| Kit 261 (hair) | 1799 | −40..41, 671..820, −61..45 | skin 4550, hair 6798 |
| Kit 10 (beard) | 188 | −22..22, 676..726, −57..−33 | hair 6798 |
| Kit 881 (torso) | 1050 | −157..157, 376..735, −81..76 | body 8741, 9104 |
| Kit 945 (arms) | 510 | −158..158, 415..664, −36..58 | body 9104, 8741 |
| Kit 817 (hands) | 390 | −149..149, 336..415, −41..20 | body 9104, 8741 (cuffs) |
| Kit 833 (legs) | 566 | −95..95, 67..467, −83..61 | legs 25485, 25238 |
| Kit 849 (feet) | 170 | −77..77, 0..67, −99..44 | boots 4620, 4626 |

---

## 9. Gaps, discrepancies, unknowns

1. **Turn and strafe direction (ops 38/39, 41/42)**: names conflict in spirit (RSMV left/right vs VirtueRS3 rotate90 / counter); which one is the
   actor's left is [U]. Check visually.
2. **Ops 27-37, 43-45, 55, 56 (bas)**: VirtueRS3 (865) reads op 27 as u8 + 6 x i16 and ops 28-37/43-45/55/56 with non-animid payloads; RSMV reads
   op 27 and 43-45 as animids and lacks 28-37/55/56. None of them occur at 950 [C], so the conflict does not matter for this build.
3. **Op 52 entry layout**: RSMV has a trailing byte at >= 916 (always 0 at 950 [C]); VirtueRS3 (865) has no trailing byte and calls the second byte a
   duration rather than a weight. At 950 follow RSMV.
4. **Op 2-5 (alternate move set)**, **26, 53, 54** meanings are [U].
5. **Value 32767 in op 1**: "none" per VirtueRS3 and per data shape (the player sets need op 52); RSMV passes it through. [I] treat as none.
6. **Player colour order and second shades**: RSMV's colour byte order (hair, body, legs, feet, skin, skin1, hair1) and its reuse of one palette colour for
   both shades are its own reading [V]; VirtueRS3 (865) sends 10 colour bytes with a different, partly self-contradicting order and male defaults
   (12, 218, 218, 180) that exceed the 950 table sizes under RSMV's indexing [865 PlayerModel.java:139-148]. The real 950 order and how `haircol1` /
   `skincol1` are used are [U].
7. **Hidden slots**: ops 14 and 27 as "also hides slot" is [I] (VirtueRS3 names `wearpos2/3`; Bronze chainbody op 14 = 6 = arms). Whether hair is
   hidden or swapped for a short-hair kit under hats (VirtueRS3 params 788-791 "hair with hat" [865 PlayerModel.java:55-58]) is [U].
8. **Worn-model offsets (item ops 125/126)**: RSMV reads unsigned bytes and ignores them; VirtueRS3 reads signed bytes x 4. Units and whether they
   apply at 950 are [U].
9. **Idk op 3** (`iscopy`, 18 kits) is [U].
10. **NPC scale pivot**: scaling about the feet/centre origin is [I]; the client might scale about another point.
11. **Facing angle units** on the wire are outside this spec [U]; only the model-space convention (−z forward) is checked.
