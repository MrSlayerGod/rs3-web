// What the page makes of the packets about other players and NPCs.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { CacheClient } from "../../rs3-formats/src/client.ts";
import type { Rs3ThreeWorldRenderer } from "../../rs3-render/src/world/Rs3ThreeWorldRenderer.ts";
import { Entities } from "../src/entities/entities.ts";

const ME = 1, BERT = 2, OTHER = 3, SAME = "Bert";
function around() {
  const entities = new Entities({ actors: { info: () => undefined } } as unknown as Rs3ThreeWorldRenderer, {} as CacheClient, { varp: () => 0, varbit: () => 0 });
  entities.receive({ type: "welcome", protocol: 0, index: ME, tickMs: 600 });
  entities.receive({ type: "place", x: 10, y: 10, plane: 0 });
  entities.receive({ type: "players_near", removed: [], added: [BERT, OTHER].map((index) => ({ index, x: 12, y: 10, plane: 0, angle: 0 })) });
  for (const index of [BERT, OTHER]) entities.receive({ type: "look", index, name: SAME, combatLevel: 3, female: false, kits: [], colours: [], worn: [] });
  return entities;
}

test("words go above the head of who said them, though another has the same name", () => {
  const entities = around();
  entities.receive({ type: "chat", index: OTHER, name: SAME, text: "1 < 2" });
  assert.deepEqual([BERT, OTHER].map((index) => entities.find({ npc: false, index })!.overhead.words?.text), [undefined, "1 <lt> 2"]);
});

test("who is put somewhere else stays the same one, with what plays on them", () => {
  const entities = around(), bert = entities.find({ npc: false, index: BERT })!;
  entities.receive({ type: "npcs", removed: [], added: [{ index: 5, id: 1, x: 10, y: 12, plane: 0, angle: 0 }], moved: [] });
  const npc = entities.find({ npc: true, index: 5 });
  bert.movement.add([1, 1]);
  entities.receive({ type: "players_near", removed: [], added: [{ index: BERT, x: 20, y: 21, plane: 0, angle: 8192 }] });
  entities.receive({ type: "npcs", removed: [], added: [{ index: 5, id: 1, x: 11, y: 12, plane: 0, angle: 0 }], moved: [] });
  assert.equal(entities.find({ npc: false, index: BERT }), bert);
  assert.deepEqual([bert.movement.x, bert.movement.y, bert.movement.facing, bert.movement.moving, (bert as { name?: string }).name], [20, 21, 1024, false, SAME]);
  assert.equal(entities.find({ npc: true, index: 5 }), npc);
  entities.receive({ type: "players_near", removed: [BERT], added: [{ index: BERT, x: 1, y: 1, plane: 0, angle: 0 }] });
  assert.notEqual(entities.find({ npc: false, index: BERT }), bert, "another player with the index of one who left");
});
