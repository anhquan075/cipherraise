// The "Get test BNB" button on the deployed site, with new wallets that hold nothing. It uses one of the 25 daily payouts.
//
//   LIVE_SITE=https://cipherraise.vercel.app playwright test -c playwright.live.config.ts faucet
import { expect, test } from "@playwright/test";
import { parseEther } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import openRaise from "../src/data/open-raise.json" with { type: "json" };
import { connect, openWithWallet } from "./helpers";
import { publicClient } from "./wallet";

test("a new wallet gets test BNB once, and the same browser or wallet cannot take more", async ({ browser, baseURL, request }) => {
  const key = generatePrivateKey();
  const { address } = privateKeyToAccount(key);
  const context = await browser.newContext();
  const { page } = await openWithWallet(context, key, `/raise/${openRaise.launcher}`);
  await connect(page);
  await page.getByRole("button", { name: "Get 0.002 test BNB" }).click({ timeout: 30_000 });
  await expect.poll(() => publicClient.getBalance({ address }), { timeout: 60_000 }).toBe(parseEther("0.002"));
  await expect(page.getByTestId("contribute-steps")).toContainText("enough for the gas", { timeout: 60_000 });
  console.log(`[faucet] paid ${address}`);

  const claim = (from: typeof request, to: string) => from.post(`${baseURL}/api/faucet`, { data: { address: to } });
  const second = await claim(context.request, privateKeyToAccount(generatePrivateKey()).address);
  expect([second.status(), await second.json()]).toEqual([409, { error: "visitor" }]);
  const again = await claim(request, address);
  expect(again.status()).toBe(409);
  expect(["claimed", "enough"]).toContain((await again.json()).error);
  console.log("[faucet] same browser and same wallet refused");
});
