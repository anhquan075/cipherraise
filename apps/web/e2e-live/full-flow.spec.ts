// The full flow, through the app alone, with the deployer account as the creator (wallet A) and two throwaway wallets.
//   A (deployer): creates a raise with a 10% creator tranche, contributes, relays B's signed claims, claims its own share to C.
//   B (stranger): contributes, settles one step at a time with reloads, signs claims.
//   C (stranger): never contributes; receives A's share through claimTo, reads it, and trades on the pool to make tax.
// Then the vault: A syncs the tax revenue and claims a dividend, and B's dividend is relayed by A. No amount is printed.
// The deployer key is read from PRIVATE_KEY, held in memory only and used on chain 97; it is never written to a file.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createWalletClient, http, parseAbi, parseEther, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { connect, contribute, decryptMine, fund, launcherAbi, loadState, openWithWallet, saveState, SALE_SECONDS, shareOf } from "./helpers";
import { mentions } from "./mentions";
import { RPC, gasPrice, publicClient } from "./wallet";

const STATE_FILE = "run-full.private.json";
const deployments = JSON.parse(readFileSync(fileURLToPath(new URL("../src/data/bsc-testnet.json", import.meta.url)), "utf8")) as {
  flap: { quoteUsd: Address; v2Router: Address };
};
const usdAbi = parseAbi([
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function balanceOf(address) view returns (uint256)",
]);
const routerAbi = parseAbi([
  "function swapExactTokensForTokensSupportingFeeOnTransferTokens(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline)",
]);

test("the full flow with the deployer as creator: tranche, resume, claimTo, relayed claims and vault dividends", async ({ browser }) => {
  const deployerKey = process.env.PRIVATE_KEY as Hex | undefined;
  if (!deployerKey) throw new Error("PRIVATE_KEY (the funded deployer key, BSC Testnet) is needed");
  const state = loadState(STATE_FILE);
  const a = privateKeyToAccount(deployerKey);
  const b = privateKeyToAccount(state.keys.b);
  const c = privateKeyToAccount(state.keys.c);
  await fund(b.address, "0.012");
  await fund(c.address, "0.015");
  console.log(`[wallets] A (deployer) ${a.address}  B ${b.address}  C ${c.address}`);

  const A = await openWithWallet(await browser.newContext(), deployerKey, "/create");
  const B0 = await browser.newContext();
  const C0 = await browser.newContext();

  // ---- A creates a raise with a creator tranche ----
  await connect(A.page);
  await A.page.locator("#create-saleDuration").fill(SALE_SECONDS);
  // The form asks for three wallets by default. This run has two.
  await A.page.locator("#create-minContributors").fill("2");
  await A.page.getByRole("button", { name: /^Advanced options/ }).click();
  await A.page.locator("#create-creatorBps").fill("1000");
  await A.page.locator("#create-vestingDuration").fill("2592000");
  await A.page.getByRole("button", { name: "Mine 0x7777 salt" }).click();
  await expect(A.page.locator("#create-salt")).toHaveValue(/^0x[0-9a-fA-F]{64}$/, { timeout: 180_000 });
  await A.page.getByRole("button", { name: /^Deploy/ }).first().click();
  await A.page.waitForURL(/\/raise\/0x[0-9a-fA-F]{40}/, { timeout: 120_000 });
  const raise = A.page.url().match(/\/raise\/(0x[0-9a-fA-F]{40})/)![1] as Address;
  saveState(STATE_FILE, { ...state, raise });
  console.log(`[raise] ${raise}`);
  const deadline = await publicClient.readContract({ address: raise, abi: launcherAbi, functionName: "saleDeadline" });

  // ---- the open raise states the tranche before the contribute step ----
  const row = A.page.getByTestId("creator-share-row");
  await expect(row).toContainText("10%", { timeout: 30_000 });
  await expect(row).toContainText("30 days");
  await expect(row).toContainText("contributors share the rest");
  const notice = A.page.getByTestId("tranche-notice");
  await expect(notice, "the tranche is stated inside the Contribute block, before any contribution").toContainText("10%");
  await expect(notice).toContainText("30 days");
  await expect(notice).toContainText("It is public");

  console.log("[stage] contribute");
  // ---- both contribute ----
  await contribute(A.page, state.amounts.a);
  const B = await openWithWallet(B0, state.keys.b, `/raise/${raise}`);
  await connect(B.page);
  await contribute(B.page, state.amounts.b);
  const aMine = await decryptMine(A.page);
  const bMine = await decryptMine(B.page);
  expect(mentions(aMine, state.amounts.a) && !mentions(aMine, state.amounts.b), "A sees only its own contribution").toBe(true);
  expect(mentions(bMine, state.amounts.b) && !mentions(bMine, state.amounts.a), "B sees only its own contribution").toBe(true);

  // ---- after the deadline B closes and launches; the page is reloaded part-way and resumes ----
  for (;;) {
    const now = (await publicClient.getBlock({ blockTag: "latest" })).timestamp;
    if (now >= deadline) break;
    console.log(`[wait] ${deadline - now}s to the deadline`);
    await new Promise((r) => setTimeout(r, Math.min(30_000, Number(deadline - now) * 1000 + 3000)));
  }
  await B.page.reload();
  await B.page.getByRole("button", { name: "Close raise" }).click({ timeout: 60_000 });
  let reloaded = false;
  let reloadBlock = 0n;
  let reloadedUnwrapping = false;
  let unwrapReloadBlock = 0n;
  const stepsDeadline = Date.now() + 30 * 60_000; // up to 30 minutes: the public decryption at finalize and unwrap can be slow
  while (Date.now() < stepsDeadline) {
    const s = await publicClient.readContract({ address: raise, abi: launcherAbi, functionName: "state" });
    if (s === 4) break;
    if (s === 2) throw new Error("the raise went to Refunding, not Launched");
    if (s === 1 && !reloaded) {
      // Closing: close() is mined and finalize is next. Reload now and run it again from the page.
      reloaded = true;
      reloadBlock = await publicClient.getBlockNumber();
      await B.page.reload();
      await expect(B.page.getByRole("button", { name: "Finalize total" })).toBeEnabled({ timeout: 60_000 });
      console.log("[resume] reloaded the page while the raise was Closing");
      await B.page.getByRole("button", { name: "Finalize total" }).click();
    }
    if (s === 3 && !reloadedUnwrapping) {
      // Unwrapping: finalize is mined and the quote is not in hand yet (or launch is next). Reload and run it again from the page.
      // Re-read just before the reload: if launch landed meanwhile there is no Unwrapping left to reload in (the test then fails below, by design).
      if ((await publicClient.readContract({ address: raise, abi: launcherAbi, functionName: "state" })) !== 3) continue;
      unwrapReloadBlock = await publicClient.getBlockNumber();
      reloadedUnwrapping = true;
      await B.page.reload();
      await expect(B.page.getByRole("button", { name: "Complete unwrap" })).toBeEnabled({ timeout: 60_000 });
      console.log("[resume] reloaded the page while the raise was Unwrapping");
      await B.page.getByRole("button", { name: "Complete unwrap" }).click();
      await B.page.getByRole("button", { name: "Launch on Flap" }).click({ timeout: 15 * 60_000 });
    }
    // Poll every second in Closing and Unwrapping so those short windows are not skipped; every 5 s otherwise.
    await new Promise((r) => setTimeout(r, s === 1 || s === 3 ? 1_000 : 5_000));
  }
  expect(await publicClient.readContract({ address: raise, abi: launcherAbi, functionName: "state" })).toBe(4);
  const launchBlock = await publicClient.getBlockNumber();
  expect(reloaded, "the page was reloaded while the raise was Closing").toBe(true);
  expect(reloadedUnwrapping, "the page was reloaded while the raise was Unwrapping").toBe(true);
  await expect(B.page.getByRole("status").filter({ hasText: "Token launched on Flap Portal." })).toBeVisible({ timeout: 90_000 });
  const token = (await publicClient.readContract({ address: raise, abi: launcherAbi, functionName: "launchedToken" })) as Address;
  console.log(`[launched] token ${token}`);
  expect(token.toLowerCase().endsWith("7777")).toBe(true);

  console.log("[stage] claims");
  // ---- claims: A claims to C (claimTo); B signs a voucher naming A as relayer and A relays it ----
  await A.page.reload();
  await expect(A.page.getByTestId("claim-panel")).toBeVisible({ timeout: 60_000 });
  await A.page.getByText("Another address or voucher").click();
  await A.page.locator("#claim-recipient").fill(c.address);
  await A.page.getByRole("button", { name: "Claim to recipient" }).click();
  await expect(A.page.getByRole("status").filter({ hasText: "share transferred to" })).toBeVisible({ timeout: 240_000 });

  await B.page.reload();
  await expect(B.page.getByTestId("claim-panel")).toBeVisible({ timeout: 60_000 });
  await B.page.getByText("Another address or voucher").click();
  await B.page.locator("#claim-relayer").fill(a.address);
  await B.page.getByRole("button", { name: "Sign EIP-712 claim voucher" }).click();
  await expect(B.page.locator("#claim-voucher")).toHaveValue(/"signature": "0x[0-9a-fA-F]+"/, { timeout: 30_000 });
  const claimVoucher = await B.page.locator("#claim-voucher").inputValue();
  await A.page.locator("#claim-voucher").fill(claimVoucher);
  await A.page.getByRole("button", { name: "Relay claimToWithSig" }).click();
  await expect(A.page.getByRole("status").filter({ hasText: "Relayed claimToWithSig succeeded" })).toBeVisible({ timeout: 240_000 });

  console.log("[stage] read shares");
  // ---- C, who never contributed, reads the share that A sent; B reads its own; they are in the ratio of the contributions ----
  const C = await openWithWallet(C0, state.keys.c, `/raise/${raise}`);
  await connect(C.page);
  const cMine = await decryptMine(C.page);
  await B.page.reload();
  const bAfter = await decryptMine(B.page);
  const shareFromA = shareOf(cMine);
  const shareB = shareOf(bAfter);
  expect(shareFromA > 0n, "C reads the share A sent").toBe(true);
  expect(shareB > 0n, "B reads its share").toBe(true);
  const cross = shareFromA * BigInt(state.amounts.b) - shareB * BigInt(state.amounts.a);
  const bound = BigInt(state.amounts.a) > BigInt(state.amounts.b) ? BigInt(state.amounts.a) : BigInt(state.amounts.b);
  expect((cross < 0n ? -cross : cross) <= bound, "the shares are in the ratio of the contributions").toBe(true);
  expect(mentions(cMine, state.amounts.a) || mentions(cMine, state.amounts.b), "C, who contributed nothing, sees no contribution").toBe(false);

  console.log("[stage] tax trades");
  // ---- C trades on the pool, so the tax reaches the vault ----
  const wallet = createWalletClient({ account: c, chain: bscTestnet, transport: http(RPC) });
  const send = async (req: Record<string, unknown>) => {
    const hash = await wallet.writeContract({ ...req, gasPrice: await gasPrice() } as never);
    const rc = await publicClient.waitForTransactionReceipt({ hash });
    expect(rc.status).toBe("success");
  };
  const { quoteUsd, v2Router } = deployments.flap;
  const until = BigInt(Math.floor(Date.now() / 1000) + 1200);
  await send({ address: quoteUsd, abi: usdAbi, functionName: "mint", args: [c.address, parseEther("3000")], gas: 200_000n });
  await send({ address: quoteUsd, abi: usdAbi, functionName: "approve", args: [v2Router, parseEther("3000")], gas: 100_000n });
  await send({ address: v2Router, abi: routerAbi, functionName: "swapExactTokensForTokensSupportingFeeOnTransferTokens", args: [parseEther("2500"), 0n, [quoteUsd, token], c.address, until], gas: 2_000_000n });
  const bought = await publicClient.readContract({ address: token, abi: usdAbi, functionName: "balanceOf", args: [c.address] });
  expect(bought > 0n, "the buy produced tokens").toBe(true);
  await send({ address: token, abi: usdAbi, functionName: "approve", args: [v2Router, bought], gas: 100_000n });
  await send({ address: v2Router, abi: routerAbi, functionName: "swapExactTokensForTokensSupportingFeeOnTransferTokens", args: [(bought * 8n) / 10n, 0n, [token, quoteUsd], c.address, until], gas: 3_000_000n });

  console.log("[stage] vault");
  // ---- the vault: A syncs and claims a dividend; B's dividend is relayed by A ----
  await A.page.reload();
  await expect(A.page.getByTestId("vault-panel")).toContainText("CrowdTaxVault", { timeout: 60_000 });
  await A.page.getByRole("button", { name: "Sync revenue" }).click();
  await expect(A.page.getByRole("status").filter({ hasText: "Synced vault revenue cleanly" })).toBeVisible({ timeout: 240_000 });
  const taxVault = (await publicClient.readContract({ address: raise, abi: parseAbi(["function taxVault() view returns (address)"]), functionName: "taxVault" })) as Address;
  const accrued = (await publicClient.readContract({ address: taxVault, abi: parseAbi(["function accRevenuePerUnit() view returns (uint256)"]), functionName: "accRevenuePerUnit" })) as bigint;
  expect(accrued > 0n, "the vault has synced revenue before A claims, so the dividend is not an empty claim").toBe(true);
  await A.page.getByRole("button", { name: "Claim dividends" }).click();
  await expect(A.page.getByRole("status").filter({ hasText: "Dividend claim confirmed" })).toBeVisible({ timeout: 240_000 });
  const vaultA = A.page.getByTestId("vault-panel");
  const latestClaim = async () => {
    const href = await vaultA.getByRole("link", { name: /View transaction/ }).getAttribute("href");
    const hash = href?.split("/").pop();
    if (!hash || !/^0x[0-9a-f]{64}$/i.test(hash)) throw new Error("Missing vault claim transaction");
    return hash;
  };
  const directHash = await latestClaim();
  await vaultA.getByText("Verify my dividend balance").click();
  await expect(vaultA.getByLabel("Claim transaction hash")).toHaveValue(directHash);
  await vaultA.getByRole("button", { name: "Check balance change" }).click();
  await expect(vaultA.getByText(/Pass: your dividend/)).toBeVisible({ timeout: 240_000 });

  await B.page.reload();
  await expect(B.page.getByTestId("vault-panel")).toContainText("CrowdTaxVault", { timeout: 60_000 });
  await B.page.getByText("Another address, voucher or details").click();
  await B.page.locator("#vault-relayer").fill(a.address);
  await B.page.getByRole("button", { name: "Sign EIP-712 vault claim" }).click();
  const vaultVoucherBox = B.page.getByLabel("Vault EIP-712 claim voucher JSON");
  await expect(vaultVoucherBox).toHaveValue(/"signature": "0x[0-9a-fA-F]+"/, { timeout: 30_000 });
  const vaultVoucher = await vaultVoucherBox.inputValue();
  await A.page.getByText("Another address, voucher or details").click();
  await A.page.getByLabel("Vault EIP-712 claim voucher JSON").fill(vaultVoucher);
  await A.page.getByRole("button", { name: "Relay vault claimToWithSig" }).click();
  await expect(A.page.getByRole("status").filter({ hasText: "Relayed dividend claim confirmed" })).toBeVisible({ timeout: 240_000 });
  const relayed = B.page.getByTestId("vault-panel");
  const relayedHash = await latestClaim();
  expect(relayedHash).not.toBe(directHash);
  await relayed.getByText("Verify my dividend balance").click();
  await relayed.getByLabel("Claim transaction hash").fill(relayedHash);
  await relayed.getByRole("button", { name: "Check balance change" }).click();
  await expect(relayed.getByText(/Pass: your dividend/)).toBeVisible({ timeout: 240_000 });

  console.log("[stage] final checks");
  // ---- who sent the post-deadline steps that emit launcher events, and no cross-leak ----
  // The launcher events mined after the reload and up to the launch (finalize and launch) were all sent by B, from the reloaded page.
  const logs = await publicClient.getLogs({ address: raise, fromBlock: reloadBlock, toBlock: launchBlock });
  const senders = new Set<string>();
  for (const h of new Set(logs.map((l) => l.transactionHash))) senders.add((await publicClient.getTransaction({ hash: h })).from.toLowerCase());
  expect(logs.length > 0, "the reloaded page left launcher events (finalize or launch)").toBe(true);
  expect([...senders], "only B sent the steps after the reload").toEqual([b.address.toLowerCase()]);
  const unwrapLogs = await publicClient.getLogs({ address: raise, fromBlock: unwrapReloadBlock, toBlock: launchBlock });
  // The launcher's own events in this window come from launch(); finalizeUnwrap runs on the cQuote contract and is not covered here.
  const unwrapSenders = new Set<string>();
  for (const h of new Set(unwrapLogs.map((l) => l.transactionHash))) unwrapSenders.add((await publicClient.getTransaction({ hash: h })).from.toLowerCase());
  expect(unwrapLogs.length > 0, "launch left launcher events after the Unwrapping reload").toBe(true);
  console.log(`[resume] launcher events after the Unwrapping reload: ${unwrapLogs.length}, senders: ${unwrapSenders.size}`);
  expect([...unwrapSenders], "only B sent the steps after the Unwrapping reload").toEqual([b.address.toLowerCase()]);
  const seenByA = `${await A.capture.text()}\n${await A.page.locator("body").innerText()}`;
  const seenByB = `${await B.capture.text()}\n${await B.page.locator("body").innerText()}`;
  console.log(`[capture] response bodies that could not be read: A ${A.capture.unreadBodies}, B ${B.capture.unreadBodies}`);
  expect(mentions(seenByA, state.amounts.b), "nothing A saw, sent or logged names B's amount").toBe(false);
  expect(mentions(seenByB, state.amounts.a), "nothing B saw, sent or logged names A's amount").toBe(false);
});
