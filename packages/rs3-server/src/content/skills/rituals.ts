import { IfEvent } from "../../../../rs3-protocol/src/index.ts";
import type { Content } from "../../content.ts";
import { menuOf, type Menu } from "../../makeMenu.ts";
import { chooseToMake } from "../../makeWindow.ts";
import type { Player } from "../../player.ts";
import { questState } from "../../quests.ts";
import { componentOf, makes, MAKESHIFT, ritualData, rituals, siteOf, SPOTS, type Ritual, type RitualEvent } from "../../rituals.ts";
import { confirm } from "../confirm.ts";

/** The room of the ritual site in the City of Um. MEASURED for its south side (R13 T1375, T2259: the windows come at y 1764); the other sides are [I]. */
const ROOM = { from: { x: 1026, y: 1764 }, to: { x: 1050, y: 1786 }, plane: 1 }, QUEST = "Necromancy!";
const inRoom = (p: Player) => p.plane === ROOM.plane && p.x >= ROOM.from.x && p.x <= ROOM.to.x && p.y >= ROOM.from.y && p.y <= ROOM.to.y;
/** The pedestal and the platform as they lie on the map; `own`: the platform of the quest's copy of the room. */
const Loc = { pedestal: 127375, platform: 127314, own: 127224 };
/** The window to choose a ritual. A row is numbered, and chosen, by what its ritual has on the pedestal; a radio button is one of several things that will do. */
const WINDOW = 1224, PLACE = "1477:772", Part = { rows: "1224:34", inputs: "1224:24", sort: "1224:48", locked: "1224:49", select: "1224:44" } as const, MOST = 100, ORDERS = 3;
const CHOSEN = 11181, FILTER = 53836, SORT = 53835, CLOSE_MENU = 8178, TICK = 17788, OPEN_BOOK = 8310, BOOK = 17, CLICK = { id: 36961, volume: 220 }, LAID = { id: 36960, volume: 220 };
/** What there is to make for a spot: the lists of the quest, with one thing in each, and those of everyone. */
const ONLY = { glyph: 16964, light: 16963 }, LISTS = { glyph: 16946, light: 16950 };
const DONT_ASK = "Don't show this again", NO_REPAIR_QUESTION = 53838;
const NOT_YET = "You can't do that here yet.";

/** Rituals at the site in the City of Um: what is clicked there, and the window to choose one. What they do is in rituals.ts. */
export function ritualSite(game: Content) {
  const isOpenTo = (player: Player) => questState(player, QUEST) === "done" && !player.instance;
  const opens = (player: Player) => { if (isOpenTo(player) && inRoom(player)) siteOf(player).open(); };
  game.onArrive(ROOM, opens, (player) => { if (siteOf(player).isOpen) siteOf(player).close(); });
  game.onReady(opens);

  game.onNpc(SPOTS, "Clear", async (player, npc) => { const { component } = siteOf(player).spot(npc.type); if (component) player.message(NOT_YET); else await siteOf(player).clear(npc.type); });
  for (const option of ["Draw glyph", "Place light source"]) game.onNpc(SPOTS, option, (player, npc) => chooseComponent(player, npc.type));
  game.onNpc(SPOTS, "Repair", (player, npc) => repair(player, npc.type));
  game.onNpc(SPOTS, "Check durability", (player, npc) => player.message(durability(player, npc.type)));

  for (const option of ["Place focus", "Replace focus"]) game.onLoc(Loc.pedestal, option, (player) => chooseRitual(player));
  game.onLoc(Loc.pedestal, "Remove focus", (player) => { siteOf(player).choose(null); });
  game.onLoc(Loc.pedestal, "Check durability all", (player) => { const lines = siteOf(player).spots.filter((s) => s.component); for (const s of lines) player.message(durability(player, s.npc)); if (!lines.length) player.message("There is nothing on the site yet."); });
  for (const option of ["Repair all", "Clear site"]) game.onLoc(Loc.pedestal, option, (player) => player.message(NOT_YET));

  game.onLoc([Loc.platform, Loc.own], "Start ritual", async (player, loc) => {
    await player.walkTo(loc.x, loc.y);
    await player.delay(1);
    await siteOf(player).perform();
  });
}

function durability(player: Player, spot: number) {
  const { component, left } = siteOf(player).spot(spot);
  return !component ? "There is nothing on this spot." : left ? `${component.name}: good for ${left} more ritual${left === 1 ? "" : "s"}.` : `${component.name}: used up.`;
}
const only = (category: number): Menu => ({ root: null, categories: [category] });

/** The window to make something for a free spot. */
export async function chooseComponent(player: Player, spot: number) {
  const site = siteOf(player), { glyph, component } = site.spot(spot), { data } = player.world, what: RitualEvent = { kind: "placed", spot };
  if (component) { player.message("There is something on this spot already."); return; }
  if (site.refused(what)) return;
  const kind = glyph ? "glyph" : "light", quest = rituals.rules(player)?.recipes?.includes(MAKESHIFT), menu = quest ? only(ONLY[kind]) : menuOf(data, LISTS[kind]), [category] = menu.categories, [, first] = [...data.list(category) ?? []][0];
  const chosen = await chooseToMake(player, { menu, category, product: Number(first), refusal: quest ? "You don't have what it takes." : NOT_YET });
  if (chosen) await site.place(spot, componentOf(data, chosen.product));
}

/** Asks, unless the player wants no such question, and repairs. */
async function repair(player: Player, spot: number) {
  const site = siteOf(player), { component } = site.spot(spot);
  if (site.refused({ kind: "repaired", spot, component: component?.row })) return;
  if (component && makes(player.world.data, component.row) && !player.vars.bit(NO_REPAIR_QUESTION) && !(await confirm(player, "Repair", `Repair ${component.name}? This takes:<br>${site.costs(spot)}`, { box: DONT_ASK }))) return;
  await site.repair(spot);
}

/** The window to choose a ritual. It stays open for who can't perform the one they picked. */
export async function chooseRitual(player: Player) {
  const { screen, vars, world } = player, site = siteOf(player), all = ritualData(world.data).rituals, allowed = rituals.rules(player)?.recipes;
  if (site.performing) { player.message("You are in the middle of a ritual."); return; }
  if (site.refused({ kind: "chosen" })) return;
  const having = (state: number | null): Ritual | undefined => all.find((r) => r.focus.some((f) => f.state === state));
  const first = allowed ? all.find((r) => r.row === allowed[0]) : [...all].filter((r) => r.row !== MAKESHIFT && r.focus.length).sort((a, b) => a.level - b.level)[0];
  await player.tidyAfter(async () => {
    vars.set(CHOSEN, 0);
    vars.set(CHOSEN, first?.focus[0].state ?? 0);
    screen.openModal(WINDOW, PLACE);
    screen.script(CLOSE_MENU);
    for (const part of [Part.rows, Part.inputs, Part.sort] as const) screen.events(part, IfEvent.op(1), 0, MOST);
    for (;;) {
      const { component: on, child, item } = await player.click(Part.select, Part.rows, Part.inputs, Part.sort, Part.locked), state = on === Part.rows ? child : item;
      if (on === Part.locked) { vars.setBit(FILTER, 1 - vars.bit(FILTER)); screen.script(TICK); } // its own script draws the tick only as the window opens
      else if (on === Part.sort) { if (item !== null && item >= 0 && item < ORDERS) vars.setBit(SORT, item); }
      else if (on !== Part.select) { if (having(state)) vars.set(CHOSEN, state!); }
      else {
        player.sound(CLICK.id, CLICK);
        const ritual = having(vars.get(CHOSEN));
        if (!ritual || !site.choose(ritual.row, vars.get(CHOSEN))) continue;
        player.sound(LAID.id, LAID);
        screen.script(OPEN_BOOK, BOOK);
        return;
      }
    }
  }, () => screen.close(PLACE));
}
