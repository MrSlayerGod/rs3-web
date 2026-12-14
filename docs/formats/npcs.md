# RS3 (NXT, build 950) NPC config ("npc types"): file format

Clean-room specification. It was written by reading RSMV (`upstream/rsmv`, commit a92b892), but it contains no RSMV code.
Paths are relative to `upstream/rsmv/src/` unless prefixed `VirtueRS3/`. Tags follow `locs.md`:

- **[V file:line]**: verified; RSMV's code or opcode data does this at that location.
- **[I]**: inferred. This is reasoning, outside knowledge, or a consequence of the code, not something one line states.

A second, independent reading is VirtueRS3's NPC decoder for build 865 (`upstream/VirtueRS3`, MIT licensed, commit b630bd3,
`config/src/main/java/org/virtue/config/npctype/NpcType.java`, cited as **[865 NpcType.java:line]**). It is older than build 950 and is
used only to cross-check field meanings. Where the two disagree, this spec follows RSMV for build 950 and lists the difference in §6.

---

## 1. Primitive types

Big-endian unless noted [V parser/opcode_reader.ts:1587-1780; opcodes/typedef.jsonc]. These are the same primitives as `locs.md`.

| Name (RSMV alias) | Encoding |
|---|---|
| u8 (`ubyte`, "unsigned byte") / i8 (`byte`) | 1 byte; i8 is two's complement [V opcode_reader.ts:1588-1597] |
| u16 (`ushort`) / i16 (`short`) | 2 bytes [V :1598-1607] |
| u24 (`utribyte`) | 3 bytes, unsigned [V :1629-1633] |
| i32 (`int`) / u32 (`uint`) | 4 bytes [V :1608-1617] |
| varu16 (`varushort`) | byte `b0`. If `b0 < 0x80`, value = `b0`. Else value = `((b0 & 0x7F) << 8) | b1`. Range 0..32767 [V :1640-1659] |
| vari16 (`varshort`, "variable short") | as varu16, but the 7-bit or 15-bit payload is sign-extended [V :1660-1680] |
| varu32 (`varuint`) | u16 `w0`. If `w0 & 0x8000 == 0`, value = `w0` (2 bytes). Else value = `((w0 & 0x7FFF) << 16) | u16 w1` (4 bytes) [V :1681-1704] |
| vari32 (`varint`, "variable int") | as varu32, but the 15-bit or 31-bit payload is sign-extended [V :1705-1729] |
| modelref | the model-id item type of ops 1 and 60: **varu32** at build >= 669, else u16 [V opcodes/npcs.jsonc:2,23]. (Locs and items switch at 670 via `item_modelid`; for NPCs the jsonc says 669 [V typedef.jsonc:124].) |
| animid | varu32 at build >= 670, else u16 [V typedef.jsonc:125] |
| string | Latin-1 bytes up to a 0x00 terminator, which is consumed (0x0A for builds <= 377) [V opcode_reader.ts:1097-1121] |
| bool | one byte that must be 0 or 1 [V opcode_reader.ts:1774-1779] |
| flag | no payload bytes; the opcode's presence sets the field to `true`, or to `false` where marked [V typedef.jsonc:108-109] |
| bytes(n) | `n` raw bytes (RSMV `["buffer", n, "hex"]`) [I; npcs.jsonc:54] |

**Arrays.** RSMV `["array", countType, item]` reads a count of `countType` then that many items. With only an item type, the count
is a varu16 [V opcode_reader.ts:859]. A numeric `countType` (e.g. 4) means a fixed count [I; npcs.jsonc:10]. A varu16 count is
byte-identical to a u8 count for values below 128 [I].

**Params (`extrasmap`, op 249).** u8 n; n x { u8 kind; u24 key; i32 value if kind == 0; string value if kind == 1 } [V typedef.jsonc:115-120].
Other kinds carry no value bytes in RSMV's reading [V same]. VirtueRS3 reads a string when kind == 1 and an i32 otherwise [865 NpcType.java, op 249].

---

## 2. Location and container

- NPC `id` lives in **index 18**, group `id >> 7`, file `id & 127` (128 files per group, builds >= 488) [V constants.ts:11; cache/index.ts:214,237-246].
  Before build 488 NPCs were config index 2, page 9 [V cache/index.ts:226,238-242; constants.ts:164]; not relevant at 950.
- The record is a sequence of `[u8 opcode][payload]`, ended by opcode 0x00. An unknown opcode is a hard decode error
  [V opcode_reader.ts:117-133; parser registered from `opcodes/npcs.jsonc`, parser/jsondecoders.ts:146].
- Absent fields stay absent; there are no stored defaults. Defaults are applied by the user of the field [V opcode_reader.ts:133].
- Running off the end of the record without a 0x00 opcode is logged, not thrown [V opcode_reader.ts:120-125].

---

## 3. Opcode table (build 950 payloads)

Line numbers are in `opcodes/npcs.jsonc`. "Matters" marks fields this project needs (§4). "Meaning" in quotes is RSMV's field name;
meanings beyond the name are [I] unless §4 cites more.

| Op | Hex | RSMV field | Payload at build 950 | Matters | jsonc line |
|---|---|---|---|---|---|
| 1 | 01 | models | varu16 n; n x modelref (varu32). Before 669: modelref is u16 | **yes** (body) | 2 |
| 2 | 02 | name | string | **yes** | 3 |
| 3 | 03 | examine | string (RSMV: last used 2006) | – | 4 |
| 8 | 08 | unknown_08 | u8 (RSMV: "might be wrong") | – | 5 |
| 11 | 0B | unknown_0B | u8 (RSMV: "might be wrong") | – | 6 |
| 12 | 0C | boundSize | u8 (tile size; absent → 1) | **yes** | 7 |
| 13 | 0D | unk_0D | u16 (last used 2006) | – | 8 |
| 14 | 0E | unk_0E | u16 (last used 2006) | – | 9 |
| 17 | 11 | unk_11 | 4 x u16 (last used 2006) | – | 10 |
| 26, 27 | 1A, 1B | unk_1A, unk_1B | u16 each | – | 11-12 |
| 30-34 | 1E-22 | actions_0 .. actions_4 | string each | **yes** (options) | 13-17 |
| 40 | 28 | color_replacements | varu16 n; n x (u16 from, u16 to), packed HSL | **yes** | 18 |
| 41 | 29 | material_replacements | varu16 n; n x (u16 from, u16 to), material ids | **yes** | 19 |
| 42 | 2A | recolourPalette | varu16 n; n x i8 | – | 20 |
| 44 | 2C | recolor_indices | u16 | – | 21 |
| 45 | 2D | retexture_indices | u16 | – | 22 |
| 60 | 3C | headModels | varu16 n; n x modelref (varu32) | **yes** (chathead) | 23 |
| 93 | 5D | drawMapDot | flag (**false**) | minimap | 24 |
| 95 | 5F | combat | u16 (combat level) | **yes** | 25 |
| 97 | 61 | scaleXZ | u16 | **yes** | 26 |
| 98 | 62 | scaleY | u16 | **yes** | 27 |
| 99 | 63 | unknown_63 | flag (true) | – | 28 |
| 100 | 64 | ambience | i8 | – | 29 |
| 101 | 65 | modelContract | i8 | – | 30 |
| 102 | 66 | head_icon_data | u16 (see §6.3) | – | 31 |
| 103 | 67 | unknown_67 | u16 | – | 32 |
| 106 | 6A | morphs_1 | u16 varbit; u16 varp; count (varu16 at >= 910, else u8); count x u16 npc; u16 default; u16 unk5 (only at >= 525) | **yes** (§4.6) | 33-38 |
| 107 | 6B | unknown_6B | flag (**false**) | visibility? (§4.7) | 39 |
| 109 | 6D | slowWalk | flag (**false**) | – | 40 |
| 111 | 6F | animateIdle | flag (**false**) | – | 41 |
| 113 | 71 | shadow | u16 SrcColor; u16 DstColor | – | 42 |
| 114 | 72 | shadowAlphaIntensity | i8 Src; i8 Dst | – | 43 |
| 115 | 73 | unknown_73 | u8, u8 (removed 2010) | – | 44 |
| 118 | 76 | morphs_2 | u16 varbit; u16 varp; u16 unk2 (npc); count (varu16 at >= 910, else u8); count x u16 npc; u16 default; u16 unk5 | **yes** (§4.6) | 45-51 |
| 119 | 77 | movementCapabilities | i8 | maybe (§4.8) | 52 |
| 120 | 78 | unknown_78 | u16, u16, u16, u8 | – | 53 |
| 121 | 79 | translations | varu16 n; n x bytes(4) | – | 54 |
| 122 | 7A | unk_7A | u16 (removed 2013) | – | 55 |
| 123 | 7B | iconHeight | u16 | – | 56 |
| 125 | 7D | respawnDirection | i8 | **yes** (spawn facing) | 57 |
| 127 | 7F | animation_group | u16 (bas / animgroup config id) | **yes** (§4.9) | 58 |
| 128 | 80 | movementType | i8 | – | 59 |
| 134 | 86 | ambient_sound | u16, u16, u16, u16 (sound ids); u8 | – | 60-66 |
| 135 | 87 | oldCursor | u8 op; u16 cursor | – | 67 |
| 136 | 88 | oldCursor2 | u8 op; u16 cursor | – | 68 |
| 137 | 89 | attackCursor | u16 | – | 69 |
| 138 | 8A | armyIcon | vari32 | – | 70 |
| 140 | 8C | unknown_8C | u8 | – | 71 |
| 141 | 8D | unknown_8D | flag (true) | – | 72 |
| 142 | 8E | mapFunction | u16 (map icon) | minimap | 73 |
| 143 | 8F | unknown_8F | flag (true) | – | 74 |
| 150-154 | 96-9A | members_actions_0 .. 4 | string each | **yes** (options) | 75-79 |
| 155 | 9B | unknown_9B | i8, i8, i8, i8 | – | 80 |
| 158 | 9E | aByte3076_set_1 | flag (true) | – | 81 |
| 159 | 9F | aByte3076_set_0 | flag (**false**) | – | 82 |
| 160 | A0 | quests | varu16 n; n x u16 quest id | – | 83 |
| 162 | A2 | dummy_1 | flag (true) | – | 84 |
| 163 | A3 | unknown_A3 | u8 | – | 85 |
| 164 | A4 | unknown_A4 | u16, u16 | – | 86 |
| 165 | A5 | unknown_A5 | u8 | – | 87 |
| 168 | A8 | unknown_A8 | u8 | – | 88 |
| 169 | A9 | unknown_A9 | flag (**false**) | – | 89 |
| 170-175 | AA-AF | action_cursors_0 .. 5 | u16 each | – | 90-95 |
| 178 | B2 | dummy_2 | flag (true) | – | 96 |
| 179 | B3 | unknown_B3 | 6 x vari16 | – | 97 |
| 180 | B4 | unknown_B4 | u8 | – | 98 |
| 181 | B5 | unknown_B5 | u16; u8 | – | 99 |
| 182 | B6 | unknown_B6 | flag (true) | – | 100 |
| 183 | B7 | unknown_B7 | u8 (RSMV: "might be wrong") | – | 101 |
| 184 | B8 | unknown_B8 | u8 | – | 102 |
| 185 | B9 | unknown_B9 | flag (true) | – | 103 |
| 186 | BA | unknown_BA | model morph set (`modelmorphs`, §4.6.3) | – | 104 |
| 187 | BB | morphs_1_v2 | as op 106 but varbit is **u24** | **yes** (§4.6) | 105-110 |
| 188 | BC | morphs_2_v2 | as op 118 but varbit is **u24** | **yes** (§4.6) | 111-117 |
| 189 | BD | unknown_BA_v2 | model morph set (as op 186) | – | 118 |
| 219 | DB | unknown_DB | u8 (RSMV: "might be wrong") | – | 119 |
| 249 | F9 | extra (params) | params (§1) | maybe | 120 |
| 253 | FD | unknown_FD | u8 (RSMV: "probably render priority") | – | 121 |

Build-conditional payloads at a glance [V npcs.jsonc:2,23,36,38,49,108,110,115; typedef.jsonc:41]:

- ops 1, 60: item is varu32 at >= 669, u16 before;
- ops 106, 118, 187, 188: option count is varu16 at >= 910, u8 before;
- ops 106, 187: trailing `unk5` u16 only at >= 525 (op 118/188 always have it);
- ops 186, 189 (`modelmorphs`): varbit is u24 at >= 950, u16 before.

Build 950 therefore uses: varu32 model ids, varu16 morph counts, the `unk5` trailer, and a u24 varbit inside model morph sets.

---

## 4. Fields that matter for rs3-web

### 4.1 Name

Op 2, a string. An NPC with no op 2 has no name; the client conventionally shows "null" [I]. RSMV's NPC dump uses `name ?? ""` [V parser/filetypes.ts:438].

### 4.2 Options (right-click actions)

- Ops 30..34 set option slots 0..4. Ops 150..154 set the same slots for members worlds [V npcs.jsonc:13-17,75-79; slot reuse: 865 NpcType.java, `op[code-150]`].
  On a members world the members string replaces the slot; on a free world the client ignores it [I; commented-out code in 865 NpcType.java].
- **Hidden options.** RSMV stores the string exactly as read. It has no special case for "Hidden" anywhere [V repo-wide search, no match].
  VirtueRS3 at 865 also stores it raw [865 NpcType.java, ops 30-34]. In the classic client, a slot whose string equals "Hidden" (case-insensitive)
  is set to null, and a null slot is not shown in the menu [I, outside knowledge]. Treat "Hidden", absent and empty as "no option" [I].
- Option slot 4 (0-based) is conventionally "Examine" handled by the client, not stored in config [I].
- Ops 170..175 give a cursor per slot (0..5, where 5 is examine) [V npcs.jsonc:90-95; I for the meaning of 5]. Op 137 is the attack cursor [V :69].
- Which slot is "Attack" is not encoded; the client reads the string [I].

### 4.3 Size

Op 12 (`boundSize`), u8 tiles per side; absent → 1 [V npcs.jsonc:7; default in parser/filetypes.ts:437].

### 4.4 Models, head models, scale

- Body: op 1, list of model ids. RSMV renders all of them together, with the same recolour/retexture applied to each [V 3d/scene/index.ts:92-101; 3d/scene/avatar.ts:337-344].
- Chathead: op 60, list of model ids, rendered the same way when the head view is requested [V 3d/scene/index.ts:92; avatar.ts:345-346].
- Scale: op 97 (`scaleXZ`) and op 98 (`scaleY`), u16. RSMV does not apply them [V no use outside the parser]. 128 = 1.0 by analogy with locs [I].
- Op 121 (`translations`): per-model offsets. VirtueRS3 reads them as `u8 n; n x { u8 modelIndex; i8 x; i8 y; i8 z }`, which matches RSMV's 4-byte items [865 NpcType.java, op 121; I].

### 4.5 Recolour and retexture

Op 40: varu16 n; n x (u16 from, u16 to), packed HSL colours. Op 41: varu16 n; n x (u16 from, u16 to), material ids [V npcs.jsonc:18-19].
RSMV applies them exactly as for locs (`locs.md` §5) [V 3d/scene/index.ts:98-99]. Op 42, the recolour palette, and ops 44/45 (index masks) are not used by RSMV [I].

### 4.6 Morphs (transforming NPCs)

#### 4.6.1 Wire format (build 950)

Op 106 / op 187 (`morphs_1`, `morphs_1_v2`) [V npcs.jsonc:33-38,105-110]:

```
varbit  : u16 (op 106) | u24 (op 187)
varp    : u16
count   : varu16                    # u8 before build 910
options : count x u16 npc id
default : u16 npc id
unk5    : u16                       # only at build >= 525
```

Op 118 / op 188 (`morphs_2`, `morphs_2_v2`) [V npcs.jsonc:45-51,111-117]: the same, with an extra **u16 `unk2` (npc id) after varp**, and `unk5` always present.

#### 4.6.2 Semantics

- 0xFFFF in varbit or varp means "none" [I; VirtueRS3 maps 65535 → -1, 865 NpcType.java ops 106/118]. Exactly one of varbit or varp is normally set [I].
- The client reads the varbit (or varp) value `v` and picks `options[v]` if `v` is in range, else the fallback id; a child of 0xFFFF / -1
  means "this NPC is invisible for this player" [I, outside knowledge].
- RSMV uses NPC morph fields nowhere in rendering. For NPCs it renders the parent's own models [V 3d/scene/index.ts:88-101, no morph lookup].
  (For locs it picks `options[0]` or the default, `locs.md` §4; nothing equivalent exists for NPCs.)
- For op 118/188, VirtueRS3 (865) treats the extra u16 after varp as the **default id** used when the value is out of range [865 NpcType.java, op 118].
  RSMV names it `unk2` [V npcs.jsonc:48]. See §6.1 for the count mismatch between the two readings.
- **rs3-web** picks the child from the player's own variables, as for locs ([locs.md](locs.md) §4). Tools without a player choose `options[0]` if non-empty and not 0xFFFF, else `default`; if the result is 0xFFFF, the NPC is hidden.
  A morph child's config replaces the parent wholesale in the client (name, options, models), unlike RSMV's shallow merge for locs [I].

#### 4.6.3 Model morph sets (ops 186, 189)

Same `modelmorphs` structure as loc ops 205/209 (`locs.md` §2.2): u16; varbit (u24 at >= 950, else u16); u16 varp; u8 flags; then optional
model/head-model/retexture/recolour/retint blocks selected by flag bits 0x01/0x02/0x04/0x08/0x10; then u16 default [V typedef.jsonc:39-91].
They swap individual models or colours by variable state without changing NPC id [I]. RSMV decodes and ignores them.

### 4.7 Visibility and flags

| Op | Field | Effect | Tag |
|---|---|---|---|
| 93 | drawMapDot | sets `false`: no yellow dot on the minimap | [V npcs.jsonc:24]; meaning [I] |
| 107 | unknown_6B | sets `false`. VirtueRS3 names the field `visible`; in older clients it is "not interactable" (no menu, no click) | [V :39]; [865 NpcType.java op 107]; [I] |
| 109 | slowWalk | sets `false`. Older clients: "does not rotate when turning" / slow-walk; unsure | [V :40]; [I] |
| 111 | animateIdle | sets `false` | [V :41]; [I] |
| 158/159 | aByte3076 | set 1 / 0 | [V :81-82] |
| 169 | unknown_A9 | sets `false` | [V :89] |
| 182 | unknown_B6 | sets `true`. VirtueRS3 names it `hidePlayer` | [V :100]; [865 NpcType.java op 182] |

None of these are used by RSMV's renderer [V no use outside the parser]. An NPC with all options hidden and op 107 is treated as scenery-like [I].

### 4.8 Movement

- Op 119 (`movementCapabilities`, i8). VirtueRS3 calls it `moveFlags`; its server spawns cache-stored NPCs only when `moveFlags & 1` [865 NpcType.java op 119; VirtueRS3 `src/main/java/org/virtue/game/map/square/load/NpcSpawnLoader.java:31`],
  and checks `moveFlags & 2` for movement [VirtueRS3 `src/main/java/org/virtue/game/entity/npc/NPC.java:142`]. Exact bit meanings are [I].
  Bit 2 is walking about by itself: goblins and rats (3) do, the bridge guards (1) and the patrolling guards (0) do not in any capture; without the op it counts as set, as some of those walked [capture].
  Bit 4 is life in the water: around Lumbridge only ducks (7) and fishing spots (5) have it, and ducks went only to water tiles and, for 20 of 218 tiles, the blocked bank beside them [capture]; ours keep to the water, also under bridges.
  Implings, will o' the wisps, fireflies and butterflies have 3 like everyone else, but go over blocked tiles as well as open ones [capture, of five ids]; by their names all of these kinds do, also moths and the butterflies that hunters catch [I]: `FLYERS` in `packages/rs3-server/src/gameData.ts`.
- Op 128 (`movementType`, i8) is the move speed in VirtueRS3 (`MoveSpeed`) [865 NpcType.java op 128]. With 0 the NPC crawls: one step every 2 ticks [capture].
- Measured in the captures (`packages/rs3-server/src/npcs.ts`): a wandering NPC picks a new goal with a chance of 1 in 8 per tick, also while it walks. It steps
  diagonally first and then along one axis, slides past what is in the way, and gives up where no step gets it nearer.
- Op 125 (`respawnDirection`, i8): a compass index in VirtueRS3 (`CompassPoint`) [865 NpcType.java op 125]. It counts clockwise from north: 0 north, 1 north-east, 2 east ... 7 north-west [compared with the recordings' `spawnangle`]. Walk range is **not** in the config [I]; servers store it themselves.

### 4.9 Idle and walk animation (bas / animgroup)

- Op 127 (`animation_group`, u16) is the id of a "bas" (base animation set) config [V npcs.jsonc:58, type `bas`].
- The bas lives in config index 2, page 32 (`animgroups`) [V constants.ts:3,133; jsonindexer maps `bas` → `animgroupconfigs`, scripts/jsonindexer.ts:29].
- Its op 1 (`baseAnims`) is `{ idle: animid, walk: animid }`; ops 2-9, 0x26-0x2d etc. give run, turn, strafe and other sequences [V opcodes/animgroupconfigs.jsonc:2-21].
  `animid` is varu32 at build >= 670 [V typedef.jsonc:125]. The ids are sequence (`seq`) ids.
- RSMV loads the bas when it renders an NPC body (not the head) and exposes its animations [V 3d/scene/index.ts:93-96; avatar.ts:344].

### 4.10 Combat level

Op 95 (`combat`), u16 [V npcs.jsonc:25]. Absent → no level shown [I]. Combat stats beyond the level are in params (op 249); VirtueRS3 reads
e.g. param 2865 (defence), 641 (melee damage) [865 NpcType.java `getDefence`/`getDamage`]. Param keys may change between builds [I].

---

## 5. Worked example (synthetic)

Bytes: `02 48 61 6E 73 00  0C 01  01 02 00 64 80 01 86 A0  1E 54 61 6C 6B 2D 74 6F 00  5F 00 00  7F 05 39  00`

| Bytes | Decode |
|---|---|
| `02 48 61 6E 73 00` | op 2, name = "Hans" |
| `0C 01` | op 12, size 1 |
| `01 02` | op 1, varu16 count = 2 |
| `00 64` | varu32 model = 100 (2 bytes) |
| `80 01 86 A0` | varu32 model = `(0x0001 << 16) | 0x86A0` = 100000 (4 bytes) |
| `1E 54 ... 00` | op 30, option 0 = "Talk-to" |
| `5F 00 00` | op 95, combat 0 |
| `7F 05 39` | op 127, bas 1337 |
| `00` | end |

---

## 6. Gaps, discrepancies, unknowns

1. **Morph list length (ops 106/118).** RSMV at build 950 reads `count` options, then a `default`, then `unk5` (and op 118 also reads `unk2` before the list) [V npcs.jsonc:33-51].
   VirtueRS3's 865 decoder reads `u8 count` then **count + 1** u16 ids, with no `unk5`; for op 118 the leading extra u16 is its default [865 NpcType.java ops 106/118].
   RSMV's reading therefore consumes one more u16 than VirtueRS3's at the same op. Either the format changed between 865 and 950 (the count changed from u8 to varu16 at 910 per RSMV, so a layout change near then is plausible), or the names are shifted.
   For build 950 follow RSMV, since it parses the whole cache without leftover bytes (assumed [I]). The roles of `default` vs `unk5` should be confirmed against the 950 cache (e.g. find NPCs whose last u16 is 0xFFFF).
2. **Op 102 (head icons).** RSMV reads a single u16 [V npcs.jsonc:31]. VirtueRS3 (865) reads a u8 bitmask followed by a variable list of (smart sprite, small-smart sub-sprite) pairs [865 NpcType.java op 102].
   If an NPC with op 102 fails to decode at 950, suspect this opcode first [I].
3. **Count types.** RSMV reads op 1/40/41/42/60/160 counts as varu16; VirtueRS3 reads u8. Identical for counts < 128 [I].
4. **Ops marked "might be wrong"** by RSMV (8, 11, 183, 219) are single-byte guesses [V npcs.jsonc:5-6,101,119].
5. **Flag meanings** (§4.7) are names, not verified behaviour. Op 107's "not interactable / invisible" and op 182's "hide player" come from VirtueRS3 naming and older clients.
6. **Hidden options** handling is client knowledge, not visible in either reference (§4.2).
7. **NPC ids are build-specific.** Ids from other revisions (e.g. VirtueRS3's 865 spawn lists) must be re-matched by name/models against this build's index 18 [I].
8. **Cache-stored NPC spawns.** VirtueRS3 (865) reads NPC spawns from map-square **file 2** of index 5: repeated `{ u16 pos = level<<14 | localX<<7 | localY; u16 npcId }`, at most 511,
   spawned only when the NPC's `moveFlags & 1` [VirtueRS3 `.../map/square/load/NpcSpawnLoader.java:23-35`, `MapsFile` id 2 = NPC_SPAWNS, `MapLoader.java:95-97`].
   RSMV does not name file 2 [V constants.ts:114-120]. Build 952 still has it on 33 map squares, 1,405 NPCs [C], and it is what the live game shows: 27 of 31 of square 50,52 stood there in a recording of 2026-12-13.
   Creatures are missing from it, and the level is that of the map file: on a bridge column (tile flag 2 on level 1) the NPC stands one plane lower, which is all of Canifis and Daemonheim [C: their bankers would hang over the bank otherwise].
