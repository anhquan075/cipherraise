// The Four.meme target through the app's own pages, on BSC Testnet (chain 97), against OUR fork of OpenFour:
//   A (the deployer, which is also Core.signer on the fork) creates a raise from the Four.meme form and contributes.
//   B (a throwaway wallet) contributes, then runs "Close and launch" (close, finalize, finalizeUnwrap), where the page stops
//   and asks for the Core signer's signature. The test gets it from scripts/openfour-sign-launch.ts and B pastes it and launches.
//   Both wallets then claim their shares from the page.
// No contribution amount is printed or written to a committed file; the two amounts live in the git-ignored state file.
// The scanner in scripts/check-no-amount-leak.ts refuses amounts this small, so no leak scan is claimed for this run.
import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { parseAbi, type Address, type Hex } from "viem";
import { connect, fund, launcherAbi, loadState, openWithWallet, saveState, SALE_SECONDS } from "./helpers";
import { publicClient } from "./wallet";

const STATE_FILE = "run-openfour.private.json";
const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const ofAbi = parseAbi(["function claimed(address) view returns (bool)", "function shareToken() view returns (address)"]);
// Six decimals, inside the form's limits: a wallet limit of 0.004 and a minimum of 0.002.
const micro = (low: number, high: number) => (((low + Math.floor(Math.random() * (high - low + 1))) / 1e6).toFixed(6));

test("the Four.meme target: create, contribute, close, reveal, unwrap, signed launch, claim, all through the app", async ({ browser }) => {
  const deployerKey = process.env.PRIVATE_KEY as Hex | undefined;
  if (!deployerKey) throw new Error("PRIVATE_KEY (the funded deployer key, which is Core.signer on the fork) is needed");
  const a = privateKeyToAccount(deployerKey);
  if (!existsSync(fileURLToPath(new URL(STATE_FILE, import.meta.url)))) {
    saveState(STATE_FILE, {
      keys: { a: generatePrivateKey(), b: generatePrivateKey(), c: generatePrivateKey() },
      amounts: { a: micro(3_100, 3_900), b: micro(2_100, 3_000) },
    });
  }
  const state = loadState(STATE_FILE);
  const b = privateKeyToAccount(state.keys.b);
  await fund(b.address, "0.03");
  console.log(`[wallets] A (deployer, Core.signer) ${a.address}  B ${b.address}`);

  // ---- A creates the raise from the Four.meme form ----
  const A = await openWithWallet(await browser.newContext(), deployerKey, "/create?target=fourmeme");
  await connect(A.page);
  await expect(A.page.getByTestId("create-openfour-form")).toBeVisible();
  await A.page.locator("#create-of-saleDuration").fill(SALE_SECONDS);
  await A.page.getByRole("button", { name: "Deploy on OpenFour fork" }).first().click();
  await A.page.waitForURL(/\/raise\/0x[0-9a-fA-F]{40}/, { timeout: 120_000 });
  const raise = A.page.url().match(/\/raise\/(0x[0-9a-fA-F]{40})/)![1] as Address;
  saveState(STATE_FILE, { ...state, raise });
  console.log(`[raise] ${raise}`);
  await expect(A.page.getByTestId("openfour-raise-note")).toBeVisible({ timeout: 30_000 });
  await expect(A.page.getByText("Flap launcher card")).toBeHidden();
  const deadline = await publicClient.readContract({ address: raise, abi: launcherAbi, functionName: "saleDeadline" });

  // ---- both contribute: deposit BNB into WBNB, wrap into cWBNB, send the encrypted amount ----
  const contribute = async (page: typeof A.page, amount: string) => {
    await expect(page.getByRole("button", { name: "Mint 2,000 test USD" })).toHaveCount(0); // WBNB has no mint
    await page.locator("#wrap-amt").fill("0.005");
    await page.getByRole("button", { name: /^Wrap to c/ }).click();
    await expect(page.getByRole("status").filter({ hasText: "Wrapped cleanly" })).toBeVisible({ timeout: 240_000 });
    await page.locator("#contrib-amt").fill(amount);
    await page.getByRole("button", { name: "Encrypt and contribute" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Encrypted contribution mined" })).toBeVisible({ timeout: 300_000 });
  };
  console.log("[stage] contribute");
  await contribute(A.page, state.amounts.a);
  const B = await openWithWallet(await browser.newContext(), state.keys.b, `/raise/${raise}`);
  await connect(B.page);
  await contribute(B.page, state.amounts.b);

  // ---- after the deadline B runs the steps; the page stops at launch and asks for the signature ----
  for (;;) {
    const now = (await publicClient.getBlock({ blockTag: "latest" })).timestamp;
    if (now >= deadline) break;
    console.log(`[wait] ${deadline - now}s to the deadline`);
    await new Promise((r) => setTimeout(r, Math.min(30_000, Number(deadline - now) * 1000 + 3000)));
  }
  await B.page.reload();
  await expect(B.page.getByRole("button", { name: "Close and launch" })).toBeEnabled({ timeout: 60_000 });
  await B.page.getByRole("button", { name: "Close and launch" }).click();
  console.log("[stage] close, finalize and unwrap through the page");
  await expect(B.page.getByTestId("openfour-launch-panel")).toBeVisible({ timeout: 30 * 60_000 });
  // Without the signature the launch button stays off.
  await expect(B.page.getByRole("button", { name: "Launch on OpenFour" })).toBeDisabled();
  expect(await publicClient.readContract({ address: raise, abi: launcherAbi, functionName: "state" })).toBe(3);

  // ---- the Core signer (this test holds its key) signs the createToken arguments for the launcher ----
  console.log("[stage] signature from Core.signer");
  const out = execFileSync("./node_modules/.bin/tsx", ["scripts/openfour-sign-launch.ts", raise], {
    cwd: ROOT,
    env: process.env,
    encoding: "utf8",
    timeout: 120_000,
  });
  const signed = JSON.parse(out) as { createArgs: Hex; signature: Hex };
  await B.page.locator("#of-create-args").fill(signed.createArgs);
  await B.page.locator("#of-signature").fill(signed.signature);
  await B.page.getByRole("button", { name: "Launch on OpenFour" }).click();
  await expect(B.page.getByRole("status").filter({ hasText: "Token launched on the OpenFour fork." })).toBeVisible({ timeout: 240_000 });
  expect(await publicClient.readContract({ address: raise, abi: launcherAbi, functionName: "state" })).toBe(4);
  const token = (await publicClient.readContract({ address: raise, abi: launcherAbi, functionName: "launchedToken" })) as Address;
  console.log(`[launched] token ${token}`);
  expect(token).not.toBe("0x0000000000000000000000000000000000000000");

  // ---- both claim from the page ----
  console.log("[stage] claims");
  for (const [who, page, addr] of [["A", A.page, a.address], ["B", B.page, b.address]] as const) {
    await page.reload();
    await expect(page.getByTestId("claim-panel")).toBeVisible({ timeout: 60_000 });
    await page.getByRole("button", { name: "Claim share" }).click();
    await expect.poll(
      async () => publicClient.readContract({ address: raise, abi: ofAbi, functionName: "claimed", args: [addr] }),
      { timeout: 240_000, message: `${who} claimed` },
    ).toBe(true);
  }
  await expect(B.page.getByTestId("vault-panel")).toHaveCount(0);
  console.log("[proven] Four.meme target: created, contributed, closed, revealed, unwrapped, launched with the signer's signature, and both claimed, all through the app");
});
