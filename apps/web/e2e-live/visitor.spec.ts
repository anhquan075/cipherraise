// The path of someone who opens the join link with a testnet wallet and keeps every amount the page suggests.
// It uses a practice raise with the open raise's terms, so the open raise only ever counts real visitors:
//
//   PRIVATE_KEY=0x... tsx scripts/open-raise.ts --practice
//   PRACTICE_RAISE=0x... PRIVATE_KEY=0x... playwright test -c playwright.live.config.ts visitor
//
// No amount is printed.
import { expect, test } from "@playwright/test";
import { parseAbi, type Address } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import openRaise from "../src/data/open-raise.json" with { type: "json" };
import { connect, decryptMine, fund, openWithWallet } from "./helpers";
import { publicClient } from "./wallet";

const raise = process.env.PRACTICE_RAISE as Address;
const count = () => publicClient.readContract({ address: raise, abi: parseAbi(["function contributorCount() view returns (uint64)"]), functionName: "contributorCount" });

test.beforeAll(() => {
  if (!/^0x[0-9a-fA-F]{40}$/.test(raise ?? "")) throw new Error("PRACTICE_RAISE is needed");
  if (raise.toLowerCase() === openRaise.launcher.toLowerCase()) throw new Error("use a practice raise, not the open raise");
});

test("a visitor connects, takes test USD, wraps, contributes and reads back only their own amount", async ({ browser }) => {
  const key = generatePrivateKey();
  await fund(privateKeyToAccount(key).address, "0.0015");
  const before = await count();
  const { page } = await openWithWallet(await browser.newContext(), key, `/raise/${raise}`);
  await connect(page);
  await page.getByRole("button", { name: "Mint 2,000 test USD" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Minted 2,000 test USD" })).toBeVisible({ timeout: 90_000 });
  await page.getByRole("button", { name: "Approve wrapper" }).click({ timeout: 60_000 });
  await page.getByRole("button", { name: /^Wrap to c/ }).click({ timeout: 60_000 });
  await expect(page.getByRole("status").filter({ hasText: "Wrap confirmed" })).toBeVisible({ timeout: 120_000 });
  const suggested = Number(await page.locator("#contrib-amt").inputValue());
  await page.getByRole("button", { name: "Encrypt and contribute" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Encrypted contribution mined" })).toBeVisible({ timeout: 300_000 });
  expect(await count()).toBe(before + 1n);
  const mine = (await decryptMine(page)).replaceAll(",", "");
  expect(mine.includes(String(suggested)), "the page reads back the amount this visitor sent").toBe(true);
});

test("a visitor without test BNB is told so, with a way to get some", async ({ browser }) => {
  const { page } = await openWithWallet(await browser.newContext(), generatePrivateKey(), `/raise/${raise}`);
  await connect(page);
  const steps = page.getByTestId("contribute-steps");
  await expect(steps.getByText(/This wallet has no test BNB/)).toBeVisible({ timeout: 20_000 });
  await expect(steps.getByRole("region", { name: "Get test BNB first" })).toBeVisible();
});
