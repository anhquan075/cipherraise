import assert from "node:assert/strict";
import { test } from "node:test";
import { ambiguousAmounts, classifyDecrypt, flattenAmounts, parseAmounts, scanForAmounts } from "./amount-leak.ts";

const pad = (n: bigint) => n.toString(16).padStart(64, "0");
const AMOUNT = 250_500_000n;
const selector = "a9059cbb";

test("the same wallet's contribution, share and dividend are three separate scan inputs", () => {
  const inputs = flattenAmounts({
    contributions: { a: "100000000" }, shares: { a: "987654321" }, dividends: { a: "12345678" },
  });
  assert.equal(Object.keys(inputs).length, 3);
  assert.deepEqual(scanForAmounts([{ where: "receipt", hex: pad(12345678n) }], inputs),
    [{ where: "receipt", label: "dividend:a" }]);
  assert.throws(() => parseAmounts(flattenAmounts({ dividends: { a: "1" } })), /too small/);
});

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

test("a word that straddles two others is found, at an odd nibble offset it is not", () => {
  const word = pad(AMOUNT);
  const straddling = `${pad(1n).slice(32)}${word}${pad(2n).slice(0, 32)}`; // half a word either side
  assert.equal(scanForAmounts([{ where: "x", hex: straddling }], { alice: AMOUNT.toString() }).length, 1);
  const oddOffset = `0${word}${"0".repeat(63)}`; // shifted by one hex digit: not a byte boundary
  assert.equal(scanForAmounts([{ where: "x", hex: oddOffset }], { alice: AMOUNT.toString() }).length, 0);
});

test("a first match at an odd offset does not hide a later one at an even offset", () => {
  const word = pad(AMOUNT);
  const hex = `0${word}${"0".repeat(63)}${word}`; // odd match first, real word after
  assert.equal(scanForAmounts([{ where: "x", hex }], { alice: AMOUNT.toString() }).length, 1);
});

test("upper case hex and a 0x prefix are handled, and a topic is searched like data", () => {
  const upper = `0X${pad(AMOUNT).toUpperCase()}`;
  assert.equal(scanForAmounts([{ where: "topic", hex: upper }], { alice: AMOUNT.toString() }).length, 1);
});

test("a uint64 packed in a storage slot next to other fields is found, in a plain blob it is not", () => {
  const u64 = AMOUNT.toString(16).padStart(16, "0");
  const slot = `${"0".repeat(32)}${u64}${"00000000deadbeef"}`; // [16 zero bytes][amount, 8 bytes][other field, 8 bytes]
  assert.equal(scanForAmounts([{ where: "slot 3", hex: slot, packed: true }], { alice: AMOUNT.toString() }).length, 1);
  assert.equal(scanForAmounts([{ where: "tx", hex: slot }], { alice: AMOUNT.toString() }).length, 0);
});

test("a uint128 packed in a storage slot is found", () => {
  const u128 = AMOUNT.toString(16).padStart(32, "0");
  const slot = `${"1234".padStart(32, "0")}${u128}`;
  assert.equal(scanForAmounts([{ where: "slot 4", hex: slot, packed: true }], { alice: AMOUNT.toString() }).length, 1);
});

test("a malformed amount is reported by its label and never by its value", () => {
  for (const bad of ["250.5", "1,250,000", "-5", "12e8", ""]) {
    assert.throws(
      () => parseAmounts({ alice: bad }),
      (err: Error) => /"alice"/.test(err.message) && (bad === "" || !err.message.includes(bad)),
    );
  }
  assert.throws(() => parseAmounts({ alice: 250.5 as unknown as string }), (err: Error) => !err.message.includes("250"));
});

test("refuses a tiny amount, which would match by coincidence", () => {
  assert.throws(() => scanForAmounts([{ where: "x", hex: "0x00" }], { alice: "100" }), /too small/);
});

test("an amount equal to a public value is flagged as ambiguous", () => {
  assert.deepEqual(ambiguousAmounts({ alice: "5000000000", bob: "6000000000" }, [5_000_000_000n]), ["alice"]);
});

test("only the access-control refusal counts as refused", () => {
  assert.equal(classifyDecrypt({ ok: false, error: new Error("User 0x1 is not entitled to decrypt handle") }), "refused");
  // The relayer's answer to a wallet nobody shared with, seen live on 26 Dec 2026.
  assert.equal(classifyDecrypt({ ok: false, error: new Error("Delegated user decryption: Relayer API error [not_allowed_on_host_acl]: Not allowed on host ACL") }), "refused");
  // The SDK's own check on the reader's computer. It is not Zama's answer, so it proves nothing.
  assert.equal(classifyDecrypt({ ok: false, error: new Error("Delegate 0x1 is not delegated by 0x2 to user decrypt handle 0x3 on contract 0x4!") }), "inconclusive");
  assert.equal(classifyDecrypt({ ok: false, error: new Error("429 Too Many Requests") }), "inconclusive");
  assert.equal(classifyDecrypt({ ok: false, error: "relayer timeout" }), "inconclusive");
  assert.equal(classifyDecrypt({ ok: true }), "decrypted");
  const wrapped = new Error("Public decryption failed", { cause: new Error("Handle 0xab is not allowed for public decryption") });
  assert.equal(classifyDecrypt({ ok: false, error: wrapped }), "refused");
  const aggregate = Object.assign(new Error("all failed"), { errors: [new Error("User 0x1 is not entitled to decrypt")] });
  assert.equal(classifyDecrypt({ ok: false, error: aggregate }), "refused");
  const outage = new Error("Public decryption failed", { cause: new Error("fetch failed") });
  assert.equal(classifyDecrypt({ ok: false, error: outage }), "inconclusive");
});

test("a sealed raise total is scanned like any other private amount", () => {
  assert.deepEqual(flattenAmounts({ contributions: { a: "1" }, totals: { raise: "3" } }), { "contribution:a": "1", "total:raise": "3" });
});
