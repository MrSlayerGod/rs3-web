import { lookOfDesign, NEW_DESIGN, randomDesign, withColour, withGender, withKit, type DesignColour, type DesignPart, type PlayerDesign } from "../../../rs3-formats/src/playerDesign.ts";
import { IfEvent, isPlayerName } from "../../../rs3-protocol/src/index.ts";
import type { ComponentName } from "../components.ts";
import type { Content } from "../content.ts";
import { lookOf, type Player } from "../player.ts";

/**
 * Making a character: looks, game mode and name. The screen (interface 1420) and what it sends are read off a
 * recording of the live game; its scripts show a choice at once, and the answer here confirms it.
 */
const FULL_SCREEN = "1477:861", SCREEN = 1420;
const MODES = { place: "1420:182", group: 798 } as const, NAMES = { place: "1420:143", group: 786 } as const;
/** "Have you played before?" */
const EXPERIENCE = { place: "1420:181", group: 1775, answers: ["1775:64", "1775:73", "1775:82"] } as const;

/** Variable 313 says how far someone is: choosing, pressed Play, or done. It is kept between visits. */
const PROGRESS = 313, CHOOSING = 768, PLAY_PRESSED = 1792, DONE = 3584;
const Varbit = { tab: 996, checkingName: 1001, shownMode: 25406, mode: 49039, choosingDifficulty: 56619 };
const NO_MODE = 6, IRONMAN = 1, HARDCORE = 2;

/** What each tab at the side chooses: its button, its number, and the part and colour it is for. */
const TABS: { button: ComponentName; id: number; part?: DesignPart; colour: DesignColour }[] = [
  { button: "1420:91", id: 0, colour: "skin" },
  { button: "1420:87", id: 1, part: "hair", colour: "hair" },
  { button: "1420:71", id: 2, part: "beard", colour: "hair" },
  { button: "1420:83", id: 3, part: "torso", colour: "body" },
  { button: "1420:79", id: 6, part: "legs", colour: "legs" },
  { button: "1420:75", id: 7, part: "feet", colour: "feet" },
];
const KITS = "1420:98", COLOURS = "1420:126", WOMAN = "1420:105", MAN = "1420:111", RANDOM = "1420:128";
const PLAY = ["1420:50", "1420:51"] as const, LEAVE = "1420:190";
/** Standard, ironman, hardcore ironman and group ironman, by the number the game has for each. */
const MODE_BUTTONS = ["798:12", "798:22", "798:33", "798:32"] as const, CONFIRM_MODE = "798:6", BACK_FROM_MODES = "798:7", CLOSE_MODES = "798:51";
const CHECK_NAME = "786:0", SUGGEST_NAMES = "786:7";

/** The game's scripts. */
const Script = {
  suggestNames: 15557, start: 7936, showGender: 7901, fillLists: 7868, finishLayout: 15782,
  lockName: 1300, unlockName: 1302, showNames: 15551, sendName: 3945, tellAboutName: 1246, lookDone: 1385, chatLine: 4308,
};
/** The main chat, as the interface scripts number the windows. */
const CHAT_WINDOW = 18;
/** Client variables. */
const Client = { checkingName: 1412, hasName: 1413, zoom: 1971, hairShade: 6881 };
const COLOUR_VARIABLES: Record<DesignColour, number> = { hair: 1015, body: 1016, legs: 1017, feet: 1018, skin: 1019 };
const KIT_VARIABLES = { hair: 1008, beard: 1009, torso: 1010, arms: 1011, hands: 1012, legs: 1013, feet: 1014 } as const;

const FIRST_HALVES = ["Amber", "Brave", "Cedar", "Dusk", "Ember", "Frost", "Grey", "Hazel", "Iron", "Moss", "Raven", "Storm"];
const SECOND_HALVES = ["bow", "fox", "glen", "hart", "leaf", "moor", "reed", "stone", "vale", "wood"];
const oneOf = <T>(from: readonly T[]) => from[Math.floor(Math.random() * from.length)];

/** What someone chose so far; `name` is one that was checked and is good. */
interface Making { design: PlayerDesign; name?: string; checking?: boolean; /** the tick they last pressed Done */ played?: number; /** Done has shown the name field, so something may stand in it */ naming?: boolean; /** the last question is open: the screen behind it still has the keyboard, and nothing it asks for may count */ asked?: boolean }
/** A check so soon after Done was pressed is for that: the screen answers "no name" with it. */
const ASKS_WITHIN = 4;

/** Where the game begins: the island of the tutorial. */
export const START = { x: 3797, y: 4254, plane: 0 };

/** Whether a player is still making a character when they enter. */
export const isNew = (player: Player) => player.vars.get(PROGRESS) !== DONE;

/** New players make a character first. With `skip` they enter as they are, to try out other things. */
export function creation(game: Content, skip = false) {
  /** who is at it, with what they chose so far */
  const making = new WeakMap<Player, Making>();

  if (!skip) game.onNewPlayer((player) => { Object.assign(player, START); });
  game.onEnter((player) => {
    if (!isNew(player)) return;
    if (skip) { begin(player); return; }
    making.set(player, { design: NEW_DESIGN });
    player.locked = "world";
    open(player);
    show(player, NEW_DESIGN);
    fill(player, NEW_DESIGN);
  });

  /** Runs something for a button only while its player is making a character. */
  const onButton = (on: ComponentName, act: (player: Player, made: Making, child: number) => void) =>
    game.onButton(on, (player, { child }) => { const made = making.get(player); if (made && !made.asked) act(player, made, child ?? -1); });
  const choose = (player: Player, design: PlayerDesign) => { making.get(player)!.design = design; show(player, design); };
  const tabOf = (player: Player) => TABS.find((t) => t.id === player.vars.bit(Varbit.tab))!;

  for (const { button, id } of TABS) onButton(button, (player) => player.vars.setBit(Varbit.tab, id));
  onButton(KITS, (player, { design }, child) => {
    const { part } = tabOf(player), kit = part && player.world.data.design.kits(part, design.female)[child];
    if (kit !== undefined) choose(player, withKit(design, part!, kit));
  });
  onButton(COLOURS, (player, { design }, child) => {
    const { colour: of } = tabOf(player), colour = player.world.data.design.colours(of)[child / 2]; // between two colours is a border
    if (colour !== undefined) choose(player, withColour(design, of, colour));
  });
  for (const [button, female] of [[WOMAN, true], [MAN, false]] as const) {
    onButton(button, (player, { design }) => { const other = withGender(design, female); choose(player, other); fill(player, other); });
  }
  onButton(RANDOM, (player, { design }) => {
    const random = randomDesign(design, player.world.data.design, (count) => Math.floor(Math.random() * count));
    choose(player, random);
    fill(player, random);
  });

  /** The same buttons later, when someone changes their mode: then the window goes when they are done. */
  const onModes = (on: ComponentName, act: (player: Player) => void) => game.onButton(on, (player) => { if (player.screen.isOpen(MODES.group)) act(player); });
  const done = (player: Player) => { if (!making.has(player)) player.closeModals(); };
  MODE_BUTTONS.forEach((button, mode) => onModes(button, (player) => player.vars.setBit(Varbit.shownMode, mode)));
  // step by step what the buttons' own scripts do (15584, 19611, 19612): an ironman is asked for the difficulty first
  onModes(CONFIRM_MODE, (player) => {
    const { vars } = player, mode = vars.bit(Varbit.shownMode);
    if (mode === IRONMAN && !vars.bit(Varbit.choosingDifficulty)) vars.setBit(Varbit.choosingDifficulty, 1);
    else if (mode < MODE_BUTTONS.length) { vars.setBit(Varbit.mode, mode); done(player); }
  });
  const leaveModes = (player: Player) => {
    const { vars } = player;
    vars.setBit(Varbit.shownMode, vars.bit(Varbit.mode));
    if (vars.bit(Varbit.mode) !== HARDCORE) vars.setBit(Varbit.choosingDifficulty, 0);
    done(player);
  };
  onModes(CLOSE_MODES, leaveModes);
  onModes(BACK_FROM_MODES, (player) => {
    if (!player.vars.bit(Varbit.choosingDifficulty)) { leaveModes(player); return; }
    player.vars.setBit(Varbit.choosingDifficulty, 0);
    player.vars.setBit(Varbit.shownMode, IRONMAN);
  });

  onButton(SUGGEST_NAMES, suggestNames);
  const check = (player: Player, made: Making) => player.start(async () => {
    const from = player.world.now - ASKS_WITHIN, good = await checkName(player, made), played = made.played !== undefined && made.played >= from;
    made.played = undefined;
    if (good && played) finish(player, made);
  });
  onButton(CHECK_NAME, check);
  for (const button of PLAY) onButton(button, (player, made) => {
    made.played = player.world.now;
    if (made.checking) return; // goes on when that is over
    if (made.name !== undefined) { check(player, made); return; }
    if (!made.naming) { made.naming = true; made.played = undefined; } // this only asks for a name: one that is picked right after it is not to be final
    player.vars.set(PROGRESS, PLAY_PRESSED);
    tellAboutName(player, false, "Please enter a displayname.", ""); // when there is one that is not checked yet, the screen asks for that at once
  });
  game.onButton(LEAVE, (player) => { if (making.has(player)) player.session.loggedOut(); });

  /** The name is theirs. One question is left, whose answers are ordinary buttons: a script that waited for them could be ended by something else. */
  function finish(player: Player, made: Making) {
    const { screen, vars } = player;
    made.asked = true;
    player.name = made.name!;
    player.showLook();
    vars.setClient(Client.hasName, 1);
    screen.script(Script.lookDone);
    screen.open(EXPERIENCE.place, EXPERIENCE.group);
    screen.show(EXPERIENCE.place);
  }
  for (const answer of EXPERIENCE.answers) game.onButton(answer, (player) => {
    if (!making.get(player)?.asked) return;
    const { screen } = player;
    making.delete(player);
    for (const place of [FULL_SCREEN, NAMES.place, MODES.place, EXPERIENCE.place] as const) screen.close(place);
    screen.script(Script.chatLine, CHAT_WINDOW, 0); // it starts with the new name
    player.locked = false;
    begin(player);
  });
}

/** Shows the game modes again, with the one the player has. */
export function chooseMode({ screen, vars }: Player) {
  vars.setBit(Varbit.shownMode, vars.bit(Varbit.mode));
  vars.setBit(Varbit.choosingDifficulty, 0);
  screen.openModal(MODES.group, FULL_SCREEN);
}

function begin(player: Player) {
  player.vars.set(PROGRESS, DONE);
  player.world.content.emit("characterMade", player);
}

function open(player: Player) {
  const { screen, vars } = player;
  vars.set(PROGRESS, CHOOSING);
  vars.setBit(Varbit.tab, 0);
  vars.setBit(Varbit.shownMode, NO_MODE);
  vars.setBit(Varbit.mode, NO_MODE);
  screen.open(FULL_SCREEN, SCREEN);
  vars.setClient(Client.hasName, 0);
  screen.open(MODES.place, MODES.group);
  screen.open(NAMES.place, NAMES.group);
  suggestNames(player);
  const click = IfEvent.op(1);
  screen.events(KITS, click, 0, 33);
  screen.events(COLOURS, click, 0, 46);
  for (const button of PLAY) screen.events(button, click);
  for (const button of [CONFIRM_MODE, BACK_FROM_MODES, CLOSE_MODES, "786:21", "786:22", "786:23", "786:6", SUGGEST_NAMES, LEAVE] as const) screen.events(button, click, 0);
  screen.script(Script.start, 2);
}

/** What was chosen, for the screen's scripts and for everyone who sees the player. */
function show(player: Player, design: PlayerDesign) {
  player.look = lookOf(lookOfDesign(design));
  player.showLook();
  for (const [part, id] of Object.entries(KIT_VARIABLES) as [keyof typeof KIT_VARIABLES, number][]) player.vars.setClient(id, design[part]);
  for (const [of, id] of Object.entries(COLOUR_VARIABLES) as [DesignColour, number][]) player.vars.setClient(id, design.colours[of]);
  player.vars.setClient(Client.hairShade, 0);
}

/** Fills the lists with what there is for this body. */
function fill({ screen, vars }: Player, { female, hair, torso, legs, feet, beard, colours }: PlayerDesign) {
  screen.script(Script.showGender, Number(female));
  screen.script(Script.fillLists, hair, torso, legs, feet, beard, colours.skin, colours.hair, colours.body, colours.legs, colours.feet);
  screen.script(Script.finishLayout);
  vars.setClient(Client.zoom, 1500);
}

function suggestNames({ screen }: Player) {
  const names = new Set<string>();
  while (names.size < 3) names.add(oneOf(FIRST_HALVES) + oneOf(SECOND_HALVES));
  screen.script(Script.suggestNames, ...names);
}

/** Asks the screen for the name that was typed, and says whether it will do. */
async function checkName(player: Player, made: Making) {
  const { screen, vars, world } = player;
  made.checking = true;
  vars.setBit(Varbit.checkingName, 1);
  screen.script(Script.lockName);
  screen.script(Script.sendName, 1);
  let name: string;
  try { name = await player.dialogue.typedText(); } finally { made.checking = false; vars.setBit(Varbit.checkingName, 0); }
  const problem = !isPlayerName(name) ? "This name is invalid." : world.nameTaken(name, player) ? "This name is already taken." : null;
  made.name = problem ? undefined : name;
  tellAboutName(player, !problem, problem ?? "You have entered an available character name!", name);
  return !problem;
}

function tellAboutName({ screen, vars }: Player, good: boolean, message: string, name: string) {
  screen.script(Script.showNames);
  vars.setClient(Client.checkingName, 0);
  screen.script(Script.unlockName);
  screen.script(Script.tellAboutName, 1, Number(good), message, name);
}
