// Our prices and limits beside those that the client's own scripts work out, so that no shop asks anything else than its window says.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { PINNED_CACHE } from "../../../cache-service/src/pin.ts";
import { SyncMirror } from "../../rs3-collision/src/syncMirror.ts";
import { Index, locateFile } from "../../rs3-formats/src/archive.ts";
import { CONTAINER_CONFIG_GROUP } from "../../rs3-formats/src/containerType.ts";
import { decodeScript, opcodeTableFromEntries, type Cs2Script } from "../../rs3-formats/src/cs2.ts";
import { buyPrice, mostToBuy, mostToSell, sellPrice, type Asked } from "../../rs3-mechanics/src/shops.ts";
import { Cs2Vm } from "../../rs3-ui/src/cs2vm.ts";
import { CommandSet, type Commanded } from "../../rs3-ui/src/hud/commandSet.ts";
import { valueCommands } from "../../rs3-ui/src/hud/valueCommands.ts";
import { scriptConfig } from "../../rs3-ui/src/scriptConfig.ts";
import { gameData } from "../src/gameData.ts";

const cacheDir = path.resolve(import.meta.dirname, "../../../.local/cache"), opcodeFile = path.resolve(import.meta.dirname, "../../../data/rs3/cs2-opcodes-952.json");
const options = { skip: !fs.existsSync(path.join(cacheDir, String(PINNED_CACHE.id), "255/255.dat")) && "no local mirror" };
const BUY = 2720, SELL = 6077, LIMIT = 6074, BACKPACK = 93;
const VIEWED = 299, SLOT = 301, AMOUNT = 302, CONTAINER = 304, CURRENCY = 306, DISCOUNT = 28740, CHIMES_UPGRADE = 33145;

/** The client's scripts with only what those three use: the cache, some variables, and one kind of item in the container that is looked at. */
function client() {
  const mirror = new SyncMirror(cacheDir), table = opcodeTableFromEntries(JSON.parse(fs.readFileSync(opcodeFile, "utf8")).opcodes), data = gameData(cacheDir);
  const vars = new Map<number, number>(), bits = new Map<number, number>(), viewed = { item: -1, amount: 0, free: 28 }, scripts = new Map<number, Cs2Script>();
  const groupFiles = (major: number, group: number) => mirror.groupFiles(major, group)!;
  const fileById = (major: number, id: number) => { const at = locateFile(major, id); return groupFiles(at.major, at.group).get(at.file); };
  const config = scriptConfig({ cacheId: PINNED_CACHE.id, file: (major, group, file) => groupFiles(major, group).get(file), fileById, groupFiles }, undefined!);
  const commands = new CommandSet({ active: -1 } as never), { set, from } = commands;
  valueCommands(commands, { config } as Commanded);
  set("push_var", (vm, { operand }) => vm.pushInt(vars.get((operand as { id: number }).id)!));
  set("push_varbit", (vm, { operand }) => vm.pushInt(bits.get((operand as { id: number }).id) ?? 0));
  from("oc_uncert", 1, (id) => { const item = data.item(id)!; return item.noteTemplate >= 0 ? item.note : id; });
  set("oc_cost", (vm) => vm.pushLong(BigInt(data.item(vm.popInt())!.price)));
  from("oc_param", 2, (id, key) => data.item(id)!.params[key] ?? config.paramDefault(key));
  from("oc_stackable", 1, (id) => data.item(id)!.stackability === 1);
  from("inv_getobj", 2, () => viewed.item);
  from("inv_total", 2, () => viewed.amount);
  from("inv_freespace", 1, () => viewed.free);
  let shown = "";
  set("if_settext", (vm) => { vm.popInt(); shown = vm.popString(); });
  const loadScript = (id: number) => scripts.get(id) ?? scripts.set(id, decodeScript(groupFiles(12, id).get(0)!, table)).get(id)!;
  const vm = new Cs2Vm({ loadScript, command: (instruction, vm) => commands.handlers.get(instruction.name)!(vm, instruction) });
  const run = (script: number, ...ints: number[]) => vm.run(loadScript(script), { ints }).ints[0];
  return { data, vars, bits, viewed, run, /** the amount that the window shows when asked for more and more */ limit: () => { run(LIMIT, 0x7fffffff); return shown; }, text: (n: number) => vm.run(loadScript(940), { ints: [n] }).strings[0], containers: [...groupFiles(Index.Configs, CONTAINER_CONFIG_GROUP).keys()] };
}

test("the prices of everything that any shop has are those of the client's scripts", options, (t) => {
  const { data, vars, bits, run, containers } = client(), known: Asked = { listed: data.listed, bit: (id) => bits.get(id) ?? 0 };
  const items = new Set(containers.flatMap((id) => data.container(id)!.stock.map((line) => line.id)));
  for (const list of [731, 732, 733, 1441, 3295, 10219, 11498]) for (const id of data.list(list)!.keys()) items.add(id);
  const wrong: string[] = [];
  let compared = 0;
  // each currency, each shop with rules of its own
  for (const [container, currency, discount = 0, upgrade = 0] of [[1, 0], [305, 1], [325, 2], [414, 3], [1, 4], [749, 5], [798, 6], [811, 6, 0, 1], [812, 6, 0, 2], [813, 6, 0, 3], [1, 7], [41, 0], [41, 2], [786, 0], [786, 0, 25], [1016, 0], [1017, 0]]) {
    vars.set(CONTAINER, container).set(CURRENCY, currency);
    bits.set(DISCOUNT, discount).set(CHIMES_UPGRADE, upgrade);
    for (const id of items) {
      const item = data.item(id)!, plain = item.noteTemplate >= 0 ? data.item(item.note)! : item, till = { container, currency };
      const ours = [buyPrice(plain, till, known), sellPrice(plain, till, known)], theirs = [run(BUY, id), run(SELL, currency, id, container)];
      compared++;
      if (ours.join() !== theirs.join()) wrong.push(`${id} ${item.name} in ${container} for ${currency}: ${ours}, the client has ${theirs}`);
    }
  }
  t.diagnostic(`${items.size} items, ${compared} pairs of prices`);
  assert.deepEqual(wrong.slice(0, 10), []);
});

test("the window lets nobody choose more or less than the server's limit", options, () => {
  const { data, vars, viewed, limit, text } = client(), known: Asked = { listed: data.listed, bit: () => 0 }, till = { container: 1, currency: 0 };
  vars.set(CONTAINER, 1).set(CURRENCY, 0).set(SLOT, 0);
  for (const id of [1357, 314, 556, 12183, 1038, 4151, 995]) for (const amount of [1, 2, 27, 499, 501, 60_000, 0x7fffffff]) for (const free of [1, 5, 28]) {
    Object.assign(viewed, { item: id, amount, free });
    const item = data.item(id)!, space = item.stackability === 1 ? 0x7fffffff : free;
    vars.set(VIEWED, 1).set(AMOUNT, 1);
    assert.equal(text(mostToBuy(amount, space, buyPrice(item, till, known))), limit(), `${item.name}, ${amount} in stock, ${free} slots free`);
    vars.set(VIEWED, BACKPACK);
    assert.equal(text(mostToSell(amount, sellPrice(item, till, known))), limit(), `${item.name}, ${amount} in the backpack`);
  }
});

test("a container has its size and a shop its stock", options, () => {
  const data = gameData(cacheDir), { size, stock } = data.container(1)!;
  assert.deepEqual([data.container(BACKPACK), data.container(1 << 20)], [{ size: 28, stock: [] }, undefined]);
  assert.deepEqual([size >= stock.length, stock.length, data.container(554)!.stock.length], [true, 24, 6]); // as recorded at Bob's
  assert.equal(stock.find((line) => line.id === 1357)!.amount, 2);
});
