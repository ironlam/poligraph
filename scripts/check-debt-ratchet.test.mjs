import { test } from "node:test";
import assert from "node:assert/strict";
import { addedEntries } from "./check-debt-ratchet.mjs";

test("a shrinking list adds nothing", () => {
  assert.deepEqual(addedEntries(["a", "b", "c"], ["a", "c"]), []);
});

test("an unchanged list adds nothing", () => {
  assert.deepEqual(addedEntries(["a", "b"], ["b", "a"]), []);
});

test("a new entry is reported even when another one leaves", () => {
  assert.deepEqual(addedEntries(["a", "b"], ["a", "z"]), ["z"]);
});
