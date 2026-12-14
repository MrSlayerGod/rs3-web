import { IfEvent } from "../../../../rs3-protocol/src/index.ts";
import { component } from "../../components.ts";
import type { Content } from "../../content.ts";
import type { Player } from "../../player.ts";
import { questState } from "../../quests.ts";
import { countXp, pointsOf, SOULS, talentTree, unlockTalent, type Talent } from "../../talents.ts";
import { panelOf, showPanel, type GuidePanel } from "../guidePanel.ts";
import { popup } from "../questBook.ts";
import type { World } from "../../world.ts";

/** The well in the City of Um. MEASURED (R13, T1801, T2283): it is used from four tiles away. */
const WELL = { loc: 127273, reach: 4 }, QUEST = "Necromancy!";
/**
 * The window of the talent tree. Its scripts draw the tree, say what a talent asks for and ask "are you sure"; the server tells the
 * numbers and what is chosen, and unlocks. CAPTURE_VERIFIED in all of it (R13, T1802-T1985, T2283), unless something else is said.
 */
const WINDOW = 1222, NODES = "1222:27", UNLOCK = "1222:54", CONFIRM = "1222:74", CLOSE = "1222:29", CONTENT = "1222:4";
/** A node is child 1 and up of its tier; each tier after the first has 256 of its own. */
const FIRST_AT = 4096, TIER_SIZE = 256, MOST_IN_TIER = 6, childOf = (tier: number, child: number) => (tier ? FIRST_AT + (tier - 1) * TIER_SIZE : 0) + child;
/** Varps: the tree and the node that is chosen, by the numbers of its tier and its place in it; and one that has the window drawn anew when it changes. */
const Varp = { tree: 11091, tier: 11092, node: 11093, draw: 11094 };
/** Client variables: what one can spend, has earned, and the souls in the well. */
const Shown = { progress: 7218, needed: 7219, available: 7220, earned: 7221, souls: 7223 };
const Script = { closeMenu: 8178, fill: 17733, closePopup: 17752, abilities: [13516, 6989], openBook: 8310, note: 7774 };
const Sound = { click: 36961, unlocked: 56627 };
/** Varbit: the page of the book of abilities, and the number of that window with the abilities of Necromancy. */
const BOOK_PAGE = 27697, NECROMANCY_PAGE = 3, NECROMANCY_BOOK = 42;
/** The table with the boxes that explain something, and the columns of a box with its pages and of a page with its picture. */
const Box = { table: 71, pages: 2, picture: 17 };

/** Who only looks: the well is open before they may take anything from it. */
const looking = new WeakSet<Player>();

/** The well: choosing talents, and earning the points for them. */
export function wellOfSouls(game: Content) {
  game.useFrom(WELL.loc, WELL.reach);
  game.onLoc(WELL.loc, "Manage", (player) => openWell(player));
  game.onLoc(WELL.loc, "Inspect", (player) => player.message(`Souls in the well: ${player.vars.bit(SOULS).toLocaleString("en")}.`)); // DOCUMENTED that it tells this (wiki "Well of Souls"); the words are ours
  game.onButton(NODES, ({ screen, vars, world }, { child }) => {
    const { tiers } = talentTree(world.data), tier = child === null ? -1 : child < FIRST_AT ? 0 : Math.floor((child - FIRST_AT) / TIER_SIZE) + 1, node = (child ?? 0) - childOf(tier, 1);
    if (screen.isOpen(WINDOW) && tiers[tier]?.talents[node]) vars.setAll({ [Varp.tier]: tier, [Varp.node]: node });
  });
  game.onButton(UNLOCK, (player) => { if (chosenTalent(player)) player.sound(Sound.click, { volume: 220 }); }); // the window asks whether one is sure, by itself
  game.onButton(CONFIRM, (player) => { const talent = chosenTalent(player); if (talent && !looking.has(player) && unlockTalent(player, talent.row)) tellUnlocked(player, talent); });
  game.onButton(CLOSE, (player) => { if (player.screen.isOpen(WINDOW)) player.closeModals(); });
  // experience counts once the quest is done, which gives its own: [I], as nobody can use the skill before
  game.onFightXp((player, style, points) => { if (style === "necromancy" && questState(player, QUEST) === "done") addTalentXp(player, points * 10); });
}

/** Opens the well on the tree, with nothing chosen. `locked`: only to look, whatever points there are. */
export function openWell(player: Player, { locked = false }: { locked?: boolean } = {}) {
  const { screen, vars, world } = player, tree = talentTree(world.data), { progress, needed, available, earned, most } = pointsOf(player);
  vars.setAll({ [Varp.tree]: tree.row, [Varp.tier]: -1, [Varp.node]: -1 });
  screen.openModal(WINDOW, undefined, () => looking.delete(player));
  if (locked) looking.add(player);
  screen.script(Script.closeMenu);
  screen.script(Script.fill, tree.row, -1, -1, progress, needed, available, earned, most);
  for (const tier of tree.tiers.keys()) screen.events(NODES, IfEvent.op(1), childOf(tier, 0), childOf(tier, MOST_IN_TIER));
  vars.setClient(Shown.souls, vars.bit(SOULS));
}

/** The talent that a player has chosen in the open window. */
export function chosenTalent({ screen, vars, world }: Player): Talent | undefined {
  return screen.isOpen(WINDOW) ? talentTree(world.data).tiers[vars.get(Varp.tier)]?.talents[vars.get(Varp.node)] : undefined;
}

/**
 * Experience from fights with Necromancy, in tenths, the share of Defence too but not that of Constitution; a point is told of when it
 * is earned. Returns whether one was. Rituals, lamps and quests give none (wiki "Talents").
 */
export function addTalentXp(player: Player, tenths: number): boolean {
  const won = countXp(player, tenths), { progress, needed, available, earned, most } = pointsOf(player), { screen, vars, world } = player, { name, picture } = talentTree(world.data);
  if (screen.isOpen(WINDOW)) for (const [id, value] of [[Shown.needed, needed], [Shown.progress, progress], [Shown.available, available], [Shown.earned, earned]]) vars.setClient(id, value);
  if (!won || earned > most) return won; // of points beyond the last one can spend nobody hears (wiki "Talents")
  player.message(`<col=00FF00>Talent Tree (${name}) - You have gained 1 talent point!</col>`);
  popup(player, { title: "Talent Tree", sprite: -1 }, picture, name, "You have gained <col=FFFFFF>1</col> talent point!");
  return won;
}

function tellUnlocked(player: Player, talent: Talent) {
  const { screen, vars, world } = player, { available, earned } = pointsOf(player), box = boxOf(world, talent);
  player.sound(Sound.click, { volume: 220 });
  player.sound(Sound.unlocked, { volume: 225, delay: 2 }); // UNRESOLVED: the recorded one is of a conjuration; whether others sound different
  vars.set(Varp.draw, vars.get(Varp.draw) + 1); // it went from 0 to 1; that it goes on so is [I]
  screen.script(Script.closePopup);
  for (const script of Script.abilities) screen.script(script);
  if (box) {
    vars.setBit(BOOK_PAGE, NECROMANCY_PAGE);
    screen.script(Script.openBook, NECROMANCY_BOOK);
    showPanel(player, box);
  }
  screen.script(Script.note, `You unlock the talent: ${talent.name}`, component(CONTENT), -1, 0);
  vars.setClient(Shown.available, available);
  vars.setClient(Shown.earned, earned);
}

/** The box that shows where a new ability is in the book: of those that point at that, the one with its picture. The passive talents have none. */
function boxOf(world: World, { icon }: Talent): GuidePanel | undefined {
  const { data } = world, row = data.rowsOf(Box.table).find((row) => data.column(row, Box.pages).some((page) => data.column(Number(page), Box.picture)[0] === icon));
  return row === undefined ? undefined : panelOf(world, row);
}
