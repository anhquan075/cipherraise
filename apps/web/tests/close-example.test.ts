import assert from "node:assert/strict";
import { test } from "node:test";
import { CLOSE_CASES, closeExample } from "../src/lib/close-example.ts";

test("too little money and too few wallets look the same to everyone else", () => {
  assert.deepEqual(closeExample("money"), closeExample("crowd"));
  assert.equal(closeExample("money").opened, 0);
});

test("a met raise opens its real total, and the pool takes the cap at most", () => {
  assert.deepEqual([closeExample("met").opened, closeExample("met").pool, closeExample("met").back], [2_400, 2_400, 0]);
  assert.deepEqual([closeExample("over").opened, closeExample("over").pool, closeExample("over").back], [4_000, 3_000, 1_000]);
  assert.equal(CLOSE_CASES.length, 4);
});
