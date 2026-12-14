import type { GameData } from "../../gameData.ts";
import type { Player } from "../../player.ts";
import { held, room, store, takeAll } from "../../storage.ts";
import { pickOre, type Ore, type Rock } from "./miningRocks.ts";
import { countMined } from "./oreBox.ts";
import { playOne } from "./sounds.ts";

/** CAPTURE_VERIFIED: T488, T504, T538, T550 played the third, first and fourth of them. The others by their names (ms2018_ore_collect, revision 949). */
const ORE_SOUNDS = [37036, 37051, 37056, 37058, 37066, 37067];
/** DOCUMENTED: wiki "Template:Geode Chance" revision 36820515 and "Geode" revision 37016060. */
const GEODE = { percent: 5, sedimentary: 44816, igneous: 44817, igneousFrom: 60, metamorphic: 44818, metamorphicPercent: 1 };
/** DOCUMENTED: wiki "Mining" revision 37335280: the chance of twice the ore is 5% from a rock's first level for it, 10% from its second. */
const PERCENT_PER_LEVEL = 5;

/** Item param of an ore: the list with its stone spirit. DOCUMENTED: cache 20261212. */
const SPIRIT = 7800;
const spiritOf = (data: GameData, ore: number) => { const list = data.item(ore)?.params[SPIRIT]; return list === undefined ? undefined : [...data.list(Number(list)) ?? []].map(([, item]) => Number(item))[0]; };

/** What a worked rock gives: the ore, perhaps twice, one more for a stone spirit, perhaps a geode. Gives the ore. */
export function giveOre(player: Player, rock: Rock, possible: readonly Ore[]): number {
  const { random } = player.world, level = player.skills.level("mining"), { item } = pickOre(rock, possible, random), each = rock.amount ?? 1;
  const extra = (levels: readonly number[] = []) => PERCENT_PER_LEVEL * levels.filter((l) => level >= l).length, happens = (percent: number) => percent > 0 && random() * 100 < percent;
  const twice = happens(extra(rock.core?.doubles)) ? 2 : 1, spirit = spiritOf(player.world.data, item);
  const spirits = spirit === undefined ? 0 : Math.min(each, held(player, spirit), Math.max(0, room(player, item) - each * twice)); // without room for its ore a spirit stays
  if (spirits) takeAll(player, [{ item: spirit!, amount: spirits }]);
  store(player, item, each * twice + spirits);
  playOne(player, ORE_SOUNDS, { volume: 200 });
  countMined(player, item, each);
  if (rock.core && level >= (rock.geodesFrom ?? 1) && happens(GEODE.percent + extra(rock.core.geodes))) {
    const geode = possible[0].level < GEODE.igneousFrom ? GEODE.sedimentary : happens(GEODE.metamorphicPercent) ? GEODE.metamorphic : GEODE.igneous;
    store(player, geode); // UNRESOLVED: what happens to it when there is no room; here it is lost
  }
  return item;
}
