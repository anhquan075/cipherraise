import assert from "node:assert/strict";
import { test } from "node:test";
import { ContractFunctionExecutionError, ContractFunctionRevertedError, type PublicClient } from "viem";
import { checkOutsiderBuy, CORE_BUY_ABI, OPEN_TOKEN } from "../src/lib/outsider-buy.ts";

const reverted = (data: `0x${string}`) => new ContractFunctionExecutionError(
  new ContractFunctionRevertedError({ abi: CORE_BUY_ABI, data, functionName: "buy" }),
  { abi: CORE_BUY_ABI, functionName: "buy", args: [OPEN_TOKEN.token, 1n, 1n, 0n, "0x"] },
);
/** Answers each wallet in turn: the outsider, then the raise contract. */
const client = (outsider: unknown, launcher: unknown) => {
  const asked: unknown[] = [];
  return {
    asked,
    async simulateContract(request: { account: string; args: unknown[] }) {
      asked.push(request.args[0]);
      const answer = request.account === OPEN_TOKEN.launcher ? launcher : outsider;
      if (answer instanceof Error) throw answer;
      return answer;
    },
  } as unknown as PublicClient & { asked: unknown[] };
};
const REFUSED = reverted("0x57896ebc");
const NO_MONEY = reverted("0x71f327bb");

test("the sale is closed to outsiders when only the raise contract gets past the check", async () => {
  const chain = client(REFUSED, NO_MONEY);
  const result = await checkOutsiderBuy(chain);
  assert.equal(result.status, "pass");
  assert.match(result.detail, /0x57896ebc/);
  // The launched token refuses everyone, so it would prove nothing.
  assert.deepEqual(new Set(chain.asked), new Set([OPEN_TOKEN.token]));
});

test("a token that refuses everyone is not a pass", async () => {
  assert.equal((await checkOutsiderBuy(client(REFUSED, REFUSED))).status, "fail");
  assert.equal((await checkOutsiderBuy(client(reverted("0xc4e60bf5"), reverted("0xc4e60bf5")))).status, "fail");
});

test("an outsider who can buy is a fail, and a lost connection is neither", async () => {
  assert.equal((await checkOutsiderBuy(client({ result: undefined }, NO_MONEY))).status, "fail");
  assert.equal((await checkOutsiderBuy(client(new Error("fetch failed"), NO_MONEY))).status, "skipped");
  assert.equal((await checkOutsiderBuy(client(REFUSED, new Error("fetch failed")))).status, "skipped");
});
