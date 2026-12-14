import { ints, type Commanded, type CommandSet } from "./commandSet.ts";

/** The component a script makes for a film of pictures to show in, of a type that only scripts make. */
export const FILM_TYPE = 27;
/** What `unknown_command_58` calls the language we have. */
const ENGLISH = 0;

/** Films of pictures (docs/formats/films.md): script 17562 makes the place for one, 17564 of its button skips it. */
export function filmCommands({ set }: CommandSet, { hud, host }: Commanded) {
  set("unknown_command_58", (vm) => { const [language, font] = ints(vm, 2); if (language === ENGLISH) hud.subtitleFont = font; }); // what the live client's own code does with it [C]
  set("cutscene2d_stop", (vm) => { vm.popInt(); host.stopFilm?.(); }); // why it stops, always 1
}
