import { ints, push, type Commanded, type CommandSet } from "./commandSet.ts";

/** Numbers and texts a command takes, and what it answers. */
type Absent = [numbers: number, texts: number, ...answers: (number | string)[]];

/**
 * Parts of the live game that this client and server do not have. Their commands answer what the live client answers
 * when there is nothing: no friends, no clan, no grand exchange offers, no options of its graphics engine. A command
 * that is in none of these lists stops its script with an error (docs/formats/cs2.md).
 */
const ABSENT: Record<string, Absent> = {
  // friends, groups and clans
  friend_count: [0, 0, 0], friend_test: [0, 1, 0], friend_add: [0, 1], friend_del: [0, 1], friend_getslotfromname: [0, 1, -1], friend_platform: [1, 0, 0],
  ignore_count: [0, 0, 0], ignore_test: [0, 1, 0], ignore_add: [0, 1], ignore_add_temp: [0, 1], ignore_del: [0, 1],
  player_group_find: [0, 0, 0], player_group_member_count: [0, 0, 0],
  activeclanchannel_find_affined: [1, 0, 0], activeclanchannel_find_listened: [0, 0, 0], activeclansettings_find_affined: [1, 0, 0], activeclansettings_find_listened: [0, 0, 0],
  clan_getchatcount: [0, 0, 0], clan_getchatrank: [0, 0, 0], clan_getchatminkick: [0, 0, 0], clan_getchatdisplayname: [0, 0, ""], clanprofile_find: [0, 0, 0],
  cc_setlinkfriendchat: [1, 0], cc_setlinkactiveclanchannel: [1, 0],
  cc_resetlinkplayer: [0, 0], cc_setlinkfriend: [1, 0], cc_setlinkplayergroup: [1, 0],
  chat_sendprivate: [0, 2], chat_setmode: [1, 0], chat_setmode_affined_clan: [1, 0], chat_setfilter: [3, 0], chat_getfilter_public: [0, 0, 0], chat_getfilter_private: [0, 0, 0], chat_getfilter_trade: [0, 0, 0],
  chatphrase_getautoresponsecount: [1, 0, 0], map_quickchat: [0, 0, 0], userdetail_quickchat: [0, 0, 0],
  // accounts and worlds
  map_members: [0, 0, 1], playermember: [0, 0, 1], map_lang: [0, 0, 0], map_world: [0, 0, 1], staffmodlevel: [0, 0, 0], playermod: [0, 0, 0], playermodlevel: [0, 0, 0],
  userdetail_dob: [0, 0, 0], worldlist_fetch: [0, 0, 0], worldlist_specific: [1, 0, 0, "", 0, "", 0, 0, ""], reboottimer: [0, 0, 0],
  // the login screen: logging in by way of the launcher, Steam or a phone, and what comes with Jagex' accounts; nothing is wrong with the computer
  sso_available: [0, 0, 0], sso_displayname: [0, 0, ""], login_characters_status: [0, 0, 0], login_characters_count: [0, 0, 0], federated_login_status: [0, 0, 0], deeplink_count: [0, 0, 0],
  login_hoptime: [0, 0, 0], login_continue: [0, 0], login_disallowresult: [0, 0, 0], login_disallowtrigger: [0, 0, 0], login_ban_duration: [0, 0, 0], login_accountappeal: [0, 1],
  autosetup_getlevel: [0, 0, 3], os_driver_outdated: [0, 0, 0], os_64bit: [0, 0, 1], marketing_initanalytics: [0, 0], marketing_initattribution: [0, 0], notifications_init: [0, 0], video_advert_force_remove: [0, 0],
  setup_messagebox: [11, 0], console_enablesnow: [0, 0], sethardcodedopcursors: [2, 0], map_preload: [1, 0], quit: [0, 0], unknown_command_14: [1, 0], unknown_command_20: [0, 0, 0], unknown_command_51: [0, 0, 1],
  // websites
  openurl: [1, 2], openurlraw: [1, 1], openurl_nologin: [1, 1],
  // the grand exchange
  stockmarket_isofferempty: [1, 0, 1],
  // plugins, and the panel with numbers about the player's activity (RuneMetrics)
  plugin_installed_count: [0, 0, 0], plugin_getunavailable: [1, 0, 1], telemetry_get_group_count: [0, 0, 0], telemetry_get_group_index: [1, 0, -1],
  // the lobby, and the kinds of client there are
  clienttype: [0, 0, 0], has_nxt: [0, 0, 1], has_html5: [0, 0, 0], worldlist_specific_thisworld: [0, 0, -1], lobby_leavelobby: [0, 0],
  // The world map's cache-backed symbol layer is not drawn yet.
  // graphics options, window and camera: ours work without them
  platformtype: [0, 0, 5], /* started by the Jagex Launcher: without it the login screen only says to get that */ map_loadingscreen_isopen: [0, 0, 0], applet_hasfocus: [0, 0, 1], fps_stats: [0, 0, 50, 50, 50],
  if_get_gamescreen: [0, 0, (1477 << 16) | 32], cam2_getcontrolmode: [0, 0, 0], viewport_setfov: [2, 0], viewport_setzoom: [2, 0], viewport_clampfov: [4, 0],
  window_getinsets: [0, 0, 0, 0, 0, 0], if_set_gamescreen_enabled: [1, 0], unknown_command_17: [0, 0], // the world always fills the window
  unknown_command_38: [1, 0], unknown_command_39: [0, 0, 0], // whether graphics options were chosen for the computer
  cam2_setlookatmode: [1, 0], cam2_setpositionmode: [1, 0], cam2_removealleffects: [0, 0], picking_setmaxdistance: [1, 0], unknown_command_7: [3, 0], unknown_command_53: [1, 0], unknown_command_65: [1, 0],
  // whether the mouse only hits the visible parts of a sprite: here it always hits its whole box
  cc_setclickmask: [1, 0],
  // swiping on a touch screen
  cc_setswipeflags: [1, 0], cc_setswipeunknown1: [1, 0], cc_setswipeunknown2: [1, 0], cc_setswipedeadtime: [1, 0], cc_setswipedeadzone: [1, 0],
  setdefaultcursors: [2, 0], get_currentcursor: [0, 0, -1], map_loadingscreen_settriggerpercent: [2, 0], interface_setpickingradius: [1, 0], runweight_visible: [0, 0, 0],
  unknown_command_16: [4, 0], unknown_command_26: [1, 0], unknown_command_27: [1, 0], unknown_command_36: [3, 0], unknown_command_40: [1, 0],
  unknown_command_19: [0, 0], // puts a phone's keyboard away
  // coloured outlines around things in the world, and shaders
  highlight_set_category_mode: [2, 0], highlight_set_category_scale: [2, 0], highlight_set_category_colour: [4, 0], highlight_reset_category_to_default: [1, 0], highlight_set_localplayer_silhouette_mode: [1, 0],
  unknown_command_50: [1, 0], shader_preload_throttle: [1, 0],
  // pictures before the entries of lists, lists with several chosen entries, and the scroll bars that some kinds of component have of their own: not drawn
  if_list_setselectionlimit: [2, 0], cc_list_setentryicon: [2, 0],
  cc_scrollbar_setup: [3, 0], if_scrollbar_setup: [4, 0], cc_scrollbar_setvisible: [1, 0], if_scrollbar_setvisible: [2, 0],
  // the mouse pointer keeps one shape, and the menu and scroll bars follow the mouse by themselves
  oc_icursor: [2, 0, -1], cc_settargetcursors: [2, 0], cc_settargetopcursor: [1, 0], cc_setopcursor: [2, 0], cc_setmouseovercursor: [1, 0], if_settargetcursors: [3, 0], if_settargetopcursor: [2, 0], if_setopcursor: [3, 0], if_setmouseovercursor: [2, 0],
  npc_find_active_minimenu_entry: [0, 0, 0], player_find_active_minimenu_entry: [0, 0, 0], is_targeted_entity: [0, 0, 0], minimenuopen: [2, 0, 0], formatminimenu: [12, 0], force_interface_drag: [0, 0],
};

/** Numbers the game's own statistics take, for each kind of event that scripts report; the kind itself comes last. */
const EVENT_NUMBERS: Record<number, number> = { 581: 8, 583: 12 };

export function absentCommands({ set }: CommandSet, _: Commanded) {
  for (const [name, [numbers, texts, ...answers]] of Object.entries(ABSENT)) set(name, (vm) => {
    ints(vm, numbers);
    for (let i = 0; i < texts; i++) vm.popString();
    for (const answer of answers) push(vm, answer);
  });
  set("gamelogevent", (vm) => {
    const kind = vm.popInt(), numbers = EVENT_NUMBERS[kind];
    if (numbers === undefined) throw new Error(`unknown kind of game log event ${kind}`);
    ints(vm, numbers);
  });
}
