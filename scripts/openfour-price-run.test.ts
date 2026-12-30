import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildOpenFourPricePlan,
  buildRaiseConfigTuple,
  formatOpenFourPriceSummary,
  parseOpenFourPriceArgs,
} from "./openfour-price-run.ts";

test("buildOpenFourPricePlan clears at level 3 with 3 winners, 2 losers, and sealed modules preset", () => {
  const plan = buildOpenFourPricePlan();
  assert.equal(plan.presetId, 20261222n);
  assert.equal(plan.wallets.length, 5);
  assert.equal(plan.expectedClearingLevel, 3);
  assert.equal(plan.winners.length, 3);
  assert.equal(plan.losers.length, 2);
  assert.equal(plan.expectedPool, 5_000n);
  assert.equal(plan.expectedDemand, 5_550n);
  assert.equal(plan.expectedExcess, 550n);
  assert.equal(plan.usesSealedModules, true);
});

test("parseOpenFourPriceArgs defaults to dry-run and Run 30 output directory", () => {
  const args = parseOpenFourPriceArgs([]);
  assert.equal(args.send, false);
  assert.equal(args.dir, "evidence/testnet-run-30-openfour-price");
  assert.throws(() => parseOpenFourPriceArgs(["--sale-seconds", "10"]));
});

test("buildRaiseConfigTuple encodes OpenFourRaiseConfig cleanly with sealed module paramsHash", () => {
  const plan = buildOpenFourPricePlan();
  const args = parseOpenFourPriceArgs([]);
  const encoded = buildRaiseConfigTuple(
    plan,
    args,
    "0x1111111111111111111111111111111111111111",
    "0x2222222222222222222222222222222222222222",
    "0xA52a7538ebF486E85f707A063a2Be67aA5a623be",
  );
  assert.ok(encoded.startsWith("0x") && encoded.length > 200);
});

test("formatOpenFourPriceSummary clearly states DRY RUN and sealed preset", () => {
  const plan = buildOpenFourPricePlan();
  const args = parseOpenFourPriceArgs([]);
  const text = formatOpenFourPriceSummary(
    plan,
    args,
    "0x4C4ED54F3c9277d7284b115F42E02C4427B02999",
    "0xA52a7538ebF486E85f707A063a2Be67aA5a623be",
  );
  assert.match(text, /DRY RUN - 0 txs/);
  assert.match(text, /20261222/);
  assert.match(text, /winners: 3, losers: 2/);
});
