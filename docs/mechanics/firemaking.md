# Firemaking

`content/skills/firemaking.ts` (lighting), `content/skills/bonfires.ts` (adding logs). Data: `wiki/fires.json`.

## Implemented mechanics

- **Lighting**, by the option of the logs, with a tinderbox, or logs that lie on the ground. At once the logs go to the ground and the player steps off: west, east, south or north, the first with room. A tick later there is a fire, the player turns to it and gets the experience. It can't fail since 2 December 2026.
- **Who is first** on a tile has the fire; the other's logs stay on the ground. Who leaves in that tick has laid the logs down.
- **No fire** on a tile with a wall, door, fire or other object, nor above the player's level.
- **Thirteen kinds of logs**, each with its own fire (the game's names: `bonfire_oak`) and time. Ashes are left for everyone.
- **Adding logs to a player's fire:** their own experience and ticks per log, 1 to 4% more for everyone with 2 to 5 players at it. Five of the same in a row raise the most life points by `ceil((level + 1) / 2)` thousandths for 6 to 66 minutes; that is saved.
- **The tutorial** differs in its fire: a loc of its own (110942), 119 ticks, no ashes. The lighting itself is the ordinary one; before, the logs vanished and the player stepped aside a tick too late.

## Mathematical test coverage

The specification has no vectors for this skill. `packages/rs3-server/test/gatheringSkills.test.ts`: the recorded ticks of lighting, 200 ticks of burning and the ashes, two players on a tile, a tile with a fire, wrong level, no tinderbox, leaving halfway, 50 and 50.5 experience alone and for two, the boost at 1, 2, 50, 98, 99 and 110, after the fifth log, and after coming back.

## Retail-verified behaviour

| What | Where |
|---|---|
| Logs on the ground, animation 25600 and the step west on one tick | T265 |
| Fire (shape 10, rotation 1), sound 9759 at volume 130, 40 experience, the player faces it | T266 |
| The tutorial's fire is gone after 119 ticks, without ashes | T385 |

## Missing content definitions

- **Ticks per log** on a fire for achey, teak, arctic pine, acadia, mahogany and eucalyptus; how long achey burns. These are refused.
- Eternal magic, blisterwood, cursed, corrupted and protean logs, driftwood, bones; permanent bonfires; incense; bows and the Dwarven army axe as a tinderbox.
- Fire spirits: 1 in 100 logs (wiki Bonfire, revision 37330580), left out because what they give has no known chances.

## Remaining uncertainties

- **How long fires burn.** The wiki's times are "approximate" and say 120 seconds (200 ticks) for ordinary logs; the tutorial's fire lasted 119 ticks. It may be that all fires burn shorter than the page says.
- **More experience on a fire by level:** the wiki says there is a small share per level, without a number. Left out: so these points are a little low.
- Elder logs: 434.3, 444.5 or 450.
- The boost runs on in the game while the player is away; here it waits. Its limit of 750 life points is not applied, as it takes armour to get there.
- The animation for adding logs (24882), and how near the fire must be for `Add to bonfire` (next to it here).
- `Use` on a fire opens the game's window "Choose a tool". Which interface that is was not found; a question in the dialogue box stands in when there is both food and wood.
- Which decorations of the ground are in the way: here none.
