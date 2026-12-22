import assert from "node:assert/strict";
import { test } from "node:test";
import { checkMinimumRaise, launchFloorWarning, requiredMinimumRaise } from "../src/lib/creation-floor.ts";

test("at the full multiplier the page asks for the measured base plus the 30% margin", () => {
  // $1,500 base at a 50% pool share, times 1.3, in the quote's 6-decimal units.
  assert.equal(requiredMinimumRaise(10_000), 1_950_000_000n);
});

test("a discounted factory lowers the requirement in proportion", () => {
  assert.equal(requiredMinimumRaise(5_000), 975_000_000n);
  assert.equal(requiredMinimumRaise(0), 0n);
});

test("a multiplier above one is treated as one, because the Portal documents it as a discount only", () => {
  assert.equal(requiredMinimumRaise(20_000), requiredMinimumRaise(10_000));
});

test("a minimum raise below the requirement is refused with the figure and where it came from", () => {
  const result = checkMinimumRaise(1_600_000_000n, 10_000);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.match(result.message, /1,950/);
    assert.match(result.message, /app/i);
    assert.match(result.message, /can change/);
  }
});

test("a minimum raise at or above the requirement passes", () => {
  assert.equal(checkMinimumRaise(1_950_000_000n, 10_000).ok, true);
  assert.equal(checkMinimumRaise(2_000_000_000n, 10_000).ok, true);
});

test("a raise on the page is flagged only when its minimum is under the floor Flap was measured at", () => {
  const raise = { launcherKind: "flap", isNativeQuote: false, minRaise: 1_499_999_999n } as const;
  assert.match(launchFloorWarning(raise)!, /too small for Flap/);
  assert.equal(launchFloorWarning({ ...raise, minRaise: 1_500_000_000n }), null);
  assert.equal(launchFloorWarning({ ...raise, launcherKind: "openfour" }), null, "OpenFour has its own terms");
  assert.equal(launchFloorWarning({ ...raise, isNativeQuote: true }), null, "the floor was measured in USD");
});
