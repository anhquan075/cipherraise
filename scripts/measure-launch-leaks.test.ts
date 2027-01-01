import assert from "node:assert/strict";
import { test } from "node:test";
import {
  analyzeLaunchLeaks,
  type EarlyBuyRecord,
  type LaunchEventRecord,
} from "./measure-launch-leaks.ts";

test("analyzeLaunchLeaks computes blocks 0-5 concentration, repeat snipers, and entry price spread", () => {
  const tokA = "0x1111111111111111111111111111111111111111" as const;
  const tokB = "0x2222222222222222222222222222222222222222" as const;
  const sniper = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as const;
  const buyer2 = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" as const;
  const buyer3 = "0xcccccccccccccccccccccccccccccccccccccccc" as const;
  const buyer4 = "0xdddddddddddddddddddddddddddddddddddddddd" as const;

  const launches: LaunchEventRecord[] = [
    { venue: "fourmeme", token: tokA, launchBlock: 100n, launchTx: "0x01" },
    { venue: "fourmeme", token: tokB, launchBlock: 200n, launchTx: "0x02" },
  ];
  const buys: EarlyBuyRecord[] = [
    // Launch A (window 100..105)
    { venue: "fourmeme", token: tokA, blockNumber: 100n, txHash: "0x11", buyer: sniper, quoteWei: 500n, tokenWei: 1000n }, // price 0.5
    { venue: "fourmeme", token: tokA, blockNumber: 102n, txHash: "0x12", buyer: buyer2, quoteWei: 300n, tokenWei: 300n },  // price 1.0
    { venue: "fourmeme", token: tokA, blockNumber: 104n, txHash: "0x13", buyer: buyer3, quoteWei: 100n, tokenWei: 50n },   // price 2.0 (spread = 4.0x)
    { venue: "fourmeme", token: tokA, blockNumber: 105n, txHash: "0x14", buyer: buyer4, quoteWei: 100n, tokenWei: 50n },   // top3 = 900/1000 = 0.9
    { venue: "fourmeme", token: tokA, blockNumber: 106n, txHash: "0x15", buyer: buyer4, quoteWei: 999n, tokenWei: 10n },   // outside window -> ignored
    // Launch B (window 200..205)
    { venue: "fourmeme", token: tokB, blockNumber: 200n, txHash: "0x21", buyer: sniper, quoteWei: 400n, tokenWei: 400n },  // price 1.0
    { venue: "fourmeme", token: tokB, blockNumber: 201n, txHash: "0x22", buyer: buyer2, quoteWei: 400n, tokenWei: 200n },  // price 2.0 (spread = 2.0x)
  ];

  const metrics = analyzeLaunchLeaks("fourmeme", launches, buys);
  assert.equal(metrics.launchesSampled, 2);
  assert.equal(metrics.earlyBuyTxs, 6);
  assert.equal(metrics.uniqueEarlyBuyers, 4);
  assert.equal(metrics.repeatCrossLaunchSnipers, 2); // sniper + buyer2 touched both A & B
  assert.equal(metrics.avgTop3Concentration, 0.95); // (0.9 + 1.0) / 2
  assert.equal(metrics.medianPriceSpreadRatio, 3); // (4.0 + 2.0) / 2
  assert.equal(metrics.maxPriceSpreadRatio, 4);
});

test("analyzeLaunchLeaks handles empty launch/buy sets cleanly without NaN", () => {
  const empty = analyzeLaunchLeaks("flap", [], []);
  assert.equal(empty.launchesSampled, 0);
  assert.equal(empty.avgTop3Concentration, null);
  assert.equal(empty.medianPriceSpreadRatio, null);
  assert.equal(empty.maxPriceSpreadRatio, null);
});

test("analyzeLaunchLeaks computes Flap BCP multi-buyer spread and cross-launch sniper counts", () => {
  const tok1 = "0x3333333333333333333333333333333333337777" as const;
  const tok2 = "0x4444444444444444444444444444444444447777" as const;
  const bot = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee" as const;
  const retail = "0xffffffffffffffffffffffffffffffffffffffff" as const;
  const launches: LaunchEventRecord[] = [
    { venue: "flap", token: tok1, launchBlock: 500n, launchTx: "0xaa" },
    { venue: "flap", token: tok2, launchBlock: 600n, launchTx: "0xbb" },
  ];
  const buys: EarlyBuyRecord[] = [
    { venue: "flap", token: tok1, blockNumber: 500n, txHash: "0x01", buyer: bot, quoteWei: 100n, tokenWei: 1000n },
    { venue: "flap", token: tok1, blockNumber: 501n, txHash: "0x02", buyer: retail, quoteWei: 300n, tokenWei: 1000n }, // 3.0x spread
    { venue: "flap", token: tok2, blockNumber: 602n, txHash: "0x03", buyer: bot, quoteWei: 200n, tokenWei: 500n },
    { venue: "flap", token: tok2, blockNumber: 606n, txHash: "0x04", buyer: retail, quoteWei: 900n, tokenWei: 500n }, // outside window
  ];
  const m = analyzeLaunchLeaks("flap", launches, buys);
  assert.equal(m.venue, "flap");
  assert.equal(m.launchesSampled, 2);
  assert.equal(m.earlyBuyTxs, 3);
  assert.equal(m.uniqueEarlyBuyers, 2);
  assert.equal(m.repeatCrossLaunchSnipers, 1);
  assert.equal(m.medianPriceSpreadRatio, 3);
  assert.equal(m.maxPriceSpreadRatio, 3);
  assert.equal(m.avgTop3Concentration, 1);
});
