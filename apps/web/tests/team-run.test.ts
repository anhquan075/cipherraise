import assert from "node:assert/strict";
import { test } from "node:test";
import { privateKeyToAddress } from "viem/accounts";
import { clearingOf, priceRunTerms } from "../src/lib/price-run.ts";
import { loadRun, newRun, runParts, saveRun } from "../src/lib/team-run.ts";

const payer = `0x${"1".repeat(40)}` as const;

test("a run has its own wallets, and its limits tell the story it is for", async () => {
  for (const kind of ["price", "price-miss"] as const) {
    const run = await newRun(kind, payer);
    assert.equal(run.keys.length, kind === "price" ? 5 : 3);
    assert.deepEqual(run.addresses, run.keys.map(privateKeyToAddress));
    const bids = run.bids.map(({ amount, level }) => ({ amount: BigInt(amount), level }));
    const terms = priceRunTerms(kind);
    assert.ok(bids.every(({ amount }) => amount <= terms.walletCap));
    const end = clearingOf(terms, bids);
    if (kind === "price-miss") assert.equal(end, null);
    else assert.equal(bids.filter(({ level }) => level < end!.level).length, 1);
  }
});

test("a reload finds the run again, and a broken record counts as none", async () => {
  const kept = new Map<string, string>();
  const storage = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) };
  assert.equal(loadRun(storage), null);
  const run = await newRun("price", payer);
  saveRun(storage, run);
  assert.deepEqual(loadRun(storage), run);
  for (const key of kept.keys()) kept.set(key, "{\"kind\":\"price\",\"keys\":[]}");
  assert.equal(loadRun(storage), null);
  assert.throws(() => saveRun({ setItem() { throw new Error("blocked"); } }, run), /blocked/);
});

test("a raise that refunds has nothing to trade and no dividend", () => {
  assert.ok(runParts("price").includes("dividend"));
  assert.ok(!runParts("price-miss").some((part) => part === "trade" || part === "dividend"));
  assert.equal(runParts("price-miss").at(-1), "back");
});
