import assert from "node:assert/strict";
import { test } from "node:test";
import { majorVersion } from "../src/lib/contract-version.ts";

test("reads the major number from the contract's version text", () => {
  assert.equal(majorVersion("v3.0.0"), 3);
  assert.equal(majorVersion("v2.0.0"), 2);
  assert.equal(majorVersion(" v10.1.2 "), 10);
});

test("text that is not a version counts as the oldest", () => {
  assert.equal(majorVersion(""), 0);
  assert.equal(majorVersion("2.0.0"), 0);
  assert.equal(majorVersion("beta"), 0);
});
