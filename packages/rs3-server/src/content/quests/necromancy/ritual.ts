import type { Tile } from "../../../actor.ts";
import type { Player } from "../../../player.ts";
import type { Quest } from "../../../quests.ts";
import { makes, MAKESHIFT, siteOf, type RitualEvent, type Rules } from "../../../rituals.ts";
import { look, shotIn, turnView } from "../../cutscene.ts";
import { closePanel, isShown, panelOf, showPanel } from "../../guidePanel.ts";
import { announce } from "../../skills/announce.ts";
import { AT, CAST, Item, NEARER, NORTH, PEDESTAL, Person, SPOTS } from "./places.ts";
import { cast, Music, point, runOf, tell, voice, type Run } from "./run.ts";
import { EXPLAINED } from "./shots.ts";
import { reach, Ritual, ritualStep, Stage } from "./stages.ts";
import { hand, lacking, type Things } from "./supplies.ts";
import { spirit } from "./well.ts";
import { ALL_READY, BONES_FIRST, CANDLES, CANDLES_AGREED, DONE, DRAW, DRAW_FIRST, EXPLAINS, INK, NOT_NOW, ONCE_MORE, PERFORM, PLACE_BONES, PLACE_LIGHTS, SITE_FIRST, SITE_SIZES, SUPPLIES, SWEEP, SWEPT, WHAT_FOCUS, WORN_OUT } from "./words.ts";

/** The spots the quest uses, by their NPCs, and what goes on them: rows of table 236. Half of the site is used up or swept already. */
const OLD_GLYPH = 30501, NEW_GLYPHS = [30502, 30503, 30504, 30505], LIGHTS = [30512, 30513, 30514, 30515], DUSTY = [30502, 30503, 30504, 30505, 30514];
const Component = { elemental: 7665, commune: 7671, candle: 7689 }, COMMUNES = 2, FREE = 2;
/** The varbits of the spots as the quest finds them: what is left of an Elemental I, and three spots that are swept. CAPTURE_VERIFIED: T838. */
const FOUND: [spot: number, state: number][] = [[30501, 11], [30512, 2], [30513, 2], [30515, 2]];
/** Where the player's camera looks as the lesson begins: at Malignius (T1347). */
const VIEW = 1024;
const TASK_DONE = { id: 19258, volume: 150 }, SHOWS = { sound: { id: 56626, volume: 120 }, graphic: 3417, ticks: { pedestal: 4, glyph: 3, light: 4 } } as const;
/** The boxes that explain the window to choose a ritual and that of the site, and the varp with those that were seen. */
const Panel = { choose: 7784, site: 7789, seen: 10718, chooseSeen: 1 << 19 }, CHOOSING = 1224;

/** What was there before the player came. Nothing happens to who has been here already. */
export function prepareSite({ vars, world }: Player) {
  for (const [spot, state] of FOUND) { const { varbit } = world.data.npc(spot)!.morph!; if (!vars.bit(varbit)) vars.setBit(varbit, state); }
}

// --- what there is to do: worked out from the site alone, so nothing has to be counted

function siteNow(player: Player) {
  const site = siteOf(player), { spots } = site, whole = (row: number) => spots.filter((s) => s.component?.row === row && !s.spent);
  return { site, spent: spots.filter((s) => s.spent), dusty: DUSTY.filter((npc) => site.spot(npc).state < FREE), candles: whole(Component.candle).length, communes: whole(Component.commune).length, elemental: whole(Component.elemental).length > 0, hasFocus: site.ritual?.row === MAKESHIFT };
}
/** Whether the task of this step is done. The ritual itself says so when it is. */
function isDone(player: Player, step: number) {
  const now = siteNow(player);
  return step === Ritual.dust ? !now.dusty.length : step === Ritual.focus ? now.hasFocus : step === Ritual.lights ? now.candles >= LIGHTS.length : step === Ritual.glyphs ? now.communes >= COMMUNES : step === Ritual.repair ? now.elemental : false;
}
/** What the step still takes. Who broke off the ritual needs another focus, and after six times also repairs. */
function needs(player: Player, step: number): Things {
  const { candles, communes, elemental, spent, hasFocus } = siteNow(player), { data } = player.world;
  const of = (row: number, times: number) => (times > 0 ? (makes(data, row)?.materials ?? []).map(([{ item, amount }]) => ({ item, amount: amount * times })) : []);
  const bones = hasFocus ? [] : [{ item: Item.bones, amount: 1 }];
  if (step === Ritual.focus) return bones;
  if (step === Ritual.lights) return of(Component.candle, LIGHTS.length - candles);
  if (step === Ritual.glyphs) return of(Component.commune, COMMUNES - communes);
  if (step === Ritual.repair) return of(Component.elemental, Number(!elemental));
  if (step !== Ritual.perform) return [];
  const all = [...bones, ...spent.flatMap((s) => of(s.component!.row, 1))], sum = new Map<number, number>();
  for (const { item, amount } of all) sum.set(item, (sum.get(item) ?? 0) + amount);
  return [...sum].map(([item, amount]) => ({ item, amount }));
}
/** Arrows at what is next, or at Malignius for who lacks something for it or broke off what he says [I]. */
function arrows(player: Player, run: Run) {
  const step = ritualStep(player), { site, dusty, spent, hasFocus } = siteNow(player), spot = (npc: number): Tile => SPOTS.find((s) => s.id === npc)!, free = (npcs: readonly number[]) => npcs.filter((npc) => !site.spot(npc).component).map(spot);
  const work: Partial<Record<number, readonly Tile[]>> = { [Ritual.dust]: dusty.map(spot), [Ritual.focus]: [PEDESTAL], [Ritual.lights]: free(LIGHTS), [Ritual.glyphs]: free(NEW_GLYPHS), [Ritual.repair]: [spot(OLD_GLYPH)], [Ritual.perform]: !hasFocus ? [PEDESTAL] : spent.length ? spent.map((s) => spot(s.npc)) : [AT.platform] };
  const malignius = run.people.get(Person.malignius);
  point(player, run, site.performing ? [] : work[step] && !lacking(player, needs(player, step)).length ? work[step] : malignius ? [malignius] : []);
}

// --- the rules of the site while the quest is at it

/** Which kinds of work belong to which step. */
const ALLOWED: Record<RitualEvent["kind"], readonly number[]> = { cleared: [Ritual.dust], chosen: [Ritual.focus, Ritual.perform], placed: [Ritual.lights, Ritual.glyphs], repaired: [Ritual.repair, Ritual.perform], performed: [Ritual.perform], stopped: [] };
/** How much of the experience of the steps of a ritual the player has had, in tenths. */
const CHANNELLED = "necromancy quest: ritual xp";
const isLight = (spot = 0) => LIGHTS.includes(spot);

export function rulesFor(player: Player, quest: Quest): Rules | undefined {
  const run = runOf(player);
  if (!run || !quest.at(player, Stage.ritual)) return undefined;
  return {
    recipes: [MAKESHIFT],
    refuses(what) {
      const step = ritualStep(player), fits = ALLOWED[what.kind].includes(step) && (what.kind !== "placed" || isLight(what.spot) === (step === Ritual.lights)) && (what.kind !== "repaired" || step === Ritual.perform || what.spot === OLD_GLYPH);
      if (!fits) { player.start(() => tell(player, step === Ritual.glyphs && what.kind === "repaired" ? DRAW_FIRST : NOT_NOW)); return true; }
      if (what.kind === "cleared") touched(player);
      if (what.kind === "chosen" && what.recipe === undefined && !siteNow(player).hasFocus) queueMicrotask(() => explainWindow(player, run));
      return undefined;
    },
    // [I]: who breaks it off begins again for nothing, or there would be no end to it
    pays({ kind }, tenths) {
      if (kind === "repaired") return ritualStep(player) === Ritual.repair;
      if (kind !== "performed") return true;
      if (tenths <= (player.counters.get(CHANNELLED) ?? 0)) return false;
      player.counters.set(CHANNELLED, tenths);
      return true;
    },
    on(what) {
      if (what.kind === "performed") { player.counters.delete(CHANNELLED); reach(player, "ritual", Ritual.done); player.start(() => spirit(player, run, quest)); return; }
      // what is drawn or set down is told of a tick later, with its glow (T1520, T1544)
      const now = what.kind === "cleared" || what.kind === "chosen", next = () => { if (runOf(player) === run) progress(player, run, quest); };
      if (now) next(); else player.world.after(1, next);
    },
  };
}
/** The first work at the site: its windows open, and the song of the city begins. CAPTURE_VERIFIED: T1375. */
function touched(player: Player) {
  const site = siteOf(player), run = runOf(player);
  if (site.isOpen || !run) return;
  site.open();
  player.musicHere(Music.city, () => runOf(player) === run, 150);
}
function explainWindow(player: Player, run: Run) {
  if (!player.screen.isOpen(CHOOSING) || player.vars.get(Panel.seen) & Panel.chooseSeen) return;
  const panel = panelOf(player.world, Panel.choose);
  showPanel(player, panel);
  run.watch = () => { if (!player.screen.isOpen(CHOOSING)) { run.watch = () => {}; if (isShown(player, panel)) closePanel(player); } };
}

/** Something was done at the site: new arrows, or on to the next step. */
function progress(player: Player, run: Run, quest: Quest) {
  const step = ritualStep(player);
  if (!isDone(player, step)) { arrows(player, run); return; }
  reach(player, "ritual", step + 1);
  player.sound(TASK_DONE.id, TASK_DONE);
  announce(player, `<col=00FF00>${DONE[step]}`);
  if (step === Ritual.focus) showPanel(player, panelOf(player.world, Panel.site));
  point(player, run, []);
  player.start(() => lesson(player, run, quest));
}

/** Everything as it is at this step, for who comes into the copy. */
export function arrange(player: Player, run: Run) {
  cast(player, run, CAST.ritual);
  const step = ritualStep(player), { dusty } = siteNow(player), began = step > Ritual.dust || dusty.length < DUSTY.length;
  player.musicHere(began ? Music.city : Music.death, () => runOf(player) === run, 150);
  if (began) siteOf(player).open();
}

/**
 * What Malignius says now, until it is the player's turn. It goes on from the step, so it can be broken off and begun again: by the next click, as in the
 * recording (T1415), or by leaving the game. CAPTURE_VERIFIED: T1347 to T1620, all but what is said to who lost something.
 */
export async function lesson(player: Player, run: Run, quest: Quest) {
  const malignius = run.people.get(Person.malignius), is = (step: number) => ritualStep(player) === step, next = () => reach(player, "ritual", ritualStep(player) + 1);
  let told = false;
  if (ritualStep(player) >= Ritual.done) return spirit(player, run, quest);
  if (ritualStep(player) > Ritual.dust && malignius) {
    player.face(malignius); // until they do something else
    if (run.place.home(player).y > NEARER.y) { const to = run.place.at(NEARER); player.route = player.world.route(player, to.x, to.y); } // while he speaks (T1400, T1545)
  }
  await player.tidyAfter(async () => {
    const turn = async (words: typeof SWEEP) => { told = true; arrows(player, run); await tell(player, words); };
    if (is(Ritual.arrived)) { turnView(player, VIEW); await tell(player, SITE_FIRST); next(); await tell(player, SITE_SIZES); const { x, y } = run.place.at(AT.pedestal); await player.walkTo(x, y); player.turnTo(NORTH); }
    if (is(Ritual.dust)) return turn(SWEEP);
    if (is(Ritual.explained)) { await explain(player, run); next(); }
    if (is(Ritual.talks)) { await tell(player, BONES_FIRST); next(); }
    if (is(Ritual.focus)) return (await hand(player, needs(player, Ritual.focus), SUPPLIES.bones)) && turn(PLACE_BONES);
    if (is(Ritual.lights)) { await tell(player, PLACE_LIGHTS); return (await hand(player, needs(player, Ritual.lights), SUPPLIES.candles)) && turn([]); }
    if (is(Ritual.ink)) { await tell(player, INK); next(); }
    if (is(Ritual.glyphs)) { await tell(player, DRAW); return (await hand(player, needs(player, Ritual.glyphs), SUPPLIES.ink)) && turn([]); }
    if (is(Ritual.repair)) { await tell(player, WORN_OUT); return (await hand(player, needs(player, Ritual.repair), SUPPLIES.ink)) && turn([]); }
    if (is(Ritual.ready)) { await tell(player, ALL_READY); next(); }
    const missing = needs(player, Ritual.perform);
    if (!lacking(player, missing).length) return turn(missing.length ? [] : PERFORM);
    await tell(player, ONCE_MORE);
    return (await hand(player, missing, SUPPLIES.bones)) && turn([]);
  }, () => { if (!told && runOf(player) === run) arrows(player, run); });
}

/** The site, piece by piece, with the camera at each. CAPTURE_VERIFIED: T1400 to T1465; it glides back however this ends. */
async function explain(player: Player, run: Run) {
  const { place } = run, show = async (what: keyof typeof EXPLAINED, at: Tile) => {
    player.sound(SHOWS.sound.id, SHOWS.sound);
    player.graphicAt(SHOWS.graphic, place.at(at));
    look(player, shotIn(place, EXPLAINED[what]));
    await voice(player, "malignius").held(EXPLAINS[what], "neutral", SHOWS.ticks[what]);
  };
  await tell(player, SWEPT);
  const { x, y } = place.at(AT.pedestal);
  await player.walkTo(x, y);
  player.turnTo(NORTH);
  await player.tidyAfter(async () => {
    await show("pedestal", PEDESTAL);
    await tell(player, WHAT_FOCUS);
    await show("glyph", { x: 1037, y: 1774, plane: 1 });
    await tell(player, CANDLES);
    await show("light", { x: 1037, y: 1775, plane: 1 });
    await tell(player, CANDLES_AGREED);
  }, () => player.cameraReturns());
}
