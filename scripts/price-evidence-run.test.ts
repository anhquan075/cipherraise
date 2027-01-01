import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildPriceRunPlan,
  checkWinnerLoserUniformity,
  computeClearingOutcome,
  formatPlanSummary,
  parsePriceRunArgs,
  poolUnitsAt,
} from "./price-evidence-run.ts";
import { calldataGas, type StepTx } from "./step-uniformity.ts";

const UNIT = 1_000_000n;

test("poolUnitsAt matches PriceLevels even-step formula across all 8 levels", () => {
  const min = 2_000n * UNIT;
  const max = 9_000n * UNIT;
  const expected = [2000n, 3000n, 4000n, 5000n, 6000n, 7000n, 8000n, 9000n].map((v) => v * UNIT);
  assert.deepEqual(
    Array.from({ length: 8 }, (_, k) => poolUnitsAt(min, max, k)),
    expected,
  );
});

test("buildPriceRunPlan('success') clears at level 3 with 3 winners, 2 losers, named auditor, and dividends", () => {
  const plan = buildPriceRunPlan("success", () => 5_000);
  assert.equal(plan.wallets.length, 5);
  assert.equal(plan.expectedClearingLevel, 3);
  assert.equal(plan.expectedPool, 5_000n * UNIT);
  assert.equal(plan.winners.length, 3);
  assert.equal(plan.losers.length, 2);
  assert.ok(plan.expectedExcess > 0n);
  assert.equal(plan.usesNamedAuditor, true);
  assert.equal(plan.runsDividends, true);
  assert.ok(plan.wallets.every((w) => w.amountUnits <= plan.walletCap));
  assert.equal(new Set(plan.wallets.map((w) => w.maxLevel)).size, 5);
});

test("buildPriceRunPlan('failed') opens two zeros (level 0, demand 0) with 4 wallets", () => {
  const plan = buildPriceRunPlan("failed", () => 9_999);
  assert.equal(plan.wallets.length, 4);
  assert.equal(plan.expectedClearingLevel, 0);
  assert.equal(plan.expectedDemand, 0n);
  assert.equal(plan.expectedPool, 0n);
  assert.equal(plan.winners.length, 0);
  assert.equal(plan.losers.length, 4);
  assert.equal(plan.runsDividends, false);
});

test("computeClearingOutcome rejects levels where demand fills but crowd is below minContributors", () => {
  const res = computeClearingOutcome(2_000n * UNIT, 9_000n * UNIT, 3, 2_500n * UNIT, [
    { label: "a", maxLevel: 7, amountUnits: 2_500n * UNIT },
    { label: "b", maxLevel: 7, amountUnits: 2_500n * UNIT },
    { label: "c", maxLevel: 0, amountUnits: 2_000n * UNIT },
  ]);
  // Level 0 has 3 wallets and 7000 >= 2000; levels 1..7 have only 2 wallets (< 3).
  assert.equal(res.clearingLevel, 0);
  assert.equal(res.demand, 7_000n * UNIT);
  assert.equal(res.winners.length, 3);
});

test("parsePriceRunArgs defaults to dry-run and maps Runs 27 and 28 directories", () => {
  const ok = parsePriceRunArgs(["--scenario", "success"]);
  assert.equal(ok.send, false);
  assert.equal(ok.keeper, false);
  assert.equal(ok.dir, "evidence/testnet-run-27-price-limit");

  const fail = parsePriceRunArgs(["--scenario", "failed", "--keeper", "--sale-seconds", "600"]);
  assert.equal(fail.send, false);
  assert.equal(fail.keeper, true);
  assert.equal(fail.saleSeconds, 600);
  assert.equal(fail.dir, "evidence/testnet-run-28-price-limit-failed");
  assert.throws(() => parsePriceRunArgs(["--scenario", "invalid"]));
  assert.throws(() => parsePriceRunArgs([]));
});

test("checkWinnerLoserUniformity flags matching vs divergent winner and loser claimTo receipts", () => {
  const mk = (label: string, isWinner: boolean, over: Partial<StepTx> = {}) => {
    const input = "0x11223344" + "00".repeat(32);
    return {
      label,
      isWinner,
      stepTx: {
        step: "claimTo",
        gasUsed: 1_062_368n + calldataGas(input),
        input,
        shape: "share:t:3:66,quote:t:3:66,launcher:c:3:2",
        opensBlock: false,
        opensRaise: false,
        ...over,
      },
    };
  };
  const pass = checkWinnerLoserUniformity([mk("w1", true), mk("w2", true), mk("w3", false)]);
  assert.equal(pass.uniform, true);
  assert.equal(pass.winners, 2);
  assert.equal(pass.losers, 1);

  const gasLeak = checkWinnerLoserUniformity([mk("w1", true), mk("w2", false, { gasUsed: 1_062_369n + calldataGas("0x11223344" + "00".repeat(32)) })]);
  assert.equal(gasLeak.uniform, false);

  const logLeak = checkWinnerLoserUniformity([mk("w1", true), mk("w2", false, { shape: "share:t:3:66" })]);
  assert.equal(logLeak.uniform, false);
});

test("formatPlanSummary outputs non-secret summary without crashing", () => {
  const args = parsePriceRunArgs(["--scenario", "success"]);
  const text = formatPlanSummary(buildPriceRunPlan("success"), "0xe17AD2E8ddEEd9945841984BA3FE0D34c060EEBa", args);
  assert.match(text, /DRY RUN - 0 txs/);
  assert.match(text, /0xe17AD2E8ddEEd9945841984BA3FE0D34c060EEBa/);
  assert.match(text, /level 7: 9000 USD/);
});
