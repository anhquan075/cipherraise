import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { verifyProof } from "@semaphore-protocol/proof";
import { DEPTH, listRoot, newMember, proveMembership, raiseScope, toSemaphoreProof } from "./private-whitelist.ts";

const fixture = JSON.parse(readFileSync(new URL("../contracts/test/fixtures/whitelist.json", import.meta.url), "utf8"));

// snarkjs keeps worker threads open, and the test run would wait for them.
after(() => (globalThis as { curve_bn128?: { terminate(): Promise<void> } }).curve_bn128?.terminate());

test("a new member gets a secret and a public code that does not contain it", () => {
  const a = newMember();
  const b = newMember();
  assert.notEqual(a.code, b.code);
  assert.match(a.code, /^\d+$/);
  assert.ok(!JSON.stringify({ code: a.code }).includes(a.secret));
});

test("the same secret always gives the same code", () => {
  const a = newMember();
  assert.equal(newMember(a.secret).code, a.code);
});

test("the fingerprint does not depend on the order the codes were collected in", () => {
  const codes = [newMember().code, newMember().code, newMember().code];
  assert.equal(listRoot(codes), listRoot([...codes].reverse()));
});

test("a list with a repeated code, a broken code or fewer than two members is refused", () => {
  const { code } = newMember();
  assert.throws(() => listRoot([code, code]), /twice/);
  assert.throws(() => listRoot([code, "hello"]), /not a member code/);
  assert.throws(() => listRoot([code, "0"]), /not a member code/);
  assert.throws(() => listRoot([code]), /at least two/);
});

test("a proof is tied to the chain, the whitelist contract and the raise", () => {
  const base = { chainId: 97, whitelist: fixture.whitelist, raise: fixture.raise };
  const scopes = new Set([
    raiseScope(base),
    raiseScope({ ...base, chainId: 56 }),
    raiseScope({ ...base, whitelist: fixture.raise }),
    raiseScope({ ...base, raise: fixture.whitelist }),
  ]);
  assert.equal(scopes.size, 4);
});

test("somebody who is not on the list gets a clear error before any proof is made", async () => {
  const codes = [newMember().code, newMember().code];
  await assert.rejects(
    proveMembership({ secret: newMember().secret, codes, wallet: fixture.raise, chainId: 97, whitelist: fixture.whitelist, raise: fixture.raise }),
    /not on this list/,
  );
});

test("the recorded proofs the contract tests use are valid for the recorded list", async () => {
  assert.equal(fixture.depth, DEPTH);
  for (const name of ["alice", "bob", "carol"]) {
    const p = fixture.proofs[name];
    assert.ok(await verifyProof(toSemaphoreProof({ ...p, root: fixture.root }, p.wallet, fixture)), name);
  }
});

test("the same member has the same nullifier from every wallet, and another one in another raise", () => {
  const { alice, aliceSecondWallet, aliceOtherRaise, bob } = fixture.proofs;
  assert.equal(alice.nullifier, aliceSecondWallet.nullifier);
  assert.notEqual(alice.nullifier, aliceOtherRaise.nullifier);
  assert.notEqual(alice.nullifier, bob.nullifier);
});

test("the recorded file holds no member secret and no list", () => {
  assert.ok(!/secret|codes/i.test(JSON.stringify(Object.keys(fixture))));
});
