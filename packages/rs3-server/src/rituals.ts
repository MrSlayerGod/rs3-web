import type { Tile } from "./actor.ts";
import { earn } from "./effects.ts";
import type { GameData } from "./gameData.ts";
import { showProgress } from "./makeWindow.ts";
import type { Player } from "./player.ts";
import { refusal as cantMake } from "./production.ts";
import { questState } from "./quests.ts";
import { recipeOf, type Recipe } from "./recipes.ts";
import { repeat } from "./repeat.ts";
import { hasAll, takeAll, type Amount } from "./storage.ts";

/**
 * The site in the City of Um where rituals are performed. All there is of it are variables of the player: a byte per spot says what is there, so
 * each player has their own and nothing else is kept. Rituals and components are rows of the cache. How it looks, sounds and counts is
 * CAPTURE_VERIFIED (R13 T1375-T1667) unless something else is said; docs/mechanics/rituals.md has the rest.
 */
const SITE = 7700, TABLE = { recipes: 235, components: 236 };
const Column = { recipe: { name: 0, focus: 3, ticks: 4, level: 5, wear: 6, tier: 7, glyphs: 11, words: 12, xp: 14 }, component: { whole: 1, spent: 2, item: 3, glyph: 5 }, site: { pedestal: 5 } };
/** The spots are NPCs that show each player another one; the durability of each is a varbit of its own. */
const GLYPHS = { first: 30501, count: 11, left: 53920 }, LIGHTS = { first: 30512, count: 10, left: 53931 }, PEDESTAL = 53898;
/** What a spot holds besides components. Both kinds of dust can be there; only where there is an option "Clear" can it go. */
const Spot = { dust: 1, free: 2 };
/** The ritual of the quest, and what it is done with: the same components as everyone's, made of other ink and candles. */
export const MAKESHIFT = 7591;
const QUEST = "Necromancy!", QUEST_PRODUCTS = [55246, 55247, 55248];
/** Item param: the component an entry of the window to make things stands for. */
const COMPONENT = 8945;
/** Rituals that a component of the first tier lasts for. The others aren't made here yet. */
export const LASTS = 6;
/** Lights a ritual needs, by its tier (client script 17527). */
const LIGHTS_NEEDED = [4, 6, 10], MOST_GLYPHS = 3;

const Varp = { site: 11130, recipe: 11131, component: 11132, glyph: 11133, light: 11144, neededGlyph: 11154, neededLight: 11165, kind: 11175, kindItem: 11178, stepXp: 11182, givenXp: 11183, channelXp: 11184, disturbance: 11185, bar: 10946, left: 10937, most: 10938 };
const Bit = { glyphs: 53848, lights: 53849, ofKind: 53850, neededOfKind: 53853, state: 53856, steps: 53857, left: 53858, progress: 53859, words: 53860, attraction: 53861, active: 53862, source: 53863, lightsFound: 53864, found: 53865 };
/** The bar at the top: its struct, and the client variable and script with its title. */
const BAR = { struct: 48450, about: 1051, name: 7157, script: 19219, none: "No ritual selected" };
const Window = { minigame: 1661, ritual: 1223, bar: 1171, attraction: 1225 }, WINDOW = 17, At = { minigame: "1477:292", ritual: "1661:2", bar: "1477:718", attraction: "1171:24", markers: "1171:16" } as const;
const Script = { build: 21734, allow: 8862, look: 2651, bar: 14150, begins: 17758, ends: [17760, 17762, 17838] };
const Looks = { sweep: { animation: 10532, graphic: 1866, ticks: 2 }, light: { animation: 24910, graphic: -1 }, glyph: { animation: 35523, graphic: 7913 }, chant: { animation: 35520, graphic: 7911, pedestal: 8025 }, done: { graphic: 86, height: 600 } };
/** Glows on the ground around what the ritual will use. That of a burnt-out light is UNRESOLVED: none. */
const Glow = { light: 7918, glyph: 7922, spentGlyph: 7927 };
const Sound = { placed: { id: 56635, volume: 230 }, done: { id: 56597 } };
/** Ticks to make a component; what the window calls the work, and which kind of it. */
const MAKING = 3, Making = { source: 9409, glyph: { source: 20, title: 16948 }, light: { source: 21, title: 16950 } };
/** A step takes two ticks and gives its share of a tenth of the experience, the end the rest (wiki "Rituals"); each fifth has a word. */
const STEP = 2, CHANNELLED = 10, WORD_EVERY = 5, NORTH = 8192;
const NOT_YET = "You can't perform that ritual here yet.";

export interface Component { row: number; name: string; glyph: boolean; /** the NPC that a spot shows, and the value for it: whole, and once it is used up */ npc: number; state: number; spentState: number; item: number }
export interface Ritual {
  row: number; name: string; level: number; steps: number; tier: number; /** rituals' worth of durability that it costs each component */ wear: number; words: readonly string[]; /** tenths */ xp: number;
  /** any one of these goes on the pedestal, which then has this state: the game knows rituals by it */
  focus: readonly { item: number; amount: number; state: number }[];
  glyphs: readonly { npc: number; amount: number }[];
}
/** A spot and what is there for this player. */
export interface SpotState { npc: number; glyph: boolean; state: number; component?: Component; spent: boolean; left: number }

/** Something done at a site. "stopped": a ritual that was broken off. */
export interface RitualEvent { kind: "cleared" | "placed" | "repaired" | "chosen" | "performed" | "stopped"; /** the NPC of the spot */ spot?: number; /** a row of table 236 */ component?: number; /** a row of table 235; none when the focus was taken off */ recipe?: number }
export interface Rules {
  /** the rituals that can be chosen; those of the quest are its own */
  recipes?: readonly number[];
  /** nothing is asked for or used up */
  free?: boolean;
  /** asked before anything is done: why not now, told to the player, or true for who tells them in another way */
  refuses?(what: RitualEvent): string | true | undefined;
  on?(event: RitualEvent): void;
  /** whether a repair, or a step of a ritual, gives its experience; `tenths` is what this go of it comes to with that. All do without */
  pays?(what: RitualEvent, tenths: number): boolean;
}
/** What a quest says of a player's site: it sets `rules`, and gives undefined for who is not in it. Without it a site opens with the end of Necromancy!. */
export const rituals: { rules(player: Player): Rules | undefined } = { rules: () => undefined };

const read = new WeakMap<GameData, { rituals: readonly Ritual[]; components: readonly Component[] }>();
/** Every ritual and component of the cache. */
export function ritualData(data: GameData) {
  const known = read.get(data);
  if (known) return known;
  const numbers = (row: number, column: number) => data.column(row, column).map(Number), first = (row: number, column: number, otherwise = 0) => numbers(row, column)[0] ?? otherwise;
  const groups = (row: number, column: number, size: number) => { const all = numbers(row, column); return Array.from({ length: Math.floor(all.length / size) }, (_, i) => all.slice(i * size, (i + 1) * size)); };
  const { recipe, component } = Column;
  const made = {
    rituals: data.rowsOf(TABLE.recipes).map((row): Ritual => ({
      row, name: String(data.column(row, recipe.name)[0]), level: numbers(row, recipe.level)[1] ?? 1, steps: first(row, recipe.ticks) / STEP, tier: first(row, recipe.tier), wear: first(row, recipe.wear, 1), words: data.column(row, recipe.words).map(String), xp: numbers(row, recipe.xp)[1] ?? 0,
      focus: groups(row, recipe.focus, 3).map(([item, amount, state]) => ({ item, amount, state })), glyphs: groups(row, recipe.glyphs, 2).map(([npc, amount]) => ({ npc, amount })),
    })),
    components: data.rowsOf(TABLE.components).map((row): Component => {
      const [npc, state] = numbers(row, component.whole), [, spentState] = numbers(row, component.spent);
      return { row, name: data.npc(npc)?.name ?? "", glyph: data.column(row, component.glyph).length > 0, npc, state, spentState, item: first(row, component.item) };
    }),
  };
  read.set(data, made);
  return made;
}

/** The entry of the window that makes a component, for the quest's materials: the only ones one can work with yet. */
export function makes(data: GameData, component: number): Recipe | undefined {
  const entry = QUEST_PRODUCTS.find((id) => data.item(id)?.params[COMPONENT] === component);
  return entry === undefined ? undefined : recipeOf(data, entry);
}
export const componentOf = (data: GameData, entry: number) => Number(data.item(entry)?.params[COMPONENT] ?? -1);
export const isSpot = (npc: number) => [GLYPHS, LIGHTS].some(({ first, count }) => npc >= first && npc < first + count);
export const SPOTS: readonly number[] = [GLYPHS, LIGHTS].flatMap(({ first, count }) => Array.from({ length: count }, (_, i) => first + i));
const listed = (data: GameData, materials: readonly Amount[]) => materials.map(({ item, amount }) => `${amount} x ${data.item(item)?.name ?? "something"}`).join(", ");

/** A player's site. It holds nothing, so any two of the same player are the same; every method works from whatever state the variables are in. */
export const siteOf = (player: Player) => new Site(player);

export class Site {
  private readonly player: Player;
  constructor(player: Player) { this.player = player; }

  private get data() { return this.player.world.data; }
  private get rules() { return rituals.rules(this.player); }
  private tile(): Tile {
    const [, packed] = this.data.column(SITE, Column.site.pedestal).map(Number), tile = { x: (packed >> 14) & 0x3fff, y: packed & 0x3fff, plane: (packed >> 28) & 3 };
    return this.player.instance?.at(tile) ?? tile;
  }

  // --- what is there

  spot(npc: number): SpotState {
    const { vars } = this.player, glyph = npc < LIGHTS.first, kind = glyph ? GLYPHS : LIGHTS, state = vars.bit(this.varbitOf(npc));
    const component = ritualData(this.data).components.find((c) => c.state === state || c.spentState === state);
    return { npc, glyph, state, component, spent: component?.spentState === state, left: vars.bit(kind.left + npc - kind.first) };
  }
  get spots() { return SPOTS.map((npc) => this.spot(npc)); }
  /** The ritual whose focus lies on the pedestal. */
  get ritual(): Ritual | undefined { const state = this.player.vars.bit(PEDESTAL); return ritualData(this.data).rituals.find((r) => r.focus.some((f) => f.state === state)); }
  get performing() { return this.player.vars.bit(Bit.state) > 0; }
  get isOpen() { return this.player.screen.isOpen(Window.bar); }

  /** The spots a ritual uses: whole ones before those that are used up, as many as there are of those it needs. */
  private uses(ritual: Ritual) {
    const { spots } = this, pick = (wanted: (s: SpotState) => boolean, amount: number) => spots.filter(wanted).sort((a, b) => Number(a.spent) - Number(b.spent)).slice(0, amount);
    return { glyphs: ritual.glyphs.map(({ npc, amount }) => pick((s) => s.component?.npc === npc, amount)), lights: pick((s) => !!s.component && !s.component.glyph, LIGHTS_NEEDED[ritual.tier]) };
  }
  /** What is still missing for the ritual that is chosen, as a player reads it; undefined when it can begin. */
  missing(): string | undefined {
    const { ritual } = this;
    if (!ritual) return "Nothing lies on the pedestal yet.";
    const { glyphs, lights } = this.uses(ritual), used = [...glyphs.flat(), ...lights], short = LIGHTS_NEEDED[ritual.tier] - lights.length;
    const needs = [...ritual.glyphs.flatMap(({ npc, amount }, i) => (amount > glyphs[i].length ? [`${amount - glyphs[i].length} x ${this.data.npc(npc)?.name ?? "glyph"}`] : [])), ...(short > 0 ? [`${short} x light source`] : [])];
    if (needs.length) return `The ritual still needs ${needs.join(", ")}.`;
    const spent = used.find((s) => s.spent);
    return spent && `${spent.component!.name} is used up: it has to be repaired first.`;
  }

  private varbitOf(npc: number) { return this.data.npc(npc)?.morph?.varbit ?? -1; }
  private set(npc: number, state: number, left?: number) {
    const { vars } = this.player, kind = npc < LIGHTS.first ? GLYPHS : LIGHTS;
    vars.setBit(this.varbitOf(npc), state);
    if (left !== undefined) vars.setBit(kind.left + npc - kind.first, left);
  }

  // --- its windows

  /** Shows the windows of the site, filled with what is there now. */
  open() {
    const { screen, vars } = this.player;
    vars.setAll({ [Varp.site]: SITE, [Varp.bar]: BAR.struct });
    vars.setBit(Bit.attraction, 100);
    vars.setBit(Bit.active, 1);
    this.show();
    screen.open(At.minigame, Window.minigame);
    screen.script(Script.build);
    screen.open(At.ritual, Window.ritual);
    screen.script(Script.allow, WINDOW, 1);
    screen.script(Script.look, WINDOW, 0);
    this.title();
    screen.open(At.bar, Window.bar);
    screen.script(Script.bar, BAR.about);
    screen.open(At.attraction, Window.attraction);
    screen.hide(At.markers);
  }
  /** Takes them away. What is there stays. */
  close() {
    const { screen, vars } = this.player;
    this.glow(false);
    vars.set(Varp.bar, -1);
    screen.close(At.bar);
    screen.close(At.minigame);
    screen.script(Script.allow, WINDOW, 0);
    vars.setClient(BAR.name, "");
  }
  private title() {
    const { screen, vars } = this.player, name = this.ritual?.name ?? BAR.none;
    vars.setClient(BAR.name, name);
    screen.script(BAR.script, name);
  }
  /** Tells the windows what is on the site. */
  private show() {
    const { vars } = this.player, { ritual, spots } = this, used = ritual && this.uses(ritual), here = (glyph: boolean) => spots.filter((s) => s.component?.glyph === glyph), glyphs = here(true), lights = here(false);
    const each = (first: number, count: number, of: readonly (number | undefined)[]) => Object.fromEntries(Array.from({ length: count }, (_, i) => [first + i, of[i] ?? -1]));
    vars.setAll({
      [Varp.recipe]: ritual?.row ?? -1,
      ...each(Varp.glyph, GLYPHS.count, glyphs.map((s) => s.npc)), ...each(Varp.light, LIGHTS.count, lights.map((s) => s.npc)),
      ...each(Varp.neededGlyph, GLYPHS.count, used?.glyphs.flat().map((s) => s.npc) ?? []), ...each(Varp.neededLight, LIGHTS.count, used?.lights.map((s) => s.npc) ?? []),
      ...each(Varp.kind, MOST_GLYPHS, ritual?.glyphs.map((g) => g.npc) ?? []), ...each(Varp.kindItem, MOST_GLYPHS, ritual?.glyphs.map(({ npc }) => ritualData(this.data).components.find((c) => c.npc === npc)?.item) ?? []),
    });
    vars.setBit(Bit.glyphs, glyphs.length);
    vars.setBit(Bit.lights, lights.length);
    vars.setBit(Bit.lightsFound, used?.lights.length ?? 0);
    for (let i = 0; i < MOST_GLYPHS; i++) {
      const kind = ritual?.glyphs[i];
      vars.setBit(Bit.ofKind + i, kind ? glyphs.filter((s) => s.component!.npc === kind.npc).length : 0);
      vars.setBit(Bit.neededOfKind + i, kind?.amount ?? 0);
      vars.setBit(Bit.found + i, used?.glyphs[i]?.length ?? 0);
    }
    this.glow(true);
  }
  /** Lights up what the ritual will use, for this player alone. A tick after it changed, as the live game does; by then it may have changed again. */
  private glow(on: boolean) {
    const { player } = this, { world } = player;
    const now = (lit: boolean) => {
      const { ritual } = this, { glyphs, lights } = ritual && lit ? this.uses(ritual) : { glyphs: [], lights: [] }, used = new Set([...glyphs.flat(), ...lights].map((s) => s.npc));
      for (const s of this.spots) {
        const npc = world.npcs.nearest(s.npc, player);
        if (npc && player.near(npc, SEEN)) player.graphicAt(!used.has(s.npc) ? -1 : s.glyph ? (s.spent ? Glow.spentGlyph : Glow.glyph) : s.spent ? -1 : Glow.light, npc);
      }
    };
    if (!on) { now(false); return; }
    world.after(1, () => { if (world.online.includes(player)) now(this.isOpen); });
  }

  // --- what a player does there: scripts, each of which gives false for what was refused

  /** Whether there is a reason not to do this now, of which the player has been told. */
  refused(what: RitualEvent): boolean {
    const { player, rules } = this, why = rules ? rules.refuses?.(what) : questState(player, QUEST) === "done" ? undefined : "You don't know what to do with this yet.";
    if (typeof why === "string") player.message(why);
    return why !== undefined;
  }
  private tell(event: RitualEvent) { this.rules?.on?.(event); }

  /** Sweeps the dust off a spot. */
  async clear(npc: number): Promise<boolean> {
    const { player, data } = this, { morph } = data.npc(npc) ?? {}, what = { kind: "cleared", spot: npc } as const, dusty = () => this.spot(npc).state <= Spot.dust && !!morph && !!data.npc(player.vars.shown(morph))?.options.includes("Clear");
    if (!dusty()) { player.message("There is no dust here that you could clear."); return false; }
    if (this.refused(what)) return false;
    const { animation, graphic, ticks } = Looks.sweep;
    player.stand();
    player.graphic(graphic);
    player.animate(animation);
    await player.delay(ticks);
    if (!dusty()) return false;
    this.set(npc, Spot.free);
    player.message("You sweep the dust away. The spot can be used now.");
    this.tell(what);
    return true;
  }

  /** Puts a component, a row of table 236, on a free spot: with its materials, and the window that counts. */
  async place(npc: number, component: number): Promise<boolean> {
    const { player } = this, it = ritualData(this.data).components.find((c) => c.row === component), free = () => this.spot(npc).state === Spot.free;
    if (!free()) { player.message(this.spot(npc).component ? "There is something on this spot already." : "The spot has to be cleared first."); return false; }
    if (!it || it.glyph !== this.spot(npc).glyph) { player.message("That doesn't belong on this spot."); return false; }
    return this.make(it, { kind: "placed", spot: npc, component }, free, 1);
  }
  /** Makes a component as good as new, for what it took to make it. */
  async repair(npc: number): Promise<boolean> {
    const { player } = this, { component } = this.spot(npc), worn = () => { const now = this.spot(npc); return now.component === component && now.left < LASTS; };
    if (!component) { player.message("There is nothing here to repair."); return false; }
    if (!worn()) { player.message("It needs no repair."); return false; }
    return this.make(component, { kind: "repaired", spot: npc, component: component.row }, worn, 3);
  }
  /** What repairing costs, for the question before it. */
  costs(npc: number) { const { component } = this.spot(npc), recipe = component && makes(this.data, component.row); return recipe ? listed(this.data, materialsOf(recipe)) : ""; }

  /** `source`: how the game numbers what the component came from. */
  private async make(it: Component, what: RitualEvent, still: () => boolean, source: number): Promise<boolean> {
    const { player, data, rules } = this, { vars } = player, recipe = makes(data, it.row);
    if (this.refused(what)) return false;
    if (!recipe || !rules?.recipes?.includes(MAKESHIFT)) { player.message("You can't make that here yet."); return false; }
    const materials = rules.free ? [] : materialsOf(recipe), problem = cantMake(player, recipe) ?? (hasAll(player, materials) ? undefined : `You need ${listed(data, materials)} for that.`);
    if (problem) { player.message(problem); return false; }
    const work = it.glyph ? Making.glyph : Making.light, look = it.glyph ? Looks.glyph : Looks.light, progress = showProgress(player, recipe.entry, 1, work.title, MAKING);
    let done = false;
    vars.setAll({ [Varp.component]: what.spot!, [Making.source]: work.source });
    vars.setBit(Bit.source, source);
    await player.tidyAfter(() => repeat(player, {
      every: MAKING, animation: look.animation, shown: () => { if (look.graphic >= 0) player.graphic(look.graphic); }, ready: () => !done && still() && hasAll(player, materials),
      act: () => {
        if (!takeAll(player, materials)) return false;
        done = true;
        this.set(what.spot!, it.state, LASTS);
        this.show();
        for (const { skill, points } of recipe.xp) if (rules.pays?.(what, points * 10) ?? true) earn(player, skill, points);
        progress.update(0, recipe.xp.reduce((sum, { points }) => sum + points * 10, 0));
        this.tell(what);
        return false;
      },
    }), () => { progress.close(); vars.set(Making.source, 0); if (look.graphic >= 0) player.graphic(-1); });
    return done;
  }

  /** Lays the focus of a ritual on the pedestal, of those that will do the one with this state; null takes off what is there. */
  choose(recipe: number | null, state?: number): boolean {
    const { player, data, rules } = this, { vars } = player, on = this.ritual, free = !!rules?.free;
    if (this.performing) { player.message("You are in the middle of a ritual."); return false; }
    if (recipe === null) {
      if (!on || this.refused({ kind: "chosen" })) return false;
      const { item, amount } = on.focus.find((f) => f.state === vars.bit(PEDESTAL))!;
      vars.setBit(PEDESTAL, 0);
      if (!free) player.give(item, amount);
      player.message(`You take the ${data.item(item)?.name.toLowerCase()} off the pedestal.`);
      this.chosen();
      this.tell({ kind: "chosen" });
      return true;
    }
    const ritual = ritualData(data).rituals.find((r) => r.row === recipe), what = { kind: "chosen", recipe } as const;
    if (!ritual || this.refused(what)) return false;
    if (!rules?.recipes?.includes(recipe)) { player.message(player.skills.base("necromancy") < ritual.level ? `You need a Necromancy level of ${ritual.level} to perform that ritual.` : NOT_YET); return false; }
    if (on) { player.message("There is something on the pedestal already."); return false; }
    const choices = ritual.focus.filter((f) => state === undefined || f.state === state), focus = choices.find((f) => free || hasAll(player, [f]));
    if (!focus) { player.message(choices.length ? `You need ${choices.map((f) => listed(data, [f])).join(" or ")} for that.` : NOT_YET); return false; }
    if (!free) takeAll(player, [focus]);
    vars.setBit(PEDESTAL, focus.state);
    vars.setAll({ [Varp.left]: 0, [Varp.most]: 0 });
    player.sound(Sound.placed.id, Sound.placed);
    player.message(`You lay the ${data.item(focus.item)?.name.toLowerCase()} on the pedestal.`);
    this.chosen();
    this.tell(what);
    return true;
  }
  private chosen() { this.show(); if (this.isOpen) this.title(); }

  /**
   * Performs the chosen ritual, from where the player stands. Who breaks it off, or leaves, has lost the focus and worn the components all the same
   * (wiki "Rituals"), once; their script is over then, so only the event "stopped" tells of it. "stopped" comes back when it could not begin.
   */
  async perform(): Promise<"done" | "stopped"> {
    const { player } = this, { vars, screen } = player, { ritual } = this, problem = this.missing();
    if (this.refused({ kind: "performed", recipe: ritual?.row })) return "stopped";
    if (!ritual || problem) { player.message(problem!); return "stopped"; }
    const { glyphs, lights } = this.uses(ritual), used = [...glyphs.flat(), ...lights], pedestal = this.tile(), { chant } = Looks;
    const each = Math.floor(ritual.xp / CHANNELLED / ritual.steps), give = (tenths: number) => earn(player, "necromancy", tenths / 10);
    let given = 0, ended = false;
    const end = (done: boolean) => {
      if (ended) return;
      ended = true;
      for (const { npc, left, component } of used) { const now = Math.max(0, left - ritual.wear); this.set(npc, now ? component!.state : component!.spentState, now); }
      vars.setBit(PEDESTAL, 0);
      for (const bit of [Bit.state, Bit.steps, Bit.left, Bit.progress, Bit.words]) vars.setBit(bit, 0);
      vars.setAll({ [Varp.stepXp]: 0, [Varp.givenXp]: 0, [Varp.channelXp]: 0, [Varp.left]: 0, [Varp.most]: 0 });
      player.graphicAt(-1, pedestal);
      player.graphic(-1);
      player.animate(-1); // it goes round and round
      this.show();
      if (this.isOpen) { for (const script of Script.ends) screen.script(script); this.title(); }
      if (done) {
        player.sound(Sound.done.id);
        player.message("<col=00FF00>The ritual is complete.");
        player.graphicAt(Looks.done.graphic, pedestal, { height: Looks.done.height });
        give(ritual.xp - given);
      } else player.message("You break off the ritual. What lay on the pedestal is gone.");
      this.tell({ kind: done ? "performed" : "stopped", recipe: ritual.row });
    };
    player.stand();
    player.turnTo(NORTH);
    vars.setBit(Bit.state, 1);
    vars.setBit(Bit.steps, ritual.steps);
    vars.setBit(Bit.left, ritual.steps);
    vars.setAll({ [Varp.channelXp]: ritual.xp / CHANNELLED, [Varp.stepXp]: each, [Varp.givenXp]: 0, [Varp.disturbance]: ritual.steps, [Varp.most]: ritual.steps, [Varp.left]: ritual.steps });
    return player.tidyAfter(async () => {
      player.graphic(chant.graphic, { delay: 1 });
      player.animate(chant.animation, 1);
      player.graphicAt(chant.pedestal, pedestal);
      if (this.isOpen) screen.script(Script.begins);
      for (let step = 1; step <= ritual.steps; step++) {
        await player.delay(1);
        vars.set(Varp.left, ritual.steps - step + 1); // the bar is a tick behind
        await player.delay(STEP - 1);
        vars.setBit(Bit.left, ritual.steps - step);
        vars.setBit(Bit.progress, Math.floor((step * 10000) / ritual.steps));
        given += each;
        vars.set(Varp.givenXp, given);
        if (this.rules?.pays?.({ kind: "performed", recipe: ritual.row }, given) ?? true) give(each);
        if ((step - 1) % WORD_EVERY === 0 && ritual.words.length) {
          const spoken = Math.floor((step - 1) / WORD_EVERY);
          player.shout(ritual.words[spoken % ritual.words.length]);
          vars.setBit(Bit.words, Math.min(spoken + 1, MOST_WORDS));
        }
      }
      await player.delay(1);
      end(true);
      return "done" as const;
    }, () => end(false));
  }
}
/** Tiles from which one sees the glow; the varbit that counts words has this much room. */
const SEEN = 30, MOST_WORDS = 255;
const materialsOf = (recipe: Recipe): Amount[] => recipe.materials.map(([choice]) => ({ item: choice.item, amount: choice.amount }));
