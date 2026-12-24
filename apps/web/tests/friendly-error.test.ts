import assert from "node:assert/strict";
import test from "node:test";
import { describeError } from "../src/lib/friendly-error.ts";

test("a value Zama has not made ready yet reads as a delay, not as a failure of the raise", () => {
  // The relayer's own words, seen on 24 Dec 2026 while BSC testnet decryption was stuck for every project.
  const err = new Error("Public decryption: Relayer API error [readiness_check_timed_out]: Ciphertext not ready for decryption on the gateway chain\nstatus: 503");
  const text = describeError(err, "Post-deadline step failed");
  assert.equal(text, "Zama's testnet service has not opened this value yet. Nothing was lost. Try again in a few minutes.");
});

test("a network failure still reads as one", () => {
  assert.match(describeError(new Error("HTTP request failed."), "Close failed"), /Could not reach BSC Testnet/);
});
