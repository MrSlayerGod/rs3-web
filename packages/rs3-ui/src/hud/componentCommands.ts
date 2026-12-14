import type { Cs2Vm } from "../cs2vm.ts";
import { FIRST_CATEGORY_AT, type Hook } from "../scriptComponents.ts";
import type { Arrangement, GroupBox } from "../../../rs3-formats/src/interfaceComponent.ts";
import { cellSize, columns } from "../layout.ts";
import { ints, push, type Commanded, type CommandSet } from "./commandSet.ts";
import { AIMING, ANY_HELD, Input } from "./pointer.ts";
import { pickOption } from "./radio.ts";
import { STYLE_NONE } from "./styles.ts";

/**
 * Scripts number the components they make. One made with a category has its place within that category: up to 4096
 * without one, then 256 for each [C].
 */
const CATEGORY_SIZE = 256;
const numbered = (category: number, index: number) => (category ? FIRST_CATEGORY_AT + (category - 1) * CATEGORY_SIZE + index : index);
const categoryOf = (id: number) => (id < FIRST_CATEGORY_AT ? 0 : Math.floor((id - FIRST_CATEGORY_AT) / CATEGORY_SIZE) + 1);

const HOOKS = ["click", "clickrepeat", "release", "hold", "drag", "dragcomplete", "mouseover", "mouseleave", "mouserepeat", "scrollwheel", "op", "opt", "timer", "key", "keyup", "keydown", "keypress",
  "vartransmit", "varctransmit", "varcstrtransmit", "invtransmit", "stattransmit", "misctransmit", "cameraupdatetransmit", "chattransmit", "friendtransmit", "clantransmit", "clansettingstransmit", "clanchanneltransmit", "playergrouptransmit", "playergroupvarptransmit",
  "varclantransmit", "stocktransmit", "camfinished", "dialogabort", "pluginstatusevent", "pluginsearchevent", "pluginauthevent", "resize", "subchange", "targetenter", "targetleave", "targetmouseover", "targetmouseleave",
  "swipecomplete", "swipehorizontal", "swipevertical", "pinch", "pinchhorizontal", "pinchvertical", "gamepadbutton", "gamepadaxis", "gamepadtrigger", "gamepadbuttonheld",
  "input", "inputupdate", "inputsubmit", "buttonpressed", "contentchanged", "selectionchanged"];
const NO_KEY = -1;

/** Making components, placing them, what they look like and what happens when they are used. */
export function componentCommands({ set, from, both, getter }: CommandSet, { state, components: c, config, configs, hud, host }: Commanded) {
  const { styles } = hud;
  const content = (uid: number) => c.get(uid).content;
  type Content = ReturnType<typeof content>;
  type Of<K extends Content["kind"]> = Extract<Content, { kind: K }>;
  const WIDGETS: ("button" | "check" | "input" | "list" | "radio")[] = ["button", "check", "input", "list", "radio"];
  /** Changes the content of a component of one of these kinds; the game ignores such commands for others. */
  const change = <K extends Content["kind"]>(uid: number, kinds: K[], patch: (now: Of<K>) => Partial<Of<K>>) => {
    const now = content(uid);
    if ((kinds as string[]).includes(now.kind)) c.edit(uid, { content: { ...now, ...patch(now as Of<K>) } as Content });
  };

  // --- finding and making
  set("cc_create", (vm) => { const [parent, type, index] = ints(vm, 3); state.active = c.create(parent, type, index); });
  set("cc_delete", () => { if (c.exists(state.active)) c.remove(state.active); });
  set("cc_deleteall", (vm) => { const uid = vm.popInt(); if (c.exists(uid)) c.deleteChildren(uid); });
  const find = (uid: number | undefined) => { if (uid !== undefined) state.active = uid; return uid !== undefined; };
  from("if_find", 1, (uid) => find(c.exists(uid) ? uid : undefined));
  set("cc_find", (vm) => { const [uid, index] = ints(vm, 2); push(vm, find(c.child(uid, index))); });
  set("cc_find_parent", (vm) => { const up = c.parent(state.active); push(vm, find(up === -1 ? undefined : up)); }); // the layer it hangs in
  from("if_getnextsubid", 1, (uid) => c.nextChild(uid));
  from("if_getnextcategorysubid", 2, (category, uid) => { const first = numbered(category, 0); return c.nextChild(uid, first, category ? first + CATEGORY_SIZE : undefined) - first; }); // as scripts 4264 and 17744 use it: within the category
  from("ui_getdynid", 1, (id) => id - numbered(categoryOf(id), 0));
  from("ui_getcategory", 1, categoryOf);
  set("cc_findbycategory", (vm) => { const [uid, category, index] = ints(vm, 3); push(vm, find(c.child(uid, numbered(category, index)))); });
  set("if_createchild", (vm) => { const [type, category, index, uid] = ints(vm, 4); state.active = c.create(uid, type, numbered(category, index)); });
  // the child is numbered with the children of the component the current one was made in, and hangs in the current layer
  set("cc_createchild", (vm) => {
    const [type, category, index] = ints(vm, 3), { active } = state;
    const layer = content(active).kind === "layer" ? active : c.parent(active);
    state.active = c.create(c.origin(active)?.parent ?? active, type, numbered(category, index), layer);
  });
  // a child of a component within another of its children; both are numbered in their category [C: scripts 17098 and 7920, the window 1626]
  set("if_createnested", (vm) => {
    const [type, category, index, inCategory, inIndex, uid] = ints(vm, 6), layer = c.child(uid, numbered(inCategory, inIndex));
    if (layer !== undefined) state.active = c.create(uid, type, numbered(category, index), layer);
    push(vm, layer !== undefined);
  });
  from("if_exists", 3, (category, index, uid) => c.child(uid, numbered(category, index)) !== undefined);
  set("cc_getid", (vm) => vm.pushInt(c.origin(state.active)?.index ?? -1));
  from("if_gettop", 0, () => hud.root);
  from("if_hassub", 1, (uid) => hud.mounts.has(uid));
  from("if_hassubmodal", 2, (uid, group) => { const mount = hud.mounts.get(uid); return mount?.group === group && mount.modal; });
  from("if_hassuboverlay", 2, (uid, group) => { const mount = hud.mounts.get(uid); return mount?.group === group && !mount.modal; });
  set("if_opensubclient", (vm) => { const [uid, group] = ints(vm, 2); hud.openSub(uid, { group, modal: false, own: true }); });
  set("if_closesubclient", (vm) => hud.closeSub(vm.popInt()));
  set("if_close", () => hud.closeModal());

  // --- place and size
  both("setposition", (vm, uid) => { const [x, y, xMode, yMode] = ints(vm, 4); c.edit(uid, { x, y, xMode, yMode }); });
  both("setsize", (vm, uid) => { const [width, height, widthMode, heightMode] = ints(vm, 4); c.edit(uid, { width, height, widthMode, heightMode }); });
  both("setaspect", (vm, uid) => { const [width, height] = ints(vm, 2); c.edit(uid, { aspect: { width, height } }); });
  getter("getx", (uid) => c.bounds(uid).x);
  getter("gety", (uid) => c.bounds(uid).y);
  // the same, from the corner of the interface instead of the layer it is in
  const within = (uid: number, side: "x" | "y"): number => {
    const layer = c.parent(uid), scrolled = layer === -1 ? 0 : c.scrolled(layer)[side === "x" ? 0 : 1];
    return c.bounds(uid)[side] + (layer === -1 ? 0 : within(layer, side) - scrolled);
  };
  getter("unknown1", (uid) => within(uid, "x"));
  getter("unknown2", (uid) => within(uid, "y"));
  getter("getwidth", (uid) => c.bounds(uid).width);
  getter("getheight", (uid) => c.bounds(uid).height);
  getter("getlayer", (uid) => c.origin(uid)?.parent ?? c.parent(uid));
  // this one goes on from the top of a panel to the component that holds it
  getter("getparentlayer", (uid) => { const up = c.origin(uid)?.parent ?? c.parent(uid); return up === -1 ? hud.holder(uid >>> 16) ?? -1 : up; });
  getter("gethide", (uid) => c.hidden(uid));
  both("sethide", (vm, uid) => { const hidden = vm.popInt() === 1; if (c.exists(uid)) c.setHidden(uid, hidden); });
  both("setscrollpos", (vm, uid) => { const [x, y] = ints(vm, 2); c.scrollTo(uid, x, y); });
  both("setscrollsize", (vm, uid) => { const [w, h] = ints(vm, 2); c.scroll(uid, w, h); });
  getter("getscrollx", (uid) => c.scrolled(uid)[0]);
  getter("getscrolly", (uid) => c.scrolled(uid)[1]);
  getter("getscrollwidth", (uid) => c.scrollExtent(uid).width);
  getter("getscrollheight", (uid) => c.scrollExtent(uid).height);
  both("sendtofront", (_vm, uid) => c.sendToFront(uid));
  both("sendtoback", (_vm, uid) => c.sendToBack(uid));
  // layers that arrange what is in them
  const arrangement = (uid: number) => { const of = content(uid); return of.kind === "layer" ? of.arrangement : undefined; };
  const arrange = (uid: number, patch: Partial<Arrangement>) => change(uid, ["layer"], (now) => (now.arrangement ? { arrangement: { ...now.arrangement, ...patch } as Arrangement } : {}));
  const grid = (uid: number) => { const of = arrangement(uid); return of?.line === null ? of : undefined; };
  both("setchildspacing", (vm, uid) => arrange(uid, { spacing: vm.popInt() }));
  getter("getchildspacing", (uid) => arrangement(uid)?.spacing ?? 0);
  both("panel_setisvertical", (vm, uid) => arrange(uid, { line: vm.popInt() === 1 ? "down" : "across" }));
  both("grid_setlayoutparams", (vm, uid) => { const [sized, cellWidth, cellHeight] = ints(vm, 3); if (cellWidth > 0 && cellHeight > 0) arrange(uid, { sized: sized === 1, cellWidth, cellHeight }); });
  getter("grid_getcellwidth", (uid) => { const of = grid(uid); return of ? cellSize(of, c.bounds(uid)).width : 0; });
  getter("grid_getcellheight", (uid) => { const of = grid(uid); return of ? cellSize(of, c.bounds(uid)).height : 0; });
  getter("grid_getnumcolumns", (uid) => { const of = grid(uid); return of ? columns(of, c.bounds(uid).width) : 0; });
  // the size of a grid with so many columns and rows
  set("unknown_command_60", (vm) => { const [width, height, across, down, spacing] = ints(vm, 5); push(vm, spacing + across * (width + spacing)); push(vm, spacing + down * (height + spacing)); });
  // the part of the screen nothing covers: x, y, width, height
  set("unknown_command_15", (vm) => { for (const v of [0, 0, state.canvas.width, state.canvas.height]) vm.pushInt(v); });

  // --- looks. The text of a button or checkbox is its label, its picture its sprite; the text of a group box is its title.
  const header = (uid: number, patch: (now: GroupBox["header"]) => Partial<GroupBox["header"]>) =>
    change(uid, ["layer"], ({ groupBox }) => (groupBox ? { groupBox: { ...groupBox, header: { ...groupBox.header, ...patch(groupBox.header) } } } : {}));
  both("groupbox_setheaderlayout", (vm, uid) => { const [width, height, x, y, align] = ints(vm, 5); header(uid, () => ({ width, height, x, y, align })); });
  both("groupbox_getheaderlayout", (vm, uid) => { const of = groupBoxOf(uid)?.header; for (const v of [of?.width, of?.height, of?.x, of?.y, of?.align]) vm.pushInt(v ?? 0); });
  const groupBoxOf = (uid: number) => { const of = content(uid); return of.kind === "layer" ? of.groupBox : undefined; };
  const text = (uid: number, patch: Partial<Of<"text">>) => {
    change(uid, ["text"], () => patch);
    change(uid, WIDGETS, (now) => ({ label: { ...now.label, ...patch } }));
    header(uid, (now) => ({ label: { ...now.label, ...patch } }));
  };
  const picture = (uid: number, patch: Partial<Of<"graphic">>) => {
    change(uid, ["graphic"], () => patch);
    change(uid, WIDGETS, (now) => ({ sprite: { ...now.sprite, ...patch } }));
  };
  const pictureOf = (uid: number) => { const of = content(uid); return of.kind === "graphic" ? of : "sprite" in of ? of.sprite : undefined; };
  const textOf = (uid: number) => { const of = content(uid); return of.kind === "text" ? of : "label" in of ? of.label : groupBoxOf(uid)?.header.label; };
  both("settext", (vm, uid) => text(uid, { text: vm.popString() }));
  both("settextfont", (vm, uid) => text(uid, { fontId: vm.popInt() }));
  both("settextshadow", (vm, uid) => text(uid, { shadow: vm.popInt() === 1 }));
  both("settextalign", (vm, uid) => { const [horizontalAlign, verticalAlign, lineHeight] = ints(vm, 3); text(uid, { horizontalAlign, verticalAlign, lineHeight }); });
  both("setmaxlines", (vm, uid) => text(uid, { lineLimit: vm.popInt() }));
  both("text_setcolour", (vm, uid) => { const [colour] = ints(vm, 2); text(uid, { colour }); });
  getter("gettext", (uid) => textOf(uid)?.text ?? "");
  getter("getfontmetrics", (uid) => textOf(uid)?.fontId ?? -1);
  both("setgraphic", (vm, uid) => { const id = vm.popInt(); picture(uid, { spriteId: id < 0 ? null : id, item: undefined }); });
  /** Bits of a picture: 1 repeats it over its box, 2 says that it has see-through pixels. */
  const flag = (bit: number): Parameters<typeof both>[1] => (vm, uid) => { const on = vm.popInt() === 1, flags = (pictureOf(uid)?.flags ?? 0) & ~bit; picture(uid, { flags: on ? flags | bit : flags }); };
  both("settiling", flag(1));
  both("setalpha", flag(2));
  both("sethflip", (vm, uid) => picture(uid, { flipHorizontal: vm.popInt() === 1 }));
  both("setvflip", (vm, uid) => picture(uid, { flipVertical: vm.popInt() === 1 }));
  both("set2dangle", (vm, uid) => picture(uid, { rotation: vm.popInt() }));
  both("setoutline", (vm, uid) => picture(uid, { outline: vm.popInt() }));
  both("setgraphicshadow", (vm, uid) => picture(uid, { shadow: vm.popInt() }));
  getter("getgraphic", (uid) => pictureOf(uid)?.spriteId ?? -1);
  getter("get2dangle", (uid) => pictureOf(uid)?.rotation ?? 0);
  both("setcolour", (vm, uid) => { const colour = vm.popInt(); change(uid, ["text", "graphic", "rectangle", "line", ...WIDGETS], () => ({ colour })); });
  both("settrans", (vm, uid) => { const transparency = vm.popInt(); change(uid, ["text", "graphic", "rectangle", ...WIDGETS], () => ({ transparency })); });
  getter("getcolour", (uid) => { const of = content(uid); return "colour" in of ? of.colour : 0; });
  getter("gettrans", (uid) => c.transparency(uid));
  both("setfill", (vm, uid) => { const fillFlags = Number(vm.popInt() === 1); change(uid, ["rectangle"], () => ({ fillFlags })); });
  both("setlinewid", (vm, uid) => { const width = vm.popInt(); change(uid, ["line"], () => ({ width })); });
  both("setlinedirection", (vm, uid) => { const reversed = vm.popInt() === 1; change(uid, ["line"], () => ({ reversed })); });

  both("getgraphicdimensions", (vm, uid) => { const id = pictureOf(uid)?.spriteId ?? -1, { width, height } = configs.spriteSize(id); push(vm, width); push(vm, height); });
  for (const name of ["viewport_geteffectivesize", "unknown_command_11"]) set(name, (vm) => { push(vm, state.canvas.width); push(vm, state.canvas.height); });

  // --- text inputs
  both("input_setemptytext", (vm, uid) => { const [emptyColour] = ints(vm, 2), emptyText = vm.popString(); change(uid, ["input"], () => ({ emptyText, emptyColour })); });
  getter("input_getmaxlength", (uid) => { const of = content(uid); return of.kind === "input" ? of.maxLength : 0; });
  both("focus", (_vm, uid) => hud.input.focus(uid));
  set("if_unfocus", () => hud.input.focus(null));
  set("if_getfocused", (vm) => push(vm, hud.input.focused ?? -1));

  // --- drop-down lists
  const entries = (uid: number) => { const of = content(uid); return of.kind === "list" ? of.entries : []; };
  const addEntry = (uid: number, id: number, text: string) => {
    if (content(uid).kind !== "list" || entries(uid).some((entry) => entry.id === id)) return false;
    change(uid, ["list"], (now) => ({ entries: [...now.entries, { id, text, chosen: false }] }));
    return true;
  };
  both("list_addentry", (vm, uid) => { const [id] = ints(vm, 2); push(vm, addEntry(uid, id, vm.popString())); }); // the second is a picture before the text, see setentryicon
  both("list_setentries", (vm, uid) => { const texts = config.enumEntries(vm.popInt()); change(uid, ["list"], () => ({ entries: texts.map(([id, text]) => ({ id, text: String(text), chosen: false })) })); });
  both("list_clear", (_vm, uid) => change(uid, ["list"], () => ({ entries: [] })));
  both("list_clearselection", (_vm, uid) => change(uid, ["list"], (now) => ({ entries: now.entries.map((entry) => ({ ...entry, chosen: false })) })));
  both("list_setisselected", (vm, uid) => { const [id, chosen, tell] = ints(vm, 3); hud.lists.pick(uid, id, chosen === 1, tell === 1); });
  both("list_exists", (vm, uid) => { const id = vm.popInt(); push(vm, entries(uid).some((entry) => entry.id === id)); });
  both("list_setdropdownnumentries", (vm, uid) => { const rows = vm.popInt(); change(uid, ["list"], () => ({ rows })); });

  // --- groups of radio buttons
  both("radiogroup_addoption", (vm, uid) => { const id = vm.popInt(), text = vm.popString(); change(uid, ["radio"], ({ options }) => ({ options: options.some((o) => o.id === id) ? options : [...options, { id, text, chosen: false }] })); });
  both("radiogroup_setoptionselected", (vm, uid) => { const [id, chosen, tell] = ints(vm, 3); push(vm, pickOption(hud, uid, id, chosen === 1, tell === 1)); });

  // --- stylesheets and what they are for
  both("setstylesheet", (vm, uid) => {
    const id = vm.popInt(), definition = c.get(uid);
    c.edit(uid, { stylesheet: id, ...(id === STYLE_NONE ? {} : { content: styles.apply(id, definition.content) }) });
  });
  getter("getstylesheet", (uid) => c.get(uid).stylesheet);
  set("stylesheet_get_value", (vm) => { const [id, otherwise] = ints(vm, 2); vm.pushInt(styles.value(id, vm.popString()) ?? otherwise); });
  set("stylesheet_has_value", (vm) => push(vm, styles.value(vm.popInt(), vm.popString()) !== undefined));
  both("setenabled", (vm, uid) => { const enabled = vm.popInt() === 1; change(uid, WIDGETS, () => ({ enabled })); });
  getter("getenabled", (uid) => { const of = content(uid); return !("enabled" in of) || of.enabled; });
  both("setfeedbackmode", (vm, uid) => { const feedback = vm.popInt(); change(uid, ["button"], (now) => ({ feedback: feedback < 5 ? feedback : now.feedback })); });
  both("setmargins", (vm, uid) => { const [left, top, right, bottom] = ints(vm, 4); change(uid, ["button", "input", "list"], () => ({ margins: { left, top, right, bottom } })); });
  both("button_setcantoggle", (vm, uid) => { const canToggle = vm.popInt() === 1; change(uid, ["button"], () => ({ canToggle })); });
  both("button_settoggled", (vm, uid) => { const toggled = vm.popInt() === 1; change(uid, ["button"], (now) => ({ toggled: now.canToggle ? toggled : now.toggled })); });
  getter("button_gettoggled", (uid) => { const of = content(uid); return of.kind === "button" && of.toggled; });
  both("check_set", (vm, uid) => { const checked = vm.popInt() === 1; change(uid, ["check"], () => ({ checked })); });
  getter("check_get", (uid) => { const of = content(uid); return of.kind === "check" && of.checked; });

  // --- items and models
  for (const [end, number] of [["", "some"], ["_nonum", "none"], ["_alwaysnum", "always"], ["_highres", "some"]] as const) both(`setobject${end}`, (vm, uid) => { const [id, amount] = ints(vm, 2); hud.showItem(uid, id, amount, number); });
  both("setobject_long", (vm, uid) => hud.showItem(uid, vm.popInt(), Number(vm.popLong()), "some"));
  const itemIn = (uid: number) => { const of = content(uid); return of.kind === "model" ? (of.shows === "item" ? of : undefined) : pictureOf(uid)?.item; };
  getter("getinvobject", (uid) => itemIn(uid)?.id ?? -1);
  getter("getinvcount", (uid) => Math.min(0x7fffffff, itemIn(uid)?.amount ?? 0));
  const model = (uid: number, patch: (now: Of<"model">) => Partial<Of<"model">>) => change(uid, ["model"], patch);
  both("setmodel", (vm, uid) => { const id = vm.popInt(); model(uid, () => ({ shows: "model", id })); });
  both("setnpchead", (vm, uid) => { const id = vm.popInt(); model(uid, () => ({ shows: "npcHead", id })); });
  both("setnpcmodel", (vm, uid) => { const id = vm.popInt(); model(uid, () => ({ shows: "npc", id })); });
  both("setplayerhead_self", (_vm, uid) => model(uid, () => ({ shows: "playerHead", id: 0 })));
  both("setplayermodel_self", (_vm, uid) => model(uid, () => ({ shows: "player", id: 0 })));
  both("setmodelangle", (vm, uid) => { const [x, y, xAngle, yAngle, zAngle, zoom] = ints(vm, 6); model(uid, () => ({ offset: { x, y }, angle: { x: xAngle, y: yAngle, z: zAngle }, zoom })); });
  both("setmodelorigin", (vm, uid) => { const [x, y] = ints(vm, 2); model(uid, () => ({ origin: { x, y } })); });
  both("setmodelzoom", (vm, uid) => { const zoom = vm.popInt(); model(uid, () => ({ zoom })); });
  both("setmodelorthog", (vm, uid) => { const orthographic = vm.popInt() === 1; model(uid, () => ({ orthographic })); });
  both("setmodelanim", (vm, uid) => { const animation = vm.popInt(); model(uid, () => ({ animation })); });
  const replace = (list: [number, number][], slot: number, pair: [number, number]) => Object.assign([...list], { [slot]: pair }).filter(Boolean) as [number, number][];
  both("setrecol", (vm, uid) => { const [slot, a, b] = ints(vm, 3); model(uid, (now) => ({ recolours: replace(now.recolours, slot, [a, b]) })); });
  both("setretex", (vm, uid) => { const [slot, a, b] = ints(vm, 3); model(uid, (now) => ({ retextures: replace(now.retextures, slot, [a, b]) })); });
  const modelOf = (uid: number) => { const of = content(uid); return of.kind === "model" ? of : undefined; };
  getter("getmodelzoom", (uid) => modelOf(uid)?.zoom ?? 0);
  getter("getmodelxof", (uid) => modelOf(uid)?.offset.x ?? 0);
  getter("getmodelyof", (uid) => modelOf(uid)?.offset.y ?? 0);
  for (const axis of ["x", "y", "z"] as const) getter(`getmodelangle_${axis}`, (uid) => modelOf(uid)?.angle[axis] ?? 0);

  // --- parameters
  both("setparam_int", (vm, uid) => { const [param, value] = ints(vm, 2); c.param(uid, param, value); });
  set("cc_setparam", (vm) => { const [param, value] = ints(vm, 2); c.param(state.active, param, value); });
  both("setparam_string", (vm, uid) => c.param(uid, vm.popInt(), vm.popString()));
  both("param", (vm, uid) => push(vm, config.componentParam(uid, vm.popInt())));

  // --- menu options
  both("setop", (vm, uid) => {
    const option = vm.popString(), index = vm.popInt() - 1, menuOptions = [...c.get(uid).menuOptions];
    while (menuOptions.length <= index) menuOptions.push("");
    if (index >= 0) menuOptions[index] = option;
    c.edit(uid, { menuOptions });
  });
  both("getop", (vm, uid) => vm.pushString(c.get(uid).menuOptions[vm.popInt() - 1] ?? ""));
  both("clearops", (_vm, uid) => c.edit(uid, { menuOptions: [] }));
  both("setopbase", (vm, uid) => c.edit(uid, { actionName: vm.popString() }));
  getter("getopbase", (uid) => c.get(uid).actionName);
  // the two numbers after the name are not understood
  both("prioritiseop_setnamefilter", (vm, uid) => { ints(vm, 2); hud.pointer.first.set(uid, vm.popString()); });
  both("prioritiseop_reset", (_vm, uid) => hud.pointer.first.delete(uid));
  both("setpausetext", (vm, uid) => c.edit(uid, { pauseText: vm.popString() }));
  both("settargetverb", (vm, uid) => c.edit(uid, { targetVerb: vm.popString() }));
  getter("gettargetmask", (uid) => (hud.eventsOf(uid) >> 11) & 0x7f);
  both("setnoclickthrough", (vm, uid) => c.input(uid, Input.stopsMouse, [vm.popInt()]));
  both("resume_pausebutton", (_vm, uid) => hud.pointer.resume(uid));

  // --- dragging
  both("setdraggable", (vm, uid) => c.input(uid, Input.dragWithin, ints(vm, 2)));
  const drag = (uid: number, patch: object) => c.edit(uid, { drag: { ...c.get(uid).drag, ...patch } });
  both("setdragdeadzone", (vm, uid) => drag(uid, { deadZone: vm.popInt() }));
  both("setdragdeadtime", (vm, uid) => drag(uid, { deadTime: vm.popInt() }));
  both("setdragrenderbehaviour", (vm, uid) => drag(uid, { render: vm.popInt() }));
  both("dragpickup", (vm, uid) => { const [x, y] = ints(vm, 2); hud.pointer.pickUp(uid, x, y); });
  set("cancel_interface_drag", () => hud.pointer.letGo());

  // --- keyboard shortcuts: each key with what must be held, for an option
  const shortcuts = (uid: number, option: number, keys: { key: number; held: number }[]) => {
    const others = c.get(uid).shortcuts.filter((s) => s.option !== option);
    c.edit(uid, { shortcuts: [...others, ...keys.map((k) => ({ option, ...k, rate: -1 }))] });
  };
  /** Key and held keys, five times over; -1 ends the list. */
  const keyList = (given: number[]) => {
    const keys: { key: number; held: number }[] = [];
    for (let i = 0; i + 1 < given.length && given[i] !== NO_KEY; i += 2) keys.push({ key: given[i], held: Math.max(0, given[i + 1]) });
    return keys;
  };
  set("cc_setopkey", (vm) => { const [option, ...given] = ints(vm, 11); shortcuts(state.active, option, keyList(given)); });
  set("cc_setoptkey", (vm) => shortcuts(state.active, AIMING, keyList(ints(vm, 2))));
  set("if_setopkey", (vm) => { const [option, key, held, uid] = ints(vm, 4); shortcuts(uid, option, keyList([key, held])); });
  set("if_setoptkey", (vm) => { const [key, held, uid] = ints(vm, 3); shortcuts(uid, AIMING, keyList([key, held])); });
  const rate = (uid: number, option: number, cycles: number) => c.edit(uid, { shortcuts: c.get(uid).shortcuts.map((s) => (s.option === option ? { ...s, rate: cycles } : s)) });
  both("setopkeyrate", (vm, uid) => { const [option, , cycles] = ints(vm, 3); rate(uid, option, cycles); });
  const anyHeld = (uid: number, option: number) => c.edit(uid, { shortcuts: c.get(uid).shortcuts.map((s) => (s.option === option ? { ...s, held: ANY_HELD } : s)) });
  both("setopkeyignoreheld", (vm, uid) => anyHeld(uid, vm.popInt()));
  both("setoptkeyignoreheld", (_vm, uid) => anyHeld(uid, AIMING));
  both("setoptkeyrate", (vm, uid) => { const [, cycles] = ints(vm, 2); rate(uid, AIMING, cycles); });

  // --- hooks
  /** What is to run, and with what: its script, the arguments and what each is, and for some events the variables they are about. */
  const hook = (vm: Cs2Vm): Hook => {
    const kinds = vm.popString(), triggers = kinds.endsWith("Y") ? ints(vm, vm.popInt()) : [];
    const given = [...kinds.replace(/Y$/, "")].reverse().map((kind) => (kind === "s" ? vm.popString() : vm.popInt())).reverse();
    return { script: vm.popInt(), arguments: given, triggers };
  };
  for (const event of HOOKS) both(`seton${event}`, (vm, uid) => { const bound = hook(vm); if (c.exists(uid)) c.listen(uid, event, bound); });
  both("clearscripthooks", (_vm, uid) => c.clearListeners(uid));
  // waits for its turn like every hook [C]; the screen's layout counts on being done before the hooks it calls
  both("callonresize", (_vm, uid) => hud.fire(uid, "resize"));
  /** Choose an option of a component, or of a child it made, from a script. */
  set("if_triggerop", (vm) => { const [uid, child, option] = ints(vm, 3), chosen = child === -1 ? uid : c.child(uid, child); if (chosen !== undefined) hud.pointer.choose(chosen, option); });
  set("cc_triggerop", (vm) => hud.pointer.choose(state.active, vm.popInt()));

  // --- the mouse and keys
  from("get_mousex", 0, () => hud.pointer.mouse.x);
  from("get_mousey", 0, () => hud.pointer.mouse.y);
  from("get_mousebuttons", 0, () => hud.pointer.isDown);
  for (const key of ["shift", "ctrl", "alt"] as const) from(`keyheld_${key}`, 0, () => host.held()[key]);
}
