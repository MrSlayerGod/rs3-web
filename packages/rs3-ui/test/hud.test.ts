import { test } from "../../../cache-service/test/whole.ts";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { decompressContainer } from "../../../cache-service/src/container.ts";
import { PINNED_CACHE } from "../../../cache-service/src/pin.ts";
import { GroupStore } from "../../../cache-service/src/store.ts";
import { splitArchive } from "../../rs3-formats/src/archive.ts";
import { opcodeTableFromEntries } from "../../rs3-formats/src/cs2.ts";
import type { CacheClient } from "../../rs3-formats/src/client.ts";
import { GameInterface } from "../../rs3-client/src/gameInterface.ts";
import { WorldMapPictures } from "../../rs3-client/src/worldMap.ts";
import { WorldMapHover } from "../../rs3-client/src/worldMapHover.ts";
import { IfEvent, type ClientPacket } from "../../rs3-protocol/src/index.ts";
import { ChatHistory } from "../src/hud/chat.ts";
import { Hud, SCREEN } from "../src/hud/hud.ts";
import { Minimenu } from "../src/hud/minimenu.ts";
import { ClientOptions } from "../src/hud/options.ts";
import { Input } from "../src/hud/pointer.ts";
import type { Target } from "../src/hud/targetCommands.ts";

// The game's real screen, run from the pinned cache. Needs the local cache mirror.
const local = path.resolve(import.meta.dirname, "../../../.local"), table = path.resolve(import.meta.dirname, "../../../data/rs3/cs2-opcodes-952.json");
const skip = !new GroupStore(path.join(local, "cache")).has(3, SCREEN);

const id = (group: number, component: number) => (group << 16) | component;
const BACKPACK = 1473, BACKPACK_PLACE = id(SCREEN, 105), ITEMS = id(BACKPACK, 5), BACKPACK_ITEMS = 93, SHRIMPS = 315, EAT = 1;
const TARGET = 1490, TARGET_PLACE = id(1488, 4), TARGET_LIFE = id(TARGET, 34), SHOW_TARGET = 82, NPC_TARGET = 623;
const DIALOGUE = 1184, DIALOGUE_PLACE = id(SCREEN, 796), DIALOGUE_TEXT = id(DIALOGUE, 10), CONTINUE = id(DIALOGUE, 15);

async function openHud(target: Target | null = null) {
  const store = new GroupStore(path.join(local, "cache"), { offline: true });
  const source = {
    cacheId: PINNED_CACHE.id,
    groupFiles: async (major: number, group: number) => splitArchive(decompressContainer((await store.getGroup(major, group))!), (await store.refTable(major)).groups.get(group)!.childIds),
    hasGroup: async (major: number, group: number) => (await store.refTable(major)).groups.has(group),
  };
  let clock = 0;
  const sent: ClientPacket[] = [], errors: string[] = [], walkMarkers: number[] = [], menu = new Minimenu();
  const hud = new Hud(source, opcodeTableFromEntries(JSON.parse(fs.readFileSync(table, "utf8")).opcodes), { width: 1280, height: 834 }, {
    clock: () => clock, held: () => ({ shift: false, ctrl: false, alt: false }), playerName: () => "Ann", combatLevel: () => 3, tile: () => 0, usePlayer() {}, target: () => target,
    send: (p) => sent.push(p), chat: new ChatHistory(), menu, options: new ClientOptions(), appearance: { look: null }, setWalkMarker: (model) => { walkMarkers.push(model); },
  });
  hud.onError = (message) => errors.push(message);
  await hud.prepare();
  const pass = async (cycles = 5) => { await hud.settled(); for (let i = 0; i < cycles; i++) { clock++; hud.cycle(); await hud.settled(); } };
  const textOf = (uid: number) => { const { content } = hud.components.get(uid); return content.kind === "text" ? content.text : undefined; };
  return { hud, sent, errors, pass, textOf, walkMarkers, menu };
}

test("Death's window draws what he holds and what it costs, and asks with labelled buttons", { skip }, async () => {
  const DEATH = 1626, HELD = 676, COAL = 453, YES = id(DEATH, 72), INFO = id(DEATH, 74), { hud, errors, pass, textOf } = await openHud();
  const slots = [0, 1].map((slot) => ({ slot, item: COAL, amount: 1, vars: [] }));
  hud.receive({ type: "items", container: HELD, other: false, reset: true, slots });
  hud.receive({ type: "varc_longs", values: [{ id: 4829, value: 1_000_000 }, { id: 4830, value: 5 }] });
  hud.receive({ type: "varps", values: [{ id: 5435, value: (1 << 25) | (2 << 8) | (2 << 16) }, { id: 5436, value: 2 }, { id: 5433, value: 0 }] });
  hud.receive({ type: "if_open", parent: id(SCREEN, 772), group: DEATH, modal: true });
  hud.receive({ type: "if_text", component: YES, text: "Yes" });
  await pass();
  const { content } = hud.components.get(YES);
  assert.deepEqual([errors, content.kind === "button" && content.label.text], [[], "Yes"]);
  assert.equal(textOf(id(DEATH, 51))?.replace(/<[^>]*>/g, ""), "1,100", "a thousandth of the one, at least 100 for the other");
  // the marks before the rules hang in a layer that is itself a made child
  const made = [...Array(2 ** 14).keys()].map((i) => hud.components.child(INFO, i)).filter((uid) => uid !== undefined);
  assert.ok(made.some((uid) => made.includes(hud.components.parent(uid))), "children within children");
  const OVERFLOW_TAB = id(DEATH, 82), { box } = hud.layout().shown.get(OVERFLOW_TAB)!;
  assert.ok(hud.pointer.at(box.x + box.width / 2, box.y + box.height / 2).path.some(({ uid }) => uid === OVERFLOW_TAB), "also where its icon is");
});

test("items in the backpack have the options the server allows, and say which item was used", { skip }, async () => {
  const { hud, sent, errors, pass } = await openHud();
  hud.receive({ type: "items", container: BACKPACK_ITEMS, other: false, reset: true, slots: [{ slot: 2, item: SHRIMPS, amount: 1, vars: [] }] });
  hud.receive({ type: "if_open", parent: BACKPACK_PLACE, group: BACKPACK, modal: false });
  hud.receive({ type: "if_events", component: ITEMS, from: 0, to: 27, events: IfEvent.op(EAT) });
  await pass();
  const shrimps = hud.components.child(ITEMS, 2)!;
  hud.pointer.choose(shrimps, EAT);
  hud.pointer.choose(shrimps, EAT + 1);
  await pass();
  assert.deepEqual(sent, [{ type: "ready" }, { type: "if_button", component: ITEMS, child: 2, item: SHRIMPS, option: EAT }]);
  assert.deepEqual(errors, []);
});

test("a backpack slot has the options of the item that is in it now, and none of the one before it", { skip }, async () => {
  const LOGS = 42297, WATER = 42302, FILL_BACKPACK = 8679, { hud, errors, pass } = await openHud();
  const put = async (item: number) => { hud.receive({ type: "items", container: BACKPACK_ITEMS, other: false, reset: true, slots: [{ slot: 2, item, amount: 1, vars: [] }] }); hud.receive({ type: "script", id: FILL_BACKPACK, args: [id(BACKPACK, 0)] }); await pass(); return hud.components.get(hud.components.child(ITEMS, 2)!).menuOptions.filter(Boolean); };
  hud.receive({ type: "if_open", parent: BACKPACK_PLACE, group: BACKPACK, modal: false });
  await pass();
  const water = await put(WATER), logs = await put(LOGS);
  assert.ok(water.includes("Empty") && logs.includes("Light"), `${water} / ${logs}`);
  assert.deepEqual(await put(WATER), water);
  assert.deepEqual(errors, []);
});

test("what is said of a panel before it opens, and while it opens again, stays; closing it forgets that", { skip }, async () => {
  const { hud, sent, errors, pass, textOf } = await openHud();
  const open = () => hud.receive({ type: "if_open", parent: DIALOGUE_PLACE, group: DIALOGUE, modal: false });
  hud.receive({ type: "if_text", component: DIALOGUE_TEXT, text: "first" });
  open(); await pass();
  assert.equal(textOf(DIALOGUE_TEXT), "first");
  open(); await pass();
  assert.equal(textOf(DIALOGUE_TEXT), "first");
  hud.pointer.resume(CONTINUE);
  assert.deepEqual(sent.map((p) => p.type), ["ready", "resume"]);
  hud.receive({ type: "if_close", parent: DIALOGUE_PLACE });
  open(); await pass();
  assert.notEqual(textOf(DIALOGUE_TEXT), "first");
  assert.deepEqual(errors, []);
});

test("the window of who is fought follows them and tells their life points", { skip }, async () => {
  let x = 500;
  const { hud, errors, pass, textOf } = await openHud({ type: 25282, overlayHeight: 400, at: () => ({ x, y: 300 }), box: () => ({ x: x - 40, y: 300, width: 80, height: 100 }) });
  hud.receive({ type: "if_open", parent: id(SCREEN, 860), group: 1488, modal: false });
  hud.receive({ type: "varps", values: [{ id: NPC_TARGET, value: 16 }] });
  hud.receive({ type: "npc_life", index: 16, now: 197, most: 250 });
  hud.receive({ type: "target", who: [{ npc: true, index: 16 }] });
  hud.receive({ type: "if_open", parent: TARGET_PLACE, group: TARGET, modal: false });
  hud.receive({ type: "script", id: SHOW_TARGET, args: ["Rat", 3, 256, 0, 0, 0] });
  await pass();
  assert.equal(textOf(id(TARGET, 21)), "Rat");
  assert.equal(textOf(TARGET_LIFE), "197");
  const left = () => hud.layout().shown.get(id(TARGET, 13))!.box.x, before = left();
  x += 60; await pass();
  assert.equal(left() - before, 60);
  assert.deepEqual(errors, []);
});

test("the game's setting for walk markers turns the square on the ground on and off", { skip }, async () => {
  const OPTIONS = 9451, MODEL = 140162, { hud, errors, pass, walkMarkers } = await openHud(), now = async (value: number) => { hud.receive({ type: "varps", values: [{ id: OPTIONS, value }] }); await pass(); return walkMarkers.at(-1); };
  hud.receive({ type: "if_open", parent: BACKPACK_PLACE, group: BACKPACK, modal: false });
  await pass();
  assert.deepEqual([await now(8457), await now(8456), await now(8457)], [MODEL, -1, MODEL]);
  assert.deepEqual(errors, []);
});

test("picking from a drop-down list closes it and tells the script", { skip }, async () => {
  const { hud, errors, pass } = await openHud();
  hud.receive({ type: "if_open", parent: DIALOGUE_PLACE, group: DIALOGUE, modal: false });
  await pass();
  const uid = hud.components.create(id(SCREEN, 61), 16, 900);
  hud.components.edit(uid, { x: 10, y: 10, width: 100, height: 20, stylesheet: 114, content: hud.styles.apply(114, { ...hud.components.get(uid).content, entries: ["a", "b", "c"].map((text, at) => ({ id: at * 10, text, chosen: false })) } as never) });
  const { box } = hud.layout().shown.get(uid)!, press = (x: number, y: number) => { hud.pointer.move(x, y); hud.pointer.press(); hud.pointer.release(); };
  const chosen = () => { const { content } = hud.components.get(uid); return content.kind === "list" ? content.entries.filter((e) => e.chosen).map((e) => e.id) : []; };
  press(box.x + 5, box.y + 5);
  assert.equal(hud.lists.open?.uid, uid);
  press(box.x + 5, box.y + box.height + 7 + 20 + 5); // past the edge of its body, on the second row
  assert.deepEqual([chosen(), hud.lists.open], [[10], null]);
  press(box.x + 5, box.y + 5); press(box.x + 400, box.y + 5);
  assert.deepEqual([chosen(), hud.lists.open], [[10], null]);
  assert.deepEqual(errors, []);
});

test("hovering map icons runs the cache tooltip and leaving the map hides it", { skip }, async () => {
  const { hud, errors, pass } = await openHud();
  hud.receive({ type: "if_open", parent: id(SCREEN, 32), group: 1421, modal: false });
  hud.receive({ type: "if_open", parent: id(SCREEN, 846), group: 1422, modal: true });
  await pass();
  const bank = { element: 560, box: { x: 510, y: 210, width: 23, height: 23 } };
  const quest = { element: 1341, box: { x: 550, y: 210, width: 23, height: 23 } };
  const hover = new WorldMapHover(hud, { iconAt: (_, x) => x < 540 ? bank : quest });
  const texts = () => [...hud.layout().shown.values()].flatMap(({ uid, definition: { content } }) => uid >>> 16 === 1486 && content.kind === "text" ? [content.text] : []);
  const over = async (x: number) => {
    hud.pointer.move(x, 220);
    for (let i = 0; i < 32; i++) { hover.update(false); await pass(1); }
  };
  await over(520);
  assert.deepEqual(texts(), ["Bank"]);
  await over(560);
  assert.ok(texts().includes("Cook's Assistant"));
  assert.ok(texts().includes("Ready to Start"));
  hud.pointer.move(-1, -1);
  hover.update(false);
  await pass();
  assert.equal(hud.holder(1486), undefined);

  await over(520);
  assert.deepEqual(texts(), ["Bank"]);
  hud.vars.setBit(14112, 1);
  hover.update(false);
  await pass();
  assert.equal(hud.holder(1486), undefined);
  assert.deepEqual(errors, []);
});

test("a link of the world map opens the map on its other side at its entrance, and a lodestone asks before the server hears of it", { skip }, async () => {
  const { hud, sent, errors, pass } = await openHud(), LINK = 491, BACK = 54, LUMBRIDGE = 3612, LOCKED = 3613, YES = id(1612, 11);
  hud.receive({ type: "varcs", numbers: [674, 622].map((focus) => ({ id: focus, value: (3233 << 14) | 3222 })), texts: [] });
  hud.receive({ type: "if_open", parent: id(SCREEN, 32), group: 1421, modal: false });
  hud.receive({ type: "if_open", parent: id(SCREEN, 846), group: 1422, modal: true });
  hud.receive({ type: "if_open", parent: id(1422, 77), group: 1612, modal: false });
  hud.receive({ type: "if_events", component: YES, from: 1, to: 35, events: IfEvent.op(1) });
  await pass();
  await hud.worldMap.loadElements();
  const store = new GroupStore(path.join(local, "cache"), { offline: true });
  const pictures = new WorldMapPictures({ refTable: (major: number) => store.refTable(major) } as CacheClient, {} as never, hud, () => Promise.reject(new Error("not here")), () => {});
  await store.refTable(12); await pass(1);
  const box = { x: 0, y: 0, width: 20, height: 20 };
  const click = async (...elements: number[]) => {
    Object.assign(pictures, { drawnIcons: { map: hud.worldMap.id, view: box, icons: elements.map((element) => ({ element, box })) } });
    const options = pictures.options(5, 5);
    options[0]?.act();
    await pass(60);
    return options.map(({ verb, name }) => `${verb} ${name}`);
  };
  const shown = () => { const { id: map, center, zoom } = hud.worldMap; return [map, center.x, center.y, zoom]; };
  assert.equal(hud.worldMap.id, 28);
  assert.deepEqual(await click(LINK, 1341), ["Open Map"], "below an icon that does nothing");
  assert.deepEqual(shown(), [31, 3210, 9616, 50]);
  await click(BACK);
  assert.deepEqual(shown(), [28, 3209, 3216, 75]);

  assert.deepEqual(await click(LOCKED), []);
  assert.deepEqual(await click(LUMBRIDGE), ["Teleport to"]);
  assert.equal(hud.layout().shown.has(id(1612, 1)), true);
  sent.length = 0;
  const { box: yes } = hud.layout().shown.get(hud.components.child(YES, 10)!)!;
  hud.pointer.options(yes.x + 5, yes.y + 5)[0].act();
  assert.deepEqual(sent, [{ type: "if_button", component: YES, child: 10, item: -1, option: 1 }]);

  for (const parent of [id(SCREEN, 846), id(1422, 77)]) hud.receive({ type: "if_close", parent }); // as the server closes them
  hud.receive({ type: "if_open", parent: id(SCREEN, 846), group: 1422, modal: true });
  hud.receive({ type: "if_open", parent: id(1422, 77), group: 1612, modal: false });
  await pass();
  assert.deepEqual([hud.holder(1612), hud.layout().shown.has(id(1612, 1))], [id(1422, 77), false], "the next time it does not ask by itself");
  assert.deepEqual(errors, []);
});

test("what stops the mouse keeps the wheel and a click from what is below it: the panels of the world map from the map", { skip }, async () => {
  const { hud, errors, pass } = await openHud(), KEY_LIST = { x: 110, y: 600 }, OVERVIEW = { x: 110, y: 140 }, ICON = { x: 700, y: 700 }, ZOOM = id(SCREEN, 38);
  hud.receive({ type: "if_hide", component: id(SCREEN, 29), hidden: false }); // the part of the screen with the game
  hud.receive({ type: "varcs", numbers: [674, 622].map((focus) => ({ id: focus, value: (3233 << 14) | 3222 })), texts: [] });
  hud.receive({ type: "if_open", parent: id(SCREEN, 32), group: 1421, modal: false });
  hud.receive({ type: "if_open", parent: id(SCREEN, 846), group: 1422, modal: true });
  await pass(60);
  const under = ({ x, y }: typeof ICON) => hud.pointer.at(x, y).path.map(({ uid }) => uid);
  assert.ok(under(ICON).includes(id(1422, 4)) && under(ICON).includes(ZOOM));
  for (const { x, y } of [KEY_LIST, OVERVIEW]) {
    const { zoom, center } = hud.worldMap;
    assert.ok(!under({ x, y }).includes(ZOOM));
    hud.pointer.move(x, y); assert.ok(hud.pointer.wheel(1), "not for the world either"); await pass();
    assert.deepEqual([hud.worldMap.zoom, hud.worldMap.center], [zoom, center]);
  }
  const { zoom } = hud.worldMap;
  hud.pointer.move(ICON.x, ICON.y); hud.pointer.wheel(1); await pass();
  assert.ok(hud.worldMap.zoom < zoom, "on the map itself it zooms");
  const panel = [40, 42].map((part) => id(1422, part));
  for (const part of panel) hud.components.input(part, Input.stopsMouse, [0]);
  assert.ok(under(KEY_LIST).includes(ZOOM), "a script can let it through");
  for (const part of panel) hud.components.input(part, Input.stopsMouse, [1]);

  const ui: GameInterface = Object.assign(Object.create(GameInterface.prototype), { hud, menu: { open: false }, scale: 1 });
  const clicks = (from: typeof ICON, to: typeof ICON) => { ui.move(from.x, from.y); ui.press(); ui.move(to.x, to.y); ui.release(); return !ui.dragged; };
  assert.equal(clicks(ICON, ICON), true);
  assert.equal(clicks(KEY_LIST, KEY_LIST), true);
  assert.equal(clicks(KEY_LIST, ICON), false);
  assert.equal(clicks(ICON, KEY_LIST), false);
  hud.worldMap.width = hud.worldMap.height = 800;
  const before = hud.worldMap.center;
  assert.equal(clicks(OVERVIEW, ICON), false);
  assert.notDeepEqual(hud.worldMap.center, before, "the overview still leads the map");
  assert.deepEqual(errors, []);
});

test("the right-click menu can be closed without choosing", { skip }, async () => {
  const OPEN_MENU = 12834, CLOSE_MENU = 14228, MENU = id(1322, 1), { hud, errors, pass, menu } = await openHud();
  await pass();
  hud.run(OPEN_MENU, [200, 200, ...menu.show([{ kind: 0, verb: "Cancel", name: "", act: () => assert.fail("chosen") }])]);
  await pass();
  assert.deepEqual([menu.open, hud.components.hidden(MENU)], [true, false]);
  hud.run(CLOSE_MENU, []);
  await pass();
  assert.deepEqual([menu.open, hud.components.hidden(MENU), errors], [false, true, []]);
});

test("the trade window shows both offers apart, says whose it is and weighs what they are worth", { skip }, async () => {
  const TRADE = 335, OFFERED = 90, MINE = id(TRADE, 14), THEIRS = id(TRADE, 17), { hud, errors, pass, textOf } = await openHud();
  const offer = (other: boolean, item: number, amount: number) => hud.receive({ type: "items", container: OFFERED, other, reset: true, slots: [{ slot: 0, item, amount, vars: [] }] });
  hud.receive({ type: "long_varps", values: [{ id: 10894, value: 2n ** 40n }, { id: 10895, value: 1n }] });
  offer(true, SHRIMPS, 1); offer(false, 995, 12_345);
  hud.receive({ type: "varcs", numbers: [{ id: 3678, value: -1 }], texts: [{ id: 2519, value: "Bob" }] });
  hud.receive({ type: "if_open", parent: id(SCREEN, 781), group: TRADE, modal: true });
  hud.receive({ type: "script", id: 150, args: [MINE, OFFERED, 4, 7, 0, -1, "Remove", "", "", "", "", "", "", "", "", 0] });
  hud.receive({ type: "script", id: 695, args: [THEIRS, OFFERED, 4, 7, 0, -1, "Value", "", "", "", "", "", "", "", ""] });
  await pass();
  const shown = (on: number) => { const { content } = hud.components.get(hud.components.child(on, 0)!); return content.kind === "graphic" ? [content.item?.id, content.item?.amount] : content.kind; };
  assert.deepEqual([shown(MINE), shown(THEIRS)], [[995, 12_345], [SHRIMPS, 1]]);
  assert.deepEqual([textOf(id(TRADE, 34)), textOf(id(TRADE, 35))].map((text) => text?.replace(/<[^>]*>/g, "")), ["1,099,511,627,776 coins", "1 coin"]);
  assert.deepEqual(errors, []);
});

test("the window of the talents draws the whole tree and says what the chosen one costs or lacks", { skip }, async () => {
  const WELL = 1222, NODES = id(WELL, 27), [NAME, COST, AVAILABLE, EARNED] = [39, 36, 26, 18].map((child) => id(WELL, child)), NECROMANCY = 28, { hud, errors, pass, textOf } = await openHud();
  const plain = (uid: number) => textOf(uid)?.replace(/<[^>]*>/g, ""), choose = async (tier: number, node: number) => { hud.receive({ type: "varps", values: [{ id: 11092, value: tier }, { id: 11093, value: node }] }); await pass(); return [plain(NAME), plain(COST)]; };
  hud.receive({ type: "stats", stats: [{ skill: NECROMANCY, level: 2, xp: 100 }] });
  hud.receive({ type: "varps", values: [{ id: 11089, value: 1 }, { id: 11091, value: 7599 }, { id: 11092, value: -1 }, { id: 11093, value: -1 }] });
  hud.receive({ type: "if_open", parent: id(SCREEN, 772), group: WELL, modal: true });
  hud.receive({ type: "script", id: 17733, args: [7599, -1, -1, 0, 20000, 1, 1, 21] });
  await pass();
  const made = [...Array(2 ** 13).keys()].filter((i) => hud.components.child(NODES, i) !== undefined && i % 256);
  assert.deepEqual(made, [1, 4097, ...[4353, 4609, 4865, 5121, 5377].flatMap((first, i) => Array.from({ length: [3, 4, 5, 5, 2][i] }, (_, n) => first + n))], "child 1 and up of each tier, 256 apart");
  assert.deepEqual([plain(AVAILABLE), plain(EARNED)], ["1", "Points Earned: 1/21"]);
  const [name, cost] = await choose(0, 0);
  assert.equal(name, "Conjure Skeleton Warrior");
  assert.match(cost!, /^Cost: 1 .*Talent Point$/);
  assert.deepEqual(await choose(1, 0), ["Command Skeleton Warrior", "You do not meet the requirements to unlock this talent"]);
  assert.deepEqual(errors, []);
});

test("the window to choose a ritual has what it takes, and radio buttons for what can be used", { skip }, async () => {
  const CHOOSING = 1224, RITUALS = id(CHOOSING, 34), INPUTS = id(CHOOSING, 24), NAME = id(CHOOSING, 10), QUEST = 10982, SHOWS = 11112, FOCUS = 11181, MAKESHIFT = 1, LESSER_COMMUNION = 16;
  const { hud, errors, pass, textOf, sent } = await openHud();
  const open = async (quest: number) => {
    hud.receive({ type: "varps", values: [{ id: QUEST, value: quest }, { id: FOCUS, value: 1 }, { id: SHOWS, value: quest > 50 ? 128 : 0 }] });
    hud.receive({ type: "if_open", parent: id(SCREEN, 772), group: CHOOSING, modal: true });
    for (const list of [RITUALS, INPUTS]) hud.receive({ type: "if_events", component: list, from: 0, to: 100, events: IfEvent.op(1) } as never);
    await pass();
    return [...Array(101).keys()].filter((i) => hud.components.child(RITUALS, i) !== undefined);
  };
  assert.deepEqual(await open(50), [MAKESHIFT], "in the quest there is one, numbered by what lies on the pedestal");
  assert.equal(textOf(NAME), "Makeshift communion");
  hud.receive({ type: "if_close", parent: id(SCREEN, 772) } as never);
  await pass();
  const rows = await open(200), press = (uid: number, x: number, y: number) => { const { box } = hud.layout().shown.get(uid)!; hud.pointer.move(box.x + x, box.y + y); hud.pointer.press(); hud.pointer.release(); };
  assert.ok(rows.length > 10 && !rows.includes(MAKESHIFT));
  press(hud.components.child(RITUALS, LESSER_COMMUNION)!, 5, 5);
  await pass();
  const group = hud.components.child(INPUTS, 0)!, options = () => { const { content } = hud.components.get(group); return content.kind === "radio" ? content.options.map((o) => (o.chosen ? -o.id : o.id)) : []; };
  assert.deepEqual([textOf(NAME), options()], ["Lesser communion", [16, 17, 18, 19, 20, 21]], "bones and mementos, none chosen yet");
  press(group, 5, 2 * (18 + 4) + 5);
  assert.deepEqual([options(), sent.filter((p) => p.type === "if_button")], [[16, 17, -18, 19, 20, 21], [{ type: "if_button", component: INPUTS, child: 0, item: 18, option: 1 }]]);
  assert.deepEqual(errors, []);
});
