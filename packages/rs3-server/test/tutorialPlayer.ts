// Someone who plays the tutorial island with nothing but packets, for tests.
import path from "node:path";
import assert from "node:assert/strict";
import { GroupStore } from "../../../cache-service/src/store.ts";
import { WalkRegions } from "../../rs3-collision/src/walkRegions.ts";
import type { PlacedLoc } from "../../rs3-collision/src/walkMap.ts";
import { NO_CHILD, type ServerPacket, type GamePacket } from "../../rs3-protocol/src/index.ts";
import { component, type ComponentName } from "../src/components.ts";
import { Content } from "../src/content.ts";
import { creation } from "../src/content/creation.ts";
import { guidePanels } from "../src/content/guidePanel.ts";
import { skillGuide } from "../src/content/skillGuide.ts";
import { questBook } from "../src/content/questBook.ts";
import { settings } from "../src/content/settings.ts";
import { combatControls } from "../src/content/skills/combat.ts";
import { metal } from "../src/content/skills/metal.ts";
import { standard } from "../src/content/standard.ts";
import { tutorial } from "../src/content/tutorial/index.ts";
import { projectsOf } from "../src/content/skills/unfinished.ts";
import { Item, Person, Thing } from "../src/content/tutorial/ids.ts";
import { readTexts, type Texts } from "../src/content/tutorial/texts.ts";
import { inTutorial, stepOf } from "../src/content/tutorial/progress.ts";
import { gameData } from "../src/gameData.ts";
import { onToolbelt } from "../src/toolbelt.ts";
import { optionsOf } from "../src/ground.ts";
import type { SavedPlayer } from "../src/player.ts";
import { readSpawns } from "../src/spawns.ts";
import { World } from "../src/world.ts";

const root = path.resolve(import.meta.dirname, "../../.."), cacheDir = path.join(root, ".local/cache");
/** What goes on in a dialogue, by its interface. */
const NEXT: Record<number, ComponentName> = { 1184: "1184:15", 1191: "1191:15", 1189: "1189:20", 1186: "1186:8" };
const BACKPACK = "1473:5";
/** An ordinary gate, to the rats. */
const PEN_GATE = 141387, PEN_GATE_CLOSED = 3681;

export type Islander = Awaited<ReturnType<Awaited<ReturnType<typeof tutorialWorld>>["enter"]>>;

/** The whole game from creation on, with all NPCs, and saves that last as long as the world. */
export async function tutorialWorld(texts: Texts = readTexts()) {
  const ground = new WalkRegions(new GroupStore(cacheDir)), content = new Content();
  for (const [x, y] of [[3797, 4254], [3800, 4290], [3840, 4254], [3680, 4320], [3233, 3222]]) await ground.loadAround(x, y);
  creation(content);
  standard(content);
  const onRead = guidePanels(content);
  skillGuide(content, onRead, inTutorial);
  settings(content);
  questBook(content);
  combatControls(content);
  metal(content);
  tutorial(content, onRead, texts);
  const saved = new Map<string, string>();
  const saves = {
    load: (account: string) => { const text = saved.get(account); return text ? JSON.parse(text) as SavedPlayer : null; },
    save: (p: SavedPlayer) => { saved.set(p.account, JSON.stringify(p)); }, names: () => [],
  };
  const world = new World(ground, { data: gameData(cacheDir), content, saves, npcs: readSpawns(path.join(root, "data/rs3")), monsters: (npc) => ({ [Person.rat]: { lp: 250 }, [Person.chicken]: { lp: 50 } })[npc] });
  const tick = async (ticks = 1) => { for (let i = 0; i < ticks; i++) { world.tick(); await new Promise((r) => setImmediate(r)); } };

  const enter = async (account: string) => {
    /** every packet with the tick it came in */
    const got: { tick: number; packet: ServerPacket }[] = [];
    const session = { send: (packet: ServerPacket) => { got.push({ tick: world.now, packet }); }, replaced() {}, refuse() {}, loggedOut() {} };
    world.enter(account, session);
    await tick();
    const player = world.online.find((p) => p.account === account)!, { backpack, screen } = player;
    let patience = Infinity;
    const send = async (packet: GamePacket) => {
      if (patience-- <= 0) throw new Distracted();
      world.receive(session, packet);
      await tick();
    };
    /** Makes the player give up after so many more packets. */
    const distractAfter = (packets: number) => { patience = packets; };
    const until = async (what: string, so: () => boolean, ticks = 150) => {
      for (let i = 0; !so(); i++) { assert.ok(i < ticks, `${what} (step ${stepOf(player)}, at ${player.x},${player.y})`); await tick(); }
    };
    const click = (on: ComponentName, child = NO_CHILD, option = 1, item = -1) => send({ type: "if_button", component: component(on), child, item, option });

    const page = () => Object.keys(NEXT).map(Number).find((group) => screen.isOpen(group));
    const next = async () => { const open = page(); assert.ok(open, `a page to go on from (step ${stepOf(player)})`); await send({ type: "resume", component: component(NEXT[open]), child: NO_CHILD }); };
    /** Waits for a dialogue and reads it to its end; returns the number of pages. */
    const read = async () => {
      await until("a dialogue", () => page() !== undefined, 60);
      let pages = 0;
      while (page() !== undefined) { await next(); pages++; }
      return pages;
    };

    const npc = (id: number, option: string, at = world.npcs.nearest(id, player)) => {
      assert.ok(at, `npc ${id}`);
      return send({ type: "use_npc", index: at.who.index, option: at.config!.options.findIndex((o) => o.toLowerCase() === option.toLowerCase()) });
    };
    const talk = async (id: number) => { await npc(id, "Talk to"); return read(); };

    const search = (id: number): PlacedLoc | undefined => {
      const quarters = [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([dx, dy]) => ({ x: player.x + 20 * dx, y: player.y + 20 * dy }));
      return quarters.flatMap(({ x, y }) => ground.map.near(x, y, player.plane, 20)).filter((l) => l.id === id)
        .sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y))[0];
    };
    const sees = (id: number) => search(id) !== undefined;
    const find = (id: number) => { const found = search(id); assert.ok(found, `loc ${id} near ${player.x},${player.y}`); return found; };
    const at = (l: PlacedLoc) => ({ id: l.id, x: l.x, y: l.y, level: l.level, shape: l.type });
    const loc = (id: number, option: string) => { const l = find(id); return send({ type: "use_loc", ...at(l), option: optionsOf(ground.config(id)).indexOf(option) }); };

    const slotOf = (id: number) => { const slot = backpack.slots.findIndex((s) => s?.id === id); assert.ok(slot >= 0, `item ${id} in the backpack (step ${stepOf(player)})`); return slot; };
    const item = (id: number, option: 1 | 2 | 7 | 8) => click(BACKPACK, slotOf(id), option, id);
    const held = (id: number) => ({ component: component(BACKPACK), child: slotOf(id), item: id });
    const itemOn = (id: number, on: number) => send({ type: "use_on_interface", ...held(id), on: held(on) });
    const itemOnLoc = (id: number, on: number) => send({ type: "use_on_loc", ...held(id), on: at(find(on)) });

    const leave = async () => { world.leave(session); await tick(); };
    return { player, session, got, send, distractAfter, until, click, page, next, wait: tick, find, sees, read, npc, talk, loc, item, itemOn, itemOnLoc, leave, step: () => stepOf(player), packets: () => got.map((g) => g.packet) };
  };
  /** Makes a character and stands in the house. */
  const begin = async (account: string) => {
    const me = await enter(account);
    const type = async (text: string) => { await me.send({ type: "resume_text", text }); await tick(); };
    await me.click("786:0"); await type(account);
    await me.click("1420:50"); await type(account);
    await me.click("1775:73"); await tick();
    return me;
  };
  return { world, tick, enter, begin };
}

/** Thrown in the middle of what a player does, see `distractAfter`. */
export class Distracted extends Error {}

const has = (me: Islander, item: number) => me.player.backpack.has(item);
/** Puts a tool on the tool belt, unless it is there. */
const stow = async (me: Islander, tool: number) => { if (has(me, tool)) await me.item(tool, 7); };
const wield = async (me: Islander, item: number) => { if (has(me, item)) await me.item(item, 2); };
/** Reads the pages that come, if any do soon. */
async function readOn(me: Islander) {
  for (let i = 0; i < 4 && me.page() === undefined; i++) await me.wait();
  while (me.page() !== undefined) await me.next();
}
const fish = async (me: Islander) => { await me.npc(Person.fishingSpot, "Net"); await me.until("shrimp", () => has(me, Item.rawShrimp)); await readOn(me); };
const chop = async (me: Islander) => { await stow(me, Item.hatchet); await me.loc(Thing.trees[3], "Chop down"); await me.until("logs", () => has(me, Item.logs)); await readOn(me); };
const light = async (me: Islander) => {
  await stow(me, Item.tinderbox);
  if (!has(me, Item.logs)) await chop(me);
  await me.item(Item.logs, 2);
  await readOn(me);
  for (let i = 0; i < 4 && has(me, Item.logs); i++) { // not on every tile
    await me.send({ type: "walk", x: me.player.x - 2, y: me.player.y + i });
    await me.wait(4);
    await me.item(Item.logs, 2);
    await readOn(me);
  }
};
const smithDagger = async (me: Islander) => {
  await me.loc(Thing.anvil, "Smith");
  if (!has(me, Item.unfinished)) {
    await me.until("the window", () => me.player.screen.isOpen(37));
    await me.click("37:69"); await me.click("37:15", 1); await me.click("37:87", 1); await me.click("37:137");
  }
  await me.until("two blows on cold metal", () => (projectsOf(me.player)[0]?.work ?? 0) >= 23); // as in the recording
  const heats = me.packets().length;
  await me.loc(Thing.forge, "Heat");
  await me.until("heat", () => me.packets().slice(heats).some((p) => p.type === "message" && p.text.includes("at full heat")));
  await me.loc(Thing.anvil, "Smith");
  await me.read();
};

const afterDragon = async (me: Islander) => { await me.until("a free player", () => !me.player.locked); await readOn(me); };

/** What to do at each step. Where the game goes on by itself after a page, it is for who walked off before that. */
export const PLAY: Record<number, (me: Islander) => unknown> = {
  0: (me) => me.talk(Person.guide),
  4: (me) => me.loc(Thing.guideDoor, "Open"),
  8: (me) => me.talk(Person.survival),
  10: (me) => me.talk(Person.survival),
  11: async (me) => { await stow(me, Item.net); await readOn(me); },
  12: (me) => (onToolbelt(me.player, Item.net) ? fish(me) : me.talk(Person.survival)), // comes before and after 11
  14: (me) => me.talk(Person.survival),
  16: (me) => chop(me),
  18: (me) => me.talk(Person.survival),
  20: (me) => light(me),
  22: (me) => me.talk(Person.survival),
  26: async (me) => {
    if (!has(me, Item.rawShrimp)) await fish(me);
    if (!me.sees(Thing.fire)) await light(me);
    await me.itemOnLoc(Item.rawShrimp, Thing.fire);
    await me.read();
  },
  28: (me) => me.talk(Person.survival),
  30: (me) => me.loc(Thing.survivalGate[0], "Open"),
  32: (me) => me.talk(Person.chef),
  34: async (me) => {
    if (!has(me, Item.dough)) {
      if (!has(me, Item.flour)) await me.talk(Person.chef);
      await me.itemOn(Item.flour, Item.water);
      await me.read();
    }
    await me.itemOnLoc(Item.dough, Thing.range);
    await me.read();
  },
  36: (me) => me.talk(Person.chef),
  38: (me) => me.loc(Thing.chefDoor, "Open"),
  40: (me) => me.talk(Person.quests),
  42: async (me) => { await me.click("955:17"); await me.click("955:17"); await readOn(me); },
  43: (me) => me.click("190:7", 373),
  44: async (me) => { await me.click("1477:752", 1); await me.talk(Person.quests); },
  46: (me) => me.loc(Thing.caveEntrance, "Climb down"),
  48: (me) => me.talk(Person.miner),
  50: async (me) => {
    await stow(me, Item.pickaxe);
    for (const [rock, ore] of [[Thing.largeTin, Item.tin], [Thing.smallCopper, Item.copper]]) {
      if (me.player.backpack.has(ore, 2)) continue;
      await me.loc(rock, "Mine");
      await me.until("two ores", () => me.player.backpack.has(ore, 2));
      await readOn(me);
    }
    await me.talk(Person.miner);
  },
  52: (me) => me.talk(Person.miner),
  54: async (me) => {
    await me.loc(Thing.furnace, "Smelt");
    await me.until("the window", () => me.player.screen.isOpen(37));
    await me.click("37:137");
    await me.read();
  },
  56: (me) => me.talk(Person.miner),
  58: async (me) => { await stow(me, Item.hammer); await (has(me, Item.dagger) ? me.talk(Person.miner) : smithDagger(me)); },
  62: async (me) => { await wield(me, Item.dagger); await me.loc(Thing.mineGate[0], "Open"); },
  64: (me) => me.talk(Person.combat),
  66: async (me) => {
    if (me.find(PEN_GATE).x === PEN_GATE_CLOSED) await me.loc(PEN_GATE, "Open");
    await me.until("the gate", () => !me.player.using);
    await me.npc(Person.rat, "Attack");
    await me.until("the rat is dead", () => me.step() > 66);
    await readOn(me);
  },
  68: (me) => me.talk(Person.combat),
  69: async (me) => {
    await wield(me, Item.bow); await wield(me, Item.arrows);
    await readOn(me);
    await me.npc(Person.rat, "Attack");
    await me.until("the second rat is dead", () => me.step() > 69);
    await readOn(me);
  },
  70: (me) => me.loc(Thing.caveExit, "Go through"),
  72: (me) => me.talk(Person.finance),
  74: async (me) => { await me.loc(Thing.bankBooth, "Bank"); await me.until("the bank", () => me.player.screen.isOpen(517)); await me.click("517:317"); await readOn(me); },
  76: (me) => me.loc(Thing.financeDoor, "Open"),
  78: (me) => me.talk(Person.prayer),
  82: async (me) => { await me.click("955:17"); await me.click("955:17"); await readOn(me); },
  83: (me) => me.talk(Person.prayer),
  85: async (me) => { await me.loc(Thing.altar, "Pray"); await me.read(); },
  88: (me) => me.talk(Person.prayer),
  90: (me) => me.loc(Thing.prayerDoor, "Open"),
  92: (me) => me.talk(Person.magic),
  95: (me) => me.talk(Person.magic),
  96: async (me) => {
    await wield(me, Item.staff); await readOn(me);
    await me.click("1461:1", 14, 2); await readOn(me);
    await me.npc(Person.chicken, "Attack");
    await me.until("the chicken is dead", () => me.step() > 96);
    await readOn(me); // then the dragon comes; nothing does when the chicken was dying already, and the click on it ended the script that its death began
    await afterDragon(me);
  },
  97: async (me) => { await me.talk(Person.magic); await afterDragon(me); },
  98: async (me) => {
    if (inTutorial(me.player)) { await me.click("1465:34"); await me.click("955:17"); await me.click("1092:17"); }
    await me.until("the quest is complete", () => me.player.screen.isOpen(1244));
    await me.click("1244:23");
    await me.read();
  },
};

/** In Lumbridge: to the adventure guide, and through the introduction of the book. */
export async function meetAdventureGuide(me: Islander) {
  await me.until("a free player", () => !me.player.locked);
  await me.send({ type: "walk", x: 3237, y: 3222 });
  await me.read();
  await me.click("1319:46");
  for (const page of [1, 2]) { await me.until(`page ${page}`, () => me.player.screen.isOpen(955)); await me.click("955:17"); }
  await me.click("870:37", 4106);
  await me.click("870:25", 2);
}

/** Plays on from the player's step until `to` is reached, or to the end of the island. */
export async function playTo(me: Islander, to = Infinity) {
  while (inTutorial(me.player) && me.step() < to) {
    await me.until("a free player", () => !me.player.locked);
    const step = me.step();
    assert.ok(PLAY[step], `step ${step} is in between`);
    await PLAY[step](me);
    // who missed the dragon's end sees it first and then talks once more
    if (step !== 97) await me.until(`on after ${step}`, () => me.step() !== step || !inTutorial(me.player));
  }
}
