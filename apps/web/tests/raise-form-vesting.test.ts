import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_CREATOR_BPS,
  MAX_VESTING_SECONDS,
  MIN_VESTING_SECONDS,
  validateRaiseForm,
} from "../src/lib/raise-form-validation.ts";

/** A form the validator accepts, to which each case adds only the vesting fields. */
const VALID: Record<string, string> = {
  name: "Cipher",
  symbol: "CPH",
  meta: "ipfs://x",
  salt: "0x" + "ab".repeat(32),
  minRaise: "2000",
  hardCap: "3000",
  walletCap: "1500",
  saleDuration: "300",
  quoteAdapter: "0x1111111111111111111111111111111111111111",
  vaultFactory: "",
  auditor: "",
  creatorBps: "0",
  vestingDuration: "0",
};

test("no creator share and no duration is valid", () => {
  assert.deepEqual(validateRaiseForm(VALID), {});
});

test("empty vesting fields count as none", () => {
  assert.deepEqual(validateRaiseForm({ ...VALID, creatorBps: "", vestingDuration: "" }), {});
});

test("a share within the cap and a duration within range is valid", () => {
  assert.deepEqual(validateRaiseForm({ ...VALID, creatorBps: "1000", vestingDuration: String(90 * 86_400) }), {});
  assert.deepEqual(
    validateRaiseForm({ ...VALID, creatorBps: String(MAX_CREATOR_BPS), vestingDuration: String(MIN_VESTING_SECONDS) }),
    {},
  );
  assert.deepEqual(
    validateRaiseForm({ ...VALID, creatorBps: "1", vestingDuration: String(MAX_VESTING_SECONDS) }),
    {},
  );
});

test("a share above 20% is refused", () => {
  const errors = validateRaiseForm({ ...VALID, creatorBps: "2001", vestingDuration: String(MIN_VESTING_SECONDS) });
  assert.match(errors.creatorBps ?? "", /2000|20%/);
});

test("a share that is not a whole number of basis points is refused", () => {
  assert.ok(validateRaiseForm({ ...VALID, creatorBps: "10.5", vestingDuration: String(MIN_VESTING_SECONDS) }).creatorBps);
  assert.ok(validateRaiseForm({ ...VALID, creatorBps: "-1", vestingDuration: "0" }).creatorBps);
});

test("a share with no duration is refused, on the duration field", () => {
  const errors = validateRaiseForm({ ...VALID, creatorBps: "1000", vestingDuration: "0" });
  assert.ok(errors.vestingDuration);
  assert.equal(errors.creatorBps, undefined);
});

test("a duration below the minimum or above the maximum is refused", () => {
  assert.ok(validateRaiseForm({ ...VALID, creatorBps: "1000", vestingDuration: String(MIN_VESTING_SECONDS - 1) }).vestingDuration);
  assert.ok(validateRaiseForm({ ...VALID, creatorBps: "1000", vestingDuration: String(MAX_VESTING_SECONDS + 1) }).vestingDuration);
});

test("a duration with no share is refused", () => {
  const errors = validateRaiseForm({ ...VALID, creatorBps: "0", vestingDuration: String(MIN_VESTING_SECONDS) });
  assert.ok(errors.vestingDuration);
});
