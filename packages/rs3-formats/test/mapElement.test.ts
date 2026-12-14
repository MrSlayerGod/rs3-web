import assert from "node:assert/strict";
import { test } from "node:test";
import { onMinimap, onWorldMap, shownElement, type MapElement } from "../src/mapElement.ts";

const NONE = 0xffff, QUEST = 2492, OLD_ICONS = 22874;
const vars = (values: { varp?: number; varbit?: number } = {}) => ({ varp: (id: number) => (id === QUEST ? values.varp ?? 0 : 0), varbit: (id: number) => (id === OLD_ICONS ? values.varbit ?? 0 : 0) });
const element = (sprite: number, other: Record<number, unknown> = {}): MapElement => ({ sprite, legacyStyle: false, other });

test("a quest has an icon for each of its states: one before it, the one with the gold ring during it, none after it", () => {
  const during = (lower: number, upper: number) => ({ 250: { varbit: 0xffffff, varp: QUEST, lower, upper } });
  const icons = new Map([[1341, element(22471, during(0, 0))], [1342, element(22472, during(1, 1))]]);
  const shown = (varp: number) => [...icons.keys()].flatMap((id) => shownElement(id, (n) => icons.get(n), vars({ varp }), onWorldMap)?.sprite ?? []);
  assert.deepEqual([0, 1, 2].map(shown), [[22471], [22472], []]);
});

test("the style of icons picks the record, and that one says where it shows", () => {
  const base = { ...element(0), sprite: undefined, switch: { varbit: OLD_ICONS, varp: NONE, value: 1, defaultId: 2, legacyId: 3 } };
  const icons = new Map<number, MapElement>([[1, base], [2, element(20902, { 7: 3 })], [3, element(1772, { 7: 1 })]]), of = (id: number) => icons.get(id);
  assert.equal(shownElement(1, of, vars(), onMinimap)?.sprite, 20902);
  assert.equal(shownElement(1, of, vars({ varbit: 1 }), onWorldMap)?.sprite, 1772);
  assert.equal(shownElement(1, of, vars({ varbit: 1 }), onMinimap), undefined);
  assert.equal(shownElement(9, of, vars(), onWorldMap), undefined);
});
