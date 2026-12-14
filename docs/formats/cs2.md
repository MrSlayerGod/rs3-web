# RS3 ClientScript (CS2) bytecode

How the RS3 client frames and runs the scripts in JS5 index 12. Evidence tags as
elsewhere: **[C]** checked against a specific client binary, **[V]** reference,
**[I]** inferred, **[U]** unknown. The opcode table is
`data/rs3/cs2-opcodes-952.json`: numbers and names from zwyz/rs3-cache (MIT), see §7.

## 1. Why this exists

Interface behaviour (ADR-0008) is script-driven: component text, visibility,
position and models are set by CS2 scripts reacting to varps/varbits and server
packets. An earlier framing pass with a guessed opcode table parsed only 24 of
the 98 lobby scripts; the other 74 desynced because the per-opcode operand widths
were wrong. This records the authoritative widths read from the client.

## 2. Instruction stream [C, rs2client_952.exe build 952; cross-checked vs rs2client.exe build 950 and an older symboled librs2client.so]

A group in index 12 is one script: a NUL-terminated name, then an instruction
stream, then a trailer located at `length - (final u16) - 18` (confirmed in the
loader, cross-checked against zwyz/rs3-cache). The trailer holds the instruction
count (i32), six u16 counts (int/obj/long locals, then int/obj/long args), then a
switch-table block (u8 table count; per table a u16 case count, then i32 value +
i32 jump offset per case). There is no string pool — string constants are inline.

Each instruction:

1. `opcode` = **big-endian u16**. Stop once `opcode >= BOUND` (952: `0x927`, i.e.
   max opcode 2342). The bound is build-specific (build 950 has 2282 opcodes).
2. `obj = ARRAY_BASE + 16*opcode` — the opcode descriptor `{+0 handler, +8 number,
   +10 wideFlag}`.
3. Operand, by opcode:
   - **typed constant** (952: `push_constant_string` 663): 1-byte tag, then `0`→int32,
     `1`→long(8), `2`→string (CP1252, NUL-terminated). Other tags are unused in 952.
   - **long constant** (952: `push_long_constant`): an 8-byte long. The client reads it
     through the generic wide path, so the extractor marks it `int32`; the decoder
     overrides it by name (see §7).
   - **var** (952: `push_var` 1608, `pop_var` 1115): 1-byte domain + u16 id + 1-byte
     write flag → 4 bytes.
   - **varbit** (952: `push_varbit` 1373, `pop_varbit` 1401): u24 id + 1-byte write flag
     → 4 bytes (u16 id before build 950).
   - **otherwise**: `obj[+10] ? int32(4, big-endian) : u8(1)`.

[I] For pure byte-framing the only irregular opcodes are the typed constant and
`push_long_constant` (8 bytes); var and varbit also consume 4 bytes and carry
`wideFlag = 1`, so `wideFlag ? 4 : 1` frames everything else. The internal structure
of var/varbit/typed operands matters only for interpretation.

## 3. Opcode descriptors [C]

Each `ClientScriptOpCode` is a singleton registered at startup by a ctor
`op(obj, handler, number_u16, wideFlag_u8)`. On the symboled `.so` the singletons
are 0x60-byte objects named `jag::game::ClientScriptOpCode::_<name>` (e.g.
`_push_var`, `_branch_not`, `_if_settext`); the loader branches on a byte at `+4`.
On the MSVC retail exe they are packed 16-byte records (`+0 handler, +8 number,
+10 wideFlag`) in one array, and the ctor/registration is one large static
initialiser. Both encode the same rule in §2.

952 distribution: 2306 `u8`, 32 `int32`, 1 typed, 2 varbit, 2 var (2343 total).

## 4. Interpreter

The runtime VM (`jag::ScriptRunner::ContinueScript` / `ExecuteScript`) dispatches each
opcode to its handler. Names are not needed to *frame* a script, only to *run* one;
they come from zwyz/rs3-cache (§7), whose Java unpacker (`src/main/java/rs3/unpack/script/`,
`Type.java`) is the reference for per-opcode operand semantics and the calling convention.

A clean-room VM core now lives at
[`packages/rs3-ui/src/cs2vm.ts`](../../packages/rs3-ui/src/cs2vm.ts): a three-stack
machine (int / string / long — zwyz's "object" category is the string stack) whose
`gosub` frames share the stacks (the caller pushes arguments, the callee pops them into
its first locals and leaves return values on the stacks). It implements the pure opcodes
— constants, locals, int arithmetic, comparison / `if`-branches, `switch`,
`gosub`/`return`, and a few string ops — and dispatches everything else (the `cc_*`,
`if_*`, var, `enum`, `struct_param` … commands) to an injected `Cs2Environment`, throwing
on an unimplemented command rather than desyncing the stacks. Tests in
`packages/rs3-ui/test/cs2vm.test.ts` cover recursion, branches, switch, and the
decode→run pipeline.

The commands are in [`packages/rs3-ui/src/hud/`](../../packages/rs3-ui/src/hud/) (see [UI-GUIDE](../UI-GUIDE.md)), over
`scriptEngine.ts`, which decodes scripts and hands each command to the function of its name. `cc_*` commands act on the
active component, or on the dot component when the operand is 1; `if_*` ones on the component (`group << 16 | child`) on top of
the stack. Commands that set a hook (`if_setontimer`, ...) take a **signature** string: a character per argument, `s` for a
string, and `Y` at the end when a list of variables to wait for follows; script -1 takes the hook away. Commands whose names are
not known are called `unknown_command_*`.

The 952 string type code is **36** (not the `'s'` char 115); both are accepted.

### Commands of the in-game interface

`packages/rs3-ui/src/hud/*Commands.ts` implements them by name; a command nobody implements stops its script with an error on the console. `absentCommands.ts` lists the ones that answer for something we do not have, with what they answer. Found by reading the 952 client [C] or from how scripts use them [I]:

- `if_close` takes no argument: it closes the modal panels, as Esc does.
- `cc_find_parent` goes to the layer a component hangs in, not to the one it was made under.
- `cc_prioritiseop_setnamefilter` puts the option with that name first in a component's menu [I]. [U] Its two numbers.
- `groupbox_setheaderlayout`: width, height, x, y, alignment.
- `cc_list_addentry` (number, picture, text) answers whether it was added; `cc_list_setisselected` takes the number, whether it is chosen, and whether to run the hook.
- `db_find_refine` answers how many rows are left. `db_filter_value` compares by number: 0 not equal, 1 less, 2 at most, 3 equal, 4 at least, 5 more [I]. `unknown_command_79` is "or" for filters [I]. `db_filter_substring` takes 1 to tell capitals apart.
- `get_npc_stat` answers the present value, then the greatest; 3 is life points. `get_entity_screen_position` answers x, y and whether it is in view; `get_entity_bounding_box` whether it is in view, then left, top, right, bottom.
- `if_unknown1` and `if_unknown2` (and `cc_`) are x and y: scripts log them as "x:" and "y:" beside the width and height [C]. They count from the corner of the interface, not from the layer like `if_getx`: 18001 places a panel of the outermost layer of 1227 at the position of an icon some layers deep, and the height 11910 gives a tooltip only holds its text that way [C].
- `gamelogevent` reports to the game's statistics: the kind of event on top, below it as many numbers as that kind has (581: 8, 583: 12, counted in the two scripts that use it).
- The interface is always drawn at 100% size.

Script 8069 calls itself without end at tick 120 of the tutorial capture ("gosub depth 2000 exceeded" in 6368). It does so with the variables the live server sent; nothing on the screen misses it.

## 6. Validation [C, 952.1 cache, OpenRS2 2787]

Framing the 98 lobby scripts (root 906's onload + listener ids and the capture's
server-invoked ids — ADR-0008) with the extracted 952 table: **98/98 frame
cleanly**, each consuming exactly to its trailer boundary, and each framed
instruction count equals the count the trailer declares (the u32 at the trailer
start, which the client uses to size the operand arrays). The earlier guessed
table framed only 24/98. Spot counts match the independent derivation in
[interfaces.md](interfaces.md): 7486→8, 10931→202, 10936→2, 16300→3, 21160→3.

One subtlety the loader applies and a framer must too: the instruction stream is
preceded by a NUL-terminated name string at offset 0; instructions begin after it
and run to the trailer start.

The framing decoder now lives in the project:
[`packages/rs3-formats/src/cs2.ts`](../../packages/rs3-formats/src/cs2.ts), exercised
by `packages/rs3-formats/test/cs2.test.ts` (a synthetic script covering every operand
kind, plus a corpus run framing all mirrored index-12 scripts — 169 scripts / 7511
instructions, each with a matching declared count). It is clean-room code that takes
the opcode table (names + encodings) from outside, so that the build-specific data is in one
file, `data/rs3/cs2-opcodes-952.json`.

## 5. Regenerating the table (any future build)

`node tools/build-cs2-opcodes.mjs [opcodes-<build>.txt]` makes the table from zwyz's list: operand width is a
function of the command's *name*, which is stable across revisions. Only a name that did not exist before needs a look
at the client. The table of build 952 was first read from the client, as below, and is the same in all 2,343 rows.

The opcode numbers are build-specific; refresh them whenever the cache pin moves
to a new build. How it was read from the client of build 952: a script
locates the opcode ctor by signature, scans the registrations for
`op → {handler, wideFlag}`, and reads the bound and the special opcode numbers out
of `ClientScript::Load`. On a stripped build confirm the ~5 special roles against
`Load` (there are only var/varbit/typed-constant).

Names are not read from the binary (the retail exe is stripped) — see §7.

## 7. Names [V, zwyz/rs3-cache; cross-checked against our binary extraction]

Opcode numbers are scrambled per revision, so names cannot be ported by number from
an older build. They are taken from zwyz/rs3-cache `data/opcodes-952.txt`
(`name,number`, MIT), with canonical ids from `data/opcodes-unscrambled.txt`. That is
the decompiler which produced the Joshua-F/rs3-dumps rev-952 dump; the same project's
`clientscript.sym` is the source of the script-id names in rsprox's local
`clientscripts` cache, from which the 98 lobby scripts are labelled
(17/98 with meaningful names, all with typed
signatures; e.g. 3057 `lobbyscreen_load`, 10062 `lobby_worldswitcher_start`).

The two methods agree independently: zwyz `opcodes-952.txt` has 2343 lines = our 2343
opcodes, `opcodes-950.txt` has 2282 = the build-950 PE count, the five special numbers
`{663,1115,1373,1401,1608}` match exactly, and **every** name implying a 4-byte operand
(`push_constant_int`, all `branch*` / `long_branch*`, `switch`, `gosub_with_params`,
the `*_local` and `*_array_int` ops, `push_long_constant`, `join_string`, var/varbit)
is `wideFlag = 1` in our table while all others are `u8` — 0 mismatches across 2343
opcodes. The merged table is `data/rs3/cs2-opcodes-952.json`.

[C] One correction the framing check could not catch: the generated table first paired
the `var` (domain u8 + id u16 + flag u8) and `varbit` (id u24 + flag u8) *encodings* with
the wrong names — `push_var`/`pop_var` got the varbit layout and vice-versa. Both are
4-byte `wideFlag = 1` operands, so framing and the `{1115,1373,1401,1608}` number check
stayed green either way; only the decoded domain/id differed, and only when a domain byte
was non-zero. zwyz `CompiledScript.decodeOperand` (build ≥950) is authoritative — `push_var`
reads `VarDomain.byID(g1)`, `g2`, `g1`; `push_varbit` reads `g3`, `g1` — and the pinned
cache confirms it: every `push_var`/`pop_var` operand across the lobby scripts decodes to
a small valid domain (`{0, 2}`), which the swapped layout would have folded into a huge
u24 id. The table has it right.

The game's interface needs this table. `npm run client:build` copies the numbers and names to `dist/rs3-client/cs2-opcodes.json`; without the table the game runs, but shows no interface and says so in the console.

Provenance:
zwyz/rs3-cache is MIT (`data/rs3/NOTICE-zwyz-rs3-cache.txt`); Joshua-F/rs3-dumps is a cache dump of unstated
licence, and nothing of it is in this repository.
