/** Varbit 39917 (variable 7825, bits 0-6) and 49044 (9775, bits 0-6): how far the player is in the tutorial; 100 is done. */
const TUTORIAL_DONE = 100;
/**
 * What the interface needs to know about a player who is past the tutorial. Without these it hides the buttons
 * around the minimap and keeps waiting to lay out its windows.
 */
export const NEW_PLAYER: Record<number, number> = {
  7825: TUTORIAL_DONE,
  9775: TUTORIAL_DONE,
  1264: 1 << 21, // varbit 60098: left the tutorial
  3812: 1, // use the game's standard window layout
  // what the All Chat window shows, one switch for each kind of message: everything (varbits 18797 to 18804, 20828, 24578, 56269)
  1772: 0xff,
  1774: 1 << 26,
  4739: 1 << 15,
  11968: 1 << 19,
};
/**
 * The settings the live game gives a new account, as they are after the tutorial. 3711, 4334 and 12431 have a bit for
 * each kind of window that is kept from the player; the tutorial takes those away one by one.
 */
export const NEW_ACCOUNT_SETTINGS: Record<number, number> = {
  3680: 10618893, 3705: 1 << 20, 3706: 1 << 10, 3708: 17, 3709: 256, 3711: 64, 3812: 2, 3814: 11, 4334: 16777222, 4516: -2139094530, 5839: 9280, 12431: 0, 12577: 1, 13750: 65536, // windows; the spell book opens at the combat spells
  1772: 753919, 1773: 524296, 1774: 67121160, 4739: 4227073, 11968: 134742017, // chat filters
  739: 132672, 751: 656960, 763: 790560, 775: 2228240, 787: 524944, // what is on the action bars
  94: 33619999, 115: 320, 459: 4, 627: -1073740553, 5863: 32768, 5967: 8389440, 7988: 77284, 8176: 32, 9451: 8457, // options
  307: 1 << 14, 4878: 30_000, 4879: 100_000, // shops: with the names of things, and from how many coins on they ask before a sale and a purchase
  423: 477, // all quest points there are
  682: 25165824, 5860: 637665280, 7614: -2009037821, 7710: 338151, 8755: 17039360, 8756: 65, 11210: 340068352, 11211: 168099, // combat
  3274: 1 << 16, 8040: (1 << 16) | 100, // prayer and summoning points: the level, and the points in tenths
  11718: 1073743891, 11719: 157680993, 11721: 4, 11728: 9569, 11729: 4, // accessibility
};
