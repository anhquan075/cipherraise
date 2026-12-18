import assert from "node:assert/strict";
import { test } from "node:test";
import { hasCall, tokenizeCall, type CallTokenKind } from "../src/lib/highlight-call.ts";
import { STAGES } from "../src/lib/design-comparison.ts";

/** The non-space tokens as `kind:text`, so a case reads like the line it came from. */
const shape = (source: string) =>
  tokenizeCall(source)
    .filter((t) => t.kind !== "space")
    .map((t) => `${t.kind}:${t.text}`);

test("a contract call names the contract, the function and each argument", () => {
  assert.deepEqual(shape("cUSD.confidentialTransferAndCall(launcher, euint64_handle, zkProof)"), [
    "contract:cUSD",
    "punct:.",
    "fn:confidentialTransferAndCall",
    "punct:(",
    "param:launcher",
    "punct:,",
    "param:euint64_handle",
    "punct:,",
    "param:zkProof",
    "punct:)",
  ]);
});

test("call options and a unit are read: value is a key, 1250 ether is a number", () => {
  assert.deepEqual(shape("contribute{value: 1250 ether}()"), [
    "fn:contribute",
    "punct:{",
    "param:value",
    "punct::",
    "number:1250",
    "number:ether",
    "punct:}",
    "punct:(",
    "punct:)",
  ]);
});

test("an arrow joins two calls, and an exponent number stays one token", () => {
  const kinds = shape("claim() -> IERC20.transfer(user, 312500000e18)");
  assert.ok(kinds.includes("op:->"));
  assert.ok(kinds.includes("contract:IERC20"));
  assert.ok(kinds.includes("fn:transfer"));
  assert.ok(kinds.includes("number:312500000e18"));
});

test("a literal inside brackets is a number, a word outside brackets is prose", () => {
  const kinds = shape("FHE.select(ok, next, prev) returns ebool(false) -> silent refund");
  assert.ok(kinds.includes("number:false"));
  assert.ok(kinds.includes("prose:returns"));
  assert.ok(kinds.includes("prose:silent"));
  assert.ok(kinds.includes("fn:ebool"));
});

test("a sentence with no call has no function token", () => {
  assert.equal(hasCall(tokenizeCall("Manual payout after plaintext auction clearing")), false);
  assert.equal(hasCall(tokenizeCall("Typically no post-launch encrypted tax vault integration")), false);
  assert.equal(hasCall(tokenizeCall("launch()")), true);
});

test("a slash and an ellipsis between calls do not break the line", () => {
  const kinds = shape("CrowdTaxVault.claimTo / claimToWithSig -> encrypted cQUOTE transfer");
  assert.ok(kinds.includes("contract:CrowdTaxVault"));
  assert.ok(kinds.includes("fn:claimTo"));
  assert.ok(kinds.includes("fn:claimToWithSig"));
  assert.ok(shape("claimToWithSig(...)").includes("punct:..."));
});

test("joining the tokens gives back every line the page shows", () => {
  for (const stage of STAGES) {
    for (const reading of Object.values(stage.readings)) {
      const joined = tokenizeCall(reading.calldata)
        .map((t) => t.text)
        .join("");
      assert.equal(joined, reading.calldata);
    }
  }
});

test("every stage shows a call for the CipherRaise column", () => {
  for (const stage of STAGES) {
    assert.ok(hasCall(tokenizeCall(stage.readings.cipherRaise.calldata)), stage.key);
  }
});

test("the kinds are limited to the ones the stylesheet colours", () => {
  const known: CallTokenKind[] = ["contract", "fn", "param", "number", "op", "punct", "prose", "space"];
  for (const stage of STAGES) {
    for (const reading of Object.values(stage.readings)) {
      for (const token of tokenizeCall(reading.calldata)) assert.ok(known.includes(token.kind));
    }
  }
});
