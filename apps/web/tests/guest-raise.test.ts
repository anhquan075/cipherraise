import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { guestContractOf, guestContracts, guestGuide, guestTerms, readGuestContract, startGas, startOption } from "../src/lib/guest-raise.ts";

const FEE = 5_000_000_000_000_000n;
const reads = { paidForWallet: 0n, perWallet: 2n, paidToday: 0n, dailyLimit: 10n, funds: 10n * FEE, fee: FEE, walletBalance: 2_000_000_000_000_000n };

test("the contract pays Flap's fee while a visitor and the day are under their limits", () => {
  assert.deepEqual(startOption(reads, true), { kind: "free" });
  assert.deepEqual(startOption({ ...reads, paidForWallet: 1n, paidToday: 9n, funds: FEE }, true), { kind: "free" });
});

test("a refused visitor learns which limit it was", () => {
  assert.deepEqual(startOption({ ...reads, paidForWallet: 2n }, true), { kind: "closed", why: "wallet" });
  assert.deepEqual(startOption({ ...reads, paidToday: 10n }, true), { kind: "closed", why: "daily" });
  assert.deepEqual(startOption({ ...reads, funds: FEE - 1n }, true), { kind: "closed", why: "empty" });
});

test("a visitor who can pay the fee and the gas may go on", () => {
  assert.deepEqual(startOption({ ...reads, paidToday: 10n, walletBalance: 2n * FEE + startGas(true) }, true), { kind: "pay", why: "daily" });
  // Enough for the fee alone is not enough to send the transaction.
  assert.deepEqual(startOption({ ...reads, paidToday: 10n, walletBalance: FEE }, true), { kind: "closed", why: "daily" });
});

for (const [priced, file] of [[false, "GuestRaise"], [true, "GuestPriceRaise"]] as const) {
  test(`the site and ${file} agree on the terms`, () => {
    const source = readFileSync(new URL(`../../../contracts/src/testnet/${file}.sol`, import.meta.url), "utf8");
    const constant = (name: string) => BigInt(Number(new RegExp(`${name} = ([\\d_e]+);`).exec(source)![1]!.replaceAll("_", "")));
    const terms = guestTerms(priced);
    assert.equal(BigInt(terms.saleSeconds), constant("SALE_SECONDS"));
    assert.equal(terms.minRaise, constant("MIN_RAISE"));
    assert.equal(terms.hardCap, constant("HARD_CAP"));
    assert.equal(terms.walletCap, constant("WALLET_CAP"));
  });
}

test("only raises made by the recorded contracts are guest raises", () => {
  const [guestRaise] = guestContracts;
  assert.equal(guestContractOf(guestRaise.address)?.address, guestRaise.address);
  assert.equal(guestContractOf(guestRaise.address.toUpperCase().replace("0X", "0x") as `0x${string}`)?.address, guestRaise.address);
  assert.equal(guestContractOf(guestRaise.fillers[0]), undefined);
});

test("the guide names the one thing to do now", () => {
  const at = { state: 0, secondsLeft: 200, contributed: false, claimed: false };
  assert.equal(guestGuide(at).step, "send");
  assert.equal(guestGuide({ ...at, contributed: true }).step, "wait");
  // The clock ran out, whoever is in: the keeper takes over.
  for (const state of [0, 1, 5, 3]) assert.equal(guestGuide({ ...at, state, secondsLeft: 0, contributed: true }).step, "launch");
  assert.equal(guestGuide({ ...at, state: 4, secondsLeft: 0, contributed: true }).step, "claim");
  assert.equal(guestGuide({ ...at, state: 4, secondsLeft: 0, contributed: true, claimed: true }).step, "done");
});

test("a visitor who missed the sale can start another, and one who sent too little gets it back", () => {
  const failed = { state: 2, secondsLeft: 0, contributed: false, claimed: false };
  assert.equal(guestGuide(failed).step, "missed");
  assert.match(guestGuide(failed).text, /start another/i);
  assert.equal(guestGuide({ ...failed, contributed: true }).step, "refund");
  // The sale is over but the raise has not closed yet.
  assert.equal(guestGuide({ ...failed, state: 0 }).step, "missed");
  // A stranger who opens a launched guest raise has nothing to claim.
  assert.equal(guestGuide({ ...failed, state: 4 }).step, "over");
});

test("a raise that is late to settle stops promising one to two minutes", () => {
  const at = { state: 1, secondsLeft: 0, contributed: true, claimed: false };
  assert.match(guestGuide({ ...at, secondsLate: 299 }).text, /one to two minutes/);
  // Closing, checking the crowd and funding the launch each wait for Zama to open a value.
  for (const state of [1, 5, 3]) {
    const late = guestGuide({ ...at, state, secondsLate: 300 });
    assert.equal(late.step, "slow");
    assert.match(late.text, /Zama/);
    assert.match(late.text, /keeps trying/);
    assert.doesNotMatch(late.text, /one to two minutes/);
  }
  // Closing the sale needs nothing from Zama, so a sale that is late to close is not blamed on it.
  const unclosed = guestGuide({ ...at, state: 0, secondsLate: 300 });
  assert.equal(unclosed.step, "slow");
  assert.doesNotMatch(unclosed.text, /Zama/);
  // Once it settles, the delay no longer matters.
  assert.equal(guestGuide({ ...at, state: 4, secondsLate: 9_000 }).step, "claim");
  assert.equal(guestGuide({ ...at, state: 2, secondsLate: 9_000 }).step, "refund");
  assert.equal(guestGuide({ ...at, contributed: false, secondsLate: 9_000 }).step, "missed");
});
