// One judge, alone, takes a guest raise from start to claim. The hosted keeper launches the token in between.
//
//   with a wallet extension, on 0.002 test BNB, which is what our faucet gives:
//   PRIVATE_KEY=0x... playwright test -c playwright.live.config.ts guest-raise -g extension
//
//   without one, on the deployed site, with the temporary wallet and the real faucet (one of its 25 daily payouts):
//   LIVE_SITE=https://cipherraise.vercel.app playwright test -c playwright.live.config.ts guest-raise -g temporary
//
// Each uses one of the day's ten guest raises. No amount and no key is printed.
import { expect, test, type Page } from "@playwright/test";
import { formatEther, type Address } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { Capture, connect, decryptMine, fund, openWithWallet } from "./helpers";
import { publicClient } from "./wallet";

type Shot = (name: string) => Promise<unknown>;

async function startToClaim(page: Page, visitor: Address, shot: Shot) {
  await expect(page.getByText(/enough for the gas/)).toBeVisible({ timeout: 60_000 });
  await shot("1-start");
  const began = Date.now();
  const at = (what: string) => console.log(`${String(Math.round((Date.now() - began) / 1000)).padStart(4)}s  ${what}`);

  await page.getByRole("button", { name: "Start a guest raise" }).click();
  await page.waitForURL(/\/raise\/0x[0-9a-fA-F]{40}/, { timeout: 120_000 });
  at(`started ${page.url().split("/").at(-1)}`);

  const guide = page.getByTestId("guest-guide");
  await expect(guide).toHaveAttribute("data-step", "send", { timeout: 30_000 });
  await expect(guide).toContainText("two of the three wallets are ours");
  // The wrapped test USD is already there, so the form opens on the second step with an amount filled in.
  const suggested = Number(await page.locator("#contrib-amt").inputValue());
  await expect(page.getByText("Starting the raise already gave you 1,500 USD, wrapped.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Mint 2,000 test USD" })).toHaveCount(0);
  await shot("2-send");
  await page.getByRole("button", { name: "Encrypt and contribute" }).click();
  await expect(guide).toHaveAttribute("data-step", "wait", { timeout: 180_000 });
  at("contributed");
  await shot("3-wait");

  // From here the page is left alone until it offers the claim.
  await expect(guide).toHaveAttribute("data-step", "launch", { timeout: 300_000 });
  at("sale over");
  await shot("4-launch");
  await expect(guide).toHaveAttribute("data-step", "claim", { timeout: 300_000 });
  at("launched");
  await shot("5-claim");
  await page.getByRole("button", { name: "Claim share" }).click();
  await expect(guide).toHaveAttribute("data-step", "done", { timeout: 120_000 });
  at("claimed");

  const mine = (await decryptMine(page)).replaceAll(",", "");
  expect(mine.includes(String(suggested)), "the page reads back the amount this visitor sent").toBe(true);
  const left = await publicClient.getBalance({ address: visitor });
  console.log(`gas used: ${formatEther(2_000_000_000_000_000n - left)} of 0.002 tBNB`);
}

test("one visitor with a wallet extension takes a raise from start to claim", async ({ browser }, testInfo) => {
  test.setTimeout(20 * 60_000);
  const key = generatePrivateKey();
  const visitor = privateKeyToAccount(key).address;
  await fund(visitor, "0.002");
  const { page } = await openWithWallet(await browser.newContext(), key, "/guest");
  await connect(page);
  await startToClaim(page, visitor, (name) => page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true }));
});

test("one visitor with only the temporary wallet takes a raise from start to claim", async ({ page }, testInfo) => {
  test.setTimeout(20 * 60_000);
  const capture = new Capture(page);
  await page.goto("/guest");
  await page.getByRole("button", { name: "Use a temporary wallet" }).click();
  await page.getByRole("button", { name: "Get 0.002 test BNB" }).click({ timeout: 30_000 });
  const key = await page.evaluate(() => localStorage.getItem("cipherraise.temporary-wallet")) as `0x${string}`;
  await startToClaim(page, privateKeyToAccount(key).address, (name) => page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true }));
  const seen = (await capture.text()).toLowerCase();
  expect(seen.includes("eth_sendrawtransaction"), "the capture sees this wallet's traffic").toBe(true);
  expect(seen.includes(key.slice(2)), "the key never leaves the browser").toBe(false);
});
