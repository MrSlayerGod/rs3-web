import { test } from "node:test";
import assert from "node:assert/strict";
import { NO_CHILD } from "../../rs3-protocol/src/index.ts";
import { component } from "../src/components.ts";
import { creation } from "../src/content/creation.ts";
import { session } from "../src/content/session.ts";
import { island, options } from "./island.ts";

test("both buttons behind Esc, and leaving the creation screen, end the connection as a log out", options, async () => {
  const { join } = await island((game) => { session(game); creation(game); }), ann = await join("ann");
  let times = 0;
  ann.player.session.loggedOut = () => { times++; };
  for (const button of ["1433:86", "1433:69", "1420:190"] as const) await ann.send({ type: "if_button", component: component(button), child: NO_CHILD, item: -1, option: 1 });
  assert.equal(times, 3);
});
