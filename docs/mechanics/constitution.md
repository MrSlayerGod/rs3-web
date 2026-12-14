# Constitution

`rs3-mechanics/src/life.ts`, `combat/recovery.ts`, `combat/hits.ts`, `content/skills/constitution.ts`; a death: `rs3-mechanics/src/death.ts`, `content/death/`.

## Implemented mechanics

- 100 life points a level, and what is worn (item param 1326) or a bonfire adds. Who gains a level gets its points, but not while they lie dead: only waking gives the dead life.
- A thousandth of the most, rounded down, comes back every 10 ticks, also in a fight; every 5 with Rapid Heal.
- Food: everything with the option Eat, for what the cache says (param 963), divided over its bites (param 2970: cakes 3, pies and pizzas 2). 3 ticks until the next, 1 for pies; 3% adrenaline in a fight, but none for karambwan and blubber jellyfish. Animation, sound, both messages, the number beside a heart and the life bar as recorded; message and number say what was really given back. Eating does not end the fight.
- Experience of 0.0165 for each life point of what is killed.

### A death

1. **5 ticks on the ground**, with cry, jingle and the animation of the style of the blow; nothing can be done. Who leaves then, or whose server stops, has died all the same: they wake at their next visit.
2. **Waking**, all in one tick: full life and prayer points, levels as they were, everything off that went on. Where: what a quest says (`game.safeDeath`: that costs nothing; in the tutorial its island, or its mine), else **Death's office** the first time and whenever something was lost, else Lumbridge.
3. **What is lost:** the three dearest stacks stay, and everything with item param 1397 (`protect_on_death`: beginner's goods, bones, logs and most of what cannot be traded). Worth is the cache's value, as we have no market with prices. The coins in the pouch always stay.
4. **Death holds the rest** for good: 47 slots, container 676. Dying again moves what is still there to the overflow (50 slots, container 930); what finds no room there goes to the bank.
5. **The gravestone** (NPC 6565) stands where they fell from when they leave the office, 175 ticks by the clock on the wall, so also while they are away. "Inspect" gives everything back that fits into the backpack, for nothing. Only its owner sees it. Window 1483 counts down.
6. **Reclaiming** at Death ("Reclaim items", window 1626): a thousandth of the worth of each stack and at least 100 coins, a hundredth from the overflow, where single things can also be fetched or destroyed; that goes to the bank, as the window says. The button beside the worn things shows what a death would cost now.
7. **The way out** is the hourglass: window 720 asks where to. Talking to Death first is not needed. The hourglasses of the world lead in.

The things are in one place at any time, with the player or with Death, and both are saved together; a gravestone holds nothing itself. So no disconnect, second death or server stop can lose or double them.

## Mathematical test coverage

The specification's vectors for life points and regeneration. `prayers.test.ts`: lobster, too soon, a cake in three bites, 4 and 8 regenerations in 40 ticks, also right after a wound, also in a fight. `recordedRepairs.test.ts`: what is seen and heard of eating. `deaths.test.ts`: the recorded death with the talk and the way back; leaving or a stopped server in each of 13 ticks; 60 deaths with whatever backpack, after which everything is there once. `rs3-mechanics/test/death.test.ts`: what is lost, and the fees.

## Retail-verified behaviour

1,000 at level 10 (varp 13537, T0); 0.8 experience for 50 life points (T932). Eating in a fight (K451 bread, K464 shrimps, L353 and L616 sharks): all in the tick of the click, "You eat the bread.", the life points, "It restores 200 life points.", animation 18002, sound 25052, mark 143 with the same number, the life bar, and 30 of 1000 adrenaline less. Outside a fight it is animation 18001 (V2857, V2863, V3521, V3524; V is a tick of 14 December 2026). A shark of 2,000 that only had 1,819 to fill says 1,819, in the message and on the mark (V2863); in all 25 meals the two are the same.

The death of 13 December 2026 (D is its tick):

| What | Where |
|---|---|
| Falls at D154, wakes at D159 with message, full life, varp 10744 and varbit 29950 | D154 to D159 |
| The office is map square 6,10: arrival at 414,651 facing north, music 6656 and the camera two ticks later | D159, D161 |
| Death is NPC 27301 for who has varbit 1682 off, 27299 after; one talks to him from 414,674, before his desk; his dog at 417,681 | D180 to D214 |
| The hourglass: face, then animation 23603, varp 7618 = 16, script 10890 with ten pairs of texts, window 720 in 1477:781 | D219, D220 |
| "Lumbridge": music off and fade, 3221,3219 two ticks later, clear again after 4, its music after 6 | D222 to D230 |
| Nothing was lost: 9 of 10 stacks had param 1397, the tenth was among the three dearest | D159 |

## Missing content definitions

Drinks and potions; what some food does besides (boosts of pies, healing above the most, more over time); resting; the Constitution book (Regenerate, Sacrifice and others).

## Remaining uncertainties

- Eating with nothing missing was never recorded: here the food goes, with only the first message. That others see mark 160 for 143 goes by its name in the cache (`heal_splat_other_parent`).
- **Food heals fully at every level.** The specification's limits by level are older: the wiki says they went on 2 March 2026 (page Food, revision 37298265).
- **A death.** UNRESOLVED, with the choice that loses least:
  - No grave, fee or overflow was ever recorded. Their rules are the wiki's ("Death (mechanic)" revision 37293261, "Gravestone" revision 37283588) and the windows' own scripts. The text of window 1626 says the same of fees, protected and always-kept things, and that the overflow goes back to the bank. Param 1397 as "always kept" fits the one recorded death.
  - **What is dearest.** The live game goes by market prices, which no file here has. The cache gives many things that are traded the value 1, as rune armour, so these are lost before a lobster, and cost the least fee.
  - The live game destroys what the overflow has no room for; here it goes to the bank. When a gravestone collapses, Death keeps its things without a time limit.
  - Places to wake besides Lumbridge need visits or quests; the recorded player had none, so the hourglass offers only this one.
  - What Protect Item and the like add to the three stacks, better gravestones, blessing those of others, deaths in the Wilderness.
  - Other people in the office: here nobody sees or hears anybody there, as each has one of their own in the live game.
