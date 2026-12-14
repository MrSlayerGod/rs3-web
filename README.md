# rs3-web

RuneScape 3 in the browser, build 952 of December 2026: our own client and our own server, both in TypeScript. The client draws the game's own models, ground, light and sound, and runs the game's own interface scripts. The server decides everything, in ticks of 600 ms. It never talks to the live game, only to its own server.

A non-commercial fan project for preservation. **Not affiliated with Jagex Ltd.** RuneScape and its content belong to Jagex. No game files are in this repository.

## How far it is

Early. The engine is the strong part; content is where it needs people.

| | |
|---|---|
| **Works** | Making a character, the new tutorial island, the arrival in Lumbridge. Walking through the whole surface world, with doors, ladders, lodestones and nearly 17,000 NPCs. Seeing each other, chat, trade. Combat with the first abilities and Revolution, prayers, loot, death and gravestones. The main loop of Mining, Smithing, Fishing, Woodcutting, Firemaking, Cooking, Crafting, Fletching, Herblore (making), Runecrafting, Farming, Thieving and Slayer. Bank and shops. A handful of [quests](docs/QUESTS.md) |
| **Partly** | Summoning (pouches, no familiars), Divination (no wisps), Archaeology (restoring, no digging), Construction (planks, no house), higher abilities and spells |
| **Not there** | Drinking potions, Agility, Hunter, Dungeoneering, Invention, bosses, minigames, the Grand Exchange, clans and friends, hundreds of quests |

Skill by skill, with what is proven and what is a guess: [docs/mechanics/STATUS.md](docs/mechanics/STATUS.md). The tutorial's talk is in short words of our own, and things have no examine texts here: those texts are the game's.

## Start

You need [Node.js](https://nodejs.org/) 24 or newer (tested with 26 on Windows 11) and a recent Chrome or Edge; other browsers have not been tried. Windows is what it is made and tested on; other systems may work.

The game's files are not in this repository. There are two ways to get them:

- **RuneScape is installed on this computer: best.** Its files are used, read only, and only what is missing or has changed since our build is downloaded. Here that was 319 small files (8.5 MB) and the first start took half a minute. It has to be an install that has loaded its files, which the game does while you play; sounds and music it never played come as you need them, at most 2,000 files until the next start (about 60 pieces of music). `npm run cache` gets all of them at once.
- **It is not:** `npm run cache` downloads the whole cache once, 25.9 GB, and keeps the 16.1 GB that this project can use. Have 17 GB free. That takes 35 minutes at 100 Mbit/s; on 14 December 2026 the archive gave us between 40 and 150 Mbit/s, so 23 to 80 minutes. It can't be resumed when the connection breaks: what came stays, but all of it has to come again.

```sh
npm install
npm run cache    # only without RuneScape on this computer
npm start        # then open http://localhost:8201/
```

The cache comes from the [OpenRS2 archive](https://archive.openrs2.org), which is run by volunteers. They asked for one whole download instead of thousands of small ones, so `npm start` does not fetch the cache file by file: if too much is missing it says so and stops. Got the file `flat-file.tar.gz` of cache 2798 in another way, e.g. with your browser? `npm run cache -- <path of the file>` takes it. Everything is checked and kept in `.local/cache`; please don't delete that folder without need. As you play it grows by some hundred MB. More about it: [docs/CACHE.md](docs/CACHE.md).

On the login screen type a name and a password of 8 to 20 characters and press Create Free Account. Click to walk or use something, right-click for all options. R switches between walking and running, Enter starts chat, arrow keys or a drag with the middle button turn the camera, the wheel zooms, Esc opens the menu with Logout. Ctrl+C in the window of the server saves everyone and stops it.

Characters are in `.local/players`, passwords (as hashes) in `.local/accounts`, and a copy of both for each of the last days in `.local/backups`. `RS3_PORT` picks another port than 8201.

### Two computers at home

`npm run home` opens the game to your home network. It prints the address for the other computer, and turns away whoever is not in that network. If it can't tell which address is the one at home, e.g. with a VPN on, set `RS3_HOME_ADDRESS`. A firewall has to let the other computer in, on that port.

## Not for a public server

Please don't put it on the internet yet: no forwarded port, no tunnel, no proxy in front of it.

- **Passwords cross the network unencrypted.** Use one that you use nowhere else.
- Whoever reaches the server can make an account. There are no bans, no moderation and no way to get a forgotten password back, other than deleting the account's file.
- Who comes by way of a program on the same computer, such as a proxy or tunnel, looks to the server like its owner, who may enter characters without a password.
- The server hands the game's files to every visitor. They are Jagex's, and not yours or ours to give out.

## Helping

Quests, skills, NPCs, windows, or just playing and telling what feels wrong: see [CONTRIBUTING.md](CONTRIBUTING.md). Most of this is written by AI agents working from evidence, and the guides are made for that. You can tell yours:

```
Read docs/TEAMWORK.md and docs/QUESTS.md, claim the first free quest and build it.
```

Work written by hand is just as welcome.

## Documents

[ROADMAP](docs/ROADMAP.md) · [ARCHITECTURE](docs/ARCHITECTURE.md) · [CONTENT](docs/CONTENT.md) (how content is written), with [QUEST-GUIDE](docs/QUEST-GUIDE.md), [NPC-GUIDE](docs/NPC-GUIDE.md), [QUESTS](docs/QUESTS.md) and [TEAMWORK](docs/TEAMWORK.md) · [UI-GUIDE](docs/UI-GUIDE.md) (windows of the game) · [mechanics](docs/mechanics/README.md) (formulas and their sources) · [CACHE](docs/CACHE.md) · [PROTOCOL](docs/PROTOCOL.md) · [formats](docs/formats) · [decisions](docs/adr/README.md) · [SOURCES](docs/SOURCES.md)

## Licence

Our own code is under the licence in [LICENSE](LICENSE).

Parts that come from others keep their own terms: `data/rs3/wiki/` is from the RuneScape Wiki, [CC BY-NC-SA 3.0](data/rs3/wiki/NOTICE.txt), so not for commercial use; NPC places from VirtueRS3 are [MIT](data/rs3/NOTICE-VirtueRS3.txt), and so are the names of script commands from [zwyz/rs3-cache](data/rs3/NOTICE-zwyz-rs3-cache.txt). What belongs to Jagex is nobody's here to license.

## Thanks

- [ValthyronRS3/952](https://github.com/ValthyronRS3/952), whose author shared the skills research and code
- [TSPS](https://github.com/RSPSApp/tsps), where this began as a fork; its browser client showed that it could be done
- [RSMV](https://github.com/skillbert/rsmv), from which much about the game's formats was learned
- [VirtueRS3](https://github.com/Sundays211/VirtueRS3), [OpenRS2](https://archive.openrs2.org), [RSProx](https://github.com/blurite/rsprox) and [zwyz/rs3-cache](https://github.com/zwyz/rs3-cache)
- the editors of the [RuneScape Wiki](https://runescape.wiki)

What was taken from whom: [docs/SOURCES.md](docs/SOURCES.md).
