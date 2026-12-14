import type { Content } from "../content.ts";
import { fitBar } from "../autoBar.ts";
import { bankContent, moveItems } from "../bank.ts";
import { equip, sendWorn, unequip } from "../equipment.ts";
import { NEW_ACCOUNT_SETTINGS } from "../interface.ts";
import { levelUp, tellTotal } from "../levelUp.ts";
import { PANELS, type PanelName } from "../panels.ts";
import type { ComponentName } from "../components.ts";
import type { Player } from "../player.ts";
import { tellQuests } from "../quests.ts";
import { addToToolbelt } from "../toolbelt.ts";
import { PLAYER_OPTIONS } from "../world.ts";

const BACKPACK_SLOTS = "1473:5", WORN_SLOTS = "1464:15";
/** The buttons under the backpack; that of the price checker, whose third option takes coins out of the pouch (row 1015 of table 28 [C], child and option as a click on it sends them). */
const BACKPACK_BUTTONS = "1473:10", POUCH_BUTTON = 4865, WITHDRAW = 3, COINS = 995;
/** The windows' own close buttons: the big one in the middle, and the two for windows opened by the ribbon. */
const CLOSE_BUTTONS = ["1477:774", "1477:752", "1477:763"] as const;
/** Menu options of items as the backpack numbers its buttons; 10 is "Examine". */
const ITEM_OPTION: Record<number, number> = { 1: 0, 2: 1, 3: 2, 7: 3, 8: 4 }, EXAMINE = 10, REMOVE = 1;

/** The account summary of someone who has done nothing yet: playtime, achievements, combat masteries, collections. */
const SUMMARY_NAME = "1656:3", SUMMARY = {
  "1656:55": "<col=F0BE79>Playtime:</col> <col=FFFFFF>Click to reveal</col>", "1656:37": "0/0", "1656:42": "0/615", "1656:52": "0/1,383",
};
/** Scripts that fit its boxes to these texts and fill the rest. */
const SUMMARY_SCRIPTS = [21646, 21648, 21649, 21650, 21653, 21654];

/** Variable with the minutes since 1970 that the clock under the minimap shows, and how often to look whether it goes on. */
const CLOCK = 11489, MINUTE_MS = 60_000, CLOCK_TICKS = 5;

/** What works for everybody everywhere: the panels, the backpack, wearing things, fighting. */
export function standard(game: Content) {
  game.onDefaults((player) => player.vars.setAll(NEW_ACCOUNT_SETTINGS));
  game.onEnter((player) => {
    const { screen } = player;
    player.showLook();
    player.skills.sendAll();
    player.backpack.sendAll();
    player.coinPouch.sendAll();
    sendWorn(player);
    player.setLifePoints(player.lifePoints);
    screen.start();
    screen.fills.set("hero", () => fillSummary(player));
    screen.openPanel(...(Object.keys(PANELS) as PanelName[]));
    player.minimap("shown");
    tellTime(player);
  });
  game.onEnter((player) => player.send({ type: "player_ops", options: Object.entries(PLAYER_OPTIONS).map(([option, text]) => ({ option: Number(option), text, low: true })) }));
  game.onEnter((player) => { tellTotal(player); fitBar(player); });
  game.onLevelUp(levelUp);
  game.onLevelUp(fitBar);

  for (const button of CLOSE_BUTTONS) game.onButton(button, (player) => player.closeModals());

  game.onButton(BACKPACK_SLOTS, (player, { child: slot, item: id, option }) => {
    const item = slot === null ? null : player.backpack.slots[slot];
    if (!item || item.id !== id) return; // it changed since the player saw it
    if (option === EXAMINE) { player.message(player.world.examineOf(item.id, player)); return; }
    const name = player.world.data.item(item.id)?.inventoryActions[ITEM_OPTION[option]];
    if (name) player.world.use("item", player, item.id, name, { ...item, slot: slot! });
  });
  game.onDrag(BACKPACK_SLOTS, (player, from, to) => {
    const { slots } = player.backpack;
    if (to.component !== BACKPACK_SLOTS || from.child === null || to.child === null || from.child >= slots.length || to.child >= slots.length) return;
    if (slots[from.child]?.id === from.item) player.backpack.swap(from.child, to.child);
  });
  game.onButton(BACKPACK_BUTTONS, (player, { child, option }) => {
    const { coinPouch, backpack } = player;
    if (child !== POUCH_BUTTON || option !== WITHDRAW) return; // UNRESOLVED: the others, the price checker and what "Examine Money Pouch" says
    if (!coinPouch.count(COINS)) { player.message("Your money pouch is empty."); return; }
    player.start(async () => {
      const amount = Math.min(await player.askNumber("Enter amount:"), coinPouch.count(COINS)); // the question is the bank's; that of the live game is not known
      if (amount > 0 && moveItems(coinPouch, backpack, COINS, amount) < amount) player.message("You don't have enough free space in your backpack.");
    });
  });
  game.onButton(WORN_SLOTS, (player, { child, option }) => { if (option === REMOVE && child !== null) unequip(player, child); });

  for (const option of ["Wield", "Wear", "Equip"]) game.onItem("any", option, (player, item) => { equip(player, item); });
  game.onItem("any", "Add to tool belt", (player, item) => { if (addToToolbelt(player, item)) player.world.content.emit("toolbelt", player, item.id); });
  for (const option of ["Drop", "Destroy"]) game.onItem("any", option, (player, { id, amount, slot }) => {
    player.backpack.set(slot, null);
    if (option === "Drop") player.world.groundItems.drop({ id, amount }, player, player);
  });
  game.onGroundItem("any", "Take", (player, item) => {
    const taken = player.backpack.add(item.id, item.amount);
    if (!taken) { player.message("You don't have enough free space in your backpack."); return; }
    player.world.groundItems.remove(item);
    if (taken < item.amount) player.world.groundItems.drop({ id: item.id, amount: item.amount - taken }, item, item.owner ? player : null);
  });
  game.onPlayer("Req Assist", (player) => player.message("Assisting other players is not possible here yet."));
  game.onItemOnPlayer("any", (player, _, other) => player.message(`To give ${other.name} something, choose "Trade with".`));
  game.onNpc("any", "Attack", (player, npc) => player.world.combat.start(player, npc));
  bankContent(game);
}

/** CAPTURE_VERIFIED: whenever the summary opens, so also after a cutscene (R13 T1375, T1866). */
function fillSummary(player: Player) {
  const { screen } = player;
  for (const [line, text] of Object.entries(SUMMARY)) screen.text(line as ComponentName, text);
  screen.text(SUMMARY_NAME, player.name);
  tellQuests(player);
  for (const id of SUMMARY_SCRIPTS) screen.script(id);
}

function tellTime(player: Player) {
  const { world, vars } = player;
  if (!world.online.includes(player)) return;
  vars.set(CLOCK, Math.floor(Date.now() / MINUTE_MS));
  world.after(CLOCK_TICKS, () => tellTime(player));
}
