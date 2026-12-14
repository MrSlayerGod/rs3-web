/** Our real server and the real interface in one process, without a browser, pictures or a map: a player past the tutorial stands in Lumbridge. */
import { allContent } from "../../packages/rs3-server/src/content/index.ts";
import { component, nameOf, type ComponentName } from "../../packages/rs3-server/src/components.ts";
import { gameData } from "../../packages/rs3-server/src/gameData.ts";
import { WalkMap } from "../../packages/rs3-collision/src/walkMap.ts";
import { World } from "../../packages/rs3-server/src/world.ts";
import { defaultLook } from "../../packages/rs3-formats/src/playerDesign.ts";
import type { GamePacket, ServerPacket } from "../../packages/rs3-protocol/src/index.ts";
import { ChatHistory } from "../../packages/rs3-ui/src/hud/chat.ts";
import { Hud, type Placed } from "../../packages/rs3-ui/src/hud/hud.ts";
import { Minimenu } from "../../packages/rs3-ui/src/hud/minimenu.ts";
import { ClientOptions } from "../../packages/rs3-ui/src/hud/options.ts";
import { cacheDir, opcodeEntries, opcodes, source } from "./cache.ts";

const LUMBRIDGE = { x: 3234, y: 3214, plane: 0 }, NAME = "guide";
/** Client cycles of 20 ms in a tick. */
const CYCLES = 30;

/** Packets that come every tick or with everything, which say nothing about a click. */
const CHATTER = new Set(["ready", "keep_varcs", "tick", "sync", "players", "npcs"]);

/** `hud` is the client's side, `player` the server's. The lists grow while it plays: script errors, what the client sent, what the server sent, and clicks for which the server has no handler. */
export async function startGame({ width = 1600, height = 900 } = {}) {
  const nowhere = { ready: () => true, loadAround() {}, regionAt: () => undefined, map: new WalkMap() };
  const content = allContent({ skipCreation: true }), world = new World(nowhere as never, { data: gameData(cacheDir, opcodeEntries), content, start: LUMBRIDGE });
  const errors: string[] = [], sent: GamePacket[] = [], received: ServerPacket[] = [], unheard: string[] = [], chat = new ChatHistory();
  let clock = 0;
  const session = {
    send(p: ServerPacket) { received.push(p); if (p.type === "message") chat.add(0, p.text, "", clock); else hud.receive(p); },
    replaced() {}, refuse() {}, loggedOut() {},
  };
  const hud: Hud = new Hud(source, opcodes, { width, height }, {
    clock: () => clock, held: () => ({ shift: false, ctrl: false, alt: false }), playerName: () => NAME, combatLevel: () => 3, tile: () => 0, usePlayer() {}, target: () => null,
    send(p) { sent.push(p); world.receive(session, p); }, chat, menu: new Minimenu(), options: new ClientOptions(), appearance: { look: defaultLook() },
  });
  hud.onError = (message) => { if (!errors.includes(message)) errors.push(message); };
  const buttons = (content as unknown as { buttons: Map<string, unknown> }).buttons, click = content.click.bind(content);
  content.click = (player, on) => { if (!buttons.has(on.component)) unheard.push(`${on.component}${on.child === null ? "" : `,${on.child}`} option ${on.option}`); click(player, on); };

  const ticks = async (count = 1) => {
    for (let i = 0; i < count; i++) {
      world.tick();
      for (let c = 0; c < CYCLES; c++) { clock++; hud.cycle(); await hud.settled(); }
    }
  };
  await hud.prepare();
  world.enter(NAME, session);
  await ticks(6);

  const placed = (among: Placed[] = hud.layout().placed): Placed[] => among.flatMap((n) => [n, ...placed(n.children)]);
  /** The number of a component written as "1477:752", or "1431:0,6" for child 6 that a script made in it. */
  const uidOf = (on: string) => {
    const [, group, id, child] = /^(\d+):(\d+)(?:,(\d+))?$/.exec(on)!.map(Number), uid = (group << 16) | id;
    return child >= 0 ? hud.components.child(uid, child) : uid;
  };
  /** The panels on the screen, each with the component it hangs in; and which windows of the game screen can be seen. */
  const open = () => new Map([...hud.mounts].map(([uid, { group }]) => [group, nameOf(uid)]));
  const visible = () => new Set([...open()].filter(([, place]) => hud.layout().shown.has(component(place as ComponentName))).map(([group]) => group));
  /** Does something as a player would and tells what came of it. */
  const act = async (what: () => void) => {
    const before = { open: open(), visible: visible(), sent: sent.length, received: received.length, errors: errors.length, unheard: unheard.length };
    what();
    await ticks(3);
    const now = open(), seen = visible();
    return {
      opened: [...now.keys()].filter((g) => !before.open.has(g)), closed: [...before.open.keys()].filter((g) => !now.has(g)),
      appeared: [...seen].filter((g) => !before.visible.has(g)), vanished: [...before.visible].filter((g) => !seen.has(g)),
      sent: sent.slice(before.sent).filter((p) => !CHATTER.has(p.type)), received: received.slice(before.received).filter((p) => !CHATTER.has(p.type)),
      errors: errors.slice(before.errors), unheard: unheard.slice(before.unheard),
    };
  };
  return {
    hud, world, player: world.online[0], errors, sent, received, unheard, ticks, act, placed, uidOf, open, visible,
    /** Picks an option of a component. Nothing comes back when it is not on the screen. */
    async click(on: string, option = 1) {
      const uid = uidOf(on);
      return uid !== undefined && hud.layout().shown.has(uid) ? act(() => hud.pointer.choose(uid, option)) : undefined;
    },
  };
}
