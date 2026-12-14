# Magic

Shared rules: [combat.md](combat.md).

## Implemented mechanics

- A staff casts the spell that is set (varbit 43), chosen in the game's book. Its damage is that of the spell's tier, at most the staff's. Without a spell it is used as a fist: Strength gives the damage and Attack the aim.
- The spells of the standard book that take air, water, earth and fire runes, with their levels, elements and runes from the cache. Weakness goes by element.
- 15 casts in 100 use up all runes of the spell; a staff of the element stands in for them.
- Wild Magic, which sends two balls at once, Sonic Wave (the next magic ability within 15 ticks costs 10% less adrenaline), Dragon Breath, which lands after 1 tick, and Omnipower.

## Mathematical test coverage

`combat.test.ts`: 3 and 76; a staff without a spell at higher levels; runes at the rolls on both sides of 0.15, with a staff of air, and without runes; what flies and lights up for three abilities. `tutorial.test.ts`: the whole lesson.

## Retail-verified behaviour

76 with Air Strike at level 1 (T924); the message "Auto-cast spell set to: Air Strike." and the variable (T924); one cast, 2 ticks in the air, no rune gone, a chicken dead (T930 to T932); 1.2, 1.2 and 0.8 experience. Of later recordings ([combat.md](combat.md)): 87 and 827 at Magic 3 and 99, 223 without a spell (S0), how three abilities fly and when they land (L262 to L625).

## Missing content definitions

Spells with other runes, ancient spells, curses, teleports, alchemy and enchanting. Combination runes and rune pouches.

## Remaining uncertainties

- Not right yet: the fire of Dragon Breath (graphic 3561) always blows south in our client, not towards the target. What lights up on the target came with a rotation of 3 or 7 eighths in the recording, which we do not send.
- How a player stops auto-casting; another spell takes its place here.
- What the first option of a spell does that is not the one to set it; both set it here.
- Runes: the wiki ("Magic" revision 37202395) has 15 in 100, Jagex' notes of 2 March 2026 one in five. Recorded were 8 of 93, which the first gives in 5 of 100 such fights and the second in 2 of 1000, so the first counts here.
