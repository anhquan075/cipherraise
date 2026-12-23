import assert from "node:assert/strict";
import { test } from "node:test";
import { createGuard } from "../supabase/functions/keeper/guard.ts";

const secret = "ab".repeat(32);
const url = "https://keeper.example/functions/v1/keeper";

function guard(stored: string | undefined = secret) {
  const state = { reads: 0, now: 0 };
  const check = createGuard({ loadSecret: async () => (state.reads++, stored), now: () => state.now });
  const status = (method: string, headers: Record<string, string> = {}) => check(new Request(url, { method, headers }));
  return { state, status };
}

test("only the exact secret gets in", async () => {
  const { status } = guard();
  assert.equal(await status("POST", { "x-keeper-secret": secret }), null);
  assert.equal(await status("GET", { "x-keeper-secret": secret }), null);
  for (const wrong of ["", "ab", secret.slice(0, -1) + "c", secret + "ab", secret.toUpperCase()]) {
    assert.equal(await status("POST", { "x-keeper-secret": wrong }), 401);
  }
  assert.equal(await status("GET"), 401, "the status is not public either");
});

test("a browser is refused even with the secret", async () => {
  const { status, state } = guard();
  for (const header of ["origin", "sec-fetch-site"]) {
    assert.equal(await status("POST", { "x-keeper-secret": secret, [header]: "https://evil.example" }), 403);
  }
  assert.equal(await status("OPTIONS", { origin: "https://evil.example" }), 403);
  assert.equal(await status("DELETE", { "x-keeper-secret": secret }), 405);
  assert.equal(state.reads, 0, "refused before the database is touched");
});

test("junk never reaches the database, and guesses share one read", async () => {
  const { status, state } = guard();
  await status("POST", { "x-keeper-secret": "guess" });
  assert.equal(state.reads, 0);
  for (let i = 0; i < 20; i++) assert.equal(await status("POST", { "x-keeper-secret": "cd".repeat(32) }), 401);
  assert.equal(state.reads, 1);
  state.now = 300_001;
  await status("POST", { "x-keeper-secret": secret });
  assert.equal(state.reads, 2, "a changed secret is picked up within five minutes");
});

test("with no stored secret, nobody gets in", async () => {
  const { status } = guard("");
  assert.equal(await status("POST", { "x-keeper-secret": secret }), 401);
});
