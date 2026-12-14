# RS3 Gameplay Mechanics Specification

**Project:** RS3 TSPS — server-side gameplay reconstruction  
**Document version:** 1.0 · 12 December 2026  
**Target:** modern RS3, including the March 2026 combat changes; exact target cache/build must be pinned by the implementer.  
**Purpose:** implement general-purpose gameplay mechanics independently of tutorial packet sequences.

## 0. Implementation contract

This is an engineering specification, not a complete dump of the original server. It covers the numerical foundations of the skills currently implemented or discussed (Mining, Smithing, smelting, Fishing, Woodcutting, Cooking and Combat), plus reusable mechanics for other skills.

Confidence labels:

| Label | Meaning |
|---|---|
| `DOCUMENTED` | A published mechanic or numerical rule; not independently verified against the target game build in this work. |
| `DERIVED` | A mathematical consequence of documented inputs, or an explicitly identified engineering reconstruction. |
| `UNRESOLVED` | Insufficient or conflicting information; must not be presented as verified retail behaviour. |
| `CAPTURE_VERIFIED` | Reserved for actual target-build observations with evidence attached. No rule is assigned this label by this document. |

**Non-negotiable:** use real game ticks, real item/actor definitions and revision-scoped gameplay data. Do not adjust global formulas to make Tutorial Island pass. Do not treat successful compilation, internal consistency or passing formula tests as evidence of retail parity. Keep tutorial overrides separate from normal mechanics.

### 0.1 Numeric conventions

- One game tick = **600 ms** (nominal); 6,000 ticks per hour. Use the existing authoritative server tick scheduler rather than wall-clock timers for gameplay actions.
- `floor(x)` rounds toward negative infinity, not toward zero. For integer division involving negative operands, use explicit mathematical floor division when specified.
- Percentages are labelled explicitly: `90% = 0.90`. Affinity and damage-potential values in percent units must not be mistaken for fractions.
- Preserve fractional XP and progress where necessary. Prefer scaled integers or exact rational arithmetic for testable calculations. The internal precision and final truncation points must be verified; display rounding is not necessarily storage rounding.
- Inject the RNG. Unit tests should be able to select specific rolls; statistical tests should use a deterministic seed and many independent samples.
- Distinguish base skill level, visible current level, invisible bonuses and level requirements. Their uses are mechanic-specific.
- Every definition must be associated with an applicable game revision; provide overrides rather than globally editing shared constants for historical content.

### 0.2 Core data and service boundaries

Suggested interfaces (adapt these to the existing codebase rather than introducing a parallel engine):

```text
SkillExperienceService      level curve, XP awards, level change events
SkillingChanceService       interpolation, modifier stages, ordered reward rolls
ActionScheduler             tick cadence, interrupt/resume, lifecycle
InventoryTransaction        atomic consumption, rewards, storage routing
GatheringProgressService    per-player progress and resource state
ProductionService          recipe validation, consumption, partial products
EquipmentStatService        effective weapon/tool statistics, equipment modifiers
CombatStatService           damage basis, accuracy, defence, critical strikes
CombatActionService         ability selection, cooldowns, adrenaline, hits
EffectService               perks, prayers, temporary buffs, timed effects
ContentDefinitions          revision-aware recipes, NPCs, resources, abilities
```

Keep gateway/network encoding separate from the authoritative simulation. Client definitions are valuable for identifiers, presentation and parameters, but their existence does not prove a server-side rule.

---

## 1. Experience and levels

### 1.1 Standard experience curve (`DOCUMENTED`)

For level `L >= 1`:

```text
XP(L) = floor(sum(floor(n + 300 * 2^(n/7)), n=1..L-1) / 4)
```

Use the exact curve, not a fitted exponential. `XP(1) = 0`. Given stored experience, the virtual level is the greatest `L` satisfying `XP(L) <= experience`. Restrict usable level using the skill's revision-specific level cap; virtual levels do not automatically unlock content.

| Level | Minimum XP |
|---:|---:|
| 2 | 83 |
| 10 | 1,154 |
| 30 | 13,363 |
| 50 | 101,333 |
| 99 | 13,034,431 |
| 110 | 38,737,661 |
| 120 | 104,273,167 |

Standard maximum stored XP per skill is 200,000,000. Invention is an elite skill with a different curve: use a separate validated XP table, not the standard formula. Do not infer the effective level cap of any skill from this curve alone.

### 1.2 XP awards

A general recipe or action can have a base XP quantity and a list of qualified modifiers. Do not assume that all modifiers multiply together or apply to all skills. The effect definition must specify its stage, restrictions and cap.

`UNRESOLVED`: exact internal XP precision and modifier stacking/rounding order for all content. Record raw awarded XP in tests and compare to observed cumulative XP, not just visually rounded drops.

---

## 2. Shared skilling probability (`stat_random`)

### 2.1 Interpolation (`DOCUMENTED`)

For endpoints `lo` at level 1 and `hi` at level 99, and current effective level `L`:

```text
raw = lo + floor((hi - lo) * (L - 1) / 98)
```

Allow extrapolation above level 99; some endpoints can be negative. Requirements are checked independently of the chance calculation.

The high-resolution model scales the interpolated result before applying late modifiers:

```text
N = 2_550_001
threshold = floor(10_000 * raw * lateMultiplier)
p = clamp(threshold / N, 0, 1)
```

`DERIVED` implementation consistent with this probability expression: draw an integer `r` uniformly from `[0, N)`; return `r < clamp(threshold, 0, N)`. This is a candidate RNG boundary, not a capture-established description of the server's RNG.

**Revision caveat:** older descriptions for individual activities use a denominator of 256 and a coarse 0–255 roll. They also disagree about `<` versus `<=`. Modern woodcutting can scale endpoints before interpolation. Do not silently conflate those variants. Implement an explicit probability profile with endpoint scale, RNG domain, comparison and modifier stages. Verify each skill's profile on the target build. The examples below use the high-resolution model unless noted.

```text
coarseProbability = clamp(raw / 256, 0, 1)  // legacy calculation, not universal
```

### 2.2 Modifier stages

1. Apply visible level changes to `L`.
2. Apply activity-specific early endpoint modifiers (including their rounding).
3. Interpolate using the selected endpoint precision/profile.
4. Apply activity-specific late chance multipliers.
5. Saturate and roll.

Some documented effects are described differently across individual skill calculations and the shared probability model. In particular, do not implement Ring of Whispers or skillchompas simultaneously as early and late boosts without evidence. Modifier order must be a data property, not hardcoded across all skills.

### 2.3 Ordered reward rolls (`DOCUMENTED` / `DERIVED`)

For independent conditional rolls evaluated in order with probabilities `p[0] ... p[n-1]`, after filtering ineligible outcomes:

```text
P(reward[i]) = p[i] * product(1 - p[j], j < i)
P(no_reward) = product(1 - p[j], j = 0..n-1)
```

Stop after the first success. Do not normalize the conditional probabilities into a weighted drop table; doing so changes the probability of no reward.

Expected unboosted reward XP per hour (assuming every scheduled attempt occurs):

```text
attemptsPerHour = 6000 / actionTicks
expectedXPPerHour = attemptsPerHour * sum(P(reward[i]) * xp[i])
```

This is a test oracle for simple gathering, not a promise of actual XP/hour in the presence of movement, depletion, idle time or banking.

---

## 3. Mining — progress, not traditional success rolls

### 3.1 Damage (`DOCUMENTED`)

Ordinary post-rework ore rocks use damage accumulation. A swing is scheduled every 4 ticks.

```text
hardnessPenalty = min(0, pickaxe.penetration - rock.hardness)
baseDamage = effectiveMining + floor(effectiveStrength / 10)
           + pickaxeDamageRoll + criticalBonus + hardnessPenalty
```

`pickaxeDamageRoll` lies between the tool's minimum and maximum damage; inclusive endpoints are a reasonable candidate requiring validation. Critical bonus is zero on a noncritical swing. Visible and applicable invisible Mining/Strength boosts contribute to this calculation. Over-tier penetration gives no additional positive damage bonus.

Do not use the player's chance to mine an ore as the primary model. Ordinary rocks can be mined simultaneously by multiple players and do not exhaust after a number of ores.

### 3.2 Stamina (`DOCUMENTED`)

Unlocks at Mining 15. Maximum stamina = the base from the table plus effective visible Agility level.

| Mining level from | Base stamina |
|---:|---:|
| 15 | 30 |
| 19 | 40 |
| 26 | 50 |
| 33 | 60 |
| 46 | 70 |
| 57 | 80 |
| 67 | 90 |
| 71 | 100 |
| 88 | 110 |

Clicking the rock restores full stamina. Each swing consumes 10 stamina.

| State at the swing | Damage multiplier |
|---|---:|
| Before stamina unlock | 1.00 (no stamina penalty) |
| Full | 1.00 |
| Positive but below maximum | 0.90 |
| Zero | 0.20 |

Use the pre-drain stamina state as the baseline implementation; confirm exact phase order against captures. `max(0, stamina - 10)` prevents negative stamina. Repeated interaction should refill stamina without introducing an unintended second mining action or resetting resource progress.

### 3.3 Critical swings (`DOCUMENTED`)

Base chance: 10% at level 1, 15% from level 59, 20% from level 85. Rock-specific skill milestones add 5 or 10 percentage points, using the highest applicable tier for that rock, not summing the two thresholds. Perks and other effects can add further changes.

| Rock | +5 points at | +10 points at |
|---|---:|---:|
| Copper / tin | 2 | 8 |
| Iron | 12 | — |
| Coal | 25 | — |
| Mithril | 31 | 35 |
| Adamantite / luminite | 45 | 48 |
| Runite | 56 | 58 |
| Orichalcite | 64 | — |
| Necrite | 75 | — |
| Banite | 81 | — |
| Light / dark animica | 91 | 97 |

Non-core rocks need their own flags; do not apply the core-ore milestones to every rock.

Critical bonus is a cumulative milestone lookup, not a percentage of rolled damage:

```text
levels = [1,3,9,11,17,22,24,32,34,43,44,52,59,61,65,74,79,84,87,99,105]
bonus  = [5,10,15,20,25,30,35,40,45,50,55,60,65,70,75,80,85,90,95,100,105]
```

Use the bonus corresponding to the greatest reached milestone. Check whether these unlock thresholds use base or boosted level before claiming boost parity.

### 3.4 Rockertunities (`DOCUMENTED`)

A player-specific highlighted rock of the same type can appear within six squares of the current rock. It cannot be the current rock. Consuming it grants a one-swing multiplier (base 4×; rock-specific level unlocks can raise it to 5× or 6×). Certain equipment adds further multiplier points. On that swing replace the normal random tool damage with the floored average damage. Critical bonus also benefits from the rockertunity multiplier.

After consumption, the cooldown is 24–36 seconds (40–60 ticks); precise RNG and bounds need testing. Progress is retained when changing to another rock of the same resource type. Non-core resources can use different rules or have no rockertunities.

### 3.5 Progress and XP (`DOCUMENTED`, with unresolved details)

```text
swingDamage = baseDamage * staminaMultiplier * applicableRockertunityMultiplier
progressIncrement = min(rock.durability, nonnegativeSwingDamage)
progress = progress + progressIncrement
if progress >= rock.durability:
    grant one ore
    progress = progress - rock.durability

baseXPPerSwing = damageForXP * rock.xpMultiplier * 0.4
```

Even an ordinary swing without an ore reward earns XP. Excess progress carries over within the resource type. Cap a single ordinary swing's ore-progress contribution at one rock durability; additional ore procs are separate effects.

`UNRESOLVED`: whether XP uses pre-cap or post-cap damage in each case, minimum damage when hardness overwhelms the base value, fractional storage, and the precise order of all multipliers. Keep these questions separate; do not accidentally apply the cap to XP merely because it applies to ore progress.

Seed values for implementation and tests (not an exhaustive resource catalogue):

| Resource | Durability (where established here) | Hardness (where established here) | XP multiplier |
|---|---:|---:|---:|
| Copper / tin | 40 (copper) | 0 (copper) | 0.66 |
| Iron | — | — | 0.68 |
| Coal | — | — | 0.70 |
| Mithril | 240 | 30 | 0.72 |
| Adamantite / luminite | — | — | 0.74 |
| Runite | — | — | 0.76 |
| Orichalcite / drakolith | — | — | 0.78 |
| Necrite / phasmatite | — | — | 0.80 |
| Banite | — | — | 0.82 |
| Animica | — | — | 0.84 |
| Selected higher-tier rocks | — | — | 0.86 |

| Pickaxe | Damage range | Penetration |
|---|---:|---:|
| Bronze | 3–7 | 0 |
| Mithril | 15–45 | 30 |

Do not infer missing rock or tool stats from tier. Populate actual definitions, including upgrades and nonstandard tools.

### 3.6 Deterministic examples

Mining 30, Strength 30, mithril rock, full stamina, no crit:

- Bronze pickaxe: `30 + 3 + [3..7] - 30 = 6..10`.
- Mithril pickaxe: `30 + 3 + [15..45] = 48..78`.
- With a fixed roll of 27: damage 60; partial stamina 54; empty stamina 12.
- XP for damage 60 on mithril: `60 × 0.72 × 0.4 = 17.28` before display rounding.
- Mining 30, Agility 1: maximum stamina 51, requiring six swings to reach zero.
- Starting progress 220, gain 60 on a 240-durability rock: one ore and 40 remaining progress.

---

## 4. Fishing

Fishing is a probability-based gathering activity. Define spot interactions by fishing method, equipment and ordered eligible rewards.

### 4.1 Standard action cadence (`DOCUMENTED`)

- Common fishing spots: 4 ticks per attempt.
- Cavefish, rocktail, lava eel, monkfish, tuna/swordfish and shark/great white shark: 5 ticks per attempt in the documented standard mechanics.
- Special spots may override the cadence. Confirm initial delay, bait consumption timing and interruption rules separately.

Each reward has its own `requiredLevel`, `lowChance`, `highChance`, `baseXP`, `method`, and explicit roll order. The shared probability engine handles the roll. Tool bonuses affect endpoints or the late chance stage depending on the effect and revision.

### 4.2 Starter spot definitions (`DOCUMENTED`)

| Reward | Method | Level | Low | High | XP |
|---|---|---:|---:|---:|---:|
| Crayfish | Cage | 1 | 200 | 256 | 10 |
| Anchovy | Net | 15 | 24 | 128 | 40 |
| Shrimp | Net | 1 | 48 | 256 | 10 |
| Herring | Bait | 10 | 24 | 128 | 30 |
| Sardine | Bait | 5 | 32 | 192 | 20 |
| Salmon | Lure | 30 | 16 | 96 | 70 |
| Trout | Lure | 20 | 32 | 192 | 50 |
| Pike | Bait (freshwater) | 25 | 16 | 96 | 60 |

Anchovy is attempted before shrimp on the net interaction; herring before sardine on the corresponding bait interaction; salmon before trout when luring. Level requirements and other eligibility are checked before the roll. Do not combine unrelated fishing methods merely because they share a spot NPC.

### 4.3 Example at Fishing 50

`rawAnchovy = 76`, `rawShrimp = 152`, `rawCrayfish = 228`.

| Outcome | Coarse 256 model | High-resolution model |
|---|---:|---:|
| Anchovy | 29.6875% | 29.8039% |
| Shrimp (conditional on failed anchovy roll) | 41.7480% overall | 41.8424% overall |
| Nothing | 28.5645% | 28.3537% |

Both columns are mathematical oracles for the specified profiles, not observations. Test the correct profile independently instead of fitting results to these rounded percentages.

### 4.4 Endpoint modifiers (partial)

Some documented implementations apply a high-endpoint multiplier then floor, potentially more than once. Honed rank `r` is described as applying `ceil(endpoint × (1 + 0.02r))` to both endpoints. A documented invisible familiar bonus model uses:

```text
endpointAddition = floor(familiarBoost * floor(10*(high-low)/98) / 10)
```

Apply the addition to both endpoints. The exact sequence with other modifiers is unresolved; verify against the revision. Do not retain obsolete aura effects after the 2026 aura changes. Tool, outfit, familiar and spot-specific data need an explicit versioned table.

---

## 5. Woodcutting

### 5.1 Success endpoints (`DOCUMENTED`, exact rounding unresolved)

Each tree type has a base chop parameter `C`, scaling ratio `R` and each hatchet has power `P` (bronze power 100).

```text
low = C + (C / 2) * (P - 100) / 100
    = C * (P + 100) / 200
high = low * R
```

A common tree ratio is 3.125, but use each tree's actual definition. Interpolate the endpoints via Section 2; retain the modern precision for woodcutting before flooring. Exact intermediate rounding and endpoint scales must be established, not guessed from the old coarse algorithm.

Example with `C=6`, `P=700`, `R=3.125` yields `low=24`, `high=75`. With coarse endpoint interpolation and Woodcutting 75, raw value is 62. Do not substitute power 700 for a real tool with a different power statistic. The example uses explicit inputs, not an asserted current dragon-hatchet definition.

Standard attempts are 4 ticks apart. XP is awarded on successful log gathering; resolve additional-log and resource-destruction effects separately.

### 5.2 Tree depletion (`DOCUMENTED`)

For ordinary tree types, after a successful log roll, perform a separate tree-felling roll using a 256-outcome probability. Depletion prevention effects are evaluated when the tree would otherwise fall.

| Tree group | Fell numerator / 256 |
|---|---:|
| Ordinary tree | 96 |
| Oak, willow, teak, maple, yew, magic (standard forms) | 32 |
| Blisterwood / bloodwood | 64 |
| Bamboo tree | 8 |
| Elder / eternal magic | 0 (special mechanics) |

If depleted, change the shared world object to its stump and schedule the resource-specific respawn. A zero value does not mean that special trees are inexhaustible: they can have separate per-player cooldown or timed mechanics. Do not import OSRS tree timers wholesale.

`UNRESOLVED`: complete tree/hatchet definitions, current modifier values and ordering, respawn intervals, special resource behaviour, and exact endpoint precision. Gather these as content data rather than altering the general engine.

---

## 6. Smithing — heat and unfinished-item progress

### 6.1 Heat capacity and recovery (`DOCUMENTED`)

```text
baseMaxHeat = 300 + 3*effectiveSmithing + 3*effectiveFiremaking
maxHeat = baseMaxHeat + materialHeatBonus
baseHeatPerTick = 50 + floor((effectiveSmithing + effectiveFiremaking)/2)
```

At level 1 in both skills: max heat 306, heat recovery 51/tick. At 110 in both: base max heat 960, base recovery 160/tick. Visible boosts apply.

Material bonuses are discrete unlocks, not an extrapolation from metal tier. Material-specific milestones also unlock starting at full heat and faster reheating (ordinary 6-tick cycle, then 4 and 2 at the respective unlocks). Exact tick arithmetic for boosted heating and material capacity needs validation. Superheat Item can restore about one-third of the heat cap over 2 ticks without stopping smithing.

### 6.2 Heat-dependent progress (`DOCUMENTED`)

Each normal hammer strike occurs every 2 ticks. It consumes 10 heat, not 10% of the heat bar. The standard base progress is 10, plus applicable additive improvements.

| Heat band (using unbonused heat cap) | Progress multiplier |
|---|---:|
| Above 66% | 2.0 |
| Above 33%, up to high band | 1.6 |
| Positive, up to medium band | 1.3 |
| Zero | 1.0 |

The extra material heat capacity extends the time spent at each band; do not recalculate thresholds from the increased cap. Exact inclusive boundary and integer threshold rounding need testing. A reasonable implementation hypothesis is to evaluate heat before deducting the current strike's heat.

```text
baseProgress = 10 + metalMilestoneBonus + additiveEffects
strikeProgress = baseProgress * heatMultiplier * applicableProgressProc
heat = max(0, heat - 10)
```

A normal strike with no additional effects gives 20, 16, 13 or 10 progress depending on heat. Do not turn chance-based double-progress effects into a constant average multiplier in the game engine. Some effects change the heat deduction itself; those should be separate effect definitions.

### 6.3 Material data (`DOCUMENTED`)

Progress and XP for ordinary base items, per bar:

| Metal | Base level | Base progress | Smithing XP (forging only) | +1 base progress unlock |
|---|---:|---:|---:|---:|
| Bronze | 1 | 100 | 15 | 8 |
| Iron | 10 | 200 | 40 | 13 |
| Steel | 20 | 300 | 75 | 25 |
| Mithril | 30 | 400 | 120 | 34 |
| Adamant | 40 | 500 | 170 | 49 |
| Rune | 50 | 600 | 240 | 51 |
| Orikalkum | 60 | 700 | 350 | 68 |
| Necronium | 70 | 800 | 500 | 72 |
| Bane | 80 | 900 | 700 | 83 |
| Elder rune | 90 | 1,000 | 1,000 | 99 |
| Primal | 100 | 1,100 | 1,400 | 105 |

For base items, required progress and total ordinary forging XP scale with the number of bars. Upgrade and burial recipes have their own progress and XP budgets; they are not simply the base item with a higher tier. Keep each upgrade stage explicit, including consumed previous item, additional bars, XP and progress. Do not reuse the base formula for Masterwork and other special equipment.

### 6.4 Material heat unlocks (starter content)

| Metal | Faster heat (4 ticks) | Fastest heat (2 ticks) | Start at full heat | +50 capacity | +100 capacity |
|---|---:|---:|---:|---:|---:|
| Bronze | 3 | 7 | 6 | 4 | — |
| Iron | 12 | 18 | 16 | 11 | 15 |
| Steel | 22 | 26 | 28 | 24 | 29 |
| Mithril | 35 | 39 | 36 | 32 | 33 |
| Rune | 54 | 58 | 59 | 52 | 55 |
| Elder rune | 93 | 96 | 98 | 95 | 97 |

Store these as material parameters, including exceptions for special recipes.

### 6.5 XP distribution (`DERIVED` baseline)

For an ordinary base item, the total unboosted XP budget is `barCount × xpPerBar`. XP is distributed during forging, not exclusively on completion.

A progress-proportional baseline for the cumulative XP award is:

```text
cumulativeTargetXP = totalRecipeXP * min(progress, requiredProgress) / requiredProgress
xpThisStrike = cumulativeTargetXP - previouslyAwardedBaseXP
```

For a single bronze bar, progress 20 of 100 corresponds to 3 XP; for a single mithril bar, progress 20 of 400 corresponds to 6 XP. These agree with high-heat example values. The exact XP award when the final strike overshoots, proc-driven progress changes, fractional rounding and burial exceptions must still be verified. Some descriptions of per-strike XP disagree about their assumed progress, so do not mark the baseline capture-verified.

### 6.6 Persistent unfinished items

Maintain recipe ID, consumed inputs, accumulated progress, current heat, and relevant recipe state. Cancelling an action is not the same as discarding the unfinished item. Reheating must not reset its progress. Complete atomically, removing the unfinished item exactly once and granting the finished product. The exact serialization, inventory requirements and reconnect behaviour are protocol/content investigations.

---

## 7. Smelting and Cooking

### 7.1 Smelting (`DOCUMENTED` starter recipes)

Unlike forging, ordinary smelting uses a recipe and fixed base XP; do not use the anvil heat/progress engine for it.

| Output | Required level | Inputs per output | XP |
|---|---:|---|---:|
| Bronze bar | 1 | 1 copper ore + 1 tin ore | 1 |
| Iron bar | 10 | 2 iron ore | 2 |
| Steel bar | 20 | 1 iron ore + 1 coal | 3 |
| Silver bar | 20 | 1 silver ore | 3 |

Do not use the older single-ore iron smelting success mechanic. Smelting recipes need explicit input counts, output count, eligibility, timing, XP and exceptions such as special equipment or storage routing. Initial delay and per-bar timing are not established in this specification.

### 7.2 Cooking success (`DOCUMENTED`)

Each food/facility/equipment combination has its own probability endpoints and overrides. Use the shared skilling chance service for food that can burn. Do not use a fixed chance or a linear rule derived only from the unlock and no-burn levels.

```text
pCook = stat_random(effectiveCooking, recipe.lowChance, recipe.highChance, modifiers)
if success: consume raw food; grant cooked item; award recipe XP
else: consume raw food; grant burnt output; no ordinary cooking XP
```

Guaranteed success may follow the applicable no-burn threshold or equipment effect. Cooking gauntlets and some special ranges modify endpoints for supported foods. Post-roll rescue effects may prevent an otherwise burnt result; apply them at their actual stage.

Starter recipe: raw shrimp → cooked shrimp or burnt shrimp; level 1; four ticks; 30 base XP on success; ordinary no-burn threshold level 34, with some facility exceptions. The recipe's exact chance endpoints are not established here. Do not invent them by assuming success starts at 0% or reaches exactly 100% on level 34.

Recipes for Crafting, Fletching, Herblore, basic Construction, and many Prayer activities should share the same transaction/scheduler foundations, but each still requires its own inputs, outputs, XP, unlocks and timing. Special stochastic actions such as potion ingredient-saving or gem crushing need explicit effect rules.

---

## 8. Modern combat — March 2026 baseline

The damage equations in this section target the post-modernisation rules. Do not use a historical RS3 private server's combat implementation as authoritative for this build. Ability data can change on later balance patches.

### 8.1 Combat level (`DOCUMENTED`)

Use permanent skill levels for the displayed combat-level calculation:

```text
style = max(Attack + Strength, 2*Magic, 2*Ranged, 2*Necromancy)
combatLevel = floor((1.3*style + Defence + Constitution
                + floor(Prayer/2) + floor(Summoning/2))/4)
```

With all relevant levels 99, combat level = 138. With the strongest offensive style at 120 and Defence, Constitution, Prayer and Summoning at 99, combat level = 152. Do not hardcode a cap of 138 independently of the revision's skill caps.

### 8.2 Player ability damage (`DOCUMENTED`)

Modern level contribution:

```text
F(L) = 145 * ln(1 + 0.6*L/145) / ln(1.6)
```

`ln` is the natural logarithm. Use the current appropriate damage skill (including applicable boosts): Strength for melee, Ranged for ranged, Magic for magic, Necromancy for necromancy.

Let `b` be the sum of applicable style damage bonuses from non-weapon equipment. Effective damage tier `t` is determined separately for each weapon:

| Style | Effective damage tier |
|---|---|
| Melee | `min(weaponDamageTier, effectiveStrength)` |
| Ranged | `min(weaponDamageTier, ammunitionTier)` |
| Magic | `min(weaponDamageTier, spellTier)` |
| Necromancy | `weaponDamageTier` |

For self-ammo and thrown ranged weapons, use the appropriate weapon tier in place of ammunition when no ammunition applies. These are damage-tier rules, not weapon accuracy or equip requirements. Special weapon overrides still apply.

```text
mainHand = floor(2.5*F(L)) + floor(9.6*tMain + b)
offHand  = floor(0.5 * (floor(2.5*F(L)) + floor(9.6*tOff + b)))
twoHand  = floor(2.5*F(L)) + floor(1.25*F(L)) + floor(14.4*t2H + 1.5*b)
```

Dual-wield ability damage is main-hand plus off-hand. Do not add off-hand damage for a shield or absent weapon unless its specific definition provides an offensive contribution. Necromancy currently uses the relevant main/off-hand cases; do not introduce a two-handed weapon solely because a mathematical expression exists.

Example: skill 50, effective tier 50, no equipment damage bonuses, so `floor(2.5*F(50))=145`, `floor(1.25*F(50))=72`. Main-hand 625, off-hand 312, dual-wield 937, two-hand 937. Treat unarmed and weapon-specific exceptions separately.

### 8.3 Accuracy (`DOCUMENTED`)

```text
G(x) = x^3 / 1250 + 4*x + 40
skillAccuracy = floor(G(effectiveAttackSkill))
weaponAccuracy = floor(2.5 * G(weaponAccuracyTier))
baseAccuracy = skillAccuracy + weaponAccuracy
```

For melee use Attack for accuracy, Strength for ability damage. Other styles use their respective attack skill. The weapon's accuracy tier need not equal its damage tier. No weapon contribution for an unarmed actor unless its rules specify one.

Equipment style penalties, when applicable, can be represented as `-(1.5*A + 0.8*B)` where `A` is worn armour value from the style weak to the current attack style and `B` is worn armour from the remaining conflicting style. Neutral/hybrid and special gear need explicit categorisation. Accuracy buffs, exact rounding and weapon selection for unusual setups need separate validation.

At Ranged 99 and weapon accuracy tier 92: `1212 + 2577 = 3789` before modifiers. At level 120, the same computation gives `1902 + 2577 = 4479` (derived from the formula; use direct formula tests rather than inconsistent example totals).

### 8.4 Defence, affinity and damage potential (`DOCUMENTED`)

Ordinary armour rating consists of worn armour value plus the Defence-level contribution `G(effectiveDefence)`, rounded down. Use actual NPC armour/defence statistics where available; do not assume player armour formulas fully describe monsters.

Affinity is a percentage-like number attached to the target and attack type (not a universal 100). Use the actual target's affinity for that attack style/weakness, including applicable debuffs.

```text
hitChancePercent = clamp(affinity * accuracy / targetArmour + additiveHitChance, 0, 100)
damagePotential = hitChancePercent / 100
```

For typical modern PvM, a hit chance below 1% causes misses. At 1–100%, normal attacks deal scaled damage instead of performing a traditional hit-or-miss roll. Special abilities, poison, summons, some damage-over-time effects and PvP can follow different rules. Do not apply this scaling indiscriminately to every damage event. Target armour zero, displayed percentage rounding and exceptional NPCs require explicit handling rather than division by zero.

Example: accuracy 800, target armour 1000, affinity 60 → 48% potential. A normal pre-scaling hit of 1000 becomes 480 before other applicable mitigation.

### 8.5 Ability ranges, critical strikes and hits

A normal ability has a defined damage range as a fraction of ability damage, not one constant shared by all styles.

```text
baseHit = abilityDamage * rolledAbilityCoefficient
criticalHit = baseHit * (1 + criticalBonus)     // only when crit eligible and rolled
normalPvMHit = selectedHit * damagePotential
```

`DERIVED`: these expressions describe the unmodified components. Exact integer RNG range, damage rounding, hit caps and order relative to shields, mitigation, damage-over-time and special effects must be tested. Apply separate rules to each hit of a multi-hit ability. Do not make all enemy or player attacks use the correct style automatically.

Base critical strike chance: 10% for eligible normal attacks. The default bonus depends on the relevant damage skill:

| Skill level from | Bonus damage on crit |
|---:|---:|
| 1 | 10% |
| 20 | 15% |
| 30 | 20% |
| 40 | 25% |
| 50 | 30% |
| 60 | 35% |
| 70 | 40% |
| 80 | 45% |
| 90 | 50% |

A 2,000 damage eligible hit at level 90 becomes 3,000 on a critical strike, before other modifiers. Ability-specific crit bonuses and immunity override the defaults.

### 8.6 Ability timing and adrenaline (`DOCUMENTED`, modern baseline)

- Global cooldown: 3 ticks (1.8 seconds) for ordinary abilities.
- Default basic attacks replace old auto-attacks in the modernised core styles and participate in the ordinary cooldown system.
- Default basic ability adrenaline generation: +9 percentage points; some generate more.
- Enhanced abilities have an individual adrenaline cost and do not have a general 50% activation gate.
- Ultimate and special attacks have definition-specific costs, prerequisites and effects. Some legacy threshold abilities may retain their own rules; do not remove or impose them globally.
- Default adrenaline cap is 100%, with special modifiers modelled separately.

Starter ability definitions, without equipment/buff overrides:

| Ability | Skill / level | Damage range | Cooldown | Adrenaline |
|---|---|---|---:|---:|
| Basic melee attack | Attack 1 | 110–130% | 3 ticks | +9 |
| Basic ranged attack | Ranged 1 | 90–110% | 3 ticks | +9 |
| Basic magic attack | Magic 1 | 90–110% | 3 ticks | +9 |
| Basic necromancy attack | Necromancy 1 | 90–110% | 3 ticks | +9 |
| Adaptive Strike, main hand | Attack 7 | 120–140% | 9 ticks | +12 |
| Wild Magic | Magic 3 | 2 hits, each 125–155% | 9 ticks | −25 |

Basic melee and Adaptive Strike also generate Bloodlust. Adaptive Strike changes with weapon configuration; Wild Magic has extra crit modifiers. The table deliberately omits those complex ability effects except as noted; it is not a full ability implementation. Implement unlocks, hit delays, multi-hit scheduling, target shape, resource requirements, cooldown exemptions, stack effects and Revolution behaviour as individual definitions or handlers.

### 8.7 NPC behaviour (`UNRESOLVED` as a general formula)

Populate NPC life points, accuracy, damage limits, affinity, styles, reach, speed, aggression and combat scripts per NPC. The NPC's maximum hit and attack cadence cannot safely be derived from its combat level alone. If a stat is absent, mark it unknown and obtain evidence. Do not reuse the player's damage formula for every monster. Start with ordinary single-style enemies and add multi-style attacks, thresholds, telegraphs and boss state machines later.

### 8.8 Combat XP (`DOCUMENTED` base rates; exact split unresolved)

Typical enemy base award rates are 50 offensive/Defence XP and 16.5 Constitution XP per 1,000 enemy life points. Damage contribution scales the award; exceptional enemies can use a different rate. Separate the combat XP pool and Constitution pool, and distribute the former across the eligible selected combat skills.

```text
contribution = eligibleDamageDealt / enemyMaxLP
combatPool = enemyMaxLP * 0.05 * contribution
constitutionPool = enemyMaxLP * 0.0165 * contribution
```

For 1,000 LP and full contribution this yields 50 and 16.5 before boosts. A separate general description gives a 75%/25% split; the numbers are not exactly equivalent, so verify how the live build rounds and allocates experience. Also verify overkill, regeneration, group encounters and summons before extending this rule to those cases.

---

## 9. Constitution and Prayer

### 9.1 Life points (`DOCUMENTED`)

```text
baseMaxLP = 100 * ConstitutionLevel
naturalRegen = floor(maxLP / 1000)    // every 10 ticks outside combat, normally
```

Level 10 starts with 1,000 base LP; level 99 has 9,900. Equipment and temporary effects can modify maximum LP. Overhealing is content-specific. Food has its own healing definition and restrictions; do not assume the nominal heal amount can always be used at every Constitution level. In-combat regeneration, rest, bank healing and passive effects have distinct schedules and may be separately modified.

### 9.2 Prayer points and drain (`DOCUMENTED`)

```text
baseMaxPrayer = 10 * PrayerLevel
modifiedInterval = min(6, baseIntervalSeconds * 100 / max(100-prayerBonus, 0))
```

When `prayerBonus >= 100`, interpret the division-by-zero case as the capped 6-second interval. For a single prayer with 0.4-second base interval and +20 bonus, the modified interval is 0.5 seconds (2 points/sec). Base prayer at level 99 is 990 points.

A tick accumulator can model fractional rates without rounding each prayer to whole game ticks, but exact combined-prayer drain cap, rounding and activation phase need verification. Effects require per-prayer data for activation requirements, mutual exclusions, drain and combat modifiers. Do not assume protection prayers negate all damage.

---

## 10. Additional skill foundations

These are useful architectural starting points, not comprehensive implementations of the remaining skills.

### 10.1 Archaeology (`DOCUMENTED` structure)

Hotspots use an artefact discovery-progress threshold. Mattock precision drives progress; focus is associated with material-finding probability. Use explicit hotspot thresholds, artefact pools, material tables, mattock precision/focus, excavation success profile and restoration recipes. Ordinary hotspots do not deplete like trees; material caches may deplete globally.

Time sprite thresholds for excavation: at 1% focus, +10% XP; at 40%, +20% XP total and +10% precision; at 100%, a special excavation action grants a material, applies an increased precision multiplier, and resets focus to 60%. The multiplier is 2× normally, rising to 3× at Archaeology 43, 4× at 82 and 5× at 101, before special equipment effects. This is separate from the material chance calculation.

`UNRESOLVED`: exact base progress and material probability per action, artefact-pool rules, precision rounding, soil and rare-drop probabilities. Do not substitute Mining's damage formula for Archaeology.

### 10.2 Runecrafting (`DOCUMENTED` conventional rune family)

For a rune with sequence parameter `n`, ordinary multiplicity thresholds follow:

```text
requiredLevelForKRunes = (k - 1) * (n^2 + 10)    // k > 1
```

Use an explicit integer threshold table for the final requirements (particularly fractional `n` and special runes). Air has `n=1`, therefore 2 runes per essence at level 11 and 10 at level 99. Mind has `n=2`, water `n=3`, earth `n=4`, fire `n=5`. The base unlock pattern `(n-1)*(n+2)/2` has exceptions, notably air and mind both unlock at level 1. Use real unlock data for the remaining types rather than assuming this equation overrides all content.

Standard XP generally follows essence consumption and the recipe's base XP, not simply the resulting rune count. Special altars, combination runes, necromancy runes and equipment effects need their own rules.

### 10.3 Farming (`DOCUMENTED` scheduler foundation)

A player's normal growth processing interval is 500 game ticks (5 minutes), with a player-specific offset and crop-specific growth windows. Login/logout/world transitions affect the growth-processing timer. Persistent farming state should be separate from the current connected player session.

Model crop phases, growth windows, disease and death transitions, treatment, protection, yield and harvest state as crop-specific rules. No universal disease/yield formula is established here. Do not increment all plants by one stage on every 500-tick event.

### 10.4 Divination (2026 baseline)

Maintain independent energy and memory reward processing. Ordinary energy quantity bands: levels 1–44 give 1–3; levels 45–74 give 2–3; level 75+ gives 3. The exact distribution within a range is not established by the range itself.

Enriched memory chance can exceed 100%. A probability of 150% means one guaranteed enriched result plus a 50% chance for another, not simply clamping the chance to 100%. Enriched harvesting normally grants twice the memory XP. In April 2026, highest-only level bonuses to enriched chance were introduced: +2 percentage points at 39, +4 at 59, +7 at 79, +10 at 99. Keep later energy chance adjustments revision-aware. Exact base chance tables, spring duration, conversion ratios and XP definitions remain content work.

### 10.5 Other systems requiring data and/or specialised algorithms

| Skill/system | Minimum additional implementation work |
|---|---|
| Agility | Obstacle-specific success rolls, failure effects, course lap logic and shortcuts. |
| Thieving | Target and method-specific success parameters, stuns, loot, unlocks; separate modern methods from legacy pickpockets. |
| Hunter | Trap state, target species, bait, success/despawn intervals, tracking and specialised hunts. |
| Firemaking | Log-specific XP and fire lifecycle; bonfires have separate rates and modifiers. |
| Summoning | Pouch recipes, level/charm/shard/ingredient requirements, familiar lifespan, special points and effects. |
| Invention | Elite XP curve, disassembly and component distributions, item XP, charge, gizmos and perks. |
| Slayer | Master-specific weighted task pools, requirements, assignment counts, task tracking and rewards. |
| Dungeoneering | Floor/complexity rules, dungeon generation, ephemeral inventory and floor-completion XP. |
| Crafting/Fletching/Herblore/Construction | Recipe data, facilities, action timing, tools, output quantities, special cases. |

Do not label any skill complete simply because its basic gathering or crafting action is supported.

---

## 11. Verification strategy and acceptance criteria

### 11.1 Test layers

1. **Formula unit tests:** evaluate pure functions against the companion `RS3_Mechanics_Test_Vectors.json`. These validate transcription, not retail behaviour.
2. **Content coverage tests:** every supported item/resource/ability maps to a valid revision-specific definition. Missing data fails explicitly or marks unsupported content; never silently substitutes a tutorial constant.
3. **State-transition tests:** cancellation, multiple players, resuming, bank/tool changes, item output, cooldowns, persistence and reconnects. Include deterministic RNG and scheduler traces.
4. **Differential tests:** compare the same initial conditions with target-build observations. Record tick, input, base/effective levels, equipment, buffs, prior state, action outcome, XP, inventory change, damage and resulting state. Capture is a validation mechanism, not the source of every formula.
5. **Distribution tests:** compare expected probabilities with many eligible attempts. Include failures, not just successes. Under independent Bernoulli assumptions, the approximate worst-case sample size for 95% confidence with absolute error `e` is `0.9604/e^2`: about 2,401 attempts for ±2 percentage points, 9,604 for ±1 point, or 38,416 for ±0.5 points. Use an appropriate interval such as Wilson; rare events may need substantially larger samples. Do not claim exact chance from a short run.

### 11.2 Prioritised differential capture checklist

| Priority | Mechanic | Most valuable test |
|---|---|---|
| P0 | Mining | Same rock with low/equal penetration, full/partial/empty stamina, crit and cap/overflow cases. Observe XP on capped swings. |
| P0 | Smithing | Same recipe at every heat boundary, material heat bonus, final-strike overshoot, interruption/resume. |
| P0 | Combat | Equipment stat panel and controlled hits at several levels/tiers; offhand, different affinities, crits, 2026 basic attack cadence. |
| P1 | Fishing | Count attempts including failures across levels, with and without modifiers; measure spot delay and cascading rewards. |
| P1 | Woodcutting | Endpoint precision and modifier order, separate log and fell rolls, tree respawn, special tree cases. |
| P1 | Cooking | Burn chance endpoints for starter recipes, fire/range/gauntlet differences, no-burn thresholds. |
| P1 | Smelting | Exact starter recipe consumption/output and per-bar cadence. |
| P2 | Further skills | Establish resource/recipe definitions before special effects and complex interactions. |

When the evidence cannot distinguish close formulas (for example 255 versus 256 scaling), retain the uncertainty rather than choosing an arbitrary exact result. Interface-displayed probabilities or client expressions, when present, may be more informative than a small empirical sample.

### 11.3 Release gates

- Pin the target client/cache revision and gameplay update date.
- No production code uses a tutorial-derived fitted formula where a general formula is available.
- Core deterministic tests pass; known unknowns have explicit identifiers and do not masquerade as verified data.
- All supported definitions have a confidence label and evidence record. Record build, conditions, raw observations and validation date for experimentally verified values.
- Compare sample retail behaviours at multiple levels and equipment tiers, not only tutorial level.
- Review the diff for regressions across the existing gateway, persistence and client integration.

## 12. Suggested implementation order

1. Central XP, probability and tick-action services.
2. Mining damage/stamina/progress/XP; ordinary starter rock definitions.
3. Fishing and Woodcutting, with cascading rewards and independent depletion.
4. Shared production, ordinary smelting, Cooking and Smithing heat/unfinished products.
5. Modern combat stats, basic attacks, target affinity, adrenaline, critical hits and XP.
6. Expand recipe/resource/ability datasets, then modifiers and specialised systems.
7. Investigate remaining unknowns with controlled captures and report per-mechanic verification status.

**Completion definition:** implemented, tested and target-build verified are three distinct states. A claim of full skill parity requires more than this foundation: exhaustive revision-specific content definitions, verified edge cases and real differential evidence.
