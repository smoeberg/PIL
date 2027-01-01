import assert from "node:assert/strict";
import test from "node:test";
import {
  hashChildPictureSequence,
  parseChildPictureSequence,
  verifyChildPictureSequence,
  type ChildPictureId,
} from "./child-picture-login.js";

const sequence: ChildPictureId[] = ["tree", "car", "house", "cat", "flower", "star"];

test("picture sequences require 6 to 9 different known images", () => {
  assert.deepEqual(parseChildPictureSequence(sequence), sequence);
  assert.equal(parseChildPictureSequence(sequence.slice(0, 5)), null);
  assert.equal(parseChildPictureSequence([...sequence, "tree"]), null);
  assert.equal(parseChildPictureSequence([...sequence.slice(0, 5), "unknown"]), null);
  assert.equal(parseChildPictureSequence("tree,car,house,cat,flower,star"), null);
});

test("picture sequences are stored as a salted hash and verified in order", async () => {
  const stored = await hashChildPictureSequence(sequence);
  assert.notEqual(stored.passwordHash, sequence.join(","));
  assert.equal(stored.salt.length, 32);
  assert.equal(stored.passwordHash.length, 128);
  assert.equal(await verifyChildPictureSequence(sequence, stored.salt, stored.passwordHash), true);
  assert.equal(await verifyChildPictureSequence([...sequence].reverse(), stored.salt, stored.passwordHash), false);
});
