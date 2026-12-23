import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { createGuard } from "../supabase/functions/keeper/guard.ts";

const secret = "ab".repeat(32);
const url = "https://keeper.example/functions/v1/keeper";
const NOW = 1_798_000_000;

/** What keeper.tick() sends: the time, and an HMAC of it under the stored secret. */
const signed = (at = NOW, key = secret, time = String(at)) => ({
  "x-keeper-time": time,
  "x-keeper-signature": createHmac("sha256", key).update(time).digest("hex"),
});

function guard(stored: string | undefined = secret) {
  const state = { reads: 0, now: NOW * 1000 };
  const check = createGuard({ loadSecret: async () => (state.reads++, stored), now: () => state.now });
  const status = (method: string, headers: Record<string, string> = {}) => check(new Request(url, { method, headers }));
  return { state, status };
}

test("only a call signed with the stored secret gets in", async () => {
  const { status } = guard();
  assert.equal(await status("POST", signed()), null);
  assert.equal(await status("GET", signed()), null);
  assert.equal(await status("GET"), 401, "the status is not public either");
  assert.equal(await status("POST", signed(NOW, "cd".repeat(32))), 401);
  assert.equal(await status("POST", { ...signed(), "x-keeper-time": String(NOW + 1) }), 401, "the time is part of the signature");
  assert.equal(await status("POST", { "x-keeper-time": String(NOW), "x-keeper-signature": secret }), 401, "the secret is not a signature");
});

test("a signature stops working after two minutes, and one from the future never works", async () => {
  const { status } = guard();
  assert.equal(await status("POST", signed(NOW - 120)), null);
  assert.equal(await status("POST", signed(NOW - 121)), 401);
  assert.equal(await status("POST", signed(NOW + 30)), null, "clocks may differ a little");
  assert.equal(await status("POST", signed(NOW + 31)), 401);
  assert.equal(await status("POST", signed(NOW, secret, "NaN")), 401);
});

test("a browser is refused even with a valid signature", async () => {
  const { status, state } = guard();
  for (const header of ["origin", "sec-fetch-site"]) {
    assert.equal(await status("POST", { ...signed(), [header]: "https://evil.example" }), 403);
  }
  assert.equal(await status("OPTIONS", { origin: "https://evil.example" }), 403);
  assert.equal(await status("DELETE", signed()), 405);
  assert.equal(state.reads, 0, "refused before the database is touched");
});

test("junk never reaches the database, and guesses share one read", async () => {
  const { status, state } = guard();
  await status("POST", { "x-keeper-time": String(NOW), "x-keeper-signature": "guess" });
  await status("POST", signed(NOW - 9_999, "cd".repeat(32)));
  assert.equal(state.reads, 0);
  for (let i = 0; i < 20; i++) assert.equal(await status("POST", signed(NOW, "cd".repeat(32))), 401);
  assert.equal(state.reads, 1);
  state.now += 300_001;
  assert.equal(await status("POST", signed(NOW + 300)), null);
  assert.equal(state.reads, 2, "a rotated secret is picked up within five minutes");
});

test("with no stored secret, nobody gets in", async () => {
  const { status } = guard("");
  assert.equal(await status("POST", signed()), 401);
  assert.equal(await status("POST", signed(NOW, "")), 401);
});
