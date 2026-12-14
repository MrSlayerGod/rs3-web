// Choices of the character creation screen, from the local cache (skipped without it).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { PINNED_CACHE } from "../../../cache-service/src/pin.ts";
import { SyncMirror } from "../../rs3-collision/src/syncMirror.ts";
import { ConfigGroup, Index, locateFile } from "../src/archive.ts";
import { decodeIdkType } from "../src/idkType.ts";
import { designChoices, lookOfDesign, NEW_DESIGN, randomDesign, withColour, withGender, withKit, type DesignPart } from "../src/playerDesign.ts";
import { isLookShape, KIT_PART_FEMALE, KIT_PART_MALE, WearSlot } from "../src/playerLook.ts";

const root = path.resolve(import.meta.dirname, "../../../.local/cache");
const cache = fs.existsSync(path.join(root, String(PINNED_CACHE.id))) ? new SyncMirror(root) : null;
const options = { skip: cache ? false : "no local mirror" };
const file = (index: number, id: number) => { const at = locateFile(index, id); return cache!.groupFiles(at.major, at.group)?.get(at.file); };
const kitPart = (kit: number) => decodeIdkType(cache!.groupFiles(Index.Configs, ConfigGroup.IdentityKits)!.get(kit)!).bodyPart;
const SLOTS: Record<DesignPart, number> = { hair: WearSlot.Hair, beard: WearSlot.Beard, torso: WearSlot.Body, legs: WearSlot.Legs, feet: WearSlot.Feet };

test("every choice is a kit of its own body part", options, () => {
  const choices = designChoices(file);
  for (const female of [false, true]) for (const [part, slot] of Object.entries(SLOTS) as [DesignPart, number][]) {
    const kits = choices.kits(part, female);
    if (part === "beard" && female) { assert.deepEqual(kits, []); continue; }
    assert.ok(kits.length > 1, `${part} to choose from`);
    for (const kit of kits) assert.equal(kitPart(kit), (female ? KIT_PART_FEMALE : KIT_PART_MALE)[slot], `${part} ${kit}`);
  }
});

test("choices are in the order of the live game", options, () => {
  // pairs of a button and what the live game answered, from a recording
  const choices = designChoices(file);
  assert.equal(choices.kits("hair", false)[19], 97);
  assert.equal(withKit(NEW_DESIGN, "feet", choices.kits("feet", false)[1]).feet, 43);
  assert.equal(choices.colours("body")[1], 101);
  assert.equal(choices.colours("feet")[0], 9);
  assert.equal(choices.colours("hair")[5], 5);
});

test("changing the design", options, () => {
  const choices = designChoices(file), woman = withGender(NEW_DESIGN, true);
  for (const part of ["hair", "torso", "legs", "feet"] as const) assert.equal(kitPart(woman[part]), KIT_PART_FEMALE[SLOTS[part]]);
  assert.deepEqual(withGender(woman, false), NEW_DESIGN);
  assert.deepEqual(woman.colours, NEW_DESIGN.colours);
  assert.equal(lookOfDesign(woman).slots[WearSlot.Beard], null);
  assert.equal(withColour(woman, "skin", 3).colours.skin, 3);
  for (const last of [false, true]) {
    const random = randomDesign(woman, choices, (count) => (last ? count - 1 : 0));
    assert.ok(isLookShape(lookOfDesign(random)));
    assert.ok(choices.kits("legs", true).includes(random.legs));
  }
});
