# Rituals

Part of [Necromancy](necromancy.md). What a site does is `packages/rs3-server/src/rituals.ts`; what is clicked there, and the window to choose, is `content/skills/rituals.ts`.

## Where it all comes from

| What | Where |
|---|---|
| Rituals | Table 235 of the cache: name, ticks, level, wear, tier, the words, experience in tenths; its foci as `[item, amount, state of the pedestal]`, its glyphs as `[NPC, count]` |
| Components (glyphs, light sources) | Table 236: the NPC a spot shows and its value, whole and used up; the item in the "make" window names its row with param 8945 |
| The site | Row 7700 of table 234: the pedestal. The client finds the spots by varbits 53899 to 53919, as morphs of the NPCs 30501 to 30511 (glyphs) and 30512 to 30521 (lights); durability is 53920 to 53940, the pedestal 53898 |
| What a light source costs, how many are needed | Recipes of items 55246 to 55248, for the quest's materials; script 17527: 4, 6 or 10 by the tier |

A site is nothing but these variables of the player. `siteOf(player)` can be made anew at any time, two players never share anything, and a quest must not keep a state of its own beside it.

## Using it

```ts
const site = siteOf(player);
site.open(); site.close();               // its windows: 1661 with 1223, and 1171 with 1225. Again and again, from any state
await site.clear(spot);                  // spot: the NPC's id, 30501 to 30521. false: refused, and the player knows why
await site.place(spot, component);       // a row of table 236
await site.repair(spot);
site.choose(ritual, state?);             // a row of table 235; null takes the focus off again
await site.perform();                    // "done" or "stopped", from where the player stands
site.spot(spot); site.ritual; site.performing; site.missing();
await chooseRitual(player); await chooseComponent(player, spot);   // the windows, from content/skills/rituals.ts

rituals.rules = (player) => inThisStep(player) ? {
  recipes: [MAKESHIFT],                  // what can be chosen; with it the materials of the quest can be worked with
  free: true,                            // nothing is needed or taken
  refuses: (what) => "Not now." ,        // or true: refused, and the quest says so itself
  on: (event) => {},                     // cleared, placed, repaired, chosen, performed, stopped
  pays: (what, tenths) => true,          // whether a repair or a step of a ritual gives its XP; `tenths`: what this go comes to with it
} : undefined;
```

`clear`, `place`, `repair` and `perform` wait, so they run in a script of the player: a handler, or `player.start`. `on` is called when the thing has happened and before the script goes on, so it must not wait; let the quest's script wait for what it sets.

Without `rules` a site opens to whoever has done Necromancy!, in the room x 1026 to 1050, y 1764 to 1786, plane 1 [I: only the south side, y 1764, was seen]. In a copy of the room nothing opens by itself: the quest calls `open`, and the copy needs the NPCs 30501 to 30521.

## Implemented mechanics

- The makeshift communion and all it needs: sweeping (2 ticks), the candle (1 XP, one candle), the glyphs Elemental I and Commune I (10 XP, 3 and 4 ink), each in 3 ticks and good for 6 rituals; repairing for the same price and experience.
- Performing: 20 steps of 2 ticks with 0.5 XP each, the rest of the 100 with the end at tick 41, four words over the head. 10% of a ritual's experience is spread over its steps, rounded down to a tenth.
- The window says it also gives a soul and 3 ectoplasm. The recorded one gave neither: nothing came to the backpack, and the well still had 0 souls at T1802. So it gives none here either.
- The used-up components stay and can be repaired. A ritual takes whole ones before used-up ones.
- Every other ritual is in the window and refuses by level, or with "not yet"; so do the ordinary inks and candles.
- Broken off, also by leaving: the components wear by one and the focus is gone, once (wiki "Rituals").

## Retail-verified behaviour

Variables, scripts, sounds, animations, graphics, times and experience: recording R13, T1375 to T1667, T2170 and T2259. `rituals.test.ts` checks 34 XP for the site and 100 for the ritual, 5 tenths a step.

## Missing content definitions

Disturbances, soul attraction, alteration glyphs, multipliers, all rituals but one, the ordinary components, the mounds of levels 60 and 90 (the client shows them closed), "Repair all" and "Clear site", taking a component away, the focus storage and the ritual chest, the question before quitting, the Ungael site.

## Remaining uncertainties

UNRESOLVED:

- Where exactly the windows close when one walks out; seen were only the opening at y 1764 and the closing of the quest's copy.
- Whether one may walk about during a ritual ("Continue ritual" of the platform hints at it). Here every click that moves the player breaks it off.
- What the live client sends for a radio button of the window 1224, and whether the row it opens on is always the first. Here: `if_button` on 1224:24 with the number of the focus as item, as its events 0 to 100 allow.
- Whether a checkbox ticks itself in the live client: no script of the window 1224 draws the tick after a click, so the server runs its 17788 again.
- The glow of a used-up light source (none here); that of a used-up glyph is 7927.
- The words of every message: ours. The question before repairing has its box "Don't show this again" drawn, but not heard (`content/confirm.ts`).
