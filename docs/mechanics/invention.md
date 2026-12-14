# Invention

No code of its own.

## Implemented mechanics

- **The elite curve** to level 150, from config enum 10699, and the cap of 120 ([experience](experience.md)).
- A divine charge, which takes both Divination and Invention, is refused: its unlock isn't there.

## Mathematical test coverage

`packages/rs3-mechanics/test/`: every level of the elite table against the enum, the specification's vectors.

## Retail-verified behaviour

Nothing. No recording has this skill in it, so nothing here may be called retail-accurate yet.

## Missing content definitions

- Disassembly, components, blueprints, machines, devices, gizmos, perks, charge and experience of items. The 64 recipes of the inventor's workbench are in the cache and have ticks, but nothing can give their components.

## Remaining uncertainties

- The weights of components and perks. The wiki's numbers for perks come from players' experiments and would be DERIVED at best.
