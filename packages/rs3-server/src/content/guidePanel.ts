import { IfEvent } from "../../../rs3-protocol/src/index.ts";
import { component, nameOf, type ComponentName } from "../components.ts";
import type { Content } from "../content.ts";
import type { Player } from "../player.ts";
import type { World } from "../world.ts";

/**
 * The box beside something that explains it. What it says and where it is come from the cache, which has a table of
 * these panels and their pages; the server tells the rows.
 */
export interface GuidePanel { row: number; pages: GuidePage[]; /** can be closed with a cross */ cross?: boolean; /** the object in the world it belongs to */ loc?: { id: number; x: number; y: number; plane: number } }
interface GuidePage {
  row: number;
  /** has a button to go on; the others wait until the player does what they ask for */
  ok?: boolean;
  /** what it points at */
  at?: ComponentName; child?: number;
  /** the server has to say what it belongs to, because the cache does not */
  tellPlace?: boolean;
  /** makes the rest of the screen dark */
  spotlight?: boolean;
}

const PLACE = "1477:847", PANEL = 955, CROSS = "955:20", LOCK = "955:7", OK = "955:17", PAGES = "955:1";
const SPOTLIGHT = { place: "1477:845", group: 673, follow: 9289 } as const;
/** Player variables: the panel, its page by row and number, and the loc or component it belongs to. */
const Varp = { panel: 8745, page: 8746, pageNumber: 8747, loc: 8749, locTile: 8751, component: 8752, child: 8753 };
const NOTHING = { [Varp.panel]: -1, [Varp.page]: -1, [Varp.pageNumber]: 0, [Varp.loc]: -1, [Varp.locTile]: -1, [Varp.component]: -1, [Varp.child]: 0 };
/** Client variables: what blinks, and how the panel and the spotlight look. */
const HIGHLIGHT = 1949, PANEL_LOOK = { 7047: 0, 7048: -1 }, SPOTLIGHT_LOOK = { 3844: 0, 3845: 100, 3846: 50 };
const OPEN_SOUND = 41756, OK_SOUND = 36961;

const open = new WeakMap<Player, { panel: GuidePanel; number: number }>();

/** Shows a page of a panel, the first has number 1. */
export function showPanel(player: Player, panel: GuidePanel, number = 1) {
  const { screen, vars } = player, page = panel.pages[number - 1], { loc } = panel;
  clear(player);
  open.set(player, { panel, number });
  vars.setAll({
    ...NOTHING, [Varp.panel]: panel.row, [Varp.page]: page.row, [Varp.pageNumber]: number - 1,
    ...(loc && { [Varp.loc]: loc.id, [Varp.locTile]: (loc.plane << 28) | (loc.x << 14) | loc.y }),
    ...(page.tellPlace && { [Varp.component]: component(page.at!), [Varp.child]: page.child ?? -1 }),
  });
  screen.hide(CROSS, !panel.cross);
  screen.hide(LOCK);
  screen.hide(OK, !page.ok);
  screen.open(PLACE, PANEL);
  screen.events(PAGES, IfEvent.op(1), 0, panel.pages.length);
  for (const [id, value] of Object.entries(PANEL_LOOK)) vars.setClient(Number(id), value);
  player.sound(OPEN_SOUND, { volume: 180 });
  if (page.at) blink(player, page.at, page.child);
  if (page.spotlight) {
    screen.open(SPOTLIGHT.place, SPOTLIGHT.group);
    for (const [id, value] of Object.entries(SPOTLIGHT_LOOK)) vars.setClient(Number(id), value);
    screen.script(SPOTLIGHT.follow, component(page.at!), page.child ?? -1);
  }
}

/** The table of the panels, and the columns of a panel with its pages and of a page with what it points at. */
const TABLE = { pages: 2, at: 6, child: 7 };
/** A panel as the cache has it, with a button on every page. */
export function panelOf({ data }: World, row: number): GuidePanel {
  const first = (page: number, column: number) => data.column(page, column)[0], at = (page: number) => first(page, TABLE.at);
  return { row, pages: data.column(row, TABLE.pages).map(Number).map((page) => ({ row: page, ok: true, ...(at(page) !== undefined && { at: nameOf(Number(at(page))), child: Number(first(page, TABLE.child) ?? -1) }) })) };
}

export function closePanel(player: Player) {
  if (!open.delete(player)) return;
  clear(player);
  player.vars.setAll(NOTHING);
}
export const isShown = (player: Player, panel: GuidePanel) => open.get(player)?.panel === panel;

/** Lets content say what happens after the last page of a panel. */
export type OnRead = (panel: GuidePanel, then: (player: Player) => void) => void;

/** Makes the buttons of the panels work. */
export function guidePanels(game: Content): OnRead {
  const read = new Map<GuidePanel, (player: Player) => void>();
  game.onButton(OK, (player) => { const panel = nextPage(player); if (panel) read.get(panel)?.(player); });
  game.onButton(CROSS, (player) => { if (open.get(player)?.panel.cross) closePanel(player); });
  return (panel, then) => { read.set(panel, then); };
}

/** The player clicked OK: shows the next page, or closes the panel after the last one and returns it. */
function nextPage(player: Player): GuidePanel | null {
  const now = open.get(player);
  if (!now?.panel.pages[now.number - 1].ok) return null;
  player.sound(OK_SOUND, { volume: 100 });
  if (now.number < now.panel.pages.length) { showPanel(player, now.panel, now.number + 1); return null; }
  closePanel(player);
  return now.panel;
}

function clear(player: Player) {
  player.screen.close(PLACE);
  player.screen.close(SPOTLIGHT.place);
  blink(player, null);
}
function blink({ vars }: Player, at: ComponentName | null, child = -1) {
  vars.setClient(HIGHLIGHT, at ? component(at) : -1);
  vars.setClient(HIGHLIGHT + 1, child);
}
