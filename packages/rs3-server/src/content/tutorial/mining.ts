import type { PlacedLoc } from "../../../../rs3-collision/src/walkMap.ts";
import type { Player } from "../../player.ts";
import { hasTool } from "../../toolbelt.ts";
import { mine } from "../skills/mining.ts";
import { rockNamed, type Rock } from "../skills/miningRocks.ts";
import { glowsFor } from "../skills/rockertunities.ts";
import { pointAt } from "./arrow.ts";
import { Item, Thing } from "./ids.ts";
import type { Tutorial } from "./index.ts";
import { ARROW_SLOT, bringUp, countObjective, go, guide, guided, MAP_LABEL, notYet, setObjective, stepOf } from "./progress.ts";
import { door, travel } from "./scenery.ts";

/** The two ores of the lesson: their rocks, which follow the ordinary rules, the varbit that counts them for good, and the one behind the objective. */
interface Ore { item: number; rock: Rock; counted: number; objective: number; message: number }
const TIN: Ore = { item: Item.tin, rock: { ...rockNamed("tin"), locs: [Thing.smallTin, Thing.largeTin, Thing.otherTin] }, counted: 59658, objective: 44768, message: 2 };
const COPPER: Ore = { item: Item.copper, rock: { ...rockNamed("copper"), locs: [Thing.smallCopper, Thing.otherCopper, Thing.largeCopper] }, counted: 59657, objective: 44769, message: 3 };
const NEEDED = 2;
/** Varbit: both ores together. */
const ALL_ORE = 59660;
/** CAPTURE_VERIFIED: T483: the arrow follows the glowing rock a little later. */
const ARROW_DELAY = 3;

/** Steps 48 to 54: mining, and out of the mine again. The rest of what the mining instructor teaches is in smithing.ts. */
export function mining({ game, texts }: Tutorial) {
  for (const ore of [TIN, COPPER]) game.onLoc(ore.rock.locs, "Mine", guided(async (player, rock) => {
    if (stepOf(player) < 50 || !hasTool(player, Item.pickaxe)) { notYet(player); return; }
    const isLesson = () => stepOf(player) === 50;
    await mine(player, ore.rock, rock, {
      glowing: (at: PlacedLoc) => player.world.after(ARROW_DELAY, () => { if (isLesson() && glowsFor(player, at)) pointAt(player, ARROW_SLOT, at, MAP_LABEL); }),
      mined() {
        const count = player.backpack.count(ore.item);
        if (!isLesson()) return;
        if (count >= NEEDED) return false; // CAPTURE_VERIFIED: T504, T550: the lesson goes on
        countOre(player, ore, count);
        player.message(texts.message(50, ore.message));
      },
    });
    await enoughOre(player, ore);
  }));

  function countOre(player: Player, ore: Ore, count: number) {
    const { vars } = player;
    countObjective(player, ore.objective, count);
    vars.setBit(ore.counted, count);
    vars.setBit(ALL_ORE, vars.bit(TIN.counted) + vars.bit(COPPER.counted));
  }

  async function enoughOre(player: Player, ore: Ore) {
    const { backpack, vars } = player, enough = ({ item }: Ore) => backpack.count(item) >= NEEDED;
    if (stepOf(player) !== 50 || !enough(ore) || vars.bit(ore.counted) === NEEDED) return;
    countOre(player, ore, NEEDED);
    setObjective(player, !enough(TIN) ? 3926 : !enough(COPPER) ? 3927 : 3928);
    await texts.say(player, ore === TIN ? "text@50" : "text@50.2", 1);
    if (!enough(TIN) || !enough(COPPER)) return;
    guide(player);
    await texts.say(player, "text@50.2", 2);
  }

  const [upper, lower] = Thing.mineGate, [openUpper, openLower] = Thing.openMineGate;
  door(game, { open: { [upper]: openUpper, [lower]: openLower }, from: 62, to: 64, objective: 3935, sounds: [4272, 2901] });

  game.onLoc(Thing.caveExit, "Go through", guided(async (player) => {
    if (stepOf(player) < 70) { notYet(player); return; }
    if (stepOf(player) === 70) go(player, 72, 3940);
    player.animate(18032);
    await travel(player, { x: 3815, y: 4267, plane: 0 }, { speed: 7, ticks: 2 });
    bringUp(player, "achievements");
    bringUp(player, "backpack");
  }));
}
