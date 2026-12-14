// The mouse of the real client on the game's own windows, with our real server behind them. Needs the local cache mirror.
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { GroupStore } from "../../../cache-service/src/store.ts";
import { GameInterface } from "../src/gameInterface.ts";
import { Mouse } from "../src/mouse.ts";
import { Input } from "../../rs3-ui/src/hud/pointer.ts";

const local = path.resolve(import.meta.dirname, "../../../.local");
const skip = !new GroupStore(path.join(local, "cache")).has(3, 517);

type Point = { x: number; y: number };
const LOGS = 1511, SWORD = 1277, WORLD = { x: 20, y: 60 }, LAST_AMOUNT = 111;
const TITLE = "517:0", DEPOSIT_ALL = "517:39", DEPOSIT_WORN = "517:42", SLOT = (n: number) => `517:15,${n}`, AMOUNT = "517:114", OVER_AMOUNT = "517:115";

/** A player at the bank with two things in the backpack and a sword worn. */
async function atTheBank() {
  const { startGame } = await import("../../../tools/ui/game.ts"), { openBank } = await import("../../rs3-server/src/bank.ts");
  const game = await startGame(), { hud, player, uidOf, sent } = game;
  for (const id of [LOGS, SWORD]) player.backpack.add(id);
  player.worn.set(3, { id: SWORD, amount: 1 });
  await game.act(() => openBank(player));

  const page = new EventTarget(), canvas = new EventTarget(), walks: string[] = [];
  Object.assign(globalThis, { addEventListener: page.addEventListener.bind(page) });
  const ui: GameInterface = Object.assign(Object.create(GameInterface.prototype), { hud, menu: { open: false }, minimap: { state: 1 }, scale: 1, clock: 0, repeated: new Map() });
  new Mouse({ canvas, ui: () => ui, world: { pickTile: () => ({ x: 1, y: 2 }) }, menu: { at: () => ({ first: [], low: [] }) }, walk: (x: number, y: number) => walks.push(`${x},${y}`), mark() {} } as unknown as ConstructorParameters<typeof Mouse>[0]);
  const event = (type: string, { x, y }: Point) => Object.assign(new Event(type), { clientX: x, clientY: y });
  const boxOf = (on: string) => hud.layout().shown.get(uidOf(on)!)?.box;
  const at = (on: string | Point) => { if (typeof on !== "string") return on; const { x, y, width, height } = boxOf(on)!; return { x: x + width / 2, y: on === TITLE ? y + 8 : y + height / 2 }; };
  /** Presses on one thing and lets go on another, with time for scripts in between; gives the buttons that the server heard of. */
  const click = async (on: string | Point, off = on, between = async () => {}) => {
    const from = at(on), to = at(off), before = sent.length;
    ui.move(from.x, from.y); page.dispatchEvent(event("pointerdown", from)); ui.press();
    await between();
    ui.move(to.x, to.y); ui.release(); canvas.dispatchEvent(event("click", to));
    const heard = sent.slice(before).flatMap((p) => (p.type === "if_button" ? [[p.component, p.child]] : []));
    await game.ticks(2);
    return heard;
  };
  const address = (on: string) => { const { component, child } = hud.pointer.address(uidOf(on)!); return [component, child]; };
  const type = async (code: string, key: string) => { ui.key({ code, key, shiftKey: false, ctrlKey: false, altKey: false, repeat: false, getModifierState: () => false } as unknown as KeyboardEvent); await hud.settled(); };
  return { ...game, ui, click, walks, address, boxOf, type };
}

test("a click counts only where it began: not for a window it slips off, nor for another button", { skip }, async () => {
  const { click, walks, address, player, hud, uidOf, errors } = await atTheBank();
  for (const [from, to] of [[TITLE, WORLD], [DEPOSIT_WORN, DEPOSIT_ALL], [WORLD, DEPOSIT_ALL], [SLOT(0), SLOT(1)], [SLOT(0), WORLD]]) assert.deepEqual([await click(from, to), walks], [[], []]);
  assert.deepEqual([player.backpack.items.length, player.worn.items.length], [2, 1]);
  assert.deepEqual([await click(WORLD), walks], [[], ["1,2"]]);
  const first = address(SLOT(0)), anew = async () => { const uid = uidOf(SLOT(0))!, { definition } = hud.layout().shown.get(uid)!; hud.components.edit(hud.components.create(first[0], 5, first[1]), definition); };
  assert.deepEqual(await click(SLOT(0), SLOT(0), anew), [first], "also when scripts make the slot anew in between");
  assert.deepEqual(await click(DEPOSIT_WORN), [address(DEPOSIT_WORN)]);
  assert.deepEqual([player.worn.items.length, errors], [0, []]);
});

test("the wheel is the camera's over the world, though the frame around it stops the mouse, and a window's over a window", { skip }, async () => {
  const { hud, ui, uidOf, boxOf, errors } = await atTheBank(), FRAME = uidOf("1477:29")!;
  hud.components.input(FRAME, Input.stopsMouse, [1]); await hud.settled();
  const wheelAt = ({ x, y }: Point) => { ui.move(x, y); return ui.wheel(1); };
  assert.equal(hud.pointer.at(WORLD.x, WORLD.y).blocked, true);
  assert.equal(wheelAt(WORLD), false, "it is for the camera");
  const { x, y, width, height } = boxOf("517:0")!;
  assert.equal(wheelAt({ x: x + width / 2, y: y + height / 2 }), true);
  Object.assign(ui, { scale: 0.5 }); // a small window: the interface is drawn at half the size
  assert.deepEqual([ui.covers((x + width / 2) / 2, (y + height / 2) / 2), ui.covers(WORLD.x / 2, WORLD.y / 2)], [true, false]);
  assert.deepEqual(errors, []);
});

test("the number beside X in the bank can be typed, though its click puts a layer over it, and presses no shortcuts", { skip }, async () => {
  const { click, address, player, sent, boxOf, type, ticks, errors, hud } = await atTheBank();
  const covered = async () => { await hud.settled(); assert.ok(boxOf(OVER_AMOUNT)); };
  assert.deepEqual(await click(AMOUNT, AMOUNT, covered), [address(AMOUNT)]);
  const before = sent.length;
  await type("Digit4", "4"); await type("Digit2", "2"); await type("Enter", "Enter"); await ticks(2);
  assert.deepEqual(sent.slice(before).filter((p) => p.type === "if_button" || p.type.startsWith("resume")), [{ type: "resume_number", value: 42 }]);
  assert.deepEqual([player.vars.get(LAST_AMOUNT), player.worn.items.length, boxOf(OVER_AMOUNT)], [42, 1, undefined]);
  await click(AMOUNT, AMOUNT, covered); await type("Digit7", "7"); await type("Escape", "Escape"); await ticks(2);
  assert.deepEqual([player.vars.get(LAST_AMOUNT), player.scripts.running, player.screen.isOpen(517), errors], [42, false, true, []]);
});

test("Esc has its meaning again however a window went that had taken the keys", { skip }, async () => {
  const { startGame } = await import("../../../tools/ui/game.ts"), { openNetwork } = await import("../../rs3-server/src/content/lodestones.ts"), { openBigWindow } = await import("../../rs3-server/src/content/bigWindows.ts");
  const game = await startGame(), { hud, player, uidOf, act } = game, KEYS = uidOf("1477:9")!, ESC = 13, MARKET = 5;
  const key = () => hud.components.get(KEYS)!.shortcuts[0].key;
  const opens: Record<string, () => void> = {
    "the lodestones": () => openNetwork(player), "the market": () => openBigWindow(player, MARKET), "a place to wake up": () => player.screen.openModal(720, "1477:781"),
    "what to make": () => { player.screen.openModal(1370, "1477:781"); player.screen.openModal(1371, "1370:0"); }, "edit mode": () => player.screen.openModal(1475, "1477:857"),
  };
  assert.equal(key(), ESC);
  for (const [name, open] of Object.entries(opens)) {
    await act(open);
    assert.notEqual(key(), ESC, name);
    await act(() => player.interrupt());
    assert.equal(key(), ESC, name);
  }
  await act(opens["the lodestones"]);
  await game.click("1092:66"); // its own cross, which gives them back itself
  assert.deepEqual([key(), player.screen.hasModal], [ESC, false]);
  await act(opens["the lodestones"]);
  await act(() => player.screen.openModal(1500)); // in the same place
  assert.notEqual(key(), ESC);
  await act(() => player.interrupt());
  assert.equal(key(), ESC);
});

test("the button in the ribbon closes a window and opens the menu behind Esc, and Esc closes that", { skip }, async () => {
  const { startGame } = await import("../../../tools/ui/game.ts"), { openShop } = await import("../../rs3-server/src/content/shop.ts"), { openBank } = await import("../../rs3-server/src/bank.ts");
  const game = await startGame(), { hud, player, uidOf, act, click } = game, KEYS = uidOf("1477:9")!, ESC = 13, GEAR = "1431:0,5", MENU = uidOf("1477:851")!;
  const now = () => [hud.components.get(KEYS)!.shortcuts.find((s) => s.option === 1)?.key, hud.layout().shown.has(MENU), player.screen.hasModal];
  const receive = hud.receive.bind(hud), WATCHER = uidOf("1477:28")!;
  hud.receive = (p) => { receive(p); if (p.type === "script") hud.fire(WATCHER, "subchange"); }; // as in the browser, where that can come at any time
  for (const [name, open] of Object.entries<() => void>({ "a shop": () => openShop(player, 1), "a trade": () => player.screen.openModal(335, "1477:781"), "the bank": () => openBank(player), nothing: () => {} })) {
    await act(open);
    await click(GEAR);
    assert.deepEqual(now(), [ESC, true, false], name);
    await act(() => hud.pointer.choose(KEYS, 1)); // what Esc does
    assert.deepEqual(now(), [ESC, false, false], name);
  }
});

test("a shop says about an item what it is, also when it is chosen again and the client draws in between", { skip }, async () => {
  const { startGame } = await import("../../../tools/ui/game.ts"), { openShop } = await import("../../rs3-server/src/content/shop.ts");
  const game = await startGame(), { hud, player, uidOf, act, click, errors } = game, receive = hud.receive.bind(hud), PICKAXES = "1265:20,0";
  const text = (on: string) => { const { content } = hud.components.get(uidOf(on)!); return content.kind === "text" ? content.text : ""; }, about = () => [text("1265:59"), text("1265:63")];
  await act(() => openShop(player, 1));
  await click(PICKAXES);
  const said = about();
  assert.ok(said.every(Boolean), said.join("|"));
  hud.receive = (p) => { receive(p); hud.cycle(); };
  for (const option of [7, 1, 2]) { await click(PICKAXES, option); assert.deepEqual(about(), said, `option ${option}`); } // refused, as there is no money
  assert.deepEqual(errors, []);
});
