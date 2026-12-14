import type { Content, MonsterSpell } from "../content.ts";

const GOBLINS = [11232, 11234, 11236, 11238, 11240, 12353, 12355, 12357], GIANT_RATS = [20500, 20501], BRIDGE_GUARD = 32429;
/** Dark wizards at the south of Varrock by their life points (wiki "Dark wizard" revision 37330004): three mages and a necromancer. */
const DARK_WIZARDS = { 33006: 800, 33007: 900, 33008: 950 }, DARK_NECROMANCER = 33009;

/** CAPTURE_VERIFIED for the one of level 11: D120, and D124 to D152. */
const WEAKEN: MonsterSpell = {
  cast: { animation: 716, graphic: 102, height: 92, sound: { id: 5383, range: 10 } },
  flies: { id: 103, start: 61, end: 76, angle: 16, progress: 64, fromHeight: 144, toHeight: 124 },
  lands: { graphic: 104, height: 124, rotation: 0, sound: { id: 5384, range: 10 } },
};
/** What a dark wizard flings [C]; for others who cast, as long as nobody knows what is theirs. */
export const STRIKE: MonsterSpell = {
  cast: { animation: 14220, graphic: 2702, sound: { id: 5283, range: 15, rate: [240, 292] } },
  flies: { id: 2703, start: 55, end: 76, angle: 3, progress: 161, fromHeight: 112, toHeight: 124 },
  lands: { graphic: 2708, height: 90, rotation: 1, sound: { id: 5334, range: 10 } },
};

/**
 * The monsters around Lumbridge and who hunts them. MEASURED: five captures of December 2026 (docs/mechanics/combat.md).
 * Default drops are current wiki definitions (combat/loot.ts); quest-specific game.drop definitions take precedence.
 */
export function monsters(game: Content) {
  game.fighter(GOBLINS, {
    attack: 6184, flinch: 6183, death: 6182, falls: 5, respawn: 69,
    sounds: { attack: [4133, 4135, 4137, 4139, 4142, 4143, 4145, 4148, 4150], miss: [4411, 4412, 4413, 4414], hurt: [4134, 4138, 4149] },
  });
  game.fighter(GIANT_RATS, { attack: 33928, flinch: 33923, death: 33929, falls: 4, respawn: 60 });
  game.fighter(BRIDGE_GUARD, { attack: 18241, flinch: 18345, lifePoints: 2350, keepsWounds: true, lands: 2, hunts: { prey: GOBLINS, every: 3 } });
  // UNRESOLVED: how the other three cast, how they fall and what they leave
  for (const [id, lifePoints] of Object.entries(DARK_WIZARDS)) game.fighter(Number(id), { lifePoints, aggressive: true, spell: STRIKE, curse: { ...WEAKEN, drains: "attack", says: "You feel weaker." } });
  game.fighter(DARK_NECROMANCER, { lifePoints: 1000, aggressive: true });
}
