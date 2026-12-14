import type { CommandContext, Handler } from "../scriptEngine.ts";
import { absentCommands } from "./absentCommands.ts";
import { CommandSet } from "./commandSet.ts";
import { componentCommands } from "./componentCommands.ts";
import { Configs } from "./configs.ts";
import { filmCommands } from "./filmCommands.ts";
import { gameCommands } from "./gameCommands.ts";
import type { Hud, HudHost } from "./hud.ts";
import { loginCommands } from "./loginCommands.ts";
import { valueCommands } from "./valueCommands.ts";
import { targetCommands } from "./targetCommands.ts";
import { worldMapCommands } from "./worldMapCommands.ts";

/** The script commands of the in-game interface. */
export function hudCommands(context: CommandContext, host: HudHost, hud: Hud): Map<string, Handler> {
  const commands = new CommandSet(context.state), commanded = { ...context, vars: hud.vars, configs: new Configs(hud.cache), hud, host };
  for (const define of [absentCommands, valueCommands, componentCommands, gameCommands, targetCommands, worldMapCommands, filmCommands, loginCommands]) define(commands, commanded);
  return commands.handlers;
}
