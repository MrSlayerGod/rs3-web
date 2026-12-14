# Contributing

Pick something, claim it with a pull request, build it, show that it works. The rules for working side by side, and briefs to copy for an AI agent, are in [docs/TEAMWORK.md](docs/TEAMWORK.md).

1. **Choose.** Free quests: [docs/QUESTS.md](docs/QUESTS.md). Skills: [docs/mechanics/STATUS.md](docs/mechanics/STATUS.md). Windows: [docs/UI-GUIDE.md](docs/UI-GUIDE.md). Or open an issue about what feels wrong when you play.
2. **Claim.** Open a draft pull request that puts your GitHub name and the date in the row of the quest, or says in its title what you take. Look at the open ones first: the oldest draft has it. One that is silent for two weeks is free again.
3. **Build** it in your own copy. `npm start` plays it, `npm test` and `npm run typecheck` have to pass. They need the game's files as the game does (README, Start); tests that need a part of the cache you don't have yet skip themselves and say so, and never download it.
4. **Say how you checked it** in the pull request: what you played, what a test covers, what you could not find out.

What we ask of every change:

- **Evidence.** Every number of the game names its source: the cache, a page of the wiki with its revision, or a recording. What nobody knows is marked UNRESOLVED, not made up.
- **Own words.** Dialogue is written anew, the player's questions and answers too. Don't copy the text of the game or of wiki transcripts.
- **No game files**, no code of the game's client, nothing from leaks, and no code of other projects whose licence doesn't allow it. Name what you took and from where in [docs/SOURCES.md](docs/SOURCES.md).
- **Nothing private.** No names of players, chat or files of recordings, no addresses or paths of your computer.
- **Licence.** What you send is yours to give, and goes under the licence of this project: MIT for code ([LICENSE](LICENSE)), and CC BY-NC-SA 3.0 for what comes from the RuneScape Wiki, in `data/rs3/wiki/`.
- An AI agent may have written it. You have read it, and you answer for it.
