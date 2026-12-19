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
import { mentions } from "./mentions";
import { RPC, gasPrice, installWallet, publicClient } from "./wallet";

const STATE_FILE = resolve(fileURLToPath(new URL(".", import.meta.url)), "run.private.json"); // wallet keys and the raise; git-ignored (*.private.json)
const SALE_SECONDS = "600";

const launcherAbi = parseAbi([
  "function saleDeadline() view returns (uint64)",
  "function state() view returns (uint8)",
  "function launchedToken() view returns (address)",
]);

interface State {
  keys: { a: Hex; b: Hex };
  /** The two contributions. Made fresh for each run and kept only in the git-ignored state file, never in the code. */
  amounts: { a: string; b: string };
  raise?: Address;
}

const between = (low: number, high: number) => String(low + Math.floor(Math.random() * (high - low + 1)));

function loadState(): State {
  if (existsSync(STATE_FILE)) return JSON.parse(readFileSync(STATE_FILE, "utf8")) as State;
  // Each wallet stays within the 1,500 wallet limit, and together they pass the 2,000 minimum without reaching the
  // 3,000 hard cap. The ranges do not overlap, so the two amounts always differ.
  const s: State = { keys: { a: generatePrivateKey(), b: generatePrivateKey() }, amounts: { a: between(1100, 1400), b: between(900, 1090) } };
  writeFileSync(STATE_FILE, JSON.stringify(s));
  return s;
}
const save = (s: State) => writeFileSync(STATE_FILE, JSON.stringify(s));

/** Everything a page showed or sent: visible text, console lines, and the text of every request and response. */
class Capture {
  readonly chunks: string[] = [];
  private readonly pending: Promise<void>[] = [];
  /** Response bodies that could not be read. They are reported, because the search cannot have seen them. */
  unreadBodies = 0;
  constructor(page: Page) {
    page.on("console", (m) => this.chunks.push(m.text()));
    page.on("request", (r) => r.postData() && this.chunks.push(r.postData()!));
    page.on("response", (r) => {
      const type = r.headers()["content-type"] ?? "";
      if (!/json|text/.test(type) || /javascript|css|html/.test(type)) return;
      this.pending.push(
        r.text().then(
          (t) => void this.chunks.push(t),
          () => void this.unreadBodies++, // a body that is gone, e.g. after a navigation
        ),
      );
    });
  }
  /** The wallet channel (calls made through window.ethereum) is not network traffic, so it is fed in here. */
  readonly wallet = (line: string) => void this.chunks.push(line);
  async text() {
    await Promise.all(this.pending);
    return this.chunks.join("\n");
  }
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
  const capture = new Capture(page);
  const account = await installWallet(page, key, capture.wallet);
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

/** The "cCIPHER share" row of the page's own-side panel, in 6-decimal units. The page shows it as 1,234.567890. */
function shareOf(text: string): bigint {
  const m = text.match(/share\s*([0-9][0-9,]*(?:\.[0-9]{1,6})?)/);
  if (!m) throw new Error("the own-side panel shows no share value");
  const [whole, frac = ""] = m[1].replace(/,/g, "").split(".");
  return BigInt(whole) * 1_000_000n + BigInt(frac.padEnd(6, "0"));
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
  const startBlock = (await publicClient.getBlockNumber()) - 2_000n; // the raise was made within the last 2,000 blocks of a fresh run

  // A run that stopped after the raise left Open is resumed from where it stands. Its capture of the early steps is
  // then partial, so a record meant as evidence comes from a fresh run (delete run.private.json).
  const startState = await publicClient.readContract({ address: raise, abi: launcherAbi, functionName: "state" });
  const resumed = startState !== 0;
  if (resumed) {
    console.log(`[resume] the raise is already in state ${startState}; contributions are not repeated: NOT EVIDENCE`);
    test.info().annotations.push({ type: "not-evidence", description: "resumed run: the early steps were not captured" });
  }

  // ---- A contributes ----
  if (!resumed) await contribute(A.page, state.amounts.a);
  const aMine = await decryptMine(A.page);
  expect(mentions(aMine, state.amounts.a), "A sees its own contribution").toBe(true);
  expect(mentions(aMine, state.amounts.b), "A sees nothing of B").toBe(false);

  // ---- B, a stranger in a fresh profile, opens the raise by address ----
  const B = await openWithWallet(ctxB, state.keys.b, `/raise/${raise}`);
  await connect(B.page);
  if (!resumed) await expect(B.page.getByTestId("contribute-steps")).toBeVisible();
  expect(mentions(await B.page.locator("body").innerText(), state.amounts.a), "B's page does not show A's amount").toBe(false);
  if (!resumed) await contribute(B.page, state.amounts.b);
  const bMine = await decryptMine(B.page);
  expect(mentions(bMine, state.amounts.b), "B sees its own contribution").toBe(true);
  expect(mentions(bMine, state.amounts.a), "B sees nothing of A").toBe(false);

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
  if (!resumed) {
    // The app itself ran the steps, and B sent them: every transaction after the deadline that emitted a launcher event (close, finalize, launch) came from B. finalizeUnwrap emits
    // none, so its sender is not checked here. The page ends on its final status, not on "Launching ...".
    await expect(B.page.getByRole("status").filter({ hasText: "Token launched on Flap Portal." })).toBeVisible({ timeout: 60_000 });
    const logs = await publicClient.getLogs({ address: raise, fromBlock: startBlock });
    const afterDeadline: string[] = [];
    for (const h of [...new Set(logs.map((l) => l.transactionHash))]) {
      const tx = await publicClient.getTransaction({ hash: h });
      const block = await publicClient.getBlock({ blockNumber: tx.blockNumber! });
      if (block.timestamp >= deadline) afterDeadline.push(tx.from.toLowerCase());
    }
    expect(afterDeadline.length, "close, finalize and launch each left a launcher event").toBeGreaterThan(0);
    expect(new Set(afterDeadline), "only B sent the post-deadline steps that emit launcher events").toEqual(new Set([b.address.toLowerCase()]));
  }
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
  expect(mentions(aAfter, state.amounts.a)).toBe(true);
  expect(mentions(bAfter, state.amounts.b)).toBe(true);
  expect(mentions(aAfter, state.amounts.b)).toBe(false);
  expect(mentions(bAfter, state.amounts.a)).toBe(false);

  // "My share" is the right size: floor(contribution * reserve / total) for each wallet, so the two shares stand in the
  // ratio of the two contributions, to within the one-unit rounding of each. Neither share may be empty.
  const shareA = shareOf(aAfter);
  const shareB = shareOf(bAfter);
  expect(shareA, "A reads a share").toBeGreaterThan(0n);
  expect(shareB, "B reads a share").toBeGreaterThan(0n);
  const cross = shareA * BigInt(state.amounts.b) - shareB * BigInt(state.amounts.a);
  const bound = BigInt(state.amounts.a) > BigInt(state.amounts.b) ? BigInt(state.amounts.a) : BigInt(state.amounts.b);
  expect(cross < 0n ? -cross : cross, "the shares are in the ratio of the contributions").toBeLessThanOrEqual(bound);

  // ---- nothing A's side saw or sent mentions B's amount, and the reverse ----
  const seenByA = `${await A.capture.text()}\n${await A.page.locator("body").innerText()}`;
  const seenByB = `${await B.capture.text()}\n${await B.page.locator("body").innerText()}`;
  console.log(`[capture] response bodies that could not be read: A ${A.capture.unreadBodies}, B ${B.capture.unreadBodies}`);
  expect(mentions(seenByA, state.amounts.b), "nothing A saw, sent or logged names B's amount").toBe(false);
  expect(mentions(seenByB, state.amounts.a), "nothing B saw, sent or logged names A's amount").toBe(false);
});
