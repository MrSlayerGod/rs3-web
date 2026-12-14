import type { Commanded, CommandSet } from "./commandSet.ts";

/** What came of logging in. Scripts know many more numbers, each a refusal with a text of the game's own. */
export const LoginReply = { Busy: -3, None: -2, Entered: 2 } as const;

/** The login screen (interface 744) asks for a login, and looks at `reply` time and again until it has one. */
export interface Login {
  reply: number;
  submit(name: string, password: string): void;
  cancel(): void;
}

/** Logging in. A hud without a login screen is of someone who did. */
export function loginCommands({ set, from }: CommandSet, { host: { login } }: Commanded) {
  const reply = () => login?.reply ?? LoginReply.Entered, reset = () => { if (login) login.reply = LoginReply.None; };
  from("lobby_enterlobbyreply", 0, reply);
  from("login_inprogress", 0, () => reply() === LoginReply.Busy);
  set("login_resetreply", reset);
  set("login_cancel", () => { reset(); login?.cancel(); });
  set("lobby_enterlobby", (vm) => {
    vm.popInt(); vm.popString(); // a code from an app, and whether this computer needs no more of them
    const password = vm.popString(), name = vm.popString();
    if (!login || login.reply === LoginReply.Busy) return; // the button has two layers, and both ask
    login.reply = LoginReply.Busy;
    login.submit(name, password);
  });
}
