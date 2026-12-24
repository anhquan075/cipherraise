// One judge, alone: a new wallet with only the 0.002 test BNB our faucet gives starts a guest raise on the page, sends one
// encrypted amount, waits for the hosted keeper to launch the token, and claims.
//
//   PRIVATE_KEY=0x... playwright test -c playwright.live.config.ts guest-raise
//
// It uses one of the day's ten guest raises. No amount is printed.
import { expect, test } from "@playwright/test";
import { formatEther } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { connect, decryptMine, fund, openWithWallet } from "./helpers";
import { publicClient } from "./wallet";

test("one visitor takes a raise from start to claim", async ({ browser }, testInfo) => {
  test.setTimeout(20 * 60_000);
  const key = generatePrivateKey();
  const visitor = privateKeyToAccount(key).address;
  await fund(visitor, "0.002");
  const { page, capture } = await openWithWallet(await browser.newContext(), key, "/guest");
  const shot = (name: string) => page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true });
  await connect(page);
  await expect(page.getByText(/enough for the gas/)).toBeVisible({ timeout: 30_000 });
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
  console.log(`gas used: ${formatEther(2_000_000_000_000_000n - left)} of 0.002 tBNB; bodies not read: ${capture.unreadBodies}`);
});
