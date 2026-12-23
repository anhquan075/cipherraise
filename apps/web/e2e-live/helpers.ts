// Pieces shared by the live tests: the git-ignored state file, the capture of everything a page saw or sent, funding,
// and the steps of the app's own pages.
import { expect, type BrowserContext, type Page } from "@playwright/test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createWalletClient, http, parseAbi, parseEther, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { RPC, gasPrice, installWallet, publicClient } from "./wallet";

export const SALE_SECONDS = "300";
const DIR = fileURLToPath(new URL(".", import.meta.url));

export const launcherAbi = parseAbi([
  "function saleDeadline() view returns (uint64)",
  "function state() view returns (uint8)",
  "function launchedToken() view returns (address)",
]);

export interface State {
  keys: { a: Hex; b: Hex; c: Hex };
  /** The contributions. Made fresh for each run and kept only in the git-ignored state file, never in the code. */
  amounts: { a: string; b: string; c?: string };
  raise?: Address;
}

export const between = (low: number, high: number) => String(low + Math.floor(Math.random() * (high - low + 1)));

export function loadState(file: string): State {
  const STATE_FILE = resolve(DIR, file);
  if (existsSync(STATE_FILE)) return JSON.parse(readFileSync(STATE_FILE, "utf8")) as State;
  // Each wallet stays within the 1,500 wallet limit, and together they pass the 2,000 minimum without reaching the
  // 3,000 hard cap. The ranges do not overlap, so the two amounts always differ.
  const s: State = { keys: { a: generatePrivateKey(), b: generatePrivateKey(), c: generatePrivateKey() }, amounts: { a: between(1100, 1400), b: between(900, 1090) } };
  writeFileSync(STATE_FILE, JSON.stringify(s));
  return s;
}
export const saveState = (file: string, s: State) => writeFileSync(resolve(DIR, file), JSON.stringify(s));

/** Everything a page showed or sent: visible text, console lines, and the text of every request and response. */
export class Capture {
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

export async function fund(to: Address, eth: string) {
  const key = process.env.PRIVATE_KEY as Hex | undefined;
  if (!key) throw new Error("PRIVATE_KEY (a funded BSC Testnet key) is needed to fund the test wallets");
  const have = await publicClient.getBalance({ address: to });
  if (have >= parseEther(eth)) return;
  const funder = createWalletClient({ account: privateKeyToAccount(key), chain: bscTestnet, transport: http(RPC) });
  const hash = await funder.sendTransaction({ to, value: parseEther(eth) - have, gasPrice: await gasPrice() });
  await publicClient.waitForTransactionReceipt({ hash });
}

export async function openWithWallet(context: BrowserContext, key: Hex, path: string) {
  const page = await context.newPage();
  const capture = new Capture(page);
  const account = await installWallet(page, key, capture.wallet);
  await page.goto(path);
  return { page, account, capture };
}

export async function connect(page: Page) {
  await page.getByRole("button", { name: "Connect testnet wallet" }).first().click();
  await expect(page.getByRole("button", { name: "Connect testnet wallet" })).toHaveCount(0, { timeout: 20_000 });
}

export async function wrap(page: Page, amount: string) {
  await page.locator("#wrap-amt").fill(amount);
  // After a mint the page has already checked the balance and moved on to the next action.
  const action = page.getByRole("button", { name: /^(Deposit BNB|Approve wrapper|Wrap to c)/ });
  const check = page.getByRole("button", { name: "Check my balance" });
  await expect(action.or(check)).toBeEnabled({ timeout: 120_000 });
  if (await check.isVisible()) await check.click();
  for (const label of ["Deposit BNB", "Approve wrapper"]) {
    await expect(action).toBeEnabled({ timeout: 120_000 });
    if (await action.innerText() === label) {
      await action.click();
      await expect(action).not.toHaveText(label, { timeout: 120_000 });
    }
  }
  await page.getByRole("button", { name: /^Wrap to c/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "Wrap confirmed" })).toBeVisible({ timeout: 240_000 });
}

export async function contribute(page: Page, amount: string) {
  await page.getByRole("button", { name: "Mint 2,000 test USD" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Minted 2,000 test USD" })).toBeVisible({ timeout: 90_000 });
  await wrap(page, "1500");
  await page.locator("#contrib-amt").fill(amount);
  await page.getByRole("button", { name: "Encrypt and contribute" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Encrypted contribution mined" })).toBeVisible({ timeout: 300_000 });
}

/** The "cCIPHER share" row of the page's own-side panel, in 6-decimal units. The page shows it as 1,234.567890. */
export function shareOf(text: string): bigint {
  const m = text.match(/share\s*([0-9][0-9,]*(?:\.[0-9]{1,6})?)/);
  if (!m) throw new Error("the own-side panel shows no share value");
  const [whole, frac = ""] = m[1].replace(/,/g, "").split(".");
  return BigInt(whole) * 1_000_000n + BigInt(frac.padEnd(6, "0"));
}

export async function decryptMine(page: Page) {
  await page.getByRole("button", { name: "Decrypt mine" }).click();
  await expect(page.getByTestId("my-amount").getByRole("button", { name: "Decrypt mine" })).toBeEnabled({ timeout: 180_000 });
  return page.getByTestId("my-amount").innerText();
}
