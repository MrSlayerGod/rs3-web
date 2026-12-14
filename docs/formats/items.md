# RS3 (NXT, build 950) item config ("obj types"): file format

Clean-room specification. It was written by reading RSMV (`upstream/rsmv`, commit a92b892), but it contains no RSMV code.
Paths are relative to `upstream/rsmv/src/` unless prefixed otherwise. Tags follow `locs.md` / `npcs.md`:

- **[V file:line]**: verified; RSMV's code or opcode data does this at that location.
- **[C]**: checked against our pinned build-950 cache (openrs2 2691, build 950.1) with a throw-away decoder that implements §3
  exactly; numbers are from that run (§7).
- **[I]**: inferred. Reasoning, outside knowledge, or a consequence of the code, not something one line states.
- **[U]**: unknown.

A second, independent reading is VirtueRS3's item decoder for build 865 (`upstream/VirtueRS3`, MIT licensed,
`config/src/main/java/org/virtue/config/objtype/ObjType.java`, cited as **[865 ObjType.java:line]**). It is older than 950 and is used
to cross-check meanings and the template mechanism. Where the cache, RSMV and VirtueRS3 disagree, the cache wins; see §8.

---

## 1. Primitive types

Big-endian, identical to `npcs.md` §1 [V parser/opcode_reader.ts:1587-1780; opcodes/typedef.jsonc]. Used here:

| Name | Encoding |
|---|---|
| u8 / i8 | 1 byte; i8 two's complement |
| u16 / i16 | 2 bytes |
| u24 | 3 bytes, unsigned (RSMV `unsigned tribyte`) |
| i32 | 4 bytes, signed |
| varu16 | `b0 < 0x80` → `b0` (1 byte); else `((b0 & 0x7F) << 8) | b1` (2 bytes) |
| varu32 | `w0 = u16`; `w0 & 0x8000 == 0` → `w0` (2 bytes); else `((w0 & 0x7FFF) << 16) | u16` (4 bytes) |
| modelref | RSMV `item_modelid`: **varu32** at build >= 670, u16 before [V typedef.jsonc:124]. Model ids 32768..65535 therefore use the 4-byte form (e.g. `80 00 DE 15` = 56853) [C] |
| string | Latin-1 bytes up to and including a 0x00 terminator [V opcode_reader.ts:1097-1121] |
| flag | no payload; presence sets the field [V typedef.jsonc:108-109] |

---

## 2. Location and container

- Item `id` lives in **index 19**, group `id >> 8`, file `id & 255` (256 files per group) [V cache/index.ts:213; constants.ts:12].
  Before build 488 items were config index 2 (page `items_old`) [V cache/index.ts:225,237-242]; irrelevant at 950.
- At 950 the index has 249 groups and 63,414 files; ids run 0..63740 with gaps (missing files are simply absent) [C].
- A record is a sequence of `[u8 opcode][payload]` ended by opcode 0x00 [V opcode_reader.ts:117-133; parser from `opcodes/items.jsonc`,
  parser/jsondecoders.ts:147]. Unknown opcodes are a hard error in RSMV [V opcode_reader.ts:131] and in VirtueRS3 [865 ObjType.java:362].
  rs3-web must do the same, and must also reject leftover bytes after the 0x00.
- **Opcodes are not sorted and may repeat.** 1,997 records contain a repeated opcode (most often 36, 15, 181, 94, 13); in 736 repeats the later
  value differs from the earlier one (ops 181, 36, 8, 94, 4, 113, 13, 23, 25, ...) [C]. Both references simply overwrite, so **the last occurrence wins**
  [V opcode_reader.ts:133; 865 ObjType.java:135-137].
- No defaults are stored; absent fields stay absent [V opcode_reader.ts:133].

---

## 3. Opcode table (build 950)

"jsonc" is the line in `opcodes/items.jsonc`. "865" is the line in VirtueRS3 `ObjType.java`. "950 use" is how many of the 63,414 records
contain the opcode [C]; **0 = absent at 950** (the payload for those comes from RSMV and is not cache-checked). "**" marks fields rs3-web needs.

| Op | Hex | Field (RSMV / VirtueRS3) | Payload at build 950 | 950 use | jsonc | 865 |
|---|---|---|---|---|---|---|
| 1 | 01 | baseModel / `model` | modelref | **0** (see op 9) | 3 | 141 |
| 2 | 02 | ** name / `name` | string | 46018 | 4 | 143 |
| 3 | 03 | buff_effect / `desc` | string (examine-like text, e.g. Onion "A strong smelling onion.") | 130 | 5 | 145 |
| 4 | 04 | model_zoom / `zoom2d` | u16 | 45009 | 6 | 147 |
| 5 | 05 | rotation_0 / `xan2d` | u16 | 43862 | 7 | 149 |
| 6 | 06 | rotation_1 / `yan2d` | u16 | 37066 | 8 | 151 |
| 7 | 07 | modelTranslate_0 / `xof2d` | i16 | 29368 | 9 | 153 |
| 8 | 08 | modelTranslate_1 / `yof2d` | i16 | 36302 | 10 | 158 |
| 9 | 09 | ** baseModelList / *(865: flag)* | u8 n; n x modelref. **The inventory/ground model(s) at 950**, n = 1..4 | 49750 | 11 | 163 |
| 10 | 0A | unknown_0A / *(865: i16 "custom")* | u16 | 0 | 12 | 165 |
| 11 | 0B | ** stackable_1 / `stackable = 1` | flag | 5799 | 13 | 167 |
| 12 | 0C | value / `cost` | i32 | **0** (see op 181) | 14 | 169 |
| 13 | 0D | ** equipSlotId / `wearpos` | u8 slot | 20245 | 15 | 171 |
| 14 | 0E | ** equipId / `wearpos2` | u8 slot (second slot taken/hidden) | 6709 | 16 | 173 |
| 15 | 0F | unknown_0F / – | flag. Never together with op 65 [C]; probably "not GE-tradeable" [I] | 34154 | 17 | – |
| 16 | 10 | ** members / `members` | flag | 26688 | 18 | 175 |
| 18 | 12 | multiStackSize / `multistacksize` | u16 | 0 | 19 | 177 |
| 23 | 17 | ** maleModels_0 / `manwear` | modelref (at >= 502 no extra byte; before 502 a trailing u8) | 20095 | 20 | 179 |
| 24 | 18 | ** maleModels_1 / `manwear2` | modelref | 2434 | 21 | 181 |
| 25 | 19 | ** femaleModels_0 / `womanwear` | modelref (same build rule as op 23) | 20076 | 22 | 183 |
| 26 | 1A | ** femaleModels_1 / `womanwear2` | modelref | 2387 | 23 | 185 |
| 27 | 1B | ** unknown_1B / `wearpos3` | u8 slot (third slot taken/hidden) | 1259 | 24 | 187 |
| 30-34 | 1E-22 | ground_actions_0..4 / `op[0..4]` | string each (op 31 unused) | 49 / 0 / 134 / 54 / 28 | 25-29 | 189 |
| 35-39 | 23-27 | widget_actions_0..4 / `iop[0..4]` | string each (inventory options) | 11299 / 16474 / 7940 / 2649 / 16843 | 30-34 | 191 |
| 40 | 28 | ** color_replacements / `recol_s/d` | varu16 n; n x (u16 from, u16 to), packed HSL | 16978 | 35 | 193 |
| 41 | 29 | ** material_replacements / `retex_s/d` | varu16 n; n x (u16 from, u16 to), material ids | 3209 | 36 | 201 |
| 42 | 2A | recolourPalette / `recol_d_palette` | **disputed**, §8.2 | 0 | 37 | 209 |
| 43 | 2B | nameColor / `tooltipColour` | i32 | 0 | 38 | 215 |
| 44 | 2C | ** recolorDstIndices / `recol_d_indicies` | u16 bit mask (§4.6) | 624 | 39 | 218 |
| 45 | 2D | ** retextureDstIndices / `retex_d_indicies` | u16 bit mask (§4.6) | 48 | 40 | 234 |
| 65 | 41 | tradeable / `stockmarket` | flag (Grand Exchange tradeable [I]) | 7233 | 41 | 250 |
| 69 | 45 | buy_limit / – | i32 (GE buy limit; only on op-65 items [C]) | 4726 | 42 | – |
| 78 | 4E | ** maleModels_2 / `manwear3` | modelref | 294 | 43 | 252 |
| 79 | 4F | ** femaleModels_2 / `womanwear3` | modelref | 276 | 44 | 254 |
| 90 | 5A | ** maleHeads_0 / `manhead` | modelref | 2970 | 45 | 256 |
| 91 | 5B | ** femaleHeads_0 / `womanhead` | modelref | 2965 | 46 | 258 |
| 92 | 5C | ** maleHeads_1 / `manhead2` | modelref | 1327 | 47 | 260 |
| 93 | 5D | ** femaleHeads_1 / `womanhead2` | modelref | 1309 | 48 | 262 |
| 94 | 5E | category / `category` | u16 | 32123 | 49 | 264 |
| 95 | 5F | rotation_2 / `zan2d` | u16 | 6484 | 50 | 266 |
| 96 | 60 | dummyItem / `dummyitem` | u8 (0, 1 or 2; every template item has 2 [C]) | 7000 | 51 | 268 |
| 97 | 61 | noteData_old / `certlink` | u16 item | 0 (→ op 201) | 52 | 270 |
| 98 | 62 | noteTemplate_old / `certtemplate` | u16 item | 0 (→ op 202) | 53 | 272 |
| 100-109 | 64-6D | stack_info_old_0..9 / `countobj/countco` | u16 item; u16 count | 0 (→ 190-199) | 54-63 | 274 |
| 110-112 | 6E-70 | scale_0..2 / `resizex/y/z` | u16 each | 111 / 110 / 111 | 64-66 | 281 |
| 113 | 71 | ambiance / `ambient` | i8 | 7206 | 67 | 287 |
| 114 | 72 | contrast / `contrast` | i8 | 2244 | 68 | 289 |
| 115 | 73 | team / `team` | u8 (e.g. Saradomin cloak 1, Zamorak cloak 2) | 68 | 69 | 291 |
| 121 | 79 | loanId_old / `lentlink` | u16 item | 0 (→ op 203) | 70 | 293 |
| 122 | 7A | loanTemplate_old / `lenttemplate` | u16 item | 0 (→ op 204) | 71 | 295 |
| 125 | 7D | ** male_translate / `manwear{x,y,z}off` | 3 x i8 (§4.5) | 151 | 72 | 297 |
| 126 | 7E | ** female_translate / `womanwear{x,y,z}off` | 3 x i8 (§4.5) | 342 | 73 | 301 |
| 127-130 | 7F-82 | unknown_7F..82 / skipped | u8; u16 | 0 | 74-77 | 305 |
| 132 | 84 | quests / `quests` | **u8 n; n x u16** (RSMV is wrong here, §8.1) | 1862 | 78 | 308 |
| 134 | 86 | pickSizeShift / `picksizeshift` | u8 | 1 | 79 | 314 |
| 139 | 8B | bindLink_old / `boughtlink` | u16 item | 0 (→ op 205) | 80 | 316 |
| 140 | 8C | bindTemplate_old / `boughttemplate` | u16 item | 0 (→ op 206) | 81 | 318 |
| 142-146 | 8E-92 | ground_actions_cursor_0..4 / `cursorOps` | u16 each (143 unused) | 22 / 0 / 49723 / 42 / 1 | 82-86 | 320 |
| 150-154 | 96-9A | widget_actions_cursor_0..4 / `cursorIOps` | u16 each | 6292 / 14340 / 366 / 200 / 8 | 87-91 | 326 |
| 156 | 9C | dummy / ignored | flag | 0 | 92 | 332 |
| 157 | 9D | randomizeGroundPos / `aBool8154` | flag | 1 | 93 | 333 |
| 161 | A1 | combine_info_old / `shardlink` | u16 item | 0 (→ op 207) | 94 | 335 |
| 162 | A2 | combine_template_old / `shardtemplate` | u16 item | 0 (→ op 208) | 95 | 337 |
| 163 | A3 | combine_num_required / `shardcount` | u16 | 180 | 96 | 339 |
| 164 | A4 | combine_shard_name / `shardname` | string | 180 | 97 | 341 |
| 165 | A5 | ** neverStackable / `stackable = 2` | flag | 6186 | 98 | 343 |
| 167 | A7 | unknown_A7 / – | flag (only "Bond") | 1 | 99 | – |
| 168 | A8 | unknown_A8 / – | flag ("Bond (untradeable)", "25gp") | 2 | 100 | – |
| 178 | B2 | unknown_B2 / – | flag | 37765 | 101 | – |
| 181 | B5 | big_value / – | i32 hi; i32 lo (§4.8) | 31101 | 102 | – |
| 182 | B6 | noteDataIcon / – | u24 | 58 | 103 | – |
| 190-199 | BE-C7 | stack_info_0..9 / – | u24 item; u16 count (199 unused) | 646..11 | 104-113 | – |
| 201 | C9 | ** noteData / *(865 op 97)* | u24 item: the **cert link** | 19742 | 114 | – |
| 202 | CA | ** noteTemplate / *(865 op 98)* | u24 item: the **cert template** | 9871 | 115 | – |
| 203 | CB | loanId / *(865 op 121)* | u24 item: lent link | 1610 | 116 | – |
| 204 | CC | loanTemplate / *(865 op 122)* | u24 item: lent template | 805 | 117 | – |
| 205 | CD | bindLink / *(865 op 139)* | u24 item: "bind"/"bought" link | 5796 | 118 | – |
| 206 | CE | bindTemplate / *(865 op 140)* | u24 item: "bind"/"bought" template | 2898 | 119 | – |
| 207 | CF | combine_info / *(865 op 161)* | u24 item: shard link | 180 | 120 | – |
| 208 | D0 | combine_template / *(865 op 162)* | u24 item: shard template | 90 | 121 | – |
| 249 | F9 | extra (params) / `params` | u8 n; n x { u8 kind; u24 key; kind 0 → i32, kind 1 → string } | 44403 | 122 | 345 |

Any other opcode is an error. Opcodes **used at 950** [C]: 2-9, 11, 13-16, 23-27, 30, 32-41, 44, 45, 65, 69, 78, 79, 90-96, 110-115, 125, 126,
132, 134, 142, 144-146, 150-154, 157, 163-165, 167, 168, 178, 181, 182, 190-198, 201-208, 249. A strict decoder may reject the
remaining table rows too; implementing them from the table is harmless.

Build-dependent payloads [V items.jsonc:20,22; typedef.jsonc:124]: modelref is varu32 from 670 (u16 before); ops 23/25 have an extra u8
before build 502. The u16 template ops (97/98/121/122/139/140/161/162) and old stack ops (100-109) were replaced by u24 forms
(201-208, 190-199) at some build between 865 and 950 [I; absent at 950 C]. **VirtueRS3's ops 9 and 10** (`tradeable` flag, i16 `weight`,
marked "custom data" [865 ObjType.java:163-166]) do not match the real 950 cache, where op 9 is the model list [C].

**Params (op 249).** Kind 0 → i32, kind 1 → string [V typedef.jsonc:115-120; 865 ObjType.java:345-360]. Only kinds 0 and 1 occur at 950
(360,916 int and 18,558 string values over 948 distinct keys) [C]; reject other kinds. The count is a u8 in both references.
Param 686 (6,249 items) is the worn-animation struct (`appearance.md` §2.4) [V 3d/scene/avatar.ts:194].

---

## 4. Fields that matter for rs3-web

### 4.1 Name

Op 2. 46,018 records have one [C]. The 9,871 noted, 805 lent, 2,898 op-206 and 90 shard records carry **no** name; it comes from the
linked item (§5). 3,732 base records are unnamed; these are exactly the `dummyItem = 2` records (the template items themselves) [C; I].

### 4.2 Wear slot and hidden slots (13, 14, 27)

- Op 13 = the slot the item is worn in; slot numbering is `appearance.md` §4.3 (0 helm, 1 cape, 2 neck, 3 weapon, 4 body, 5 offhand,
  6 arms, 7 legs, 8 hair, 9 gloves, 10 boots, 11 beard, 12 ring, 13 ammo, 14 aura, 15 pocket, 17/18 [U]).
- Ops 14 and 27 name additional slots the item occupies or covers. Observed pairs at 950 [C]:

  | op 13 → op 14 | count | reading [I] | op 13 → op 27 | count |
  |---|---|---|---|---|
  | 0 → 8 | 2058 | helm hides hair | 0 → 11 | 1189 (helm hides beard) |
  | 4 → 6 | 2278 | body hides arms | 0 → 8 | 69 |
  | 3 → 5 | 2246 | two-handed weapon blocks offhand | 4 → 9 | 1 |
  | 0 → 11 | 122 | helm hides beard | | |
  | 5 → 3 | 4 | offhand blocks weapon | | |

  For rendering, a slot named by op 14 or 27 of any worn item draws neither an item nor the default kit [I].
- Distribution of op 13 [C]: 0:2854, 1:937, 2:547, 3:5123, 4:2288, 5:2362, 7:2195, 9:1243, 10:1364, 12:227, 13:385, 14:185, 17:285, 18:120.
  No item uses 6, 8, 11 or 15 as its main slot.
- 986 records with op 13 have no worn model at all (rings, ammo, auras...) [C]. 1,051 records have op 23 but no op 13 (cosmetic/dummy copies) [C].

### 4.3 Worn models (23/24/78, 25/26/79) and heads (90-93)

- Male body models: ops 23, 24, 78 (slots 0, 1, 2). Female: ops 25, 26, 79. Each is one modelref; an absent op means no model in that position.
  Male and female ids are often identical (11,131 of 20,095 op-23 items) [C].
- Chathead models: male 90, 92; female 91, 93.
- RSMV builds the lists `[m0, f0, m1, f1, m2, f2]` and `[mh0, fh0, mh1, fh1]` and picks even (male) or odd (female) entries [V 3d/scene/avatar.ts:195-207].
- At build >= 502 ops 23/25 have no trailing type byte [V items.jsonc:20,22]; checked: all 950 records decode to zero leftover with no byte [C].

### 4.4 Recolour / retexture (40, 41)

Op 40: varu16 n; n x (u16 from-colour, u16 to-colour), packed HSL. Op 41: same layout with material ids [V items.jsonc:35-36].
VirtueRS3 reads the count as u8 [865 ObjType.java:194,202]; at 950 the largest n is 16 (op 40) and 7 (op 41), so both readings consume
the same bytes [C]. They apply to the inventory model **and** the worn models (RSMV applies them to the inventory model [V 3d/scene/index.ts:174-176];
for worn models, appearance.md §5.1) [I for worn].

### 4.5 Worn offsets (125, 126)

Three bytes x, y, z for male (125) and female (126). RSMV reads them as **unsigned** bytes and never uses them [V items.jsonc:72-73].
VirtueRS3 reads them **signed** and multiplies by 4 (`<< 2`) [865 ObjType.java:297-304]. Real values such as `F0 03 03` (Logs) and
`03 F1 00` (Stone bowl, female) are small offsets when read signed (-16, 3, 3), so use **i8 x 4** in model units [C for values; I for meaning].
437 records carry them, 420 of which are wearable [C].

### 4.6 Recolour index masks (44, 45) and palette (42)

Op 44 / 45: one u16 bit mask each. VirtueRS3 expands it: for bit `b` in `0..bitlength-1`, the entry is the running count of set bits
below `b` if bit `b` is set, else -1 [865 ObjType.java:218-249]. At 950 the popcount of the op-44 mask **always equals** the number of
op-40 pairs (624/624), and op 45's popcount equals the op-41 count (48/48) [C]. So bit `b` set = "customisable colour slot b maps to
the k-th recolour pair" (player-customised items, e.g. Mime top `0x0011`) [I]. rs3-web can ignore the masks for static rendering.
Op 42 is unused at 950 and its layout is disputed (§8.2).

### 4.7 Stackable, members, inventory model

- Stackable: op 11 (always stacks) → `stackable = 1`; op 165 → `stackable = 2` "never stacks" [865 ObjType.java:167-168,343-344]. Never both [C].
  Noted items are stackable through the template (§5).
- Members: op 16 flag (26,688 records) [C].
- Inventory/ground model: **op 9** (u8 count, modelrefs; 49,620 records have one model, 102 two, 24 three, 4 four) [C]. Op 1 is never
  used at 950 [C]. RSMV renders `op1` plus every `op9` model with the item's recolour/retexture [V 3d/scene/index.ts:177-183].
  Inventory icon camera: zoom op 4, angles ops 5/6/95, offsets ops 7/8 (i16), scale ops 110-112, lighting ops 113/114 [I for camera use].

### 4.8 Value

Op 12 (i32) is unused at 950. Op 181 holds two i32 [V items.jsonc:102, comment: maybe int64]; the first is 0 in every record [C],
so value = second i32 [I] (Bronze dagger 168, Wizard hat 2). Op 178, a flag, co-occurs with 181 in 22,951 records but each appears alone too [C]; meaning [U].

---

## 5. Template items (noted, lent, "bound", shards)

### 5.1 Wire form

A derived item is a record that contains a **link** op and a **template** op and nothing else (shards add ops 163/164) [C]:

| Kind | Link op → real item | Template op → shared template | Template id at 950 | Records [C] |
|---|---|---|---|---|
| noted (cert) | 201 | 202 | 799 (note paper) | 9871 |
| lent | 203 | 204 | 13009 | 805 |
| "bind" (RSMV) / "bought" (VirtueRS3) | 205 | 206 | 20930 | 2898 |
| shard / combine | 207 | 208 | 30052 | 90 |

The real item carries the **same link op pointing back** (e.g. Bronze dagger 1205 has `201 = 1206`, `203 = 45405`; 1206 is
`201 = 1205, 202 = 799`). Back-links are consistent for all 13,664 derived records [C]. A record is derived iff it has the template op;
a link op alone just means "my noted/lent twin is X". Template items have no template op themselves, so resolution is one level [C].

### 5.2 Inheritance (resolve after all records are decoded)

From VirtueRS3's post-decode step [865 ObjType.java:367-378, 396-462]; the precedence is cert, lent, bought, shard:

- **Always from the template:** inventory model (865 `model`; at 950 op 9's list), zoom/angles/offsets (ops 4-8, 95).
- **Recolour / retexture / palette:** from the **template** for notes, from the **link** for lent/bought/shard.
- **Always from the link:** name, members.
- **Noted:** cost from link; stackable = 1; examine text fixed. **No wear fields are copied**: a noted item has no wearpos, no worn
  models, no heads, no options from the link (inventory options come from the template). So **noted items have no worn models** [865; C that the
  note record carries none and template 799 has no op 13/23/25].
- **Lent and bought:** copy from the link: examine, stackable, wearpos 13/14/27, all six worn models, both worn offsets, all four heads,
  category, team, ground options, params, inventory options 0-3; option 4 becomes "Discard"; cost 0. So **a lent item is wearable exactly like
  its link** (all 805 lent links are wearable [C]); 1,271 of the 2,898 op-206 links are wearable [C].
- **Shard:** name = link's op 164, stackable = 1, cost = link cost / op 163 count, category and cursors from the template, inventory options
  "Combine" and "Drop".

RSMV implements only the model part, and only for notes: when an item has no op 1 but has op 202, it renders the template's model with
the template's recolour/retexture [V 3d/scene/index.ts:171-176]. (At 950 every item lacks op 1, so this still works for notes but
also triggers for nothing else, since only notes have op 202.)

For rs3-web worn rendering: equip a derived item by resolving to the link for lent/bought; never equip a noted item.

---

## 6. Worked example (real record: Bronze full helm, id 1155)

Start of the record (hex), then the decode [C]:

```
5E 00 02  0D 00  0E 08  17 80 00 DE 15  19 80 00 E0 76  5A 80 00 DD 93  5B 80 00 DD 8C
08 FF FD  04 02 71  06 00 4A  05 00 6C  24 57 65 61 72 00  B5 00 00 00 00 00 00 00 A8
5C 80 02 27 21  5D 80 02 27 1B  18 80 02 27 20  1A 80 02 27 1A  B2  09 01 80 00 E3 0C  41
02 "Bronze full helm" 00  C9 00 04 84  CB 00 B1 6E  F9 17 ...(23 params)...  90 00 2D  97 00 33  00
```

| Bytes | Decode |
|---|---|
| `5E 00 02` | op 94 category 2 |
| `0D 00` / `0E 08` | wearpos 0 (helm); hides slot 8 (hair) |
| `17 80 00 DE 15` | op 23 male model 0 = 56853 (4-byte varu32 because >= 32768) |
| `19 80 00 E0 76` | op 25 female model 0 = 57462 |
| `5A ..DD 93` / `5B ..DD 8C` | male head 56723, female head 56716 |
| `08 FF FD` | op 8 yof2d = -3 |
| `24 "Wear"` | op 36, inventory option 1 = "Wear" |
| `B5 00000000 000000A8` | op 181 value (0, 168) |
| `5C / 5D / 18 / 1A` | male head 2 = 141089, female head 2 = 141083, male model 1 = 141088, female model 1 = 141082 |
| `B2` | op 178 flag |
| `09 01 80 00 E3 0C` | op 9: 1 inventory model, 58124 |
| `41` | op 65 tradeable |
| `C9 00 04 84` / `CB 00 B1 6E` | noted twin 1156, lent twin 45422 |
| `90 00 2D` / `97 00 33` | ground cursor op 144 = 45, inventory cursor op 151 = 51 |
| `00` | end, zero bytes left |

---

## 7. Cache verification and evidence (build 950.1)

Decoder: every file of every group of index 19, read with §3 (op 132 as u8 count + u16 list), requiring the 0x00 terminator to be the last byte.

| Metric | Value |
|---|---|
| Groups / records | 249 / 63,414 (max id 63740) |
| Decode failures (unknown op, overrun or leftover) | **0** |
| Records with a name (op 2) | 46,018 |
| Records with a wear slot (op 13) | 20,245 (plus 805 lent items that inherit one) |
| Derived records (noted / lent / bind / shard) | 9,871 / 805 / 2,898 / 90 |

With RSMV's op-132 layout instead, 1,862 records fail [C] (§8.1).

Evidence (first, real item with each name; other same-named records exist, e.g. Bronze dagger 33533 and Leather boots 6893/20902 are
non-wearable or cosmetic copies) [C]:

| Item | id | op 13 | ops 14 / 27 | male 23 / 24 / 78 | female 25 / 26 / 79 | heads m (90/92), f (91/93) | inv model (op 9) | noted id |
|---|---|---|---|---|---|---|---|---|
| Bronze dagger | 1205 | 3 | – / – | 73526 | 73526 | – | 79187 | 1206 |
| Bronze sword | 1277 | 3 | – / – | 74312 | 74312 | – | 79197 | 1278 |
| Bronze chainbody | 1103 | 4 | 6 / – | 147127 (950: 56896) | 147126 (950: 57964) | – | 58298 | 1104 |
| Bronze full helm | 1155 | 0 | 8 / – | 147137 (950: 56853, 141088) | 147130 (950: 57462, 141082) | m 56723, 141089; f 56716, 141083 | 58124 | 1156 |
| Wizard hat | 579 | 0 | – / – | 56739 | 57402 | m 56722; f 56712 | 58041 | 580 |
| Leather boots | 1061 | 10 | – / – | 6227 | 6219 | – | 6235 | 1062 |

Noted Bronze dagger (1206) is the whole record `C9 00 04 B5 CA 00 03 1F 00`: link 1205, template 799 [C].

---

## 8. Gaps, discrepancies, unknowns

1. **Op 132 (quests).** RSMV reads varu16 n; n x (u8, u16) [V items.jsonc:78]; that layout leaves records unterminated at 950 (1,862 failures).
   VirtueRS3's u8 n; n x u16 [865 ObjType.java:308-313] decodes all of them [C]. Every op-132 list at 950 has n = 1, so u8 vs varu16 for the count is untested.
2. **Op 42 (recolour palette).** RSMV: varu16 n; n x (u8, i8) [V items.jsonc:37]. VirtueRS3: u8 n; n x i8 [865 ObjType.java:209-214].
   Unused at 950; a decoder should reject it rather than guess [U].
3. **Ops 9/10.** VirtueRS3's 865 meanings are server-custom and wrong for the real cache; RSMV's op 9 is right [C].
4. **Op 181 / 178 / 15 / 167 / 168 / 182 / 190-199 meanings** are RSMV names or guesses; payload sizes are cache-checked, meanings [U]/[I].
   Op 182 points to a u24 id that is not an item id at 950 (e.g. 61878 for furniture plans) [C; U what it indexes].
5. **Template inheritance** is from VirtueRS3 at build 865 and RSMV's note-model special case; the 950 client may copy more or fewer
   fields [I]. The "bind" (205/206) kind is called "bought" in VirtueRS3; its in-game meaning at 950 is [U].
6. **Worn offsets** sign and x4 scale come from VirtueRS3 only [I]; RSMV ignores them.
7. **Slots 17 and 18** appear as op-13 values (285 and 120 records) but are outside the 0..15 appearance slots [U].
8. **Repeated opcodes** are resolved last-wins like both references; whether the game client does the same is [I].

## 8. Equipment stats (item params) — build 952.1

Implemented in `packages/rs3-formats/src/itemStats.ts`. Params are op 249 entries on the item config. Sources:
**[Vi]** VirtueRS3 (MIT, `ObjType.java`, `EquipmentManager.java`), **[O]** the owner's OpenRS engine
(`OpenRS.Game/Items/EquipmentStats.cs`, its port of client scripts 5828, 7241, 7244, 8461, 8465, 19653, 21026),
**[C]** checked against the pinned cache.

| Param | Meaning | Source |
|---|---|---|
| 749/750, 751/752 … 759/760 | equip requirements: (skill id, level) pairs; a pair without a level is ignored | [Vi][O] |
| 14 | attack speed, unit [U] (bronze sword 4, shortbow 5, staff 6) | [Vi][C] |
| 686 | weapon struct (animations 2954/2955; attack type 2853) | [Vi][O] |
| 2853 | attack type (enum 6744 key), else the weapon struct's | [O] |
| 2825 / 2826 / 2827 / 8898 | weapon class flags melee / ranged / magic / necromancy; magic is tested first | [O] |
| 641 / 643 / 965 / 8881 | damage melee / ranged (also ammunition) / magic / necromancy | [O] |
| 3267 / 4 / 3 / 8879 | accuracy melee / ranged / magic / necromancy (raw; the client maps it through tier enums 7338/7339) | [O] |
| 2870 | armour × 10 | [O][C] |
| 1326 | life points bonus | [O] |
| 2946 | prayer bonus | [O] |
| 2832 | "not a weapon" (shields) | [O] |

Skill ids follow the client's stat order (the owner's capture lists `update_stat` attack … construction, summoning,
dungeoneering, divination, invention, archaeology, necromancy): 0–22 equal OSRS/TSPS, 23–28 are RS3-only [C].

Checked [C]: Abyssal whip (4151) Attack 70, melee, damage 7200, accuracy 1694, speed 4; Armadyl godsword (11694) Attack
75; Bronze chainbody (1103) armour 34.5; shortbow ranged; staff of air magic. In 952.1 the old metal ids (Rune sword
1289, Rune platebody 1127, …) are legacy items without a wear position or params; the wearable Rune sword is 45526.

**Not in the cache:** item weights (OpenRS reads them from an external list of observations). The server uses only
the requirements so far (TSPS checks them on wield, skills 0–22); the other stats wait for RS3 combat.

### Containers

`packages/rs3-formats/src/containerType.ts`: index 2, group 5, one file for each container (the backpack 93, the stock of a shop, ...) [C: all 958 of 952.1 decode to the last byte].

| Opcode | Value |
|---|---|
| 2 | u16: how many slots |
| 21 | u8 count, then for each an item (u24) and an amount (u16): the normal stock of a shop, in the order of its slots. 0 is a thing that it only buys |
| 24 | no value; on nine of them [U] |

## 9. Legacy items and their current replacements — build 952.1

RS3 reworked the metal armour and weapons; the old ids remain as legacy items: category 4451, no wear position, no
params, inventory options "Convert"/"Drop" [C: 108 items, all with "Convert"]. The cache links each one to its
replacement through the legacy item's old note: `legacy + 1` is a note whose note link now points at the current item,
and the current item's note link points back (Rune platebody 1127 → note 1128 → 45543 → note 1128) [C: 100 of 108].
Four claws have no note; their only wearable, tradeable, priced same-name item is used [I, matches the note rule on all
100 others]. The four square shields (steel, mithril, adamant, rune) have no successor and stay as they are.

`legacyItemMap()` (`packages/rs3-formats/src/itemRecords.ts`) builds the map (104 entries). The TSPS server applies it
to every `new Item(id)` (patch 0016), so shops, drops, rewards, ground spawns and saved inventories that use the old
OSRS-era ids hand out the current RS3 item. Notes of legacy items need nothing: they already note the current item.
