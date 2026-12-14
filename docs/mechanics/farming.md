# Farming

P4, 2026-12-14. `content/skills/farming.ts` registers `patches.ts`; formulas are in `rs3-mechanics/src/farming.ts`. Definitions: `mechanics/saplings.json`, `mechanics/patches.json`, `wiki/crops.json`.

## Implemented mechanics

- 18 seedlings in pots, watering cans, and growth in the backpack and bank, including a saved absence.
- 64 ordinary patch IDs at 401 map placements. Allotments, flowers, herbs, hops, bushes, wood and fruit trees, mushrooms, nightshade, cacti, calquat and spirit trees share one state machine. Several visible objects in an allotment represent the same private patch varbit.
- Rake, compost, Plant through the cache's new make-X menus, seed/sapling on patch, water, cure/prune, Inspect with estimated remaining time, health checks, harvest and Clear. Tools must be in the backpack or on the tool belt.
- 76 supported crops; 12 additional crop rows explicitly refuse planting. The full audit walks 493 compatible crop/patch combinations. Special quest, ecosystem, elder, money and crystal patches outside these enums remain unregistered.
- Growth words come directly from cache enums 84, 87–89, 91, 93–97, 99 and 100. Steps wrap modulo 256. Flag 32 stops growth, including diseased crops: they do not die. Watered crops return to their dry successor. The first stage has the cache's own zero disease threshold.
- Private saved counters retain planting time, crop identity, compost, remaining harvest lives, health checks and regrowth. The player's five-minute phase catches up through growth windows while away or after a stopped server. Login/logout resets the phase. Flower maturity timestamps prevent protection applying retroactively to earlier growth windows.
- The Plant window gets its root menu 17465, its names 17467, the category of the patch, and the patch itself in varp 13844 (`farming_focus_loc`), which client script 7163 compares with what a crop asks for. Choosing a crop of another kind of patch is refused in the window and by the server. The varp is cleared when the window closes.
- Every material of a recipe is taken: Starbloom also needs its battlestaff (1391). Marigold, rosemary and nasturtium give 3 flowers, and 6, 9 and 12 from levels 35, 55 and 65; Starbloom gives 12.
- Raking succeeds in 180 of 255 tries at level 1 and always at level 99; weeds that find no room fall to the ground. A harvest without room stops with a message.
- A fruit tree without fruit can be felled with a hatchet. It becomes the cache's own stump of that tree, which Clear removes, so the patch is free again. The stump as the next form is DERIVED; no logs or experience are given, as no source for them was found. A grown oak, willow, maple, yew or magic tree of a patch cannot be felled yet ("Nothing interesting happens."): felling it belongs to woodcutting, with its logs and experience.
- Who stays online grows with the five-minute timer itself: one that comes some milliseconds before the clock does counts as on time, instead of waiting five minutes more.
- Harvest lives are rolled per pick, not at planting: three plus compost tier for the documented life-based crops, with each crop's published low/high pair. Fixed-yield crops and regrowing bushes, fruit trees and cacti preserve remaining produce. Health XP cannot be claimed twice. Existing unowned patch state is left intact.

## Evidence and verification

States, names, recipes, planting quantities, levels and planting XP: cache pin 20261212. Health enums 85/92/98 take priority over wiki rounding; oak gives 467.3 from the cache rather than the wiki's 467.5. Seed-to-produce enum 17713 supplies item IDs. Menu enums 17468–17480 contain the December planting recipes.

Wiki data was fetched on 2026-12-14; every crop has its seed page revision in `crops.json`. General rules: Farming 37325555; endpoints: Module:SkillUtils/SeedData 36714233; interpolation: Module:Farming harvest chart 37060458; compost XP: Compost 37240697, Supercompost 37240304, Ultracompost 37258136. Raking: Weeds 37240785. Flowers: Farming 37325555, Rosemary seed 37240800, Starbloom flower seed 37264250. Snape grass uses level 34, 30 planting XP and 34 harvest XP, not the old comparison values.

ValthyronRS3/952's two farming TSVs provided leads only. No foreign code or disease rule was used. `tools/build-farming.ts` made it from wiki responses that are not in this repository; `node tools/check-farming.ts` independently checks every registered patch against map placements and all supported compatible chains.

Tests: `rs3-mechanics/test/farming.test.ts`, `rs3-server/test/{farming,patches}.test.ts`. They cover all 88 cache chains, all 76 supported crops through planting/growth/health or harvest, both threshold boundaries, watering, disease/cure, missing tools/seeds, full inventory, private state, regrowth, and saved overnight growth.

The owner-approved picking repair is general: unnamed ground decorations without actions do not intercept loc picks. Empty patches have a real flat model under decorative soil; their server state and Plant/Inspect options were already correct. This rule is DERIVED, implemented in `locScene.ts` and the renderer's loc picking attributes, with no farming IDs or invented hit geometry. Where such a decoration lies on an upper floor that has no ground of its own to draw, it is the floor and stays in picking: without that a click on the platform at 2505,3255 went through to the ground below. `rs3-render/test/picking.test.ts` checks the regression, preserved lighting/roof homes, walls and usable decoration, and hidden morphs.

## Retail verification

No retail farming recording exists here. Browser checks of our server are not CAPTURE_VERIFIED evidence. Animations are selected from modern cache names; the three-tick raking/harvesting rhythm remains DERIVED.

## Missing and uncertain

- Disease roll `<` versus `<=` remains UNRESOLVED; this implementation uses `<` on 0–127. Compost has the documented extra harvest lives and application XP, but **no invented disease-reduction multiplier**. Its disease benefit remains unimplemented. DOCUMENTED by the wiki: 14 % chance of disease with supercompost (revision 37240304) and 7 % with ultracompost (revision 37258136). UNRESOLVED: whether that is per stage or per plant, and the figure for plain compost, which its page does not give.
- New-player pre-grown patches and long-window midnight epoch remain unresolved. Existing varps are not rewritten; the 320/640-minute cycles retain the existing epoch convention.
- Gardener payments are recorded as wiki facts but not wired to gardener NPCs; those files are outside P4 ownership. No protection payment is consumed. Multi-item payments need a complete gardener definition.
- Refused rows: sunchoke, fly trap, butterfly flower, gout tuber, spirit weed, wendlewick, grapevine, reed, godly grapevine, barberry, prickly pear and mourning lily. Each gives its precise missing recipe, yield or special-interaction reason in the data. Generic patch names do not override the special Trollheim/goutweed or potato-only morph lists.
- No weeds regrowth, gardener/leprechaun services, compost bins, plant power configuration, buffs/outfits/achievement immunity, bonus unchecked animals, patch bombs, growth potions, special frames, spirit-tree travel or ordinary tree woodcutting/root collection. Ordinary trees can be grown, checked and cleared.
- Fixed-yield and regrowing crops select the matching part-picked cache morphs. Life-based crops keep their mature form until exhausted. Clearing an existing crop without private planting metadata does not reconstruct its past timer or yield.
