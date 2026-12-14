import { test } from "node:test";
import assert from "node:assert/strict";
import { Arriving } from "../src/arriving.ts";

test("the server hears once that the place is there: when it is drawn, or at once from a page that nobody looks at", () => {
  const told: string[] = [], page = { hidden: false }, arriving = new Arriving(({ x, y, plane }) => told.push(`${x},${y},${plane}`), () => page.hidden), news = () => told.splice(0);
  arriving.drawn(); arriving.hidden();
  assert.deepEqual(news(), [], "nothing to tell");
  arriving.place({ x: 1, y: 2, plane: 0 });
  assert.deepEqual(news(), [], "not before it is drawn");
  arriving.drawn(); arriving.drawn();
  assert.deepEqual(news(), ["1,2,0"]);
  arriving.place({ x: 3, y: 4, plane: 1 }); arriving.place({ x: 5, y: 6, plane: 0 });
  page.hidden = true; arriving.hidden();
  assert.deepEqual(news(), ["5,6,0"], "the page went behind another while it loaded: the last place");
  arriving.place({ x: 7, y: 8, plane: 0 });
  assert.deepEqual(news(), ["7,8,0"], "or was there all the time");
});
