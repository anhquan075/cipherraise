// One judge, alone, presses Start once. The page and the hosted keeper take the raise to the claim and the dividend.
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
import guest from "../src/data/guest-raise.json" with { type: "json" };
import { Capture, connect, decryptMine, fund, openWithWallet } from "./helpers";
import { publicClient } from "./wallet";

type Shot = (name: string) => Promise<unknown>;

async function startToClaim(page: Page, visitor: Address, shot: Shot) {
  const suggested = Number(await page.locator("#guest-amount").inputValue());
  await shot("1-start");
  const began = Date.now();
  const at = (what: string) => console.log(`${String(Math.round((Date.now() - began) / 1000)).padStart(4)}s  ${what}`);

  // The only press on the page. A wallet extension still asks to confirm each transaction.
  await page.getByRole("button", { name: "Start a guest raise" }).click();
  await page.waitForURL(/\/raise\/0x[0-9a-fA-F]{40}/, { timeout: 5 * 60_000 });
  at(`started and contributed ${page.url().split("/").at(-1)}`);

  const guide = page.getByTestId("guest-guide");
  await expect(guide).toContainText("two of the three wallets are ours", { timeout: 30_000 });
  await shot("2-in");
  await expect(guide).toHaveAttribute("data-step", "done", { timeout: 10 * 60_000 });
  at("claimed");
  await shot("3-claimed");
  if (guest.priced) {
    await expect(page.getByTestId("auto-finish")).toHaveAttribute("data-step", "done", { timeout: 5 * 60_000 });
    at("dividend claimed");
    await shot("4-done");
  }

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
  // Made here, so the test knows the address. The page would make one on the same press.
  await page.getByRole("button", { name: "Connect testnet", exact: true }).click();
  await page.getByRole("dialog", { name: "Connect wallet" }).getByRole("button", { name: "Use a temporary wallet" }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("cipherraise.temporary-wallet"))).toBeTruthy();
  const key = await page.evaluate(() => localStorage.getItem("cipherraise.temporary-wallet")) as `0x${string}`;
  await startToClaim(page, privateKeyToAccount(key).address, (name) => page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true }));
  const seen = (await capture.text()).toLowerCase();
  expect(seen.includes("eth_sendrawtransaction"), "the capture sees this wallet's traffic").toBe(true);
  expect(seen.includes(key.slice(2)), "the key never leaves the browser").toBe(false);
});
