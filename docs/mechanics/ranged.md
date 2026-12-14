# Ranged

Shared rules: [combat.md](combat.md).

## Implemented mechanics

- Bows do half of their own tier and all of the arrow's, one and a half times; arrows above what the bow takes count as its highest. Arrows that do not fit count as none.
- Thrown weapons are used up themselves. Each shot costs one, whatever the number of hits; 15 in 100 break, the others lie under the target once the hit lands.
- Range of the weapon (param 13) and a free line of sight.
- Snap Shot (2), Snipe (7), Piercing Shot (13), which brings Snipe nearer by 4 ticks a hit, and Deadshot (21).
- The flight of arrow and trail, and the light where they land, from the animation's params.

## Mathematical test coverage

`combat.test.ts`: 28 and 76, the recorded hits, a critical at the last roll that gives one, rolls 0.14 and 0.15 for the arrow, Snipe that is cut short.

## Retail-verified behaviour

28 without and 76 with bronze arrows (varp 3531, T723 and T725); hits of 72 and 73 and a critical of 81 (T729 to T735); arrows on the ground at T729, T735 and T738; the numbers of the flight (T727).

## Missing content definitions

Special arrows and bolts with an effect; quivers; Galeshot, Bombardment and other abilities from level 36 on.

## Remaining uncertainties

Heavy crossbows do the damage of the weapon alone here. Whether several hits of one ability in the same tick all land together.
