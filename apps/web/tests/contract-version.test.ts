import assert from "node:assert/strict";
import { test } from "node:test";
import { hasSealedClose, majorVersion } from "../src/lib/contract-version.ts";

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

test("from v3.3.0 and openfour-v1.5.0 a failed raise keeps its total sealed and the pool stops at the hard cap", () => {
  for (const v of ["v3.3.0", "v3.10.0", "v4.0.0", "openfour-v1.5.0", "openfour-v2.0.0"]) assert.equal(hasSealedClose(v), true, v);
  for (const v of ["v3.2.0", "v3.0.0", "v2.9.0", "openfour-v1.4.0", "openfour-v1.0.0", "", "nonsense"]) assert.equal(hasSealedClose(v), false, v);
});
