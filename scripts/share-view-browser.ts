// Runs "Share my amount" through the web app in two separate browsers: a contributor of a finished run, and a new wallet.
//
//   PRIVATE_KEY=0x... tsx scripts/share-view-browser.ts <run dir with accounts.private.json> <site url> [out file]
//
// Both use the site's temporary wallet, so no extension is involved. It compares the two amounts in memory and never
// prints them, writes them or takes a picture of them.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generatePrivateKey, privateKeyToAddress } from "viem/accounts";
import type { Hex } from "viem";
import { evidenceWallets } from "./evidence-wallets.ts";

const [runDir, site, outFile] = process.argv.slice(2);
const key = process.env.PRIVATE_KEY as Hex | undefined;
if (!runDir || !site || !key) throw new Error("usage: PRIVATE_KEY=0x... tsx scripts/share-view-browser.ts <run dir> <site url> [out file]");
const { launcher, wallets } = JSON.parse(readFileSync(join(runDir, "addresses.json"), "utf8")) as { launcher: string; wallets: string[] };
const ownerKey = evidenceWallets(runDir, key, wallets.length, true)[0];
const viewerKey = generatePrivateKey();
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

async function open(walletKey: Hex, path: string) {
  const context = await browser.newContext();
  await context.addInitScript((value: string) => {
    localStorage.setItem("cipherraise.temporary-wallet", value);
    localStorage.setItem("cipherraise.temporary-wallet.connected", "1");
  }, walletKey);
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  await page.goto(`${site}${path}`);
  if (!await page.getByRole("button", { name: /^Disconnect wallet 0x/ }).waitFor({ timeout: 5000 }).then(() => true, () => false)) {
    await page.getByRole("button", { name: "Connect testnet", exact: true }).first().click();
    await page.getByRole("dialog", { name: "Connect wallet" }).getByRole("button", { name: "Use a temporary wallet" }).click();
  }
  return page;
}
const lines: string[] = [];
const pass = (text: string) => { lines.push(`pass: ${text}`); console.log(lines.at(-1)); };

try {
  const viewer = await open(viewerKey, `/shared/${launcher}/${wallets[0]}`);
  const card = viewer.getByTestId("shared-amount");
  await card.getByText("Not shared with this wallet").waitFor();
  pass("a new wallet opens the link and is told the amount is not shared with it");

  const owner = await open(ownerKey, `/raise/${launcher}`);
  await owner.getByRole("button", { name: "Decrypt mine" }).click();
  await owner.getByText("Decrypted locally").waitFor();
  const own = await owner.getByTestId("my-amount").innerText() as string;
  const panel = owner.getByTestId("share-amount");
  await panel.getByText("Share my amount").click();
  await panel.getByRole("textbox").fill(privateKeyToAddress(viewerKey));
  await panel.getByRole("combobox").selectOption("1");
  await panel.getByRole("button", { name: "Share", exact: true }).click();
  await panel.getByText("Shared. Send them the link.").waitFor();
  pass(`the contributor shares for one day · ${(await panel.getByRole("link", { name: "Receipt" }).getAttribute("href")).split("/").pop()}`);

  await viewer.reload();
  await card.getByText("Shared with you until").waitFor();
  await viewer.getByRole("button", { name: "Decrypt this amount" }).click();
  await card.getByText("Decrypted in this browser").waitFor();
  const [shown, unit] = (await card.locator("dd").nth(2).innerText() as string).trim().split(" ");
  assert.ok(/^[\d,.]+$/.test(shown) && unit === "cUSD" && own.split(/\s+/).includes(shown), "the two pages show different amounts");
  pass("the new wallet decrypts the amount, and it matches the contributor's own page");

  await panel.getByRole("button", { name: "Stop sharing" }).click();
  await panel.getByText("Sharing stopped").waitFor();
  pass(`the contributor stops sharing · ${(await panel.getByRole("link", { name: "Receipt" }).getAttribute("href")).split("/").pop()}`);
  // Without a reload the page still offers the button, so this also shows the refusal.
  await viewer.getByRole("button", { name: "Decrypt this amount" }).click();
  await card.getByText("not decrypt this amount").waitFor();
  pass("the open page cannot decrypt again");
  await viewer.reload();
  await card.getByText("Not shared with this wallet").waitFor();
  assert.ok((await card.innerText() as string).includes("Encrypted"));
  pass("after a reload the amount is encrypted again");
  if (outFile) writeFileSync(outFile, `${lines.join("\n")}\n`);
} finally {
  await browser.close();
}
