import { Achievements } from "./achievements.ts";
import { runeDay } from "./valueCommands.ts";
import type { Cs2Vm } from "../cs2vm.ts";
import { creationCommands } from "./creationCommands.ts";
import { ints, push, type Commanded, type CommandSet } from "./commandSet.ts";
import type { Value } from "../../../rs3-formats/src/databaseRow.ts";
import { Database, type Filter } from "./database.ts";
import { ClientOption } from "./options.ts";
import { levelAt, OTHER } from "./playerState.ts";

/** Colours of the menu for items and, of them, members' items. */
const PLAIN = 0xff9040;
const VARBIT = 1 << 24;
/** The interface is drawn at 100% of its size. */
const UNSCALED = 100;
const RESIZABLE_WINDOW = 2;

/** How the commands call what an achievement asks for. */
const ACHIEVEMENT_NEEDS = [["stats", "stat"], ["varps", "varp"], ["varbits", "varbit"], ["varpBits", "varp_testbit"], ["varbitBits", "varbit_testbit"], ["achievements", "achievement"], ["quests", "quest"]] as const;
/** Commands about the game: variables, items, skills, quests, the chat and the database of the cache. */
export function gameCommands({ set, from }: CommandSet, { config, configs, vars, hud, host }: Commanded) {
  const { player, cache } = hud;
  const param = (params: Record<number, number | string> | Map<number, number | string> | undefined, key: number) => (params instanceof Map ? params.get(key) : params?.[key]) ?? config.paramDefault(key);

  // --- variables; text and 64-bit ones use the same commands
  type Operand = { domain: number; id: number };
  set("push_var", (vm, { operand }) => {
    const { domain, id } = operand as Operand;
    if (vars.isString(domain, id)) vm.pushString(vars.getString(domain, id)); else if (vars.isLong(domain, id)) vm.pushLong(vars.getLong(domain, id)); else vm.pushInt(vars.get(domain, id));
  });
  set("pop_var", (vm, { operand }) => {
    const { domain, id } = operand as Operand;
    if (vars.isString(domain, id)) vars.setString(domain, id, vm.popString()); else if (vars.isLong(domain, id)) vars.setLong(domain, id, vm.popLong()); else vars.set(domain, id, vm.popInt());
  });
  set("push_varbit", (vm, { operand }) => vm.pushInt(vars.getBit((operand as Operand).id)));
  set("pop_varbit", (vm, { operand }) => vars.setBit((operand as Operand).id, vm.popInt()));
  // a variable named in the cache, e.g. by a database row: a varbit, or a domain and a number in it
  from("var_reference_get", 1, (reference) => (reference < 0 ? -1 : reference & VARBIT ? vars.getBit(reference & ~VARBIT) : vars.get(reference >> 16, reference & 0xffff)));

  // --- items
  const item = (name: string, of: (item: NonNullable<ReturnType<typeof configs.item>>, id: number) => number | string | boolean, none: number | string | boolean) => from(name, 1, (id) => { const type = configs.item(id); return type ? of(type, id) : none; });
  item("oc_name", (i) => i.name, "null");
  item("oc_desc", (i) => i.examine, "");
  item("oc_category", (i) => i.category, -1);
  item("oc_members", (i) => i.members, false);
  item("oc_stackable", (i) => i.stacks, false);
  item("oc_hasvarobj", (i) => i.type.stackable === 2, false);
  item("oc_tradeable", (i) => i.exchanged, false);
  item("oc_cert", (i) => i.note, -1);
  item("oc_uncert", (i) => i.unnoted, -1);
  item("oc_wearpos", (i) => i.type.wearpos ?? -1, -1); item("oc_wearpos2", (i) => i.type.wearpos2 ?? -1, -1); item("oc_wearpos3", (i) => i.type.wearpos3 ?? -1, -1);
  item("oc_minimenu_colour", (i) => i.nameColour ?? PLAIN, PLAIN);
  set("oc_cost", (vm) => vm.pushLong(BigInt(configs.item(vm.popInt())?.cost ?? 1)));
  from("oc_iop", 2, (id, option) => configs.item(id)?.options[option - 1] ?? "");
  from("oc_op", 2, (id, option) => configs.item(id)?.groundOptions[option - 1] ?? "");
  from("oc_param", 2, (id, key) => param(configs.item(id)?.type.params, key));
  from("lc_param", 2, (id, key) => param(configs.loc(id)?.params, key));
  from("nc_param", 2, (id, key) => param(configs.npc(id)?.params, key));

  // --- inventories
  from("inv_size", 1, config.inventorySize);
  const sum = (inv: number, counts: (id: number) => boolean) => Math.min(0x7fffffff, player.itemsIn(inv).reduce((total, { id, amount }) => total + (counts(id) ? amount : 0), 0));
  for (const [name, of] of [["inv", 0], ["invother", OTHER]] as const) {
    from(`${name}_getobj`, 2, (inv, slot) => player.item(inv | of, slot)?.id ?? -1);
    from(`${name}_getnum`, 2, (inv, slot) => player.item(inv | of, slot)?.amount ?? 0);
    from(`${name}_getvar`, 3, (inv, slot, varbit) => vars.bitOf(varbit, player.item(inv | of, slot)?.vars ?? []));
    from(`${name}_total`, 2, (inv, id) => sum(inv | of, (held) => held === id));
  }
  from("inv_totalcat", 2, (inv, category) => sum(inv, (held) => configs.item(held)?.category === category));
  from("inv_totalparam", 2, (inv, key) => player.itemsIn(inv).reduce((total, { id }) => total + Number(param(configs.item(id)?.type.params, key)), 0));
  from("inv_totalparam_stack", 2, (inv, key) => player.itemsIn(inv).reduce((total, { id, amount }) => total + amount * Number(param(configs.item(id)?.type.params, key)), 0));
  from("inv_freespace", 1, (inv) => config.inventorySize(inv) - player.itemsIn(inv).length);

  // --- skills
  from("stat", 1, (skill) => player.stat(skill).level);
  for (const name of ["stat_base", "stat_base_actual"]) from(name, 1, (skill) => levelAt(skill, player.stat(skill).xp));
  for (const name of ["stat_visible_xp", "stat_visible_xp_actual"]) from(name, 1, (skill) => player.stat(skill).xp);
  from("comlevel_active", 0, () => host.combatLevel());
  from("coord", 0, () => host.tile());
  set("opplayer", (vm) => { const name = vm.popString(); host.usePlayer(vm.popInt(), name); });

  // --- quests
  const progress = (id: number, reached: "started" | "done") => configs.quest(id)?.progress.some((p) => (p.kind === "varp" ? vars.get(0, p.id) : vars.getBit(p.id)) >= p[reached]) ?? false;
  const quest = (name: string, of: (quest: NonNullable<ReturnType<typeof configs.quest>>) => number | string | boolean, none: number | string | boolean) => from(name, 1, (id) => { const type = configs.quest(id); return type ? of(type) : none; });
  quest("quest_getname", (q) => q.name, ""); quest("quest_getsortname", (q) => q.sortName || q.name, "");
  quest("quest_type", (q) => q.type, 0); quest("quest_getdifficulty", (q) => q.difficulty, 0); quest("quest_getmembers", (q) => q.members, false);
  quest("quest_points", (q) => q.points, 0); quest("quest_pointsreq", (q) => q.pointsNeeded, 0);
  quest("quest_questreq_count", (q) => q.questsNeeded.length, 0); quest("quest_statreq_count", (q) => q.statsNeeded.length, 0);
  from("quest_started", 1, (id) => progress(id, "started"));
  from("quest_finished", 1, (id) => progress(id, "done"));
  const achievements = new Achievements(cache, vars, player, (id) => progress(id, "done"));
  const achievement = (name: string, of: (type: NonNullable<ReturnType<typeof achievements.type>>) => number | string | boolean, none: number | string | boolean) => from(`achievement_${name}`, 1, (id) => { const type = achievements.type(id); return type ? of(type) : none; });
  achievement("getname", (a) => a.name, ""); achievement("getreward", (a) => a.reward, ""); achievement("category", (a) => a.category, -1); achievement("subcat", (a) => a.subcategory, -1); achievement("sprite", (a) => a.sprite, -1);
  achievement("runescore", (a) => a.score, 0); achievement("getmembers", (a) => a.members, false); achievement("gethide", (a) => a.hidden, 0); achievement("getgraceday", (a) => a.graceDay, 0); achievement("getunused", (a) => a.unused, -1);
  from("achievement_getdesc", 2, (id, account) => { const texts = achievements.type(id)?.descriptions; return texts?.get(account) ?? texts?.get(0) ?? ""; });
  // a search gives how many there are, then `findnext` gives them one by one, -1 at the end
  let found: number[] = [];
  const search = (list: number[]) => { found = list; return list.length; };
  const within = { category: (id: number) => achievements.which((a) => a.category === id), subcat: (id: number) => achievements.which((a) => a.subcategory === id) };
  for (const name of ["category", "subcat"] as const) {
    from(`achievement_find${name}`, 1, (id) => search(within[name](id)));
    from(`achievement_get${name}count`, 1, (id) => within[name](id).length);
  }
  from("achievement_findparents", 1, (id) => search(achievements.which((a) => a.requires.achievements.some(({ ids }) => ids.includes(id)))));
  // removed soon: until that day they are in a list of their own [I]
  const graced = () => achievements.which((a) => a.graceDay > runeDay());
  from("achievement_findgraced", 0, () => search(graced()));
  from("achievement_getgracedcount", 0, () => graced().length);
  from("achievement_findnext", 0, () => found.shift() ?? -1);
  from("achievement_reqstate", 1, (id) => achievements.state(id));
  from("achievement_total_runescore", 0, () => achievements.score());
  set("achievement_getprogress", (vm) => { for (const value of achievements.progress(vm.popInt())) push(vm, value); });
  for (const [when, sort, text] of [["requires", "req", "name"], ["before", "prereq", "description"]] as const) {
    achievement(`${sort}_count`, (a) => Object.values(a[when]).reduce((sum, some) => sum + some.length, 0), 0);
    for (const [kind, name] of ACHIEVEMENT_NEEDS) {
      const at = (id: number, index: number) => achievements.type(id)?.[when][kind][index], command = `achievement_${name}_${sort}`;
      achievement(`${name}_${sort}_count`, (a) => a[when][kind].length, 0);
      from(`${command}_met`, 2, (id, index) => { const need = at(id, index); return !!need && achievements.met(kind, need); });
      from(command, 2, (id, index) => at(id, index)?.ids[0] ?? -1);
      from(`${command}_${text}`, 2, (id, index) => at(id, index)?.name ?? "");
    }
  }
  from("quest_param", 2, (id, key) => param(configs.quest(id)?.params, key));
  from("quest_questreq", 2, (id, index) => configs.quest(id)?.questsNeeded[index] ?? -1);
  from("quest_statreq_stat", 2, (id, index) => configs.quest(id)?.statsNeeded[index]?.skill ?? -1);
  from("quest_statreq_level", 2, (id, index) => configs.quest(id)?.statsNeeded[index]?.level ?? 0);

  // --- the player and the client
  from("bas_getanim_ready", 1, (id) => configs.stance(id));
  const { options } = host;
  for (const name of ["clientoption_exists", "clientoption_canmod"]) from(name, 1, (option) => options.exists(option));
  from("clientoption_canset", 2, (option) => options.exists(option));
  from("clientoption_get", 1, (option) => options.get(option));
  set("clientoption_set", (vm) => { const [option, value] = ints(vm, 2); options.set(option, value); });
  set("detailget_interfacescale", (vm) => push(vm, UNSCALED));
  for (const [sort, option] of [["sound", ClientOption.SoundVolume], ["music", ClientOption.MusicVolume], ["bgsound", ClientOption.AmbientVolume], ["speech", ClientOption.SpeechVolume], ["login", ClientOption.LoginVolume]] as const) {
    from(`detailget_${sort}vol`, 0, () => options.get(option));
    set(`detail_${sort}vol`, (vm) => options.set(option, vm.popInt()));
  }
  from("clientclock", 0, () => host.clock());
  set("setminimapmask", (vm) => { hud.roundMap = vm.popInt() === 1; });
  set("setwalkmarker", (vm) => { const [, model] = ints(vm, 2); host.setWalkMarker?.(model); }); // its only script (4175) never gives a sprite, which comes first
  from("runenergy_visible", 0, () => 100);
  from("getwindowmode", 0, () => RESIZABLE_WINDOW);
  for (const [name, run] of creationCommands(host.appearance)) set(name, run);

  // --- the answer to a dialogue
  set("resume_stringdialog", (vm) => host.send({ type: "resume_text", text: vm.popString() }));
  set("resume_countdialog", (vm) => host.send({ type: "resume_number", value: Number(vm.popString()) | 0 })); // scripts pass it as text
  set("abort_dialog", () => host.send({ type: "resume_abort" }));

  // --- chat
  const { chat } = host;
  for (const name of ["chat_playername", "chat_playername_unfiltered"]) from(name, 0, () => host.playerName());
  from("chat_lastuid", 0, () => chat.last?.uid ?? -1);
  from("chat_getnextuid", 1, (uid) => chat.newer(uid)?.uid ?? -1);
  from("chat_getprevuid", 1, (uid) => chat.older(uid)?.uid ?? -1);
  from("chat_gethistorylength", 1, (type) => chat.ofType(type).length);
  set("chat_gethistory_byuid", (vm) => {
    const line = chat.byUid(vm.popInt());
    vm.pushInt(line?.type ?? -1); vm.pushString(line?.time ?? "");
    vm.pushInt(line?.clock ?? 0); for (const name of [line?.name, line?.name, line?.name, ""]) vm.pushString(name ?? ""); // the last is a clan
    vm.pushInt(-1); vm.pushString(line?.text ?? ""); // no quick chat phrase
    vm.pushInt(0); vm.pushInt(0);
  });
  set("chat_sendpublic", (vm) => host.send({ type: "chat", text: vm.popString() }));
  set("mes", (vm) => chat.add(0, vm.popString(), "", host.clock()));
  set("mes_typed", (vm) => { const [type] = ints(vm, 2); chat.add(type, vm.popString(), "", host.clock()); });
  set("chat_clear", () => chat.clear());

  // --- database
  const db = new Database(cache);
  set("db_getfield", (vm) => { const [row, column, index] = ints(vm, 3); for (const value of db.field(row, column, index)) push(vm, value); });
  from("db_getfieldcount", 2, (row, column) => db.fieldCount(row, column));
  from("db_getrowtable", 1, (row) => db.tableOf(row));
  from("db_listall", 1, (table) => db.listAll(table));
  /** A value to look for comes with its kind: 2 for text. */
  const sought = (vm: Cs2Vm) => (vm.popInt() === 2 ? vm.popString() : vm.popInt());
  const find = (vm: Cs2Vm) => { const value = sought(vm); return db.find(vm.popInt(), value); };
  set("db_find", (vm) => { find(vm); });
  set("db_find_with_count", (vm) => vm.pushInt(find(vm)));
  set("db_find_refine", (vm) => { const value = sought(vm); vm.pushInt(db.refine(vm.popInt(), value)); });
  from("db_findnext", 0, () => db.findNext());
  from("db_find_get", 1, (index) => db.foundAt(index));
  // filters: scripts hold them by number
  const filters: Filter[] = [], filter = (make: Filter) => filters.push(make) - 1;
  set("db_filter_value", (vm) => { const kind = vm.popInt(), how = vm.popInt(), value = kind === 2 ? vm.popString() : vm.popInt(); vm.pushInt(filter(db.matching(vm.popInt(), value, how))); });
  set("db_filter_substring", (vm) => {
    const exact = vm.popInt() === 1, part = vm.popString(), plain = (text: Value) => (exact ? String(text) : String(text).toLowerCase());
    vm.pushInt(filter(db.holding(vm.popInt(), (text) => plain(text).includes(plain(part)))));
  });
  from("db_filter_combine", 2, (a, b) => filter((row) => filters[a](row) && filters[b](row)));
  from("unknown_command_79", 2, (a, b) => filter((row) => filters[a](row) || filters[b](row)));
  from("db_filter_unknown", 1, (a) => filter((row) => !filters[a](row)));
  from("db_filter_find", 5, (chosen, column, ascending, most, skip) => db.findBy(chosen < 0 ? () => true : filters[chosen], column, ascending === 1, most, skip));
  set("unknown_command_77", (vm) => { const [chosen, column, ascending] = ints(vm, 3); db.findBy(filters[chosen], column, ascending === 1, -1, 0); });

  // --- the right-click menu and what is under the mouse
  for (const [name, run] of Object.entries(host.menu.commands(hud.pointer))) set(name, run);

  // --- sounds: how many times, after how many cycles, how loud (0 to 255) and how fast (256 is normal)
  for (const [name, given] of [["sound_synth", 3], ["sound_vorbis_volume", 4], ["sound_vorbis_rate", 5], ["sound_vorbis_volume_rate_group", 6]] as const) {
    set(name, (vm) => { const [id, loops, delay, volume, rate, group] = ints(vm, given); host.playSound?.({ id, loops, delay, volume, rate, group }); });
  }
  for (const [name, plays] of [["sound_group_start", true], ["sound_group_stop", false]] as const) set(name, (vm) => { host.soundGroup?.(vm.popInt(), plays); });
  // a rate somewhat lower or higher, in hundredths of an octave
  from("random_sound_pitch", 2, (lower, higher) => Math.round(256 * 2 ** ((Math.random() * (lower + higher) - lower) / 100)));
}
