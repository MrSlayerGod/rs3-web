# RS3 interface components

[C] Checked against build 952.1 (OpenRS2 2787) or the owner's capture of the same build. [V] Format reference from RSMV. [I] Inference. [U] Unresolved. Counts below use actual entries in the JS5 reference tables and are independent of the master index's archive metadata.

## Archive and component records

[C] Index 3 stores one interface per group, with file IDs local to the group. The pinned cache has 1,901 groups with 104,800 component files. A parent of FFFF means there is no static parent. Server-opened subinterfaces attach a second group at a component in the existing tree.

[C][V] The common prefix contains the signed version byte, type with an optional name flag, content type, four position and size values, four axis modes, the parent and visibility flags. Type-specific fields follow. The common tail has an option mask, shortcut and menu data, listeners, and five trigger lists. Strings are NUL-terminated. Non-empty listener lists contain tagged integer and string values, with the script ID as the first integer in observed bindings. A component can carry multiple listeners. [RSMV interface schema](https://github.com/skillbert/rsmv/blob/a92b8920b9b9842adde78822646ecad1a6f4fc15/src/opcodes/interfaces.jsonc#L1), [RSMV listener value encoding](https://github.com/skillbert/rsmv/blob/a92b8920b9b9842adde78822646ecad1a6f4fc15/src/opcodes/typedef.jsonc#L127).

| Type | Records | Exposed values |
| --- | ---: | --- |
| 0, layer | 50,600 | Scroll extent and known optional fields |
| 3, rectangle | 5,486 | Colour, fill flags, transparency |
| 4, text | 16,789 | Font reference, text, alignment, shadow, line settings, colour |
| 5, graphic | 24,295 | Sprite reference, rotation, tiling flags, flips, colouring |
| 6, model | 6,390 | Model and sequence references, transform and size data |
| 9, line | 398 | Width, colour, direction |
| 10, button | | Text and picture on it, states, margins |
| 11 and 15 | | Layers that arrange what is in them: in a line, in cells |
| 12, checkbox | | As a button, with the side and size of its box |
| 13, text input | | Greatest length, margins, looks |
| 16, drop-down list | 9 | Nothing: its 185 or 235 bytes of looks are skipped, as its stylesheet says them all |
| 22, radio buttons | 0 | Made by scripts only: options with a number and a text, columns, spacing, sizes from style sheets 170 to 172 (`hud/radio.ts`). A pick calls the hook `selectionchanged` and sends `if_button` with the option's number as item [I] |
| 23, group box | 3 | A layer with margins, a background and a title strip |

[C] The pin uses versions -1, 3, 4, 5, 6, 9 and 11. Version 11 accounts for 40,708 records. A size mode of 4 means "by a ratio from the other side"; the ratio then follows the four mode bytes as two u16. [U] The bytes the decoder skips.

## What the mouse hears

[C950] From the client's own code.

- Visibility flags: 1 is hidden, 2 lets no mouse through. Version -1 has no 2 and says that in a byte at the end of a layer instead. `setnoclickthrough` changes it.
- The wheel goes to **every** component under the mouse with a `scrollwheel` hook, not only to the topmost, and so do the other mouse hooks and the options of the menu. A component that lets no mouse through takes them from all that come before it, its own layers among them. `Pointer.at`.
- With an interface the client also closes those that its scripts had opened in it. For one that the server opened there the server has to send `if_close`, and the live server does [S]. `Screen.forget`.

## Widgets and stylesheets

[C] Buttons, checkboxes, inputs, lists and group boxes take their looks from a stylesheet (index 60): values under the hash of a name such as `button.sprite.edge.left`, with a parent sheet for what is not there. `packages/rs3-ui/src/hud/styles.ts` has the names we use. A sheet applies when a panel is read, not only when a script sets it. Alpha in sheets is how solid something is, transparency in components how see-through.

- The sprite of a button has its states below each other. The feedback mode says which: 1 and 4 are eight (normal, over, pressed, disabled, then the same toggled on), 2 is five (the fifth is toggled on), others four.
- A list shows its chosen entry. Pressed, it opens a body below itself over everything else, `list.dropdown.numentries` rows high; the wheel scrolls it. `selectionchanged` hooks get the entry's number where others get the mouse's x, and whether it is chosen where others get y. Not drawn: pictures before entries and the scroll bar of a long list.
- What is in a group box lies within its margins. Its title is what `settext` and the like change.
- A text wraps when its box has room for two lines, and a colour left open at the end of a line goes on in the next. `<img=n>` is frame n of sprite 1455.

## How a model component is drawn

[C] From the 952 client. Lengths are 1/128 tile, angles 2048 to a turn, y points down. `packages/rs3-ui/src/hud/modelsView.ts` does the same.

1. Turn the model around its own z, then y angle; move it by `(offsetX, offsetY + half its height, offsetY)`, the half height only for items, which turn around their middle; tilt it by the x angle; put it `zoom` away.
2. The focal length is 512 pixels, or `size * 512 / aspect` in a component with an aspect size. Orthographic components use `focal / zoom` for every depth.
3. The centre of the picture is the middle of the component plus the origin, which scales with the focal length.
4. Light: a sun of 1.4 from `(-50, 10, 50)` as the viewer sees it (right, up, towards the viewer). The client also sets an ambient intensity of 0.9, but not the surrounding light that goes with it in the world: on the icons of a live backpack, untextured faces are lit by `0.07 + 1.35 x N.L`, without a highlight and without a tint; a textured pot has 0.45 on its dark side. [I] We use 0.25 from all sides. Items and players have their lightness halved like everything else (lighting.md §4.4).

A model is cut off by the layer around its component, not by the component itself. An item in a model component takes angle, offset and `zoom * 32 / width` from the item's own view (ops 4 to 8 and 95); in a graphic component it is a 36x32 picture with that view in a 32 pixel square.

## Login, lobby and game roots

[C] Capture R01 opens root 906 for the lobby and later root 1477 for the game. While root 906 is open it attaches groups 589, 801, 803, 808, 811, 814, 815, 820, 821, 822, 825, 826, 907, 909, 910, 911, 912, 913, 914 and 915. The transcript shows four event-mask updates and 19 script calls before root 1477. The seven server-invoked script IDs are 671, 7486, 10931, 10936, 16300, 20611 and 21160. The capture also shows variable updates in the lobby phase. Packet IDs and group/script references are the only transcript-derived information recorded here.

[C] Pinned group 906 has 175 components, including 21 load bindings. Its first component binds script 3057 on load. The component fonts include 26, 28, 29, 58, 60 and 66. Index 12 has 21,779 single-file groups. In five checked scripts, the last two bytes locate a trailer whose first word gives the instruction count.

| Index 12 group | Payload bytes | Instruction count |
| --- | ---: | ---: |
| 7486 | 61 | 8 |
| 10931 | 1,249 | 202 |
| 10936 | 29 | 2 |
| 16300 | 35 | 3 |
| 21160 | 32 | 3 |

[I] The trailer location used for those checks was file length minus the final unsigned short minus 18, from the owner's earlier format notes. [U] The pre-authentication interface IDs, script semantics, listener timing, and the transitive script call graph require more evidence. The supplied capture starts with the authenticated lobby.

## The in-game screen

Run by `packages/rs3-ui/src/hud` and shown by `packages/rs3-client/src/gameInterface.ts`. Found by running the 952.1 scripts; the layout is checked in `packages/rs3-ui/test/hud.test.ts`.

- Group 1477 is the screen. Enum 7716 lists its windows; each struct names the frame (param 3503), the slot for the panel (3505) and the tab strip (3509). The server opens all panels, in any component; the list for a new player is in `packages/rs3-server/src/panels.ts`.
- Every frame has a `load` hook (8409 or 10400) that builds its border and tabs. Losing one leaves the window half built, without any error.
- The scripts wait for player variable 3812 to be above 0, then load the standard window layout (script 193). Which messages a chat window shows is in player variables too. The server sends a new player's values first (`packages/rs3-server/src/interface.ts`).
- Client variables 3467 and 4105 hold the window being dragged and must start at -1.
- Content type 1338 is the minimap and 1339 the compass; the client draws both. The needle, dots and flag are the sprites named `compass` (169), `mapdots` (300) and `mapflag` (1222).
- Tooltips are panel 1486, which the scripts open themselves with `if_opensubclient`. `if_getparentlayer` goes on from the top of a panel to the component that holds it; `if_getlayer` does not.
- Chat: key presses go to 1477:9. Client variable 2873 is 8 while typing. A new line is announced with the `chattransmit` hooks, and line numbers start at 1, because the scripts take 0 for "none". Type 0 is a game message, type 2 public chat.
- `unknown_command_37` gives the measurements of a font (the first is the line height), `unknown_command_15` the free part of the screen, `unknown_command_19` puts a phone's keyboard away.

- A panel is read when a script or packet first touches it, which can be before the server opens it. Opening it again at once keeps its state; closing it forgets everything, also what scripts had opened in it.
- What the player may do with a component is in its own events field, until `if_events` says otherwise for a range of its children. The menu shows the options allowed by that, and those a script hook handles.
- [C] The client starts some scripts itself. Their group name in index 12 is a number: `kind | panel << 10`. Kinds 24, 26 and 27 run every frame while the panel is open about an NPC, loc or ground item. Script 10218 (`24 | 1490 << 10`) keeps the window of the fought NPC above it and shows its life points; it hides the window while player variable 623 is -1. We run only that one. Panel 955 has such scripts too, which place it beside a loc: our `if_open` does not say the loc, so the server has to place a hint arrow instead.
- Achievements are in index 57 (`achievementType.ts`), quests in config group 35 (`questType.ts`). How far the player is with an achievement is worked out by the client from variables, skills, quests and other achievements.
- The minimap's shape is a setting, varbit 60446: 0 square, 1 round, which new accounts have. The scripts lay out the frame and the buttons for it; the round one also has panel 1319 in 1465:7 with its ring and the adventure guide button. With the square one that guide is reached with the ribbon's cog and the Options Menu. [I] The client cuts the round one out itself: the component says nothing about it.
- The text at the top left of the screen is 1477:930, content type 1406; the client writes "`<option> <name> / N more options`" in it unless the setting in varbit 30492 is off.
- A checkbox has its box at the left when the stylesheet's `check.alignment` is -1, otherwise at the right [C, from the sizes scripts 18933 and 7958 give them].

### Settings, big windows and edit mode

- Varbit 18994 has the number of the big window that is open (9 settings, 3 adventure guide, 15 skills, 17 quests); script 13415 gives its struct. Params 3448 and on are its tabs, and a tab's params 3456, 3461, ... the interface of each part. The tabs are clicked on 1477:749, four children each. Interface 1426, the graphics tab, is empty: the live client draws it itself.
- The settings are interface 365. Its checkboxes and lists are the children of 365:19, from 4096 in steps of 256 by page. Enum 14569 has the database row of every page, whose column 2 has the structs of its settings in the same order. Script 2526 is a switch from a setting's struct to its state: plainly one varbit for 340 of 459 (`GameData.settingVarbit`).
- A picked list entry comes to our server as a button with the entry in `item`. The live packet for it is not in the capture.
- Varbit 27169 is the UI layout: 1 (Classic, which the live game gives a new account) keeps every window in its place, and only with 0 (Modern) windows can be moved. Varbit 19925 locks them; client variable 3477 is 1 in edit mode (interface 1475 in 1477:857).
- Enum 7716 has the border (param 3506) and close button (3507) of every window. With drag events on the border's children 0-7 and 11-13 the scripts do the rest: snapping, resizing and remembering the place in client variables that the server keeps.
- Client variable 4108 is the layout in use and is not kept. [I] So the server has to ask for the player's own, number 8, at every login: script 20347 [8], which no other script calls.

## TSPS path

The upstream TSPS title uses the login renderer and keeps session initialization in OsrsClientApp and OsrsClient. The server WelcomeScreen plugin previously opened root 378 after the handshake for eligible players. The new browser lobby runs between the login response and world handshake, so the server plugin sends the greeting without opening that root.

For the in-game UI, TSPS queues widget and script messages in OsrsClient, tracks groups and mount points in WidgetManager, lays out and draws the widget tree in renderWidgetTree, and executes the OSRS scripts in Cs2Vm. Cs2Error identifies script and instruction frames. IDs such as script_2262 in TSPS logs are in that script namespace. The RS3 index 12 IDs describe the pinned NXT cache. [TSPS entry](https://github.com/RSPSApp/tsps/blob/acad1d080645e1791dc90a74391c62535c5093fd/client/game/OsrsClientApp.tsx), [widget tree](https://github.com/RSPSApp/tsps/blob/acad1d080645e1791dc90a74391c62535c5093fd/client/widgets/gl/widgetsGl/renderWidgetTree.ts), [VM](https://github.com/RSPSApp/tsps/blob/acad1d080645e1791dc90a74391c62535c5093fd/client/rs/cs2/Cs2Vm.ts#L129).

## Verification

The exact-length sweep uses the pinned CRC checks and reference-table file IDs through GroupStore and splitArchive. Both truncation and trailing bytes are covered by synthetic tests. Set RS3_UI_SWEEP_MIRROR to a directory containing a complete pinned cache mirror for these indexes to require the sweeps outside the default mirror.

The browser check on the isolated worktree verified local sign-in, lobby, sign-out, a second sign-in, and Play into TSPS root 161. The final desktop theme replaces selected backing art and keeps existing widget controls. The client still logged the TSPS script error stack 2262, 2616, 9447 during world entry.
