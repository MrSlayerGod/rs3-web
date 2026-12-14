import { IfEvent } from "../../../rs3-protocol/src/index.ts";
import { RS3_SKILLS } from "../../../rs3-formats/src/itemStats.ts";
import type { Content } from "../content.ts";
import { lookedAtLevel } from "../levelUp.ts";
import { WINDOW_NUMBER } from "../screen.ts";
import { closePanel, isShown, showPanel, type GuidePanel, type OnRead } from "./guidePanel.ts";
import type { Player } from "../player.ts";

/** The skills window's buttons, and the config enum with the skill of each, from 1. */
const SKILLS = "1466:7", SKILL_OF_BUTTON = 11134, VIEW = 1;
const GUIDE = { window: 15, group: 1218, loader: { place: "1218:0", group: 1217 }, skill: 1753, show: 5682, lists: ["1218:251", "1218:271"] } as const;
/** Player variable: a bit for each button whose guide was opened before. */
const OPENED = 13823;
/** The ribbon's buttons for the menu behind Esc and for the combat settings, and what is said the first time; the sign of the variable remembers that. */
const RIBBON = "1431:0", OPTIONS_BUTTON = 5, COMBAT_BUTTON = 12, COMBAT_READ = 12664, READ = 1 << 31;
const COMBAT_PANEL: GuidePanel = { row: 21555, cross: true, pages: [{ row: 21556, at: "1503:12", ok: true, tellPlace: true }] };
const GUIDE_PANEL: GuidePanel = { row: 5429, cross: true, pages: [{ row: 5430 }] };

/** The skill guide, and what two windows say about themselves when they are opened for the first time; nothing for who is `tooNew`. */
export function skillGuide(game: Content, onRead: OnRead, tooNew: (player: Player) => boolean) {
  game.onButton(SKILLS, (player, { child, option }) => {
    const { screen, vars, world } = player, skill = RS3_SKILLS[Number(world.data.list(SKILL_OF_BUTTON)?.get((child ?? -1) + 1) ?? -1)];
    if (option !== VIEW || !skill || tooNew(player)) return;
    const number = lookedAtLevel(player, skill), first = vars.get(OPENED) === 0;
    player.interrupt();
    vars.setBit(WINDOW_NUMBER, GUIDE.window);
    vars.setClient(GUIDE.skill, number);
    screen.openWindow(GUIDE.window, GUIDE.group);
    screen.script(GUIDE.show, number);
    for (const list of GUIDE.lists) screen.events(list, IfEvent.op(1), 0, 0);
    screen.open(GUIDE.loader.place, GUIDE.loader.group);
    vars.set(OPENED, vars.get(OPENED) | (1 << child!));
    if (first) player.start(async () => {
      await player.delay(1);
      showPanel(player, GUIDE_PANEL);
      try { await player.until(() => !isShown(player, GUIDE_PANEL)); } finally { closePanel(player); }
    });
  });
  game.onButton(RIBBON, (player, { child }) => {
    if (child === OPTIONS_BUTTON) player.screen.giveEscBack();
    if (child !== COMBAT_BUTTON || tooNew(player)) return;
    if (isShown(player, COMBAT_PANEL)) closePanel(player); // the button closed the window again
    else if (!(player.vars.get(COMBAT_READ) & READ)) showPanel(player, COMBAT_PANEL);
  });
  onRead(COMBAT_PANEL, ({ vars }) => vars.set(COMBAT_READ, vars.get(COMBAT_READ) | READ));
}
