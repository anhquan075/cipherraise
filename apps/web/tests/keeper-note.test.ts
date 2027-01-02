import assert from "node:assert/strict";
import { test } from "node:test";
import { DEPLOYMENTS } from "../src/lib/contracts.ts";
import { keeperNote } from "../src/lib/keeper-note.ts";

const raise = { launcherKind: "flap" as const, launcherVersion: DEPLOYMENTS.cipherraise.version, priced: false, saleDeadline: 1_000n };

test("after the sale the raise page says that our keeper takes each step", () => {
  for (const step of ["close", "finalize", "finalize-unwrap", "launch"] as const) {
    assert.equal(keeperNote(raise, step, 1_060), "Our keeper does this, usually within two minutes. You can also press the button.", step);
  }
  assert.ok(keeperNote({ ...raise, priced: true, launcherVersion: "price-v0.1.0" }, "close", 1_060), "a raise with hidden limits");
});

test("a keeper that is fifteen minutes late is not promised any more", () => {
  assert.equal(keeperNote(raise, "launch", 1_901), "Our keeper has not done this yet. Anyone can press the button.");
});

test("nothing is said while the sale is open, when no step is known, or for raises the keeper does not watch", () => {
  assert.equal(keeperNote(raise, "wait-deadline", 900), undefined);
  assert.equal(keeperNote(raise, undefined, 1_060), undefined);
  assert.equal(keeperNote({ ...raise, launcherKind: "openfour", launcherVersion: "openfour-v1.5.0" }, "close", 1_060), undefined);
  assert.equal(keeperNote({ ...raise, launcherVersion: "v3.2.0" }, "close", 1_060), undefined);
});
