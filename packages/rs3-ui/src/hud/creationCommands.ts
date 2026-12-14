import { KIT_PART_FEMALE, KIT_PART_MALE, type LookSlot, type PlayerLook } from "../../../rs3-formats/src/playerLook.ts";
import type { Handler } from "../scriptEngine.ts";

/** What the commands about the website's answers give (-3 while it is awaited). */
const NOTHING_ASKED = -1;
/** Parts of a look by the numbers `basecolour` uses. */
const COLOURS = ["hair", "body", "legs", "feet", "skin"] as const;

/**
 * The commands of the character creation screen (interface 1420) that dress the player right after a click, before the
 * server answers with the look it made of it. `player.look` is what the interface shows as the player.
 */
export function creationCommands(player: { look: PlayerLook | null }): Map<string, Handler> {
  const change = (how: (look: PlayerLook) => PlayerLook) => { if (player.look) player.look = how(player.look); };
  const wear = (slot: number, worn: LookSlot) => change((look) => ({ ...look, slots: look.slots.map((s, i) => (i === slot ? worn : s)) }));
  return new Map<string, Handler>([
    ["gender", (vm) => vm.pushInt(Number(player.look?.female ?? false))],
    ["setgender", (vm) => { const female = vm.popInt() === 1; change((look) => ({ ...look, female })); }],
    ["baseidkit", (vm) => {
      const kit = vm.popInt(), part = vm.popInt(), slot = Math.max(KIT_PART_MALE.indexOf(part), KIT_PART_FEMALE.indexOf(part));
      wear(slot, kit < 0 ? null : { kit });
    }],
    ["basecolour", (vm) => {
      const colour = vm.popInt(), of = COLOURS[vm.popInt()]; // there are more, for second colours this client does not draw
      if (of) change((look) => ({ ...look, colours: { ...look.colours, [of]: colour } }));
    }],
    ["setobj", (vm) => { const item = vm.popInt(), slot = vm.popInt(); wear(slot, item < 0 ? null : { item }); }],
    // in the lobby the live client asks the website about a name; here the server does that, so no answer is awaited
    ["create_name_availablerequest", (vm) => { vm.popString(); }],
    ...["create_connect_reply", "create_reply", "create_email_validate_reply"].map((name): [string, Handler] => [name, (vm) => vm.pushInt(NOTHING_ASKED)]),
  ]);
}
