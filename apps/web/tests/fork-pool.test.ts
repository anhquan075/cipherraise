import assert from "node:assert/strict";
import { test } from "node:test";
import type { Address, PublicClient } from "viem";
import run25 from "../src/data/openfour-run-25.json" with { type: "json" };
import { WBNB_ADDRESS } from "../src/lib/contracts.ts";
import { forkPoolOf } from "../src/lib/fork-pool.ts";
import { recordedRaises } from "../src/lib/recorded-raises.ts";

const token = "0x2885930b1BCF1eE84FDD384063c800A0421a29D0" as Address;
const pool = "0xa0640fc98751C5509CB870219aD052294E58a291" as Address;

const reader = (answers: { phase?: number; pair?: Address; own?: boolean }) => ({
  readContract: async ({ functionName, args }: { functionName: string; args?: unknown[] }) => {
    if (functionName === "tokenPhase") return answers.phase ?? 3;
    if (functionName === "getPair") {
      assert.deepEqual(args, [token, WBNB_ADDRESS]);
      return answers.pair ?? pool;
    }
    if (functionName === "migratedPools") return answers.own ?? true;
    throw new Error(functionName);
  },
}) as unknown as Pick<PublicClient, "readContract">;

test("a fork token that moved to PancakeSwap names its pool", async () => {
  assert.equal(await forkPoolOf(reader({}), token), pool);
});

test("no pool is named while the token is on its curve, or for a pair the token does not know", async () => {
  assert.equal(await forkPoolOf(reader({ phase: 1 }), token), undefined);
  assert.equal(await forkPoolOf(reader({ own: false }), token), undefined);
  assert.equal(await forkPoolOf(reader({ pair: "0x0000000000000000000000000000000000000000" }), token), undefined);
});

test("the featured fork raise names its token and pool, and no other raise does", () => {
  for (const { address, symbol, fork } of recordedRaises) {
    assert.deepEqual(fork, symbol === "CRSEAL" ? { token: run25.token, pool: run25.pool } : undefined, symbol);
    if (fork) assert.equal(address, run25.launcher);
  }
});
