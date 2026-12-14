# Prayer

`prayers.ts`, `content/skills/prayer.ts`. Data: `wiki/prayers.json` (effects), `mechanics/remains.json` (bones and ashes); levels, drain and texts are in the cache.

## Implemented mechanics

- **The standard book** (1458:41, config enum 6759), through the varbits the client itself reads. A prayer in three strengths is said at the best one the level allows. 33 prayers work: skin, strength, reflexes and their three counterparts for each style, protection from four styles, Rapid Heal and Rapid Restore.
- **What puts what out:** two protections; two of the same kind; prayers for different styles.
- **Effects:** 2, 4 or 6 levels for accuracy or armour, 2, 4 or 6% damage; half the damage from a monster of the style.
- **Points:** 10 a level, kept in tenths; a new level brings its 10. All prayers drain together, by the cache's number (param 2945), a hundredth less for each point of prayer bonus. Without points everything stops.
- **Altars:** every altar of the map with Pray or Pray at fills the points, with the recorded animation and sound.
- **Bones and ashes** (60 items): bury, scatter, or offer at an altar for half as much again, one every 3 ticks until they are gone. Burying is done in the tick of the click; the next one can follow 2 ticks later.
- The tutorial's altar has its own words, as recorded.

## Mathematical test coverage

The specification's vectors for drain. `prayers.test.ts`: level limits, all three rules of what puts what out, accuracy, 100 ticks of drain with and without a holy symbol, the last points, what is kept between visits, experience of each way to use bones. `recordedRepairs.test.ts`: a burial in one tick, the points of a level, the altar.

## Retail-verified behaviour

A new player has level 1 and no points (varp 3274 = 65536, T0); the altar gives 10 (65636, T838) with animation 22755 and sound 10423, as another did at L665. Bones: both messages, animation 18008, removal and experience in the tick of the click (N618, N622, N626, N630, N634, S86); in a fight animation 18009 (14 December 2026, tick 594, once). Each of those five of N also brought levels, and 10 points with each. The cache keeps points between visits, and not which prayers are on.

## Missing content definitions

Chivalry, Piety, Rigour, Augury, Sanctity, Eclipsed Soul and Divine Rage need quests or rewards and are refused with the game's own text. Protect Item, Protect from Summoning, Retribution, Redemption and Smite need rules we don't have: "Nothing interesting happens." Rapid Renewal is a reward of Daemonheim and says so. Ancient curses, quick prayers, icons above the head, potions, altars in houses, the ectofuntus, cremation. Monsters drop bones only where content says so.

## Remaining uncertainties

- **Drain of the second strength:** the cache has 50 a minute, the wiki 40. The cache counts.
- How the game rounds parts of a tenth; they are kept for the next tick here.
- The recorded player clicked the next bones 4 ticks later each time: whether sooner would do (2 here) is not known. Those of scattering and offering are of older revisions.
- Whether a level adds 10 points or fills them up: they were full every time. Here it adds.
- Rapid Restore works as twice as often.
