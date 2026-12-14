# Slayer

`rs3-mechanics/src/slayer.ts`, `content/skills/slayer.ts`. Data: `wiki/slayer-tasks.json`, `wiki/slayer-creatures.json`.

## Implemented mechanics

- **Tasks of Jacquelyn** by weight, filtered by combat and Slayer level; the number is picked evenly between the wiki's two. Name, category, advice and levels come from the cache's structs.
- **Kills** count when the NPC has the task's category in the cache (param 50); experience by creature. Task, number left, streak and points are saved.
- **Points:** none for four tasks, then 1, 2 at each tenth and 7 at each fiftieth; the full numbers after Smoking Kills are in the formula.
- "Get task" at the master, "Activate" and "Kills-left" on an enchanted gem.

## Mathematical test coverage

`packages/rs3-mechanics/test/slayer.test.ts`: the points of two masters with and without the quest, the shares of a weighted pool. `packages/rs3-server/test/slayer.test.ts`: the pool at level 3 (weight 70) and at high levels, kills of another kind, finishing, saving. `recordedRepairs.test.ts`: no ghosts, and finishing them.

## Retail-verified behaviour

Nothing. No recording has this skill in it, so nothing here may be called retail-accurate yet.

## Missing content definitions

- Every other master; their pools are in the cache as structs, their weights are not.
- Skeletons, bats and zombies are given after The Blood Pact. The quest is there (`content/quests/bloodPact.ts`); the pools do not ask for it yet.
- Cancelling, preferring and blocking tasks, the shop, masks, the helmet, special creatures that need an item.

## Remaining uncertainties

- Jacquelyn stands where the map of her wiki page has her (3208,3265, north of Lumbridge castle); which way she looks is not known.
- The variables of the game's own task counter, so nothing on the screen shows the task.
- The experience goes to whoever gets the kill's loot here; in the game to the first who hits it.
- Creatures without a known number count for the task but give no Slayer experience.
- The words of the messages, apart from the cache's advice.
- Ghosts are no longer among her tasks (cache enum 6173; wiki "Module:Slayer assignments/Jacquelyn" revision 37319497); they stay in the file with the weight 0, so that who had them before can finish.
