// The stranger test: two fresh browser profiles, each with its own throwaway wallet, walk a real raise on BSC Testnet
// through the app alone. Wallet A creates the raise. Both contribute. Wallet B, which did not create it, runs "Close and
// launch". Both claim, one through a signed voucher that the other relays. No amount is printed: the test knows the two
// amounts and only checks that each stays on its owner's side.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createWalletClient, http, parseAbi, parseEther, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { RPC, gasPrice, installWallet, publicClient } from "./wallet";

const STATE_FILE = resolve(fileURLToPath(new URL(".", import.meta.url)), "run.private.json"); // wallet keys and the raise; git-ignored (*.private.json)
const AMOUNT_A = "1234";
const AMOUNT_B = "1010";
const SALE_SECONDS = "600";

const launcherAbi = parseAbi([
  "function saleDeadline() view returns (uint64)",
  "function state() view returns (uint8)",
  "function launchedToken() view returns (address)",
]);

interface State {
  keys: { a: Hex; b: Hex };
  raise?: Address;
}

function loadState(): State {
  if (existsSync(STATE_FILE)) return JSON.parse(readFileSync(STATE_FILE, "utf8")) as State;
  const s: State = { keys: { a: generatePrivateKey(), b: generatePrivateKey() } };
  writeFileSync(STATE_FILE, JSON.stringify(s));
  return s;
}
const save = (s: State) => writeFileSync(STATE_FILE, JSON.stringify(s));

/** Everything a page showed or sent: visible text, console lines, and the text of every request and response. */
class Capture {
  readonly chunks: string[] = [];
  constructor(page: Page) {
    page.on("console", (m) => this.chunks.push(m.text()));
    page.on("request", (r) => r.postData() && this.chunks.push(r.postData()!));
    page.on("response", async (r) => {
      const type = r.headers()["content-type"] ?? "";
      if (!/json|text/.test(type) || /javascript|css|html/.test(type)) return;
      try {
        this.chunks.push(await r.text());
      } catch {
        /* a body that is gone */
      }
    });
  }
}

/** True when the amount shows up as a number (`1234`, `1,234`, `1234.0`) or as a padded 32-byte word. */
function mentions(text: string, amount: string): boolean {
  const grouped = Number(amount).toLocaleString("en-US");
  const decimal = new RegExp(`(?<![0-9A-Za-z.])(${amount}|${grouped})(\\.0+)?(?![0-9A-Za-z])`);
  const word = BigInt(amount) * 1_000_000n;
  const hex = new RegExp(`${word.toString(16).padStart(64, "0")}`, "i");
  return decimal.test(text) || hex.test(text);
}

async function fund(to: Address, eth: string) {
  const key = process.env.PRIVATE_KEY as Hex | undefined;
  if (!key) throw new Error("PRIVATE_KEY (a funded BSC Testnet key) is needed to fund the test wallets");
  const have = await publicClient.getBalance({ address: to });
  if (have >= parseEther(eth)) return;
  const funder = createWalletClient({ account: privateKeyToAccount(key), chain: bscTestnet, transport: http(RPC) });
  const hash = await funder.sendTransaction({ to, value: parseEther(eth) - have, gasPrice: await gasPrice() });
  await publicClient.waitForTransactionReceipt({ hash });
}

async function openWithWallet(context: BrowserContext, key: Hex, path: string) {
  const page = await context.newPage();
  const account = await installWallet(page, key);
  const capture = new Capture(page);
  await page.goto(path);
  return { page, account, capture };
}

async function connect(page: Page) {
  await page.getByRole("button", { name: "Connect testnet wallet" }).first().click();
  await expect(page.getByRole("button", { name: "Connect testnet wallet" })).toHaveCount(0, { timeout: 20_000 });
}

async function contribute(page: Page, amount: string) {
  await page.getByRole("button", { name: "Mint 2,000 test USD" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Minted 2,000 test USD cleanly" })).toBeVisible({ timeout: 90_000 });
  await page.locator("#wrap-amt").fill("1500");
  await page.getByRole("button", { name: /^Wrap to c/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "Wrapped cleanly" })).toBeVisible({ timeout: 180_000 });
  await page.locator("#contrib-amt").fill(amount);
  await page.getByRole("button", { name: "Encrypt and contribute" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Encrypted contribution mined" })).toBeVisible({ timeout: 300_000 });
}

async function decryptMine(page: Page) {
  await page.getByRole("button", { name: "Decrypt mine" }).click();
  await expect(page.getByTestId("my-amount").getByRole("button", { name: "Decrypt mine" })).toBeEnabled({ timeout: 180_000 });
  return page.getByTestId("my-amount").innerText();
}

test("a stranger creates, contributes, launches and claims through the app alone", async ({ browser }) => {
  const state = loadState();
  const a = privateKeyToAccount(state.keys.a);
  const b = privateKeyToAccount(state.keys.b);
  await fund(a.address, "0.02");
  await fund(b.address, "0.012");
  console.log(`[wallets] A ${a.address}  B ${b.address}  (funded)`);

  // Two clean profiles: no shared storage, cookies or wallet state.
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();

  // ---- A creates the raise from the Create page ----
  const A = await openWithWallet(ctxA, state.keys.a, state.raise ? `/raise/${state.raise}` : "/create");
  if (!state.raise) {
    await connect(A.page);
    await A.page.locator("#create-saleDuration").fill(SALE_SECONDS);
    await A.page.getByRole("button", { name: "Mine 0x7777 salt" }).click();
    await expect(A.page.locator("#create-salt")).toHaveValue(/^0x[0-9a-fA-F]{64}$/, { timeout: 180_000 });
    await A.page.getByRole("button", { name: /^Deploy/ }).first().click();
    await A.page.waitForURL(/\/raise\/0x[0-9a-fA-F]{40}/, { timeout: 120_000 });
    state.raise = A.page.url().match(/\/raise\/(0x[0-9a-fA-F]{40})/)![1] as Address;
    save(state);
  } else {
    await connect(A.page);
  }
  const raise = state.raise!;
  console.log(`[raise] created through the Create page: ${raise}`);
  const deadline = await publicClient.readContract({ address: raise, abi: launcherAbi, functionName: "saleDeadline" });

  // A run that stopped after the raise left Open is resumed from where it stands. Its capture of the early steps is
  // then partial, so a record meant as evidence comes from a fresh run (delete run.private.json).
  const startState = await publicClient.readContract({ address: raise, abi: launcherAbi, functionName: "state" });
  const resumed = startState !== 0;
  if (resumed) console.log(`[resume] the raise is already in state ${startState}; contributions are not repeated`);

  // ---- A contributes ----
  if (!resumed) await contribute(A.page, AMOUNT_A);
  const aMine = await decryptMine(A.page);
  expect(mentions(aMine, AMOUNT_A), "A sees its own contribution").toBe(true);
  expect(mentions(aMine, AMOUNT_B), "A sees nothing of B").toBe(false);

  // ---- B, a stranger in a fresh profile, opens the raise by address ----
  const B = await openWithWallet(ctxB, state.keys.b, `/raise/${raise}`);
  await connect(B.page);
  if (!resumed) await expect(B.page.getByTestId("contribute-steps")).toBeVisible();
  expect(mentions(await B.page.locator("body").innerText(), AMOUNT_A), "B's page does not show A's amount").toBe(false);
  if (!resumed) await contribute(B.page, AMOUNT_B);
  const bMine = await decryptMine(B.page);
  expect(mentions(bMine, AMOUNT_B), "B sees its own contribution").toBe(true);
  expect(mentions(bMine, AMOUNT_A), "B sees nothing of A").toBe(false);

  // ---- a reload during the waiting state resumes ----
  if (!resumed) {
    await B.page.reload();
    await expect(B.page.getByTestId("raise-actions")).toContainText("Closing opens after the deadline", { timeout: 60_000 });
    await expect(B.page.getByRole("button", { name: "Connect testnet wallet" })).toHaveCount(0, { timeout: 30_000 });
  }

  // ---- after the deadline, B (not the creator) closes and launches ----
  for (;;) {
    const now = (await publicClient.getBlock({ blockTag: "latest" })).timestamp;
    if (now >= deadline) break;
    console.log(`[wait] ${deadline - now}s to the deadline`);
    await new Promise((r) => setTimeout(r, Math.min(30_000, Number(deadline - now) * 1000 + 3000)));
  }
  await B.page.reload();
  if ((await publicClient.readContract({ address: raise, abi: launcherAbi, functionName: "state" })) !== 4) {
    await expect(B.page.getByRole("button", { name: "Close and launch" })).toBeEnabled({ timeout: 60_000 });
    await B.page.getByRole("button", { name: "Close and launch" }).click();
  }
  for (let i = 0; i < 120; i++) {
    const s = await publicClient.readContract({ address: raise, abi: launcherAbi, functionName: "state" });
    if (s === 4) break;
    if (s === 2) throw new Error("the raise went to Refunding, not Launched");
    await new Promise((r) => setTimeout(r, 5_000));
  }
  expect(await publicClient.readContract({ address: raise, abi: launcherAbi, functionName: "state" })).toBe(4);
  const token = await publicClient.readContract({ address: raise, abi: launcherAbi, functionName: "launchedToken" });
  console.log(`[launched] token ${token}`);
  expect(token.toLowerCase().endsWith("7777")).toBe(true);

  // ---- claims: A signs a voucher that names B as the relayer, B relays it, then B claims its own share ----
  await A.page.reload();
  await expect(A.page.getByTestId("claim-panel")).toBeVisible({ timeout: 60_000 });
  await A.page.getByText("Another address or voucher").click();
  await A.page.locator("#claim-relayer").fill(b.address);
  await A.page.getByRole("button", { name: "Sign EIP-712 claim voucher" }).click();
  await expect(A.page.locator("#claim-voucher")).toHaveValue(/"signature": "0x[0-9a-fA-F]+"/, { timeout: 30_000 });
  const voucher = await A.page.locator("#claim-voucher").inputValue();
  expect(voucher).not.toMatch(/"(tip|fee|reward)"/i); // a relayed claim carries no tip field
  expect(Object.keys(JSON.parse(voucher)).sort()).toEqual(["contributor", "deadline", "recipient", "relayer", "signature"]);

  await B.page.reload();
  await B.page.getByText("Another address or voucher").click();
  await B.page.locator("#claim-voucher").fill(voucher);
  await B.page.getByRole("button", { name: "Relay claimToWithSig" }).click();
  await expect(B.page.getByRole("status").filter({ hasText: "Relayed claimToWithSig succeeded" })).toBeVisible({ timeout: 240_000 });

  await B.page.getByRole("button", { name: "Claim share" }).click();
  await expect(B.page.getByRole("status").filter({ hasText: /share transferred to/ })).toBeVisible({ timeout: 240_000 });

  // ---- each wallet reads its own share; the other's amount is nowhere ----
  await A.page.reload();
  const aAfter = await decryptMine(A.page);
  await B.page.reload();
  const bAfter = await decryptMine(B.page);
  expect(mentions(aAfter, AMOUNT_A)).toBe(true);
  expect(mentions(bAfter, AMOUNT_B)).toBe(true);
  expect(mentions(aAfter, AMOUNT_B)).toBe(false);
  expect(mentions(bAfter, AMOUNT_A)).toBe(false);

  // ---- nothing A's side saw or sent mentions B's amount, and the reverse ----
  const seenByA = `${A.capture.chunks.join("\n")}\n${await A.page.locator("body").innerText()}`;
  const seenByB = `${B.capture.chunks.join("\n")}\n${await B.page.locator("body").innerText()}`;
  expect(mentions(seenByA, AMOUNT_B), "nothing A saw, sent or logged names B's amount").toBe(false);
  expect(mentions(seenByB, AMOUNT_A), "nothing B saw, sent or logged names A's amount").toBe(false);
});
