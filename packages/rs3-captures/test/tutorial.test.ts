import { test } from "node:test";
import assert from "node:assert/strict";
import { readCapture } from "../src/packets.ts";
import { parseTranscript } from "../src/transcript.ts";
import { readTutorial } from "../src/tutorial.ts";

// Hand-written transcripts in RSProx's layout (no real capture data); every text is made up.
const HEADER = "version: 952.1\nlocal player index: 7\n-------------------\n";
const ME = "player=(index=7, name=Tester, coord=(3800, 4250, 0))";
const progress = (value: number) => `    [varp_small] varp=tut6 (7825), value=${value}`;
const OPEN = "    [if_opensub] com=tv2:dialogue (1477:796), id=";
const CLOSE = "    [if_closesub] com=tv2:dialogue (1477:796), id=page (1184)";
const npcPage = (text: string) => `    [if_settext] com=left:title (1184:4), text="Guide"
    [if_settext] com=left:text (1184:10), text="${text}"
    [if_setnpchead] com=left:head (1184:8), id=guide (25273)
    [if_setanim] com=left:head (1184:8), id=happy (900)
${OPEN}left (1184), type=overlay`;
const itemBoxes = (two: boolean) => `    [if_sethide] com=box:double (1189:10), hide=${!two}`;
const item = (component: number, name: string) => `    [if_setobject_v2] com=box:item (1189:${component}), id=${name}, zoomorcount=400`;

const GUIDE = "    [npc_info_v2]\n        [add] npc=(index=34, id=guide (25273), coord=(3798, 4259, 0)), spawnangle=south";
/** One tick per argument; the guide is there from the first. */
const read = (...ticks: string[]) => readTutorial(HEADER + ticks.map((lines, i) => `[${i}]\n    [player_info]\n        [idle] ${ME}\n${i === 0 ? `${GUIDE}\n` : ""}${lines}\n`).join(""));

test("tutorial: steps and their objectives; where NPCs stand", () => {
  const { steps, npcs } = read("    [varp_small] varp=objective (7124), value=10", `${progress(4)}\n    [varp_small] varp=objective (7124), value=11`, progress(4), progress(8));
  assert.deepEqual(steps, [
    { step: 0, tick: 0, objectives: [{ id: 10, tick: 0 }] },
    { step: 4, tick: 1, objectives: [{ id: 11, tick: 1 }] },
    { step: 8, tick: 3, objectives: [] },
  ]);
  assert.deepEqual(npcs, [{ id: 25273, name: "guide", x: 3798, y: 4259, plane: 0, walk: 0, face: "south", box: { min: [3798, 4259], max: [3798, 4259] }, firstTick: 0 }]);
});

test("tutorial: pages of every kind, grouped into conversations with stable keys", () => {
  const { conversations } = read(
    npcPage("Hello, Tester."),
    `${progress(4)}\n    [if_settext] com=right:text (1191:10), text="Hi."\n${OPEN}right (1191), type=overlay`,
    `    [if_settext] com=box:text (1189:3), text="A net."\n${itemBoxes(false)}\n${item(7, "net (303)")}\n${OPEN}box (1189), type=overlay`,
    `${itemBoxes(true)}\n${item(12, "flour (1)")}\n${item(14, "water (2)")}\n${OPEN}box (1189), type=overlay`,
    `    [if_settext] com=mes:text (1186:3), text="Note."\n${OPEN}mes (1186), type=overlay`,
    CLOSE,
    "", "",
    npcPage("Again."),
  );
  assert.deepEqual(conversations.map((c) => [c.key, c.npc, c.pages.map((p) => p.kind)]), [
    ["guide@0", 25273, ["npc", "player", "object", "object", "message"]],
    ["guide@4", 25273, ["npc"]],
  ]);
  const [hello, hi, net, both, note] = conversations[0].pages;
  assert.deepEqual(hello, { key: "guide@0#1", step: 0, tick: 0, kind: "npc", npc: 25273, title: "Guide", text: "Hello, {name}.", animation: { id: 900, name: "happy" } });
  assert.deepEqual([hi.key, hi.step, hi.text, net.text, note.text], ["guide@0#2", 4, "Hi.", "A net.", "Note."]);
  assert.deepEqual(net.items, [{ id: 303, name: "net", zoom: 400 }]);
  assert.deepEqual(both.items?.map((i) => i.id), [1, 2]);
});

test("tutorial: a second conversation in the same step gets a number", () => {
  const { conversations } = read(npcPage("One."), CLOSE, "", "", npcPage("Two."));
  assert.deepEqual(conversations.map((c) => c.key), ["guide@0", "guide@0.2"]);
});

test("tutorial: choices and the picked option", () => {
  const options = ["Which?", "2", "This", "That", "", "", ""].map((value, i) => `            - type=${i === 1 ? "int" : "string"}, value=${i === 1 ? value : `"${value}"`}`).join("\n");
  const { conversations } = read(
    `${OPEN}choice (1188), type=overlay\n    [runclientscript] id=options (5589), types=sisssss\n        [params]\n${options}`,
    "    [resume_pausebutton] com=choice:option_2 (1188:13), sub=-1",
  );
  const [page] = conversations[0].pages;
  assert.deepEqual([page.kind, page.text, page.options, page.picked], ["choices", "Which?", ["This", "That"], 1]);
});

test("tutorial: panels, ground items and locs with when they came and went", () => {
  const tutorial = read(
    "    [varp_small] varp=parent (8745), value=50\n    [varp_small] varp=page (8746), value=51\n    [if_sethide] com=uitutorial:ok_button (955:17), hide=false\n    [obj_add_v3] id=logs (9), count=2, coord=(3806, 4250, 0)",
    "    [loc_add_change] id=fire (12), coord=(3806, 4250, 0), shape=centrepiece_straight (10), rotation=1\n    [obj_del_v2] id=logs (9), coord=(3806, 4250, 0)",
    "    [varp_small] varp=parent (8745), value=-1\n    [varp_small] varp=page (8746), value=-1",
  );
  assert.deepEqual(tutorial.panels, [{ step: 0, tick: 0, until: 2, parent: 50, page: 51, okButton: true }]);
  assert.deepEqual(tutorial.groundItems, [{ x: 3806, y: 4250, plane: 0, id: 9, name: "logs", amount: 2, step: 0, tick: 0, until: 1 }]);
  assert.deepEqual(tutorial.locs, [{ change: "add", id: 12, name: "fire", x: 3806, y: 4250, plane: 0, shape: "centrepiece_straight", rotation: 1, step: 0, tick: 1 }]);
});

test("tutorial: no name of the player stays, not even one that was only tried", () => {
  const tutorial = read('    [resume_p_stringdialog] string="Tester Two"\n    [message_game] type=general, message="Tester Two is taken, Tester."');
  assert.equal(tutorial.messages[0].text, "{name} is taken, {name}.");
  assert.equal(JSON.stringify(tutorial).includes("Tester"), false);
});

test("transcript: a removal does not move an NPC (it holds an instance's own coordinates)", () => {
  const npc = (x: number) => `npc=(index=9, id=rat (3), coord=(${x}, 4250, 0))`;
  const { npcs } = parseTranscript(`${HEADER}[0]\n    [player_info]\n        [idle] ${ME}\n    [npc_info_v2]\n        [add] ${npc(3805)}, spawnangle=south\n[1]\n    [npc_info_v2]\n        [del] ${npc(12477)}\n`);
  assert.deepEqual([npcs[0].min.x, npcs[0].max.x], [3805, 3805]);
});

test("packets: the player's appearance, where the transcript has it, becomes a look", () => {
  const { ticks } = readCapture(`${HEADER}[0]
    [player_info]
        [idle] ${ME}
            [appearance]
                [details] name="Tester", combatlevel=3, gender=1
                [identkit]
                    - slot=4, id=torso (18)
                [colours]
                    - slot=0, primary=5
                [equipment]
                    - slot=3, id=dagger (1205)
[1]
    [player_info]
        [idle] ${ME}
            [appearance]
`);
  const looks = ticks.flatMap((t) => t.server);
  assert.equal(looks.length, 1);
  const look = looks[0];
  assert.ok(look.type === "look");
  assert.deepEqual([look.index, look.combatLevel, look.female, look.kits[4], look.kits[5], look.colours, look.worn[3]], [7, 3, true, 18, -1, [5, 0, 0, 0, 0], 1205]);
});
