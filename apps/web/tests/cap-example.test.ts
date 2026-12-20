import assert from "node:assert/strict";
import { test } from "node:test";
import { capExample } from "../src/lib/cap-example.ts";

test("over-cap and credited transfers show identical public fields", () => {
  assert.deepEqual(capExample(300, false), capExample(350, false));
  assert.equal(capExample(300, false).privateView, null);
});

test("a transfer at the limit fits; going over returns everything, never a partial credit", () => {
  const full = capExample(300, true).privateView!;
  const returned = capExample(301, true).privateView!;
  assert.equal(full.after, 500);
  assert.equal(returned.after, returned.before);
  assert.equal(full.balance + full.after, returned.balance + returned.after);
  assert.equal(returned.balance, 800);
});
