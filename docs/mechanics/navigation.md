# Ladders, stairs and dungeon passages

P3, 14 December 2026; cache pin 20261212, build 952.1.

`climbing.ts` checks `data/rs3/wiki/passages.json` before the existing geometric rule. The latter searches for an opposite option within four tiles. Known exceptions load their actual destination and refuse if that endpoint is absent; they never fall through to a coincidental nearby ladder. Landings use the existing collision and interaction checks.

The table has 70 directions: 33 reversible pairs and four one-way escapes. It fixes the seven wrong landings in the comparison: Draynor Manor's oil-can ladder, both directions of the western Lava Maze entrance, the Brimhaven arena's floor-3 entrance, the Stronghold's second-floor rope and its two bone chains. Draynor's coffin stairs have their own separate pair. Further entries cover the main sewer exits, Stronghold floor transitions, all eight ladders of the Ice Queen's lair, the covers below and independently checked map pairs.

**Where one lands** (DERIVED). Of the free tiles that the other end can be used from, the nearest one that is not shut in: from it at least 16 tiles (`POCKET`) can be walked to. Long stairs often have a tile between their side and a wall that one cannot leave; before this rule 49 ordinary climbs and the table rows of Draynor Manor's coffin and Al Kharid's palace ended in one. If every side is that small, the nearest is taken.

## Manholes and trapdoors

`content/covers.ts` opens a closed cover where the table has the way through it, and nowhere else; a cover without a row says that nothing happens. The row gives the closed and the open id, the cache gives the pair again: the open form is the neighbouring config of the same name that has a climb-down option (`openingOf`), and a test holds the two against each other.

- Most are locs of the map, 881 and 882 in Varrock for example. Everyone there sees them open, and anyone can go down or close them. This is `world.locs.replace` with a time, so nothing stays changed.
- The trapdoors of Betty (39442, varbit 9868) and Hetty (39444, varbit 9864) are one map loc whose form each player's varbit picks. They open for that player only and are shut again when the player leaves.
- The pub's trapdoor to the Rogues' Den (66518) and the passage back (7258) have no open form: Open and Enter go straight through.
- The way out does not need the cover open: rows go by the closed id of the map and take the open one too.
- UNRESOLVED: how long a cover stays open (100 ticks here, as the Restless Ghost's coffin, whose length is not known either), and any sound or movement; there are none.
- Content that gives a quest's cover its own handler has that cover for itself. Covers of quests that are not here yet stay shut, such as Stolen Hearts' skullery trapdoor 75852.

Options for members (opcodes 150 to 154 of a loc) count as ordinary ones, since everyone here is a member. 783 locs have them, for example the Champions' Guild trapdoor 10559, and none has both kinds in one place.

Sources and page revisions are on each definition. The key sources are [Draynor Manor, revision 37284006](https://runescape.wiki/w/Draynor_Manor?oldid=37284006), [King Black Dragon's Lair, revision 37162638](https://runescape.wiki/w/King_Black_Dragon%27s_Lair?oldid=37162638), [Stronghold of Security, revision 37279705](https://runescape.wiki/w/Stronghold_of_Security?oldid=37279705) and [Bone Chain, revision 37269536](https://runescape.wiki/w/Bone_Chain?oldid=37269536). Non-legacy ValthyronRS3/952 rows supplied leads only; exact placements, options and safe approaches are checked on our cache. The Lava Maze link was sourced independently from the wiki because its old lead was labelled legacy. No source code was run or ported.

`node tools/check-passages.ts` checks every direction: both actual endpoint objects, the source option, standable interaction tiles on both sides, for every tile the object can be used from a safe landing that is not shut in, and the explicit reverse for each reversible pair. One-way escapes are deliberately not given inverse entrances. `climbing.test.ts` checks the seven wrong cases, separate Manor basements, loading and refusal when an exception's destination is absent. Existing `using.test.ts` checks the unchanged ordinary, top-floor and bottom-floor climbing behaviour.

`node tools/check-passages.ts --audit` made the full inventories; it needs research that is not in this repository. Of the earlier 66 dead ends, 43 now have table repairs; 23 have explicit reasons for remaining unresolved. The audit counts 920 missing directions across 5,680 climbable placements because it implements the old geometric rule without consulting the table (916 across 5,651 before the members' options counted): 871 have locally standable interaction approaches, and 47 now resolve. The list is grouped by map square. Local reachability does not prove a global route through quest gates, closed doors or instances.

## Remaining limitations

- The Elemental Workshop's stairs (3415, 3416) are not in the table: the way in needs the quest's battered key ([revision 37122718](https://runescape.wiki/w/Elemental_Workshop?oldid=37122718)), so they stay refused until the quest is there.
- The Stronghold's rope 16078 has no written destination. Its row is DERIVED from the map and UNRESOLVED until a recording shows it. The vine 16112 at 2150,5278 is UNRESOLVED too and has no row.
- The trapdoor at Burgh de Rott (12743 at 3490,3232) has no row: above ground it lies in a place of two tiles behind a broken wall that cannot be climbed here yet, so whoever came up would be shut in.
- The Champions' Guild asks for 33 quest points at its door ([revision 37337954](https://runescape.wiki/w/Champions%27_Guild?oldid=37337954)). That is for the door, not for its trapdoor, and is not done here.
- Goblin Village's ladder 77966 is handled by id in `goblinDiplomacy.ts`, before this table is asked. The other ladder with that id would need a change there.
- Brimhaven arena admission costs 200 coins, waived after Rocking Out ([revision 37283427](https://runescape.wiki/w/Brimhaven_Agility_Arena?oldid=37283427)). P3 repairs its destination only; the fallback does not implement payment or quest entitlement. Admission needs the NPC/content owner. Existing content handlers run before the fallback.
- Legacy-only endpoints, uncertain quest access, bridge-shifted placements and pairs without an independently verified reciprocal endpoint remain listed as UNRESOLVED. No broadening or tightening of the old heuristic was used to guess them.
- Exact landing tiles use our existing nearest-safe-tile choice, not a retail-recorded arrival. Stronghold escape routing and map-derived pairs need a recording for retail verification.
