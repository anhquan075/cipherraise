// Run 15, on the deployed site: three new wallets go from contribution to claim, and a named auditor reads their
// contributions on the Auditor page.
//
//   LIVE_SITE=https://cipherraise.vercel.app PRIVATE_KEY=0x... playwright test -c playwright.live.config.ts auditor-flow
//
// Wallet A creates the raise and names the auditor. A, B and C contribute. Wallet B, which is not the auditor, cannot use
// the Auditor page. The auditor's page shows the three amounts exactly. C closes and launches, then each wallet claims.
// PRIVATE_KEY only sends the wallets gas. Keys and amounts stay in *.private.json files; only pass or fail is printed.
import { expect, test, type Page } from "@playwright/test";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { between, type Capture, connect, contribute, decryptMine, fund, launcherAbi, openWithWallet, shareOf } from "./helpers";
import { mentions } from "./mentions";
import { publicClient } from "./wallet";

const DIR = fileURLToPath(new URL("../../../evidence/testnet-run-15-auditor/", import.meta.url));
const SALE = "600";
const write = (file: string, value: unknown) =>
  writeFileSync(`${DIR}${file}`, `${JSON.stringify(value, null, 2)}\n`, file.includes(".private.") ? { mode: 0o600 } : {});

/** Hashes the page asked its wallet to send, in order. */
const sent = (capture: Capture) => capture.chunks.flatMap((line) => {
  if (!line.startsWith('{"method":"eth_sendTransaction"')) return [];
  return [(JSON.parse(line) as { result: Hex }).result];
});

const units = (text: string) => {
  const m = text.trim().match(/^([0-9][0-9,]*)(?:\.([0-9]{1,6}))?$/);
  return m ? BigInt(m[1].replace(/,/g, "")) * 1_000_000n + BigInt((m[2] ?? "").padEnd(6, "0")) : null;
};

const auditorRow = (page: Page, wallet: Address) =>
  page.getByTestId("auditor-wallets").locator("tbody tr").filter({ hasText: wallet }).locator("td").nth(1);

test("three wallets go from contribution to claim, and the named auditor reads their contributions", async ({ browser, baseURL }) => {
  if (existsSync(`${DIR}run.json`)) throw new Error("Run 15 is already recorded");
  mkdirSync(DIR, { recursive: true });
  const keys = { A: generatePrivateKey(), B: generatePrivateKey(), C: generatePrivateKey(), auditor: generatePrivateKey() };
  write("accounts.private.json", keys);
  // Ranges that never overlap, stay under the 1,500 wallet limit and together land between the 2,000 minimum and the 3,000 cap.
  const amounts = { A: between(860, 990), B: between(720, 840), C: between(600, 700) };
  const names = ["A", "B", "C"] as const;
  const address = Object.fromEntries(names.map((n) => [n, privateKeyToAccount(keys[n]).address])) as Record<(typeof names)[number], Address>;
  const auditor = privateKeyToAccount(keys.auditor).address;
  const base = (values: Record<string, string>) => Object.fromEntries(Object.entries(values).map(([n, v]) => [n, String(BigInt(v) * 1_000_000n)]));
  write("amounts.private.json", { contributions: base(amounts), shares: {}, dividends: {} });
  await fund(address.A, "0.02");
  await fund(address.B, "0.012");
  await fund(address.C, "0.012");
  console.log("[wallets] three funded; the auditor holds no test BNB");

  const steps: { step: string; wallet: string; hash: Hex }[] = [];
  const seen: Record<string, number> = {};
  const record = (wallet: string, capture: Capture, labels: string[]) => {
    const all = sent(capture);
    const fresh = all.slice(seen[wallet] ?? 0);
    seen[wallet] = all.length;
    expect(fresh.length, `${wallet} sent ${labels.join(", ")}`).toBe(labels.length);
    fresh.forEach((hash, i) => steps.push({ step: labels[i], wallet, hash }));
  };

  // ---- A creates the raise on the Create page and names the auditor ----
  const A = await openWithWallet(await browser.newContext(), keys.A, "/create");
  await connect(A.page);
  await A.page.locator("#create-name").fill("CipherRaise audited");
  await A.page.locator("#create-symbol").fill("CRAUD");
  await A.page.locator("#create-saleDuration").fill(SALE);
  await A.page.getByRole("button", { name: "Advanced options" }).click();
  await A.page.locator("#create-auditor").fill(auditor);
  await A.page.getByRole("button", { name: "Mine 0x7777 salt" }).click();
  await expect(A.page.locator("#create-salt")).toHaveValue(/^0x[0-9a-fA-F]{64}$/, { timeout: 180_000 });
  await A.page.getByRole("button", { name: /^Deploy/ }).first().click();
  await A.page.waitForURL(/\/raise\/0x[0-9a-fA-F]{40}/, { timeout: 180_000 });
  const raise = A.page.url().match(/\/raise\/(0x[0-9a-fA-F]{40})/)![1] as Address;
  record("A", A.capture, ["create"]);
  const read = async (functionName: "state" | "saleDeadline" | "launchedToken") => publicClient.readContract({ address: raise, abi: launcherAbi, functionName });
  console.log(`[raise] ${raise}`);

  // ---- all three contribute; each page names the auditor first ----
  const B = await openWithWallet(await browser.newContext(), keys.B, `/raise/${raise}`);
  const C = await openWithWallet(await browser.newContext(), keys.C, `/raise/${raise}`);
  await Promise.all([connect(B.page), connect(C.page)]);
  const side = { A, B, C };
  await Promise.all(names.map(async (n) => {
    await expect(side[n].page.getByTestId("auditor-note")).toContainText(auditor, { ignoreCase: true, timeout: 60_000 });
    await contribute(side[n].page, amounts[n]);
    record(n, side[n].capture, ["mint", "approve", "wrap", "contribute"]);
    console.log(`[contribute] ${n} done`);
  }));

  // ---- a contributor who is not the auditor gets nothing from the Auditor page ----
  const other = await openWithWallet(await browser.newContext(), keys.B, `/auditor/${raise}`);
  await connect(other.page);
  await expect(other.page.getByTestId("auditor-mismatch")).toBeVisible({ timeout: 60_000 });
  for (const n of names) await expect(auditorRow(other.page, address[n])).toHaveText("Encrypted", { timeout: 60_000 });
  await other.page.getByRole("button", { name: "Decrypt all amounts" }).click({ force: true });
  await other.page.waitForTimeout(3_000);
  for (const n of names) await expect(auditorRow(other.page, address[n])).toHaveText("Encrypted");
  console.log("[auditor page] wallet B is refused");

  // ---- the auditor reads all three, exactly ----
  const audit = await openWithWallet(await browser.newContext(), keys.auditor, `/auditor/${raise}`);
  await connect(audit.page);
  for (const n of names) await expect(auditorRow(audit.page, address[n])).toHaveText("Encrypted", { timeout: 60_000 });
  await audit.page.getByRole("button", { name: "Decrypt all amounts" }).click();
  await expect(audit.page.getByRole("status").filter({ hasText: "Decrypted in this browser" })).toBeVisible({ timeout: 300_000 });
  const auditorRead: Record<string, boolean> = {};
  for (const n of names) auditorRead[n] = units(await auditorRow(audit.page, address[n]).innerText()) === BigInt(amounts[n]) * 1_000_000n;
  console.log(`[auditor page] exact match ${JSON.stringify(auditorRead)}`);
  expect(Object.values(auditorRead).every(Boolean), "the auditor reads each amount exactly").toBe(true);
  expect(sent(audit.capture).length, "the auditor only signs").toBe(0);
  const auditedAt = Number(await publicClient.getBlockNumber());

  // ---- after the deadline C, not the creator, closes and launches ----
  const deadline = await read("saleDeadline") as bigint;
  for (;;) {
    const now = (await publicClient.getBlock({ blockTag: "latest" })).timestamp;
    if (now >= deadline) break;
    console.log(`[wait] ${deadline - now}s to the deadline`);
    await new Promise((r) => setTimeout(r, Math.min(60_000, Number(deadline - now) * 1000 + 3000)));
  }
  await C.page.reload();
  for (const name of ["Close raise", "Finalize total", "Complete unwrap", "Launch on Flap"]) {
    await C.page.getByRole("button", { name, exact: true }).click({ timeout: 15 * 60_000 });
    console.log(`[settle] ${name}`);
  }
  await expect(C.page.getByRole("status").filter({ hasText: "Token launched on Flap Portal." })).toBeVisible({ timeout: 10 * 60_000 });
  expect(await read("state")).toBe(4);
  record("C", C.capture, ["close", "finalize", "finalizeUnwrap", "launch"]);

  // ---- each wallet claims and reads its own share; nobody else's amount is on its side ----
  const shares: Record<string, string> = {};
  for (const n of names) {
    const { page, capture } = side[n];
    await page.reload();
    await page.getByRole("button", { name: "Claim share" }).click();
    await expect(page.getByRole("status").filter({ hasText: /share transferred to/ })).toBeVisible({ timeout: 240_000 });
    record(n, capture, ["claim"]);
    const mine = await decryptMine(page);
    expect(mentions(mine, amounts[n]), `${n} reads its own contribution`).toBe(true);
    shares[n] = String(shareOf(mine));
    const all = `${await capture.text()}\n${await page.locator("body").innerText()}`;
    for (const m of names) if (m !== n) expect(mentions(all, amounts[m]), `${n} never saw ${m}'s amount`).toBe(false);
    console.log(`[claim] ${n} done, unread bodies ${capture.unreadBodies}`);
  }
  write("amounts.private.json", { contributions: base(amounts), shares, dividends: {} });
  const total = names.reduce((sum, n) => sum + BigInt(amounts[n]), 0n);
  const held = names.reduce((sum, n) => sum + BigInt(shares[n]), 0n);
  for (const n of names) {
    const gap = BigInt(shares[n]) * total - held * BigInt(amounts[n]);
    expect((gap < 0n ? -gap : gap) <= 3n * total, `${n}'s share is in proportion`).toBe(true);
  }

  const receipts = await Promise.all(steps.map(({ hash }) => publicClient.waitForTransactionReceipt({ hash })));
  expect(receipts.every((r) => r.status === "success"), "every recorded transaction succeeded").toBe(true);
  write("addresses.json", { launcher: raise, token: await read("launchedToken"), auditor, wallets: names.map((n) => address[n]) });
  write("transactions.json", steps.map((s) => ({ ...s, status: "ok" })));
  write("run.json", { mode: "auditor", site: baseURL, date: new Date().toISOString().slice(0, 10), wallets: names.length, saleSeconds: Number(SALE), auditorRead, nonAuditorRefused: true, auditedAt });
});
