import type { PlacedLoc } from "../../../../rs3-collision/src/walkMap.ts";
import type { Player } from "../../player.ts";
import { hasTool } from "../../toolbelt.ts";
import type { Choosing, Step } from "../skills/metalWindow.ts";
import { smelt } from "../skills/smelting.ts";
import { heat, smith, type SmithingEvents } from "../skills/smithing.ts";
import { closePanel, showPanel, type GuidePanel } from "../guidePanel.ts";
import { Item, Person, Thing } from "./ids.ts";
import type { Tutorial } from "./index.ts";
import { countObjective, go, guide, guided, notYet, provide, stepOf } from "./progress.ts";

/** CAPTURE_VERIFIED: T575, T603: the window has only bronze bars and the dagger. Everything else about it is the ordinary one. */
const SMELTING: Choosing = { metals: 21485, products: 21484, product: Item.bar }, FORGING: Choosing = { metals: 21487, products: 21486, product: Item.dagger };

const FURNACE_PANEL: GuidePanel = { row: 2199, pages: [{ row: 2200, ok: true }] };
const ANVIL_PANEL: GuidePanel = {
  row: 2206, pages: [
    { row: 2207, at: "37:67", spotlight: true }, { row: 2208, at: "37:15", child: 0, spotlight: true },
    { row: 2209, at: "37:87", child: 0, spotlight: true }, { row: 2210, at: "37:135", spotlight: true },
  ],
};
/** The page of the panel that comes after each step in the window. */
const PAGE_AFTER: Partial<Record<Step, number>> = { open: 1, "put in": 2, metal: 3, product: 4 };
/** Varbits that count the bars and the dagger, for the objectives. */
const BARS_MADE = 59659, DAGGER_MADE = 59746, BARS_OBJECTIVE = 44770, NEEDED = 2;

/** Steps 48 to 62: the mining instructor, the furnace, and the dagger from the anvil. */
export function smithing({ game, texts }: Tutorial) {
  game.onTalk(Person.miner, guided(async (player) => {
    const { backpack } = player, say = (conversation: string, ...pages: number[]) => texts.say(player, conversation, ...pages);
    if (stepOf(player) === 48) {
      await say("tut6_mining@48", 1, 2, 3, 4, 5);
      provide(player, Item.pickaxe);
      await say("tut6_mining@48", 6);
      go(player, 50, 3926);
      guide(player);
      return say("tut6_mining@48", 7);
    }
    if (provide(player, Item.pickaxe)) await say("tut6_mining@48", 6);
    if (stepOf(player) === 50) {
      if (!backpack.has(Item.tin, 2) || !backpack.has(Item.copper, 2)) return say("tut6_mining@48", 7);
      await say("tut6_mining@50", 1, 2);
      go(player, 52, 3929);
    }
    if (stepOf(player) === 52) {
      await say("tut6_mining@50", 3);
      go(player, 54, 3930);
      guide(player);
    }
    if (stepOf(player) === 54) return say("tut6_mining@50", 4);
    if (stepOf(player) === 56) return afterSmelting(player);
    if (provide(player, Item.hammer)) await say("tut6_mining@56", 5);
    if (stepOf(player) === 58 && backpack.has(Item.dagger)) return afterForging(player);
    await (stepOf(player) === 58 ? say("tut6_mining@56", 6) : say("tut6_mining@58", 2));
  }));

  // --- bars

  const atFurnace = guided(async (player, furnace: PlacedLoc) => {
    const isLesson = () => stepOf(player) === 54, { backpack, metalBank } = player, bars = () => backpack.count(Item.bar) + metalBank.count(Item.bar);
    if (stepOf(player) < 54) { notYet(player); return; }
    await smelt(player, furnace, {
      rows: SMELTING,
      did(step) { if (step === "close") closePanel(player); else if (step === "open" && isLesson()) showPanel(player, FURNACE_PANEL); },
      smelted() {
        if (!isLesson()) return;
        const count = Math.min(NEEDED, bars());
        player.vars.setBit(BARS_MADE, count);
        countObjective(player, BARS_OBJECTIVE, count);
      },
    });
    if (!isLesson() || bars() < NEEDED) return;
    go(player, 56, 3931);
    await player.delay(1);
    await afterSmelting(player);
  });
  for (const option of ["Smelt", "Open smithing interface"]) game.onLoc(Thing.furnace, option, atFurnace);

  async function afterSmelting(player: Player) {
    await texts.say(player, "tut6_mining@56", 1);
    guide(player);
    await texts.say(player, "tut6_mining@56", 2, 3, 4);
    provide(player, Item.hammer);
    await texts.say(player, "tut6_mining@56", 5);
    go(player, 58, 3932);
    guide(player);
    await texts.say(player, "tut6_mining@56", 6);
  }

  // --- the dagger

  const lesson = (player: Player): SmithingEvents => ({
    rows: FORGING,
    did(step) {
      const page = PAGE_AFTER[step];
      if (step === "close") closePanel(player); else if (page && stepOf(player) === 58) showPanel(player, ANVIL_PANEL, page);
    },
    finished(item) { if (item === Item.dagger) player.vars.setBit(DAGGER_MADE, 1); },
  });
  for (const [place, name, work] of [[Thing.anvil, "Smith", smith], [Thing.forge, "Heat", heat]] as const) for (const option of [name, "Open smithing interface"]) {
    game.onLoc(place, option, guided(async (player, loc) => {
      if (stepOf(player) < 58 || !hasTool(player, Item.hammer)) { notYet(player); return; }
      await work(player, loc, lesson(player));
      if (stepOf(player) === 58 && player.backpack.has(Item.dagger)) await afterForging(player);
    }));
  }

  async function afterForging(player: Player) {
    await texts.say(player, "tut6_mining@58", 1);
    go(player, 62, 3933, 3934);
    guide(player);
    await texts.say(player, "tut6_mining@58", 2);
  }
}
