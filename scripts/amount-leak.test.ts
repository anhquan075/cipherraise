import assert from "node:assert/strict";
import { test } from "node:test";
import { ambiguousAmounts, classifyDecrypt, scanForAmounts } from "./amount-leak.ts";

const pad = (n: bigint) => n.toString(16).padStart(64, "0");
const AMOUNT = 250_500_000n;
const selector = "a9059cbb";

test("finds a known amount in a transaction input, so the check can fail", () => {
  const input = `0x${selector}${pad(0xdeadbeefn)}${pad(AMOUNT)}`;
  const found = scanForAmounts([{ where: "tx 0xabc input", hex: input }], { alice: AMOUNT.toString() });
  assert.deepEqual(found, [{ where: "tx 0xabc input", label: "alice" }]);
});

test("finds an amount in a log data field and in a storage slot", () => {
  const found = scanForAmounts(
    [
      { where: "log 0", hex: `0x${pad(7n)}${pad(AMOUNT)}` },
      { where: "slot 5", hex: `0x${pad(AMOUNT)}` },
    ],
    { alice: AMOUNT.toString() },
  );
  assert.equal(found.length, 2);
});

test("a clean log of handles and public numbers passes", () => {
  const handle = "0x" + "ab".repeat(32);
  const found = scanForAmounts(
    [
      { where: "tx input", hex: `0x${selector}${handle.slice(2)}${pad(1_000_000_000n)}` },
      { where: "slot 1", hex: `0x${pad(0n)}` },
    ],
    { alice: AMOUNT.toString(), bob: "123456789012" },
  );
  assert.deepEqual(found, []);
});

test("a word that straddles two others is not a match", () => {
  const word = pad(AMOUNT);
  const shifted = `${"0".repeat(1)}${word}${"0".repeat(63)}`; // odd nibble offset
  assert.deepEqual(scanForAmounts([{ where: "x", hex: shifted }], { alice: AMOUNT.toString() }).length, 0);
});

test("refuses a tiny amount, which would match by coincidence", () => {
  assert.throws(() => scanForAmounts([{ where: "x", hex: "0x00" }], { alice: "100" }), /too small/);
});

test("an amount equal to a public value is flagged as ambiguous", () => {
  assert.deepEqual(ambiguousAmounts({ alice: "5000000000", bob: "6000000000" }, [5_000_000_000n]), ["alice"]);
});

test("only the access-control refusal counts as refused", () => {
  assert.equal(classifyDecrypt({ ok: false, error: new Error("User 0x1 is not entitled to decrypt handle") }), "refused");
  assert.equal(classifyDecrypt({ ok: false, error: new Error("429 Too Many Requests") }), "inconclusive");
  assert.equal(classifyDecrypt({ ok: false, error: "relayer timeout" }), "inconclusive");
  assert.equal(classifyDecrypt({ ok: true }), "decrypted");
  const wrapped = new Error("Public decryption failed", { cause: new Error("Handle 0xab is not allowed for public decryption") });
  assert.equal(classifyDecrypt({ ok: false, error: wrapped }), "refused");
  const outage = new Error("Public decryption failed", { cause: new Error("fetch failed") });
  assert.equal(classifyDecrypt({ ok: false, error: outage }), "inconclusive");
});
