import assert from "node:assert/strict";
import { test } from "node:test";
import { isHexBytes, launcherKindFromVersion, launcherMajor } from "../src/lib/launcher-kind.ts";

test("the Flap launcher and the OpenFour variant are told apart by the version text", () => {
  assert.equal(launcherKindFromVersion("v3.0.0"), "flap");
  assert.equal(launcherKindFromVersion("v1.0.0"), "flap");
  assert.equal(launcherKindFromVersion("openfour-v1.0.0"), "openfour");
  assert.equal(launcherKindFromVersion("  OpenFour-v2.1.0 "), "openfour");
  // Anything unrecognised is treated as the Flap launcher, which is the path that was already there.
  assert.equal(launcherKindFromVersion(""), "flap");
  assert.equal(launcherKindFromVersion("fouropenfour-v1"), "flap");
});

test("launcherMajor reads both version shapes and 0 for anything else", () => {
  assert.equal(launcherMajor("v3.0.0"), 3);
  assert.equal(launcherMajor("openfour-v1.0.0"), 1);
  assert.equal(launcherMajor("3.0.0"), 0);
  assert.equal(launcherMajor(""), 0);
});

test("a pasted createArgs or signature must be 0x plus whole bytes of hex", () => {
  assert.equal(isHexBytes("0xabcd"), true);
  assert.equal(isHexBytes("  0xABcd12  "), true);
  assert.equal(isHexBytes("0x"), false);
  assert.equal(isHexBytes("0xabc"), false); // half a byte
  assert.equal(isHexBytes("abcd"), false);
  assert.equal(isHexBytes("0xzz"), false);
  assert.equal(isHexBytes("0xab cd"), false);
});
