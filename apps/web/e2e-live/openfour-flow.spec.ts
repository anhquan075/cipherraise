// The Four.meme target through the app's own pages, on BSC Testnet (chain 97), against OUR fork of OpenFour:
//   A (the deployer, which is also Core.signer on the fork) creates a raise with our two modules from the Four.meme form
//   and contributes. SETTINGS=standard creates it on Bonding V1 instead.
//   B and C (throwaway wallets) contribute, then B confirms close, finalize and finalizeUnwrap separately. The page stops
//   and asks for the Core signer's signature. The test gets it from scripts/openfour-sign-launch.ts and B pastes it and launches.
//   All three wallets then claim their shares from the page. At the end the test prints each transaction's hash.
// No contribution amount is printed or written to a committed file; the amounts live in the git-ignored state file.
// The scanner in scripts/check-no-amount-leak.ts refuses amounts this small, so no leak scan is claimed for this run.
import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { parseAbi, type Address, type Hex } from "viem";
import { connect, fund, launcherAbi, loadState, openWithWallet, saveState, SALE_SECONDS, wrap } from "./helpers";
import { OPENFOUR_CORE_ADDRESS, OPENFOUR_FACTORY_ADDRESS, SEALED_PRESET_ID } from "../src/lib/openfour";
import { publicClient } from "./wallet";

const OUR_MODULES = process.env.SETTINGS !== "standard";
const STATE_FILE = OUR_MODULES ? "run-openfour-modules.private.json" : "run-openfour.private.json";
const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const ofAbi = parseAbi(["function claimed(address) view returns (bool)", "function shareToken() view returns (address)", "function presetId() view returns (uint256)"]);
const moduleAbi = parseAbi([
  "function tokens(address) view returns (uint32 version, address creator, uint256 presetId, address token, string name, string symbol, uint256 maxSupply, uint256 saleAmount, uint256 raiseAmount, address quoteAsset, address vault, address curveModule, address tradeModule, address migrateModule, address tokenModule, address customData, uint256 createBlock, bool exists, bool paused, bool antiSniperEnabled)",
  "function linkedLauncher() view returns (address)", "function factory() view returns (address)",
]);
// Six decimals, inside the form's limits: a wallet limit of 0.004, a minimum of 0.002 and a hard cap of 0.01.
const micro = (low: number, high: number) => (((low + Math.floor(Math.random() * (high - low + 1))) / 1e6).toFixed(6));

test("the Four.meme target: create, contribute, close, reveal, unwrap, signed launch, claim, all through the app", async ({ browser }) => {
  const deployerKey = process.env.PRIVATE_KEY as Hex | undefined;
  if (!deployerKey) throw new Error("PRIVATE_KEY (the funded deployer key, which is Core.signer on the fork) is needed");
  const a = privateKeyToAccount(deployerKey);
  if (!existsSync(fileURLToPath(new URL(STATE_FILE, import.meta.url)))) {
    saveState(STATE_FILE, {
      keys: { a: generatePrivateKey(), b: generatePrivateKey(), c: generatePrivateKey() },
      amounts: { a: micro(2_600, 3_000), b: micro(2_100, 2_500), c: micro(1_600, 2_000) },
    });
  }
  const state = loadState(STATE_FILE);
  const b = privateKeyToAccount(state.keys.b);
  const c = privateKeyToAccount(state.keys.c);
  await fund(b.address, "0.02");
  await fund(c.address, "0.02");
  console.log(`[wallets] A (deployer, Core.signer) ${a.address}  B ${b.address}  C ${c.address}`);

  // ---- A creates the raise from the Four.meme form ----
  const A = await openWithWallet(await browser.newContext(), deployerKey, "/create?target=fourmeme");
  await connect(A.page);
  await expect(A.page.getByTestId("create-openfour-form")).toBeVisible();
  await A.page.locator("#create-of-saleDuration").fill(SALE_SECONDS);
  if (OUR_MODULES) await A.page.getByRole("button", { name: /Our modules/ }).click();
  await A.page.getByRole("button", { name: "Deploy on OpenFour fork" }).first().click();
  await A.page.waitForURL(/\/raise\/0x[0-9a-fA-F]{40}/, { timeout: 120_000 });
  const raise = A.page.url().match(/\/raise\/(0x[0-9a-fA-F]{40})/)![1] as Address;
  saveState(STATE_FILE, { ...state, raise });
  console.log(`[raise] ${raise}`);
  await expect(A.page.getByTestId("openfour-raise-note")).toBeVisible({ timeout: 30_000 });
  await expect(A.page.getByText("Flap launcher card")).toBeHidden();
  await expect(A.page.getByText("Our two modules")).toHaveCount(OUR_MODULES ? 1 : 0);
  if (OUR_MODULES) {
    expect(await publicClient.readContract({ address: raise, abi: ofAbi, functionName: "presetId" })).toBe(SEALED_PRESET_ID);
  }
  const deadline = await publicClient.readContract({ address: raise, abi: launcherAbi, functionName: "saleDeadline" });

  // ---- all three contribute: deposit BNB into WBNB, wrap into cWBNB, send the encrypted amount ----
  const contribute = async (page: typeof A.page, amount: string) => {
    await expect(page.getByRole("button", { name: "Mint 2,000 test USD" })).toHaveCount(0); // WBNB has no mint
    await wrap(page, "0.004");
    await page.locator("#contrib-amt").fill(amount);
    await page.getByRole("button", { name: "Encrypt and contribute" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Encrypted contribution mined" })).toBeVisible({ timeout: 300_000 });
  };
  console.log("[stage] contribute");
  const B = await openWithWallet(await browser.newContext(), state.keys.b, `/raise/${raise}`);
  const C = await openWithWallet(await browser.newContext(), state.keys.c, `/raise/${raise}`);
  await Promise.all([
    contribute(A.page, state.amounts.a),
    connect(B.page).then(() => contribute(B.page, state.amounts.b)),
    connect(C.page).then(() => contribute(C.page, state.amounts.c!)),
  ]);

  // ---- after the deadline B runs the steps; the page stops at launch and asks for the signature ----
  for (;;) {
    const now = (await publicClient.getBlock({ blockTag: "latest" })).timestamp;
    if (now >= deadline) break;
    console.log(`[wait] ${deadline - now}s to the deadline`);
    await new Promise((r) => setTimeout(r, Math.min(30_000, Number(deadline - now) * 1000 + 3000)));
  }
  await B.page.reload();
  for (const name of ["Close raise", "Finalize total", "Complete unwrap"]) {
    await B.page.getByRole("button", { name, exact: true }).click({ timeout: 15 * 60_000 });
  }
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

  if (OUR_MODULES) {
    const row = await publicClient.readContract({ address: OPENFOUR_CORE_ADDRESS, abi: moduleAbi, functionName: "tokens", args: [token] });
    const linked = (address: Address, functionName: "linkedLauncher" | "factory") => publicClient.readContract({ address, abi: moduleAbi, functionName });
    expect(row[2]).toBe(SEALED_PRESET_ID);
    expect(await linked(row[12], "linkedLauncher")).toBe(raise);
    expect(await linked(row[15], "linkedLauncher")).toBe(raise);
    expect(await linked(row[15], "factory")).toBe(OPENFOUR_FACTORY_ADDRESS);
    console.log("[checked] Core gave the token both modules, and both name this raise");
  }

  // ---- all three claim from the page ----
  console.log("[stage] claims");
  for (const [who, page, addr] of [["A", A.page, a.address], ["B", B.page, b.address], ["C", C.page, c.address]] as const) {
    await page.reload();
    await expect(page.getByTestId("claim-panel")).toBeVisible({ timeout: 60_000 });
    await page.getByRole("button", { name: "Claim share" }).click();
    await expect.poll(
      async () => publicClient.readContract({ address: raise, abi: ofAbi, functionName: "claimed", args: [addr] }),
      { timeout: 240_000, message: `${who} claimed` },
    ).toBe(true);
  }
  await expect(B.page.getByTestId("vault-panel")).toHaveCount(0);
  for (const [who, { capture }] of [["A", A], ["B", B], ["C", C]] as const) {
    for (const line of capture.chunks.filter(l => l.startsWith('{"method":"eth_sendTransaction"'))) {
      const { params: [tx], result } = JSON.parse(line) as { params: [{ to: Address; data?: Hex }]; result: Hex };
      const { status, blockNumber } = await publicClient.getTransactionReceipt({ hash: result });
      console.log(`[tx] ${who} ${tx.to} ${tx.data?.slice(0, 10) ?? "transfer"} ${result} ${blockNumber} ${status}`);
    }
  }
  console.log(`[proven] Four.meme target${OUR_MODULES ? " with our two modules" : ""}: created, contributed, closed, revealed, unwrapped, launched with the signer's signature, and all three claimed, all through the app`);
});
