# RS3 combat (basic attacks, no abilities)

Rules as of build 952.1 (current live model, March 2026 onwards: basic attacks on a fixed 3-tick cooldown). Sources:
**[O]** the owner's OpenRS engine (its combat code and `docs/skills/combat.md`, which cite client
scripts), **[C]** checked against our pinned cache, **[W]** RuneScape Wiki data (CC BY-NC-SA 3.0, kept in
`data/rs3/wiki/`), **[I]** inferred.

## 1. Life points

- A player's maximum life points (LP) are 100 × the base Constitution level (TSPS's Hitpoints skill); a new character
  has 1,000 LP [O]. Damage and heals are whole LP.
- Implementation (TSPS `game/rs3/Rs3LifePoints.ts`, patch 0017): LP live in the saved player attribute
  `rs3:lifePoints`; `getHitpoints`/`setHitpoints`/`heal` work in LP; the Hitpoints skill keeps its real level and
  its current level mirrors ceil(LP / 100), so the (still OSRS) orb shows a proportional value. OSRS code that changes
  the Hitpoints level by N moves LP by N × 100 (a restore to full sets full LP). Classic food heals 100 LP per OSRS
  hitpoint (lobster 1,200, shark 2,000, as RS3) [I].
- Regeneration: every 10 ticks, floor(max / 1000) LP (at least 1), unless in combat or damaged in the last 17 ticks [O].

## 2. NPC life points

Not in the cache (OpenRS authors them per NPC). `tools/fetch-wiki-npc-lp.ts` reads the wiki's `infobox_monster` bucket
(fields `id`, `name`, `life_points`, `combat_level`) into `data/rs3/wiki/npc-life-points.json` [W]: 6,387 rows, 6,514
NPC ids (261 ids listed twice with different values: the first is kept). Coverage of our spawns: 32 of 33 attackable
NPC ids (Cow 32644 falls back to another NPC of the same name).

## 3. NPC combat values

From the NPC config params [C, meanings O]: 14 attack ticks (default 4), 26 style (1 melee, 2 ranged, 3 magic), 641/643/965
max hit × 10 for that style, 29/4/3 accuracy for that style (29 the fallback), 2865 armour, 2848 weakness (default 7),
2849–2852 affinities (defaults 90/70/60/50). Combat level: NPC config op 95. Life points: §2. `tools/build-spawns.ts`
writes these as a `combat` block on every spawn with an "Attack" option (148 spawns); the RS3 slice plugin gives those
NPCs a combat definition (attackable, fights back, LP, speed, style, max hit; respawn 50 ticks, death 3 ticks [I]).
Example: goblin 11240, level 2, 550 LP, accuracy 20, max hit 40, armour 120, weak to air.

## 4. Basic attacks (players) and hit chance

- Every 3 ticks, whatever the weapon [O, client script 7436 gives every weapon speed 3].
- Level rating f(L) = floor(L³/1250 + 4L + 40). Weapon tier = the highest t with round(2.5 f(t)) ≤ the weapon's accuracy
  param (3267 melee, 4 ranged, 3 magic) [I: fits OpenRS's enum 7339 note; whip 1,694 → 75, bronze sword 150 → 5].
- Damage AD = floor(2.5F) + floor(9.6 · min(tier, cap) + bonus), F(L) = 145 ln(1 + 0.6L/145)/ln 1.6, with L = Strength,
  Ranged or Magic; two-handed: + floor(1.25F), 14.4 per tier, 1.5 × bonus. Cap: melee the level; ranged the ammo tier
  (ammo param 643 / 96, at least 1; thrown: the weapon tier); magic min(level, the spell's tier: strikes 16/22/28/34,
  bolts 40/45/52/58, blasts 61/64/69/74, waves 80, surges 100). Bonus: worn non-weapon items' damage for the style / 10. [O]
- Roll uniformly in [1.1 AD, 1.3 AD] (melee) or [0.9 AD, 1.1 AD]; 10% critical × (1 + b/100), b = 10 below level 20,
  else min(50, 5 + 5 ⌊L/10⌋) [O].
- Player → NPC: no hit/miss roll; damage × H, H = clamp(affinity × accuracy / (100 × armour), 0, 1), 0 below 1%.
  Accuracy = f(Attack/Ranged/Magic) + weapon accuracy; NPC armour = param 2865 + f(NPC level [I]). Affinity: the
  attack's weakness code (air/water/earth/fire 1–4, stab/slash/crush 5–7, arrow/bolt/thrown 8–10; weapon param 2853,
  default crush 7; spells by element) equal to the NPC's weakness → 2849; same style → 2851; triangle advantage
  (melee > ranged > magic > melee) → 2850; else 2852 [O].
- NPC → player: hit if rand < H with affinity 55, accuracy f(NPC level [I]) + NPC accuracy, player armour = f(Defence)
  + Σ worn armour (param 2870 / 10); then uniform 0..max hit [O].

## 5. Weapon behaviour

Range: item param 13 (shortbow 7, staff 8, longbow 9) — the same param number as OSRS, so TSPS reads it directly; melee 1
[C, O]. Two-handed: TSPS's `isDoubleHanded` (wear slot 3 + 5). Ammunition and rune handling are still TSPS's (OSRS
rules: arrows matched by id, used up one per shot, dropped under the target; Air Strike costs 1 air + 1 mind, an
elemental staff covers its runes) [verified for shortbow + bronze arrows and staff of air + mind runes].

Magic: an RS3 magic weapon (class flag 2827) counts as a staff for autocasting; attacking with one and no spell chosen
sets Air Strike (OSRS "Wind Strike" in TSPS), as RS3's default autocast [O]. Casts are basic attacks every 3 ticks and
give no cast XP (spell param 2891 = 0) [O].

Rules from OSRS that do not apply to RS3 NPCs (TSPS patch 0019):
- TSPS's accuracy roll (an OSRS splash or block): a player's basic attack on an RS3 NPC is always "accurate"; the RS3
  hit chance scales the damage instead.
- OSRS area and plugin attack rules: they are keyed by OSRS map areas and OSRS NPC ids (the Wilderness Slayer Cave
  refuses ids 11238/11240, which are RS3 goblins; an OSRS area polygon on the RS3 field split fights by where a goblin
  stood). Fights with RS3 NPCs skip them; RS3 content can refuse an attack with the `rs3:can-attack` event.
- The OSRS retreat range (follow distance 7): RS3 NPCs use a 16-tile leash from home [O].

## 6. Experience and combat level

- XP per kill [O]: pool = NPC LP / 20; per style, the player's share of the NPC's LP in damage: melee → Attack, Strength,
  Defence (a third each), ranged → Ranged, Defence (half each), magic → Magic, Defence; Constitution 0.33 × pool × share.
  (RS3's XP checkboxes, varp 627, are not modelled: everything is ticked.)
- Combat level (client script 1432 [O]): m = max(Att + Str, 2 Ranged, 2 Magic); (⌊13m/10⌋ + Def + Con + ⌊Prayer/2⌋ + 1)/4
  (Necromancy and Summoning have no TSPS skill). A new character is level 3.

## 7. What replaced this in our own server

§1 to §6 describe the TSPS fork. `packages/rs3-server` follows [mechanics/combat.md](../mechanics/combat.md); where they differ, that page is right. What it corrected here:

- The fitted ability damage with 0.92 to 1.08 is gone. The recorded hits are the ordinary formula with whole numbers: ability damage 41 with the dagger, 76 with bow and bronze arrows, 76 with Air Strike; 110 to 130% for melee and 90 to 110% for the rest.
- The affinity of 55 against players is wrong: it is 60 for who wears nothing (varps 712 to 714, T0), else what is worn decides.
- Constitution gets 0.0165 of the life points per skill point of experience, not a third; the recorded kill at T932 gives 1.2, 1.2 and 0.8.
- Magic does take runes: 15 casts in 100 use up all of them; recorded were 8 of 93.
- The level's part of ability damage is rounded to the nearest, two hands take half as much again of each part, the chance to hit is cut to whole percent and then to whole thousandths, and an NPC's armour takes the Defence level that its param 2865 is worth, not its combat level.
- Hit marks: own hits 133 melee, 136 ranged, 139 magic, 477 necromancy, one more for a critical; others see another number (150, 153, 156, 487). A miss is 482, for others 492.

## 8. Verified (headless, 2026-12-08, in the TSPS fork)

- Melee: fresh character with a bronze sword kills a 550 LP goblin in ~180 ticks; the goblin hits back (0–40); XP
  27.5 pool → Attack/Strength/Defence 9.1 each, Constitution 9.1 (OpenRS's worked example gives the same).
- Ranged: shortbow + bronze arrows from 6 tiles, one arrow per 3 ticks, ~43 damage per shot on the goblin.
- Magic: staff of air + mind runes; Air Strike every 3 ticks, ~18 per cast at level 1, goblin killed in ~100 ticks; XP
  only on the kill: Magic 13.7, Defence 13.7, Constitution 9.1.
- Chasing: from open ground the goblin walks to the player and attacks. The earlier "stops after one step" was a
  safespot (an object between them; NPCs step straight at their target, as in OSRS and RS3).
- Not verified: dual wield, aggression, RS3 rune costs and the 15% arrow break.
